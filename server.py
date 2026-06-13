"""
Airbus Flight Deck Performance Calculator — Python/Flask Backend
================================================================
REST API providing:
  POST /api/calculate      — Full performance calculations (server-side)
  GET  /api/metar/<icao>   — METAR proxy (avoids browser CORS issues)
  GET  /api/aircraft       — Aircraft database
  GET  /api/history        — Saved calculation history
  POST /api/history        — Save a calculation result
  DELETE /api/history/<id> — Delete a history entry

Serves the frontend static files from the same directory.
"""

import math
import json
import os
import time
import uuid
import re
from datetime import datetime, timezone

import requests
from flask import Flask, jsonify, request, send_from_directory, abort

# ---------------------------------------------------------------------------
# App setup
# ---------------------------------------------------------------------------
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
HISTORY_FILE = os.path.join(BASE_DIR, "data", "history.json")

app = Flask(__name__, static_folder=BASE_DIR, static_url_path="")

# Enable CORS for all API routes (frontend on same origin, but useful in dev)
@app.after_request
def add_cors(response):
    response.headers["Access-Control-Allow-Origin"] = "*"
    response.headers["Access-Control-Allow-Headers"] = "Content-Type"
    response.headers["Access-Control-Allow-Methods"] = "GET,POST,DELETE,OPTIONS"
    return response

@app.route("/api/<path:path>", methods=["OPTIONS"])
def options_handler(path):
    return "", 204

# ---------------------------------------------------------------------------
# Serve frontend
# ---------------------------------------------------------------------------
@app.route("/")
def index():
    return send_from_directory(BASE_DIR, "index.html")

@app.route("/<path:filename>")
def static_files(filename):
    # Don't accidentally serve Python files
    if filename.endswith(".py") or filename.endswith(".json"):
        abort(403)
    return send_from_directory(BASE_DIR, filename)

# ===========================================================================
# Physics Engine  (ported from physics.js)
# ===========================================================================
G          = 9.80665
R_AIR      = 287.05
RHO_SL     = 1.225
P_SL       = 101325.0
T_SL       = 288.15
LAPSE_RATE = 0.0065
GAMMA      = 1.4

def get_atmospheric_properties(elev_ft: float, temp_c: float, qnh_hpa: float) -> dict:
    elev_m   = elev_ft * 0.3048
    temp_k   = temp_c + 273.15
    pressure = qnh_hpa * 100 * math.pow(1 - LAPSE_RATE * elev_m / T_SL, G / (R_AIR * LAPSE_RATE))

    isa_temp_k     = T_SL - LAPSE_RATE * elev_m
    density        = pressure / (R_AIR * temp_k)
    density_ratio  = density / RHO_SL
    speed_of_sound = math.sqrt(GAMMA * R_AIR * temp_k)

    # Density altitude (ft)
    density_alt = elev_ft + 118.8 * (temp_c - (isa_temp_k - 273.15))

    return {
        "pressure":     pressure,
        "density":      density,
        "densityRatio": density_ratio,
        "tempK":        temp_k,
        "densityAlt":   density_alt,
        "soundSpeed":   speed_of_sound,
    }


def calculate_takeoff_speeds(ac: dict, weight_kg: float, flap_config: str, density_ratio: float) -> dict:
    weight_n = weight_kg * G

    # Flap CLmax map
    flap_cl = {"1": 2.2, "1 + F": 2.4, "2": 2.55, "3": 2.65, "FULL": 2.80}
    cl_max  = flap_cl.get(flap_config, 2.4)

    rho     = RHO_SL * density_ratio
    vs      = math.sqrt(2 * weight_n / (rho * ac["wingArea"] * cl_max))   # m/s
    v_lof   = vs * 1.10
    vr_base = vs * (1.17 + (weight_kg / ac["mtow"]) * 0.03)
    vr      = max(vr_base, vs * 1.12)
    v2      = max(vr + 3 * 0.5144, vs * 1.20 + 2 * 0.5144)               # m/s

    # Green dot: optimal CL for L/D max
    cd0     = ac.get("cd0", 0.024)
    e       = ac.get("oswald", 0.82)
    ar      = ac.get("aspectRatio", 10.0)
    cl_opt  = math.sqrt(math.pi * e * ar * cd0)
    v_gd    = math.sqrt(2 * weight_n / (rho * ac["wingArea"] * cl_opt))

    # Derived speeds (kt)
    def ms_to_kt(v): return v / 0.51444

    return {
        "vs":          round(ms_to_kt(vs),  1),
        "vLof":        round(ms_to_kt(v_lof), 1),
        "vr":          round(ms_to_kt(vr),  1),
        "v2":          round(ms_to_kt(v2),  1),
        "greenDot":    round(ms_to_kt(v_gd), 1),
        "vFlapRetract":round(ms_to_kt(v2 * 1.15), 1),
        "vSlatRetract":round(ms_to_kt(v_gd * 0.90), 1),
    }


