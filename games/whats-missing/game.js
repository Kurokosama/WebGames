'use strict';

/* ============================================================
   What's Missing — Kim's game played with a tray of emoji.
   A tray of 4–9 items is shown for a few seconds, then covered.
   One item slips away and 3–4 choices appear; tap the missing
   one. Correct picks grow the tray up to 9 items. Three misses
   end the run. Works fully without sound.
   ============================================================ */

let state = null;

const BEST_KEY = 'best-whats-missing';
const HEARTS = 3;
const KEYS = ['1', '2', '3', '4'];
const CORRECT_MS = 1100;
const WRONG_MS = 1700;

const rnd = (n) => Math.floor(Math.random() * n);
const readBest = () => { try { const n = parseInt(localStorage.getItem(BEST_KEY), 10); return Number.isFinite(n) && n > 0 ? n : 0; } catch (err) { return 0; } };
const saveBest = (n) => { try { localStorage.setItem(BEST_KEY, String(n)); } catch (err) { /* storage may be off */ } };
function shuffleLocal(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = rnd(i + 1);
    const t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
}

// 34 distinct, bright items. Names are used for accessible labels and feedback.
const POOL = [
  { e: '🍎', n: 'apple' }, { e: '🍌', n: 'banana' }, { e: '🍓', n: 'strawberry' }, { e: '🍊', n: 'orange' },
  { e: '🍩', n: 'donut' }, { e: '🍕', n: 'pizza slice' }, { e: '🧁', n: 'cupcake' }, { e: '🥕', n: 'carrot' },
  { e: '⚽', n: 'soccer ball' }, { e: '🏀', n: 'basketball' }, { e: '🎈', n: 'balloon' }, { e: '🎁', n: 'gift box' },
  { e: '🚗', n: 'car' }, { e: '🚌', n: 'bus' }, { e: '🚀', n: 'rocket' }, { e: '⛵', n: 'sailboat' },
  { e: '🐶', n: 'puppy' }, { e: '🐱', n: 'kitten' }, { e: '🐸', n: 'frog' }, { e: '🐠', n: 'fish' },
  { e: '🦋', n: 'butterfly' }, { e: '🐝', n: 'bee' }, { e: '🐢', n: 'turtle' }, { e: '🦖', n: 'dinosaur' },
  { e: '🌈', n: 'rainbow' }, { e: '⭐', n: 'star' }, { e: '🌻', n: 'sunflower' }, { e: '🌵', n: 'cactus' },
  { e: '🎸', n: 'guitar' }, { e: '🥁', n: 'drum' }, { e: '🧸', n: 'teddy bear' }, { e: '👑', n: 'crown' },
  { e: '☂️', n: 'umbrella' }, { e: '🎩', n: 'top hat' }
];

// Difficulty:
//   start/every/max — tray size grows from `start` (+1 every `every` rounds) up to 9
//   memorize        — milliseconds the tray stays face-up
//   choices         — number of answer buttons (3–4)
//   trayDecoys      — how many wrong choices are other items that were on the tray
//                     (the rest come from outside the tray, so they never matched)
const DIFFS = {
  easy:   { start: 4, every: 2, max: 9, memorize: 5000, choices: 3, trayDecoys: 0, label: 'Easy' },
  medium: { start: 4, every: 1, max: 9, memorize: 3500, choices: 4, trayDecoys: 1, label: 'Medium' },
  hard:   { start: 5, every: 1, max: 9, memorize: 2000, choices: 4, trayDecoys: 2, label: 'Hard' }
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

const itemCountFor = (cfg, round) => Math.min(cfg.max, cfg.start + Math.floor((round - 1) / cfg.every));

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
function setPhase(phase) {
  state.phase = phase;
  $('#missing-root').setAttribute('data-phase', phase);
  $('#choices').setAttribute('aria-hidden', phase === 'memorize' ? 'true' : 'false');
  $('#tray-stage').classList.toggle('covered', phase === 'choose');
}

// ---------- round building ----------
function buildRound() {
  const s = state, cfg = s.cfg;
  const n = itemCountFor(cfg, s.round);
  s.itemCount = n;
  s.items = shuffleLocal(POOL).slice(0, n);
  s.missingIndex = rnd(n);
  s.missing = s.items[s.missingIndex];
  s.removed = s.items.filter((_, i) => i !== s.missingIndex);

  const inTray = new Set(s.items.map((it) => it.e));
  const outside = shuffleLocal(POOL.filter((it) => !inTray.has(it.e)));
  const trayDecoys = shuffleLocal(s.removed).slice(0, Math.min(cfg.trayDecoys, s.removed.length));
  const poolDecoys = outside.slice(0, cfg.choices - 1 - trayDecoys.length);
  s.options = shuffleLocal([s.missing].concat(trayDecoys, poolDecoys));
  s.answer = s.options.findIndex((it) => it.e === s.missing.e);

  // Tray tiles
  const tray = $('#tray');
  tray.innerHTML = '';
  tray.style.setProperty('--tcols', n === 4 ? '2' : '3');
  tray.setAttribute('aria-label', 'Tray: ' + s.items.map((it) => it.n).join(', ') + '. Remember them!');
  s.tiles = [];
  s.items.forEach((it) => {
    const tile = document.createElement('div');
    tile.className = 'tray-item';
    const span = document.createElement('span');
    span.className = 'tray-emoji';
    span.textContent = it.e;
    tile.appendChild(span);
    tray.appendChild(tile);
    s.tiles.push({ tile, span });
  });

  // Answer buttons
  const wrap = $('#choices');
  wrap.innerHTML = '';
  wrap.style.setProperty('--choice-count', String(s.options.length));
  s.buttons = [];
  s.options.forEach((it, i) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'missing-choice';
    btn.setAttribute('aria-label', 'Choice ' + (i + 1) + ': ' + it.n);
    btn.disabled = true;
    const face = document.createElement('span');
    face.className = 'choice-emoji';
    face.textContent = it.e;
    const key = document.createElement('span');
    key.className = 'choice-key';
    key.textContent = KEYS[i];
    btn.appendChild(face);
    btn.appendChild(key);
    btn.addEventListener('click', () => {
      if (state && state.buttons[i] && state.buttons[i].btn === btn) handlePick(i);
    });
    wrap.appendChild(btn);
    s.buttons.push({ btn, face });
  });

  // Restart the CSS peek-bar drain from full on every round.
  const root = $('#missing-root');
  root.style.setProperty('--mem-ms', cfg.memorize + 'ms');
  root.setAttribute('data-phase', 'idle');
  if (root.offsetWidth !== undefined) void root.offsetWidth;
  setPhase('memorize');
  $('#round-label').textContent = 'Round ' + s.round;
  $('#mode-label').textContent = cfg.label + ' · ' + n + ' items · ' + (cfg.memorize / 1000) + 's peek';
  setFeedback('👀 Memorize the tray — you have ' + (cfg.memorize / 1000) + ' seconds!', '');
  updateHud();
  later(coverTray, cfg.memorize);
}

