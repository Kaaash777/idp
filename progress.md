# 📘 Project Progress — Airbus Flight Deck Performance Calculator
### IDP | Integrated Design Project | 2026

---

## 🗂️ Project Overview

A premium, fully interactive **web-based aircraft performance calculator** styled around the Airbus glass cockpit philosophy. Built entirely with vanilla HTML, CSS, and ES Modules (no framework). Features a simulated Airbus MCDU, real-time aerodynamic calculations, live METAR weather fetching, and a WebGL animated background.

**Live at:** `http://localhost:8080/index.html`
**Project path:** `c:/Users/Priyesh Singh/OneDrive/Desktop/idp/`

---

## ✅ What We've Built

### Phase 1 — Core Architecture

| File | Purpose | Status |
|------|---------|--------|
| `index.html` | Full page layout — header, MCDU, planning form, charts, formula panel | ✅ Done |
| `index.css` | Dark cockpit glassmorphism theme, MCDU bezel, CRT screen, formula cards | ✅ Done |
| `app.js` | UI controller, state machine, MCDU page manager, SVG renderer | ✅ Done |
| `physics.js` | Complete aerodynamic + thermodynamic calculation engine | ✅ Done |
| `aircraftData.js` | Aircraft database: A318 → A380 with real aerodynamic coefficients | ✅ Done |
| `metar.js` | 25-airport ICAO DB, METAR parser, live NOAA weather fetch | ✅ Done |
| `RippleGrid.js` | WebGL animated ripple grid background (OGL + GLSL shader) | ✅ Done |

---

### Phase 2 — Features Implemented

#### Planning Form
- Aircraft type selector (A318-100, A319-100, A320-200, A321-200, A330-300, A340-300, A350-900, A380-800)
- Gross weight input with kg / lbs unit toggle
- Centre of Gravity in % MAC
- Flap/slat configuration (1 / 1+F / 2 / 3 / FULL)
- Anti-ice and Air Conditioning settings (engine bleed corrections)
- Airport ICAO + GET METAR & APT/DATA button
- Runway length (m/ft), heading, condition, airport elevation
- QNH (hPa / inHg with auto-conversion), OAT, Wind (direction + speed)
- Cruise inputs: Mach, altitude (ft), fuel weight

#### Airbus MCDU Simulator
- CSS-modelled Thales MCDU bezel with corner rivets and 3D depth
- Green phosphor CRT screen with scanline overlay and flicker animation
- **4 active pages:**
  - `PERF (TAKE OFF)` — V1, VR, V2, FLP RETR, SLT RETR, Green Dot, TRANS ALT, THR RED/ACC, TO SHIFT, FLAPS/THS, FLEX TO TEMP, ENG OUT ACC
  - `PERF (APPR/LAND)` — VLS, VREF, VAPP, Autobrake, Runway Cond, Decel Rate, Landing Roll, Total Distance
  - `PROG (CRUISE RANGE)` — Init Weight, Fuel, Mach, Altitude, Range (NM), Flight Time, TAS, L/D, Density, Density Altitude
  - `DATA (SPECIFICATIONS)` — Aircraft name, engines, thrust, OEW, MTOW, wingspan, wing area, AR, TSFC, Oswald efficiency
- 6L + 6R Line Select Keys (LSK) — paste scratchpad into V1/VR/V2/Flex/THS/autobrake
- Full alphanumeric keypad (A–Z, 0–9, CLR, SP, /, +/-, ?)
- Physical keyboard pass-through to scratchpad
- Blinking cursor on scratchpad

#### Physics Visualizer (3 chart tabs)
- **Takeoff Run Profile** — runway surface, ground roll arc, 35 ft hurdle, aircraft vector, overrun warning
- **Aerodynamic Drag & Power Curve** — total/induced/parasite drag, thrust available, flex thrust, Green Dot marker
- **Landing Deceleration Profile** — glideslope descent, touchdown, braking run, overrun warning

