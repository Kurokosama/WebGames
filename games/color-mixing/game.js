'use strict';

let state = null;

/* ================================================================
   Color Lab — blend paint droplets in a mixing cup, then pour a
   color that is close enough to the target swatch. Eight targets,
   no fail state. Every drop is one count in a weighted RGB average.
   Best = highest run score (accuracy points + 10 per lovely pour).
   ================================================================ */
const TARGETS = 8;
const MAX_DROPS = 20;
const BEST_KEY = 'best-color-mixing';

const PAINTS = {
  red:    { name: 'Red',    rgb: [255, 45, 48],   css: '#ff2d30' },
  yellow: { name: 'Yellow', rgb: [255, 232, 35],  css: '#ffe823' },
  blue:   { name: 'Blue',   rgb: [40, 110, 245],  css: '#286ef5' },
  white:  { name: 'White',  rgb: [250, 247, 240], css: '#faf7f0' },
  black:  { name: 'Black',  rgb: [36, 34, 44],    css: '#24222c' }
};

/* tolerance = largest RGB distance that still counts as a pour (smaller = trickier) */
const DIFFS = {
  easy: {
    paints: ['red', 'yellow', 'blue'], tol: 55,
    targets: [
      { name: 'Sunny Orange', recipe: { red: 1, yellow: 2 } },
      { name: 'Berry', recipe: { red: 2, blue: 1 } },
      { name: 'Grape', recipe: { red: 2, blue: 3 } },
      { name: 'Cornflower Blue', recipe: { yellow: 1, blue: 4 } },
      { name: 'Teal', recipe: { yellow: 2, blue: 3 } },
      { name: 'Sage Green', recipe: { yellow: 3, blue: 2 } },
      { name: 'Lime', recipe: { yellow: 4, blue: 1 } },
      { name: 'Terracotta', recipe: { red: 3, yellow: 2, blue: 1 } }
    ]
  },
  medium: {
    paints: ['red', 'yellow', 'blue'], tol: 36,
    targets: [
      { name: 'Khaki', recipe: { red: 1, yellow: 4, blue: 2 } },
      { name: 'Bluebell', recipe: { red: 1, yellow: 1, blue: 5 } },
      { name: 'Tomato', recipe: { red: 5, yellow: 1, blue: 1 } },
      { name: 'Mauve', recipe: { red: 3, yellow: 1, blue: 3 } },
      { name: 'Amber', recipe: { red: 3, yellow: 3, blue: 1 } },
      { name: 'Slate', recipe: { red: 1, yellow: 2, blue: 4 } },
      { name: 'Stone', recipe: { red: 1, yellow: 3, blue: 3 } },
      { name: 'Sunflower', recipe: { red: 1, yellow: 5, blue: 1 } }
    ]
  },
  hard: {
    paints: ['red', 'yellow', 'blue', 'white', 'black'], tol: 22,
    targets: [
      { name: 'Peach', recipe: { red: 2, yellow: 2, white: 2 } },
      { name: 'Lavender', recipe: { red: 2, blue: 3, white: 3 } },
      { name: 'Foggy Blue', recipe: { yellow: 1, blue: 2, white: 2 } },
      { name: 'Dusty Red', recipe: { red: 2, white: 1, black: 1 } },
      { name: 'Deep Blue', recipe: { blue: 2, black: 1 } },
      { name: 'Moss', recipe: { yellow: 2, blue: 2, black: 1 } },
      { name: 'Plum', recipe: { red: 2, blue: 2, black: 1 } },
      { name: 'Sand', recipe: { red: 1, yellow: 2, white: 1 } }
    ]
  }
};

let generation = 0;
let timers = [];

/* ---------- timers: every timeout goes through later() and a generation guard ---------- */
function clearTimers() {
  timers.forEach((entry) => clearTimeout(entry.id));
  timers = [];
}
function later(fn, ms) {
  const entry = { id: 0, gen: state ? state.gen : generation };
  entry.id = setTimeout(() => {
    timers = timers.filter((t) => t !== entry);
    if (!state || state.gen !== entry.gen) return;
    fn();
  }, ms);
  timers.push(entry);
  return entry.id;
}

