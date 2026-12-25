'use strict';

/* ============================================================
   Treasure Hunt — sweep the beach with a hot/cold detector!
   ============================================================ */

const BEST_KEY = 'best-treasure-hunt';
const DIFFS = {
  easy: { size: 5, treasures: 3, digs: 12, noise: false },
  medium: { size: 6, treasures: 3, digs: 10, noise: false },
  hard: { size: 7, treasures: 4, digs: 8, noise: true }
};
const WORDS = ['icy', 'cool', 'warm', 'hot', 'blazing'];
// Dug squares mostly show plain sand; occasionally seaweed or a little crab.
const REVEAL_TABLE = ['', '', '', '', '🕸️', '🦀'];
const EMPTY_LINES = [
  'Just sand and shells — keep sweeping!',
  'Nothing here yet — follow the beeps!',
  'A little crab scuttles away. No treasure here!',
  'Only smooth sand in this hole. Try again!'
];
const DEFAULT_MSG = 'Sweep with the arrows or WASD, then press DIG when the signal is hot!';

let state = null;
let best = null;
let msgTimer = null;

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
  clearTimeout(msgTimer);
  $('#message').textContent = text;
  msgTimer = setTimeout(() => {
    msgTimer = null;
    if (state && !state.over) $('#message').textContent = DEFAULT_MSG;
  }, 4000);
}

function updateStats() {
  $('#found').textContent = state.found + ' / ' + state.total;
  $('#digs').textContent = String(state.digsLeft);
  $('#score').textContent = String(state.score);
  $('#best').textContent = best === null ? '—' : String(best);
}

// ---------- set-up ----------
function makeCells(size, total) {
  const cells = [];
  for (let i = 0; i < size * size; i++) {
    cells.push({
      r: Math.floor(i / size),
      c: i % size,
      treasure: false,
      dug: false,
      found: false,
      reveal: '',
      noise: 0
    });
  }
  // Bury the treasures anywhere except the starting corner.
  const start = 0;
  const spots = shuffle(cells.map((_, i) => i).filter((i) => i !== start)).slice(0, total);
  spots.forEach((i) => { cells[i].treasure = true; });
  return cells;
}

function buildBoard() {
  const wrap = $('#board');
  wrap.innerHTML = '';
  wrap.style.setProperty('--cols', String(state.size));
  state.els = [];
  state.cells.forEach((cell, i) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cell';
    btn.addEventListener('click', () => clickCell(i));
    wrap.appendChild(btn);
    state.els.push(btn);
  });
}

function paint() {
  state.cells.forEach((cell, i) => {
    const el = state.els[i];
    const here = cell.r === state.row && cell.c === state.col;
    let glyph = '';
    let label = 'Sand';
    if (cell.found) {
      glyph = '💰';
      label = 'Treasure';
    } else if (cell.dug) {
      glyph = cell.reveal;
      label = cell.reveal === '🦀' ? 'Dug sand, crab'
        : cell.reveal === '🕸️' ? 'Dug sand, seaweed' : 'Dug sand, empty';
    }
    el.textContent = glyph;
    el.className = 'cell' + (cell.dug ? ' dug' : '') + (cell.found ? ' found' : '') + (here ? ' cursor' : '');
    el.setAttribute('aria-label', (here ? 'Detective here. ' : '') + label
      + ', row ' + (cell.r + 1) + ', column ' + (cell.c + 1));
  });
}

// ---------- detector readout ----------
function signalLevel() {
  let nearest = Infinity;
  for (const cell of state.cells) {
    if (cell.treasure && !cell.found) {
      const d = Math.abs(cell.r - state.row) + Math.abs(cell.c - state.col);
      if (d < nearest) nearest = d;
    }
  }
  if (nearest === Infinity) return 4; // every treasure is found: blazing!
  let bars = nearest <= 1 ? 4 : nearest === 2 ? 3 : nearest === 3 ? 2 : nearest === 4 ? 1 : 0;
  if (state.noise) {
    // Hard mode: every empty hole adds a little nudge of -1, 0 or +1,
    // and the total jiggle is capped at one bar either way.
    let nudge = 0;
    for (const cell of state.cells) {
      if (cell.dug && !cell.treasure) nudge += cell.noise;
    }
    bars = Math.max(0, Math.min(4, bars + Math.max(-1, Math.min(1, nudge))));
  }
  return bars;
}

function updateSignal() {
  const level = signalLevel();
  const word = WORDS[level];
  const detector = $('#detector');
  detector.setAttribute('data-level', String(level));
  detector.setAttribute('aria-label', 'Detector: ' + level + ' of 4 bars, ' + word);
  $('#signal-bars').setAttribute('data-level', String(level));
  $('#signal-word').textContent = word;
  $('#signal-num').textContent = level + '/4';
}

// ---------- moving the detective ----------
function moveCursor(r, c) {
  if (!state || state.over) return;
  if (r < 0 || c < 0 || r >= state.size || c >= state.size) {
    setMessage('That is the edge of the beach — try another way!');
    return;
  }
  if (r === state.row && c === state.col) return;
  state.row = r;
  state.col = c;
  updateSignal();
  paint();
}

