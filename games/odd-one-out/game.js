'use strict';

/* ============================================================
   Odd One Out — one tile in the crowd is not like the others.
   Look-alike rounds swap one emoji for a close sibling; color
   rounds keep the same emoji but shift the odd tile with a CSS
   filter. Find it to grow the grid from 2×2 up to 6×6.
   Three misses end the run. Works fully without sound.
   ============================================================ */

let state = null;

const BEST_KEY = 'best-odd-one-out';
const HEARTS = 3;
const CORRECT_MS = 700;
const WRONG_MS = 1500;

const rnd = (n) => Math.floor(Math.random() * n);
const readBest = () => { try { const n = parseInt(localStorage.getItem(BEST_KEY), 10); return Number.isFinite(n) && n > 0 ? n : 0; } catch (err) { return 0; } };
const saveBest = (n) => { try { localStorage.setItem(BEST_KEY, String(n)); } catch (err) { /* storage may be off */ } };

// Look-alike pairs, easiest to hardest. Easy pairs differ in shape, medium
// pairs keep a similar silhouette but change color or pattern, and hard pairs
// differ only in a small detail (color, shackle, bell slash, horns, glow).
// Every pair has one clear difference you can spot side by side.
const PAIRS = {
  easy: [
    ['🐶', '🐱'], ['🍎', '🍌'], ['🚗', '🚌'], ['⭐', '🌙'], ['⚽', '🏀'],
    ['🐸', '🐢'], ['🌻', '🌷'], ['🎈', '🎁'], ['🍦', '🍩'], ['🐟', '🦋']
  ],
  medium: [
    ['🐶', '🐺'], ['🍎', '🍐'], ['🐱', '🐯'], ['🐻', '🐼'], ['🐷', '🐗'],
    ['🐝', '🦋'], ['🍋', '🍊'], ['🌙', '🌜'], ['🌸', '🌺'], ['🐥', '🐤']
  ],
  hard: [
    ['🍎', '🍏'], ['🔒', '🔓'], ['🔔', '🔕'], ['🐟', '🐠'], ['⭐', '🌟'],
    ['🐑', '🐏'], ['🚗', '🚙'], ['🌺', '🌷'], ['🐰', '🐇']
  ]
};

// Emoji used for the color-trick rounds. Every one is bright and strongly colored
// (no gray or black-and-white picks), so even the quietest Hard hue shift at the
// smallest 6×6 mobile glyph (30px) visibly changes most of the emoji's pixels.
const TRICK_EMOJI = ['🐥', '⭐', '🍋', '🎈', '🌸', '🌻', '🐸', '🍓', '🍊', '🍉', '🎨', '🎁', '🎾', '🍟', '🌈', '🥝'];

// Filter strength fades as the grid grows (round 1 → full board):
// hue = degrees of hue-rotate, bright = brightness multiplier, sat = saturation
// multiplier. Even the quietest Hard filter keeps ≥30° of hue shift and ≥10%
// brightness change, so the odd emoji is visible in a 390px-wide grid.
const DIFFS = {
  easy: {
    start: 2, every: 2, max: 6, label: 'Easy',
    filter: { hue: [78, 60], bright: [0.70, 0.80], sat: [1.12, 1.06] }
  },
  medium: {
    start: 2, every: 1, max: 6, label: 'Medium',
    filter: { hue: [54, 42], bright: [0.80, 0.86], sat: [1.10, 1.05] }
  },
  hard: {
    start: 3, every: 1, max: 6, label: 'Hard',
    filter: { hue: [38, 30], bright: [0.86, 0.90], sat: [1.08, 1.04] }
  }
};

// ---------- ONE tracked timer helper for the whole game ----------
let generation = 0;
const pending = new Set();
function later(fn, ms) {
  const gen = generation;
  const id = setTimeout(() => {
    pending.delete(id);
    if (gen !== generation) return; // stale callback from a previous run
    fn();
  }, ms);
  pending.add(id);
  return id;
}
function clearTimers() {
  generation++;
  pending.forEach((id) => clearTimeout(id));
  pending.clear();
}

// ---------- difficulty parameters ----------
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (range, p) => range[0] + (range[1] - range[0]) * p;
function sizeFor(cfg, round) {
  return Math.min(cfg.max, cfg.start + Math.floor((round - 1) / cfg.every));
}
function progressFor(cfg, round) {
  const fullRound = 1 + (cfg.max - cfg.start) * cfg.every;
  return clamp((round - 1) / (fullRound - 1), 0, 1);
}
// Exposed for tests: the exact CSS filter used by the odd tile on a filter round.
function filterFor(diff, round) {
  const cfg = DIFFS[diff] || DIFFS.easy;
  const p = progressFor(cfg, round);
  const f = cfg.filter;
  return 'hue-rotate(' + Math.round(lerp(f.hue, p)) + 'deg) brightness(' + lerp(f.bright, p).toFixed(2) + ') saturate(' + lerp(f.sat, p).toFixed(2) + ')';
}

// ---------- HUD helpers ----------
function updateHud() {
  const s = state;
  $('#score').textContent = String(s.score);
  $('#streak').textContent = String(s.streak);
  $('#round').textContent = String(s.round);
  $('#lives').textContent = '❤️'.repeat(Math.max(0, s.lives)) + '🤍'.repeat(Math.max(0, HEARTS - s.lives));
  $('#best').textContent = s.best > 0 ? String(s.best) : '—';
}
function setFeedback(text, kind) {
  const fb = $('#feedback');
  fb.textContent = text;
  fb.className = 'feedback' + (kind ? ' ' + kind : '');
}
function lockBoard() {
  $('#board').classList.add('locked');
  state.cells.forEach((c) => { c.btn.disabled = true; });
}

