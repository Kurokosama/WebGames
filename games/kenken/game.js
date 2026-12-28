/* KenKen — Latin-square math cages */
'use strict';

const DIFFS = {
  easy:   { size: 4, maxCage: 3, label: 'Easy · 4×4' },
  medium: { size: 5, maxCage: 4, label: 'Medium · 5×5' },
  hard:   { size: 6, maxCage: 4, label: 'Hard · 6×6' }
};
const BEST_KEY = 'best-kenken';
const TINTS = 8;

let state = null;

/* ---------- best times ---------- */
function readBest() {
  try {
    const raw = JSON.parse(localStorage.getItem(BEST_KEY) || '{}');
    return raw && typeof raw === 'object' ? raw : {};
  } catch (e) {
    return {};
  }
}

function bestFor(diff) {
  const all = readBest();
  return Number.isFinite(all[diff]) && all[diff] > 0 ? all[diff] : null;
}

function saveBest(diff, seconds) {
  const all = readBest();
  if (!all[diff] || seconds < all[diff]) {
    all[diff] = seconds;
    try { localStorage.setItem(BEST_KEY, JSON.stringify(all)); } catch (e) { /* ignore */ }
  }
}

function formatTime(sec) {
  const m = Math.floor(sec / 60);
  const s = sec - m * 60;
  return m > 0 ? m + 'm ' + s.toFixed(1) + 's' : s.toFixed(1) + 's';
}

/* ---------- generation ---------- */
function makeLatin(size) {
  const digits = shuffle(Array.from({ length: size }, (_, i) => i + 1));
  const rows = shuffle(Array.from({ length: size }, (_, i) => i));
  const cols = shuffle(Array.from({ length: size }, (_, i) => i));
  return rows.map((r) => cols.map((c) => digits[(r + c) % size]));
}

function neighbors(index, size) {
  const r = Math.floor(index / size);
  const c = index % size;
  const out = [];
  if (r > 0) out.push(index - size);
  if (r < size - 1) out.push(index + size);
  if (c > 0) out.push(index - 1);
  if (c < size - 1) out.push(index + 1);
  return out;
}

function cageClue(cells, op, solution) {
  const vals = cells.map((i) => solution[i]);
  if (op === '+') return vals.reduce((a, b) => a + b, 0);
  if (op === '*') return vals.reduce((a, b) => a * b, 1);
  const hi = Math.max.apply(null, vals);
  const lo = Math.min.apply(null, vals);
  return op === '-' ? hi - lo : hi / lo;
}

function pickCageOp(cells, solution, size) {
  const vals = cells.map((i) => solution[i]);
  const hi = Math.max.apply(null, vals);
  const lo = Math.min.apply(null, vals);
  const options = ['+', '*'];
  if (cells.length === 2) {
    if (hi - lo >= 1) options.push('-');
    if (hi % lo === 0 && hi / lo > 1) options.push('/');
  }
  const sum = vals.reduce((a, b) => a + b, 0);
  const prod = vals.reduce((a, b) => a * b, 1);
  const limit = size <= 4 ? 80 : 110;
  const usable = options.filter((op) => (op === '+' ? sum <= limit : op === '*' ? prod <= limit : true));
  const op = pick(usable.length ? usable : options);
  return { op, clue: cageClue(cells, op, solution) };
}

