import { aircraftDatabase } from './aircraftData.js';
import {
  getAtmosphericProperties,
  calculateTakeoffSpeeds,
  calculateTakeoffDistance,
  calculateLandingPerformance,
  calculateRange,
  calculateFlexTemp
} from './physics.js';
import { fetchWeather } from './metar.js';
import { createRippleGrid } from './RippleGrid.js';

// Constants
const G = 9.80665;
const RHO_SEA_LEVEL = 1.225;

// Application State
const state = {
  activeMcduPage: 'PERF_TO', // 'PERF_TO' | 'PERF_LD' | 'CRZ_RANGE' | 'DATA_SPEC'
  selectedAcKey: 'A320-200',
  scratchpad: '',
  computed: null,
  // Manual overrides via MCDU LSK keys
  overrides: {
    v1: null,
    vr: null,
    v2: null,
    transAlt: 5000,
    thrRedAcc: '1500/1500',
    toShift: 0,
    flapsThs: '1+F/DN0.6',
    flexTemp: null,
    autobrake: 'MED'
  }
};

// DOM References
const elements = {
  acSelect: document.getElementById('ac-type'),
  grossWeight: document.getElementById('gross-weight'),
  weightUnit: document.getElementById('weight-unit'),
  cgMac: document.getElementById('cg-mac'),
  flapConfig: document.getElementById('flap-config'),
  antiIce: document.getElementById('anti-ice'),
  airCond: document.getElementById('air-cond'),
  airportIcao: document.getElementById('airport-icao'),
  runwayCond: document.getElementById('runway-cond'),
  runwayLength: document.getElementById('runway-length'),
  lengthUnit: document.getElementById('length-unit'),
  runwayHeading: document.getElementById('runway-heading'),
  aptElevation: document.getElementById('apt-elevation'),
  qnhVal: document.getElementById('qnh-val'),
  qnhUnit: document.getElementById('qnh-unit'),
  oatTemp: document.getElementById('oat-temp'),
  windDirection: document.getElementById('wind-direction'),
  windSpeed: document.getElementById('wind-speed'),
  rawMetarText: document.getElementById('raw-metar-text'),
  decodedMetarText: document.getElementById('decoded-metar-text'),
  btnGetWeather: document.getElementById('btn-get-weather'),
  btnCalculate: document.getElementById('btn-calculate'),
  
  // Clock
  utcClock: document.getElementById('utc-clock'),
  themeToggleBtn: document.getElementById('theme-toggle-btn'),
  
  // MCDU
  mcduScreen: document.getElementById('mcdu-screen-crt'),
  mcduContent: document.getElementById('mcdu-screen-content'),
  mcduTitleLeft: document.getElementById('mcdu-title-left'),
  mcduTitleCenter: document.getElementById('mcdu-title-center'),
  mcduTitleRight: document.getElementById('mcdu-title-right'),
  mcduScratchpad: document.getElementById('mcdu-scratchpad'),
  
  // Charts
  svgTakeoff: document.getElementById('svg-takeoff-container'),
  svgDrag: document.getElementById('svg-drag-container'),
  svgLanding: document.getElementById('svg-landing-container'),
  
  // Cruise section
  cruiseFieldset: document.getElementById('cruise-inputs-fieldset'),
  fuelWeight: document.getElementById('fuel-weight'),
  cruiseAlt: document.getElementById('cruise-alt'),
  cruiseMach: document.getElementById('cruise-mach'),
  fuelUnitLabel: document.getElementById('fuel-unit-label'),
  
  // Modal dialog elements
  modalContainer: document.getElementById('modal-container'),
  modalTitle: document.getElementById('modal-title'),
  modalBody: document.getElementById('modal-body'),
  modalClose: document.getElementById('modal-close'),
  lnkChangelog: document.getElementById('lnk-changelog'),
  lnkDocs: document.getElementById('lnk-docs')
};

// Initialize App
window.addEventListener('DOMContentLoaded', () => {
  // 🌊 Mount RippleGrid WebGL background
  const rippleBg = document.getElementById('ripple-bg');
  if (rippleBg) {
    createRippleGrid(rippleBg, {
      enableRainbow: false,
      gridColor: '#5227FF',
      rippleIntensity: 0.05,
      gridSize: 10,
      gridThickness: 15,
      mouseInteraction: true,
      mouseInteractionRadius: 0.8,
      opacity: 1,
      fadeDistance: 1.5,
      vignetteStrength: 2,
      glowIntensity: 0.1,
      gridRotation: 0,
    });
  }

  setupAircraftDropdown();
  setupEventListeners();
  startClock();
  runCalculations(); // Initial calculation
  drawCharts();
});

// Update UTC Clock
function startClock() {
  function updateTime() {
    const now = new Date();
    const pad = (num) => String(num).padStart(2, '0');
    elements.utcClock.textContent = `${pad(now.getUTCHours())}:${pad(now.getUTCMinutes())}:${pad(now.getUTCSeconds())}Z`;
  }
  updateTime();
  setInterval(updateTime, 1000);
}

// Populate aircraft selector dropdown
function setupAircraftDropdown() {
  elements.acSelect.innerHTML = '';
  Object.keys(aircraftDatabase).forEach(key => {
    const option = document.createElement('option');
    option.value = key;
    option.textContent = aircraftDatabase[key].name;
    if (key === state.selectedAcKey) option.selected = true;
    elements.acSelect.appendChild(option);
  });
}