// ---------- round building ----------
function buildRound() {
  const s = state, cfg = s.cfg, n = sizeFor(cfg, s.round);
  s.size = n;
  s.mode = s.round % 2 === 0 ? 'filter' : 'sibling';
  const total = n * n;
  s.oddIndex = rnd(total);
  let base, odd;
  if (s.mode === 'sibling') {
    const pool = PAIRS[s.diff];
    let pair = pool[rnd(pool.length)], guard = 0;
    while (s.lastPair && pair[0] === s.lastPair[0] && guard++ < 8) pair = pool[rnd(pool.length)];
    s.lastPair = pair;
    if (rnd(2) === 0) { base = pair[0]; odd = pair[1]; } else { base = pair[1]; odd = pair[0]; }
    s.filter = '';
  } else {
    let e = TRICK_EMOJI[rnd(TRICK_EMOJI.length)], guard = 0;
    while (s.lastTrick === e && guard++ < 8) e = TRICK_EMOJI[rnd(TRICK_EMOJI.length)];
    s.lastTrick = e;
    base = e;
    odd = e;
    s.filter = filterFor(s.diff, s.round);
  }
  s.base = base;
  s.odd = odd;

  const board = $('#board');
  board.innerHTML = '';
  board.className = 'odd-board';
  board.style.setProperty('--cols', String(n));
  board.setAttribute('aria-label', 'Find the odd one out in a ' + n + ' by ' + n + ' grid');
  s.cells = [];
  for (let i = 0; i < total; i++) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'odd-cell';
    btn.setAttribute('aria-label', 'Row ' + (Math.floor(i / n) + 1) + ', column ' + (i % n) + 1);
    const face = document.createElement('span');
    face.className = 'odd-face';
    face.textContent = i === s.oddIndex ? odd : base;
    if (s.mode === 'filter' && i === s.oddIndex) face.style.filter = s.filter;
    btn.appendChild(face);
    btn.addEventListener('click', () => {
      if (state && state.cells[i] && state.cells[i].btn === btn) handlePick(i);
    });
    board.appendChild(btn);
    s.cells.push({ btn, face });
  }
  s.phase = 'playing';
  setFeedback(
    s.mode === 'sibling'
      ? 'One of these is not like the others — tap it!'
      : 'Same emoji everywhere… but one has a color trick! Spot it!',
    ''
  );
  $('#round-label').textContent = 'Round ' + s.round;
  $('#mode-label').textContent = cfg.label + ' · ' + n + '×' + n + ' · ' + (s.mode === 'sibling' ? 'Look-alike' : 'Color trick');
  updateHud();
}

// ---------- answering ----------
function handlePick(i) {
  const s = state;
  if (!s || s.phase !== 'playing') return;
  const cell = s.cells[i];
  if (!cell) return;
  if (i === s.oddIndex) hit(cell); else miss(i, cell);
}

function hit(cell) {
  const s = state;
  s.phase = 'feedback';
  s.solved++;
  s.streak++;
  const pts = 1 + s.streak;
  s.score += pts;
  if (s.score > s.best) { s.best = s.score; saveBest(s.best); }
  lockBoard();
  cell.btn.classList.add('correct');
  setFeedback(
    '✅ Yes! ' + (s.mode === 'sibling' ? 'The ' + s.odd + ' was the odd one out.' : 'You spotted the sneaky shade!') +
      ' +' + pts + ' point' + (pts === 1 ? '' : 's') + (s.streak > 1 ? ' — streak bonus!' : '!'),
    'good'
  );
  updateHud();
  later(() => {
    if (state === s && s.phase === 'feedback') { s.round++; buildRound(); }
  }, CORRECT_MS);
}

function miss(i, cell) {
  const s = state;
  s.streak = 0;
  s.lives--;
  s.phase = 'feedback';
  lockBoard();
  cell.btn.classList.add('been-wrong');
  s.cells[s.oddIndex].btn.classList.add('reveal');
  setFeedback(
    'Not quite — the odd one is ringed in green. ' +
      (s.lives > 0 ? 'You’ve got this! Hearts left: ' + s.lives + '.' : 'Your eyes are getting sharper every round!'),
    'bad'
  );
  updateHud();
  if (s.lives <= 0) { gameOver(); return; }
  later(() => {
    if (state === s && s.phase === 'feedback') buildRound();
  }, WRONG_MS);
}

function gameOver() {
  const s = state;
  s.phase = 'over';
  clearTimers();
  updateHud();
  const record = s.score > 0 && s.score > s.bestAtStart;
  showModal(
    '🧐 Great Detective Work!',
    'You solved ' + s.solved + ' round' + (s.solved === 1 ? '' : 's') + ' and scored ' + s.score + ' point' + (s.score === 1 ? '' : 's') + '. ' +
      (record ? 'That is a new best score!' : 'Your best is ' + s.best + '.') +
      ' Every round sharpens your eyes — press Play Again!',
    'Play Again',
    () => init(s.diff)
  );
}

// ---------- start / restart ----------
function init(diff) {
  clearTimers(); // also bumps the generation so stale callbacks can never fire
  const key = DIFFS[diff] ? diff : 'easy';
  hideModal();
  state = {
    diff: key, cfg: DIFFS[key], phase: 'playing', round: 1, solved: 0,
    streak: 0, lives: HEARTS, score: 0, best: readBest(), bestAtStart: 0,
    size: 0, mode: 'sibling', oddIndex: 0, base: '', odd: '', filter: '',
    lastPair: null, lastTrick: '', cells: []
  };
  state.bestAtStart = state.best;
  buildRound();
}

initGameFrame({
  title: 'Odd One Out',
  emoji: '🧐',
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
