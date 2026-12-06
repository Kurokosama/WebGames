'use strict';

const BEST_KEY = 'best-futoshiki';

// Difficulty genuinely changes the game: bigger grids need far more thinking.
const DIFFS = {
  easy: { size: 3, signs: 4, extraCap: 4 },
  medium: { size: 4, signs: 6, extraCap: 6 },
  hard: { size: 5, signs: 8, extraCap: 8 }
};

let state = null;
let tickTimer = null;
const timeouts = new Set();

function later(ms, fn) {
  const id = setTimeout(() => { timeouts.delete(id); fn(); }, ms);
  timeouts.add(id);
}

function clearAllTimers() {
  clearInterval(tickTimer);
  tickTimer = null;
  timeouts.forEach(clearTimeout);
  timeouts.clear();
}

function readBest() {
  const n = parseFloat(localStorage.getItem(BEST_KEY));
  return Number.isFinite(n) && n > 0 ? n : null;
}

function fmt(sec) {
  return sec.toFixed(1) + 's';
}

function gcd(a, b) {
  while (b) { const t = b; b = a % b; a = t; }
  return a;
}

// ---------- Puzzle generation ----------
// A solved Latin square: pick a random base row, then each row is that row
// shifted by a coprime step, so every row and column holds digits 1..N once.
function randomLatin(n) {
  const base = shuffle(Array.from({ length: n }, (_, i) => i + 1));
  const step = pick(Array.from({ length: n }, (_, i) => i).filter((s) => s > 0 && gcd(n, s) === 1));
  const grid = new Array(n * n);
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) grid[r * n + c] = base[(c + r * step) % n];
  }
  return grid;
}

function adjacentPairs(n) {
  const pairs = [];
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const i = r * n + c;
      if (c + 1 < n) pairs.push([i, i + 1]);
      if (r + 1 < n) pairs.push([i, i + n]);
    }
  }
  return pairs;
}

// Backtracking solver: counts solutions up to `limit`. Constraints derived
// from the generated solution are always satisfiable, so count >= 1 is
// guaranteed; finding exactly one proves the puzzle is solvable and unique.
function countSolutions(n, constraints, limit) {
  const grid = new Array(n * n).fill(0);

  function inequalityOk(i, v) {
    for (const c of constraints) {
      if (c.a === i && grid[c.b] && !(v < grid[c.b])) return false;
      if (c.b === i && grid[c.a] && !(grid[c.a] < v)) return false;
    }
    return true;
  }

  function rowColOk(i, v) {
    const r = Math.floor(i / n);
    const c = i % n;
    for (let k = 0; k < n; k++) {
      if (r * n + k !== i && grid[r * n + k] === v) return false;
      if (k * n + c !== i && grid[k * n + c] === v) return false;
    }
    return true;
  }

  let count = 0;
  (function solve(pos) {
    if (count >= limit) return true;
    if (pos === n * n) { count++; return count >= limit; }
    for (let v = 1; v <= n; v++) {
      if (rowColOk(pos, v) && inequalityOk(pos, v)) {
        grid[pos] = v;
        if (solve(pos + 1)) { grid[pos] = 0; return true; }
        grid[pos] = 0;
      }
    }
    return false;
  })(0);
  return count;
}

function generatePuzzle(n, target, extraCap) {
  let fallback = null;
  for (let attempt = 0; attempt < 60; attempt++) {
    const solution = randomLatin(n);
    const pairs = shuffle(adjacentPairs(n));
    const make = ([a, b]) => ({ a, b, lt: solution[a] < solution[b] });
    const constraints = pairs.slice(0, target).map(make);
    if (!fallback) fallback = { solution, constraints };
    if (countSolutions(n, constraints, 2) === 1) return { solution, constraints };
    for (const pair of pairs.slice(target, target + extraCap)) {
      constraints.push(make(pair));
      if (countSolutions(n, constraints, 2) === 1) return { solution, constraints };
    }
  }
  return fallback; // solvable by construction — its own solution satisfies every sign
}

