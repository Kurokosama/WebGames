'use strict';

const BEST_KEY = 'best-tents';
const ORTH = [[-1, 0], [1, 0], [0, -1], [0, 1]];
const ALL8 = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];

// Difficulty genuinely changes the puzzle: a bigger camp with more trees.
const DIFFS = {
  easy: { size: 5, trees: 6 },
  medium: { size: 7, trees: 10 },
  hard: { size: 9, trees: 14 }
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

function neighbours(index, size, offsets) {
  const row = Math.floor(index / size);
  const col = index % size;
  const out = [];
  offsets.forEach(([dr, dc]) => {
    const r = row + dr;
    const c = col + dc;
    if (r < 0 || c < 0 || r >= size || c >= size) return;
    out.push(r * size + c);
  });
  return out;
}

// Generation builds a real solved board: a tent never touches another tent,
// and never sits next to a tree that already owns its tent. We then show only
// the trees, so the puzzle is always solvable.
function tentBlocked(grid, size, index) {
  const ns = neighbours(index, size, ALL8);
  if (ns.some((n) => grid[n] === 'tent')) return true;
  return ns.some((n) => grid[n] === 'tree');
}

function generateBoard(size, target) {
  let fallback = null;
  for (let attempt = 0; attempt < 200; attempt++) {
    const grid = new Array(size * size).fill('empty');
    let placed = 0;
    const order = shuffle(Array.from({ length: size * size }, (_, i) => i));
    for (const tentIndex of order) {
      if (grid[tentIndex] !== 'empty') continue;
      if (tentBlocked(grid, size, tentIndex)) continue;
      const spots = neighbours(tentIndex, size, ORTH)
        .filter((t) => grid[t] === 'empty' && !neighbours(t, size, ORTH).some((n) => grid[n] === 'tent'));
      if (!spots.length) continue;
      const treeIndex = pick(spots);
      grid[tentIndex] = 'tent';
      grid[treeIndex] = 'tree';
      placed++;
      if (placed >= target) break;
    }
    if (placed >= target) return grid;
    const count = grid.filter((v) => v === 'tree').length;
    if (!fallback || count > fallback.filter((v) => v === 'tree').length) fallback = grid;
  }
  return fallback;
}

function buildBoard() {
  const wrap = $('#board');
  wrap.innerHTML = '';
  wrap.style.gridTemplateColumns = 'repeat(' + state.size + ', 1fr)';
  for (let i = 0; i < state.size * state.size; i++) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tent-cell';
    btn.dataset.index = String(i);
    btn.addEventListener('click', () => pressCell(i));
    wrap.appendChild(btn);
  }
}

function paint() {
  const { size, grid, marks } = state;
  $$('#board .tent-cell').forEach((btn, i) => {
    const kind = grid[i];
    const isTent = kind !== 'tree' && marks[i] === 'tent';
    btn.classList.toggle('tree', kind === 'tree');
    btn.classList.toggle('tent', isTent);
    btn.disabled = kind === 'tree';
    btn.setAttribute('aria-label', kind === 'tree' ? 'Tree ' + (i + 1) : 'Square ' + (i + 1));
    let happy = false;
    if (kind === 'tree') {
      happy = neighbours(i, size, ORTH).filter((n) => marks[n] === 'tent').length === 1;
    } else if (isTent) {
      happy = !neighbours(i, size, ALL8).some((n) => marks[n] === 'tent');
    }
    btn.classList.toggle('happy', happy);
  });
}

function updateStats() {
  const { size, grid, marks } = state;
  const total = grid.filter((v) => v === 'tree').length;
  const happy = grid.reduce((n, v, i) => (v === 'tree' && neighbours(i, size, ORTH).some((c) => marks[c] === 'tent') ? n + 1 : n), 0);
  $('#tree-total').textContent = total;
  $('#happy-trees').textContent = happy;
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

function pressCell(index) {
  if (!state || state.over) return;
  if (state.grid[index] === 'tree') return;

  state.marks[index] = state.marks[index] === 'tent' ? 'empty' : 'tent';
  if (!state.started) {
    state.started = true;
    state.elapsed = 0;
    scheduleTick();
  }

  const btn = $$('#board .tent-cell')[index];
  btn.classList.add('pop');
  later(320, () => btn.classList.remove('pop'));

  paint();
  updateStats();
  if (checkWin()) win();
}

function checkWin() {
  const { size, grid, marks } = state;
  for (let i = 0; i < size * size; i++) {
    if (grid[i] === 'tree' && neighbours(i, size, ORTH).filter((n) => marks[n] === 'tent').length !== 1) return false;
  }
  for (let i = 0; i < size * size; i++) {
    if (marks[i] === 'tent' && neighbours(i, size, ALL8).some((n) => marks[n] === 'tent')) return false;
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
    ? 'Every tree got its own tent in ' + fmt(state.elapsed) + ' — a new record!'
    : 'Every tree got its own tent in ' + fmt(state.elapsed) + '. Your best is still ' + fmt(previous) + '.';

  showModal('🎉 You Win!', text, 'Play Again', () => init(state.diff));
}

function init(diff) {
  clearAllTimers();

  const cfg = DIFFS[diff] || DIFFS.easy;
  state = {
    diff,
    size: cfg.size,
    grid: generateBoard(cfg.size, cfg.trees),
    marks: new Array(cfg.size * cfg.size).fill('empty'),
    elapsed: 0,
    started: false,
    over: false
  };

  hideModal();
  $('#board').classList.remove('won');
  buildBoard();
  paint();
  updateStats();
}

initGameFrame({
  title: 'Tents',
  emoji: '⛺',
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