function buildCages(solution, size, maxCage) {
  const total = size * size;
  const owner = new Array(total).fill(-1);
  const cages = [];
  const order = shuffle(Array.from({ length: total }, (_, i) => i));

  for (const seed of order) {
    if (owner[seed] !== -1) continue;
    const id = cages.length;
    const cells = [seed];
    owner[seed] = id;
    const want = randInt(2, maxCage);
    while (cells.length < want) {
      const frontier = [];
      for (const cell of cells) {
        for (const n of neighbors(cell, size)) {
          if (owner[n] === -1 && frontier.indexOf(n) === -1) frontier.push(n);
        }
      }
      if (!frontier.length) break;
      const next = pick(frontier);
      owner[next] = id;
      cells.push(next);
    }
    cages.push({ cells: cells.slice() });
  }

  // Absorb any leftover single-cell cage into a neighbouring cage.
  for (let i = 0; i < cages.length; i++) {
    if (cages[i].cells.length > 1) continue;
    const cell = cages[i].cells[0];
    const around = neighbors(cell, size);
    let target = -1;
    for (const n of around) {
      const other = owner[n];
      if (other === i || other < 0 || !cages[other]) continue;
      if (target === -1 || cages[other].cells.length < cages[target].cells.length) target = other;
    }
    if (target === -1) continue;
    cages[target].cells.push(cell);
    owner[cell] = target;
    cages.splice(i, 1);
    i--;
  }

  cages.forEach((cage, id) => cage.cells.forEach((cell) => { owner[cell] = id; }));

  return cages.map((cage, id) => {
    const cells = cage.cells;
    const anchor = Math.min.apply(null, cells);
    const info = pickCageOp(cells, solution, size);
    return { cells, anchor, op: info.op, clue: info.clue, tint: id % TINTS };
  });
}

/* ---------- rendering ---------- */
function cellLabel(i) {
  const cage = state.cageOwner[i];
  const opName = { '+': 'plus', '-': 'minus', '*': 'times', '/': 'divided by' }[state.cages[cage].op];
  const clue = state.cages[cage].anchor === i ? `, cage clue ${state.cages[cage].clue} ${opName}` : '';
  const v = state.grid[i];
  return `Row ${Math.floor(i / state.size) + 1}, column ${(i % state.size) + 1}${clue}, ${v ? 'value ' + v : 'empty'}`;
}

function buildBoard() {
  const board = $('#board');
  board.innerHTML = '';
  board.style.setProperty('--size', state.size);
  state.cellEls = [];
  for (let i = 0; i < state.size * state.size; i++) {
    const cage = state.cageOwner[i];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'kk-cell tint-' + cage.tint;
    btn.dataset.index = String(i);
    btn.setAttribute('role', 'gridcell');
    btn.setAttribute('aria-label', cellLabel(i));
    if (state.cages[cage].anchor === i) {
      const clue = document.createElement('span');
      clue.className = 'kk-clue';
      const symbol = { '+': '+', '-': '−', '*': '×', '/': '÷' }[state.cages[cage].op];
      clue.textContent = state.cages[cage].clue + symbol;
      btn.appendChild(clue);
    }
    const val = document.createElement('span');
    val.className = 'kk-val';
    btn.appendChild(val);
    btn.addEventListener('click', () => selectCell(i));
    board.appendChild(btn);
    state.cellEls.push(btn);
  }
}

function buildPad() {
  const pad = $('#numpad');
  pad.innerHTML = '';
  for (let n = 1; n <= state.size; n++) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'kk-key';
    btn.textContent = String(n);
    btn.setAttribute('aria-label', 'Enter ' + n);
    btn.addEventListener('click', () => enterValue(n));
    pad.appendChild(btn);
  }
  const hint = document.createElement('button');
  hint.type = 'button';
  hint.className = 'kk-key kk-hint';
  hint.textContent = '💡';
  hint.title = 'Reveal one square';
  hint.addEventListener('click', useHint);
  pad.appendChild(hint);
  const clear = document.createElement('button');
  clear.type = 'button';
  clear.className = 'kk-key kk-clear';
  clear.textContent = '⌫';
  clear.setAttribute('aria-label', 'Clear square');
  clear.addEventListener('click', () => enterValue(0));
  pad.appendChild(clear);
}

function duplicates() {
  const { size, grid } = state;
  const bad = new Set();
  const rows = new Map();
  const cols = new Map();
  for (let r = 0; r < size; r++) {
    rows.clear();
    cols.clear();
    for (let c = 0; c < size; c++) {
      const rv = grid[r * size + c];
      if (rv) {
        if (rows.has(rv)) { bad.add(r * size + c); bad.add(rows.get(rv)); } else rows.set(rv, r * size + c);
      }
      const cv = grid[c * size + r];
      if (cv) {
        if (cols.has(cv)) { bad.add(c * size + r); bad.add(cols.get(cv)); } else cols.set(cv, c * size + r);
      }
    }
  }
  return bad;
}

