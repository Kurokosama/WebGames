'use strict';

/* Skyscrapers — fill the streets with height-1..N towers so each skyline clue works out. */

const BEST_KEY = 'best-skyscrapers';

const DIFFS = {
  easy:   { size: 4 },
  medium: { size: 5 },
  hard:   { size: 6 }
};

let state = null;

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

function readBest() {
  try {
    const raw = localStorage.getItem(BEST_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch (e) { return {}; }
}

function saveBest(all) {
  try { localStorage.setItem(BEST_KEY, JSON.stringify(all)); } catch (e) { /* ignore */ }
}

function formatTime(sec) {
  return Math.round(sec * 10) / 10 + 's';
}

function setMessage(text, life) {
  state.message = text || '';
  state.messageT = life === undefined ? 1.6 : life;
  const el = document.getElementById('message');
  if (el) { el.textContent = state.message; el.classList.toggle('hidden', !state.message); }
}

function makeLatin(size) {
  const digits = shuffle(Array.from({ length: size }, function (_, i) { return i + 1; }));
  const base = [];
  for (let r = 0; r < size; r++) {
    const row = [];
    for (let c = 0; c < size; c++) row.push(digits[(r + c) % size]);
    base.push(row);
  }
  const rows = shuffle(Array.from({ length: size }, function (_, i) { return i; }));
  const cols = shuffle(Array.from({ length: size }, function (_, i) { return i; }));
  const out = [];
  for (let r = 0; r < rows.length; r++) {
    const row = [];
    for (let c = 0; c < cols.length; c++) row.push(base[rows[r]][cols[c]]);
    out.push(row);
  }
  return out;
}

function visibleCount(seq) {
  let count = 0;
  let tall = 0;
  for (let i = 0; i < seq.length; i++) {
    if (seq[i] > tall) { tall = seq[i]; count += 1; }
  }
  return count;
}

function buildClues(solution) {
  const n = solution.length;
  const clues = { left: [], right: [], top: [], bottom: [] };
  for (let r = 0; r < n; r++) {
    clues.left.push(visibleCount(solution[r]));
    clues.right.push(visibleCount(solution[r].slice().reverse()));
  }
  for (let c = 0; c < n; c++) {
    const col = [];
    for (let r = 0; r < n; r++) col.push(solution[r][c]);
    clues.top.push(visibleCount(col));
    clues.bottom.push(visibleCount(col.slice().reverse()));
  }
  return clues;
}

function updateStats() {
  const timeEl = document.getElementById('time');
  const filledEl = document.getElementById('filled');
  const bestEl = document.getElementById('best');
  let filled = 0;
  for (let r = 0; r < state.size; r++) {
    for (let c = 0; c < state.size; c++) if (state.grid[r][c]) filled += 1;
  }
  state.filled = filled;
  if (timeEl) timeEl.textContent = formatTime(state.seconds);
  if (filledEl) filledEl.textContent = String(filled);
  if (bestEl) bestEl.textContent = state.best[state.diff] ? formatTime(state.best[state.diff]) : '—';
}

function cellKey(r, c) { return r + '-' + c; }

function buildBoard() {
  const board = document.getElementById('board');
  if (!board) return;
  board.innerHTML = '';
  board.style.gridTemplateColumns = 'repeat(' + (state.size + 2) + ', auto)';
  state.cells = {};
  const n = state.size;
  for (let r = 0; r < n + 2; r++) {
    for (let c = 0; c < n + 2; c++) {
      const onClueRow = r === 0 || r === n + 1;
      const onClueCol = c === 0 || c === n + 1;
      if (onClueRow && onClueCol) {
        const corner = document.createElement('div');
        corner.className = 'sky-clue sky-corner';
        board.appendChild(corner);
        continue;
      }
      if (onClueRow || onClueCol) {
        const clue = document.createElement('div');
        clue.className = 'sky-clue';
        let value = '';
        if (r === 0 && !onClueCol) value = state.clues.top[c - 1];
        else if (r === n + 1 && !onClueCol) value = state.clues.bottom[c - 1];
        else if (c === 0 && !onClueRow) value = state.clues.left[r - 1];
        else if (c === n + 1 && !onClueRow) value = state.clues.right[r - 1];
        clue.textContent = String(value);
        board.appendChild(clue);
        continue;
      }
      const index = (r - 1) * n + (c - 1);
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = 'sky-cell';
      cell.dataset.row = String(r - 1);
      cell.dataset.col = String(c - 1);
      cell.dataset.index = String(index);
      cell.setAttribute('aria-label', 'Row ' + r + ' column ' + c);
      cell.addEventListener('click', function () { selectCell(Number(cell.dataset.row), Number(cell.dataset.col)); });
      board.appendChild(cell);
      state.cells[cellKey(r - 1, c - 1)] = cell;
    }
  }
  paint();
}

function buildPad() {
  const pad = document.getElementById('pad');
  if (!pad) return;
  pad.innerHTML = '';
  for (let i = 1; i <= state.size; i++) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sky-key';
    btn.textContent = String(i);
    btn.addEventListener('click', function () { enterValue(i); });
    pad.appendChild(btn);
  }
  const clear = document.createElement('button');
  clear.type = 'button';
  clear.className = 'sky-key clear';
  clear.textContent = '⌫ Clear';
  clear.addEventListener('click', function () { enterValue(0); });
  pad.appendChild(clear);
}

function duplicates() {
  const bad = {};
  const n = state.size;
  for (let r = 0; r < n; r++) {
    const seen = {};
    for (let c = 0; c < n; c++) {
      const v = state.grid[r][c];
      if (!v) continue;
      if (seen[v] !== undefined) { bad[cellKey(r, seen[v])] = true; bad[cellKey(r, c)] = true; }
      seen[v] = c;
    }
  }
  for (let c = 0; c < n; c++) {
    const seen = {};
    for (let r = 0; r < n; r++) {
      const v = state.grid[r][c];
      if (!v) continue;
      if (seen[v] !== undefined) { bad[cellKey(seen[v], c)] = true; bad[cellKey(r, c)] = true; }
      seen[v] = r;
    }
  }
  return bad;
}

function peers(sel) {
  const out = {};
  if (!sel) return out;
  for (let i = 0; i < state.size; i++) {
    out[cellKey(sel.r, i)] = true;
    out[cellKey(i, sel.c)] = true;
  }
  return out;
}

function paint() {
  if (!state || !state.cells) return;
  const bad = duplicates();
  const peerSet = peers(state.selected);
  for (let r = 0; r < state.size; r++) {
    for (let c = 0; c < state.size; c++) {
      const el = state.cells[cellKey(r, c)];
      if (!el) continue;
      const v = state.grid[r][c];
      el.textContent = v ? String(v) : '';
      el.classList.toggle('filled', !!v);
      el.classList.toggle('selected', !!state.selected && state.selected.r === r && state.selected.c === c);
      el.classList.toggle('peer', !!peerSet[cellKey(r, c)]);
      el.classList.toggle('dup', !!bad[cellKey(r, c)]);
      el.classList.toggle('bad', !!state.badCells[cellKey(r, c)]);
      el.classList.remove('sky-pop');
    }
  }
}

function selectCell(r, c) {
  if (!state || state.status !== 'playing') return;
  state.selected = { r: r, c: c };
  paint();
  const el = state.cells[cellKey(r, c)];
  if (el) el.classList.add('selected');
}

function enterValue(value) {
  if (!state || !state.selected || state.status !== 'playing') return;
  const r = state.selected.r;
  const c = state.selected.c;
  state.grid[r][c] = value;
  state.badCells = {};
  paint();
  const el = state.cells[cellKey(r, c)];
  if (el && value) { el.classList.add('sky-pop'); }
  updateStats();
  if (value) checkSolution(false);
}

function lineVisible(seq) { return visibleCount(seq); }

function solveCheck() {
  const n = state.size;
  const grid = state.grid;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) if (!grid[r][c]) return false;
  }
  const bad = duplicates();
  if (Object.keys(bad).length) return { ok: false, bad: bad, message: 'Every street may show each height only once — the red squares repeat a number.' };
  for (let r = 0; r < n; r++) {
    if (visibleCount(grid[r]) !== state.clues.left[r] || visibleCount(grid[r].slice().reverse()) !== state.clues.right[r]) {
      const cells = {};
      for (let c = 0; c < n; c++) cells[cellKey(r, c)] = true;
      return { ok: false, bad: cells, message: 'A row skyline clue is not happy. Check how many towers you can see from the left and right.' };
    }
  }
  for (let c = 0; c < n; c++) {
    const col = [];
    for (let r = 0; r < n; r++) col.push(grid[r][c]);
    if (visibleCount(col) !== state.clues.top[c] || visibleCount(col.slice().reverse()) !== state.clues.bottom[c]) {
      const cells = {};
      for (let r = 0; r < n; r++) cells[cellKey(r, c)] = true;
      return { ok: false, bad: cells, message: 'A column skyline clue is not happy. Check the view from the top and bottom.' };
    }
  }
  return { ok: true };
}