def calculate_takeoff_distance(ac: dict, weight_kg: float, density_ratio: float,
                                runway_cond: str, wind_kt: float, flap_config: str) -> dict:
    weight_n = weight_kg * G
    rho      = RHO_SL * density_ratio
    thrust_n = ac["maxThrust"] * density_ratio * ac.get("numEngines", 2)

    # Anti-ice / bleed corrections (small penalty)
    thrust_n *= 0.97  # nominal bleed extraction

    flap_cl = {"1": 2.2, "1 + F": 2.4, "2": 2.55, "3": 2.65, "FULL": 2.80}
    cl_max  = flap_cl.get(flap_config, 2.4)
    vs      = math.sqrt(2 * weight_n / (rho * ac["wingArea"] * cl_max))
    v_lof   = vs * 1.10

    friction = {"Dry": 0.04, "Wet": 0.05, "Standing Water": 0.065,
                "Slush": 0.06, "Compacted Snow": 0.05, "Ice": 0.02}
    mu = friction.get(runway_cond, 0.04)

    cd0       = ac.get("cd0", 0.024)
    e         = ac.get("oswald", 0.82)
    ar        = ac.get("aspectRatio", 10.0)
    cl_gr     = 0.6 * cl_max          # ground roll CL (flaps, AoA ~3°)
    cd_gr     = cd0 + cl_gr**2 / (math.pi * e * ar) + 0.015  # +gear drag
    s         = ac["wingArea"]

    # At average speed 0.7 * Vlof
    v_avg   = 0.7 * v_lof
    lift_avg = 0.5 * rho * v_avg**2 * s * cl_gr
    drag_avg = 0.5 * rho * v_avg**2 * s * cd_gr
    f_avg    = mu * (weight_n - lift_avg)
    net_force = thrust_n - drag_avg - f_avg
    accel    = max(net_force / weight_kg, 0.5)

    ground_roll = v_lof**2 / (2 * accel)

    # Wind correction (headwind reduces distance)
    wind_ms = wind_kt * 0.51444
    ground_roll *= max(0.7, 1 - wind_ms / v_lof * 0.5)

    # 35 ft screen clearance segment
    screen_dist = ground_roll * 0.18

    return {
        "groundRoll":    round(ground_roll),
        "screenDist":    round(screen_dist),
        "total":         round(ground_roll + screen_dist),
        "acceleration":  round(accel, 2),
        "timeToLiftoff": round(v_lof / accel, 1),
        "thrustN":       round(thrust_n),
    }


def calculate_landing_performance(ac: dict, weight_kg: float, density_ratio: float,
                                   runway_cond: str, autobrake: str) -> dict:
    weight_n = weight_kg * G
    rho      = RHO_SL * density_ratio
    s        = ac["wingArea"]
    cl_max_ld = 2.85  # full flaps

    vls  = math.sqrt(2 * weight_n / (rho * s * cl_max_ld)) * 1.23
    vref = vls
    vapp = vls + 5 * 0.51444   # +5kt wind additive
    vtd  = vapp * 0.97

    decel_map = {"LOW": 1.7, "MED": 3.0, "MAX": 6.0, "MAX AUTO": 6.0}
    # Runway condition corrections
    cond_factor = {"Dry": 1.0, "Wet": 0.85, "Standing Water": 0.7,
                   "Slush": 0.75, "Compacted Snow": 0.65, "Ice": 0.4}
    a_brake = decel_map.get(autobrake, 3.0) * cond_factor.get(runway_cond, 1.0)

    s_air        = 300    # m (50 ft threshold to TD)
    braking_roll = vtd**2 / (2 * a_brake)

    def ms_to_kt(v): return v / 0.51444

    return {
        "vls":        round(ms_to_kt(vls),  1),
        "vref":       round(ms_to_kt(vref), 1),
        "vapp":       round(ms_to_kt(vapp), 1),
        "vtd":        round(ms_to_kt(vtd),  1),
        "groundRoll": round(braking_roll),
        "airDist":    s_air,
        "total":      round(s_air + braking_roll),
        "decel":      round(a_brake, 2),
        "autobrake":  autobrake,
    }