function paint() {
  if (!state) return;
  const dup = duplicates();
  state.cellEls.forEach((btn, i) => {
    const v = state.grid[i];
    btn.querySelector('.kk-val').textContent = v ? String(v) : '';
    btn.setAttribute('aria-label', cellLabel(i));
    btn.classList.toggle('filled', !!v);
    btn.classList.toggle('selected', i === state.selected);
    btn.classList.toggle('peer', i !== state.selected && (
      Math.floor(i / state.size) === Math.floor(state.selected / state.size) ||
      i % state.size === state.selected % state.size
    ));
    btn.classList.toggle('dup', dup.has(i));
    btn.classList.toggle('hinted', state.hinted.has(i));
    btn.classList.remove('bad');
  });
}

/* ---------- interaction ---------- */
function selectCell(index) {
  state.selected = index;
  paint();
}

function selectStep(dr, dc) {
  const size = state.size;
  const r = Math.floor(state.selected / size);
  const c = state.selected % size;
  const nr = (r + dr + size) % size;
  const nc = (c + dc + size) % size;
  selectCell(nr * size + nc);
}

function enterValue(value) {
  if (!state || state.locked) return;
  state.grid[state.selected] = value;
  state.hinted.delete(state.selected);
  paint();
  if (state.grid.every((v) => v > 0)) checkSolution();
}

function useHint() {
  if (!state || state.locked) return;
  let target = -1;
  if (state.grid[state.selected] === 0) target = state.selected;
  if (target === -1) {
    const empties = state.grid.map((v, i) => (v === 0 ? i : -1)).filter((i) => i >= 0);
    if (!empties.length) return;
    target = pick(empties);
  }
  state.grid[target] = state.solution[target];
  state.hinted.add(target);
  state.hints += 1;
  state.selected = target;
  updateStats();
  paint();
  if (state.grid.every((v) => v > 0)) checkSolution();
}

/* ---------- rules ---------- */
function cageSatisfied(cage, grid) {
  const vals = cage.cells.map((i) => grid[i]);
  if (vals.some((v) => !v)) return false;
  const hi = Math.max.apply(null, vals);
  const lo = Math.min.apply(null, vals);
  if (cage.op === '+') return vals.reduce((a, b) => a + b, 0) === cage.clue;
  if (cage.op === '*') return vals.reduce((a, b) => a * b, 1) === cage.clue;
  if (cage.op === '-') return hi - lo === cage.clue;
  return hi / lo === cage.clue;
}

function latinOk(grid, size) {
  for (let r = 0; r < size; r++) {
    const seen = new Set();
    for (let c = 0; c < size; c++) {
      const v = grid[r * size + c];
      if (!v || seen.has(v)) return false;
      seen.add(v);
    }
  }
  for (let c = 0; c < size; c++) {
    const seen = new Set();
    for (let r = 0; r < size; r++) {
      const v = grid[r * size + c];
      if (!v || seen.has(v)) return false;
      seen.add(v);
    }
  }
  return true;
}

function checkSolution() {
  const ok = latinOk(state.grid, state.size) && state.cages.every((cage) => cageSatisfied(cage, state.grid));
  if (ok) {
    win();
    return;
  }
  const bad = duplicates();
  state.cages.forEach((cage) => {
    if (!cageSatisfied(cage, state.grid)) cage.cells.forEach((i) => bad.add(i));
  });
  bad.forEach((i) => state.cellEls[i] && state.cellEls[i].classList.add('bad'));
  const info = $('#run-info');
  if (info) info.textContent = '🤔 Not quite yet — the glowing red squares break a row, a column or a cage clue. Keep going!';
  setTimeout(() => { if (state) paint(); }, 1100);
}

