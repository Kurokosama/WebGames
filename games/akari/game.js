'use strict';

const DIFFS = {
  easy:   { size: 6,  walls: 3 },
  medium: { size: 9,  walls: 7 },
  hard:   { size: 12, walls: 12 }
};
const BEST_KEY = 'best-akari';

let difficulty = 'easy';
let state = null;
let timerId = null;

function readBest() {
  const n = parseInt(localStorage.getItem(BEST_KEY), 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function fmtTime(sec) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m + ':' + String(s).padStart(2, '0');
}

// Cells a bulb lights: its row and column, stopping at the first wall.
function litCells(idx, grid, size) {
  const out = [idx];
  const row = Math.floor(idx / size);
  const col = idx % size;
  for (let r = row - 1; r >= 0 && grid[r * size + col] !== 1; r--) out.push(r * size + col);
  for (let r = row + 1; r < size && grid[r * size + col] !== 1; r++) out.push(r * size + col);
  for (let c = col - 1; c >= 0 && grid[row * size + c] !== 1; c--) out.push(row * size + c);
  for (let c = col + 1; c < size && grid[row * size + c] !== 1; c++) out.push(row * size + c);
  return out;
}

// True when every non-wall cell is still lit by the given bulbs.
function allCovered(grid, size, bulbs) {
  const lit = new Array(size * size).fill(false);
  bulbs.forEach((b) => litCells(b, grid, size).forEach((c) => { lit[c] = true; }));
  for (let i = 0; i < grid.length; i++) {
    if (grid[i] !== 1 && !lit[i]) return false;
  }
  return true;
}

// Build a board that is guaranteed solvable: place one bulb per row on
// distinct columns, then add walls only where every lit cell stays lit.
function generateBoard(size, wallTarget) {
  for (let attempt = 0; attempt < 120; attempt++) {
    const grid = new Array(size * size).fill(0);
    const cols = shuffle(Array.from({ length: size }, (_, i) => i));
    const bulbs = cols.map((c, r) => r * size + c);
    bulbs.forEach((i) => { grid[i] = 2; });

    const candidates = shuffle(grid.map((_, i) => i).filter((i) => grid[i] === 0));
    let placed = 0;
    for (const idx of candidates) {
      if (placed >= wallTarget) break;
      grid[idx] = 1;
      if (allCovered(grid, size, bulbs)) placed++;
      else grid[idx] = 0;
    }
    if (placed >= wallTarget) {
      // The player's board starts empty — only the walls are kept.
      return { playable: grid.map((v) => (v === 1 ? 1 : 0)), solution: bulbs };
    }
  }
  return null;
}

function buildBoard() {
  const wrap = $('#board');
  wrap.innerHTML = '';
  for (let i = 0; i < state.grid.length; i++) {
    const cell = document.createElement('button');
    cell.type = 'button';
    cell.className = 'cell';
    cell.dataset.index = String(i);
    cell.addEventListener('click', () => tapCell(i));
    wrap.appendChild(cell);
  }
}

function analyze() {
  const { grid, size } = state;
  const lit = new Array(grid.length).fill(false);
  const bulbs = [];
  grid.forEach((v, i) => { if (v === 2) bulbs.push(i); });
  bulbs.forEach((b) => litCells(b, grid, size).forEach((c) => { lit[c] = true; }));

  const conflicts = new Set();
  for (const b of bulbs) {
    for (const c of litCells(b, grid, size)) {
      if (c !== b && grid[c] === 2) { conflicts.add(b); conflicts.add(c); }
    }
  }

  let open = 0;
  for (const v of grid) if (v !== 1) open++;
  const litCount = lit.filter((v, i) => v && grid[i] !== 1).length;
  return { lit, conflicts, litCount, open };
}

function paint() {
  const { grid, size } = state;
  const a = analyze();
  state.cells.forEach((cell, i) => {
    const v = grid[i];
    cell.classList.toggle('wall', v === 1);
    cell.classList.toggle('lit', v !== 1 && a.lit[i]);
    cell.classList.toggle('bulb', v === 2);
    cell.classList.toggle('conflict', v === 2 && a.conflicts.has(i));
    cell.textContent = v === 2 ? '💡' : '';
    cell.disabled = v === 1;
    cell.setAttribute('aria-label',
      v === 1 ? 'Wall' : 'Cell ' + (Math.floor(i / size) + 1) + '-' + (i % size + 1));
  });

  $('#lit-count').textContent = a.litCount + ' / ' + a.open;
  $('#conflicts').textContent = a.conflicts.size;
  $('#elapsed').textContent = fmtTime(state.elapsed);
  $('#best').textContent = state.best === null ? '—' : fmtTime(state.best);
  return a;
}

function tapCell(i) {
  if (!state || state.won || state.grid[i] === 1) return;
  state.grid[i] = state.grid[i] === 2 ? 0 : 2;
  state.moves++;

  const a = paint();

  if (state.grid[i] === 2) {
    const cell = state.cells[i];
    cell.classList.add('pop');
    setTimeout(() => cell.classList.remove('pop'), 320);
  }

  if (a.litCount === a.open && a.conflicts.size === 0) win();
}

function win() {
  state.won = true;
  if (timerId) { clearInterval(timerId); timerId = null; }

  const isRecord = state.best === null || state.elapsed < state.best;
  if (isRecord) {
    state.best = state.elapsed;
    localStorage.setItem(BEST_KEY, String(state.best));
  }

  $('#board').classList.add('won');
  burstConfetti();
  const text = isRecord
    ? `Every cell is lit in ${fmtTime(state.elapsed)} — a new record!`
    : `Every cell is lit in ${fmtTime(state.elapsed)}. Your best is still ${fmtTime(state.best)}.`;
  showModal('🎉 You Win!', text, 'Play Again', () => init(difficulty));
}

function init(diff) {
  if (timerId) { clearInterval(timerId); timerId = null; }

  difficulty = diff;
  const cfg = DIFFS[diff];
  const gen = generateBoard(cfg.size, cfg.walls);
  if (!gen) {
    showModal('😅 Oops!', 'Could not build a board — tap Play Again to try again.', 'Try Again', () => init(diff));
    return;
  }

  state = {
    size: cfg.size,
    grid: gen.playable,
    solution: gen.solution,
    cells: [],
    moves: 0,
    elapsed: 0,
    best: readBest(),
    won: false
  };

  hideModal();
  $('#board').classList.remove('won');
  $('#board').style.setProperty('--bs', String(cfg.size));
  buildBoard();
  state.cells = $$('#board .cell');
  paint();

  timerId = setInterval(() => {
    if (state && !state.won) {
      state.elapsed++;
      $('#elapsed').textContent = fmtTime(state.elapsed);
    }
  }, 1000);
}

initGameFrame({
  title: 'Akari (Light Up)',
  emoji: '🔆',
  difficulties: [
    { value: 'easy', label: 'Easy' },
    { value: 'medium', label: 'Medium' },
    { value: 'hard', label: 'Hard' }
  ],
  defaultDifficulty: 'easy',
  onDifficulty: (d) => init(d),
  onRestart: () => init(difficulty)
});

init('easy');