def calculate_range(ac: dict, init_weight_kg: float, fuel_kg: float,
                    mach: float, alt_ft: float, atmo: dict) -> dict:
    tas      = mach * atmo["soundSpeed"]          # m/s
    tas_kt   = tas / 0.51444
    cd0      = ac.get("cd0",    0.024)
    e        = ac.get("oswald", 0.82)
    ar       = ac.get("aspectRatio", 10.0)
    s        = ac["wingArea"]
    rho      = atmo["density"]

    # Cruise CL
    wi_n    = init_weight_kg * G
    cl_cr   = wi_n / (0.5 * rho * tas**2 * s)
    cd_cr   = cd0 + cl_cr**2 / (math.pi * e * ar)
    ld_ratio = cl_cr / cd_cr

    # Breguet (c_g in 1/s: TSFC conversion kg/N·s)
    tsfc    = ac.get("tsfc", 1.6e-5)    # kg/N/s
    wf_n    = (init_weight_kg - fuel_kg) * G
    if wi_n <= wf_n or wf_n <= 0:
        range_m = 0
    else:
        range_m = (tas / tsfc) * ld_ratio * math.log(wi_n / wf_n)

    range_nm = range_m / 1852
    time_hrs = range_nm / tas_kt if tas_kt > 0 else 0

    return {
        "rangeNm":    round(range_nm),
        "timeHrs":    round(time_hrs, 2),
        "tasKt":      round(tas_kt,   1),
        "ldRatio":    round(ld_ratio, 2),
        "clCruise":   round(cl_cr,    4),
        "cdCruise":   round(cd_cr,    5),
    }


def calculate_flex_temp(ac: dict, weight_kg: float, required_m: float,
                         available_m: float, oat_c: float) -> dict:
    if available_m <= required_m:
        return {"flexTemp": None, "reduction": 0,
                "message": "Runway margin insufficient for flex"}

    margin = (available_m - required_m) / available_m
    # Simple linear assumption: 1% margin ≈ 0.5°C flex
    max_flex_delta = min(margin * 50, 35)
    flex_temp = min(oat_c + max_flex_delta, oat_c + 35, 60)

    return {
        "flexTemp":  round(flex_temp, 1),
        "reduction": round(max_flex_delta, 1),
        "message":   "FLEX available" if flex_temp > oat_c else "TOGA required",
    }


