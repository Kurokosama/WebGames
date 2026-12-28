'use strict';

const SIZE = 4;
let state = null;
let sessionBest = 0;

function init() {
  motion = null;
  history = null;
  fresh = new Set();
  state = { grid: Array.from({ length: SIZE }, () => Array(SIZE).fill(0)), score: 0, over: false, won: false };
  $('#score').textContent = '0';
  $('#best').textContent = sessionBest;
  addRandomTile();
  addRandomTile();
  render();
}

// where each tile on the board came from in the last move: { "r,c": [fromR, fromC] }
let motion = null;
let fresh = new Set();
let history = null;

function trackMoves(before, dir) {
  const map = {};
  const merged = [];
  for (let i = 0; i < SIZE; i++) {
    // cells of one line, ordered from the side the tiles slide towards
    const line = Array.from({ length: SIZE }, (_, j) => {
      const k = dir === 'right' || dir === 'down' ? SIZE - 1 - j : j;
      return dir === 'left' || dir === 'right' ? [i, k] : [k, i];
    });
    const tiles = line.filter(([r, c]) => before[r][c]);
    let out = 0;
    for (let t = 0; t < tiles.length; t++, out++) {
      const [r, c] = tiles[t];
      const next = tiles[t + 1];
      const key = line[out].join();
      if (next && before[next[0]][next[1]] === before[r][c]) { map[key] = next; merged.push(key); t++; }
      else map[key] = [r, c];
    }
  }
  return { map, merged };
}

function undo() {
  if (!history) return;
  state.grid = history.grid;
  state.score = history.score;
  state.over = false;
  history = null;
  motion = null;
  fresh = new Set();
  $('#score').textContent = state.score;
  render();
}

function addRandomTile() {
  const empty = [];
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (state.grid[r][c] === 0) empty.push({ r, c });
    }
  }
  if (empty.length === 0) return;
  const spot = pick(empty);
  state.grid[spot.r][spot.c] = Math.random() < 0.9 ? 2 : 4;
  fresh.add(spot.r + ',' + spot.c);
}

function slideLine(line) {
  const filtered = line.filter((v) => v !== 0);
  const out = [];
  for (let i = 0; i < filtered.length; i++) {
    if (i + 1 < filtered.length && filtered[i] === filtered[i + 1]) {
      out.push(filtered[i] * 2);
      state.score += filtered[i] * 2;
      i++;
    } else {
      out.push(filtered[i]);
    }
  }
  while (out.length < SIZE) out.push(0);
  return out;
}

function slideLeft(g) { return g.map(slideLine); }
function slideRight(g) { return g.map((line) => slideLine(line.slice().reverse()).reverse()); }
function transpose(g) {
  const res = Array.from({ length: SIZE }, () => Array(SIZE).fill(0));
  for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) res[c][r] = g[r][c];
  return res;
}

function move(dir) {
  if (state.over) return;
  const before = state.grid.map((row) => row.slice());
  const scoreBefore = state.score;
  let newGrid;
  if (dir === 'left') newGrid = slideLeft(state.grid);
  else if (dir === 'right') newGrid = slideRight(state.grid);
  else if (dir === 'up') newGrid = transpose(slideLeft(transpose(state.grid)));
  else if (dir === 'down') newGrid = transpose(slideRight(transpose(state.grid)));
  else return;

  if (JSON.stringify(newGrid) === JSON.stringify(state.grid)) return; // nothing moved
  history = { grid: before, score: scoreBefore };
  motion = trackMoves(before, dir);
  fresh = new Set(motion.merged);
  state.grid = newGrid;
  $('#score').textContent = state.score;
  if (state.score > sessionBest) {
    sessionBest = state.score;
    $('#best').textContent = sessionBest;
  }
  addRandomTile();
  render();

  if (!state.won && state.grid.flat().includes(2048)) {
    state.won = true;
    burstConfetti();
    showModal('🎉 You reached 2048!', `Your score is ${state.score}. Keep going for a new record!`, 'Keep Going', () => hideModal());
  }
  if (noMoves()) {
    state.over = true;
    showModal('😅 Game Over', `Your final score is ${state.score}.`, 'Play Again', init);
  }
}

function noMoves() {
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (state.grid[r][c] === 0) return false;
      if (c + 1 < SIZE && state.grid[r][c] === state.grid[r][c + 1]) return false;
      if (r + 1 < SIZE && state.grid[r][c] === state.grid[r + 1][c]) return false;
    }
  }
  return true;
}

function render() {
  const board = $('#board');
  board.innerHTML = '';
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const v = state.grid[r][c];
      const cell = document.createElement('div');
      cell.className = 'cell' + (v ? ' v' + v : '');
      const key = r + ',' + c;
      const from = motion && motion.map[key];
      if (v && from && (from[0] !== r || from[1] !== c)) {
        cell.style.setProperty('--dx', from[1] - c);
        cell.style.setProperty('--dy', from[0] - r);
        cell.classList.add('slide');
      } else if (v && fresh.has(key)) {
        cell.classList.add('born');
      }
      cell.textContent = v || '';
      board.appendChild(cell);
    }
  }
}

document.addEventListener('keydown', (e) => {
  if (!state) return;
  if (e.key === 'ArrowLeft') { e.preventDefault(); move('left'); }
  else if (e.key === 'ArrowRight') { e.preventDefault(); move('right'); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); move('up'); }
  else if (e.key === 'ArrowDown') { e.preventDefault(); move('down'); }
});

let swipeFrom = null;
const boardEl = $('#board');
boardEl.addEventListener('pointerdown', (e) => { swipeFrom = { x: e.clientX, y: e.clientY }; });
window.addEventListener('pointerup', (e) => {
  if (!swipeFrom) return;
  const dx = e.clientX - swipeFrom.x, dy = e.clientY - swipeFrom.y;
  swipeFrom = null;
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
  move(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
});
const undoBtn = $('#undo-btn');
if (undoBtn) undoBtn.addEventListener('click', undo);

initGameFrame({
  title: '2048',
  emoji: '🎯',
  difficulties: [],
  onRestart: init
});

init();
