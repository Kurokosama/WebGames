'use strict';

let state = null;

/* Hidato — fill the grid so 1..N form one touching number path.
   Best score: fastest solve time per difficulty, saved as JSON ms under "best-hidato". */
const BEST_KEY = 'best-hidato';
const DIFF_LABELS = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
const DIFFS = {
  easy:   { rows: 5, cols: 5, keep: 13, live: true },   // 13 of 25 clues (52%), live conflict hints
  medium: { rows: 6, cols: 6, keep: 14, live: false },  // 14 of 36 clues (39%), Check reveals conflicts
  hard:   { rows: 7, cols: 7, keep: 15, live: false }   // 15 of 49 clues (31%), Check reveals conflicts
};

// ---------- one tracked timer helper: every timeout here goes through later() ----------
const clock = { gen: 0, pending: new Set() };
function clearTimers() {
  clock.gen++;
  clock.pending.forEach((id) => clearTimeout(id));
  clock.pending.clear();
}
function later(fn, ms) {
  const gen = clock.gen;
  const id = setTimeout(() => {
    if (!clock.pending.delete(id) || gen !== clock.gen || !state) return;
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
  } catch (err) { return {}; }
}
function saveBests(map) {
  try { localStorage.setItem(BEST_KEY, JSON.stringify(map)); } catch (err) { /* storage may be blocked */ }
}
const bestFor = (map, diff) => {
  const v = map ? map[diff] : null;
  return typeof v === 'number' && isFinite(v) && v >= 0 ? v : null;
};
function fmtTime(ms) {
  const total = Math.max(0, Math.round(ms / 1000)), s = total % 60;
  return Math.floor(total / 60) + ':' + (s < 10 ? '0' : '') + s;
}
function elapsedMs() {
  if (!state) return 0;
  if (state.finishedMs !== null) return state.finishedMs;
  return state.startedAt === null ? 0 : Math.max(0, Date.now() - state.startedAt);
}
// ---------- tiny DOM helpers ----------
function setMessage(text) { const el = $('#message'); if (el) el.textContent = text; }
function pulse(el, cls) {
  if (!el) return;
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
}
// ---------- puzzle generation ----------
// Randomized depth-first search for a path that covers every cell once, with a
// Warnsdorff-style tie-break (try the neighbor with the fewest onward moves first).
// A row-by-row snake is the guaranteed fallback — it also covers every cell once.
function hamiltonianPath(rows, cols) {
  const total = rows * cols;
  const neighbors = (idx) => {
    const r = Math.floor(idx / cols), c = idx % cols, out = [];
    if (r > 0) out.push(idx - cols);
    if (r < rows - 1) out.push(idx + cols);
    if (c > 0) out.push(idx - 1);
    if (c < cols - 1) out.push(idx + 1);
    return out;
  };
  for (let attempt = 0; attempt < 30; attempt++) {
    const visited = new Uint8Array(total), path = [];
    let steps = 0;
    const degree = (cell) => neighbors(cell).filter((n) => !visited[n]).length;
    const dfs = (idx) => {
      if (++steps > 4000) return false;
      visited[idx] = 1;
      path.push(idx);
      if (path.length === total) return true;
      const nexts = neighbors(idx).filter((n) => !visited[n]);
      const key = new Map(nexts.map((n) => [n, degree(n) + Math.random() * 1.2]));
      nexts.sort((a, b) => key.get(a) - key.get(b));
      for (let i = 0; i < nexts.length; i++) if (dfs(nexts[i])) return true;
      visited[idx] = 0;
      path.pop();
      return false;
    };
    if (dfs(Math.floor(Math.random() * total))) return path;
  }
  const fallback = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) fallback.push(r * cols + (r % 2 ? cols - 1 - c : c));
  return fallback;
}

