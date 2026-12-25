/**
 * Ashwa Racing DAQ — Live Telemetry & Binary Log Analysis Client
 * Pure vanilla ES6 (zero build step, zero external libraries).
 */

/* -------------------------------------------------------------------------
   1. Signal Definitions & Vehicle Calibration Defaults
   ------------------------------------------------------------------------- */

const SIGNALS = {
  gear:            { n: 'Gear',           u: '',     lo: 0,    hi: 6,     d: 0, c: '#10b981' },
  rpm:             { n: 'RPM',            u: 'rpm',  lo: 0,    hi: 12000, d: 0, c: '#eab308' },
  batt:            { n: 'Battery',        u: 'V',    lo: 10,   hi: 15,    d: 2, c: '#a855f7' },
  engine_temp:     { n: 'Engine Temp',    u: '°C',   lo: 0,    hi: 120,   d: 1, c: '#ea580c' },
  brake_pressure:  { n: 'Brake Pressure', u: 'bar',  lo: 0,    hi: 120,   d: 1, c: '#e11d24' },
  throttle_driver: { n: 'APS (Driver)',   u: '%',    lo: 0,    hi: 100,   d: 0, c: '#3b82f6' },
  throttle_pos:    { n: 'TPS (Body)',     u: '%',    lo: 0,    hi: 100,   d: 0, c: '#06b6d4' },
  ecu_temp:        { n: 'ECU Temp',       u: '°C',   lo: 0,    hi: 100,   d: 1, c: '#f59e0b' },
  gnd_spd:         { n: 'Ground Speed',   u: 'km/h', lo: 0,    hi: 140,   d: 1, c: '#10b981' },
  drv_spd:         { n: 'Drive Speed',    u: 'km/h', lo: 0,    hi: 140,   d: 1, c: '#06b6d4' },
  slip_err:        { n: 'TC Slip Err',    u: '%',    lo: -20,  hi: 20,    d: 1, c: '#f59e0b' },
  accel_ms2:       { n: 'Long Accel',     u: 'm/s²', lo: -20,  hi: 20,    d: 2, c: '#22c55e' },
  fuel_left:       { n: 'Fuel Left',      u: 'L',    lo: 0,    hi: 10,    d: 2, c: '#10b981' },
  fuel_used:       { n: 'Fuel Used',      u: 'L',    lo: 0,    hi: 10,    d: 2, c: '#ea580c' },
  kmpl:            { n: 'Mileage',        u: 'km/L', lo: 0,    hi: 20,    d: 1, c: '#3b82f6' },
  km_left:         { n: 'Range Left',     u: 'km',   lo: 0,    hi: 100,   d: 1, c: '#22c55e' },
  dist_km:         { n: 'Distance',       u: 'km',   lo: 0,    hi: 50,    d: 2, c: '#a855f7' },
  damp_fl:         { n: 'Damper FL',      u: 'mm',   lo: 0,    hi: 75,    d: 1, c: '#3b82f6' },
  damp_fr:         { n: 'Damper FR',      u: 'mm',   lo: 0,    hi: 75,    d: 1, c: '#22c55e' },
  damp_rl:         { n: 'Damper RL',      u: 'mm',   lo: 0,    hi: 75,    d: 1, c: '#a855f7' },
  damp_rr:         { n: 'Damper RR',      u: 'mm',   lo: 0,    hi: 75,    d: 1, c: '#eab308' },
  lg_spd:          { n: 'LG Speed',       u: 'km/h', lo: 0,    hi: 140,   d: 1, c: '#10b981' },
  rg_spd:          { n: 'RG Speed',       u: 'km/h', lo: 0,    hi: 140,   d: 1, c: '#22c55e' },
  ld_spd:          { n: 'LD Speed',       u: 'km/h', lo: 0,    hi: 140,   d: 1, c: '#06b6d4' },
  rd_spd:          { n: 'RD Speed',       u: 'km/h', lo: 0,    hi: 140,   d: 1, c: '#3b82f6' },
  acc_x:           { n: 'IMU Acc X',      u: 'g',    lo: -2,   hi: 2,     d: 2, c: '#e11d24' },
  acc_y:           { n: 'IMU Acc Y',      u: 'g',    lo: -2,   hi: 2,     d: 2, c: '#10b981' },
  acc_z:           { n: 'IMU Acc Z',      u: 'g',    lo: -2,   hi: 2,     d: 2, c: '#3b82f6' },
  pitch:           { n: 'Pitch',          u: '°',    lo: -30,  hi: 30,    d: 1, c: '#f59e0b' },
  roll:            { n: 'Roll',           u: '°',    lo: -30,  hi: 30,    d: 1, c: '#a855f7' },
  yaw:             { n: 'Yaw',            u: '°',    lo: -180, hi: 180,   d: 1, c: '#9ca3af' },
};

const DAMPER_KEYS = ['damp_fl', 'damp_fr', 'damp_rl', 'damp_rr'];
const WHEEL_KEYS  = ['lg_spd', 'rg_spd', 'ld_spd', 'rd_spd'];

const DERIVED_DEF = {
  damp_fl_vel:             { n: 'FL Damper Vel',  u: 'mm/s', lo: -100, hi: 100, d: 1, c: '#3b82f6' },
  damp_fr_vel:             { n: 'FR Damper Vel',  u: 'mm/s', lo: -100, hi: 100, d: 1, c: '#22c55e' },
  damp_rl_vel:             { n: 'RL Damper Vel',  u: 'mm/s', lo: -100, hi: 100, d: 1, c: '#a855f7' },
  damp_rr_vel:             { n: 'RR Damper Vel',  u: 'mm/s', lo: -100, hi: 100, d: 1, c: '#eab308' },
  travel_front_rear_delta: { n: 'F-R Travel Δ',   u: 'mm',   lo: -100, hi: 100, d: 1, c: '#3b82f6' },
  travel_left_right_delta: { n: 'L-R Travel Δ',   u: 'mm',   lo: -100, hi: 100, d: 1, c: '#22c55e' },
  ground_lr_delta:         { n: 'Ground Spd L-R', u: 'km/h', lo: -100, hi: 100, d: 1, c: '#10b981' },
  drive_lr_delta:          { n: 'Drive Spd L-R',  u: 'km/h', lo: -100, hi: 100, d: 1, c: '#06b6d4' },
};

const DERIVED_KEYS = Object.keys(DERIVED_DEF);
const ALL_CHANNELS = { ...SIGNALS, ...DERIVED_DEF };
const DEFAULT_TRACES = ['rpm', 'gnd_spd', 'throttle_pos', 'slip_err'];

const DEFAULT_CAR_SPEC = {
  speedMode: 'speed',
  groundUnit: 'kmh',
  wheelCircMm: 1600,
  wheelSpeedMax: 120,
  dampMax:       { damp_fl: 75, damp_fr: 75, damp_rl: 75, damp_rr: 75 },
  dampScale:     { damp_fl: 1,  damp_fr: 1,  damp_rl: 1,  damp_rr: 1  },
  dampZero:      { damp_fl: 0,  damp_fr: 0,  damp_rl: 0,  damp_rr: 0  },
  dampDirection: { damp_fl: 1,  damp_fr: 1,  damp_rl: 1,  damp_rr: 1  },
};

let carSpec = { ...DEFAULT_CAR_SPEC };
try {
  const saved = JSON.parse(localStorage.getItem('ashwaCarSpec') || '{}');
  carSpec = {
    ...DEFAULT_CAR_SPEC,
    ...saved,
    dampMax:       { ...DEFAULT_CAR_SPEC.dampMax,       ...saved.dampMax },
    dampScale:     { ...DEFAULT_CAR_SPEC.dampScale,     ...saved.dampScale },
    dampZero:      { ...DEFAULT_CAR_SPEC.dampZero,      ...saved.dampZero },
    dampDirection: { ...DEFAULT_CAR_SPEC.dampDirection, ...saved.dampDirection },
  };
} catch {
  /* ignore corrupt localStorage */
}

/* -------------------------------------------------------------------------
   2. Application State & Lightweight DOM Helpers
   ------------------------------------------------------------------------- */

let data = {};
let hist = [];
let lastHistSeq = 0;
let paused = false;
let rateHz = 50;
let peakG = 0;

let offlineMode = false;
let offlineBin = null;
let offlineIndex = 0;
let offlineTimer = null;
let offlineName = '';
let offlineCursorTime = null;

let testMode = false;
let testTimer = null;
let testStart = 0;

let viewWindowSec = 10;
let sharedCursor = null;
let graphs = [];
let graphSequence = 0;

let localFiles = [];
let piFiles = [];
let joinInfo = null;
let logState = { active: false, rows: 0, file: null, last_file: null, auto_latched: false, auto_started: false };
let isLocalClient = false;
let appQuitting = false;

let pollTimer = null;
let pollBusy = false;
let rafId = 0;
let dirtyAll = false;
const dirtyGraphs = new Set();

const elCache = {};
const $ = id => elCache[id] || (elCache[id] = document.getElementById(id));
const isNum = v => v !== null && v !== undefined && v === v && Number.isFinite(Number(v));

function fmtVal(v, key) {
  if (!isNum(v)) return '---';
  const decimals = ALL_CHANNELS[key]?.d ?? 1;
  return decimals === 0 ? Math.round(Number(v)).toLocaleString() : Number(v).toFixed(decimals);
}

function speedFactor() {
  return { kmh: 0.0036, mph: 0.002236936, ms: 0.001 }[carSpec.groundUnit] || 0.0036;
}

function driveValue(v) {
  if (!isNum(v)) return null;
  if (carSpec.speedMode === 'rpm') {
    return Number(v) * Number(carSpec.wheelCircMm || 1600) / 60 * speedFactor();
  }
  return Number(v);
}

function setTxt(id, text) {
  const el = $(id);
  if (el && el._t !== text) {
    el._t = text;
    el.textContent = text;
  }
}

function setWidth(id, width) {
  const el = $(id);
  if (el && el._w !== width) {
    el._w = width;
    el.style.width = width;
  }
}

function setHeight(id, height) {
  const el = $(id);
  if (el && el._h !== height) {
    el._h = height;
    el.style.height = height;
  }
}

/* -------------------------------------------------------------------------
   3. 24-Segment Motorsport RPM Tachometer
   ------------------------------------------------------------------------- */

const rpmSegEls = [];
let lastLitSegs = -1;