/* ---------- helper functions ---------- */
function clamp(n, lo, hi) { return Math.max(lo, Math.min(hi, n)); }
function setText(id, value) { const el = document.getElementById(id); if (el) el.textContent = String(value); }
function readBest() {
  try {
    const n = parseInt(localStorage.getItem(BEST_KEY), 10);
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch (e) { return 0; }
}
function saveBest(v) { try { localStorage.setItem(BEST_KEY, String(v)); } catch (e) { /* storage may be unavailable */ } }

/* ---------- paint math: count-weighted RGB average ---------- */
function mixRgb(cup) {
  if (!cup || !cup.length) return null;
  let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i < cup.length; i++) {
    const p = PAINTS[cup[i]];
    if (!p) continue;
    r += p.rgb[0]; g += p.rgb[1]; b += p.rgb[2]; n += 1;
  }
  return n ? [r / n, g / n, b / n] : null;
}
function recipeRgb(recipe) {
  let r = 0, g = 0, b = 0, n = 0;
  for (const key in recipe) {
    const p = PAINTS[key], k = recipe[key];
    if (!p || !k) continue;
    r += p.rgb[0] * k; g += p.rgb[1] * k; b += p.rgb[2] * k; n += k;
  }
  return n ? [r / n, g / n, b / n] : [0, 0, 0];
}
function colorDist(a, b) {
  const dr = a[0] - b[0], dg = a[1] - b[1], db = a[2] - b[2];
  return Math.sqrt(dr * dr + dg * dg + db * db);
}
function colorOf(rgb) { return 'rgb(' + Math.round(rgb[0]) + ', ' + Math.round(rgb[1]) + ', ' + Math.round(rgb[2]) + ')'; }
function meterPct(dist, tol) { return clamp(100 * (1 - dist / (tol * 2.5)), 0, 100); }

/* ---------- HUD ---------- */
function syncHud() {
  const S = state;
  if (!S) return;
  setText('target-num', S.targetIdx + 1);
  setText('pours', S.pours);
  setText('score', S.score);
  setText('best', S.best > 0 ? S.best : '—');
}
function syncControls() {
  const S = state;
  if (!S) return;
  const play = S.phase === 'play';
  const full = S.cup.length >= MAX_DROPS;
  S.paintEls.forEach((btn) => { btn.disabled = !play || full; });
  const undo = document.getElementById('undo-btn');
  if (undo) undo.disabled = !play || S.cup.length === 0;
  const empty = document.getElementById('empty-btn');
  if (empty) empty.disabled = !play || S.cup.length === 0;
  const pour = document.getElementById('pour-btn');
  if (pour) pour.disabled = !play;
}

function buildPalette() {
  const S = state;
  const box = document.getElementById('palette');
  if (!S || !box) return;
  box.innerHTML = '';
  S.paintEls = [];
  S.cfg.paints.forEach((key) => {
    const p = PAINTS[key];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'paint-btn paint-' + key;
    btn.setAttribute('data-paint', key);
    btn.setAttribute('aria-label', 'Add one drop of ' + p.name.toLowerCase() + ' paint');
    btn.style.setProperty('--paint', p.css);
    const drop = document.createElement('span');
    drop.className = 'paint-drop';
    drop.setAttribute('aria-hidden', 'true');
    const label = document.createElement('span');
    label.className = 'paint-name';
    label.textContent = p.name;
    btn.appendChild(drop);
    btn.appendChild(label);
    btn.addEventListener('click', () => addDrop(key));
    box.appendChild(btn);
    S.paintEls.push(btn);
  });
}

/* ---------- live blend ---------- */
function updateMix() {
  const S = state;
  if (!S) return;
  const rgb = mixRgb(S.cup);
  const swatch = document.getElementById('mix-swatch');
  const liquid = document.getElementById('cup-liquid');
  if (swatch) {
    swatch.style.background = rgb ? colorOf(rgb) : '';
    swatch.classList.toggle('empty', !rgb);
    swatch.setAttribute('aria-label', rgb ? 'Your mixed color' : 'Your mix is empty');
  }
  if (liquid) {
    liquid.style.background = rgb ? colorOf(rgb) : '#dcecf6';
    liquid.classList.toggle('filled', !!rgb);
  }
  setText('cup-count', S.cup.length);

  let pct = 0, ready = false;
  if (rgb) {
    const dist = colorDist(rgb, S.target.rgb);
    pct = meterPct(dist, S.cfg.tol);
    ready = dist <= S.cfg.tol;
  }
  const fill = document.getElementById('meter-fill');
  if (fill) {
    fill.style.width = pct.toFixed(1) + '%';
    fill.classList.toggle('ready', ready);
  }
  const label = document.getElementById('meter-label');
  if (label) {
    label.textContent = !rgb ? 'Add drops and watch for the ⭐!'
      : ready ? '⭐ Close enough to pour — lovely blending!'
        : 'Keep mixing — fill the bar to the ⭐!';
  }
  syncControls();
}

function loadTarget() {
  const S = state;
  if (!S) return;
  S.target = S.targets[S.targetIdx];
  S.cup = [];
  S.roundId += 1;
  S.phase = 'play';
  const targetSwatch = document.getElementById('target-swatch');
  if (targetSwatch) {
    targetSwatch.style.background = colorOf(S.target.rgb);
    targetSwatch.setAttribute('aria-label', 'Target color: ' + S.target.name);
  }
  setText('target-name', S.target.name);
  setText('feedback', '🎨 Blend a mix like ' + S.target.name + '. Add droplets and watch it change!');
  syncHud();
  updateMix();
}