// Number every cell along the path (path[step] holds step + 1), then lock a random
// subset of cells as clues. A complete solution exists by construction.
function generate(cfg) {
  const n = cfg.rows * cfg.cols;
  const path = hamiltonianPath(cfg.rows, cfg.cols);
  const solution = new Array(n).fill(0);
  for (let step = 0; step < n; step++) solution[path[step]] = step + 1;
  const given = new Array(n).fill(false);
  shuffle(Array.from({ length: n }, (_, i) => i)).slice(0, cfg.keep).forEach((i) => { given[i] = true; });
  return { solution, given, grid: solution.map((v, i) => (given[i] ? v : null)) };
}
// ---------- building the board and number pad ----------
function buildBoard() {
  const board = $('#board');
  board.innerHTML = '';
  board.className = 'hidato-board cols-' + state.cols;
  board.setAttribute('aria-label', 'Hidato grid, ' + state.rows + ' by ' + state.cols);
  state.cells = [];
  for (let i = 0; i < state.n; i++) {
    const clue = state.given[i];
    const el = document.createElement(clue ? 'div' : 'button');
    if (clue) {
      el.setAttribute('aria-label', 'Clue ' + state.grid[i] + ', row ' + (Math.floor(i / state.cols) + 1) + ', column ' + (i % state.cols + 1));
    } else {
      el.type = 'button'; el.addEventListener('click', () => selectCell(i));
    }
    el.className = 'hcell ' + (clue ? 'given' : 'blank');
    board.appendChild(el);
    state.cells.push(el);
  }
}
function buildPad() {
  const pad = $('#num-pad');
  pad.innerHTML = '';
  pad.className = 'num-pad pad-' + state.cols;
  pad.setAttribute('aria-label', 'Numbers 1 to ' + state.n);
  state.padBtns = new Array(state.n + 1).fill(null);
  for (let num = 1; num <= state.n; num++) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'num-btn';
    b.textContent = String(num);
    b.setAttribute('aria-label', 'Place number ' + num);
    b.addEventListener('click', () => placeNumber(num));
    pad.appendChild(b);
    state.padBtns[num] = b;
  }
  $('#pad-range').textContent = '1–' + state.n;
}
function cellPos(i) {
  return 'row ' + (Math.floor(i / state.cols) + 1) + ', column ' + (i % state.cols + 1);
}
function paint() {
  const conflictSet = new Set(state.conflicts);
  for (let i = 0; i < state.n; i++) {
    const el = state.cells[i], v = state.grid[i], given = state.given[i];
    const preview = !given && v === null && state.selected === i && state.typing !== '' ? state.typing : '';
    el.textContent = v !== null ? String(v) : preview;
    el.classList.toggle('filled', !given && v !== null);
    el.classList.toggle('blank', !given && v === null);
    el.classList.toggle('selected', !given && state.selected === i);
    el.classList.toggle('typing', preview !== '');
    el.classList.toggle('conflict', conflictSet.has(i));
    if (given) continue;
    el.setAttribute('aria-label', v === null ? 'Blank cell, ' + cellPos(i) : 'Cell ' + v + (conflictSet.has(i) ? ', needs checking' : ''));
    el.setAttribute('aria-pressed', String(state.selected === i));
  }
  const placed = new Set(state.grid.filter((v) => v !== null));
  for (let num = 1; num <= state.n; num++) {
    const b = state.padBtns[num];
    if (!b) continue;
    b.classList.toggle('used', placed.has(num));
    b.setAttribute('aria-pressed', String(placed.has(num)));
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

// ---------- rules: consecutive numbers must sit side by side ----------
function adjacent(a, b) {
  return Math.abs(Math.floor(a / state.cols) - Math.floor(b / state.cols)) + Math.abs((a % state.cols) - (b % state.cols)) === 1;
}
function computeConflicts() {
  const pos = new Map();
  for (let i = 0; i < state.n; i++) if (state.grid[i] !== null) pos.set(state.grid[i], i);
  const bad = new Set();
  pos.forEach((cell, num) => {
    [num - 1, num + 1].forEach((other) => {
      if (other < 1 || other > state.n || !pos.has(other) || adjacent(cell, pos.get(other))) return;
      bad.add(cell);
      bad.add(pos.get(other));
    });
  });
  return Array.from(bad).sort((a, b) => a - b);
}
function clearFlash() { for (let i = 0; i < state.n; i++) state.cells[i].classList.remove('flash'); }
// ---------- clock: one tracked timeout chain ticks the HUD every 250 ms ----------
function tick() {
  if (!state || state.over || state.startedAt === null) return;
  const el = $('#stat-time'); if (el) el.textContent = fmtTime(elapsedMs());
  state.tickId = later(tick, 250);
}
// ---------- typing a number on the keyboard ----------
function cancelTyping() {
  if (state && state.typingTimer !== null) { cancelLater(state.typingTimer); state.typingTimer = null; }
}
function flushTyping() {
  if (!state) return;
  const text = state.typing;
  cancelTyping(); state.typing = '';
  if (text !== '') placeNumber(parseInt(text, 10));
}
function scheduleTyping() {
  cancelTyping();
  state.typingTimer = later(() => {
    if (!state) return;
    state.typingTimer = null;
    flushTyping();
  }, 1000);
}
function typeDigit(digit) {
  if (!state || state.over) return;
  const idx = state.selected;
  if (idx === null) {
    setMessage('👆 Tap a blank cell first, then type its number!');
    pulse($('#board'), 'nudge');
    return;
  }
  if (state.typing === '' && digit === '0') return;
  const next = parseInt(state.typing + digit, 10);
  if (next > state.n) {
    // The new digit would overflow the board: keep what was typed, drop the extra digit.
    const previous = state.typing;
    cancelTyping(); state.typing = '';
    if (previous === '') return;
    placeNumber(parseInt(previous, 10));
    if (state && !state.over) setMessage(previous + ' placed! ' + next + ' is bigger than ' + state.n + ', so tap the next cell to keep going.');
    return;
  }
  cancelTyping();
  state.typing = String(next);
  paint();
  if (next * 10 > state.n) {
    state.typing = '';
    placeNumber(next);
    return;
  }
  setMessage('Typing ' + next + '… add a second digit, or wait a moment.');
  scheduleTyping();
}

// ---------- player actions ----------
function selectCell(idx) {
  if (!state || state.over || state.given[idx]) return;
  flushTyping();
  if (!state || state.over) return;
  state.selected = idx;
  paint();
  const v = state.grid[idx];
  if (v !== null) setMessage(v + ' is selected — pick a different number, or tap 🧽 Erase to clear it.');
  else setMessage('Cell selected! Pick its number from the pad, or type it on your keyboard.');
}
function placeNumber(num) {
  if (!state || state.over || !Number.isInteger(num) || num < 1 || num > state.n) return;
  cancelTyping();
  const idx = state.selected;
  if (idx === null) {
    state.typing = '';
    setMessage('👆 Tap a blank cell first, then pick its number!');
    pulse($('#board'), 'nudge');
    return;
  }
  if (state.given[idx]) { state.typing = ''; return; }
  const previous = state.grid[idx];
  if (previous === num) {
    state.typing = ''; paint();
    return setMessage(num + ' is already in this cell — pick a different number, or tap 🧽 Erase.');
  }
  // Numbers are used once, and clue cells never change: a number that is already
  // on the board as a clue is refused, while a number you placed elsewhere hops here.
  let movedFrom = -1;
  for (let i = 0; i < state.n; i++) {
    if (i !== idx && state.grid[i] === num) { movedFrom = i; break; }
  }
  if (movedFrom !== -1 && state.given[movedFrom]) {
    state.typing = ''; pulse(state.cells[movedFrom], 'flash');
    setMessage(num + ' is already a clue over there — clues stay put! Pick a number that is not a clue.');
    return;
  }
  if (movedFrom !== -1) state.grid[movedFrom] = null;
  state.grid[idx] = num;
  state.typing = '';
  if (state.startedAt === null) { state.startedAt = Date.now(); tick(); }
  let note = num + ' placed!';
  if (movedFrom !== -1) note = num + ' hopped over here from another cell!';
  if (previous !== null) note += ' ' + previous + ' is free to use again.';
  if (movedFrom !== -1) pulse(state.cells[movedFrom], 'pop');
  pulse(state.cells[idx], 'pop');
  afterChange(note);
}
function eraseSelected() {
  if (!state || state.over) return;
  cancelTyping(); state.typing = '';
  const idx = state.selected;
  if (idx === null) { setMessage('👆 Tap the number you want to erase first.'); return; }
  if (state.grid[idx] === null) { paint(); setMessage('That cell is already blank — pick a number for it!'); return; }
  state.grid[idx] = null;
  afterChange('Erased! That cell is blank again.');
}

// Re-check after a change. Easy shows conflicts immediately; Medium and Hard
// stay unmarked while editing and wait for Check (or auto-check when full).
function afterChange(note) {
  if (!state || state.over) return;
  const full = state.grid.every((v) => v !== null);
  clearFlash();
  if (state.cfg.live) {
    state.conflicts = computeConflicts();
    paint();
    if (state.conflicts.length) {
      state.conflicts.forEach((i) => pulse(state.cells[i], 'flash'));
      const c = state.conflicts.length;
      setMessage('⚠️ ' + c + ' cell' + (c === 1 ? '' : 's') + ' need' + (c === 1 ? 's' : '') + ' checking — consecutive numbers must touch!');
    } else if (full) { win(); return; }
    else setMessage(note || '👍 Looking good! Keep linking the numbers.');
    updateStats();
    return;
  }
  state.conflicts = [];
  paint();
  updateStats();
  if (full) { checkBoard(); return; }
  setMessage((note ? note + ' ' : '') + 'Tap ✅ Check to test your path.');
}
function checkBoard() {
  if (!state || state.over) return;
  clearFlash();
  state.conflicts = computeConflicts();
  paint();
  if (state.conflicts.length) {
    state.conflicts.forEach((i) => pulse(state.cells[i], 'flash'));
    const c = state.conflicts.length;
    setMessage('🔎 ' + c + ' cell' + (c === 1 ? '' : 's') + ' flashed — those numbers do not touch their neighbors in line yet. You can fix them!');
    return;
  }
  if (state.grid.every((v) => v !== null)) { win(); return; }
  const blanks = state.grid.filter((v) => v === null).length;
  setMessage('✅ Looking good so far! ' + blanks + ' blank' + (blanks === 1 ? '' : 's') + ' to go.');
}

// ---------- win ----------
function win() {
  if (!state || state.over) return;
  state.over = true;
  cancelTyping();
  const ms = elapsedMs();
  state.finishedMs = ms;
  state.conflicts = [];
  clearTimers();
  const prev = bestFor(state.bestMap, state.diff);
  const record = prev === null || ms < prev;
  if (record) { state.bestMap[state.diff] = ms; saveBests(state.bestMap); }
  paint();
  updateStats();
  const label = DIFF_LABELS[state.diff];
  pulse($('#board'), 'won');
  burstConfetti();
  setMessage('🎉 Path complete! The numbers all link up.');
  showModal('🎉 Path Complete!', 'You linked all ' + state.n + ' numbers in ' + fmtTime(ms) + '! ' + (record
    ? 'That is a new best time for ' + label + '! ⭐'
    : 'Your best ' + label + ' time is ' + fmtTime(bestFor(state.bestMap, state.diff)) + '.'), 'Play Again', () => init(state.diff));
}

// ---------- keyboard ----------
function onKey(e) {
  if (!state || state.over || e.ctrlKey || e.metaKey || e.altKey) return;
  const tag = e.target && e.target.tagName ? String(e.target.tagName).toLowerCase() : '';
  if (tag === 'select' || tag === 'input' || tag === 'textarea') return;
  if (e.key === 'Backspace' || e.key === 'Delete') {
    e.preventDefault();
    eraseSelected();
  } else if (e.key === 'Escape') {
    cancelTyping();
    state.typing = '';
    state.selected = null;
    paint();
    setMessage('Selection cleared — tap any blank cell to keep playing.');
  } else if (e.key === 'Enter') {
    if (state.typing !== '') { e.preventDefault(); flushTyping(); }
  } else if (typeof e.key === 'string' && e.key.length === 1 && e.key >= '0' && e.key <= '9') {
    e.preventDefault();
    typeDigit(e.key);
  }
}

// ---------- start / restart / difficulty switch ----------
function init(diff) {
  clearTimers();
  const key = DIFFS[diff] ? diff : 'easy';
  const cfg = DIFFS[key];
  hideModal();
  const fresh = generate(cfg);
  state = {
    diff: key, cfg, rows: cfg.rows, cols: cfg.cols, n: cfg.rows * cfg.cols,
    solution: fresh.solution, given: fresh.given, grid: fresh.grid,
    cells: [], padBtns: [], selected: null, typing: '', typingTimer: null, tickId: null,
    startedAt: null, finishedMs: null, conflicts: [], over: false, bestMap: readBests()
  };
  buildBoard();
  buildPad();
  paint();
  updateStats();
  setMessage('👆 Tap a blank cell, then pick its number! ' + (cfg.live
    ? 'Consecutive numbers must touch up, down, left or right.'
    : 'Tap ✅ Check whenever you want to test your path.'));
}
// ---------- one-time bindings ----------
$('#check-btn').addEventListener('click', () => {
  if (!state || state.over) return;
  flushTyping();
  if (state && !state.over) checkBoard();
});
$('#erase-btn').addEventListener('click', eraseSelected);
if (document.addEventListener) document.addEventListener('keydown', onKey);

initGameFrame({
  title: 'Hidato',
  emoji: '🔢',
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