// ---------- DOM ----------
// The board is a (2N-1) x (2N-1) grid: cells sit on even coordinates and
// inequality signs live in the gaps between neighbouring cells.
function buildBoard(n) {
  const wrap = $('#board');
  wrap.innerHTML = '';
  wrap.style.gridTemplateColumns = 'repeat(' + (2 * n - 1) + ', auto)';

  for (let gr = 0; gr < 2 * n - 1; gr++) {
    for (let gc = 0; gc < 2 * n - 1; gc++) {
      if (gr % 2 === 0 && gc % 2 === 0) {
        const index = (gr / 2) * n + (gc / 2);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'fs-cell';
        btn.dataset.index = String(index);
        btn.addEventListener('click', () => selectCell(index));
        wrap.appendChild(btn);
      } else if (gr % 2 === 1 && gc % 2 === 1) {
        const slot = document.createElement('div');
        slot.className = 'fs-corner';
        wrap.appendChild(slot);
      } else {
        const slot = document.createElement('div');
        slot.className = 'fs-sign';
        slot.setAttribute('aria-hidden', 'true');
        const a = gr % 2 === 0 ? (gr / 2) * n + ((gc - 1) / 2) : ((gr - 1) / 2) * n + (gc / 2);
        const b = gr % 2 === 0 ? (gr / 2) * n + ((gc + 1) / 2) : ((gr + 1) / 2) * n + (gc / 2);
        slot.dataset.a = String(a);
        slot.dataset.b = String(b);
        wrap.appendChild(slot);
      }
    }
  }
}

function buildPad(n) {
  const pad = $('#pad');
  pad.innerHTML = '';
  for (let v = 1; v <= n; v++) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pad-btn';
    btn.textContent = String(v);
    btn.addEventListener('click', () => enterDigit(v));
    pad.appendChild(btn);
  }
  const clear = document.createElement('button');
  clear.type = 'button';
  clear.className = 'pad-btn pad-clear';
  clear.textContent = '⌫';
  clear.setAttribute('aria-label', 'Clear the selected square');
  clear.addEventListener('click', clearSelected);
  pad.appendChild(clear);
}

function signAngle(slot, smallerIndex) {
  const a = Number(slot.dataset.a);
  const b = Number(slot.dataset.b);
  const target = smallerIndex;
  const from = target === a ? b : a; // sign slot sits between a and b
  const n = state.size;
  const dr = Math.floor(target / n) - Math.floor(from / n);
  const dc = target % n - from % n;
  // '<' points left; CSS rotate() turns it clockwise: left=0, up=90, right=180, down=270.
  if (dc === -1) return 0;
  if (dc === 1) return 180;
  if (dr === -1) return 90;
  return 270;
}

function cellIsBad(index) {
  const n = state.size;
  const v = state.grid[index];
  if (!v) return false;
  const r = Math.floor(index / n);
  const c = index % n;
  for (let k = 0; k < n; k++) {
    if (r * n + k !== index && state.grid[r * n + k] === v) return true;
    if (k * n + c !== index && state.grid[k * n + c] === v) return true;
  }
  // con.lt means value[a] < value[b]; the direction must be respected.
  for (const con of state.constraints) {
    if (con.a === index && state.grid[con.b]) {
      const happy = con.lt ? v < state.grid[con.b] : v > state.grid[con.b];
      if (!happy) return true;
    }
    if (con.b === index && state.grid[con.a]) {
      const happy = con.lt ? state.grid[con.a] < v : state.grid[con.a] > v;
      if (!happy) return true;
    }
  }
  return false;
}

function paint() {
  const n = state.size;
  $$('#board .fs-cell').forEach((btn) => {
    const i = Number(btn.dataset.index);
    const v = state.grid[i];
    btn.textContent = v ? String(v) : '';
    btn.classList.toggle('selected', i === state.selected);
    btn.classList.toggle('bad', Boolean(v) && cellIsBad(i));
    btn.setAttribute('aria-label', 'Square ' + (Math.floor(i / n) + 1) + '-' + (i % n + 1) + (v ? ' digit ' + v : ' empty'));
  });
  $$('#board .fs-sign').forEach((slot) => {
    const a = Number(slot.dataset.a);
    const b = Number(slot.dataset.b);
    const con = state.constraints.find((c) => c.a === a && c.b === b);
    if (!con) return;
    const smaller = con.lt ? a : b;
    const glyph = document.createElement('span');
    glyph.className = 'glyph';
    glyph.textContent = '<';
    glyph.style.transform = 'rotate(' + signAngle(slot, smaller) + 'deg)';
    slot.innerHTML = '';
    slot.appendChild(glyph);
    if (state.grid[a] && state.grid[b]) {
      const happy = con.lt ? state.grid[a] < state.grid[b] : state.grid[b] < state.grid[a];
      slot.classList.toggle('ok', happy);
      slot.classList.toggle('bad', !happy);
    } else {
      slot.classList.remove('ok', 'bad');
    }
  });
}

