'use strict';

/* ============================================================
   Bead Pattern — peek at the necklace, then copy the color order!
   ============================================================ */

const BEST_KEY = 'best-bead-pattern';
const TOTAL_ROUNDS = 8;
const COLOR_NAMES = ['red', 'blue', 'yellow', 'green', 'purple'];

const DIFFS = {
  easy: { start: 3, end: 5, cover: false, viewMs: 0, peekMs: 0, peekCost: 0 },
  medium: { start: 4, end: 6, cover: true, viewMs: 3000, peekMs: 2000, peekCost: 5 },
  hard: { start: 6, end: 8, cover: true, viewMs: 1500, peekMs: 1200, peekCost: 8 }
};

// Patterns are grown from five classic sequence motifs. A, B (and C) each
// stand for a different bead color; longer patterns simply repeat the motif.
const MOTIFS = { AB: 'AB', AAB: 'AAB', ABB: 'ABB', ABC: 'ABC', ABBA: 'ABBA' };
const MOTIFS_BY_LENGTH = {
  3: ['AAB', 'ABB', 'ABC'],
  4: ['ABBA', 'AB'],
  5: ['ABBA', 'ABC', 'AAB', 'ABB', 'AB'],
  6: ['ABC', 'ABBA', 'AAB', 'ABB', 'AB'],
  7: ['ABBA', 'ABC', 'AAB', 'ABB', 'AB'],
  8: ['ABBA', 'ABC', 'AAB', 'ABB', 'AB']
};

let state = null;
let best = null;
let coverTimer = null;
let peekTimer = null;
let nextTimer = null;