# ===========================================================================
# Aircraft Database
# ===========================================================================
AIRCRAFT_DB = {
    "A318-100": {
        "name": "Airbus A318-100", "engines": "2× CFM56-5B", "numEngines": 2,
        "maxThrust": 106750, "tsfc": 1.55e-5,
        "oew": 39500, "mtow": 68000, "mlw": 57500,
        "wingspan": 34.1, "wingArea": 122.6, "aspectRatio": 9.5, "oswald": 0.82, "cd0": 0.025,
        "thrRedAccAlt": 1500, "clmax": 2.6,
    },
    "A319-100": {
        "name": "Airbus A319-100", "engines": "2× CFM56-5B", "numEngines": 2,
        "maxThrust": 111206, "tsfc": 1.56e-5,
        "oew": 40800, "mtow": 75500, "mlw": 62500,
        "wingspan": 34.1, "wingArea": 122.6, "aspectRatio": 9.5, "oswald": 0.82, "cd0": 0.024,
        "thrRedAccAlt": 1500, "clmax": 2.6,
    },
    "A320-200": {
        "name": "Airbus A320-200", "engines": "2× CFM56-5B / IAE V2500", "numEngines": 2,
        "maxThrust": 120000, "tsfc": 1.58e-5,
        "oew": 42400, "mtow": 78000, "mlw": 66000,
        "wingspan": 35.8, "wingArea": 122.6, "aspectRatio": 10.46, "oswald": 0.83, "cd0": 0.024,
        "thrRedAccAlt": 1500, "clmax": 2.7,
    },
    "A321-200": {
        "name": "Airbus A321-200", "engines": "2× CFM56-5B4", "numEngines": 2,
        "maxThrust": 142340, "tsfc": 1.60e-5,
        "oew": 48500, "mtow": 93500, "mlw": 77800,
        "wingspan": 35.8, "wingArea": 122.6, "aspectRatio": 10.46, "oswald": 0.82, "cd0": 0.025,
        "thrRedAccAlt": 1500, "clmax": 2.7,
    },
    "A330-300": {
        "name": "Airbus A330-300", "engines": "2× Trent 772B", "numEngines": 2,
        "maxThrust": 316400, "tsfc": 1.45e-5,
        "oew": 120500, "mtow": 242000, "mlw": 185000,
        "wingspan": 60.3, "wingArea": 363.1, "aspectRatio": 10.0, "oswald": 0.85, "cd0": 0.022,
        "thrRedAccAlt": 2000, "clmax": 2.65,
    },
    "A340-300": {
        "name": "Airbus A340-300", "engines": "4× CFM56-5C4", "numEngines": 4,
        "maxThrust": 151200, "tsfc": 1.65e-5,
        "oew": 129500, "mtow": 276500, "mlw": 190000,
        "wingspan": 60.3, "wingArea": 363.1, "aspectRatio": 10.0, "oswald": 0.83, "cd0": 0.023,
        "thrRedAccAlt": 2000, "clmax": 2.65,
    },
    "A350-900": {
        "name": "Airbus A350-900", "engines": "2× Trent XWB-84", "numEngines": 2,
        "maxThrust": 374000, "tsfc": 1.30e-5,
        "oew": 142400, "mtow": 280000, "mlw": 205000,
        "wingspan": 64.75, "wingArea": 443.0, "aspectRatio": 9.49, "oswald": 0.87, "cd0": 0.019,
        "thrRedAccAlt": 2000, "clmax": 2.75,
    },
    "A380-800": {
        "name": "Airbus A380-800", "engines": "4× Trent 970B", "numEngines": 4,
        "maxThrust": 340000, "tsfc": 1.35e-5,
        "oew": 276800, "mtow": 575000, "mlw": 394000,
        "wingspan": 79.75, "wingArea": 845.0, "aspectRatio": 7.53, "oswald": 0.82, "cd0": 0.021,
        "thrRedAccAlt": 2500, "clmax": 2.80,
    },
}


# ===========================================================================
# METAR Proxy
# ===========================================================================
METAR_URLS = [
    "https://aviationweather.gov/api/data/metar?ids={icao}&format=raw",
    "https://tgftp.nws.noaa.gov/data/observations/metar/stations/{icao}.TXT",
]

def parse_metar(raw: str) -> dict:
    """Extract key values from a raw METAR string."""
    result = {"raw": raw.strip(), "temp": 15, "qnh": 1013, "windDir": 0,
              "windSpeed": 0, "visibility": "9999", "clouds": "SKC"}

    # Wind: 27012KT or 27012G18KT or VRB05KT
    m = re.search(r'(\d{3}|VRB)(\d{2,3})(?:G\d+)?KT', raw)
    if m:
        result["windDir"]   = 0 if m.group(1) == "VRB" else int(m.group(1))
        result["windSpeed"] = int(m.group(2))

    # Temp/Dew: 18/12 or M05/M10
    m = re.search(r'\b(M?\d{2})/(M?\d{2})\b', raw)
    if m:
        def parse_t(s):
            return -int(s[1:]) if s.startswith("M") else int(s)
        result["temp"]    = parse_t(m.group(1))
        result["dewpoint"] = parse_t(m.group(2))

    # QNH: Q1015 or A2992
    m = re.search(r'Q(\d{4})', raw)
    if m:
        result["qnh"] = int(m.group(1))
    else:
        m = re.search(r'A(\d{4})', raw)
        if m:
            result["qnh"] = round(int(m.group(1)) / 100 * 33.8639, 1)

    # Visibility
    m = re.search(r'\b(\d{4})\b', raw)
    if m:
        result["visibility"] = m.group(1)

    # Clouds
    m = re.search(r'(FEW|SCT|BKN|OVC)\d{3}', raw)
    if m:
        result["clouds"] = m.group(0)

    return result


# ===========================================================================
# History persistence
# ===========================================================================
def load_history():
    os.makedirs(os.path.dirname(HISTORY_FILE), exist_ok=True)
    if os.path.exists(HISTORY_FILE):
        with open(HISTORY_FILE, "r") as f:
            return json.load(f)
    return []