function win() {
  state.locked = true;
  clearInterval(state.timer);
  const seconds = Math.max(0.1, (Date.now() - state.startTime) / 1000);
  state.seconds = seconds;
  const best = bestFor(state.diff);
  let bestLine;
  if (state.hints === 0) {
    saveBest(state.diff, seconds);
    bestLine = !best || seconds < best ? '🏆 New best time!' : 'Your best is ' + formatTime(best) + '.';
  } else {
    bestLine = 'You used ' + state.hints + ' hint' + (state.hints === 1 ? '' : 's') + ' — best times need a hint-free solve.';
  }
  updateStats();
  const info = $('#run-info');
  if (info) info.textContent = '🎉 Perfect! Every cage adds up.';
  burstConfetti();
  showModal('🎉 Puzzle Solved!', 'You solved the ' + state.size + '×' + state.size + ' grid in ' + formatTime(seconds) + '. ' + bestLine, 'Play Again', () => newPuzzle(state.diff));
}

/* ---------- stats / timer ---------- */
function updateStats() {
  if (!state) return;
  const best = bestFor(state.diff);
  $('#time').textContent = formatTime(state.seconds);
  $('#best').textContent = best ? formatTime(best) : '—';
  $('#hints').textContent = String(state.hints);
}

function tick() {
  if (!state || state.locked) return;
  state.seconds = (Date.now() - state.startTime) / 1000;
  $('#time').textContent = formatTime(state.seconds);
}

/* ---------- lifecycle ---------- */
function newPuzzle(diff) {
  if (state && state.timer) clearInterval(state.timer);
  const cfg = DIFFS[diff] || DIFFS.easy;
  const solutionRows = makeLatin(cfg.size);
  const solution = [];
  solutionRows.forEach((row) => row.forEach((v) => solution.push(v)));
  const cages = buildCages(solution, cfg.size, cfg.maxCage);
  const cageOwner = new Array(cfg.size * cfg.size).fill(0);
  cages.forEach((cage, id) => cage.cells.forEach((cell) => { cageOwner[cell] = id; }));

  state = {
    diff,
    size: cfg.size,
    solution,
    cages,
    cageOwner,
    grid: new Array(cfg.size * cfg.size).fill(0),
    selected: 0,
    seconds: 0,
    hints: 0,
    hinted: new Set(),
    startTime: Date.now(),
    timer: null,
    locked: false,
    cellEls: []
  };

  buildBoard();
  buildPad();
  paint();
  updateStats();
  const info = $('#run-info');
  if (info) {
    const op = state.cages.map((c) => c.op);
    info.textContent = 'Tap a square, then pick a number. ' + state.cages.length + ' cages: ' +
      ['+', '-', '*', '/'].filter((o) => op.indexOf(o) >= 0).map((o) => o).join(' ') + ' clues included.';
  }
  state.timer = setInterval(tick, 200);
}

document.addEventListener('keydown', (e) => {
  if (!state || state.locked) return;
  if (e.key >= '1' && e.key <= String(state.size)) {
    enterValue(Number(e.key));
    e.preventDefault();
  } else if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') {
    enterValue(0);
    e.preventDefault();
  } else if (e.key === 'ArrowUp') { selectStep(-1, 0); e.preventDefault(); }
  else if (e.key === 'ArrowDown') { selectStep(1, 0); e.preventDefault(); }
  else if (e.key === 'ArrowLeft') { selectStep(0, -1); e.preventDefault(); }
  else if (e.key === 'ArrowRight') { selectStep(0, 1); e.preventDefault(); }
});

initGameFrame({
  title: 'KenKen',
  emoji: '🧮',
  difficulties: [
    { value: 'easy', label: DIFFS.easy.label },
    { value: 'medium', label: DIFFS.medium.label },
    { value: 'hard', label: DIFFS.hard.label }
  ],
  defaultDifficulty: 'easy',
  onDifficulty: (d) => newPuzzle(d),
  onRestart: () => newPuzzle(state.diff)
});

newPuzzle('easy');