// Wire up events
function setupEventListeners() {
  // A/C select changes
  elements.acSelect.addEventListener('change', (e) => {
    state.selectedAcKey = e.target.value;
    const ac = aircraftDatabase[state.selectedAcKey];
    
    // Set default weights based on A/C type
    const weightVal = Math.round(ac.mtow * 0.82);
    elements.grossWeight.value = weightVal;
    elements.fuelWeight.value = Math.round(ac.mtow * 0.20);
    
    // Default thrust reduction altitudes
    state.overrides.thrRedAcc = `${ac.thrRedAccAlt}/${ac.thrRedAccAlt}`;
    
    // Reset computed speed overrides so new aircraft computes fresh
    state.overrides.v1 = null;
    state.overrides.vr = null;
    state.overrides.v2 = null;
    state.overrides.flexTemp = null;
    
    runCalculations();
  });

  // Calculate button — reset overrides so form changes are respected
  elements.btnCalculate.addEventListener('click', () => {
    const btn = elements.btnCalculate;
    const originalText = btn.querySelector('.btn-text').textContent;
    btn.querySelector('.btn-text').textContent = 'COMPUTING...';
    btn.disabled = true;
    
    // Reset V-speed overrides so the form changes are properly applied
    state.overrides.v1 = null;
    state.overrides.vr = null;
    state.overrides.v2 = null;
    state.overrides.flexTemp = null;
    
    // Use a tiny timeout so the button text update renders before heavy JS work
    setTimeout(() => {
      runCalculations();
      btn.querySelector('.btn-text').textContent = originalText;
      btn.disabled = false;
    }, 30);
  });

  // Get METAR & Airport data — via backend proxy (/api/metar/:icao)
  elements.btnGetWeather.addEventListener('click', async () => {
    const icao = elements.airportIcao.value.trim().toUpperCase();
    if (icao.length !== 4) {
      alert('Please enter a valid 4-character ICAO code.');
      return;
    }

    elements.btnGetWeather.textContent = 'RETRIEVING...';
    elements.btnGetWeather.disabled = true;

    try {
      // ── Try backend API first (avoids CORS, parses server-side) ──
      let weather = null;
      try {
        const res = await fetch(`/api/metar/${icao}`);
        if (res.ok) weather = await res.json();
      } catch (_) { /* backend not available, fall through */ }

      // ── Fallback: direct client-side fetch ──
      if (!weather) weather = await fetchWeather(icao);

      // Apply weather to form
      elements.oatTemp.value      = weather.temp;
      elements.qnhVal.value       = weather.qnh;
      elements.qnhUnit.value      = 'hPa';
      elements.windDirection.value = weather.windDir;
      elements.windSpeed.value    = weather.windSpeed;
      elements.rawMetarText.textContent = weather.raw || `${icao} — live data`;

      // Airport elevation from backend response or local DB
      const localApt = getLocalAirport(icao);
      const elev     = weather.elevation ?? localApt?.elevation ?? 0;
      if (localApt) {
        elements.runwayLength.value  = localApt.runwayLength;
        elements.lengthUnit.value    = 'm';
        elements.runwayHeading.value = localApt.runwayHeading;
        elements.aptElevation.value  = elev;
        elements.decodedMetarText.innerHTML = `<span>Decoded: Wind ${weather.windDir}° at ${weather.windSpeed} kt, Temp ${weather.temp}°C, QNH ${weather.qnh} hPa. Runway ${localApt.runwayHeading}° (${localApt.runwayLength} m), Elev ${elev} ft. Source: <b style="color:var(--color-mcdu-green)">${weather.source || 'live'}</b></span>`;
      } else {
        elements.aptElevation.value = elev;
        elements.decodedMetarText.innerHTML = `<span>Decoded: Wind ${weather.windDir}° at ${weather.windSpeed} kt, Temp ${weather.temp}°C, QNH ${weather.qnh} hPa. Source: <b style="color:var(--color-mcdu-amber)">${weather.source || 'live'}</b></span>`;
      }

      runCalculations();
    } catch (err) {
      console.error(err);
      showApiError('METAR fetch failed: ' + err.message);
    } finally {
      elements.btnGetWeather.textContent = 'GET METAR & APT/DATA';
      elements.btnGetWeather.disabled = false;
    }
  });

  // Handle unit conversions on change
  elements.weightUnit.addEventListener('change', (e) => {
    const currentWeight = parseFloat(elements.grossWeight.value);
    if (e.target.value === 'lbs') {
      elements.grossWeight.value = Math.round(currentWeight * 2.20462);
      elements.fuelWeight.value = Math.round(parseFloat(elements.fuelWeight.value) * 2.20462);
      elements.fuelUnitLabel.textContent = 'lbs';
    } else {
      elements.grossWeight.value = Math.round(currentWeight / 2.20462);
      elements.fuelWeight.value = Math.round(parseFloat(elements.fuelWeight.value) / 2.20462);
      elements.fuelUnitLabel.textContent = 'kg';
    }
  });

  elements.lengthUnit.addEventListener('change', (e) => {
    const len = parseFloat(elements.runwayLength.value);
    if (e.target.value === 'ft') {
      elements.runwayLength.value = Math.round(len * 3.28084);
    } else {
      elements.runwayLength.value = Math.round(len / 3.28084);
    }
  });

  // Sync virtual MCDU Keyboard keys
  document.querySelectorAll('.mcdu-key').forEach(button => {
    button.addEventListener('click', (e) => {
      const char = e.currentTarget.getAttribute('data-char');
      const pageKey = e.currentTarget.getAttribute('data-key');
      
      if (pageKey) {
        handleMcduPageKey(pageKey);
      } else if (char) {
        handleMcduKeypress(char);
      }
    });
  });

  // Physical Keyboard Listener
  document.addEventListener('keydown', (e) => {
    // Only capture keys if focus is NOT inside standard form inputs
    const active = document.activeElement;
    if (active && (active.tagName === 'INPUT' || active.tagName === 'SELECT')) {
      return; // typing in form
    }
    
    const key = e.key.toUpperCase();
    if (key.match(/^[A-Z0-9.\-/]$/) && key.length === 1) {
      handleMcduKeypress(key);
    } else if (e.key === 'Backspace') {
      handleMcduKeypress('CLR');
    } else if (e.key === ' ') {
      handleMcduKeypress('SP');
    } else if (e.key === 'Enter') {
      // Trigger calculation
      runCalculations();
    }
  });

  // LSK buttons
  document.querySelectorAll('.lsk-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const lsk = e.currentTarget.getAttribute('data-lsk');
      handleLskAction(lsk);
    });
  });

  // Theme Toggler
  elements.themeToggleBtn.addEventListener('click', () => {
    document.body.classList.toggle('light-theme');
    const isLight = document.body.classList.contains('light-theme');
    elements.themeToggleBtn.innerHTML = isLight ? `<span>🌙</span> <span>COCKPIT NIGHT</span>` : `<span>☀</span> <span>COCKPIT FLOOD</span>`;
    drawCharts(); // redraw for color schema adjustments
  });

  // Visualizer tabs switching
  document.querySelectorAll('.viz-tab-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      document.querySelectorAll('.viz-tab-btn').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.viz-chart-pane').forEach(p => p.classList.remove('active'));
      
      e.currentTarget.classList.add('active');
      const paneId = e.currentTarget.getAttribute('data-viz');
      document.getElementById(`viz-${paneId}`).classList.add('active');
    });
  });

  // Modal dialog close
  elements.modalClose.addEventListener('click', () => {
    elements.modalContainer.classList.add('hidden');
  });

  elements.modalContainer.addEventListener('click', (e) => {
    if (e.target === elements.modalContainer) {
      elements.modalContainer.classList.add('hidden');
    }
  });

  // Changelog modal trigger
  elements.lnkChangelog.addEventListener('click', (e) => {
    e.preventDefault();
    elements.modalTitle.textContent = "Changelog & Version Info";
    elements.modalBody.innerHTML = `
      <h4>v1.6 - Physics Telemetry Update (Current)</h4>
      <ul>
        <li>Added three high-fidelity SVG graphic visualizers (Takeoff profile, aerodynamic drag curve, landing braking run).</li>
        <li>Implemented multi-page MCDU state tracking (Takeoff Performance, Approach Performance, Breguet cruise range solver, and Aircraft specifications specs).</li>
        <li>Built dynamic live wind adjustments (headwind components calculated relative to runway headings).</li>
      </ul>
      <h4>v1.5 - Airport & METAR Parsing</h4>
      <ul>
        <li>Added real-world METAR querying capabilities with decoded diagnostics console.</li>
        <li>Created automated conversion between inHg pressure and hPa scales.</li>
      </ul>
      <h4>v1.0 - Core Calculations</h4>
      <ul>
        <li>Initial launch. Added takeoff speeds calculations (V1, VR, V2, F, S, Green Dot speeds) based on dry/wet runway friction.</li>
      </ul>
    `;
    elements.modalContainer.classList.remove('hidden');
  });

  // Formula documentation modal trigger
  elements.lnkDocs.addEventListener('click', (e) => {
    e.preventDefault();
    elements.modalTitle.textContent = "Aviation Performance Formulas";
    elements.modalBody.innerHTML = `
      <h4>Stall & Takeoff Speed Model</h4>
      <p>Stall Speed is determined by air density ($\rho$), weight ($W$), wing area ($S$), and lift coefficient ($C_{L_{max}}$):</p>
      <code>V_stall = sqrt( (2 * W * g) / (rho * S * C_L_max) )</code>
      <p>Standard margins for takeoff: <code>VR = 1.15 * V_stall</code> and <code>V2 = 1.20 * V_stall</code>.</p>
      
      <h4>Takeoff Ground Roll Integration</h4>
      <p>Distance is evaluated at the average velocity during acceleration ($0.707 \cdot V_{LOF}$):</p>
      <code>S = V_LOF^2 / (2 * a)</code>
      <p>Where <code>a = (Thrust - Drag - Friction) / Weight</code>. The friction force is adjusted based on runway condition (dry: 0.02, wet: 0.04, slush: 0.08, ice: 0.12).</p>
      
      <h4>Breguet Cruise Range Equation</h4>
      <p>Computed for jet aircraft based on specific fuel consumption ($c$), velocity ($V$), and lift-to-drag ($L/D$) ratio:</p>
      <code>Range = (V / (c * g)) * (L/D) * ln(Weight_Initial / Weight_Final)</code>
      <p>TSFC ($c$) is calibrated for Airbus CFM56 and Trent engines.</p>
    `;
    elements.modalContainer.classList.remove('hidden');
  });
}

