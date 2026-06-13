/**
 * Aerodynamics and Physics Engine for Airbus Performance Calculator
 */

// Constants
const G = 9.80665; // gravity m/s^2
const R_AIR = 287.05; // gas constant J/(kg*K)
const RHO_SEA_LEVEL = 1.225; // kg/m^3 standard sea level density

/**
 * Calculates atmospheric properties based on altitude, temperature, and QNH pressure.
 * @param {number} elevationFt - Airport elevation in feet
 * @param {number} tempC - Temperature in degrees Celsius
 * @param {number} qnhHpa - Pressure setting in hPa (millibars)
 * @returns {object} { pressurePa, tempK, density, densityAltitude }
 */
export function getAtmosphericProperties(elevationFt, tempC, qnhHpa) {
  const elevationM = elevationFt * 0.3048;
  const tempK = tempC + 273.15;
  
  // Sea level pressure in Pa
  const pSeaPa = qnhHpa * 100;
  
  // Standard atmospheric model: pressure decreases with altitude
  // P = P0 * (1 - L*h/T0)^5.25588
  // Under standard lapse rate of 0.0065 K/m
  const pressurePa = pSeaPa * Math.pow(1 - 2.25577e-5 * elevationM, 5.25588);
  
  // Air density: rho = P / (R * T)
  const density = pressurePa / (R_AIR * tempK);
  
  // Calculate Density Altitude: elevation adjusted for non-standard temperature & pressure
  // Approx: DA = Pressure_Alt + 120 * (OAT - ISA_Temp)
  const isaTempAtAlt = 15 - 1.98 * (elevationFt / 1000);
  const pressureAlt = elevationFt + (1013.25 - qnhHpa) * 30; // standard pressure correction
  const densityAltitude = pressureAlt + 120 * (tempC - isaTempAtAlt);
  
  return {
    pressurePa,
    tempK,
    density,
    densityAltitude: Math.max(0, Math.round(densityAltitude))
  };
}

/**
 * Calculates V-speeds (V1, VR, V2) and stall speed.
 * @param {object} ac - Aircraft specifications object
 * @param {number} weightKg - Current gross weight in kg
 * @param {string} flapSetting - Configuration selector ('1', '1 + F', '2', '3', 'FULL')
 * @param {object} atmos - Atmospheric properties from getAtmosphericProperties
 * @param {number} runwayLengthM - Runway length in meters
 * @param {string} runwayCond - Runway condition ('Dry', 'Wet', 'Ice', 'Slush')
 * @param {number} headwindKt - Wind component down runway in knots (negative for tailwind)
 * @returns {object} { vStall, v1, vr, v2, vF, vS, vGD }
 */