// ---------- best score (localStorage, safe if storage is unavailable) ----------
function readBest() {
  try {
    const n = parseInt(localStorage.getItem(BEST_KEY), 10);
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch (err) {
    return null;
  }
}

function saveBest(n) {
  try {
    localStorage.setItem(BEST_KEY, String(n));
  } catch (err) {
    // Storage can be blocked in private mode — the game still works.
  }
}

// ---------- small UI helpers ----------
function pulse(el, cls) {
  if (!el) return;
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
  el.addEventListener('animationend', () => el.classList.remove(cls), { once: true });
}

function setMessage(text) {
  $('#message').textContent = text;
}

function updateStats() {
  $('#round').textContent = state.round + ' / ' + TOTAL_ROUNDS;
  $('#hearts').textContent = state.hearts > 0 ? '❤️'.repeat(state.hearts) : '💔';
  $('#length').textContent = String(state.length);
  $('#score').textContent = String(state.score);
  $('#best').textContent = best === null ? '—' : String(best);
}

function addScore(points) {
  state.score = Math.max(0, state.score + points);
  if (best === null || state.score > best) {
    best = state.score;
    saveBest(best);
  }
  updateStats();
}

// ---------- pattern building ----------
function lengthFor(cfg, round) {
  const span = cfg.end - cfg.start;
  return cfg.start + Math.round(((round - 1) * span) / (TOTAL_ROUNDS - 1));
}

function makePattern(length, motifName) {
  const motif = MOTIFS[motifName];
  const letters = Array.from(new Set(motif.split('')));
  const colors = shuffle([0, 1, 2, 3, 4]).slice(0, letters.length);
  const map = {};
  letters.forEach((letter, i) => { map[letter] = colors[i]; });
  let seq = '';
  while (seq.length < length) seq += motif;
  return seq.slice(0, length).split('').map((letter) => map[letter]);
}

function buildPattern(length) {
  const names = MOTIFS_BY_LENGTH[length] || Object.keys(MOTIFS);
  let motifName = pick(names);
  let pattern = makePattern(length, motifName);
  for (let i = 0; i < 8 && state && state.patternKey && pattern.join('-') === state.patternKey; i++) {
    motifName = pick(names);
    pattern = makePattern(length, motifName);
  }
  return pattern;
}

// ---------- drawing the necklaces ----------
function beadHtml(color, extra) {
  return '<span class="bead bead-' + color + (extra || '') + '"></span>';
}

function targetLabel() {
  return 'Target pattern: ' + state.pattern.map((c) => COLOR_NAMES[c]).join(', ');
}

function renderTarget() {
  $('#target').innerHTML = state.pattern.map((c) => beadHtml(c)).join('');
}

function renderString() {
  const el = $('#string');
  let html = '';
  for (let i = 0; i < state.pattern.length; i++) {
    if (i < state.placed) html += beadHtml(state.pattern[i], i === state.placed - 1 ? ' new' : '');
    else html += '<span class="slot"></span>';
  }
  el.innerHTML = html;
  el.setAttribute('aria-label', 'Your string: ' + state.placed + ' of ' + state.pattern.length + ' beads placed');
}

function refreshCover() {
  const hidden = state.cfg.cover && state.covered && !state.peeking;
  $('#cover').classList.toggle('hidden', !hidden);
  const target = $('#target');
  target.setAttribute('aria-hidden', hidden ? 'true' : 'false');
  target.setAttribute('aria-label', hidden ? 'Target pattern is covered' : targetLabel());
}

function updatePeekBtn() {
  const btn = $('#peek-btn');
  if (!state.cfg.cover) {
    btn.classList.add('hidden');
    return;
  }
  btn.classList.remove('hidden');
  btn.disabled = state.over || !state.accepting || !state.covered || state.peeking;
}

// ---------- round flow ----------
function startRound(n) {
  clearTimeout(coverTimer);
  coverTimer = null;
  clearTimeout(peekTimer);
  peekTimer = null;
  clearTimeout(nextTimer);
  nextTimer = null;

  state.round = n;
  state.bracelets = n - 1;
  state.length = lengthFor(state.cfg, n);
  state.pattern = buildPattern(state.length);
  state.patternKey = state.pattern.join('-');
  state.placed = 0;
  state.covered = false;
  state.peeking = false;
  state.accepting = true;

  renderTarget();
  renderString();
  refreshCover();
  updateStats();
  updatePeekBtn();

  if (state.cfg.cover) {
    coverTimer = setTimeout(coverTarget, state.cfg.viewMs);
    setMessage('Bracelet ' + n + ' of ' + TOTAL_ROUNDS + ' — quick, remember the colors!');
  } else {
    setMessage('Bracelet ' + n + ' of ' + TOTAL_ROUNDS + ' — copy the pattern, one bead at a time!');
  }
}

function coverTarget() {
  coverTimer = null;
  if (!state || state.over) return;
  state.covered = true;
  refreshCover();
  updatePeekBtn();
  setMessage('Covered! Copy it from memory, or tap Peek (-' + state.cfg.peekCost + ' pts).');
}

function peek() {
  if (!state || state.over || !state.cfg.cover || !state.covered || state.peeking || !state.accepting) return;
  addScore(-state.cfg.peekCost);
  state.peeking = true;
  refreshCover();
  updatePeekBtn();
  setMessage('Quick peek! Remember the order of the colors…');
  clearTimeout(peekTimer);
  peekTimer = setTimeout(endPeek, state.cfg.peekMs);
}

function endPeek() {
  peekTimer = null;
  if (!state || state.over) return;
  state.peeking = false;
  refreshCover();
  updatePeekBtn();
  setMessage('Peek is over — you can do it!');
}

function finishRound() {
  state.accepting = false;
  addScore(1); // one point for the finished bracelet
  clearTimeout(coverTimer);
  coverTimer = null;
  clearTimeout(peekTimer);
  peekTimer = null;
  state.peeking = false;
  refreshCover();
  updatePeekBtn();
  pulse($('#string'), 'sparkle');
  if (state.round >= TOTAL_ROUNDS) {
    win();
    return;
  }
  setMessage('Bracelet complete! Stringing the next one…');
  nextTimer = setTimeout(() => {
    nextTimer = null;
    if (state && !state.over) startRound(state.round + 1);
  }, 1100);
}

// ---------- player input ----------
function placeBead(color) {
  if (!state || state.over || !state.accepting) return;
  if (state.placed >= state.pattern.length) return;
  if (color === state.pattern[state.placed]) {
    state.placed++;
    addScore(1);
    renderString();
    if (state.placed === state.pattern.length) finishRound();
    return;
  }
  miss();
}

function miss() {
  state.hearts--;
  state.placed = 0; // only the current string attempt is reset
  renderString();
  updateStats();
  pulse($('#string'), 'shake');
  if (state.hearts <= 0) {
    gameOver();
    return;
  }
  const canPeek = state.cfg.cover && state.covered && !state.peeking;
  setMessage(canPeek
    ? 'Oops! That bead does not match. Start the string again — tap Peek for another look.'
    : 'Oops! That bead does not match. Take a breath and start the string again!');
}

// ---------- endings ----------
function win() {
  state.over = true;
  state.accepting = false;
  clearTimeout(coverTimer);
  coverTimer = null;
  clearTimeout(peekTimer);
  peekTimer = null;
  updatePeekBtn();
  updateStats();
  burstConfetti();
  const record = state.before === null || state.score > state.before;
  showModal(
    '🏆 Necklace Master!',
    'You strung all ' + TOTAL_ROUNDS + ' bracelets and scored ' + state.score + ' points! '
      + (record ? 'That is a brand-new best!' : 'Your best score is ' + best + '.'),
    'Play Again',
    () => init(state.diff)
  );
}

function gameOver() {
  state.over = true;
  state.accepting = false;
  clearTimeout(coverTimer);
  coverTimer = null;
  clearTimeout(peekTimer);
  peekTimer = null;
  clearTimeout(nextTimer);
  nextTimer = null;
  refreshCover();
  updatePeekBtn();
  updateStats();
  showModal(
    '💔 Out of Hearts!',
    'You finished ' + state.bracelets + ' of ' + TOTAL_ROUNDS + ' bracelets and scored ' + state.score
      + ' points — great focus! Every necklace you tried made you quicker. Press Play Again for a fresh string.',
    'Play Again',
    () => init(state.diff)
  );
}

// ---------- start / restart ----------
function init(diff) {
  clearTimeout(coverTimer);
  coverTimer = null;
  clearTimeout(peekTimer);
  peekTimer = null;
  clearTimeout(nextTimer);
  nextTimer = null;
  hideModal();

  const key = DIFFS[diff] ? diff : 'easy';
  const cfg = DIFFS[key];
  best = readBest();
  state = {
    diff: key,
    cfg: cfg,
    before: best,
    round: 0,
    bracelets: 0,
    hearts: 3,
    score: 0,
    length: 0,
    pattern: [],
    patternKey: '',
    placed: 0,
    covered: false,
    peeking: false,
    accepting: false,
    over: false
  };
  $('#peek-btn').textContent = cfg.cover ? '👀 Peek (-' + cfg.peekCost + ' pts)' : '👀 Peek';
  $('#string').className = 'necklace string';
  startRound(1);
}

$$('.palette-btn').forEach((btn) => {
  btn.addEventListener('click', () => placeBead(parseInt(btn.getAttribute('data-color'), 10)));
});
$('#peek-btn').addEventListener('click', peek);

initGameFrame({
  title: 'Bead Pattern',
  emoji: '📿',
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