// Local airports database search helper
function getLocalAirport(icao) {
  // We can search the database imported or locally defined in metar.js
  const db = {
    "LFPG": { name: "Paris Charles de Gaulle", elevation: 392, runwayLength: 4215, runwayHeading: 86 },
    "EGLL": { name: "London Heathrow", elevation: 83, runwayLength: 3902, runwayHeading: 91 },
    "EDDF": { name: "Frankfurt Airport", elevation: 364, runwayLength: 4000, runwayHeading: 72 },
    "KJFK": { name: "John F. Kennedy Intl", elevation: 13, runwayLength: 4423, runwayHeading: 130 },
    "KLAX": { name: "Los Angeles Intl", elevation: 128, runwayLength: 3939, runwayHeading: 249 },
    "KSFO": { name: "San Francisco Intl", elevation: 13, runwayLength: 3618, runwayHeading: 284 },
    "OMDB": { name: "Dubai Intl", elevation: 62, runwayLength: 4447, runwayHeading: 120 },
    "RJTT": { name: "Tokyo Haneda", elevation: 21, runwayLength: 3360, runwayHeading: 157 },
    "WSSS": { name: "Singapore Changi", elevation: 22, runwayLength: 4000, runwayHeading: 20 },
    "YSSY": { name: "Sydney Kingsford Smith", elevation: 21, runwayLength: 3962, runwayHeading: 165 },
    "LSZH": { name: "Zurich", elevation: 1416, runwayLength: 3700, runwayHeading: 161 },
    "LOWW": { name: "Vienna", elevation: 600, runwayLength: 3500, runwayHeading: 114 },
    "EHAM": { name: "Amsterdam Schiphol", elevation: -11, runwayLength: 3800, runwayHeading: 183 },
    "LTFM": { name: "Istanbul Airport", elevation: 325, runwayLength: 3750, runwayHeading: 350 },
    "LEMD": { name: "Madrid Barajas", elevation: 1998, runwayLength: 4100, runwayHeading: 144 },
    "VHHH": { name: "Hong Kong Intl", elevation: 28, runwayLength: 3800, runwayHeading: 73 },
    "KORD": { name: "Chicago O'Hare", elevation: 672, runwayLength: 3962, runwayHeading: 92 },
    "FACT": { name: "Cape Town Intl", elevation: 151, runwayLength: 3201, runwayHeading: 19 },
    "SBGR": { name: "Guarulhos Sao Paulo", elevation: 2459, runwayLength: 3700, runwayHeading: 95 },
    "NZAA": { name: "Auckland", elevation: 23, runwayLength: 3535, runwayHeading: 232 },
    "HECA": { name: "Cairo Intl", elevation: 382, runwayLength: 4000, runwayHeading: 50 },
    "ZBAA": { name: "Beijing Capital", elevation: 116, runwayLength: 3800, runwayHeading: 178 },
    "VIDP": { name: "New Delhi IGI", elevation: 777, runwayLength: 4430, runwayHeading: 102 },
    "SBGL": { name: "Galeao Rio", elevation: 28, runwayLength: 4000, runwayHeading: 150 },
    "VOMM": { name: "Chennai Airport", elevation: 52, runwayLength: 3658, runwayHeading: 72 }
  };
  return db[icao.toUpperCase()];
}

// ── API error toast ────────────────────────────────────────────────────────
function showApiError(msg) {
  let toast = document.getElementById('api-toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'api-toast';
    toast.style.cssText = [
      'position:fixed','bottom:24px','right:24px','z-index:9999',
      'background:rgba(74,0,3,0.95)','border:1px solid #ff1e27',
      'color:#f0f4f8','padding:12px 18px','border-radius:8px',
      'font-family:monospace','font-size:0.8rem','max-width:340px',
      'box-shadow:0 4px 20px rgba(255,30,39,0.3)','transition:opacity 0.4s',
    ].join(';');
    document.body.appendChild(toast);
  }
  toast.textContent = '⚠ ' + msg;
  toast.style.opacity = '1';
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { toast.style.opacity = '0'; }, 5000);
}

// ── Map backend response shape → internal state.computed ──────────────────
function applyApiResult(data) {
  // data is the object returned by POST /api/calculate
  const vs   = data.vSpeeds;
  const to   = data.takeoff;
  const ld   = data.landing;
  const crz  = data.cruise;
  const flex = data.flexTemp;
  const atmo = data.atmosphere;

  state.computed = {
    toSpeeds: {
      v1:          vs.v1,
      vr:          vs.vr,
      v2:          vs.v2,
      vs:          vs.vs,
      greenDot:    vs.greenDot,
      vFlapRetract:vs.vFlapRetract,
      vSlatRetract:vs.vSlatRetract,
    },
    toDist: {
      groundRoll: to.groundRoll,
      total:      to.total,
      acceleration: to.acceleration,
      timeToLiftoff: to.timeToLiftoff,
    },
    flexPossible: flex?.flexTemp ?? null,
    landing: {
      vls:        ld.vls,
      vref:       ld.vref,
      vapp:       ld.vapp,
      vtd:        ld.vtd,
      groundRoll: ld.groundRoll,
      total:      ld.total,
      decel:      ld.decel,
    },
    rangeInfo: {
      rangeNm:  crz.rangeNm,
      timeHrs:  crz.timeHrs,
      tasKt:    crz.tasKt,
      ldRatio:  crz.ldRatio,
    },
    headwindKt:  data.inputs?.headwindKt ?? 0,
    density:     atmo?.density ?? 1.225,
    densityAlt:  atmo?.densityAlt ?? 0,
  };

  // Sync overrides
  if (state.overrides.v1      === null) state.overrides.v1      = vs.v1;
  if (state.overrides.vr      === null) state.overrides.vr      = vs.vr;
  if (state.overrides.v2      === null) state.overrides.v2      = vs.v2;
  if (state.overrides.flexTemp === null) state.overrides.flexTemp = flex?.flexTemp ?? null;
}

// ── Collect form values → payload object ──────────────────────────────────
function collectFormPayload() {
  let weight = parseFloat(elements.grossWeight.value);
  if (elements.weightUnit.value === 'lbs') weight /= 2.20462;

  let rwyLen = parseFloat(elements.runwayLength.value);
  if (elements.lengthUnit.value === 'ft') rwyLen *= 0.3048;

  let qnh = parseFloat(elements.qnhVal.value);
  if (elements.qnhUnit.value === 'inHg') qnh *= 33.8639;

  let fuel = parseFloat(elements.fuelWeight.value);
  if (elements.weightUnit.value === 'lbs') fuel /= 2.20462;

  return {
    acType:       state.selectedAcKey,
    weightKg:     weight,
    flapConfig:   elements.flapConfig.value,
    oatC:         parseFloat(elements.oatTemp.value),
    qnhHpa:       qnh,
    elevFt:       parseFloat(elements.aptElevation.value),
    runwayLenM:   rwyLen,
    runwayCond:   elements.runwayCond.value,
    windDir:      parseFloat(elements.windDirection.value),
    windKt:       parseFloat(elements.windSpeed.value),
    runwayHdg:    parseFloat(elements.runwayHeading.value),
    autobrake:    state.overrides.autobrake,
    cruiseMach:   parseFloat(elements.cruiseMach.value),
    cruiseAltFt:  parseFloat(elements.cruiseAlt.value),
    fuelKg:       fuel,
  };
}