export function calculateTakeoffSpeeds(ac, weightKg, flapSetting, atmos, runwayLengthM, runwayCond, headwindKt) {
  const S_area = ac.wingArea;
  const clMax = ac.clMax[flapSetting] || 1.8;
  const rho = atmos.density;
  
  // Stall Speed: Vs = sqrt( (2 * W * g) / (rho * S * ClMax) )
  const vStallMps = Math.sqrt((2 * weightKg * G) / (rho * S_area * clMax));
  const vStallKt = vStallMps * 1.94384;
  
  // Reference stall speeds for flap configs (to compute retraction speeds)
  const vsCleanMps = Math.sqrt((2 * weightKg * G) / (rho * S_area * 1.35));
  const vsFlaps1Mps = Math.sqrt((2 * weightKg * G) / (rho * S_area * 1.55));
  const vsFlaps2Mps = Math.sqrt((2 * weightKg * G) / (rho * S_area * 2.05));
  
  const vsCleanKt = vsCleanMps * 1.94384;
  const vsFlaps1Kt = vsFlaps1Mps * 1.94384;
  const vsFlaps2Kt = vsFlaps2Mps * 1.94384;
  
  // VR (Rotation speed): standard ratio of 1.15 to 1.25 times stall speed
  let vr = vStallKt * 1.14 + (weightKg / ac.mtow) * 8;
  
  // V2 (Takeoff safety speed): at least 1.2 * Vs for takeoff flap config
  let v2 = Math.max(vr + 3, vStallKt * 1.20 + 2);
  
  // V1 (Decision speed): depends on weight, runway length, runway condition
  // V1 is bounded: Vmcg <= V1 <= Vr.
  // Minimum ground control speed Vmcg (around 110-115 kt for A320)
  const isA380 = ac.name.includes("A380");
  const isWidebody = ac.name.includes("A330") || ac.name.includes("A350");
  const vmcg = isA380 ? 122 : (isWidebody ? 116 : 110);
  
  let v1 = vr - 2;
  
  // Penalize V1 on shorter runways or poor runway conditions (need lower speed to stop)
  const lengthPenalty = Math.max(0, (2500 - runwayLengthM) * 0.015);
  
  let condPenalty = 0;
  if (runwayCond === "Wet") condPenalty = 4;
  else if (runwayCond === "Standing Water") condPenalty = 8;
  else if (runwayCond === "Slush") condPenalty = 10;
  else if (runwayCond === "Compacted Snow") condPenalty = 6;
  else if (runwayCond === "Ice") condPenalty = 15;
  
  v1 = v1 - lengthPenalty - condPenalty;
  
  // Ensure bounds
  v1 = Math.max(vmcg, Math.min(v1, vr));
  
  // Wind adjustments: headwind helps accelerate, tailwind hurts.
  // Performance calculations adjust speeds slightly for flight director targets.
  if (headwindKt < 0) { // Tailwind
    vr += Math.abs(headwindKt) * 0.2;
    v2 += Math.abs(headwindKt) * 0.2;
    v1 -= Math.abs(headwindKt) * 0.1;
  }
  
  // Retraction speeds:
  // F speed: Minimum speed at which flaps can be retracted from 2 or 3 to 1.
  // Typically F = 1.3 * Vs_flaps2 or similar.
  const vF = vsFlaps2Kt * 1.28;
  
  // S speed: Minimum speed at which slats can be retracted from 1+F to clean.
  // Typically S = 1.22 * Vs_flaps1.
  const vS = vsFlaps1Kt * 1.22;
  
  // Green Dot (GD) Speed: best lift-to-drag speed in clean configuration
  // Analytical optimal: Cl = sqrt(pi * AR * e * Cd0)
  const clGD = Math.sqrt(Math.PI * ac.aspectRatio * ac.oswaldEfficiency * ac.cd0);
  const vGDMps = Math.sqrt((2 * weightKg * G) / (rho * S_area * clGD));
  const vGD = vGDMps * 1.94384;
  
  return {
    vStall: Math.round(vStallKt),
    v1: Math.round(v1),
    vr: Math.round(vr),
    v2: Math.round(v2),
    vF: Math.round(vF),
    vS: Math.round(vS),
    vGD: Math.round(vGD)
  };
}

/**
 * Calculates Takeoff Distance based on engine thrust and aerodynamic forces.
 * @param {object} ac - Aircraft specifications object
 * @param {number} weightKg - Current gross weight in kg
 * @param {string} flapSetting - Configuration selector ('1', '1 + F', '2', '3', 'FULL')
 * @param {object} atmos - Atmospheric properties from getAtmosphericProperties
 * @param {string} runwayCond - Runway condition ('Dry', 'Wet', 'Ice', 'Slush')
 * @param {number} headwindKt - Wind component down runway in knots (negative for tailwind)
 * @param {number} flexTempC - Flex temperature setting (null/0 for max thrust)
 * @returns {object} { takeoffDistance, accelMps2, timeToLofSec }
 */