def save_history(records):
    os.makedirs(os.path.dirname(HISTORY_FILE), exist_ok=True)
    with open(HISTORY_FILE, "w") as f:
        json.dump(records, f, indent=2)


# ===========================================================================
# API Routes
# ===========================================================================

# ── Aircraft database ──────────────────────────────────────────────────────
@app.route("/api/aircraft")
def api_aircraft():
    # Return a safe copy (no internal keys exposed)
    return jsonify(AIRCRAFT_DB)


# ── Full performance calculation ───────────────────────────────────────────
@app.route("/api/calculate", methods=["POST"])
def api_calculate():
    body = request.get_json(force=True)

    ac_key       = body.get("acType", "A320-200")
    weight_kg    = float(body.get("weightKg", 65000))
    flap_config  = body.get("flapConfig", "1 + F")
    oat_c        = float(body.get("oatC", 15))
    qnh_hpa      = float(body.get("qnhHpa", 1013.25))
    elev_ft      = float(body.get("elevFt", 0))
    runway_len_m = float(body.get("runwayLenM", 3000))
    runway_cond  = body.get("runwayCond", "Dry")
    wind_hdg     = float(body.get("windDir", 0))
    wind_kt      = float(body.get("windKt", 0))
    runway_hdg   = float(body.get("runwayHdg", 0))
    autobrake    = body.get("autobrake", "MED")
    cruise_mach  = float(body.get("cruiseMach", 0.78))
    cruise_alt   = float(body.get("cruiseAltFt", 35000))
    fuel_kg      = float(body.get("fuelKg", 15000))

    ac = AIRCRAFT_DB.get(ac_key)
    if not ac:
        return jsonify({"error": f"Unknown aircraft: {ac_key}"}), 400

    # Clamp weight
    weight_kg = max(ac["oew"], min(weight_kg, ac["mtow"]))

    # Atmosphere at runway
    atmo = get_atmospheric_properties(elev_ft, oat_c, qnh_hpa)

    # Wind component on runway (headwind positive)
    angle_diff = math.radians((wind_hdg - runway_hdg + 360) % 360)
    headwind_kt = wind_kt * math.cos(angle_diff)
    crosswind_kt = abs(wind_kt * math.sin(angle_diff))

    # Cruise atmosphere
    cruise_atmo = get_atmospheric_properties(cruise_alt, -56.5, 226.32 / 100)
    if cruise_alt <= 36089:
        cruise_oat = 15 - 0.0019812 * cruise_alt
        cruise_qnh = 1013.25 * math.pow(1 - 6.8756e-6 * cruise_alt, 5.2561)
        cruise_atmo = get_atmospheric_properties(cruise_alt, cruise_oat, cruise_qnh)

    # Compute
    speeds = calculate_takeoff_speeds(ac, weight_kg, flap_config, atmo["densityRatio"])
    to_dist = calculate_takeoff_distance(ac, weight_kg, atmo["densityRatio"],
                                          runway_cond, headwind_kt, flap_config)
    ld_perf = calculate_landing_performance(ac, weight_kg * 0.85, atmo["densityRatio"],
                                             runway_cond, autobrake)
    flex    = calculate_flex_temp(ac, weight_kg, to_dist["total"], runway_len_m, oat_c)
    crz     = calculate_range(ac, weight_kg, fuel_kg, cruise_mach, cruise_alt, cruise_atmo)

    # V1 derivation
    v1_raw = speeds["vr"] - 4
    v1     = round(max(speeds["vs"] * 1.05, min(v1_raw, speeds["vr"])), 1)

    result = {
        "acKey":        ac_key,
        "acName":       ac["name"],
        "timestamp":    datetime.now(timezone.utc).isoformat(),
        "inputs": {
            "weightKg":    weight_kg,
            "flapConfig":  flap_config,
            "oatC":        oat_c,
            "qnhHpa":      qnh_hpa,
            "elevFt":      elev_ft,
            "runwayLenM":  runway_len_m,
            "runwayCond":  runway_cond,
            "headwindKt":  round(headwind_kt, 1),
            "crosswindKt": round(crosswind_kt, 1),
        },
        "atmosphere":   atmo,
        "vSpeeds": {
            "v1":  v1,
            "vr":  speeds["vr"],
            "v2":  speeds["v2"],
            "vs":  speeds["vs"],
            "greenDot":    speeds["greenDot"],
            "vFlapRetract":speeds["vFlapRetract"],
            "vSlatRetract":speeds["vSlatRetract"],
        },
        "takeoff":   to_dist,
        "landing":   ld_perf,
        "flexTemp":  flex,
        "cruise":    crz,
    }

    return jsonify(result)


