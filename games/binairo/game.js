'use strict';

let state = null;

/* ============================================================
   Binairo — blue and white circles with no three alike in line
   ============================================================ */
const BEST_KEY = 'best-binairo';
const DIFF_LABELS = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
const DIFFS = {
  easy:   { rows: 4, cols: 4, keep: 8,  live: true },  // 4×4, 8 of 16 clues (50%), live rule highlights
  medium: { rows: 6, cols: 6, keep: 14, live: true },  // 6×6, 14 of 36 clues (39%), live rule highlights
  hard:   { rows: 6, cols: 6, keep: 9,  live: false }  // 6×6, 9 of 36 clues (25%), Check reveals mistakes
};

// ---------- one tracked timer helper: every timeout in this file goes through here ----------
const clock = { gen: 0, pending: new Set() };

function clearTimers() {
  clock.gen++;
  clock.pending.forEach((id) => clearTimeout(id));
  clock.pending.clear();
}

function later(fn, ms) {
  const gen = clock.gen;
  const id = setTimeout(() => {
    if (!clock.pending.has(id)) return;
    clock.pending.delete(id);
    if (gen !== clock.gen || !state) return;
    fn();
  }, ms);
  clock.pending.add(id);
  return id;
}

function cancelLater(id) {
  if (id === null || id === undefined) return;
  clearTimeout(id);
  clock.pending.delete(id);
}

// ---------- best times: { easy: ms, medium: ms, hard: ms } under one key ----------
function readBests() {
  try {
    const raw = JSON.parse(localStorage.getItem(BEST_KEY) || '{}');
    return raw && typeof raw === 'object' ? raw : {};
  } catch (err) {
    return {};
  }
}

function saveBests(map) {
  try { localStorage.setItem(BEST_KEY, JSON.stringify(map)); } catch (err) { /* storage may be blocked */ }
}

function bestFor(map, diff) {
  const v = map ? map[diff] : null;
  return typeof v === 'number' && isFinite(v) && v >= 0 ? v : null;
}

function fmtTime(ms) {
  const total = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return m + ':' + (s < 10 ? '0' : '') + s;
}

function elapsedMs() {
  if (!state) return 0;
  if (state.finishedMs !== null) return state.finishedMs;
  return state.startedAt === null ? 0 : Math.max(0, Date.now() - state.startedAt);
}

// ---------- tiny DOM helpers ----------
function setMessage(text) {
  const el = $('#message');
  if (el) el.textContent = text;
}

function pulse(el, cls) {
  if (!el) return;
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
}

// ---------- puzzle generation: randomized backtracking ----------
// Symbols: 0 = blue, 1 = white. A grid is legal when every row and column has
// exactly half of each symbol and never shows three equal symbols in a row.
function tryFill(rows, cols) {
  const total = rows * cols;
  const grid = new Array(total).fill(-1);
  const halfR = rows / 2;
  const halfC = cols / 2;

  const allowed = (idx, v) => {
    const r = Math.floor(idx / cols);
    const c = idx % cols;
    let inRow = 0;
    let inCol = 0;
    for (let j = 0; j < cols; j++) if (grid[r * cols + j] === v) inRow++;
    if (inRow + 1 > halfC) return false;
    for (let i = 0; i < rows; i++) if (grid[i * cols + c] === v) inCol++;
    if (inCol + 1 > halfR) return false;
    for (let j = Math.max(0, c - 2); j <= Math.min(cols - 3, c); j++) {
      let same = 0;
      for (let k = 0; k < 3; k++) if ((j + k === c ? v : grid[r * cols + j + k]) === v) same++;
      if (same === 3) return false;
    }
    for (let i = Math.max(0, r - 2); i <= Math.min(rows - 3, r); i++) {
      let same = 0;
      for (let k = 0; k < 3; k++) if ((i + k === r ? v : grid[(i + k) * cols + c]) === v) same++;
      if (same === 3) return false;
    }
    return true;
  };

  const fill = (idx) => {
    if (idx === total) return true;
    const order = Math.random() < 0.5 ? [0, 1] : [1, 0];
    for (let i = 0; i < 2; i++) {
      const v = order[i];
      if (!allowed(idx, v)) continue;
      grid[idx] = v;
      if (fill(idx + 1)) return true;
      grid[idx] = -1;
    }
    return false;
  };

  return fill(0) ? grid : null;
}

function makeGrid(rows, cols) {
  for (let attempt = 0; attempt < 20; attempt++) {
    const grid = tryFill(rows, cols);
    if (grid && findViolations(grid, rows, cols).length === 0) return grid;
  }
  // Never reached in practice — an alternating checkerboard is always legal.
  const fallback = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) fallback.push((r + c) % 2);
  return fallback;
}