function coverTray() {
  const s = state;
  if (!s || s.phase !== 'memorize') return;
  setPhase('choose');
  s.buttons.forEach((b) => { b.btn.disabled = false; });
  setFeedback('🧺 The tray is covered and one item is gone. Tap what is missing!', '');
}

function revealTray() {
  const s = state;
  const t = s.tiles[s.missingIndex];
  if (!t) return;
  t.tile.classList.add('gone');
  t.span.textContent = '❓';
  $('#tray').setAttribute('aria-label', 'The missing item was the ' + s.missing.n + '.');
}

// ---------- answering ----------
function handlePick(i) {
  const s = state;
  if (!s || s.phase !== 'choose') return;
  if (i === s.answer) hit(i); else miss(i);
}

function hit(i) {
  const s = state;
  s.solved++;
  s.streak++;
  const pts = 1 + s.streak;
  s.score += pts;
  if (s.score > s.best) { s.best = s.score; saveBest(s.best); }
  s.buttons.forEach((b, j) => { b.btn.disabled = true; if (j === i) b.btn.classList.add('correct'); });
  revealTray();
  setPhase('feedback');
  setFeedback(
    '✅ Yes! The ' + s.missing.n + ' ' + s.missing.e + ' was missing. +' + pts + ' point' + (pts === 1 ? '' : 's') +
      (s.streak > 1 ? ' — streak bonus!' : '!'),
    'good'
  );
  updateHud();
  later(() => {
    if (state === s && s.phase === 'feedback') { s.round++; buildRound(); }
  }, CORRECT_MS);
}

function miss(i) {
  const s = state;
  s.streak = 0;
  s.lives--;
  s.buttons.forEach((b, j) => {
    b.btn.disabled = true;
    if (j === i) b.btn.classList.add('wrong');
    if (j === s.answer) b.btn.classList.add('correct');
  });
  revealTray();
  setPhase('feedback');
  setFeedback(
    'Not quite! The ' + s.missing.n + ' ' + s.missing.e + ' was missing. ' +
      (s.lives > 0 ? 'Hearts left: ' + s.lives + ' — you’ve got this!' : 'Your memory is growing every round!'),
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
  setPhase('over');
  clearTimers();
  updateHud();
  const record = s.score > 0 && s.score > s.bestAtStart;
  showModal(
    '🧺 Wonderful Memory!',
    'You remembered ' + s.solved + ' tray' + (s.solved === 1 ? '' : 's') + ' and scored ' + s.score + ' point' + (s.score === 1 ? '' : 's') + '. ' +
      (record ? 'That is a new best score!' : 'Your best is ' + s.best + '.') +
      ' Your memory is getting stronger — press Play Again!',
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
    diff: key, cfg: DIFFS[key], phase: 'idle', round: 1, solved: 0, streak: 0,
    lives: HEARTS, score: 0, best: readBest(), bestAtStart: 0,
    itemCount: 0, items: [], missingIndex: 0, missing: null, removed: [],
    options: [], answer: 0, tiles: [], buttons: []
  };
  state.bestAtStart = state.best;
  buildRound();
}

// ---------- input ----------
document.addEventListener('keydown', (e) => {
  const s = state;
  if (!s || s.phase !== 'choose') return;
  const tag = e.target && e.target.tagName ? String(e.target.tagName).toUpperCase() : '';
  if (tag === 'SELECT' || tag === 'INPUT' || tag === 'TEXTAREA') return;
  const idx = KEYS.indexOf(e.key);
  if (idx === -1 || idx >= s.buttons.length) return;
  e.preventDefault();
  handlePick(idx);
});

initGameFrame({
  title: "What's Missing",
  emoji: '🧺',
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