export function calculateTakeoffDistance(ac, weightKg, flapSetting, atmos, runwayCond, headwindKt, flexTempC) {
  const rho = atmos.density;
  const S_area = ac.wingArea;
  const clMax = ac.clMax[flapSetting] || 1.8;
  
  // Lift-off speed: approx 1.15 * Stall speed
  const vStallMps = Math.sqrt((2 * weightKg * G) / (rho * S_area * clMax));
  const vLofMps = vStallMps * 1.15;
  
  // Runway friction coefficient
  let mu = 0.020; // Dry asphalt
  if (runwayCond === "Wet") mu = 0.040;
  else if (runwayCond === "Compacted Snow") mu = 0.060;
  else if (runwayCond === "Standing Water") mu = 0.070;
  else if (runwayCond === "Slush") mu = 0.085;
  else if (runwayCond === "Ice") mu = 0.120;
  
  // Calculate thrust available
  // Thrust decays with density altitude: T = T0 * (rho / rho0)^0.7
  const isA380 = ac.name.includes("A380");
  const numEngines = isA380 ? 4 : 2;
  let thrustTotalMax = ac.maxThrust * numEngines;
  
  let thrustActual = thrustTotalMax * Math.pow(rho / RHO_SEA_LEVEL, 0.7);
  
  // Apply flex temp thrust reduction (if flex temp is greater than actual temp)
  const actualTempC = atmos.tempK - 273.15;
  if (flexTempC && flexTempC > actualTempC) {
    // 0.6% reduction per degree Celsius above actual temp, capped at 25% reduction
    const tempDiff = flexTempC - actualTempC;
    const reductionFactor = Math.max(0.75, 1 - 0.0055 * tempDiff);
    thrustActual *= reductionFactor;
  }
  
  // To evaluate takeoff ground roll distance, we analyze the net forces at the average speed
  // A standard approximation is evaluating forces at V_mean = 0.707 * V_LOF
  const vMean = 0.707 * vLofMps;
  
  // Lift during roll: angle of attack is low, assume Cl is 15% of ClMax
  const liftMean = 0.15 * clMax * 0.5 * rho * Math.pow(vMean, 2) * S_area;
  
  // Drag during roll: D = (Cd0 + Cd_flaps + Cl^2 / (pi * AR * e)) * 1/2 * rho * V^2 * S
  const cdFlap = ac.cdFlaps[flapSetting] || 0.02;
  const cdRoll = ac.cd0 + cdFlap + Math.pow(0.15 * clMax, 2) / (Math.PI * ac.aspectRatio * ac.oswaldEfficiency);
  const dragMean = cdRoll * 0.5 * rho * Math.pow(vMean, 2) * S_area;
  
  // Friction: Ff = mu * (W * g - Lift)
  const normalForce = Math.max(0, weightKg * G - liftMean);
  const frictionForce = mu * normalForce;
  
  // Net accelerating force: Fnet = Thrust - Drag - Friction
  const fNet = thrustActual - dragMean - frictionForce;
  
  // Mean Acceleration
  const accel = fNet / weightKg;
  
  // Ground roll distance without wind: S = V_LOF^2 / (2 * a)
  let groundRoll = Math.pow(vLofMps, 2) / (2 * accel);
  
  // Wind correction:
  // V_LOF_ground = V_LOF - V_wind_head
  // S_wind = S_no_wind * (V_LOF - V_wind_head)^2 / V_LOF^2
  const headwindMps = headwindKt * 0.514444;
  const windFactor = Math.pow(Math.max(0.1, vLofMps - headwindMps) / vLofMps, 2);
  groundRoll = groundRoll * windFactor;
  
  // Add 15% margin for air transition to 35ft screen height
  const totalTakeoffDistance = groundRoll * 1.15;
  const timeToLof = vLofMps / accel;
  
  return {
    groundRoll: Math.round(groundRoll),
    takeoffDistance: Math.round(totalTakeoffDistance),
    accelMps2: parseFloat(accel.toFixed(2)),
    timeToLofSec: Math.round(timeToLof)
  };
}

/**
 * Calculates Landing Performance Speeds and Distances.
 * @param {object} ac - Aircraft specifications object
 * @param {number} weightKg - Current weight in kg
 * @param {string} flapSetting - Configuration selector ('3', 'FULL')
 * @param {object} atmos - Atmospheric properties
 * @param {string} runwayCond - Runway condition ('Dry', 'Wet', 'Ice', 'Slush')
 * @param {number} headwindKt - Wind component in knots
 * @param {string} brakingMode - 'MAX', 'MED', 'LOW', 'MANUAL'
 * @returns {object} { vApp, vRef, vls, groundRoll, landingDistance, deceleration }
 */