function checkSolution(quiet) {
  const result = solveCheck();
  if (result === false) return false;
  if (result.ok) win();
  else {
    state.badCells = result.bad || {};
    paint();
    if (!quiet) setMessage(result.message, 2.2);
  }
  return result.ok;
}

function win() {
  if (state.status !== 'playing') return;
  state.status = 'won';
  clearInterval(state.timer);
  const best = readBest();
  if (!best[state.diff] || state.seconds < best[state.diff]) {
    best[state.diff] = state.seconds;
    saveBest(best);
  }
  updateStats();
  burstConfetti && burstConfetti(30);
  showModal('🎉 Skyline Complete!', 'Solved the ' + state.size + '×' + state.size + ' skyline in ' + formatTime(state.seconds) + '.', 'Play Again', function () { newPuzzle(state.diff); });
}

function tick() {
  if (!state || state.status !== 'playing') return;
  state.seconds += 0.2;
  updateStats();
  if (state.messageT > 0) {
    state.messageT -= 0.2;
    if (state.messageT <= 0) setMessage('', 0);
  }
}

function newPuzzle(diff) {
  const cfg = DIFFS[diff] || DIFFS.medium;
  if (state) clearInterval(state.timer);
  state = {
    diff: diff || 'medium',
    size: cfg.size,
    solution: null,
    clues: null,
    grid: [],
    selected: null,
    seconds: 0,
    timer: null,
    status: 'playing',
    hinted: {},
    badCells: {},
    best: readBest(),
    cells: {},
    filled: 0,
    message: '',
    messageT: 0
  };
  state.solution = makeLatin(state.size);
  state.clues = buildClues(state.solution);
  for (let r = 0; r < state.size; r++) {
    state.grid.push(new Array(state.size).fill(0));
  }
  buildBoard();
  buildPad();
  updateStats();
  setMessage('Read the skyline clues, then fill every street.', 2.4);
  state.timer = setInterval(tick, 200);
}