(function initRpmSegments() {
  const container = $('rpmSegs');
  for (let i = 0; i < 24; i++) {
    const seg = document.createElement('i');
    seg.className = i >= 19 ? 'r' : i >= 15 ? 'a' : 'g';
    container.appendChild(seg);
    rpmSegEls.push(seg);
  }
})();

function setRpmSegs(rpm) {
  const lit = isNum(rpm) ? Math.max(0, Math.min(24, Math.round(Number(rpm) / 12000 * 24))) : 0;
  if (lit !== lastLitSegs) {
    for (let i = 0; i < 24; i++) {
      rpmSegEls[i].classList.toggle('on', i < lit);
    }
    lastLitSegs = lit;
  }

  const gearBox = $('gearBox');
  const shiftClass = isNum(rpm) && Number(rpm) >= 10800
    ? 'gear-box shift-red'
    : isNum(rpm) && Number(rpm) >= 9400
      ? 'gear-box shift-warn'
      : 'gear-box';
  if (gearBox.className !== shiftClass) {
    gearBox.className = shiftClass;
  }
}

/* -------------------------------------------------------------------------
   4. Trace Pane Management & Independent Timescale Zoom
   ------------------------------------------------------------------------- */

function graphOptionsHtml() {
  const rawOpts = Object.keys(SIGNALS)
    .map(k => `<option value="${k}">${SIGNALS[k].n}${SIGNALS[k].u ? ' (' + SIGNALS[k].u + ')' : ''}</option>`)
    .join('');
  const calcOpts = DERIVED_KEYS
    .map(k => `<option value="${k}">${ALL_CHANNELS[k].n}${ALL_CHANNELS[k].u ? ' (' + ALL_CHANNELS[k].u + ')' : ''}</option>`)
    .join('');
  return `<optgroup label="CAN &amp; IMU">${rawOpts}</optgroup><optgroup label="Calculated">${calcOpts}</optgroup>`;
}

function effectiveWindowSec(graph) {
  return graph.windowSec !== null ? graph.windowSec : viewWindowSec;
}

function formatWinLabel(sec) {
  if (sec === 0) return 'FULL';
  if (sec < 10) return sec.toFixed(1) + 's';
  if (sec < 60) return Math.round(sec) + 's';
  const mins = Math.floor(sec / 60);
  const rem = Math.round(sec % 60);
  return rem ? `${mins}m${String(rem).padStart(2, '0')}s` : `${mins}m`;
}

function updateGraphBadge(graph) {
  if (!graph.gw) return;
  graph.gw.textContent = formatWinLabel(effectiveWindowSec(graph));
  graph.gw.className = 'graph-win' + (graph.windowSec !== null ? ' custom' : '');
  graph.gw.title = graph.windowSec !== null
    ? 'Independent timescale (click to sync with global window)'
    : 'Global window (scroll on graph to zoom independently)';
}

function getAvailableSpanSec() {
  if (offlineMode && offlineBin && offlineBin.n > 1) {
    return Math.max(0.5, (offlineBin.times[offlineBin.n - 1] - offlineBin.times[0]) / 1000);
  }
  if (hist.length > 1) {
    return Math.max(0.5, (Number(hist[hist.length - 1].__time_ms) - Number(hist[0].__time_ms)) / 1000);
  }
  return Math.max(10, viewWindowSec || 60);
}

function setHoverFromEvent(graph, clientX) {
  const rect = graph.cv.getBoundingClientRect();
  const frac = Math.max(0, Math.min(1, (clientX - rect.left - graph.L) / Math.max(1, graph.pw)));
  const span = Math.max(1, graph.tEnd - graph.tStart);
  const timeMs = graph.tStart + frac * span;
  sharedCursor = {
    timeMs,
    offsetFromEndMs: graph.tEnd - timeMs,
    srcUid: graph.uid,
    srcFrac: frac,
  };
}

function scheduleDraw(onlyGraph = null) {
  if (onlyGraph) {
    dirtyGraphs.add(onlyGraph);
  } else {
    dirtyAll = true;
  }
  if (!rafId) {
    rafId = requestAnimationFrame(flushDraw);
  }
}

function flushDraw() {
  rafId = 0;
  if (dirtyAll) {
    dirtyAll = false;
    dirtyGraphs.clear();
    updateDerivedReadout();
    for (let i = 0; i < graphs.length; i++) {
      drawGraph(graphs[i]);
    }
    drawGG();
  } else if (dirtyGraphs.size) {
    const batch = [...dirtyGraphs];
    dirtyGraphs.clear();
    for (let i = 0; i < batch.length; i++) {
      drawGraph(batch[i]);
    }
  }
}

function redraw() {
  scheduleDraw(null);
}

function zoomGraph(graph, deltaY, deltaMode, clientX) {
  const eff = effectiveWindowSec(graph);
  const avail = getAvailableSpanSec();
  const curSec = eff > 0 ? eff : Math.max(1, avail);

  let dy = deltaMode === 1 ? deltaY * 33 : deltaMode === 2 ? deltaY * 200 : deltaY;
  dy = Math.max(-250, Math.min(250, dy));

  const factor = Math.exp(dy * 0.0022);
  const minSec = 0.5;
  const maxSec = offlineMode ? Math.max(10, avail) : Math.max(300, avail);
  const nextSec = curSec * factor;

  if (offlineMode && dy > 0 && nextSec >= avail * 0.99) {
    graph.windowSec = 0;
  } else {
    graph.windowSec = Math.max(minSec, Math.min(maxSec, nextSec));
  }

  updateGraphBadge(graph);
  if (clientX !== undefined) {
    drawGraph(graph);
    setHoverFromEvent(graph, clientX);
    scheduleDraw(null);
  } else {
    scheduleDraw(graph);
  }
}

function resetGraphWindow(uid) {
  const graph = graphs.find(g => g.uid === uid);
  if (!graph) return;
  graph.windowSec = null;
  updateGraphBadge(graph);
  scheduleDraw(graph);
}

function resetAllGraphWindows() {
  for (const g of graphs) {
    g.windowSec = null;
    updateGraphBadge(g);
  }
  scheduleDraw(null);
}

function addGraph(key = null, refresh = true) {
  if (!key) {
    key = ['brake_pressure', 'engine_temp', 'damp_fl', 'fuel_left'].find(
      k => !graphs.some(g => g.key === k)
    ) || 'rpm';
  }

  const uid = graphSequence++;
  const graph = { uid, key, L: 46, pw: 1, windowSec: null, tStart: 0, tEnd: 10000 };
  const pane = document.createElement('section');
  pane.className = 'pane';
  pane.innerHTML =
    `<div class="ph">` +
      `<select id="sel${uid}">${graphOptionsHtml()}</select>` +
      `<div class="ph-r">` +
        `<span class="hstat" id="hs${uid}"></span>` +
        `<span class="hv" id="hv${uid}">---</span>` +
        `<button class="graph-win" id="gw${uid}" onclick="resetGraphWindow(${uid})">10s</button>` +
        `<button class="graph-remove" onclick="removeGraph(${uid})" title="Remove trace">×</button>` +
      `</div>` +
    `</div>` +
    `<div class="pb"><canvas id="cv${uid}"></canvas></div>`;

  $('charts').appendChild(pane);
  graph.cv = $('cv' + uid);
  graph.hv = $('hv' + uid);
  graph.hs = $('hs' + uid);
  graph.gw = $('gw' + uid);

  const sel = $('sel' + uid);
  sel.value = key;
  sel.onchange = () => {
    graph.key = sel.value;
    scheduleDraw(graph);
  };

  graph.cv.onmousemove = e => {
    setHoverFromEvent(graph, e.clientX);
    scheduleDraw(null);
  };
  graph.cv.onmouseleave = () => {
    sharedCursor = null;
    scheduleDraw(null);
  };
  graph.cv.onclick = e => {
    if (!offlineMode || !offlineBin) return;
    const rect = graph.cv.getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, (e.clientX - rect.left - graph.L) / Math.max(1, graph.pw)));
    seekOfflineTime(graph.tStart + frac * (graph.tEnd - graph.tStart));
  };
  graph.cv.ondblclick = () => resetGraphWindow(uid);

  graph.cv.addEventListener('wheel', e => {
    e.preventDefault();
    e.stopPropagation();
    zoomGraph(graph, e.deltaY, e.deltaMode, e.clientX);
  }, { passive: false });

  // Two-finger pinch-to-zoom for touchscreens
  let pinch = null;
  graph.cv.addEventListener('touchstart', e => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const eff = effectiveWindowSec(graph);
      pinch = {
        d0: Math.max(10, Math.hypot(dx, dy)),
        startSec: eff > 0 ? eff : getAvailableSpanSec(),
      };
    }
  }, { passive: true });

  graph.cv.addEventListener('touchmove', e => {
    if (pinch && e.touches.length === 2) {
      e.preventDefault();
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const d1 = Math.max(10, Math.hypot(dx, dy));
      const avail = getAvailableSpanSec();
      const maxSec = offlineMode ? Math.max(10, avail) : Math.max(300, avail);
      graph.windowSec = Math.max(0.5, Math.min(maxSec, pinch.startSec * (pinch.d0 / d1)));
      updateGraphBadge(graph);
      scheduleDraw(graph);
    }
  }, { passive: false });

  graph.cv.addEventListener('touchend', e => { if (e.touches.length < 2) pinch = null; }, { passive: true });
  graph.cv.addEventListener('touchcancel', () => { pinch = null; }, { passive: true });

  graphs.push(graph);
  updateGraphBadge(graph);
  updateRemoveButtons();
  if (refresh) {
    scheduleDraw(graph);
    pane.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
}

function updateRemoveButtons() {
  $('charts').querySelectorAll('.graph-remove').forEach(btn => {
    btn.disabled = graphs.length <= 1;
  });
}

function removeGraph(uid) {
  if (graphs.length <= 1) return;
  const idx = graphs.findIndex(g => g.uid === uid);
  if (idx < 0) return;
  graphs[idx].cv.closest('.pane').remove();
  graphs.splice(idx, 1);
  updateRemoveButtons();
  scheduleDraw(null);
}

DEFAULT_TRACES.forEach(k => addGraph(k, false));

/* -------------------------------------------------------------------------
   5. 60 FPS Canvas Rendering (Per-Pixel Min/Max Binning & G-G Circle)
   ------------------------------------------------------------------------- */