function updateStats() {
  const total = state.size * state.size;
  const filled = state.grid.filter(Boolean).length;
  $('#filled').textContent = filled;
  $('#cell-total').textContent = total;
  $('#time').textContent = fmt(state.elapsed);
  const best = readBest();
  $('#best').textContent = best === null ? '—' : fmt(best);
}

function scheduleTick() {
  clearInterval(tickTimer);
  if (!state || state.over) return;
  tickTimer = setInterval(() => {
    if (!state || state.over) return;
    state.elapsed += 0.1;
    $('#time').textContent = fmt(state.elapsed);
  }, 100);
}

function selectCell(index) {
  if (!state || state.over) return;
  state.selected = index;
  paint();
}

function enterDigit(v) {
  if (!state || state.over) return;
  if (state.selected < 0) state.selected = state.grid.findIndex((x) => !x);
  if (state.selected < 0) return;

  state.grid[state.selected] = v;
  if (!state.started) {
    state.started = true;
    state.elapsed = 0;
    scheduleTick();
  }

  const btn = $$('#board .fs-cell')[state.selected];
  btn.classList.add('pop');
  later(320, () => btn.classList.remove('pop'));

  paint();
  updateStats();
  if (checkWin()) win();
}

function clearSelected() {
  if (!state || state.over || state.selected < 0) return;
  state.grid[state.selected] = 0;
  paint();
  updateStats();
}

function checkWin() {
  const n = state.size;
  if (state.grid.some((v) => !v)) return false;
  for (let i = 0; i < n * n; i++) {
    if (cellIsBad(i)) return false;
  }
  return true;
}

function win() {
  state.over = true;
  clearAllTimers();

  const previous = readBest();
  const isRecord = previous === null || state.elapsed < previous;
  if (isRecord) localStorage.setItem(BEST_KEY, String(state.elapsed));

  $('#board').classList.add('won');
  burstConfetti();

  const text = isRecord
    ? 'Every row, column and inequality is happy in ' + fmt(state.elapsed) + ' — a new record!'
    : 'Every row, column and inequality is happy in ' + fmt(state.elapsed) + '. Your best is still ' + fmt(previous) + '.';

  showModal('🎉 You Win!', text, 'Play Again', () => init(state.diff));
}

// Keyboard: digits fill the selected square, arrows move, Backspace clears.
document.addEventListener('keydown', (e) => {
  if (!state || state.over || e.ctrlKey || e.metaKey || e.altKey) return;
  const n = state.size;
  if (/^[1-9]$/.test(e.key)) {
    const v = Number(e.key);
    if (v <= n) {
      enterDigit(v);
      e.preventDefault();
    }
  } else if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') {
    clearSelected();
    e.preventDefault();
  } else if (e.key.startsWith('Arrow') && state.selected >= 0) {
    const r = Math.floor(state.selected / n);
    const c = state.selected % n;
    const dr = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
    const dc = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
    const nr = Math.min(n - 1, Math.max(0, r + dr));
    const nc = Math.min(n - 1, Math.max(0, c + dc));
    selectCell(nr * n + nc);
    e.preventDefault();
  }
});

function init(diff) {
  clearAllTimers();

  const cfg = DIFFS[diff] || DIFFS.easy;
  const puzzle = generatePuzzle(cfg.size, cfg.signs, cfg.extraCap);
  state = {
    diff,
    size: cfg.size,
    constraints: puzzle.constraints,
    grid: new Array(cfg.size * cfg.size).fill(0),
    selected: 0,
    elapsed: 0,
    started: false,
    over: false
  };

  hideModal();
  $('#board').classList.remove('won');
  buildBoard(cfg.size);
  buildPad(cfg.size);
  paint();
  updateStats();
}

initGameFrame({
  title: 'Futoshiki',
  emoji: '🔢',
  difficulties: [
    { value: 'easy', label: 'Easy' },
    { value: 'medium', label: 'Medium' },
    { value: 'hard', label: 'Hard' }
  ],
  defaultDifficulty: 'easy',
  onDifficulty: (d) => init(d),
  onRestart: () => init(state.diff)
});

init('easy');