// ── Save result to backend history ────────────────────────────────────────
async function saveToHistory(apiResult) {
  try {
    const ac = aircraftDatabase[state.selectedAcKey];
    await fetch('/api/history', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        acName:   apiResult.acName || ac?.name || state.selectedAcKey,
        weightKg: apiResult.inputs?.weightKg,
        v1:       apiResult.vSpeeds?.v1,
        vr:       apiResult.vSpeeds?.vr,
        v2:       apiResult.vSpeeds?.v2,
        rangeNm:  apiResult.cruise?.rangeNm,
        summary:  `TO dist: ${apiResult.takeoff?.total} m | Range: ${apiResult.cruise?.rangeNm} NM`,
      }),
    });
  } catch (_) { /* history save failure is non-critical */ }
}

// ── Main calculation dispatcher ───────────────────────────────────────────
async function runCalculations() {
  // ── Try backend API ──────────────────────────────────────────────────────
  try {
    const payload = collectFormPayload();
    const res     = await fetch('/api/calculate', {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify(payload),
    });

    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();

    applyApiResult(data);
    updateMcduDisplay();
    updateVisualizerPanel();
    drawCharts();

    // Auto-save to history (non-blocking)
    saveToHistory(data);
    return; // Success — no need for client fallback
  } catch (apiErr) {
    console.warn('Backend unreachable, falling back to client-side physics:', apiErr.message);
  }

  // ── Fallback: client-side physics (original behaviour) ───────────────────
  const ac = aircraftDatabase[state.selectedAcKey];
  const payload = collectFormPayload();

  const atmos    = getAtmosphericProperties(payload.elevFt, payload.oatC, payload.qnhHpa);
  const angleRad = (payload.windDir - payload.runwayHdg) * (Math.PI / 180);
  const headwindKt = payload.windKt * Math.cos(angleRad);

  const toSpeeds = calculateTakeoffSpeeds(ac, payload.weightKg, payload.flapConfig, atmos, payload.runwayLenM, payload.runwayCond, headwindKt);
  const flex     = calculateFlexTemp(ac, payload.weightKg, atmos, payload.runwayLenM);
  const toDist   = calculateTakeoffDistance(ac, payload.weightKg, payload.flapConfig, atmos, payload.runwayCond, headwindKt, state.overrides.flexTemp || flex);
  const landing  = calculateLandingPerformance(ac, payload.weightKg - 2000, 'FULL', atmos, payload.runwayCond, headwindKt, payload.autobrake);
  const rangeInfo = calculateRange(ac, payload.weightKg, payload.fuelKg, payload.cruiseAltFt, payload.cruiseMach);

  state.computed = {
    toSpeeds, toDist,
    flexPossible: flex,
    landing, rangeInfo,
    headwindKt: Math.round(headwindKt),
    density:    atmos.density,
    densityAlt: atmos.densityAltitude,
  };

  if (state.overrides.v1      === null) state.overrides.v1      = toSpeeds.v1;
  if (state.overrides.vr      === null) state.overrides.vr      = toSpeeds.vr;
  if (state.overrides.v2      === null) state.overrides.v2      = toSpeeds.v2;
  if (state.overrides.flexTemp === null) state.overrides.flexTemp = flex;

  updateMcduDisplay();
  updateVisualizerPanel();
  drawCharts();
}

