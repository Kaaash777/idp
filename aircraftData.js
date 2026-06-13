/**
 * Airbus Aircraft Database for Flight Deck Performance Calculator
 * Holds dimensions, weights, thrust limits, and aerodynamic coefficients.
 */
export const aircraftDatabase = {
  "A318-100": {
    name: "Airbus A318-100",
    engines: "2x CFM56-5B",
    oew: 39500,     // Operating Empty Weight (kg)
    mtow: 68000,    // Max Takeoff Weight (kg)
    mlw: 57500,     // Max Landing Weight (kg)
    wingArea: 122.4, // m^2
    wingspan: 34.1, // m
    aspectRatio: 9.5,
    oswaldEfficiency: 0.85,
    cd0: 0.020,     // Parasite drag coefficient (Clean)
    maxThrust: 106800, // Newtons (per engine)
    tsfc: 0.58,     // Thrust Specific Fuel Consumption in lb/(lbf*h)
    clMax: {
      "1": 1.50,
      "1 + F": 1.75,
      "2": 2.00,
      "3": 2.20,
      "FULL": 2.40
    },
    cdFlaps: {
      "1": 0.005,
      "1 + F": 0.015,
      "2": 0.025,
      "3": 0.035,
      "FULL": 0.055
    },
    defaultVrefBonus: 5, // Vapp = Vref + 5
    thrRedAccAlt: 1500, // ft above airport elevation
    engOutAccAlt: 1500  // ft
  },
  "A319-132": {
    name: "Airbus A319-132",
    engines: "2x IAE V2524-A5",
    oew: 40800,
    mtow: 75500,
    mlw: 62500,
    wingArea: 122.4,
    wingspan: 34.1,
    aspectRatio: 9.5,
    oswaldEfficiency: 0.85,
    cd0: 0.0195,
    maxThrust: 111000,
    tsfc: 0.57,
    clMax: {
      "1": 1.52,
      "1 + F": 1.77,
      "2": 2.02,
      "3": 2.22,
      "FULL": 2.42
    },
    cdFlaps: {
      "1": 0.005,
      "1 + F": 0.015,
      "2": 0.025,
      "3": 0.035,
      "FULL": 0.055
    },
    defaultVrefBonus: 5,
    thrRedAccAlt: 1500,
    engOutAccAlt: 1500
  },
  "A320-200": {
    name: "Airbus A320-200",
    engines: "2x CFM56-5B4",
    oew: 42600,
    mtow: 78000,
    mlw: 66000,
    wingArea: 122.4,
    wingspan: 34.1,
    aspectRatio: 9.5,
    oswaldEfficiency: 0.85,
    cd0: 0.019,
    maxThrust: 120000,
    tsfc: 0.56,
    clMax: {
      "1": 1.55,
      "1 + F": 1.80,
      "2": 2.05,
      "3": 2.25,
      "FULL": 2.45
    },
    cdFlaps: {
      "1": 0.005,
      "1 + F": 0.015,
      "2": 0.025,
      "3": 0.035,
      "FULL": 0.055
    },
    defaultVrefBonus: 5,
    thrRedAccAlt: 1500,
    engOutAccAlt: 1500
  },
  "A320neo": {
    name: "Airbus A320neo",
    engines: "2x LEAP-1A26",
    oew: 44300,
    mtow: 79000,
    mlw: 67400,
    wingArea: 122.4,
    wingspan: 35.8,
    aspectRatio: 10.3,
    oswaldEfficiency: 0.86,
    cd0: 0.018,
    maxThrust: 120640,
    tsfc: 0.49,
    clMax: {
      "1": 1.58,
      "1 + F": 1.83,
      "2": 2.08,
      "3": 2.28,
      "FULL": 2.48
    },
    cdFlaps: {
      "1": 0.005,
      "1 + F": 0.014,
      "2": 0.024,
      "3": 0.034,
      "FULL": 0.053
    },
    defaultVrefBonus: 5,
    thrRedAccAlt: 1500,
    engOutAccAlt: 1500
  },
  "A321-200": {
    name: "Airbus A321-200",
    engines: "2x CFM56-5B3",
    oew: 48500,
    mtow: 93500,
    mlw: 77800,
    wingArea: 122.4,
    wingspan: 34.1,
    aspectRatio: 9.5,
    oswaldEfficiency: 0.84,
    cd0: 0.0195,
    maxThrust: 142000,
    tsfc: 0.57,
    clMax: {
      "1": 1.60,
      "1 + F": 1.85,
      "2": 2.10,
      "3": 2.30,
      "FULL": 2.50
    },
    cdFlaps: {
      "1": 0.006,
      "1 + F": 0.016,
      "2": 0.026,
      "3": 0.036,
      "FULL": 0.056
    },
    defaultVrefBonus: 5,
    thrRedAccAlt: 1500,
    engOutAccAlt: 1500
  },
  "A321neo": {
    name: "Airbus A321neo",
    engines: "2x PW1133G-JM",
    oew: 50100,
    mtow: 97000,
    mlw: 79200,
    wingArea: 122.4,
    wingspan: 35.8,
    aspectRatio: 10.3,
    oswaldEfficiency: 0.85,
    cd0: 0.0185,
    maxThrust: 147200,
    tsfc: 0.48,
    clMax: {
      "1": 1.62,
      "1 + F": 1.88,
      "2": 2.13,
      "3": 2.33,
      "FULL": 2.53
    },
    cdFlaps: {
      "1": 0.006,
      "1 + F": 0.015,
      "2": 0.025,
      "3": 0.035,
      "FULL": 0.054
    },
    defaultVrefBonus: 5,
    thrRedAccAlt: 1500,
    engOutAccAlt: 1500
  },
  "A330-300": {
    name: "Airbus A330-300",
    engines: "2x RR Trent 772B",
    oew: 125000,
    mtow: 242000,
    mlw: 187000,
    wingArea: 361.6,
    wingspan: 60.3,
    aspectRatio: 10.1,
    oswaldEfficiency: 0.85,
    cd0: 0.016,
    maxThrust: 316000,
    tsfc: 0.54,
    clMax: {
      "1": 1.55,
      "1 + F": 1.78,
      "2": 2.00,
      "3": 2.18,
      "FULL": 2.35
    },
    cdFlaps: {
      "1": 0.004,
      "1 + F": 0.012,
      "2": 0.022,
      "3": 0.032,
      "FULL": 0.050
    },
    defaultVrefBonus: 5,
    thrRedAccAlt: 1500,
    engOutAccAlt: 1500
  },
  "A350-900": {
    name: "Airbus A350-900",
    engines: "2x RR Trent XWB-84",
    oew: 134700,
    mtow: 280000,
    mlw: 207000,
    wingArea: 442.0,
    wingspan: 64.7,
    aspectRatio: 9.5,
    oswaldEfficiency: 0.86,
    cd0: 0.015,
    maxThrust: 374000,
    tsfc: 0.48,
    clMax: {
      "1": 1.58,
      "1 + F": 1.82,
      "2": 2.05,
      "3": 2.22,
      "FULL": 2.40
    },
    cdFlaps: {
      "1": 0.003,
      "1 + F": 0.010,
      "2": 0.020,
      "3": 0.030,
      "FULL": 0.048
    },
    defaultVrefBonus: 5,
    thrRedAccAlt: 1500,
    engOutAccAlt: 1500
  },
  "A380-800": {
    name: "Airbus A380-800",
    engines: "4x Engine Alliance GP7270",
    oew: 276800,
    mtow: 575000,
    mlw: 391000,
    wingArea: 845.0,
    wingspan: 79.7,
    aspectRatio: 7.5,
    oswaldEfficiency: 0.85,
    cd0: 0.0155,
    maxThrust: 311000, // 311 kN per engine * 4 engines! Handled in calculations
    tsfc: 0.56,
    clMax: {
      "1": 1.62,
      "1 + F": 1.88,
      "2": 2.12,
      "3": 2.30,
      "FULL": 2.50
    },
    cdFlaps: {
      "1": 0.005,
      "1 + F": 0.013,
      "2": 0.023,
      "3": 0.033,
      "FULL": 0.052
    },
    defaultVrefBonus: 5,
    thrRedAccAlt: 1500,
    engOutAccAlt: 1500
  }
};
