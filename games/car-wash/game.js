'use strict';

/* ============================================================
   Car Wash — scrub every muddy spot on every car.
   Each spot goes Foam 🧼 → Rinse 🚿 → Dry 🧻 → Shine ✨ in order.
   ============================================================ */

const BEST_KEY = 'best-car-wash';
const STEP_POINTS = 10;
const BONUS_PER_SECOND = 5;
const PAR_PER_SPOT = 12; // generous seconds per spot for the optional speed bonus

const DIFFS = {
  easy: { cars: 3, spots: 6 },
  medium: { cars: 3, spots: 9 },
  hard: { cars: 4, spots: 12 }
};

const TOOLS = [
  { key: 'foam', icon: '🧼', name: 'Foam', tip: 'Tap a muddy spot to make bubbles!' },
  { key: 'rinse', icon: '🚿', name: 'Rinse', tip: 'Tap the bubbles to rinse them off!' },
  { key: 'dry', icon: '🧻', name: 'Dry', tip: 'Tap a wet spot to dry it!' },
  { key: 'shine', icon: '✨', name: 'Shine', tip: 'Tap a dry, clean spot to make it sparkle!' }
];
const TOOL_KEYS = TOOLS.map((t) => t.key);

// Index = how many of the four steps a spot has finished.
const LOOKS = ['🟤', '🫧', '💧', '', '✨'];
const SPOT_LABELS = [
  'muddy spot, needs foam',
  'bubbly spot, needs rinse',
  'wet spot, needs dry',
  'clean dry spot, needs shine',
  'sparkling clean'
];
const WRONG_HINT = ['First we foam!', 'Time to rinse!', 'Now dry it!', 'Almost sparkling — time to shine!'];
const AFTER_STEP = [
  'Foamy! Now pick 🚿 Rinse.',
  'Squeaky clean and wet! Pick 🧻 Dry.',
  'Dry and tidy! Pick ✨ Shine to finish.',
  'Sparkling! ✨'
];
const CAR_COLORS = ['#ff7e67', '#4a90c4', '#4caf9b', '#f6c453', '#9b7edb', '#f47ba1'];

let state = null;

// Static controls are looked up once and bound once; all game data lives in state.
const toolEls = {
  foam: $('#tool-foam'),
  rinse: $('#tool-rinse'),
  dry: $('#tool-dry'),
  shine: $('#tool-shine')
};

// ---------- Small helpers ----------