// Render active page variables on MCDU Screen
function updateMcduDisplay() {
  const ac = aircraftDatabase[state.selectedAcKey];
  const comp = state.computed;
  if (!comp) return;

  let titleL = 'TAKE OFF';
  let titleC = 'PERF';
  let titleR = '1/2';
  let html = '';

  const wUnit = elements.weightUnit.value;
  const dispWeight = Math.round(parseFloat(elements.grossWeight.value));

  switch (state.activeMcduPage) {
    case 'PERF_TO':
      titleL = 'TAKE OFF';
      titleC = 'PERF';
      titleR = '1/2';
      
      const v1Text = state.overrides.v1 ? `${state.overrides.v1}` : '□□□';
      const vrText = state.overrides.vr ? `${state.overrides.vr}` : '□□□';
      const v2Text = state.overrides.v2 ? `${state.overrides.v2}` : '□□□';
      
      const flexText = state.overrides.flexTemp ? `${state.overrides.flexTemp}°` : '[   ]';
      const flexLabel = comp.flexPossible ? 'FLEX TO TEMP' : 'FLX NOT AVBL';
      const flexColor = comp.flexPossible ? 'text-cyan' : 'text-magenta';

      html = `
        <div class="screen-row">
          <div class="l-col">
            <span class="lbl-row">V1</span>
            <span class="val-row text-cyan" id="mcdu-val-v1">${v1Text}</span>
          </div>
          <div class="r-col text-right">
            <span class="lbl-row">FLP RETR</span>
            <span class="val-row text-green">F=${comp.toSpeeds.vF}</span>
          </div>
        </div>

        <div class="screen-row">
          <div class="l-col">
            <span class="lbl-row">VR</span>
            <span class="val-row text-cyan" id="mcdu-val-vr">${vrText}</span>
          </div>
          <div class="r-col text-right">
            <span class="lbl-row">SLT RETR</span>
            <span class="val-row text-green">S=${comp.toSpeeds.vS}</span>
          </div>
        </div>

        <div class="screen-row">
          <div class="l-col">
            <span class="lbl-row">V2</span>
            <span class="val-row text-cyan" id="mcdu-val-v2">${v2Text}</span>
          </div>
          <div class="r-col text-right">
            <span class="lbl-row">CLEAN</span>
            <span class="val-row text-green">O=${comp.toSpeeds.vGD}</span>
          </div>
        </div>

        <div class="screen-row">
          <div class="l-col">
            <span class="lbl-row">TRANS ALT</span>
            <span class="val-row text-cyan">${state.overrides.transAlt}</span>
          </div>
          <div class="r-col text-right">
            <span class="lbl-row">TO SHIFT</span>
            <span class="val-row text-white">${state.overrides.toShift ? state.overrides.toShift + 'm' : '[  0]*'}</span>
          </div>
        </div>

        <div class="screen-row">
          <div class="l-col">
            <span class="lbl-row">THR RED/ACC</span>
            <span class="val-row text-cyan">${state.overrides.thrRedAcc}</span>
          </div>
          <div class="r-col text-right">
            <span class="lbl-row">FLAPS/THS</span>
            <span class="val-row text-white">${state.overrides.flapsThs}</span>
          </div>
        </div>

        <div class="screen-row">
          <div class="l-col">
            <span class="lbl-row">ENG OUT ACC</span>
            <span class="val-row text-cyan">1500</span>
          </div>
          <div class="r-col text-right">
            <span class="lbl-row ${flexColor}">${flexLabel}</span>
            <span class="val-row text-white">${flexText}</span>
          </div>
        </div>
      `;
      break;

    case 'PERF_LD':
      titleL = 'APPR / LAND';
      titleC = 'PERF';
      titleR = '2/2';
      
      const ldFlaps = elements.flapConfig.value === '3' ? '3' : 'FULL';
      
      html = `
        <div class="screen-row">
          <div class="l-col">
            <span class="lbl-row">VLS (MIN SELECT)</span>
            <span class="val-row text-green">${comp.landing.vls} KT</span>
          </div>
          <div class="r-col text-right">
            <span class="lbl-row">LDG FLAPS</span>
            <span class="val-row text-white">[ ${ldFlaps} ]*</span>
          </div>
        </div>

        <div class="screen-row">
          <div class="l-col">
            <span class="lbl-row">VREF</span>
            <span class="val-row text-green">${comp.landing.vRef} KT</span>
          </div>
          <div class="r-col text-right">
            <span class="lbl-row">A/ICE</span>
            <span class="val-row text-cyan">${elements.antiIce.value.toUpperCase()}</span>
          </div>
        </div>

        <div class="screen-row">
          <div class="l-col">
            <span class="lbl-row">VAPP (TARGET)</span>
            <span class="val-row text-cyan">${comp.landing.vApp} KT</span>
          </div>
          <div class="r-col text-right">
            <span class="lbl-row">AIR COND</span>
            <span class="val-row text-cyan">${elements.airCond.value.toUpperCase()}</span>
          </div>
        </div>

        <div class="screen-row">
          <div class="l-col">
            <span class="lbl-row">AUTOBRAKE MODE</span>
            <span class="val-row text-white">${state.overrides.autobrake}*</span>
          </div>
          <div class="r-col text-right">
            <span class="lbl-row">RUNWAY COND</span>
            <span class="val-row text-magenta">${elements.runwayCond.value.toUpperCase()}</span>
          </div>
        </div>

        <div class="screen-row">
          <div class="l-col">
            <span class="lbl-row">DECELERATION RATE</span>
            <span class="val-row text-green">-${comp.landing.deceleration} m/s²</span>
          </div>
          <div class="r-col text-right">
            <span class="lbl-row">WIND CORR</span>
            <span class="val-row text-green">${comp.headwindKt >= 0 ? '+' + comp.headwindKt : comp.headwindKt} KT</span>
          </div>
        </div>

        <div class="screen-row">
          <div class="l-col">
            <span class="lbl-row">LANDING ROLL</span>
            <span class="val-row text-green">${comp.landing.groundRoll} m</span>
          </div>
          <div class="r-col text-right">
            <span class="lbl-row text-magenta">TOT LDG DIST</span>
            <span class="val-row text-magenta font-mono">${comp.landing.landingDistance} m</span>
          </div>
        </div>
      `;
      break;

    case 'CRZ_RANGE':
      titleL = 'CRUISE RANGE';
      titleC = 'PROG';
      titleR = '1/1';
      
      const cMach = elements.cruiseMach.value;
      const cAlt = elements.cruiseAlt.value;
      const cFuel = Math.round(parseFloat(elements.fuelWeight.value));
      
      html = `
        <div class="screen-row">
          <div class="l-col">
            <span class="lbl-row">INIT WEIGHT (Wi)</span>
            <span class="val-row text-cyan">${dispWeight} ${wUnit}</span>
          </div>
          <div class="r-col text-right">
            <span class="lbl-row text-green">EST RANGE</span>
            <span class="val-row text-green">${comp.rangeInfo.rangeNm} NM</span>
          </div>
        </div>

        <div class="screen-row">
          <div class="l-col">
            <span class="lbl-row">USABLE FUEL</span>
            <span class="val-row text-cyan">${cFuel} ${wUnit}</span>
          </div>
          <div class="r-col text-right">
            <span class="lbl-row text-green">FLIGHT TIME</span>
            <span class="val-row text-green">${comp.rangeInfo.flightTimeHours} HR</span>
          </div>
        </div>

        <div class="screen-row">
          <div class="l-col">
            <span class="lbl-row">CRUISE MACH</span>
            <span class="val-row text-cyan">M ${cMach}</span>
          </div>
          <div class="r-col text-right">
            <span class="lbl-row text-green">CRUISE TAS</span>
            <span class="val-row text-green">${comp.rangeInfo.cruiseSpeedKt} KT</span>
          </div>
        </div>

        <div class="screen-row">
          <div class="l-col">
            <span class="lbl-row">CRUISE ALTITUDE</span>
            <span class="val-row text-cyan">FL ${Math.round(cAlt / 100)}</span>
          </div>
          <div class="r-col text-right">
            <span class="lbl-row text-green">AERO RATIO (L/D)</span>
            <span class="val-row text-green">${comp.rangeInfo.ldRatio}</span>
          </div>
        </div>

        <div class="screen-row" style="margin-top: 15px;">
          <div class="l-col">
            <span class="lbl-row text-cyan">ATMOS DENSITY</span>
            <span class="val-row text-cyan font-mono">${comp.density.toFixed(3)} kg/m³</span>
          </div>
          <div class="r-col text-right">
            <span class="lbl-row text-cyan">DENSITY ALT</span>
            <span class="val-row text-cyan font-mono">${comp.densityAlt} FT</span>
          </div>
        </div>
      `;
      break;

    case 'DATA_SPEC':
      titleL = 'SPECIFICATIONS';
      titleC = 'DATA';
      titleR = '1/1';
      
      const thrustKn = Math.round((ac.maxThrust * (ac.name.includes("A380") ? 4 : 2)) / 1000);
      
      html = `
        <div class="screen-row">
          <div class="l-col">
            <span class="lbl-row">AIRCRAFT MODEL</span>
            <span class="val-row text-green">${ac.name}</span>
          </div>
        </div>

        <div class="screen-row">
          <div class="l-col">
            <span class="lbl-row">PROPULSION</span>
            <span class="val-row text-cyan">${ac.engines}</span>
          </div>
        </div>

        <div class="screen-row">
          <div class="l-col">
            <span class="lbl-row">MAX TAKE-OFF THRUST</span>
            <span class="val-row text-cyan">${thrustKn} kN</span>
          </div>
        </div>

        <div class="screen-row">
          <div class="l-col">
            <span class="lbl-row">OPERATING EMPTY WEIGHT</span>
            <span class="val-row text-cyan">${(ac.oew / 1000).toFixed(1)} TONNES</span>
          </div>
          <div class="r-col text-right">
            <span class="lbl-row">MAX WEIGHT (MTOW)</span>
            <span class="val-row text-cyan">${(ac.mtow / 1000).toFixed(1)} t</span>
          </div>
        </div>

        <div class="screen-row">
          <div class="l-col">
            <span class="lbl-row">WINGSPAN / WING AREA</span>
            <span class="val-row text-cyan">${ac.wingspan}m / ${ac.wingArea}m²</span>
          </div>
          <div class="r-col text-right">
            <span class="lbl-row">ASPECT RATIO</span>
            <span class="val-row text-cyan">${ac.aspectRatio}</span>
          </div>
        </div>

        <div class="screen-row">
          <div class="l-col">
            <span class="lbl-row">TSFC CRUISE</span>
            <span class="val-row text-cyan">${ac.tsfc} lb/lbf/hr</span>
          </div>
          <div class="r-col text-right">
            <span class="lbl-row">OSWALD EFF</span>
            <span class="val-row text-cyan">${ac.oswaldEfficiency}</span>
          </div>
        </div>
      `;
      break;
  }

  // Update header text on CRT
  elements.mcduTitleLeft.textContent = titleL;
  elements.mcduTitleCenter.textContent = titleC;
  elements.mcduTitleRight.textContent = titleR;

  // Insert HTML content
  elements.mcduContent.innerHTML = html;
  
  // Set scratchpad
  elements.mcduScratchpad.textContent = state.scratchpad;
}