function clickCell(i) {
  if (!state || state.over) return;
  const cell = state.cells[i];
  const dist = Math.abs(cell.r - state.row) + Math.abs(cell.c - state.col);
  if (dist === 0) {
    setMessage('You are here! Press DIG (or Space) to dig this square.');
    pulse(state.els[i], 'nudge');
  } else if (dist === 1) {
    moveCursor(cell.r, cell.c);
  } else {
    setMessage('Move one square at a time — tap a square next to the detective.');
    pulse(state.els[i], 'nudge');
  }
}

// ---------- digging ----------
function dig() {
  if (!state || state.over) return;
  const idx = state.row * state.size + state.col;
  const cell = state.cells[idx];
  const el = state.els[idx];
  if (cell.dug) {
    setMessage(cell.found ? 'You already dug up the treasure here! 💰'
      : 'Already dug here! Move to a fresh square.');
    pulse(el, 'nudge');
    return;
  }

  state.digsLeft--;
  cell.dug = true;
  if (cell.treasure) {
    cell.found = true;
    state.found++;
    state.score += 10;
    setMessage('Treasure found! 💰 ' + state.found + ' of ' + state.total + ' dug up!');
  } else {
    cell.reveal = pick(REVEAL_TABLE);
    cell.noise = state.noise ? randInt(-1, 1) : 0;
    setMessage(pick(EMPTY_LINES));
  }

  updateSignal();
  updateStats();
  paint();
  pulse(el, 'pop');

  if (state.found === state.total) {
    win();
  } else if (state.digsLeft <= 0) {
    lose();
  } else if (cell.treasure) {
    burstConfetti();
  }
}

function win() {
  state.over = true;
  const spare = state.digsLeft;
  state.score += spare * 5; // bonus points for every dig saved
  const previousBest = best;
  if (best === null || state.score > best) {
    best = state.score;
    saveBest(best);
  }
  $('#dig-btn').disabled = true;
  updateSignal();
  updateStats();
  burstConfetti();
  const record = previousBest === null || state.score > previousBest;
  showModal(
    '🏆 Treasure Hunter!',
    'You dug up all ' + state.total + ' treasures with ' + spare + ' dig' + (spare === 1 ? '' : 's')
      + ' to spare, and saved 5 bonus points for each one! Final score: ' + state.score
      + (record ? ' — a brand-new best!' : '. Your best is ' + best + '.'),
    'Play Again',
    () => init(state.diff)
  );
}

function lose() {
  state.over = true;
  $('#dig-btn').disabled = true;
  updateSignal();
  showModal(
    '😅 Out of Digs!',
    'You found ' + state.found + ' of ' + state.total + ' treasures before your digs ran out, and scored '
      + state.score + ' points. Every sweep makes you a sharper treasure hunter — grab your detector and try again!',
    'Try Again',
    () => init(state.diff)
  );
}

// ---------- keyboard controls ----------
function onKey(e) {
  if (!state || state.over) return;
  const tag = e.target && e.target.tagName ? e.target.tagName : '';
  if (tag === 'SELECT' || tag === 'INPUT' || tag === 'TEXTAREA') return;
  const key = String(e.key || '').toLowerCase();
  const steps = {
    arrowup: [-1, 0], w: [-1, 0],
    arrowdown: [1, 0], s: [1, 0],
    arrowleft: [0, -1], a: [0, -1],
    arrowright: [0, 1], d: [0, 1]
  };
  if (steps[key]) {
    e.preventDefault();
    moveCursor(state.row + steps[key][0], state.col + steps[key][1]);
  } else if (key === ' ' || key === 'spacebar') {
    // Leave Space alone for other buttons (restart, modal) and links.
    if (tag === 'BUTTON' && e.target.id !== 'dig-btn') return;
    if (tag === 'A') return;
    e.preventDefault();
    dig();
  }
}

// ---------- start / restart ----------
function init(diff) {
  clearTimeout(msgTimer);
  msgTimer = null;
  hideModal();

  const key = DIFFS[diff] ? diff : 'easy';
  const cfg = DIFFS[key];
  state = {
    diff: key,
    size: cfg.size,
    total: cfg.treasures,
    noise: cfg.noise,
    cells: makeCells(cfg.size, cfg.treasures),
    els: [],
    row: 0,
    col: 0,
    digsLeft: cfg.digs,
    found: 0,
    score: 0,
    over: false
  };
  best = readBest();
  $('#dig-btn').disabled = false;
  $('#board').className = 'hunt-board';
  buildBoard();
  paint();
  updateSignal();
  updateStats();
  setMessage(cfg.noise
    ? 'Hard mode: crabs and seaweed can jiggle the signal by ±1 bar!'
    : DEFAULT_MSG);
}

$('#dig-btn').addEventListener('click', dig);
document.addEventListener('keydown', onKey);

initGameFrame({
  title: 'Treasure Hunt',
  emoji: '🗺️',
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