# ── METAR Proxy ────────────────────────────────────────────────────────────
AIRPORT_ELEVATIONS = {
    "LFPG": 392, "EGLL": 83,  "KJFK": 13,  "KLAX": 126, "OMDB": 62,
    "VABB": 37,  "ZBAA": 116, "RJTT": 35,  "YSSY": 21,  "EDDF": 364,
    "LEMD": 2004,"LIRF": 14,  "EHAM": -11, "LTBA": 157, "WSSS": 22,
    "VIDP": 777, "RKSI": 23,  "VTBS": 5,   "FAOR": 5557,"GMMN": 633,
}

@app.route("/api/metar/<icao>")
def api_metar(icao: str):
    icao = icao.upper().strip()
    if len(icao) != 4 or not icao.isalnum():
        return jsonify({"error": "Invalid ICAO code"}), 400

    raw_metar = None
    error_msg = None

    # Try real weather sources
    for url_tmpl in METAR_URLS:
        try:
            url = url_tmpl.format(icao=icao)
            r = requests.get(url, timeout=5)
            if r.status_code == 200:
                text = r.text.strip()
                # NOAA file has a date line first
                lines = [l.strip() for l in text.splitlines() if l.strip()]
                for line in lines:
                    if line.startswith(icao):
                        raw_metar = line
                        break
                if raw_metar:
                    break
        except Exception as e:
            error_msg = str(e)

    # Fallback: generate plausible mock METAR
    if not raw_metar:
        import random
        wind_dir = random.randint(0, 35) * 10
        wind_spd = random.randint(3, 18)
        temp     = random.randint(5, 32)
        dew      = temp - random.randint(3, 12)
        qnh      = random.randint(1005, 1025)
        vis      = "9999"
        clouds   = random.choice(["FEW025", "SCT020", "BKN030", "SKC"])
        utc_h    = datetime.now(timezone.utc).strftime("%d%H%M")
        raw_metar = f"{icao} {utc_h}Z {wind_dir:03d}{wind_spd:02d}KT {vis} {clouds} {temp:02d}/{dew:02d} Q{qnh}"

    parsed = parse_metar(raw_metar)
    parsed["icao"]       = icao
    parsed["elevation"]  = AIRPORT_ELEVATIONS.get(icao, 100)
    parsed["source"]     = "live" if not error_msg else "mock"

    return jsonify(parsed)


# ── Calculation History ────────────────────────────────────────────────────
@app.route("/api/history", methods=["GET"])
def api_history_get():
    records = load_history()
    return jsonify(records[-50:])   # last 50


@app.route("/api/history", methods=["POST"])
def api_history_post():
    body    = request.get_json(force=True)
    records = load_history()
    record  = {
        "id":        str(uuid.uuid4()),
        "savedAt":   datetime.now(timezone.utc).isoformat(),
        "acName":    body.get("acName", "Unknown"),
        "weightKg":  body.get("weightKg"),
        "v1":        body.get("v1"),
        "vr":        body.get("vr"),
        "v2":        body.get("v2"),
        "rangeNm":   body.get("rangeNm"),
        "summary":   body.get("summary", ""),
    }
    records.append(record)
    save_history(records)
    return jsonify(record), 201


@app.route("/api/history/<entry_id>", methods=["DELETE"])
def api_history_delete(entry_id: str):
    records = load_history()
    records = [r for r in records if r.get("id") != entry_id]
    save_history(records)
    return jsonify({"deleted": entry_id})


# ── Health check ───────────────────────────────────────────────────────────
@app.route("/api/health")
def api_health():
    return jsonify({
        "status":  "ok",
        "version": "1.0.0",
        "time":    datetime.now(timezone.utc).isoformat(),
        "aircraft": list(AIRCRAFT_DB.keys()),
    })


# ===========================================================================
# Entry point
# ===========================================================================
if __name__ == "__main__":
    print()
    print("=" * 60)
    print("  Airbus Flight Deck Performance Calculator — Backend")
    print("  Server: http://localhost:5000")
    print("  API:    http://localhost:5000/api/health")
    print("=" * 60)
    print()
    app.run(host="0.0.0.0", port=5000, debug=True)