function readBest() {
  try {
    const n = parseInt(localStorage.getItem(BEST_KEY), 10);
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch (e) {
    return null;
  }
}

function setText(sel, text) {
  const el = $(sel);
  if (el) el.textContent = text;
}

function setVar(el, name, value) {
  if (el && el.style && typeof el.style.setProperty === 'function') el.style.setProperty(name, value);
}

// All timers live on state so init() can cancel every one of them.
function clearTimers() {
  if (!state) return;
  if (state.tick) {
    clearInterval(state.tick);
    state.tick = null;
  }
  (state.timeouts || []).forEach((id) => clearTimeout(id));
  state.timeouts = [];
}

function later(fn, ms) {
  const s = state;
  if (!s) return;
  const id = setTimeout(() => {
    if (state === s) fn();
  }, ms);
  s.timeouts.push(id);
}

function formatTime(sec) {
  const whole = Math.max(0, Math.floor(sec));
  return Math.floor(whole / 60) + ':' + String(whole % 60).padStart(2, '0');
}

function elapsedNow() {
  if (!state || !state.startedAt) return 0;
  return Math.max(0, Math.floor((Date.now() - state.startedAt) / 1000));
}

// ---------- Status bar + hint bubble ----------

function updateStats() {
  if (!state) return;
  const cfg = state.cfg;
  setText('#car-count', Math.min(state.carIndex + 1, cfg.cars) + '/' + cfg.cars);
  setText('#cleaned', state.cleaned + '/' + (cfg.cars * cfg.spots));
  setText('#best', state.best === null ? '—' : String(state.best));
  const sec = state.finalElapsed !== null ? state.finalElapsed : elapsedNow();
  setText('#timer', formatTime(sec));
}

function tick() {
  if (!state || state.locked) return;
  setText('#timer', formatTime(elapsedNow()));
}

function say(text, tone) {
  const el = $('#hint');
  if (!el) return;
  el.textContent = text;
  el.className = 'hint' + (tone ? ' ' + tone : '');
}

// ---------- Toolbar ----------

function updateTools() {
  TOOL_KEYS.forEach((key) => {
    const el = toolEls[key];
    if (!el) return;
    const on = !!state && state.tool === key;
    el.classList.toggle('active', on);
    el.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
}

function selectTool(key) {
  if (!state || state.locked) return;
  const tool = TOOLS.find((t) => t.key === key);
  if (!tool) return;
  state.tool = key;
  updateTools();
  say(tool.icon + ' ' + tool.name + ' selected! ' + tool.tip, '');
}

function nudgeTool(key) {
  const el = toolEls[key];
  if (!el) return;
  el.classList.remove('nudge');
  void el.offsetWidth;
  el.classList.add('nudge');
  later(() => el.classList.remove('nudge'), 420);
}

// ---------- Car + spots ----------

function restartDriveIn() {
  const scene = $('#car-scene');
  if (!scene) return;
  scene.classList.remove('drive-in');
  void scene.offsetWidth;
  scene.classList.add('drive-in');
}

function paintSpot(i) {
  const step = state.spots[i];
  const el = state.spotEls[i];
  if (!el) return;
  el.textContent = LOOKS[step];
  el.setAttribute('data-step', String(step));
  el.setAttribute('aria-label', 'Spot ' + (i + 1) + ': ' + SPOT_LABELS[step]);
}

// Lay spots out on a jittered grid so they stay spread out and tappable for 6–12 spots.
function buildCar() {
  const cfg = state.cfg;
  const n = cfg.spots;
  const scene = $('#car-scene');
  const wrap = $('#spots');
  if (!scene || !wrap) return;
  wrap.innerHTML = '';
  setVar(scene, '--paint', state.palette[state.carIndex]);
  setVar(scene, '--spot-max', n > 9 ? '32px' : n > 6 ? '37px' : '44px');
  const cols = n > 9 ? 4 : 3;
  const rows = Math.ceil(n / cols);
  const x0 = 17, x1 = 83, y0 = 21, y1 = 81;
  const cw = (x1 - x0) / cols;
  const ch = (y1 - y0) / rows;
  state.spots = [];
  state.spotEls = [];
  for (let i = 0; i < n; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = x0 + (col + 0.5) * cw + (Math.random() - 0.5) * cw * 0.45;
    const y = y0 + (row + 0.5) * ch + (Math.random() - 0.5) * ch * 0.14;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'spot';
    if (btn.style) {
      btn.style.left = x.toFixed(1) + '%';
      btn.style.top = y.toFixed(1) + '%';
    }
    btn.setAttribute('data-step', '0');
    btn.addEventListener('click', () => onSpot(i));
    wrap.appendChild(btn);
    state.spots.push(0);
    state.spotEls.push(btn);
    paintSpot(i);
  }
}

// ---------- Gameplay ----------

function onSpot(i) {
  if (!state || state.locked) return;
  const step = state.spots[i];
  if (step === undefined || step >= 4) return; // already sparkling
  const need = TOOLS[step];
  const el = state.spotEls[i];

  if (state.tool !== need.key) {
    if (el) {
      el.classList.remove('shake');
      void el.offsetWidth;
      el.classList.add('shake');
      later(() => el.classList.remove('shake'), 450);
    }
    nudgeTool(need.key);
    say(WRONG_HINT[step] + ' Pick ' + need.icon + ' ' + need.name + '.', 'error');
    return;
  }

  state.spots[i] = step + 1;
  state.steps++;
  paintSpot(i);
  if (el) {
    el.classList.remove('shake', 'pop');
    void el.offsetWidth;
    el.classList.add('pop');
    later(() => el.classList.remove('pop'), 330);
  }

  if (state.spots[i] >= 4) {
    state.cleaned++;
    state.carDone++;
    if (state.carDone >= state.cfg.spots) {
      finishCar();
      return;
    }
  }
  updateStats();
  say(AFTER_STEP[step], 'good');
}

function finishCar() {
  const cfg = state.cfg;
  burstConfetti();
  if (state.carIndex + 1 >= cfg.cars) {
    win();
    return;
  }
  state.carIndex++;
  state.carDone = 0;
  state.tool = 'foam';
  updateTools();
  buildCar();
  restartDriveIn();
  updateStats();
  say('Car ' + state.carIndex + ' is sparkling clean! 🎉 Here comes car ' + (state.carIndex + 1) + ' — Foam is ready, scrub those muddy spots!', 'good');
}

function win() {
  const cfg = state.cfg;
  state.locked = true;
  state.finalElapsed = elapsedNow();
  clearTimers();

  const par = cfg.cars * cfg.spots * PAR_PER_SPOT;
  const saved = Math.max(0, par - state.finalElapsed);
  const stepPoints = state.steps * STEP_POINTS;
  const bonus = saved * BONUS_PER_SECOND;
  const score = stepPoints + bonus;

  const isRecord = state.best === null || score > state.best;
  if (isRecord) {
    state.best = score;
    try { localStorage.setItem(BEST_KEY, String(score)); } catch (e) { /* storage unavailable */ }
  }
  updateStats();
  burstConfetti();

  const timeLine = bonus > 0
    ? 'Speed bonus: +' + bonus + ' points (you beat par time by ' + saved + 's)!'
    : 'Speed bonus: +0 — enjoy the sparkle, there is no rush!';
  const bestLine = isRecord ? '🏆 That is a new best score!' : 'Your best score is ' + state.best + '.';
  const text = 'All ' + cfg.cars + ' cars are gleaming! Score: ' + score + ' points. '
    + 'Clean steps: ' + state.steps + ' × ' + STEP_POINTS + ' = ' + stepPoints + '. '
    + timeLine + ' ' + bestLine;
  showModal('✨ Sparkling Clean!', text, 'Play Again', () => init(state.difficulty));
}

// ---------- Reset / entry point ----------

function init(diff) {
  clearTimers();
  const key = Object.prototype.hasOwnProperty.call(DIFFS, diff) ? diff : 'easy';
  const cfg = DIFFS[key];
  state = {
    difficulty: key,
    cfg,
    carIndex: 0,
    carDone: 0,
    spots: [],
    spotEls: [],
    cleaned: 0,
    steps: 0,
    tool: 'foam',
    locked: false,
    startedAt: Date.now(),
    finalElapsed: null,
    timeouts: [],
    tick: null,
    palette: shuffle(CAR_COLORS).slice(0, cfg.cars),
    best: readBest()
  };
  hideModal();
  buildCar();
  updateTools();
  updateStats();
  restartDriveIn();
  say('Pick a tool, then tap a muddy spot on the car!', '');
  state.tick = setInterval(tick, 500); // soft timer: only feeds the optional speed bonus
}

TOOL_KEYS.forEach((key) => {
  const el = toolEls[key];
  if (el && typeof el.addEventListener === 'function') {
    el.addEventListener('click', () => selectTool(key));
  }
});

initGameFrame({
  title: 'Car Wash',
  emoji: '🧽',
  difficulties: [
    { value: 'easy', label: 'Easy' },
    { value: 'medium', label: 'Medium' },
    { value: 'hard', label: 'Hard' }
  ],
  defaultDifficulty: 'easy',
  onDifficulty: (d) => init(d),
  onRestart: () => init(state ? state.difficulty : 'easy')
});

init('easy');