function setupCanvas(canvas) {
  const rect = canvas.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  const w = Math.max(1, rect.width);
  const h = Math.max(1, rect.height);
  const cw = Math.max(1, Math.round(w * dpr));
  const ch = Math.max(1, Math.round(h * dpr));

  // Only reallocate GPU backing store when size or DPR changes
  if (canvas._cw !== cw || canvas._ch !== ch || canvas._dpr !== dpr) {
    canvas.width = cw;
    canvas.height = ch;
    canvas._cw = cw;
    canvas._ch = ch;
    canvas._dpr = dpr;
  }

  const ctx = canvas._ctx || (canvas._ctx = canvas.getContext('2d', { alpha: false }));
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return [ctx, w, h];
}

function graphValue(row, key) {
  return DAMPER_KEYS.includes(key) && isNum(row[key + '_mm']) ? row[key + '_mm'] : row[key];
}

function offlineColumn(key) {
  if (!offlineBin) return null;
  if (DAMPER_KEYS.includes(key) && offlineBin.derived[key + '_mm']) {
    return offlineBin.derived[key + '_mm'];
  }
  return offlineBin.derived[key] || offlineBin.cols[key] || null;
}

function lowerBoundTyped(arr, len, target) {
  let lo = 0;
  let hi = len;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (arr[mid] < target) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function lowerBoundHist(targetMs) {
  let lo = 0;
  let hi = hist.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (Number(hist[mid].__time_ms) < targetMs) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function formatRelSec(sec, spanSec) {
  if (sec <= 0.02) return '0s';
  if (spanSec < 10) return '-' + sec.toFixed(1) + 's';
  if (spanSec < 120) return '-' + Math.round(sec) + 's';
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `-${m}:${String(s).padStart(2, '0')}`;
}

function elapsedFmt(ms, precise) {
  const t = Math.max(0, ms / 1000);
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const sec = precise ? (t % 60).toFixed(1) : String(Math.floor(t % 60)).padStart(2, '0');
  const secStr = precise && Number(sec) < 10 ? '0' + sec : sec;
  return h ? `${h}:${String(m).padStart(2, '0')}:${secStr}` : `${m}:${secStr}`;
}

function hexAlpha(hex, alpha) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

// Reusable typed bin buffers for zero-GC min/max waveform decimation
let binMin = new Float32Array(2048);
let binMax = new Float32Array(2048);
let binCnt = new Uint32Array(2048);

function ensureBinCapacity(width) {
  if (binMin.length < width) {
    binMin = new Float32Array(width);
    binMax = new Float32Array(width);
    binCnt = new Uint32Array(width);
  }
}

function drawGraph(graph) {
  const [ctx, w, h] = setupCanvas(graph.cv);
  const key = graph.key;
  const meta = ALL_CHANNELS[key];
  const L = 46, R = 8, T = 8, B = 18;
  const pw = Math.max(1, w - L - R);
  const ph = Math.max(1, h - T - B);
  graph.L = L;
  graph.pw = pw;

  ctx.fillStyle = '#07080a';
  ctx.fillRect(0, 0, w, h);
  ctx.font = '10px Consolas,"Cascadia Mono",monospace';

  const eff = effectiveWindowSec(graph);
  let tStart = 0, tEnd = 10000;
  let a = 0, b = 0;
  let isOff = false;
  let colArr = null;

  if (offlineMode && offlineBin && offlineBin.n) {
    isOff = true;
    const times = offlineBin.times;
    const n = offlineBin.n;
    const tMin = times[0];
    const tMax = times[n - 1];

    if (eff > 0) {
      const winMs = eff * 1000;
      const half = winMs / 2;
      const center = offlineCursorTime ?? tMin;
      tStart = center - half;
      tEnd = center + half;
      if (tStart < tMin) { tStart = tMin; tEnd = Math.min(tMax, tMin + winMs); }
      if (tEnd > tMax) { tEnd = tMax; tStart = Math.max(tMin, tMax - winMs); }
    } else {
      tStart = tMin;
      tEnd = tMax;
    }
    if (tEnd <= tStart) tEnd = tStart + 1000;
    a = Math.max(0, lowerBoundTyped(times, n, tStart) - 1);
    b = Math.min(n, lowerBoundTyped(times, n, tEnd) + 2);
    colArr = offlineColumn(key);
  } else if (hist.length) {
    const n = hist.length;
    const tMin = Number(hist[0].__time_ms);
    const tMax = Number(hist[n - 1].__time_ms);
    if (eff > 0) {
      tEnd = tMax;
      tStart = tEnd - eff * 1000;
      a = Math.max(0, lowerBoundHist(tStart) - 1);
      b = n;
    } else {
      tStart = tMin;
      tEnd = tMax;
      a = 0;
      b = n;
    }
    if (tEnd <= tStart) tStart = tEnd - (eff > 0 ? eff * 1000 : 10000);
  } else {
    tStart = 0;
    tEnd = (eff > 0 ? eff : 10) * 1000;
  }

  graph.tStart = tStart;
  graph.tEnd = tEnd;
  const span = Math.max(1, tEnd - tStart);
  const spanSec = span / 1000;
  const count = Math.max(0, b - a);

  // Auto-scale Y axis from visible window samples
  let rawLo = Infinity;
  let rawHi = -Infinity;
  if (isOff && colArr) {
    const times = offlineBin.times;
    for (let i = a; i < b; i++) {
      const t = times[i];
      if (t >= tStart && t <= tEnd) {
        const v = colArr[i];
        if (v === v) {
          if (v < rawLo) rawLo = v;
          if (v > rawHi) rawHi = v;
        }
      }
    }
    if (rawLo === Infinity) {
      for (let i = a; i < b; i++) {
        const v = colArr[i];
        if (v === v) {
          if (v < rawLo) rawLo = v;
          if (v > rawHi) rawHi = v;
        }
      }
    }
  } else if (!isOff && count) {
    for (let i = a; i < b; i++) {
      const r = hist[i];
      const t = Number(r.__time_ms);
      if (t >= tStart && t <= tEnd) {
        const v = graphValue(r, key);
        if (isNum(v)) {
          const nv = Number(v);
          if (nv < rawLo) rawLo = nv;
          if (nv > rawHi) rawHi = nv;
        }
      }
    }
    if (rawLo === Infinity) {
      for (let i = a; i < b; i++) {
        const v = graphValue(hist[i], key);
        if (isNum(v)) {
          const nv = Number(v);
          if (nv < rawLo) rawLo = nv;
          if (nv > rawHi) rawHi = nv;
        }
      }
    }
  }

  const hasData = rawLo !== Infinity;
  let lo = hasData ? rawLo : 0;
  let hi = hasData ? rawHi : 1;
  if (hi === lo) { hi += 1; lo -= 1; }
  const pad = (hi - lo) * 0.1;
  lo -= pad;
  hi += pad;
  const invY = ph / (hi - lo);

  // Draw gridlines and axis tick labels
  ctx.strokeStyle = '#181c22';
  ctx.fillStyle = '#68707d';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const y = Math.round(T + ph * i / 4) + 0.5;
    const v = hi - (hi - lo) * i / 4;
    ctx.beginPath();
    ctx.moveTo(L, y);
    ctx.lineTo(w - R, y);
    ctx.stroke();
    const lbl = Math.abs(v) >= 1000 ? v.toFixed(0) : Math.abs(v) < 10 ? v.toFixed(1) : v.toFixed(0);
    ctx.textAlign = 'right';
    ctx.fillText(lbl, L - 4, y + 3);
  }

  ctx.textAlign = 'left';
  for (let i = 0; i <= 4; i++) {
    const f = i / 4;
    const x = Math.round(L + pw * f) + 0.5;
    ctx.beginPath();
    ctx.moveTo(x, T);
    ctx.lineTo(x, T + ph);
    ctx.stroke();
    const label = isOff ? elapsedFmt(tStart + span * f, spanSec < 10) : formatRelSec(spanSec * (1 - f), spanSec);
    ctx.fillText(label, Math.max(L - 2, Math.min(x - 12, w - 40)), h - 4);
  }

  // Bipolar zero reference line
  if (lo < 0 && hi > 0) {
    const y0 = Math.round(T + ph - (0 - lo) * invY) + 0.5;
    ctx.strokeStyle = '#323844';
    ctx.beginPath();
    ctx.moveTo(L, y0);
    ctx.lineTo(w - R, y0);
    ctx.stroke();
  }

  // Draw clipped waveform trace
  ctx.save();
  ctx.beginPath();
  ctx.rect(L, T, pw, ph);
  ctx.clip();

  const ipw = Math.max(1, Math.floor(pw));
  if (hasData && count > 0) {
    if (count > ipw * 1.6) {
      // Dense data: per-pixel min/max envelope binning (preserves all spikes in O(N))
      ensureBinCapacity(ipw);
      binCnt.fill(0, 0, ipw);
      const scaleX = (ipw - 1) / span;

      if (isOff && colArr) {
        const times = offlineBin.times;
        for (let i = a; i < b; i++) {
          const v = colArr[i];
          if (v !== v) continue;
          const px = Math.floor((times[i] - tStart) * scaleX);
          if (px < 0 || px >= ipw) continue;
          if (binCnt[px] === 0) { binMin[px] = v; binMax[px] = v; binCnt[px] = 1; }
          else { if (v < binMin[px]) binMin[px] = v; if (v > binMax[px]) binMax[px] = v; binCnt[px]++; }
        }
      } else {
        for (let i = a; i < b; i++) {
          const r = hist[i];
          const v = graphValue(r, key);
          if (!isNum(v)) continue;
          const px = Math.floor((Number(r.__time_ms) - tStart) * scaleX);
          if (px < 0 || px >= ipw) continue;
          const nv = Number(v);
          if (binCnt[px] === 0) { binMin[px] = nv; binMax[px] = nv; binCnt[px] = 1; }
          else { if (nv < binMin[px]) binMin[px] = nv; if (nv > binMax[px]) binMax[px] = nv; binCnt[px]++; }
        }
      }

      // Subtle flat area fill
      ctx.fillStyle = hexAlpha(meta.c, 0.06);
      ctx.beginPath();
      let firstX = -1, lastX = -1;
      for (let px = 0; px < ipw; px++) {
        if (!binCnt[px]) continue;
        const x = L + px + 0.5;
        const yHi = T + ph - (binMax[px] - lo) * invY;
        if (firstX < 0) { firstX = x; ctx.moveTo(x, T + ph); ctx.lineTo(x, yHi); }
        else ctx.lineTo(x, yHi);
        lastX = x;
      }
      if (lastX >= 0) { ctx.lineTo(lastX, T + ph); ctx.closePath(); ctx.fill(); }

      // Peak-preserving stroke
      ctx.strokeStyle = meta.c;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      let on = false;
      for (let px = 0; px < ipw; px++) {
        if (!binCnt[px]) { on = false; continue; }
        const x = L + px + 0.5;
        const y1 = T + ph - (binMin[px] - lo) * invY;
        const y2 = T + ph - (binMax[px] - lo) * invY;
        if (!on) { ctx.moveTo(x, y1); if (y2 !== y1) ctx.lineTo(x, y2); on = true; }
        else { ctx.lineTo(x, y1); if (y2 !== y1) ctx.lineTo(x, y2); }
      }
      ctx.stroke();
    } else {
      // Sparse data: direct anti-aliased polyline
      const ptsX = [];
      ctx.strokeStyle = meta.c;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      let on = false;
      for (let i = a; i < b; i++) {
        const t = isOff ? offlineBin.times[i] : Number(hist[i].__time_ms);
        const v = isOff ? (colArr ? colArr[i] : NaN) : graphValue(hist[i], key);
        if (!isNum(v)) { on = false; continue; }
        const x = L + pw * ((t - tStart) / span);
        const y = T + ph - (Number(v) - lo) * invY;
        ptsX.push(x);
        if (!on) { ctx.moveTo(x, y); on = true; }
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      if (ptsX.length > 1) {
        ctx.fillStyle = hexAlpha(meta.c, 0.06);
        ctx.lineTo(ptsX[ptsX.length - 1], T + ph);
        ctx.lineTo(ptsX[0], T + ph);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  // Time-synced crosshair, trace marker dot & inline floating badge
  let curTime = null;
  if (sharedCursor) {
    curTime = isOff ? sharedCursor.timeMs : (tEnd - sharedCursor.offsetFromEndMs);
  } else if (isOff && offlineCursorTime !== null) {
    curTime = offlineCursorTime;
  }

  let shownVal = isOff
    ? (colArr && offlineBin ? colArr[offlineIndex] : null)
    : (hist.length ? graphValue(hist[hist.length - 1], key) : null);

  if (curTime !== null && count > 0) {
    const curFrac = (curTime - tStart) / span;
    if (curFrac >= 0 && curFrac <= 1) {
      const x = Math.round(L + pw * curFrac) + 0.5;
      ctx.strokeStyle = '#e11d24';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, T);
      ctx.lineTo(x, T + ph);
      ctx.stroke();

      let idx = a;
      if (isOff) {
        const times = offlineBin.times;
        idx = Math.min(b - 1, Math.max(a, lowerBoundTyped(times, offlineBin.n, curTime)));
        if (idx > a && Math.abs(times[idx - 1] - curTime) < Math.abs(times[idx] - curTime)) idx--;
        shownVal = colArr ? colArr[idx] : null;
      } else {
        idx = Math.min(b - 1, Math.max(a, lowerBoundHist(curTime)));
        if (idx > a && Math.abs(Number(hist[idx - 1].__time_ms) - curTime) < Math.abs(Number(hist[idx].__time_ms) - curTime)) idx--;
        shownVal = graphValue(hist[idx], key);
      }

      if (isNum(shownVal)) {
        const yDot = T + ph - (Number(shownVal) - lo) * invY;
        ctx.fillStyle = meta.c;
        ctx.beginPath();
        ctx.arc(x, yDot, 3, 0, Math.PI * 2);
        ctx.fill();

        if (sharedCursor && sharedCursor.srcUid === graph.uid) {
          const tLbl = isOff ? elapsedFmt(curTime, spanSec < 10) : formatRelSec(Math.max(0, (tEnd - curTime) / 1000), spanSec);
          const vLbl = fmtVal(shownVal, key) + (meta.u ? ' ' + meta.u : '');
          const text = `${tLbl}  ${vLbl}`;
          const tw = ctx.measureText(text).width + 10;
          const bx = x + 8 + tw > w - R ? x - tw - 8 : x + 8;
          const by = Math.max(T + 2, Math.min(T + ph - 18, yDot - 9));
          ctx.fillStyle = 'rgba(10,12,16,0.92)';
          ctx.fillRect(bx, by, tw, 16);
          ctx.strokeStyle = '#3d4554';
          ctx.strokeRect(bx + 0.5, by + 0.5, tw, 16);
          ctx.fillStyle = '#f3f4f6';
          ctx.fillText(text, bx + 5, by + 11.5);
        }
      }
    }
  }

  ctx.restore();
  ctx.strokeStyle = '#2c3340';
  ctx.lineWidth = 1;
  ctx.strokeRect(L + 0.5, T + 0.5, pw, ph);

  graph.hv.textContent = fmtVal(shownVal, key) + (meta.u ? ' ' + meta.u : '');
  graph.hv.style.color = meta.c;
  if (graph.hs) {
    graph.hs.textContent = hasData ? `${fmtVal(rawLo, key)}–${fmtVal(rawHi, key)}` : '';
  }
}

function resetPeakG() {
  peakG = 0;
  scheduleDraw(null);
}

function drawGG() {
  const [ctx, w, h] = setupCanvas($('ggCanvas'));
  ctx.fillStyle = '#07080a';
  ctx.fillRect(0, 0, w, h);

  const cx = w / 2;
  const cy = h / 2;
  const rad = Math.max(10, Math.min(w, h) / 2 - 14);
  const maxG = 2.0;

  ctx.strokeStyle = '#1c2129';
  ctx.lineWidth = 1;
  for (const g of [0.5, 1, 1.5, 2]) {
    ctx.beginPath();
    ctx.arc(cx, cy, rad * (g / maxG), 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.strokeStyle = '#262c36';
  ctx.beginPath();
  ctx.moveTo(cx - rad, cy); ctx.lineTo(cx + rad, cy);
  ctx.moveTo(cx, cy - rad); ctx.lineTo(cx, cy + rad);
  ctx.stroke();

  ctx.fillStyle = '#5c6472';
  ctx.font = '9px Consolas,monospace';
  ctx.fillText('2g', cx + 3, cy - rad + 9);
  ctx.fillText('1g', cx + 3, cy - rad / 2 + 9);
  ctx.fillText('ACC', cx - 9, cy - rad - 3);
  ctx.fillText('BRK', cx - 9, cy + rad + 10);

  if (peakG > 0.05) {
    ctx.save();
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = 'rgba(245,158,11,0.45)';
    ctx.beginPath();
    ctx.arc(cx, cy, Math.min(1, peakG / maxG) * rad, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  if (offlineMode && offlineBin && offlineBin.n) {
    const ax = offlineBin.cols.acc_x;
    const ay = offlineBin.cols.acc_y;
    if (ax && ay) {
      const start = Math.max(0, offlineIndex - 29);
      const len = offlineIndex - start + 1;
      for (let i = start; i <= offlineIndex; i++) {
        const vx = ax[i], vy = ay[i];
        if (vx !== vx || vy !== vy) continue;
        const px = cx + Math.max(-1, Math.min(1, vy / maxG)) * rad;
        const py = cy - Math.max(-1, Math.min(1, vx / maxG)) * rad;
        ctx.fillStyle = `rgba(16,185,129,${((i - start + 1) / len) * 0.48})`;
        ctx.beginPath();
        ctx.arc(px, py, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else {
    const trail = hist.slice(-30);
    for (let i = 0; i < trail.length; i++) {
      const r = trail[i];
      if (!isNum(r.acc_x) || !isNum(r.acc_y)) continue;
      const px = cx + Math.max(-1, Math.min(1, Number(r.acc_y) / maxG)) * rad;
      const py = cy - Math.max(-1, Math.min(1, Number(r.acc_x) / maxG)) * rad;
      ctx.fillStyle = `rgba(16,185,129,${((i + 1) / trail.length) * 0.48})`;
      ctx.beginPath();
      ctx.arc(px, py, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  if (isNum(data.acc_x) && isNum(data.acc_y)) {
    const vx = Number(data.acc_x);
    const vy = Number(data.acc_y);
    const totalG = Math.hypot(vx, vy);
    if (totalG > peakG) peakG = totalG;

    const px = cx + Math.max(-1, Math.min(1, vy / maxG)) * rad;
    const py = cy - Math.max(-1, Math.min(1, vx / maxG)) * rad;
    ctx.fillStyle = '#e11d24';
    ctx.beginPath();
    ctx.arc(px, py, 4.5, 0, Math.PI * 2);
    ctx.fill();
    setTxt('v-gg-num', `${vy.toFixed(2)}g / ${vx.toFixed(2)}g · pk ${peakG.toFixed(2)}g`);
  }
}

/* -------------------------------------------------------------------------
   6. Derived Channels (Live & Typed-Array Offline)
   ------------------------------------------------------------------------- */

function elapsed(ms) {
  const t = Math.max(0, ms / 1000);
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = Math.floor(t % 60);
  return h
    ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    : `${m}:${String(s).padStart(2, '0')}`;
}

function enrichRow(r, prev) {
  const avg = (...vals) => {
    const valid = vals.filter(isNum).map(Number);
    return valid.length ? valid.reduce((a, b) => a + b, 0) / valid.length : null;
  };
  const travel = (row, k) => isNum(row[k])
    ? (Number(row[k]) - Number(carSpec.dampZero[k] || 0)) * Number(carSpec.dampScale[k] || 1) * Number(carSpec.dampDirection[k] || 1)
    : null;

  const dt = prev
    ? (isNum(r.__time_ms) && isNum(prev.__time_ms) ? (r.__time_ms - prev.__time_ms) / 1000 : 1 / Math.max(1, rateHz))
    : 0;

  for (const k of DAMPER_KEYS) {
    const v = travel(r, k);
    const pv = prev ? travel(prev, k) : null;
    r[k + '_mm'] = v;
    r[k + '_vel'] = prev && dt > 0 && v !== null && pv !== null ? (v - pv) / dt : null;
  }

  const tf = avg(r.damp_fl_mm, r.damp_fr_mm);
  const tr = avg(r.damp_rl_mm, r.damp_rr_mm);
  const tl = avg(r.damp_fl_mm, r.damp_rl_mm);
  const tri = avg(r.damp_fr_mm, r.damp_rr_mm);
  r.travel_front_rear_delta = tf !== null && tr !== null ? tf - tr : null;
  r.travel_left_right_delta = tl !== null && tri !== null ? tl - tri : null;

  const ld = driveValue(r.ld_spd);
  const rd = driveValue(r.rd_spd);
  const lg = isNum(r.lg_spd) ? Number(r.lg_spd) : null;
  const rg = isNum(r.rg_spd) ? Number(r.rg_spd) : null;
  r.ground_lr_delta = lg !== null && rg !== null ? lg - rg : null;
  r.drive_lr_delta = ld !== null && rd !== null ? ld - rd : null;
}

function enrichAll(rows) {
  for (let i = 0; i < rows.length; i++) {
    enrichRow(rows[i], rows[i - 1]);
  }
}

function computeOfflineDerived() {
  if (!offlineBin) return;
  const n = offlineBin.n;
  const times = offlineBin.times;
  const cols = offlineBin.cols;
  const derived = {};

  for (const k of DAMPER_KEYS) {
    const src = cols[k];
    if (!src) continue;
    const mm = new Float32Array(n);
    const vel = new Float32Array(n);
    const zero = Number(carSpec.dampZero[k] || 0);
    const scale = Number(carSpec.dampScale[k] || 1);
    const dir = Number(carSpec.dampDirection[k] || 1);

    for (let i = 0; i < n; i++) {
      const raw = src[i];
      if (raw === raw) {
        const v = (raw - zero) * scale * dir;
        mm[i] = v;
        if (i > 0 && mm[i - 1] === mm[i - 1]) {
          const dt = (times[i] - times[i - 1]) / 1000;
          vel[i] = dt > 0 ? (v - mm[i - 1]) / dt : NaN;
        } else {
          vel[i] = NaN;
        }
      } else {
        mm[i] = NaN;
        vel[i] = NaN;
      }
    }
    derived[k + '_mm'] = mm;
    derived[k + '_vel'] = vel;
  }

  const fl = derived.damp_fl_mm, fr = derived.damp_fr_mm;
  const rl = derived.damp_rl_mm, rr = derived.damp_rr_mm;
  if (fl || fr || rl || rr) {
    const frDelta = new Float32Array(n);
    const lrDelta = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const a = fl ? fl[i] : NaN, b = fr ? fr[i] : NaN;
      const c = rl ? rl[i] : NaN, d = rr ? rr[i] : NaN;
      const tf = (a === a && b === b) ? (a + b) / 2 : (a === a ? a : (b === b ? b : NaN));
      const tr = (c === c && d === d) ? (c + d) / 2 : (c === c ? c : (d === d ? d : NaN));
      const tl = (a === a && c === c) ? (a + c) / 2 : (a === a ? a : (c === c ? c : NaN));
      const tri = (b === b && d === d) ? (b + d) / 2 : (b === b ? b : (d === d ? d : NaN));
      frDelta[i] = (tf === tf && tr === tr) ? tf - tr : NaN;
      lrDelta[i] = (tl === tl && tri === tri) ? tl - tri : NaN;
    }
    derived.travel_front_rear_delta = frDelta;
    derived.travel_left_right_delta = lrDelta;
  }

  if (cols.lg_spd && cols.rg_spd) {
    const a = cols.lg_spd, b = cols.rg_spd;
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) out[i] = (a[i] === a[i] && b[i] === b[i]) ? a[i] - b[i] : NaN;
    derived.ground_lr_delta = out;
  }

  if (cols.ld_spd && cols.rd_spd) {
    const a = cols.ld_spd, b = cols.rd_spd;
    const out = new Float32Array(n);
    const rpmMode = carSpec.speedMode === 'rpm';
    const mult = Number(carSpec.wheelCircMm || 1600) / 60 * speedFactor();
    for (let i = 0; i < n; i++) {
      const x = a[i], y = b[i];
      out[i] = (x === x && y === y) ? (rpmMode ? (x - y) * mult : x - y) : NaN;
    }
    derived.drive_lr_delta = out;
  }

  offlineBin.derived = derived;
}

function offlineSampleAt(idx) {
  const sample = {};
  if (!offlineBin || idx < 0 || idx >= offlineBin.n) return sample;
  for (const k in offlineBin.cols) {
    const v = offlineBin.cols[k][idx];
    sample[k] = v === v ? v : null;
  }
  for (const k in offlineBin.derived) {
    const v = offlineBin.derived[k][idx];
    sample[k] = v === v ? v : null;
  }
  sample.__time_ms = offlineBin.times[idx];
  return sample;
}

function updateDerivedReadout() {
  const row = offlineMode ? offlineSampleAt(offlineIndex) : hist[hist.length - 1];
  if (!row) return;
  const vels = DAMPER_KEYS.map(k => fmtVal(row[k + '_vel'], k + '_vel')).join('/');
  const dfr = fmtVal(row.travel_front_rear_delta, 'travel_front_rear_delta');
  const dlr = fmtVal(row.ground_lr_delta, 'ground_lr_delta');
  setTxt('derivedInfo', `VEL ${vels} mm/s | ΔF-R ${dfr} mm | L-R ${dlr} km/h`);
}

/* -------------------------------------------------------------------------
   7. Live Numeric & Gauge Updates
   ------------------------------------------------------------------------- */

function updateModeBadge(online) {
  const el = $('modeBadge');
  let txt = 'STANDBY';
  let cls = 'mode-pill';

  if (offlineMode)         { txt = 'PLAYBACK'; cls += ' log';  }
  else if (testMode)       { txt = 'TEST';     cls += ' test'; }
  else if (logState.active){ txt = 'REC';      cls += ' rec';  }
  else if (paused)         { txt = 'PAUSED';   cls += ' test'; }
  else if (online)         { txt = 'LIVE';     cls += ' live'; }

  if (el._t !== txt) { el._t = txt; el.textContent = txt; }
  if (el.className !== cls) el.className = cls;
}

function update(d) {
  data = d;
  const parsedRate = parseInt(d.rate, 10);
  if (parsedRate > 0) rateHz = parsedRate;

  setTxt('v-gear', isNum(d.gear) ? (Math.round(Number(d.gear)) === 7 ? 'N' : String(Math.round(Number(d.gear)))) : '-');
  setTxt('v-rpm', fmtVal(d.rpm, 'rpm'));
  setRpmSegs(d.rpm);

  setTxt('v-gnd_spd', fmtVal(d.gnd_spd, 'gnd_spd'));
  setTxt('v-drv_spd', fmtVal(d.drv_spd, 'drv_spd'));
  setTxt('v-fuel_used', isNum(d.fuel_used) ? Number(d.fuel_used).toFixed(2) + ' L' : '0.00 L');
  setTxt('v-acc_z', isNum(d.acc_z) ? Number(d.acc_z).toFixed(2) + 'g' : '---g');
  setTxt('v-accel_ms2', isNum(d.accel_ms2) ? (Number(d.accel_ms2) >= 0 ? '+' : '') + Number(d.accel_ms2).toFixed(2) : '---');

  for (const k of ['throttle_driver', 'throttle_pos', 'brake_pressure', 'engine_temp', 'ecu_temp', 'batt']) {
    setTxt('v-' + k, fmtVal(d[k], k));
    const m = SIGNALS[k];
    const frac = isNum(d[k]) ? Math.max(0, Math.min(1, (Number(d[k]) - m.lo) / (m.hi - m.lo))) : 0;
    setWidth('b-' + k, (frac * 100).toFixed(1) + '%');
  }

  const dbwWarn = isNum(d.throttle_driver) && isNum(d.throttle_pos) && Math.abs(Number(d.throttle_driver) - Number(d.throttle_pos)) > 10;
  $('r-aps').className = 'srow' + (dbwWarn ? ' warn' : '');
  $('r-tps').className = 'srow' + (dbwWarn ? ' warn' : '');
  $('r-eng').className = 'srow' + (isNum(d.engine_temp) && Number(d.engine_temp) >= 95 ? ' alarm' : '');
  $('r-batt').className = 'srow' + (isNum(d.batt) && Number(d.batt) < 12.1 ? ' alarm' : '');

  const fuelLeft = isNum(d.fuel_left) ? Number(d.fuel_left) : null;
  setTxt('v-fuel_left', fuelLeft !== null ? fuelLeft.toFixed(2) + ' L' : '--.- L');
  setWidth('b-fuel_left', fuelLeft !== null ? Math.max(0, Math.min(100, fuelLeft * 10)).toFixed(1) + '%' : '0%');
  const lowFuel = (isNum(d.km_left) && Number(d.km_left) > 0 && Number(d.km_left) <= 1.0) || (fuelLeft !== null && fuelLeft <= 0.15);
  $('fuelCard').className = 'fuel-card' + (lowFuel ? ' alarm' : '');
  $('b-fuel_left').style.background = lowFuel ? 'var(--red)' : (fuelLeft !== null && fuelLeft < 2 ? 'var(--amber)' : 'var(--green)');
  setTxt('v-kmpl', isNum(d.kmpl) && Number(d.kmpl) > 0 ? Number(d.kmpl).toFixed(1) + ' km/L' : '--.-');
  setTxt('v-km_left', isNum(d.km_left) && Number(d.km_left) > 0 ? Number(d.km_left).toFixed(1) + ' km' : '--.- km');
  setTxt('v-dist_km', isNum(d.dist_km) ? Number(d.dist_km).toFixed(2) + ' km' : '0.00 km');

  for (const k of DAMPER_KEYS) {
    const zero = Number(carSpec.dampZero[k] || 0);
    const dir = Number(carSpec.dampDirection[k] || 1);
    const maxStroke = Number(carSpec.dampMax[k] || 75);
    const scale = Number(carSpec.dampScale[k] || 1);
    const frac = isNum(d[k]) ? Math.max(0, Math.min(1, (Number(d[k]) - zero) * dir / maxStroke)) : 0;
    const val = isNum(d[k]) ? (Number(d[k]) - zero) * scale * dir : null;
    setTxt('c-' + k, val === null ? '---' : val.toFixed(1) + 'mm');
    setWidth('b-' + k, (frac * 100).toFixed(1) + '%');
  }

  for (const k of WHEEL_KEYS) {
    const isDrive = k === 'ld_spd' || k === 'rd_spd';
    const spd = isDrive ? driveValue(d[k]) : Number(d[k]);
    setTxt('c-' + k, isNum(d[k]) ? Number(d[k]).toFixed(1) : '---');
    setHeight('b-' + k, isNum(spd) ? (Math.max(0, Math.min(1, spd / Number(carSpec.wheelSpeedMax || 120))) * 100).toFixed(1) + '%' : '0%');
  }

  if (isNum(d.slip_err)) {
    const s = Number(d.slip_err);
    const pct = Math.min(50, Math.abs(s) / 20 * 50);
    const bar = $('b-slip_err');
    setTxt('v-slip_err', (s >= 0 ? '+' : '') + s.toFixed(1) + ' %');
    bar.style.left = (s >= 0 ? 50 : 50 - pct).toFixed(1) + '%';
    setWidth('b-slip_err', pct.toFixed(1) + '%');
    bar.style.background = Math.abs(s) > 8 ? 'var(--red)' : 'var(--amber)';
  } else {
    setTxt('v-slip_err', '--- %');
    setWidth('b-slip_err', '0%');
  }

  for (const k of ['pitch', 'roll', 'yaw']) {
    setTxt('v-' + k, isNum(d[k]) ? Number(d[k]).toFixed(1) + '°' : '---°');
  }

  setTxt('packets', (d.packet_count || 0).toLocaleString());
  setTxt('sender', offlineMode ? 'FILE ' + offlineName : 'SRC ' + (d.sender || '—'));
  const age = d.age_ms;
  setTxt('age', offlineMode ? (d.time_label || 'LOG') : age == null ? '—' : age + ' ms');
  const online = Boolean(d.connected && age !== null && age < 1500);
  $('dot').className = 'dot' + (online ? ' live' : '');
  setTxt('connection', offlineMode ? 'Playback' : testMode ? 'Synthetic' : online ? 'Live' : 'Waiting for Pi');
  setTxt('rate', offlineMode ? 'LOG' : testMode ? 'TEST' : d.rate || '0 pkt/s');
  setTxt('powerMode', offlineMode ? 'playback' : testMode ? 'synthetic' : online ? 'live' : 'standby');
  updateModeBadge(online);
}

/* -------------------------------------------------------------------------
   8. Logging, Playback, Test Mode & Adaptive Delta Polling
   ------------------------------------------------------------------------- */

function togglePause() {
  paused = !paused;
  setTxt('pauseTxt', paused ? 'Resume' : 'Pause');
  $('pauseBtn').classList.toggle('on-amber', paused);
  $('pauseSvg').innerHTML = paused
    ? '<polygon points="4,3 13,8 4,13" fill="currentColor"/>'
    : '<rect x="4" y="3" width="3" height="10" fill="currentColor"/><rect x="9" y="3" width="3" height="10" fill="currentColor"/>';
  setTxt('ready', paused ? 'PAUSED' : 'READY');
  updateModeBadge(Boolean(data.connected && data.age_ms !== null && data.age_ms < 1500));
}

async function setLogging(on) {
  const btn = $(on ? 'logStart' : 'logStop');
  btn.disabled = true;
  try {
    const res = await fetch(on ? '/api/log/start' : '/api/log/stop', { method: 'POST' });
    const body = await res.json();
    if (!res.ok) throw Error(body.error);
    showLogStatus(body);
  } catch (err) {
    setTxt('logStatus', 'Log error: ' + err.message);
  } finally {
    btn.disabled = false;
    refreshLogStatus();
  }
}

function showLogStatus(d) {
  logState = d || logState;
  const active = Boolean(d.active);
  $('logStart').disabled = active;
  $('logStart').classList.toggle('on', active);
  $('logStop').disabled = !active;
  $('logDot').className = 'dot' + (active ? ' rec' : '');

  if (active) {
    setTxt('logStatus', `${d.auto_started ? 'AUTO REC (>1k RPM)' : 'REC'} · ${(d.rows || 0).toLocaleString()} rows`);
  } else if (d.last_file) {
    setTxt('logStatus', 'Saved: ' + d.last_file);
  } else if (d.last_discarded) {
    setTxt('logStatus', 'Discarded: ' + d.last_discarded);
  } else {
    setTxt('logStatus', d.auto_latched ? 'Logging off' : 'Armed (>1000 RPM)');
  }
  updateModeBadge(Boolean(data.connected && data.age_ms !== null && data.age_ms < 1500));
}

async function refreshLogStatus() {
  if (document.hidden || appQuitting) return;
  try {
    const res = await fetch('/api/log/status', { cache: 'no-store' });
    showLogStatus(await res.json());
  } catch { /* ignore transient error */ }
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS   = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function parseSessionDate(name, mtime) {
  const m = name.match(/(\d{4})(\d{2})(\d{2})[_-]?(\d{2})(\d{2})(\d{2})/);
  if (m) {
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6]));
  }
  return mtime ? new Date(mtime * 1000) : null;
}

function formatSessionHeader(name, mtime) {
  const d = parseSessionDate(name, mtime);
  if (!d || Number.isNaN(d.getTime())) {
    return { title: name, shortTitle: name, rel: '', search: name.toLowerCase() };
  }
  const dow = WEEKDAYS[d.getDay()];
  const day = String(d.getDate()).padStart(2, '0');
  const mon = MONTHS[d.getMonth()];
  const yr = d.getFullYear();
  const h24 = d.getHours();
  const h12 = h24 % 12 || 12;
  const min = String(d.getMinutes()).padStart(2, '0');
  const ampm = h24 >= 12 ? 'PM' : 'AM';
  const title = `${dow}, ${day} ${mon} ${yr} · ${h12}:${min} ${ampm}`;
  const shortTitle = `${dow}, ${day} ${mon} · ${h12}:${min} ${ampm}`;

  // Relative day tag if within the last 7 days
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const recStart = new Date(yr, d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((todayStart - recStart) / 86400000);
  let rel = '';
  if (diffDays === 0) rel = 'Today';
  else if (diffDays === 1) rel = 'Yesterday';
  else if (diffDays > 1 && diffDays <= 7) rel = `${diffDays}d ago`;

  const search = `${name} ${title} ${rel}`.toLowerCase();
  return { title, shortTitle, rel, search };
}

function formatDuration(ms, sizeBytes) {
  if (ms === null || ms === undefined || ms <= 0) {
    return sizeBytes && sizeBytes < 200 ? '<span class="sess-empty">Empty</span>' : '—';
  }
  const totalSec = Math.round(ms / 1000);
  if (totalSec < 1) return '<1s';
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
  if (m > 0) return `${m}m ${String(s).padStart(2, '0')}s`;
  return `${s}s`;
}

function dayFromName(name, mtime) {
  const m = name.match(/(\d{4})(\d{2})(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : new Date(mtime * 1000).toISOString().slice(0, 10);
}

function sizeText(bytes) {
  if (bytes >= 1073741824) return (bytes / 1073741824).toFixed(2) + ' GB';
  if (bytes >= 1048576) return (bytes / 1048576).toFixed(1) + ' MB';
  return Math.max(1, Math.round(bytes / 1024)) + ' KB';
}

async function openLocalLogs() {
  $('localOverlay').hidden = false;
  setTxt('localMsg', 'Loading...');
  try {
    const res = await fetch('/api/logs');
    const body = await res.json();
    localFiles = body.files || [];
    renderLocalLogs();
  } catch (err) {
    setTxt('localMsg', err.message);
  }
}

function closeLocalLogs() {
  $('localOverlay').hidden = true;
}

function renderLocalLogs() {
  const query = $('localSearch').value.trim().toLowerCase();
  const from = $('localFrom').value;
  const to = $('localTo').value;
  const rows = localFiles
    .map(f => {
      const meta = formatSessionHeader(f.name, f.mtime);
      const src = f.source || (f.name.startsWith('ashwa_telemetry_') ? 'laptop' : 'pi');
      return { f, meta, src };
    })
    .filter(({ f, meta, src }) =>
      (!query || meta.search.includes(query) || src.includes(query)) &&
      (!from || dayFromName(f.name, f.mtime) >= from) &&
      (!to || dayFromName(f.name, f.mtime) <= to)
    )
    .map(({ f, meta, src }) => {
      const list = (f.files && f.files.length) ? f.files : [f.name];
      const partsTag = list.length > 1 ? ` <span class="sess-tag pi">${list.length} parts</span>` : '';
      const relTag = meta.rel ? `<span class="sess-tag rel">${meta.rel}</span>` : '';
      const srcTag = `<span class="sess-tag ${src}">${src === 'laptop' ? 'LAPTOP' : 'PI'}</span>`;
      const payload = list.map(encodeURIComponent).join(',');
      const durHtml = formatDuration(f.duration_ms, f.size);
      return (
        `<tr>` +
          `<td><div class="sess-cell">` +
            `<div class="sess-title"><span>${meta.title}</span>${srcTag}${relTag}${partsTag}</div>` +
            `<div class="sess-sub">${f.name}</div>` +
          `</div></td>` +
          `<td class="num">${durHtml}</td>` +
          `<td class="num">${sizeText(f.size)}</td>` +
          `<td><button onclick="loadOfflineLog('local','${payload}')">Open</button></td>` +
        `</tr>`
      );
    })
    .join('');

  $('localTable').innerHTML =
    '<tr><th>Recorded Session</th><th>Duration</th><th>Size</th><th></th></tr>' +
    (rows || '<tr><td colspan="4">No matching sessions</td></tr>');
  setTxt('localMsg', `${localFiles.length} sessions`);
}

async function loadOfflineLog(source, names) {
  if (testMode) toggleTestMode();
  setTxt('localMsg', 'Loading binary stream...');
  const t0 = performance.now();
  try {
    const res = await fetch('/api/log/open.bin?names=' + names);
    if (!res.ok) {
      let errMsg = 'Load failed';
      try { errMsg = (await res.json()).error || errMsg; } catch {}
      throw Error(errMsg);
    }

    const buf = await res.arrayBuffer();
    const dv = new DataView(buf);
    const magic = String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3));
    if (magic !== 'ADQ1') throw Error('Invalid binary log header');

    const nRows = dv.getUint32(4, true);
    const totalRows = dv.getUint32(8, true);
    const nCols = dv.getUint16(12, true);
    const stride = dv.getUint16(14, true);
    const namesLen = dv.getUint32(16, true);

    const namesStr = new TextDecoder('ascii').decode(new Uint8Array(buf, 20, namesLen)).replace(/\0+$/, '');
    const colNames = nCols ? namesStr.split('\0') : [];

    let offset = 20 + namesLen;
    const times = new Float64Array(buf, offset, nRows);
    offset += nRows * 8;

    const cols = {};
    for (let c = 0; c < colNames.length; c++) {
      cols[colNames[c]] = new Float32Array(buf, offset, nRows);
      offset += nRows * 4;
    }

    stopOffline();
    offlineBin = { n: nRows, totalRows, stride, times, cols, derived: {} };
    computeOfflineDerived();

    const parts = names.split(',').map(decodeURIComponent);
    const meta = formatSessionHeader(parts[0], null);
    offlineName = meta.shortTitle + (parts.length > 1 ? ` (+${parts.length - 1})` : '');
    offlineIndex = 0;
    offlineCursorTime = null;
    offlineMode = true;
    paused = false;
    peakG = 0;

    $('playback').hidden = false;
    $('playRange').max = Math.max(0, nRows - 1);
    $('playRange').value = 0;
    const dtMs = Math.round(performance.now() - t0);
    setTxt('viewInfo', `Log ${nRows.toLocaleString()}${stride > 1 ? '/' + totalRows.toLocaleString() : ''} pts (${dtMs}ms)`);
    closeLocalLogs();
    renderOfflineAt(0);
  } catch (err) {
    setTxt('localMsg', 'Error: ' + err.message);
  }
}

function renderOfflineAt(index) {
  if (!offlineBin || !offlineBin.n) return;
  offlineIndex = Math.max(0, Math.min(offlineBin.n - 1, Number(index) | 0));
  const tMs = offlineBin.times[offlineIndex];
  const label = elapsed(tMs);
  const sample = offlineSampleAt(offlineIndex);
  offlineCursorTime = tMs;

  $('playRange').value = offlineIndex;
  setTxt('playTime', `${label} | ${(offlineIndex + 1).toLocaleString()}/${offlineBin.n.toLocaleString()}`);
  update({ ...sample, offline: true, time_label: label, connected: false, age_ms: null, packet_count: offlineIndex + 1 });
  scheduleDraw(null);
}

function seekOffline(index) {
  stopOffline();
  renderOfflineAt(index);
}

function seekOfflineTime(tMs) {
  if (!offlineBin || !offlineBin.n) return;
  sharedCursor = null;
  seekOffline(lowerBoundTyped(offlineBin.times, offlineBin.n, tMs));
}

function stopOffline() {
  if (offlineTimer !== null) {
    clearTimeout(offlineTimer);
    offlineTimer = null;
  }
  if ($('playBtn')) $('playBtn').textContent = 'Play';
}

function togglePlayback() {
  if (offlineTimer !== null) {
    stopOffline();
    return;
  }
  if (!offlineMode || !offlineBin) return;
  $('playBtn').textContent = 'Pause';
  scheduleStep();
}

function scheduleStep() {
  if (!offlineMode || !offlineBin || offlineIndex >= offlineBin.n - 1) {
    stopOffline();
    return;
  }
  const speed = Number($('playSpeed').value) || 1;
  const dt = offlineBin.times[offlineIndex + 1] - offlineBin.times[offlineIndex];
  offlineTimer = setTimeout(() => {
    offlineTimer = null;
    renderOfflineAt(offlineIndex + 1);
    scheduleStep();
  }, Math.max(12, Math.min(1000, (dt || 50) / speed)));
}

function returnLive() {
  stopOffline();
  offlineMode = false;
  offlineBin = null;
  offlineCursorTime = null;
  lastHistSeq = 0;
  peakG = 0;
  $('playback').hidden = true;
  schedulePoll(0);
}

function setGraphWindow(val) {
  viewWindowSec = Number(val) || 0;
  sharedCursor = null;
  for (const g of graphs) {
    g.windowSec = null;
    updateGraphBadge(g);
  }
  scheduleDraw(null);
}

function makeTestSample() {
  const t = (performance.now() - testStart) / 1000;
  const si = Math.sin, co = Math.cos;
  const clip = x => Math.max(0, Math.min(100, x));
  const spd = 68 + 32 * si(t * 0.45);
  const fuelUsed = (t * 0.02) % 9.5;
  const fuelLeft = Math.max(0, 10 - fuelUsed);
  const dist = t * 0.018;

  return {
    gear: Math.max(1, Math.min(6, Math.floor(3.5 + si(t * 0.22) * 2))),
    rpm: Math.round(6200 + 4500 * si(t * 0.7)),
    batt: 13.6 + 0.3 * si(t * 0.4),
    engine_temp: 88 + 5 * si(t * 0.15),
    brake_pressure: 70 * Math.max(0, si(t * 0.9 + 1)),
    throttle_driver: clip(54 + 42 * si(t * 0.7)),
    throttle_pos: clip(52 + 42 * si(t * 0.7 + 0.06)),
    ecu_temp: 48 + 3 * si(t * 0.2),
    damp_fl: 34 + 14 * si(t * 0.8),
    damp_fr: 36 - 12 * si(t * 0.8),
    damp_rl: 38 + 10 * si(t * 0.8),
    damp_rr: 35 - 11 * si(t * 0.8),
    lg_spd: spd,
    rg_spd: spd - 1.5 * si(t * 0.6),
    ld_spd: spd + 4 * Math.max(0, si(t * 0.9)),
    rd_spd: spd + 3.5 * Math.max(0, si(t * 0.9)),
    gnd_spd: spd,
    drv_spd: spd + 3.8 * Math.max(0, si(t * 0.9)),
    slip_err: 9 * si(t * 0.9),
    accel_ms2: 8.5 * co(t * 0.45),
    fuel_used: fuelUsed,
    fuel_left: fuelLeft,
    dist_km: dist,
    kmpl: fuelUsed > 0.05 ? dist / fuelUsed : 6.5,
    km_left: fuelLeft * 6.5,
    acc_x: 1.1 * co(t * 0.7),
    acc_y: 1.25 * si(t * 0.55),
    acc_z: 1.0,
    pitch: 3.2 * co(t * 0.7),
    roll: 4.5 * si(t * 0.55),
    yaw: 40 * si(t * 0.2),
    test: true,
    connected: false,
    age_ms: null,
    rate: '10 pkt/s',
    packet_count: Math.floor(t * 10),
    sender: 'synthetic preview',
  };
}

function toggleTestMode() {
  if (testMode) {
    testMode = false;
    clearInterval(testTimer);
    testTimer = null;
    hist = [];
    lastHistSeq = 0;
    peakG = 0;
    scheduleDraw(null);
    update({});
    setTxt('testModeTxt', 'Test');
    $('testModeBtn').classList.remove('on-amber');
    schedulePoll(0);
    return;
  }

  stopOffline();
  offlineMode = false;
  offlineBin = null;
  $('playback').hidden = true;
  testMode = true;
  testStart = performance.now();
  hist = [];
  lastHistSeq = 0;
  paused = false;
  peakG = 0;
  setTxt('testModeTxt', 'Stop Test');
  $('testModeBtn').classList.add('on-amber');

  testTimer = setInterval(() => {
    const sample = makeTestSample();
    const row = { ...sample, __time_ms: performance.now() };
    enrichRow(row, hist[hist.length - 1]);
    hist.push(row);
    if (hist.length > 3000) hist.shift();
    update(sample);
    if (!paused) {
      setTxt('viewInfo', `Test · ${hist.length} pts`);
      scheduleDraw(null);
    }
  }, 100);
}

function schedulePoll(ms) {
  clearTimeout(pollTimer);
  if (!appQuitting) {
    pollTimer = setTimeout(poll, ms);
  }
}

async function poll() {
  if (appQuitting || offlineMode || testMode || document.hidden) {
    schedulePoll(300);
    return;
  }
  if (pollBusy) return;
  pollBusy = true;
  let nextMs = 220;

  try {
    const qs = paused ? '?brief=1' : (lastHistSeq > 0 ? `?since=${lastHistSeq}` : '');
    const res = await fetch('/api/data' + qs, { cache: 'no-store' });
    const body = await res.json();
    if (body.sample) {
      update(body.sample);
      if (body.sample.connected) nextMs = 120;
      if (!paused) {
        if (body.reset) {
          hist = body.history || [];
          enrichAll(hist);
        } else if (body.delta && body.delta.length) {
          for (let i = 0; i < body.delta.length; i++) {
            const row = body.delta[i];
            enrichRow(row, hist[hist.length - 1]);
            hist.push(row);
          }
          if (hist.length > 6000) hist = hist.slice(-6000);
        }
        if (body.seq !== undefined) lastHistSeq = body.seq;
        setTxt('viewInfo', `Live · ${hist.length} pts`);
        scheduleDraw(null);
      }
    } else {
      update({});
    }
    if (!paused) setTxt('ready', 'READY');
  } catch {
    setTxt('connection', 'Server error');
    nextMs = 500;
  } finally {
    pollBusy = false;
    schedulePoll(nextMs);
  }
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && !appQuitting) {
    schedulePoll(10);
    refreshLogStatus();
  }
});

/* -------------------------------------------------------------------------
   9. Modals: Car Setup, Pi Logs, Pi Control, Join/QR, Quit
   ------------------------------------------------------------------------- */

function openCarSetup() {
  $('specSpeedMode').value = carSpec.speedMode;
  $('specGroundUnit').value = carSpec.groundUnit;
  $('specCirc').value = carSpec.wheelCircMm;
  $('specSpeedMax').value = carSpec.wheelSpeedMax;
  $('damperSpecFields').innerHTML = DAMPER_KEYS.map((k, i) => {
    const corner = ['FL', 'FR', 'RL', 'RR'][i];
    return (
      `<label>${corner} zero<input id="zero-${k}" type="number" step="any" value="${carSpec.dampZero[k]}"></label>` +
      `<label>${corner} stroke<input id="max-${k}" type="number" min=".001" step="any" value="${carSpec.dampMax[k]}"></label>` +
      `<label>${corner} scale<input id="scale-${k}" type="number" min=".0001" step="any" value="${carSpec.dampScale[k]}"></label>` +
      `<label>${corner} dir<select id="dir-${k}"><option value="1">Normal</option><option value="-1">Inverted</option></select></label>`
    );
  }).join('');
  DAMPER_KEYS.forEach(k => { $('dir-' + k).value = carSpec.dampDirection[k]; });
  $('setupOverlay').hidden = false;
}

function closeCarSetup() { $('setupOverlay').hidden = true; }

function saveCarSpec() {
  carSpec.speedMode = $('specSpeedMode').value;
  carSpec.groundUnit = $('specGroundUnit').value;
  carSpec.wheelCircMm = Math.max(1, Number($('specCirc').value) || 1600);
  carSpec.wheelSpeedMax = Math.max(1, Number($('specSpeedMax').value) || 120);
  for (const k of DAMPER_KEYS) {
    carSpec.dampZero[k] = Number($('zero-' + k).value) || 0;
    carSpec.dampMax[k] = Math.max(0.001, Number($('max-' + k).value) || 75);
    carSpec.dampScale[k] = Math.max(0.0001, Number($('scale-' + k).value) || 1);
    carSpec.dampDirection[k] = Number($('dir-' + k).value) || 1;
  }
  localStorage.setItem('ashwaCarSpec', JSON.stringify(carSpec));
  closeCarSetup();
  if (offlineMode) computeOfflineDerived();
  else enrichAll(hist);
  update(offlineMode ? offlineSampleAt(offlineIndex) : data);
  scheduleDraw(null);
}

function resetCarSpec() {
  carSpec = { ...DEFAULT_CAR_SPEC };
  localStorage.removeItem('ashwaCarSpec');
  openCarSetup();
}

function piCfg() { return { host: $('piHost').value.trim() }; }
function savePiConfig() { localStorage.setItem('ashwaPiConfig', JSON.stringify(piCfg())); loadPiLogs(); }

function openPiLogs() {
  try {
    const saved = JSON.parse(localStorage.getItem('ashwaPiConfig') || '{}');
    $('piHost').value = saved.host || '';
  } catch {}
  if (!$('piHost').value && data.sender && data.sender !== 'synthetic preview') {
    $('piHost').value = data.sender;
  }
  $('piOverlay').hidden = false;
  loadPiLogs();
}

function closePiLogs() { $('piOverlay').hidden = true; }

async function loadPiLogs() {
  setTxt('piMsg', 'Fetching...');
  try {
    const res = await fetch('/api/pi/logs?' + new URLSearchParams(piCfg()));
    const body = await res.json();
    if (!res.ok) throw Error(body.error);
    piFiles = body.files || [];
    renderPi();
  } catch (err) {
    piFiles = [];
    renderPi();
    setTxt('piMsg', err.message);
  }
}

function renderPi() {
  const q = $('piSearch').value.trim().toLowerCase();
  const rows = piFiles
    .map((f, i) => ({ f, i, meta: formatSessionHeader(f.name, f.mtime) }))
    .filter(({ meta }) => !q || meta.search.includes(q))
    .map(({ f, i, meta }) => {
      const relTag = meta.rel ? `<span class="sess-tag rel">${meta.rel}</span>` : '';
      return (
        `<tr>` +
          `<td><div class="sess-cell">` +
            `<div class="sess-title"><span>${meta.title}</span>${relTag}</div>` +
            `<div class="sess-sub">${f.name}</div>` +
          `</div></td>` +
          `<td class="num">${sizeText(f.size)}</td>` +
          `<td><button onclick="downloadPi(${i})">Download</button></td>` +
        `</tr>`
      );
    })
    .join('');
  $('piTable').innerHTML =
    '<tr><th>Pi Recording</th><th>Size</th><th></th></tr>' +
    (rows || '<tr><td colspan="3">No files found</td></tr>');
  if (piFiles.length) setTxt('piMsg', `${piFiles.length} files`);
}

async function downloadPi(idx) {
  const file = piFiles[idx];
  setTxt('piMsg', 'Downloading ' + file.name + '...');
  try {
    const res = await fetch('/api/pi/download?' + new URLSearchParams({ ...piCfg(), name: file.name }), { method: 'POST' });
    const body = await res.json();
    if (!res.ok) throw Error(body.error);
    setTxt('piMsg', 'Saved ' + body.name);
  } catch (err) {
    setTxt('piMsg', err.message);
  }
}

function openPiCtrl() {
  if (!$('piCtrlHost').value && data.sender && data.sender !== 'synthetic preview') {
    $('piCtrlHost').value = data.sender;
  }
  setTxt('piCtrlMsg', '');
  $('piCtrlOverlay').hidden = false;
}

function closePiCtrl() { $('piCtrlOverlay').hidden = true; }

async function sendPiCmd(cmd) {
  const host = $('piCtrlHost').value.trim();
  setTxt('piCtrlMsg', 'Sending...');
  try {
    const res = await fetch('/api/pi/cmd?' + new URLSearchParams({ cmd, host }), { method: 'POST' });
    const body = await res.json();
    if (!res.ok) throw Error(body.error);
    setTxt('piCtrlMsg', `${body.cmd} → ${body.target}`);
  } catch (err) {
    setTxt('piCtrlMsg', 'Error: ' + err.message);
  }
}

function sendCustomRefill() {
  const litres = Number($('refillLitres').value);
  if (Number.isFinite(litres) && litres > 0) sendPiCmd('REFILL ' + litres.toFixed(2));
}

function sendDriverMsg() {
  const msg = $('driverMsg').value.trim();
  if (msg) sendPiCmd('MSG ' + msg);
}

async function loadServerInfo() {
  if (document.hidden || appQuitting) return;
  try {
    const res = await fetch('/api/info', { cache: 'no-store' });
    const body = await res.json();
    joinInfo = body;
    isLocalClient = Boolean(body.is_local);
    if ($('quitBtn')) $('quitBtn').hidden = !isLocalClient;
    const chip = $('navJoinUrl');
    if (chip) chip.querySelector('span').textContent = body.ip_url || body.mdns_url;
    if (!$('joinOverlay').hidden) renderJoinModal();
  } catch {}
}

function renderJoinModal() {
  if (!joinInfo) return;
  setTxt('joinMdnsUrl', joinInfo.mdns_url);
  setTxt('joinLlmnrUrl', joinInfo.llmnr_url);
  setTxt('joinIpUrl', joinInfo.ip_url);
  $('joinMeta').innerHTML =
    `<span>PORT <b class="${joinInfo.port === 80 ? 'ok' : 'warn'}">${joinInfo.port}</b></span>` +
    `<span>mDNS <b class="${joinInfo.mdns_ok ? 'ok' : 'warn'}">${joinInfo.mdns_ok ? 'ON' : 'OFF'}</b></span>` +
    `<span>LLMNR <b class="${joinInfo.llmnr_ok ? 'ok' : 'warn'}">${joinInfo.llmnr_ok ? 'ON' : 'OFF'}</b></span>`;
  setJoinQr('ip');
}

function setJoinQr(which) {
  if (!joinInfo) return;
  const url = which === 'ip' ? joinInfo.ip_url : which === 'llmnr' ? joinInfo.llmnr_url : joinInfo.mdns_url;
  $('joinQrImg').src = '/api/qr.svg?url=' + encodeURIComponent(url);
  setTxt('joinQrLabel', url);
}

async function copyJoinUrl(which) {
  if (!joinInfo) return;
  const url = which === 'ip' ? joinInfo.ip_url : which === 'llmnr' ? joinInfo.llmnr_url : joinInfo.mdns_url;
  try {
    await navigator.clipboard.writeText(url);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = url;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
  setTxt('joinStatusMsg', 'Copied');
}

async function openJoinModal() {
  setTxt('joinStatusMsg', '');
  $('joinOverlay').hidden = false;
  await loadServerInfo();
  renderJoinModal();
}

function closeJoinModal() { $('joinOverlay').hidden = true; }

async function openQuitModal() {
  await refreshLogStatus();
  if (logState.active) {
    $('quitSummary').innerHTML =
      `Recording active: <b class="num" style="color:#fff">${logState.file || 'current log'}</b> ` +
      `(${(logState.rows || 0).toLocaleString()} rows).<br>Save logged data before quitting?`;
    setTxt('quitHint', 'Save keeps the CSV in telemetry_logs/. Discard deletes this file.');
    $('quitDiscardBtn').hidden = false;
    setTxt('quitSaveBtn', 'Save & Quit');
  } else {
    setTxt('quitSummary', logState.last_file
      ? `No active recording. Last saved: ${logState.last_file}. Quit server?`
      : 'No active recording. Quit dashboard server?');
    setTxt('quitHint', 'Quitting resets the 1-time >1000 RPM auto-log latch.');
    $('quitDiscardBtn').hidden = true;
    setTxt('quitSaveBtn', 'Quit');
  }
  $('quitActions').hidden = false;
  $('quitOverlay').hidden = false;
}

function closeQuitModal() {
  if (!appQuitting) $('quitOverlay').hidden = true;
}

async function confirmQuit(action) {
  appQuitting = true;
  $('quitActions').hidden = true;
  setTxt('quitSummary', action === 'discard' ? 'Discarding log and stopping server...' : 'Saving log and stopping server...');
  try {
    const res = await fetch('/api/quit?action=' + encodeURIComponent(action), { method: 'POST' });
    const body = await res.json();
    if (!res.ok) throw Error(body.error || 'Quit failed');
    logState = { ...logState, active: false };
    const msg = action === 'discard'
      ? (body.log?.last_discarded ? `Discarded ${body.log.last_discarded}.` : 'Discarded.')
      : (body.log?.last_file ? `Saved ${body.log.last_file}.` : 'Server stopped.');
    $('quitSummary').innerHTML = `<b style="color:#34d399">${msg}</b><br>Safe to close this window.`;
    setTxt('quitHint', '');
  } catch (err) {
    appQuitting = false;
    $('quitActions').hidden = false;
    setTxt('quitSummary', 'Error: ' + err.message);
  }
}

/* -------------------------------------------------------------------------
   10. Global Events, Keyboard Shortcuts & Boot
   ------------------------------------------------------------------------- */

window.addEventListener('beforeunload', e => {
  if (isLocalClient && logState.active && !appQuitting) {
    e.preventDefault();
    e.returnValue = '';
  }
});

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    closeLocalLogs();
    closePiLogs();
    closeCarSetup();
    closePiCtrl();
    closeJoinModal();
    closeQuitModal();
    return;
  }

  const tag = e.target?.tagName;
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;

  if (e.code === 'Space') {
    e.preventDefault();
    if (offlineMode) togglePlayback();
    else togglePause();
  } else if ((e.key === 'r' || e.key === 'R') && !e.ctrlKey && !e.metaKey) {
    resetAllGraphWindows();
  } else if (offlineMode && offlineBin && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
    e.preventDefault();
    if (e.shiftKey) {
      seekOfflineTime(offlineBin.times[offlineIndex] + (e.key === 'ArrowRight' ? 1000 : -1000));
    } else {
      seekOffline(offlineIndex + (e.key === 'ArrowRight' ? 1 : -1));
    }
  }
});

window.addEventListener('resize', () => scheduleDraw(null));

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}

scheduleDraw(null);
schedulePoll(0);
loadServerInfo();
refreshLogStatus();
setInterval(refreshLogStatus, 1500);
setInterval(loadServerInfo, 10000);