// Update the numeric stats panel next to SVGs
function updateVisualizerPanel() {
  const comp = state.computed;
  const ac = aircraftDatabase[state.selectedAcKey];
  if (!comp) return;

  // Takeoff specs
  document.getElementById('spec-to-vs').textContent = `${comp.toSpeeds.vStall} kts`;
  document.getElementById('spec-to-vlof').textContent = `${Math.round(comp.toSpeeds.vStall * 1.15)} kts`;
  document.getElementById('spec-to-roll').textContent = `${comp.toDist.groundRoll} m`;
  document.getElementById('spec-to-total').textContent = `${comp.toDist.takeoffDistance} m`;
  document.getElementById('spec-to-accel').textContent = `${comp.toDist.accelMps2} m/s²`;
  document.getElementById('spec-to-time').textContent = `${comp.toDist.timeToLofSec} s`;

  // Drag Specs
  document.getElementById('spec-drag-area').textContent = `${ac.wingArea} m²`;
  document.getElementById('spec-drag-cd0').textContent = ac.cd0.toFixed(4);
  
  // Induced drag factor K = 1 / (pi * AR * e)
  const indDragFactor = 1 / (Math.PI * ac.aspectRatio * ac.oswaldEfficiency);
  document.getElementById('spec-drag-cdi').textContent = indDragFactor.toFixed(4);
  document.getElementById('spec-drag-ld').textContent = comp.rangeInfo.ldRatio;
  document.getElementById('spec-drag-gd').textContent = `${comp.toSpeeds.vGD} kts`;
  
  const totalThrustKn = Math.round((ac.maxThrust * (ac.name.includes("A380") ? 4 : 2)) / 1000);
  document.getElementById('spec-drag-thrust').textContent = `${totalThrustKn} kN`;

  // Landing specs
  document.getElementById('spec-ld-vls').textContent = `${comp.landing.vls} kts`;
  document.getElementById('spec-ld-vtd').textContent = `${comp.landing.vRef - 3} kts`;
  document.getElementById('spec-ld-roll').textContent = `${comp.landing.groundRoll} m`;
  document.getElementById('spec-ld-total').textContent = `${comp.landing.landingDistance} m`;
  document.getElementById('spec-ld-decel').textContent = `${comp.landing.deceleration} m/s²`;
  document.getElementById('spec-ld-mode').textContent = state.overrides.autobrake;
}

// Swap MCDU active page via Menu keys
function handleMcduPageKey(pageKey) {
  // Remove active styling on menu buttons
  document.querySelectorAll('.page-key').forEach(btn => btn.classList.remove('active'));
  
  // Activate fields
  if (pageKey === 'PERF') {
    document.getElementById('key-perf').classList.add('active');
    // Toggle between TAKEOFF and LANDING page on PERF click
    state.activeMcduPage = state.activeMcduPage === 'PERF_TO' ? 'PERF_LD' : 'PERF_TO';
    elements.cruiseFieldset.classList.add('hidden');
  } else if (pageKey === 'INIT' || pageKey === 'PROG' || pageKey === 'MENU') {
    document.getElementById('key-init').classList.add('active');
    state.activeMcduPage = 'CRZ_RANGE';
    elements.cruiseFieldset.classList.remove('hidden');
  } else if (pageKey === 'DATA') {
    document.getElementById('key-spec').classList.add('active');
    state.activeMcduPage = 'DATA_SPEC';
    elements.cruiseFieldset.classList.add('hidden');
  }
  
  updateMcduDisplay();
}

// Append character or run action keys
function handleMcduKeypress(char) {
  if (char === 'CLR') {
    if (state.scratchpad.length > 0) {
      state.scratchpad = state.scratchpad.slice(0, -1);
    } else {
      state.scratchpad = 'CLR'; // standard MCDU behavior to clear a field
    }
  } else if (char === 'SP') {
    state.scratchpad += ' ';
  } else if (char === '?') {
    // Show quick instruction
    state.scratchpad = 'ENTER VALUE AND CLICK LSK KEY';
  } else if (char === '+/-') {
    if (state.scratchpad.startsWith('-')) {
      state.scratchpad = state.scratchpad.slice(1);
    } else {
      state.scratchpad = '-' + state.scratchpad;
    }
  } else if (char === 'UP' || char === 'DOWN' || char === 'PREV' || char === 'NEXT') {
    // Navigate pages
    if (state.activeMcduPage === 'PERF_TO') {
      state.activeMcduPage = 'PERF_LD';
    } else if (state.activeMcduPage === 'PERF_LD') {
      state.activeMcduPage = 'PERF_TO';
    }
  } else {
    // If it currently says CLR or help text, overwrite it
    if (state.scratchpad === 'CLR' || state.scratchpad.includes('ENTER VALUE')) {
      state.scratchpad = '';
    }
    state.scratchpad += char;
  }
  
  elements.mcduScratchpad.textContent = state.scratchpad;
}

// Line Select Keys Action
function handleLskAction(lsk) {
  const scratch = state.scratchpad.trim();
  const hasVal = scratch.length > 0 && scratch !== 'CLR';
  const isClr = scratch === 'CLR';

  if (state.activeMcduPage === 'PERF_TO') {
    // Left column fields
    if (lsk === '1L') { // V1
      if (hasVal) {
        state.overrides.v1 = parseInt(scratch, 10);
      } else if (isClr) {
        state.overrides.v1 = null;
      } else {
        state.scratchpad = state.overrides.v1 ? String(state.overrides.v1) : '';
      }
    } else if (lsk === '2L') { // VR
      if (hasVal) {
        state.overrides.vr = parseInt(scratch, 10);
      } else if (isClr) {
        state.overrides.vr = null;
      } else {
        state.scratchpad = state.overrides.vr ? String(state.overrides.vr) : '';
      }
    } else if (lsk === '3L') { // V2
      if (hasVal) {
        state.overrides.v2 = parseInt(scratch, 10);
      } else if (isClr) {
        state.overrides.v2 = null;
      } else {
        state.scratchpad = state.overrides.v2 ? String(state.overrides.v2) : '';
      }
    } else if (lsk === '4L') { // Transition alt
      if (hasVal) {
        state.overrides.transAlt = parseInt(scratch, 10);
      } else {
        state.scratchpad = String(state.overrides.transAlt);
      }
    } else if (lsk === '5L') { // Thr Red Acc
      if (hasVal) {
        state.overrides.thrRedAcc = scratch;
      } else {
        state.scratchpad = state.overrides.thrRedAcc;
      }
    }
    
    // Right column fields
    else if (lsk === '4R') { // TO Shift
      if (hasVal) {
        state.overrides.toShift = parseInt(scratch, 10);
      } else if (isClr) {
        state.overrides.toShift = 0;
      } else {
        state.scratchpad = String(state.overrides.toShift);
      }
    } else if (lsk === '5R') { // Flaps/THS
      if (hasVal) {
        state.overrides.flapsThs = scratch;
        // Optionally extract flaps config from LSK input to synchronize form!
        // E.g. "2/DN0.5" -> config = "2"
        const matches = scratch.match(/^(\d|\d\+F|FULL)/i);
        if (matches) {
          elements.flapConfig.value = matches[1].toUpperCase();
        }
      } else {
        state.scratchpad = state.overrides.flapsThs;
      }
    } else if (lsk === '6R') { // Flex temp
      if (hasVal) {
        state.overrides.flexTemp = parseInt(scratch, 10);
      } else if (isClr) {
        state.overrides.flexTemp = null;
      } else {
        state.scratchpad = state.overrides.flexTemp ? String(state.overrides.flexTemp) : '';
      }
    }
  } 
  
  else if (state.activeMcduPage === 'PERF_LD') {
    if (lsk === '4L') { // Toggle Autobrakes: MAX -> MED -> LOW -> MANUAL
      const modes = ['MANUAL', 'LOW', 'MED', 'MAX'];
      let idx = modes.indexOf(state.overrides.autobrake);
      idx = (idx + 1) % modes.length;
      state.overrides.autobrake = modes[idx];
    } else if (lsk === '1R') { // Toggle config
      elements.flapConfig.value = elements.flapConfig.value === '3' ? 'FULL' : '3';
    } else if (lsk === '2R') { // Toggle anti-ice
      const list = ['off', 'eng', 'total'];
      let idx = list.indexOf(elements.antiIce.value);
      elements.antiIce.value = list[(idx + 1) % list.length];
    } else if (lsk === '3R') { // Toggle AC
      elements.airCond.value = elements.airCond.value === 'off' ? 'on' : 'off';
    }
  }

  // Clear scratchpad after LSK paste unless reading
  if (hasVal || isClr) {
    state.scratchpad = '';
  }
  
  runCalculations();
}