// Lock a random subset of cells from a finished grid as clues.
function generate(cfg) {
  const solution = makeGrid(cfg.rows, cfg.cols);
  const n = cfg.rows * cfg.cols;
  const anchors = shuffle(Array.from({ length: n }, (_, i) => i)).slice(0, cfg.keep);
  const given = new Array(n).fill(false);
  anchors.forEach((i) => { given[i] = true; });
  const grid = solution.map((v, i) => (given[i] ? v : null));
  return { solution, given, grid };
}

// ---------- rules ----------
// Marks every cell that breaks a rule: three equal symbols in a row or column,
// or a row/column holding more than its fair share of one symbol. Works on
// partly filled grids too, so it doubles as the live hint and the Check test.
function findViolations(grid, rows, cols) {
  const halfR = rows / 2;
  const halfC = cols / 2;
  const bad = new Set();

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c + 2 < cols; c++) {
      const a = grid[r * cols + c];
      const b = grid[r * cols + c + 1];
      const d = grid[r * cols + c + 2];
      if (a !== null && a === b && b === d) {
        bad.add(r * cols + c);
        bad.add(r * cols + c + 1);
        bad.add(r * cols + c + 2);
      }
    }
    let blue = 0;
    let white = 0;
    for (let c = 0; c < cols; c++) {
      if (grid[r * cols + c] === 0) blue++;
      else if (grid[r * cols + c] === 1) white++;
    }
    if (blue > halfC || white > halfC) {
      const over = blue > halfC ? 0 : 1;
      for (let c = 0; c < cols; c++) if (grid[r * cols + c] === over) bad.add(r * cols + c);
    }
  }

  for (let c = 0; c < cols; c++) {
    for (let r = 0; r + 2 < rows; r++) {
      const a = grid[r * cols + c];
      const b = grid[(r + 1) * cols + c];
      const d = grid[(r + 2) * cols + c];
      if (a !== null && a === b && b === d) {
        bad.add(r * cols + c);
        bad.add((r + 1) * cols + c);
        bad.add((r + 2) * cols + c);
      }
    }
    let blue = 0;
    let white = 0;
    for (let r = 0; r < rows; r++) {
      if (grid[r * cols + c] === 0) blue++;
      else if (grid[r * cols + c] === 1) white++;
    }
    if (blue > halfR || white > halfR) {
      const over = blue > halfR ? 0 : 1;
      for (let r = 0; r < rows; r++) if (grid[r * cols + c] === over) bad.add(r * cols + c);
    }
  }

  return Array.from(bad).sort((a, b) => a - b);
}

// ---------- building the board ----------
function cellLabel(i) {
  const row = Math.floor(i / state.cols) + 1;
  const col = (i % state.cols) + 1;
  const v = state.grid[i];
  const shape = v === 0 ? 'blue circle' : v === 1 ? 'white circle' : 'empty';
  if (state.given[i]) return 'Row ' + row + ', column ' + col + ': clue ' + shape + ', locked';
  const hint = v === null ? ', tap to add a circle' : ', tap to change';
  return 'Row ' + row + ', column ' + col + ': ' + shape + hint;
}

function buildBoard() {
  const board = $('#board');
  board.innerHTML = '';
  board.className = 'binairo-board grid-' + state.cols;
  board.setAttribute('aria-label', 'Binairo grid, ' + state.rows + ' by ' + state.cols);
  state.cells = [];
  for (let i = 0; i < state.n; i++) {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'bcell';
    if (state.given[i]) {
      el.classList.add('given');
      el.disabled = true;
    } else {
      el.addEventListener('click', () => cycleCell(i));
    }
    el.setAttribute('aria-label', cellLabel(i));
    board.appendChild(el);
    state.cells.push(el);
  }
}

function paint() {
  const bad = new Set(state.violations);
  for (let i = 0; i < state.n; i++) {
    const el = state.cells[i];
    const v = state.grid[i];
    el.classList.toggle('blue', v === 0);
    el.classList.toggle('white', v === 1);
    el.classList.toggle('bad', bad.has(i));
    el.setAttribute('aria-label', cellLabel(i));
  }
}

function updateStats() {
  if (!state) return;
  let filled = 0;
  for (let i = 0; i < state.n; i++) if (state.grid[i] !== null) filled++;
  $('#stat-filled').textContent = filled + ' / ' + state.n;
  $('#stat-time').textContent = fmtTime(elapsedMs());
  const best = bestFor(state.bestMap, state.diff);
  $('#stat-best').textContent = best === null ? '—' : fmtTime(best);
}

// ---------- clock (tracked timeouts only) ----------
function startClock() {
  state.startedAt = Date.now();
  tick();
}

function tick() {
  if (!state || state.over || state.startedAt === null) return;
  const el = $('#stat-time');
  if (el) el.textContent = fmtTime(elapsedMs());
  state.tickId = later(tick, 250);
}