#### WebGL Ripple Grid Background
- Ported from React + OGL to vanilla ES Module
- Full-viewport fixed background (z-index: -1)
- GLSL fragment shader: animated ripple grid, mouse-reactive waves, vignette, glow
- Config: gridColor #5227FF, rippleIntensity 0.05, gridThickness 15, gridSize 10
- Tracks mouse globally across full page

#### Aerodynamics Formula Reference Panel
- 12 formula cards with KaTeX-rendered mathematical notation
- Hover lift + cyan glow animation on each card
- Footer "Formula Reference" link anchors to this section

---

## 📐 Aerodynamics Formulas Implemented / Referenced

### 1. Lift Force

**L = (1/2) × rho × V² × S × C_L**

Definition: Aerodynamic force perpendicular to the freestream that supports the aircraft in flight.

- rho = Air density (kg/m³)
- V = True airspeed (m/s)
- S = Wing reference area (m²)
- C_L = Lift coefficient

---

### 2. Drag Force

**D = (1/2) × rho × V² × S × C_D**

Definition: Aerodynamic resistance force acting opposite to the direction of flight.

- C_D = Drag coefficient
- D = Drag force (N)

---

### 3. Lift Coefficient

**C_L = L / (0.5 × rho × V² × S)**

Definition: Dimensionless number representing the lift-producing capability of an airfoil. Increases with angle of attack until stall.

---

### 4. Drag Coefficient

**C_D = D / (0.5 × rho × V² × S)**

Definition: Dimensionless number representing aerodynamic drag characteristics of the airfoil.

---

### 5. Oswald Drag Polar

**C_D = C_D0 + C_L² / (pi × e × AR)**

Definition: Parabolic drag model separating parasite drag (fixed) from lift-induced drag (varies with C_L²).

- C_D0 = Zero-lift (parasite) drag coefficient
- e = Oswald span efficiency factor (0–1)
- AR = Wing aspect ratio

---

### 6. Aspect Ratio

**AR = b² / S**

Definition: Ratio of wingspan squared to wing area. Higher AR yields less induced drag and better L/D.

- b = Wingspan (m)
- S = Wing area (m²)

> Example — A320-200: b = 35.8 m, S = 122.6 m² → AR = 10.46

---

### 7. Lift-to-Drag Ratio (Aerodynamic Efficiency)

**L/D = C_L / C_D**

Maximum L/D occurs when: **C_L = sqrt(pi × e × AR × C_D0)**

Typical Airbus values:

| Aircraft | Max L/D |
|----------|---------|
| A320-200 | ~17 |
| A350-900 | ~21 |
| A380-800 | ~20 |

---

### 8. Stall Speed

**V_s = sqrt(2W / (rho × S × C_Lmax))**

Definition: Minimum speed at which the aircraft can maintain level flight. Below Vs, lift is less than weight and the aircraft stalls.

- W = Aircraft weight (N = kg × 9.80665)
- C_Lmax = Maximum lift coefficient (with flaps deployed)

> Implementation: Used in `physics.js → calculateTakeoffSpeeds()` as baseline from which VR and V2 are derived.

---

### 9. V-Speed Derivations

| Speed | Relation | Meaning |
|-------|---------|---------|
| V_LOF (lift-off) | 1.10 × Vs | Speed at which aircraft leaves ground |
| VR (rotation) | 1.14–1.20 × Vs + weight factor | Speed to initiate nose-up rotation |
| V2 (takeoff safety) | max(VR+3, 1.20×Vs+2) | Minimum safe climb speed |
| V1 (decision) | bounded VMCG ≤ V1 ≤ VR | Point of no return for rejected takeoff |
| Green Dot | optimal C_L speed | Best L/D speed for engine-out climb |
| VLS (lowest select) | 1.23 × Vs (landing config) | Minimum selectable speed on approach |
| VAPP (approach) | VLS + wind additive | Target approach speed |

---

### 10. Takeoff Ground Roll

**S_G = V_LOF² / (2 × a_mean)**

Mean acceleration:
**a_mean = (T − D − mu × (W − L)) / m**

- mu = Runway friction coefficient (Dry: 0.04 / Wet: 0.05 / Ice: 0.02)
- T = Net engine thrust (N), density-corrected
- m = Aircraft mass (kg)