/* ---------- player actions ---------- */
function blendHint() {
  const fill = document.getElementById('meter-fill');
  return fill && fill.classList.contains('ready')
    ? '⭐ Ooh, that looks close! Press Pour when you are ready.'
    : '🎨 Lovely blending! Keep adding drops until the bar reaches the ⭐.';
}

function addDrop(key) {
  const S = state;
  if (!S || S.phase !== 'play') return;
  if (!S.cfg.paints.includes(key)) return;
  if (S.cup.length >= MAX_DROPS) {
    setText('feedback', 'The cup holds 20 drops! Pour, Undo, or Empty to keep going.');
    return;
  }
  S.cup.push(key);
  updateMix();
  setText('feedback', S.cup.length >= MAX_DROPS
    ? 'The cup is full! Pour if the ⭐ lit up, or Undo / Empty to try another blend.'
    : blendHint());
}

function undoDrop() {
  const S = state;
  if (!S || S.phase !== 'play' || !S.cup.length) return;
  S.cup.pop();
  updateMix();
  setText('feedback', S.cup.length ? 'One drop back out! ' + blendHint() : 'An empty cup — add your first droplet!');
}

function emptyCup() {
  const S = state;
  if (!S || S.phase !== 'play' || !S.cup.length) return;
  S.cup = [];
  updateMix();
  setText('feedback', 'A fresh, empty cup! Add droplets to start a new blend.');
}

function pour() {
  const S = state;
  if (!S || S.phase !== 'play') return;
  if (!S.cup.length) {
    setText('feedback', 'Your cup is empty — add some paint droplets first! 🎨');
    return;
  }
  const rgb = mixRgb(S.cup);
  const dist = colorDist(rgb, S.target.rgb);
  if (dist > S.cfg.tol) {
    setText('feedback', 'Not quite yet — keep blending! Add or undo drops until the bar reaches the ⭐, then pour again.');
    const cupEl = document.getElementById('cup');
    if (cupEl) {
      cupEl.classList.remove('wobble');
      cupEl.classList.add('wobble');
      const gen = S.gen;
      later(() => { if (state && state.gen === gen) cupEl.classList.remove('wobble'); }, 420);
    }
    return;
  }

  const acc = Math.round(100 * (1 - dist / S.cfg.tol));
  const pts = acc + 10;
  S.pours += 1;
  S.score += pts;
  S.newRecord = false;
  if (S.score > S.best) { S.best = S.score; S.newRecord = true; saveBest(S.best); }
  S.phase = 'pouring';
  setText('feedback', '🌈 Lovely pour! ' + S.target.name + ': ' + acc + '% accuracy + 10 pour points = +' + pts + '!');
  syncHud();
  syncControls();
  if (typeof burstConfetti === 'function') burstConfetti();
  const token = S.roundId;
  later(() => nextTarget(token), 1500);
}

function nextTarget(token) {
  const S = state;
  if (!S || S.phase !== 'pouring' || S.roundId !== token) return;
  if (S.targetIdx + 1 >= TARGETS) { finish(); return; }
  S.targetIdx += 1;
  loadTarget();
}

function finish() {
  const S = state;
  if (!S) return;
  S.phase = 'done';
  clearTimers();
  syncControls();
  syncHud();
  const title = S.score >= 800 ? '🌈 Master Mixer!' : '🎨 Color Lab Complete!';
  let text = 'You blended and poured all ' + TARGETS + ' colors! Run score: ' + S.score + '. Best score: ' + S.best + '.';
  if (S.newRecord) text += ' That is a new best! 🏆';
  text += ' Play again for a fresh mix of colors!';
  showModal(title, text, 'Play Again', () => init(S.diff));
}

/* ---------- lifecycle ---------- */
function init(diff) {
  clearTimers();
  generation += 1;
  hideModal();
  const key = DIFFS[diff] ? diff : 'easy';
  const cfg = DIFFS[key];
  const targets = shuffle(cfg.targets).map((t) => ({ name: t.name, recipe: t.recipe, rgb: recipeRgb(t.recipe) }));
  state = {
    gen: generation, diff: key, cfg, targets,
    targetIdx: 0, roundId: 0, phase: 'play', cup: [],
    target: null, score: 0, pours: 0, best: readBest(), newRecord: false,
    paintEls: []
  };
  buildPalette();
  loadTarget();
}

/* ---------- inputs ---------- */
document.getElementById('pour-btn').addEventListener('click', pour);
document.getElementById('undo-btn').addEventListener('click', undoDrop);
document.getElementById('empty-btn').addEventListener('click', emptyCup);

initGameFrame({
  title: 'Color Lab',
  emoji: '🥣',
  difficulties: [
    { value: 'easy', label: 'Easy' },
    { value: 'medium', label: 'Medium' },
    { value: 'hard', label: 'Hard' }
  ],
  defaultDifficulty: 'easy',
  onDifficulty: (d) => init(d),
  onRestart: () => init(state ? state.diff : 'easy')
});

init('easy');