function clearFlash() {
  for (let i = 0; i < state.n; i++) state.cells[i].classList.remove('flash');
}

// ---------- player actions ----------
// Empty → blue (0) → white (1) → empty again. Clue cells are locked buttons.
function cycleCell(idx) {
  if (!state || state.over || state.given[idx]) return;
  const cur = state.grid[idx];
  state.grid[idx] = cur === null ? 0 : cur === 0 ? 1 : null;
  if (state.startedAt === null) startClock();
  pulse(state.cells[idx], 'pop');
  afterChange('cycle');
}

// Re-evaluate after an edit. Easy and Medium highlight broken rules at once;
// Hard waits for Check (and auto-checks when the final cell is filled).
function afterChange(kind) {
  if (!state || state.over) return;
  const full = state.grid.every((v) => v !== null);
  clearFlash();
  if (state.cfg.live) {
    state.violations = findViolations(state.grid, state.rows, state.cols);
    paint();
    if (state.violations.length) {
      state.violations.forEach((i) => pulse(state.cells[i], 'flash'));
      const c = state.violations.length;
      setMessage('⚠️ ' + c + ' cell' + (c === 1 ? '' : 's') + ' need' + (c === 1 ? 's' : '') + ' a second look — no three alike in a line, and each line needs the same number of blue and white!');
      updateStats();
      return;
    }
    updateStats();
    if (full) { win(); return; }
    setMessage(kind === 'check' ? 'Tap ✅ Check again whenever you like.' : '👍 Looks good! Keep going — each row and column needs half blue and half white.');
    return;
  }
  // Hard: keep the board clean while editing so Check does the revealing.
  state.violations = [];
  paint();
  updateStats();
  if (full) { checkBoard(); return; }
  setMessage('Cell updated! Tap ✅ Check whenever you want to test your grid.');
}

function checkBoard() {
  if (!state || state.over) return;
  clearFlash();
  state.violations = findViolations(state.grid, state.rows, state.cols);
  paint();
  if (state.violations.length) {
    state.violations.forEach((i) => pulse(state.cells[i], 'flash'));
    const c = state.violations.length;
    setMessage('🔎 ' + c + ' cell' + (c === 1 ? '' : 's') + ' flashed — look for three alike in a line, or a line with too many of one color. You can fix it!');
    return;
  }
  if (state.grid.every((v) => v !== null)) { win(); return; }
  const blanks = state.grid.filter((v) => v === null).length;
  setMessage('✅ No rule breaks so far! ' + blanks + ' cell' + (blanks === 1 ? '' : 's') + ' still to fill.');
}

// ---------- win ----------
function win() {
  if (!state || state.over) return;
  state.over = true;
  const ms = elapsedMs();
  state.finishedMs = ms;
  state.violations = [];
  clearTimers();
  const prev = bestFor(state.bestMap, state.diff);
  const record = prev === null || ms < prev;
  if (record) {
    state.bestMap[state.diff] = ms;
    saveBests(state.bestMap);
  }
  paint();
  updateStats();
  const label = DIFF_LABELS[state.diff];
  const bestNow = bestFor(state.bestMap, state.diff);
  pulse($('#board'), 'won');
  burstConfetti();
  const text = 'Your grid is perfect — every row and column is balanced with no three alike, solved in ' + fmtTime(ms) + '! ' + (record
    ? 'That is a new best ' + label + ' time! ⭐'
    : 'Your best ' + label + ' time is ' + fmtTime(bestNow) + '.');
  setMessage('🎉 Grid complete! Every line is balanced.');
  showModal('🎉 Grid Complete!', text, 'Play Again', () => init(state.diff));
}

// ---------- start / restart / difficulty switch ----------
function init(diff) {
  clearTimers();
  const key = DIFFS[diff] ? diff : 'easy';
  const cfg = DIFFS[key];
  hideModal();
  const fresh = generate(cfg);
  state = {
    diff: key,
    cfg,
    rows: cfg.rows,
    cols: cfg.cols,
    n: cfg.rows * cfg.cols,
    solution: fresh.solution,
    given: fresh.given,
    grid: fresh.grid,
    cells: [],
    violations: [],
    tickId: null,
    startedAt: null,
    finishedMs: null,
    over: false,
    bestMap: readBests()
  };
  buildBoard();
  paint();
  updateStats();
  setMessage(cfg.live
    ? 'Tap a blank cell to add a blue circle — tap again for white, once more to clear it!'
    : 'Tap a blank cell to cycle blue → white → empty. Tap ✅ Check whenever you want to test your grid.');
}

// ---------- one-time bindings ----------
$('#check-btn').addEventListener('click', checkBoard);

initGameFrame({
  title: 'Binairo',
  emoji: '⬛',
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