export function calculateLandingPerformance(ac, weightKg, flapSetting, atmos, runwayCond, headwindKt, brakingMode) {
  const S_area = ac.wingArea;
  const clMax = ac.clMax[flapSetting] || 2.45;
  const rho = atmos.density;
  
  // Stall speed in landing config: Vs = sqrt( (2 * W * g) / (rho * S * ClMax) )
  const vStallMps = Math.sqrt((2 * weightKg * G) / (rho * S_area * clMax));
  const vStallKt = vStallMps * 1.94384;
  
  // Lowest Selectable Speed VLS = 1.23 * Vs in landing config
  const vls = vStallKt * 1.23;
  
  // VREF (Reference landing speed at 50ft screen height): VREF = VLS
  const vRef = vls;
  
  // VAPP (Approach Speed): VAPP = VREF + wind correction
  // Airbus standard: wind correction = max(5, min(15, 1/3 headwind component))
  const windCorrection = Math.max(ac.defaultVrefBonus || 5, Math.min(15, headwindKt / 3));
  const vApp = vRef + windCorrection;
  
  // Deceleration constants based on braking mode and runway condition
  // Dry runway braking friction
  let muBase = 0.35; // MANUAL
  if (brakingMode === "MAX") muBase = 0.30;
  else if (brakingMode === "MED") muBase = 0.20;
  else if (brakingMode === "LOW") muBase = 0.13;
  
  // Runway condition multiplier
  let conditionFactor = 1.0;
  if (runwayCond === "Wet") conditionFactor = 0.60;
  else if (runwayCond === "Compacted Snow") conditionFactor = 0.45;
  else if (runwayCond === "Standing Water") conditionFactor = 0.35;
  else if (runwayCond === "Slush") conditionFactor = 0.30;
  else if (runwayCond === "Ice") conditionFactor = 0.18;
  
  const muBraking = muBase * conditionFactor;
  
  // Average landing speed during braking run is approx V_mean = 0.707 * V_TD
  // Touchdown speed V_TD is approx 0.95 * V_APP (due to flare deceleration)
  const vTD = (vApp - 3) * 0.514444; // in m/s
  const vMean = 0.707 * vTD;
  
  // Spoilers create massive drag and dump lift to put weight on the wheels
  // Cd_spoilers = 0.12, Cl_spoilers = -0.1
  const clLanding = 0.05; // dumped lift
  const cdLanding = ac.cd0 + (ac.cdFlaps[flapSetting] || 0.05) + 0.12;
  
  const liftMean = clLanding * 0.5 * rho * Math.pow(vMean, 2) * S_area;
  const dragMean = cdLanding * 0.5 * rho * Math.pow(vMean, 2) * S_area;
  
  // Deceleration forces: Braking friction + Aero drag + Reverse thrust
  const normalForce = Math.max(0, weightKg * G - liftMean);
  const frictionForce = muBraking * normalForce;
  
  // Reversers: assume they provide a constant force equal to 12% of max thrust
  const isA380 = ac.name.includes("A380");
  const numEngines = isA380 ? 4 : 2;
  const reverseForce = ac.maxThrust * numEngines * 0.08;
  
  const fDecel = frictionForce + dragMean + reverseForce;
  const decel = fDecel / weightKg;
  
  // Landing roll: S = V_TD_ground^2 / (2 * decel)
  const headwindMps = headwindKt * 0.514444;
  const vTDGround = Math.max(5.0, vTD - headwindMps);
  
  const groundRoll = Math.pow(vTDGround, 2) / (2 * decel);
  
  // Air transition distance from 50ft screen height to touchdown (around 300 meters)
  const airDistance = 300;
  
  const totalLandingDistance = groundRoll + airDistance;
  
  return {
    vls: Math.round(vls),
    vRef: Math.round(vRef),
    vApp: Math.round(vApp),
    groundRoll: Math.round(groundRoll),
    landingDistance: Math.round(totalLandingDistance),
    deceleration: parseFloat(decel.toFixed(2))
  };
}

/**
 * Calculates Cruise Range based on Breguet Range Equation for Jets.
 * R = (V / c) * (L/D) * ln(W_initial / W_final)
 * @param {object} ac - Aircraft specifications
 * @param {number} initialWeightKg - Initial cruise weight in kg
 * @param {number} fuelWeightKg - Total usable fuel weight in kg
 * @param {number} cruiseAltFt - Cruise altitude in feet
 * @param {number} cruiseMach - Cruise speed in Mach
 * @returns {object} { rangeNm, cruiseSpeedKt, ldRatio, flightTimeHours }
 */