function onKeyDown(e) {
  if (!state || state.status !== 'playing') return;
  const key = e.key;
  if (key >= '1' && key <= String(state.size)) { enterValue(Number(key)); e.preventDefault && e.preventDefault(); return; }
  if (key === '0' || key === 'Backspace' || key === 'Delete') { enterValue(0); e.preventDefault && e.preventDefault(); return; }
  if (!state.selected) return;
  let r = state.selected.r;
  let c = state.selected.c;
  if (key === 'ArrowLeft') c = clamp(c - 1, 0, state.size - 1);
  else if (key === 'ArrowRight') c = clamp(c + 1, 0, state.size - 1);
  else if (key === 'ArrowUp') r = clamp(r - 1, 0, state.size - 1);
  else if (key === 'ArrowDown') r = clamp(r + 1, 0, state.size - 1);
  else return;
  e.preventDefault && e.preventDefault();
  selectCell(r, c);
}

if (typeof window !== 'undefined' && window.addEventListener) {
  window.addEventListener('keydown', onKeyDown);
}

initGameFrame({
  title: 'Skyscrapers',
  emoji: '🏙️',
  difficulties: [
    { value: 'easy', label: 'Easy 4×4' },
    { value: 'medium', label: 'Medium 5×5' },
    { value: 'hard', label: 'Hard 6×6' }
  ],
  defaultDifficulty: 'medium',
  onDifficulty: newPuzzle,
  onRestart: function () { newPuzzle(state ? state.diff : 'medium'); }
});

newPuzzle('medium');