// DRAW ALL SVG PHYSICS CHARTS
function drawCharts() {
  const isDark = !document.body.classList.contains('light-theme');
  const textColor = isDark ? '#8a99ad' : '#4a5568';
  const gridColor = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)';
  const axisColor = isDark ? 'rgba(255,255,255,0.2)' : 'rgba(0,0,0,0.2)';
  
  const comp = state.computed;
  if (!comp) return;
  const ac = aircraftDatabase[state.selectedAcKey];

  // 1. DRAW TAKEOFF RUN PROFILE SVG
  const toDistTotal = comp.toDist.takeoffDistance;
  const rwyLenInput = parseFloat(elements.runwayLength.value) * (elements.lengthUnit.value === 'ft' ? 0.3048 : 1);
  const overrun = toDistTotal > rwyLenInput;
  
  // Set width dynamically to parent container
  const w = elements.svgTakeoff.clientWidth || 500;
  const h = 240;
  
  let svgToHtml = `
    <svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg" style="background:transparent;">
      <!-- Grid lines -->
      <line x1="50" y1="180" x2="${w-30}" y2="180" class="axis-line" stroke="${axisColor}"/>
      <line x1="50" y1="30" x2="50" y2="180" class="axis-line" stroke="${axisColor}"/>
      
      <!-- Runway representation -->
      <rect x="50" y="177" width="${w-100}" height="6" fill="${overrun ? 'var(--color-warning-red)' : '#4a5568'}" opacity="0.8"/>
  `;
  
  // Delineate actual runway length vs takeoff distance
  const scaleX = (w - 120) / Math.max(toDistTotal, rwyLenInput);
  
  const toX = 50 + comp.toDist.groundRoll * scaleX;
  const screenX = 50 + toDistTotal * scaleX;
  const rwyX = 50 + rwyLenInput * scaleX;
  
  // Draw runway markings
  for (let rx = 50; rx < Math.min(w-50, rwyX); rx += 30) {
    svgToHtml += `<line x1="${rx}" y1="180" x2="${rx+15}" y2="180" stroke="#fff" stroke-width="2"/>`;
  }
  
  // Plot aircraft takeoff trajectory curve
  // Ground roll: linear at y=172 from 50 to toX
  // Rotation & climb: parabolic curve from toX to screenX at y=60
  const path = `M 50 172 L ${toX} 172 Q ${(toX + screenX)/2} 172 ${screenX} 80`;
  svgToHtml += `
    <path d="${path}" fill="none" stroke="var(--color-airbus-cyan)" stroke-width="3"/>
    
    <!-- Threshold line at screen height (35ft) -->
    <line x1="${screenX}" y1="180" x2="${screenX}" y2="80" stroke="var(--color-mcdu-magenta)" stroke-width="1.5" stroke-dasharray="3,3"/>
    <circle cx="${screenX}" cy="80" r="5" fill="var(--color-mcdu-magenta)"/>
    <text x="${screenX + 8}" y="85" class="chart-text bold" fill="var(--color-mcdu-magenta)">35 FT Hurdle</text>
    
    <!-- Obstacle clear zone label -->
    <text x="${screenX}" y="195" class="chart-text" text-anchor="middle" fill="${textColor}">${toDistTotal}m Takeoff Dist</text>
    <text x="${toX}" y="160" class="chart-text" text-anchor="middle" fill="var(--color-mcdu-green)">Rotation V_R</text>
    
    <!-- Runway length limit marker -->
    <line x1="${rwyX}" y1="170" x2="${rwyX}" y2="200" stroke="${overrun ? 'var(--color-warning-red)' : textColor}" stroke-width="2"/>
    <text x="${rwyX}" y="215" class="chart-text bold" text-anchor="middle" fill="${overrun ? 'var(--color-warning-red)' : textColor}">Rwy End: ${Math.round(rwyLenInput)}m</text>
  `;
  
  if (overrun) {
    svgToHtml += `
      <!-- Warning Overrun Area -->
      <rect x="${rwyX}" y="177" width="${screenX - rwyX}" height="6" fill="var(--color-warning-red)" opacity="0.6"/>
      <text x="${(rwyX + screenX)/2}" y="140" class="chart-text bold" fill="var(--color-warning-red)" text-anchor="middle">OVERRUN DANGER! +${Math.round(toDistTotal - rwyLenInput)}m</text>
    `;
  }

  // Draw aircraft vector icon at end of path
  svgToHtml += `
    <g transform="translate(${screenX}, 80) rotate(-15) scale(0.7)">
      <path d="M-15,0 L15,0 M0,-5 L0,5 M-5,-8 L-8,-5 M-10,0 L-12,-3" stroke="var(--color-airbus-cyan)" stroke-width="2"/>
    </g>
  `;
  
  svgToHtml += `</svg>`;
  elements.svgTakeoff.innerHTML = svgToHtml;

  // 2. DRAW DRAG & POWER CURVE SVG
  const wD = elements.svgDrag.clientWidth || 500;
  const hD = 240;
  
  // We model velocities from 80 kts to 320 kts
  // Drag curve: D = Cd0 * q * S + (W^2) / (q * S * pi * AR * e)
  // Where q = 1/2 * rho * V^2
  let dragCurvePoints = '';
  let inducedCurvePoints = '';
  let parasiteCurvePoints = '';
  
  const minV = 80;
  const maxV = 320;
  const steps = 30;
  
  const density = comp.density;
  const area = ac.wingArea;
  const weightNewtons = (parseFloat(elements.grossWeight.value) / (elements.weightUnit.value === 'lbs' ? 2.20462 : 1)) * G;
  const cd0 = ac.cd0;
  const ar = ac.aspectRatio;
  const oswald = ac.oswaldEfficiency;
  
  let minDragForce = Infinity;
  let bestSpeed = 0;
  
  const data = [];
  
  for (let i = 0; i <= steps; i++) {
    const vKt = minV + (i / steps) * (maxV - minV);
    const vMps = vKt / 1.94384;
    const q = 0.5 * density * Math.pow(vMps, 2);
    
    const parasiteDrag = cd0 * q * area;
    const inducedDrag = Math.pow(weightNewtons, 2) / (q * area * Math.PI * ar * oswald);
    const totalDrag = parasiteDrag + inducedDrag;
    
    if (totalDrag < minDragForce) {
      minDragForce = totalDrag;
      bestSpeed = vKt;
    }
    
    data.push({ vKt, parasiteDrag, inducedDrag, totalDrag });
  }
  
  // Scale factor to map into SVG bounds (leave 40px margin around)
  const maxDragVal = Math.max(...data.map(d => d.totalDrag));
  const scaleY_Drag = (hD - 80) / maxDragVal;
  const scaleX_Drag = (wD - 100) / (maxV - minV);
  
  data.forEach((d, index) => {
    const x = 50 + (d.vKt - minV) * scaleX_Drag;
    const yDrag = hD - 40 - d.totalDrag * scaleY_Drag;
    const yInd = hD - 40 - d.inducedDrag * scaleY_Drag;
    const yPara = hD - 40 - d.parasiteDrag * scaleY_Drag;
    
    if (index === 0) {
      dragCurvePoints = `M ${x} ${yDrag}`;
      inducedCurvePoints = `M ${x} ${yInd}`;
      parasiteCurvePoints = `M ${x} ${yPara}`;
    } else {
      dragCurvePoints += ` L ${x} ${yDrag}`;
      inducedCurvePoints += ` L ${x} ${yInd}`;
      parasiteCurvePoints += ` L ${x} ${yPara}`;
    }
  });

  // Calculate thrust available at Max and Flex
  const isA380 = ac.name.includes("A380");
  const numEngines = isA380 ? 4 : 2;
  const thrustMaxTotal = ac.maxThrust * numEngines * Math.pow(density / RHO_SEA_LEVEL, 0.7);
  const flexTemp = state.overrides.flexTemp || comp.flexPossible;
  const tempC = parseFloat(elements.oatTemp.value);
  const flexFactor = flexTemp && flexTemp > tempC ? Math.max(0.75, 1 - 0.0055 * (flexTemp - tempC)) : 1.0;
  const thrustFlexTotal = thrustMaxTotal * flexFactor;

  const yThrustMax = hD - 40 - thrustMaxTotal * scaleY_Drag;
  const yThrustFlex = hD - 40 - thrustFlexTotal * scaleY_Drag;

  let svgDragHtml = `
    <svg width="${wD}" height="${hD}" viewBox="0 0 ${wD} ${hD}" xmlns="http://www.w3.org/2000/svg" style="background:transparent;">
      <!-- Grid lines -->
      <line x1="50" y1="${hD-40}" x2="${wD-50}" y2="${hD-40}" class="axis-line" stroke="${axisColor}"/>
      <line x1="50" y1="20" x2="50" y2="${hD-40}" class="axis-line" stroke="${axisColor}"/>
      
      <!-- Legend -->
      <text x="${wD-130}" y="30" class="chart-text" fill="var(--color-airbus-cyan)">━ Total Drag</text>
      <text x="${wD-130}" y="45" class="chart-text" fill="var(--color-mcdu-magenta)">┈ Induced Drag</text>
      <text x="${wD-130}" y="60" class="chart-text" fill="var(--color-mcdu-amber)">┈ Parasite Drag</text>
      <text x="${wD-130}" y="75" class="chart-text" fill="var(--color-mcdu-green)">━ Max Thrust</text>

      <!-- Plot Curves -->
      <path d="${dragCurvePoints}" fill="none" stroke="var(--color-airbus-cyan)" stroke-width="2.5"/>
      <path d="${inducedCurvePoints}" fill="none" stroke="var(--color-mcdu-magenta)" stroke-width="1.5" stroke-dasharray="3,3"/>
      <path d="${parasiteCurvePoints}" fill="none" stroke="var(--color-mcdu-amber)" stroke-width="1.5" stroke-dasharray="3,3"/>
      
      <!-- Thrust Available Lines -->
      <line x1="50" y1="${yThrustMax}" x2="${wD-50}" y2="${yThrustMax}" stroke="var(--color-mcdu-green)" stroke-width="2"/>
  `;

  if (flexTemp) {
    svgDragHtml += `<line x1="50" y1="${yThrustFlex}" x2="${wD-50}" y2="${yThrustFlex}" stroke="var(--color-mcdu-orange)" stroke-width="1.5" stroke-dasharray="4,4"/>
                    <text x="${wD-150}" y="${yThrustFlex - 6}" class="chart-text" fill="var(--color-mcdu-orange)">Flex Thrust</text>`;
  }

  // Plot Green Dot Speed (Optimal Glide Speed)
  const gdX = 50 + (comp.toSpeeds.vGD - minV) * scaleX_Drag;
  const gdY = hD - 40 - minDragForce * scaleY_Drag;
  
  svgDragHtml += `
    <circle cx="${gdX}" cy="${gdY}" r="5" fill="var(--color-mcdu-green)"/>
    <line x1="${gdX}" y1="${hD-40}" x2="${gdX}" y2="${gdY}" stroke="${textColor}" stroke-width="1" stroke-dasharray="2,2"/>
    <text x="${gdX}" y="${gdY - 10}" class="chart-text bold" text-anchor="middle" fill="var(--color-mcdu-green)">GD: ${comp.toSpeeds.vGD} kts</text>
    
    <!-- Y-axis Label -->
    <text x="15" y="25" class="chart-text" fill="${textColor}">Force (kN)</text>
    <!-- X-axis Label -->
    <text x="${wD-80}" y="${hD-20}" class="chart-text" fill="${textColor}">Speed (kts)</text>
  `;
  
  svgDragHtml += `</svg>`;
  elements.svgDrag.innerHTML = svgDragHtml;

  // 3. DRAW LANDING DECELERATION PROFILE SVG
  const wL = elements.svgLanding.clientWidth || 500;
  const hL = 240;
  
  const lDistTotal = comp.landing.landingDistance;
  const scaleX_L = (wL - 120) / Math.max(lDistTotal, rwyLenInput);
  
  const touchX = 50 + 300 * scaleX_L; // 300m air transition
  const stopX = 50 + lDistTotal * scaleX_L;
  const rwyEnd_L = 50 + rwyLenInput * scaleX_L;
  const overrunL = lDistTotal > rwyLenInput;
  
  let svgLHtml = `
    <svg width="${wL}" height="${hL}" viewBox="0 0 ${wL} ${hL}" xmlns="http://www.w3.org/2000/svg" style="background:transparent;">
      <!-- Grid/Runway lines -->
      <line x1="50" y1="180" x2="${wL-30}" y2="180" class="axis-line" stroke="${axisColor}"/>
      
      <!-- Runway representation -->
      <rect x="50" y="177" width="${wL-100}" height="6" fill="${overrunL ? 'var(--color-warning-red)' : '#4a5568'}" opacity="0.8"/>
  `;
  
  // Draw runway markings
  for (let rx = 50; rx < Math.min(wL-50, rwyEnd_L); rx += 30) {
    svgLHtml += `<line x1="${rx}" y1="180" x2="${rx+15}" y2="180" stroke="#fff" stroke-width="2"/>`;
  }
  
  // Trajectory: 3-deg glideslope from x=0, y=80 down to touchX, y=172
  const descentPath = `M 20 50 L ${touchX} 172 L ${stopX} 172`;
  
  svgLHtml += `
    <path d="${descentPath}" fill="none" stroke="var(--color-mcdu-cyan)" stroke-width="2"/>
    
    <!-- Touchdown marker -->
    <circle cx="${touchX}" cy="172" r="5" fill="var(--color-mcdu-green)"/>
    <text x="${touchX}" y="150" class="chart-text" text-anchor="middle" fill="var(--color-mcdu-green)">Touchdown: VREF</text>
    
    <!-- Deceleration stop point marker -->
    <circle cx="${stopX}" cy="172" r="5" fill="var(--color-warning-red)"/>
    <line x1="${stopX}" y1="180" x2="${stopX}" y2="140" stroke="var(--color-mcdu-green)" stroke-width="1.5" stroke-dasharray="3,3"/>
    <text x="${stopX}" y="130" class="chart-text bold" text-anchor="middle" fill="var(--color-mcdu-green)">Full Stop</text>
    <text x="${(touchX + stopX)/2}" y="195" class="chart-text" text-anchor="middle" fill="${textColor}">Braking run: ${comp.landing.groundRoll}m</text>
    <text x="${stopX}" y="212" class="chart-text" text-anchor="middle" fill="${textColor}">Total Stop: ${lDistTotal}m</text>

    <!-- Runway End line -->
    <line x1="${rwyEnd_L}" y1="170" x2="${rwyEnd_L}" y2="200" stroke="${overrunL ? 'var(--color-warning-red)' : textColor}" stroke-width="2"/>
    <text x="${rwyEnd_L}" y="225" class="chart-text bold" text-anchor="middle" fill="${overrunL ? 'var(--color-warning-red)' : textColor}">Rwy End: ${Math.round(rwyLenInput)}m</text>
  `;
  
  if (overrunL) {
    svgLHtml += `
      <!-- Warning Overrun Area -->
      <rect x="${rwyEnd_L}" y="177" width="${stopX - rwyEnd_L}" height="6" fill="var(--color-warning-red)" opacity="0.6"/>
      <text x="${(rwyEnd_L + stopX)/2}" y="90" class="chart-text bold" fill="var(--color-warning-red)" text-anchor="middle">RUNWAY OVERRUN! +${Math.round(lDistTotal - rwyLenInput)}m</text>
    `;
  }
  
  svgLHtml += `</svg>`;
  elements.svgLanding.innerHTML = svgLHtml;
}