export function calculateRange(ac, initialWeightKg, fuelWeightKg, cruiseAltFt, cruiseMach) {
  // Speed of sound at cruise altitude
  // Vs = sqrt(gamma * R * T)
  // At cruise altitudes (e.g. 35000 ft), ISA temperature is -54.3 degC (218.8 K)
  // Temperature model: T = 15 - 1.98 * alt/1000
  // Capped at -56.5 degC above tropopause (36089 ft)
  const alt = Math.min(36089, cruiseAltFt);
  const tempC = 15 - 1.98 * (alt / 1000);
  const tempK = tempC + 273.15;
  const soundSpeedMps = Math.sqrt(1.4 * R_AIR * tempK);
  const cruiseSpeedMps = cruiseMach * soundSpeedMps;
  const cruiseSpeedKt = cruiseSpeedMps * 1.94384;
  
  // Final cruise weight
  const finalWeightKg = initialWeightKg - fuelWeightKg;
  
  // Lift to Drag Ratio: L/D. In steady level flight, Lift = Weight = W * g
  // Calculate average weight
  const avgWeightKg = (initialWeightKg + finalWeightKg) / 2;
  const lift = avgWeightKg * G;
  
  // Under standard cruise, density at cruiseAltFt:
  const pSeaPa = 101325;
  const atmosTempK = 288.15 - 0.0065 * (cruiseAltFt * 0.3048);
  const pressurePa = pSeaPa * Math.pow(1 - 2.25577e-5 * (cruiseAltFt * 0.3048), 5.25588);
  const rho = pressurePa / (R_AIR * (cruiseAltFt > 36089 ? 216.65 : atmosTempK));
  
  // Cl = L / (1/2 * rho * V^2 * S)
  const cl = lift / (0.5 * rho * Math.pow(cruiseSpeedMps, 2) * ac.wingArea);
  
  // Cd = Cd0 + Cl^2 / (pi * AR * e)
  const cd = ac.cd0 + Math.pow(cl, 2) / (Math.PI * ac.aspectRatio * ac.oswaldEfficiency);
  
  const ldRatio = cl / cd;
  
  // TSFC in fuel consumption per second per Newton of thrust:
  // ac.tsfc is in lb/(lbf*h) which is approx: 1.0 lb/(lbf*h) = 2.83e-5 kg/(N*s)
  // 1 lb/(lbf*h) = 1/3600 h^-1 = 2.777e-4 s^-1 in mass units.
  // Converting TSFC from lb/(lbf*h) to kg/(N*s): tsfc_kg_Ns = TSFC * (0.45359 / (4.448 * 3600)) = TSFC * 2.8325e-5
  const tsfcKgNs = ac.tsfc * 2.8325e-5;
  
  // Breguet Range Equation:
  // Range (meters) = (V / (tsfc * g)) * (L/D) * ln(Wi / Wf)
  let rangeM = (cruiseSpeedMps / (tsfcKgNs * G)) * ldRatio * Math.log(initialWeightKg / finalWeightKg);
  
  // Convert meters to nautical miles
  const rangeNm = rangeM / 1852;
  
  // Flight time: hours
  const flightTimeHours = rangeNm / cruiseSpeedKt;
  
  return {
    rangeNm: Math.round(rangeNm),
    cruiseSpeedKt: Math.round(cruiseSpeedKt),
    ldRatio: parseFloat(ldRatio.toFixed(1)),
    flightTimeHours: parseFloat(flightTimeHours.toFixed(1))
  };
}

/**
 * Flexible temperature estimation for reduced thrust takeoff.
 * @param {object} ac - Aircraft specifications
 * @param {number} weightKg - Takeoff weight
 * @param {object} atmos - Atmosphere profile
 * @param {number} runwayLengthM - Runway length
 * @returns {number} Flex temperature in Celsius (null if no flex is possible)
 */
export function calculateFlexTemp(ac, weightKg, atmos, runwayLengthM) {
  // Flex is only possible if weight is below MTOW and runway is longer than required takeoff run.
  // Find maximum certified flex temperature (usually around Tmax = 50°C to 70°C depending on model)
  const tmax = 65; // standard max flex temp for A320
  
  // Standard takeoff run required at max thrust
  const toDistMaxThrust = calculateTakeoffDistance(ac, weightKg, "1 + F", atmos, "Dry", 0, null).takeoffDistance;
  
  // If runway is shorter than the standard distance, flex is impossible
  if (runwayLengthM <= toDistMaxThrust) {
    return null;
  }
  
  // Estimate available margin. Flex allows reducing thrust until the takeoff run matches the runway length.
  // Thrust factor required = Takeoff_Run_Required / Runway_Length
  const thrustMargin = toDistMaxThrust / runwayLengthM; // less than 1.0
  
  // Flex temperature is calculated by mapping this thrust factor:
  // T_flex = T_actual + (1 - thrustMargin) * 60
  const actualTempC = atmos.tempK - 273.15;
  let flexTemp = actualTempC + (1 - thrustMargin) * 55;
  
  // Round to nearest integer and cap between actual temp + 4 and tmax
  flexTemp = Math.round(flexTemp);
  
  if (flexTemp <= actualTempC + 3 || flexTemp > tmax) {
    return null; // Margin is too small or exceeds max certified temperature
  }
  
  return flexTemp;
}
