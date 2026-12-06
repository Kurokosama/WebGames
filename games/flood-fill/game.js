'use strict';

/* Flood Fill — flood the whole board from the top-left corner before running out of moves. */

const BEST_KEY = 'best-flood-fill';
const COLORS = [
  { name: 'Sky', value: '#4dabf7' },
  { name: 'Mint', value: '#51cf66' },
  { name: 'Sun', value: '#ffd43b' },
  { name: 'Coral', value: '#ff8787' },
  { name: 'Grape', value: '#b197fc' },
  { name: 'Tangerine', value: '#ffa94d' }
];
const DIFFS = {
  easy: { size: 8, colors: 4, moves: 20 },
  medium: { size: 10, colors: 5, moves: 24 },
  hard: { size: 12, colors: 6, moves: 28 }
};

let state = null;

function nextColor(current, colorCount) {
  let index = Math.floor(Math.random() * colorCount);
  if (index === current) index = (index + 1) % colorCount;
  return index;
}

function buildBoard(cfg) {
  const board = $('#board');
  board.innerHTML = '';
  board.style.setProperty('--size', String(cfg.size));
  state.cells = [];
  for (let r = 0; r < cfg.size; r++) {
    const row = [];
    for (let c = 0; c < cfg.size; c++) {
      const cell = document.createElement('div');
      cell.className = 'ff-cell';
      cell.dataset.r = String(r);
      cell.dataset.c = String(c);
      const color = nextColor(r === 0 && c === 0 ? -1 : row[c - 1], cfg.colors);
      cell.style.background = COLORS[color].value;
      board.appendChild(cell);
      row.push({ el: cell, color, filled: (r === 0 && c === 0) });
    }
    state.cells.push(row);
  }
  state.cells[0][0].filled = true;
  state.cells[0][0].el.classList.add('filled');
}

function buildPalette(cfg) {
  const palette = $('#palette');
  palette.innerHTML = '';
  for (let i = 0; i < cfg.colors; i++) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ff-swatch';
    btn.style.background = COLORS[i].value;
    btn.setAttribute('aria-label', 'Flood with ' + COLORS[i].name);
    btn.dataset.color = String(i);
    if (i === state.cells[0][0].color) btn.classList.add('current');
    btn.addEventListener('click', () => chooseColor(i));
    palette.appendChild(btn);
  }
}

function chooseColor(color) {
  if (!state || state.over || color === state.cells[0][0].color) return;
  const cfg = DIFFS[state.diff];
  const target = state.cells[0][0].color;
  let changed = 0;

  const stack = [[0, 0]];
  const seen = new Set(['0,0']);
  while (stack.length) {
    const [r, c] = stack.pop();
    const cell = state.cells[r][c];
    if (cell.color !== target) continue;
    cell.color = color;
    cell.el.style.background = COLORS[color].value;
    cell.el.classList.remove('pop');
    void cell.el.offsetWidth;
    cell.el.classList.add('pop');
    changed++;
    const neighbours = [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]];
    for (const [nr, nc] of neighbours) {
      if (nr < 0 || nc < 0 || nr >= cfg.size || nc >= cfg.size) continue;
      const key = nr + ',' + nc;
      if (seen.has(key)) continue;
      if (state.cells[nr][nc].color === target) {
        seen.add(key);
        stack.push([nr, nc]);
      }
    }
  }

  // Any newly-connected regions that touch the flooded area join the flood.
  floodRegion(cfg);

  state.movesLeft--;
  state.movesUsed++;
  updateStats();
  if (isFull(cfg)) {
    winRound();
  } else if (state.movesLeft <= 0) {
    loseRound();
  } else if (changed === 0) {
    $('#message').textContent = 'That colour is already connected — try another one!';
  }
}