---

### 11. Landing Stopping Distance

**S_L = S_air + V_TD² / (2 × a_brake)**

- S_air ≈ 300 m (50 ft obstacle crossing to touchdown)
- a_brake = deceleration from autobrake + spoilers + thrust reversers

| Autobrake Mode | Deceleration |
|---------------|-------------|
| LOW | 1.7 m/s² |
| MED | 3.0 m/s² |
| MAX | 6.0 m/s² |

---

### 12. Thrust — Jet Engine Momentum Equation

**T = m_dot × (V_e − V_0) + (P_e − P_0) × A_e**

Definition: Propulsive force from Newton's 2nd Law applied to the jet engine control volume.

- m_dot = Mass flow rate (kg/s)
- V_e = Exhaust velocity (m/s)
- V_0 = Flight (intake) velocity (m/s)
- P_e − P_0 = Exit vs. ambient pressure differential (Pa)
- A_e = Nozzle exit area (m²)

---

### 13. Density Altitude

**rho = P / (R × T)** (ISA barometric model)

**h_rho = h_pressure + 118.8 × (T_OAT − T_ISA)**

> Used in the calculator to correct thrust and stall speed for non-standard day conditions.

---

### 14. Breguet Range Equation

**R = (V / c_g) × (L/D) × ln(W_i / W_f)**

Definition: Theoretical maximum range of a jet aircraft. Rewards high L/D and fuel-light airframes.

- c_g = Thrust-specific fuel consumption (kg/N·s)
- V = True airspeed (m/s)
- W_i = Initial total weight (N)
- W_f = Final (zero fuel) weight (N)

---

### 15. Flex Temperature (Assumed Temperature Method)

If available runway margin > required, thrust can be reduced:

**T_FLEX = T_OAT + delta_T_correction**

Limits:
- FLEX must not exceed ISA + 55°C
- Thrust must remain at or above 75% of TOGA thrust

---

## 🏗️ Physics Engine API Summary (physics.js)

```
getAtmosphericProperties(elevFt, tempC, qnhHpa)
  → { pressure, density, tempK, densityAlt, soundSpeed }

calculateTakeoffSpeeds(ac, weightKg, flapConfig, densityRatio)
  → { vs, vLof, vr, v2, greenDot, vFlapRetract, vSlatRetract }

calculateTakeoffDistance(ac, weightKg, thrustN, densityRatio, runwayCond, windComponent)
  → { groundRoll, total, acceleration, timeToLiftoff }

calculateLandingPerformance(ac, weightKg, densityRatio, runwayCond, autobrake)
  → { vls, vref, vapp, vtd, groundRoll, total, deceleration }

calculateRange(ac, initialWeightKg, fuelWeightKg, mach, altFt, atmosphere)
  → { rangeNm, flightTimeHrs, tas, ld }

calculateFlexTemp(ac, weightKg, requiredDist, availableDist, oat)
  → { flexTemp, thrustReduction }
```

---

## 🎨 Design System

| Token | Value |
|-------|-------|
| Background | #090c10 (near-black) |
| Card Background | rgba(22, 28, 38, 0.70) with blur(12px) |
| Airbus Cyan | #00d2ff |
| Ripple Purple | #5227FF |
| MCDU Green | #00ff66 |
| MCDU Cyan | #00e5ff |
| MCDU Magenta | #ff007f |
| CRT Background | #020606 |
| Fonts | Outfit (headings) · Inter (UI) · Share Tech Mono (CRT/data) |

---

## 🔜 Possible Next Steps

- [ ] Add more formula cards (Mach number, dynamic pressure, temperature ratios, climb rate)
- [ ] Export results as a PDF performance sheet
- [ ] Add V-speed envelope diagram (V-n diagram)
- [ ] Add a wind rose diagram for crosswind component calculation
- [ ] Persist last used values to localStorage
- [ ] Add a 3D aircraft silhouette animation on takeoff/landing profile
- [ ] Mobile responsive MCDU layout