function floodRegion(cfg) {
  const flooded = state.cells.map((row) => row.map(() => false));
  const regionColor = state.cells[0][0].color;
  const queue = [[0, 0]];
  flooded[0][0] = true;
  while (queue.length) {
    const [r, c] = queue.shift();
    const cell = state.cells[r][c];
    cell.filled = true;
    cell.el.classList.add('filled');
    for (const [nr, nc] of [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]]) {
      if (nr < 0 || nc < 0 || nr >= cfg.size || nc >= cfg.size) continue;
      if (flooded[nr][nc] || state.cells[nr][nc].color !== regionColor) continue;
      flooded[nr][nc] = true;
      queue.push([nr, nc]);
    }
  }
}

function isFull(cfg) {
  const color = state.cells[0][0].color;
  for (let r = 0; r < cfg.size; r++) {
    for (let c = 0; c < cfg.size; c++) {
      if (state.cells[r][c].color !== color) return false;
    }
  }
  return true;
}

function countFilled(cfg) {
  const color = state.cells[0][0].color;
  const seen = state.cells.map((row) => row.map(() => false));
  const queue = [[0, 0]];
  seen[0][0] = true;
  let filled = 0;
  while (queue.length) {
    const [r, c] = queue.shift();
    filled++;
    for (const [nr, nc] of [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]]) {
      if (nr < 0 || nc < 0 || nr >= cfg.size || nc >= cfg.size) continue;
      if (seen[nr][nc] || state.cells[nr][nc].color !== color) continue;
      seen[nr][nc] = true;
      queue.push([nr, nc]);
    }
  }
  return filled / (cfg.size * cfg.size);
}

function updateStats() {
  const cfg = DIFFS[state.diff];
  const pct = Math.round(countFilled(cfg) * 100);
  $('#moves').textContent = String(Math.max(0, state.movesLeft));
  $('#filled').textContent = pct + '%';
  $('#best').textContent = state.best === null ? '—' : state.best + ' moves';
  const filledStat = $('#filled').parentElement;
  if (filledStat) filledStat.classList.toggle('ff-good', pct >= 60);
  const movesStat = $('#moves').parentElement;
  if (movesStat) movesStat.classList.toggle('ff-low', state.movesLeft <= 3);
  const board = $('#board');
  board.style.setProperty('--progress', pct + '%');
  const palette = $('#palette');
  for (const swatch of palette.children) {
    swatch.classList.toggle('current', Number(swatch.dataset.color) === state.cells[0][0].color);
  }
}

function winRound() {
  state.over = true;
  const used = state.movesUsed;
  if (state.best === null || used < state.best) {
    state.best = used;
    localStorage.setItem(BEST_KEY, String(used));
  }
  updateStats();
  burstConfetti();
  showModal('🌈 Flooded!', 'You filled the entire board in ' + used + ' moves with ' + state.movesLeft + ' to spare. Beautiful flooding!', 'Flood Again', () => init(state.diff));
}

function loseRound() {
  state.over = true;
  const cfg = DIFFS[state.diff];
  updateStats();
  const pct = Math.round(countFilled(cfg) * 100);
  showModal('💧 Out of moves!', 'The board is ' + pct + '% flooded. You need a few more moves — try planning bigger colour jumps!', 'Try Again', () => init(state.diff));
}

function init(diff) {
  const key = DIFFS[diff] ? diff : 'easy';
  const cfg = DIFFS[key];
  const bestRaw = parseInt(localStorage.getItem(BEST_KEY), 10);
  state = {
    diff: key,
    movesLeft: cfg.moves,
    movesUsed: 0,
    best: Number.isFinite(bestRaw) && bestRaw > 0 ? bestRaw : null,
    cells: [],
    over: false
  };
  hideModal();
  buildBoard(cfg);
  buildPalette(cfg);
  updateStats();
  $('#message').textContent = 'Flood the top-left corner and spread across the whole board!';
}

initGameFrame({
  title: 'Flood Fill',
  difficulties: [
    { value: 'easy', label: 'Easy · 8×8 · 4 colours' },
    { value: 'medium', label: 'Medium · 10×10 · 5 colours' },
    { value: 'hard', label: 'Hard · 12×12 · 6 colours' }
  ],
  defaultDifficulty: 'easy',
  onDifficulty: (d) => init(d),
  onRestart: () => { if (state) init(state.diff); }
});

init('easy');
