/* Puyo Pop — Kids Game Land */
'use strict';

const COLS = 6;
const ROWS = 12;
const CELL = 46;
const BOARD_X = 70;
const BOARD_Y = 86;
const BOARD_W = COLS * CELL;
const BOARD_H = ROWS * CELL;
const BEST_KEY = 'best-puyo-pop';

const PUYO_COLORS = [
  { main: '#ff6b6b', light: '#ffb4b4', dark: '#c93b3b' },
  { main: '#ffd34e', light: '#ffeaa6', dark: '#c99d24' },
  { main: '#5fd68b', light: '#a9f0c3', dark: '#2f9e58' },
  { main: '#5b9bff', light: '#aecbff', dark: '#2f66c9' },
  { main: '#c58bff', light: '#e4c6ff', dark: '#8d4fc4' }
];

const DIFFS = {
  easy: { fall: 780, colors: 4, label: 'Easy · 4 colours' },
  medium: { fall: 520, colors: 5, label: 'Medium · 5 colours' },
  hard: { fall: 330, colors: 5, label: 'Hard · 5 colours' }
};

let state = null;
let ctx = null;
let rafId = 0;
let lastTs = 0;
let lastDiff = 'easy';
let uiWired = false;

/* ---------- Board helpers ---------- */
function emptyBoard() {
  return new Array(ROWS * COLS).fill(-1);
}

function cellIndex(x, y) {
  return y * COLS + x;
}

function getCell(x, y) {
  if (x < 0 || x >= COLS || y < 0 || y >= ROWS) return -2;
  return state.board[cellIndex(x, y)];
}

function setCell(x, y, value) {
  if (x < 0 || x >= COLS || y < 0 || y >= ROWS) return;
  state.board[cellIndex(x, y)] = value;
}

function satelliteOf(piece) {
  const offs = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  const d = offs[piece.rot % 4];
  return { x: piece.x + d[0], y: piece.y + d[1] };
}

function pieceCells(piece) {
  const s = satelliteOf(piece);
  return [
    { x: piece.x, y: piece.y, color: piece.colors[0] },
    { x: s.x, y: s.y, color: piece.colors[1] }
  ];
}

function canPlace(x, y, rot) {
  const cells = pieceCells({ x: x, y: y, rot: rot, colors: [0, 0] });
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    if (c.x < 0 || c.x >= COLS || c.y < 0 || c.y >= ROWS) return false;
    if (getCell(c.x, c.y) !== -1) return false;
  }
  return true;
}

/* ---------- Falling piece ---------- */
function randomColor() {
  return randInt(0, state.cfg.colors - 1);
}

function spawnPiece() {
  const colors = [state.next[0], state.next[1]];
  state.next = [randomColor(), randomColor()];
  state.piece = { x: 2, y: 1, rot: 0, colors: colors };
  state.fallAcc = 0;
  if (!canPlace(2, 1, 0)) {
    gameOver();
    return false;
  }
  return true;
}

function movePiece(dx) {
  if (!state || state.status !== 'falling') return;
  const p = state.piece;
  if (canPlace(p.x + dx, p.y, p.rot)) {
    p.x += dx;
    draw();
  }
}

function rotatePiece() {
  if (!state || state.status !== 'falling') return;
  const p = state.piece;
  const next = (p.rot + 1) % 4;
  if (canPlace(p.x, p.y, next)) {
    p.rot = next;
  } else if (canPlace(p.x - 1, p.y, next)) {
    p.rot = next;
    p.x -= 1;
  } else if (canPlace(p.x + 1, p.y, next)) {
    p.rot = next;
    p.x += 1;
  } else {
    return;
  }
  draw();
}

function softDrop() {
  if (!state || state.status !== 'falling') return;
  const p = state.piece;
  if (canPlace(p.x, p.y + 1, p.rot)) {
    p.y += 1;
    state.fallAcc = 0;
    draw();
  } else {
    lockPiece();
  }
}

function hardDrop() {
  if (!state || state.status !== 'falling') return;
  const p = state.piece;
  while (canPlace(p.x, p.y + 1, p.rot)) p.y += 1;
  lockPiece();
}

function lockPiece() {
  const p = state.piece;
  pieceCells(p).forEach((c) => {
    if (c.y >= 0 && c.y < ROWS) setCell(c.x, c.y, c.color);
  });
  state.piece = null;
  resolveBoard();
}

/* ---------- Matching ---------- */
function findGroups() {
  const seen = new Array(ROWS * COLS).fill(false);
  const groups = [];
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const idx = cellIndex(x, y);
      const color = state.board[idx];
      if (color < 0 || seen[idx]) continue;
      const stack = [{ x: x, y: y }];
      const cells = [];
      seen[idx] = true;
      while (stack.length) {
        const cur = stack.pop();
        cells.push(cur);
        const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
        for (let i = 0; i < dirs.length; i++) {
          const nx = cur.x + dirs[i][0];
          const ny = cur.y + dirs[i][1];
          if (nx < 0 || nx >= COLS || ny < 0 || ny >= ROWS) continue;
          const nidx = cellIndex(nx, ny);
          if (seen[nidx]) continue;
          if (state.board[nidx] === color) {
            seen[nidx] = true;
            stack.push({ x: nx, y: ny });
          }
        }
      }
      if (cells.length >= 4) groups.push({ color: color, cells: cells });
    }
  }
  return groups;
}

function resolveBoard() {
  const groups = findGroups();
  if (!groups.length) {
    state.chain = 0;
    state.chainLabel = '';
    if (!spawnPiece()) return;
    state.status = 'falling';
    draw();
    return;
  }
  startClear(groups);
}

function startClear(groups) {
  const cells = [];
  groups.forEach((g) => g.cells.forEach((c) => cells.push(c)));
  state.chain += 1;
  state.maxChain = Math.max(state.maxChain, state.chain);
  state.clearCells = cells;
  state.clearColor = groups[0].color;
  state.clearTimer = 0.46;
  state.clearTotal = 0.46;
  state.status = 'clearing';
  const points = cells.length * 10 * state.chain;
  state.score += points;
  state.popup = {
    text: state.chain > 1 ? 'CHAIN ×' + state.chain + '  +' + points : '+' + points,
    t: 1.1,
    big: state.chain > 1
  };
  updateStats();
  if (state.chain >= 4) burstConfetti();
  draw();
}

function finishClear() {
  state.clearCells.forEach((c) => setCell(c.x, c.y, -1));
  state.clearCells = [];
  applyGravity();
  const groups = findGroups();
  if (groups.length) {
    startClear(groups);
  } else {
    state.chain = 0;
    state.chainLabel = '';
    if (spawnPiece()) state.status = 'falling';
    draw();
  }
}

function applyGravity() {
  for (let x = 0; x < COLS; x++) {
    const stack = [];
    for (let y = ROWS - 1; y >= 0; y--) {
      const v = state.board[cellIndex(x, y)];
      if (v >= 0) stack.push(v);
    }
    for (let y = ROWS - 1; y >= 0; y--) {
      const v = stack[ROWS - 1 - y];
      state.board[cellIndex(x, y)] = v === undefined ? -1 : v;
    }
  }
}

/* ---------- Game over ---------- */
function gameOver() {
  state.status = 'over';
  state.piece = null;
  const best = saveBest(state.score);
  showModal('😵 Board Full!', 'You scored ' + state.score + ' points. Best: ' + best + '.', 'Play Again', () => init(lastDiff));
  draw();
}

function saveBest(score) {
  let best = 0;
  try {
    best = Number(localStorage.getItem(BEST_KEY) || 0) || 0;
    if (score > best) {
      best = score;
      localStorage.setItem(BEST_KEY, String(best));
    }
  } catch (e) { /* ignore */ }
  const el = $('#best');
  if (el) el.textContent = best ? String(best) : '—';
  return best;
}

function updateStats() {
  const scoreEl = $('#score');
  if (scoreEl) scoreEl.textContent = String(state.score);
  const chainEl = $('#chain');
  if (chainEl) chainEl.textContent = state.chain > 1 ? '×' + state.chain : '—';
}

/* ---------- Update loop ---------- */
function update(dt) {
  if (!state) return;
  if (state.popup) {
    state.popup.t -= dt;
    if (state.popup.t <= 0) state.popup = null;
  }
  if (state.status === 'clearing') {
    state.clearTimer -= dt;
    if (state.clearTimer <= 0) finishClear();
    return;
  }
  if (state.status !== 'falling' || !state.piece) return;
  state.fallAcc += dt * 1000;
  if (state.fallAcc >= state.cfg.fall) {
    state.fallAcc = 0;
    const p = state.piece;
    if (canPlace(p.x, p.y + 1, p.rot)) {
      p.y += 1;
    } else {
      lockPiece();
    }
  }
}

function loop(ts) {
  if (!state) return;
  const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
  lastTs = ts;
  update(dt);
  draw();
  rafId = requestAnimationFrame(loop);
}

/* ---------- Drawing ---------- */
function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawPuyo(cx, cy, radius, colorIndex, opts) {
  opts = opts || {};
  const col = PUYO_COLORS[colorIndex] || PUYO_COLORS[0];
  ctx.save();
  ctx.globalAlpha = opts.alpha == null ? 1 : opts.alpha;
  if (opts.scale && opts.scale !== 1) {
    ctx.translate(cx, cy);
    ctx.scale(opts.scale, opts.scale);
    cx = 0;
    cy = 0;
  }
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.beginPath();
  ctx.ellipse(cx, cy + radius * 0.94, radius * 0.8, radius * 0.22, 0, 0, Math.PI * 2);
  ctx.fill();
  const grad = ctx.createRadialGradient(cx - radius * 0.34, cy - radius * 0.42, radius * 0.12, cx, cy, radius);
  grad.addColorStop(0, col.light);
  grad.addColorStop(0.55, col.main);
  grad.addColorStop(1, col.dark);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = Math.max(1.5, radius * 0.08);
  ctx.strokeStyle = col.dark;
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath();
  ctx.ellipse(cx - radius * 0.36, cy - radius * 0.44, radius * 0.24, radius * 0.15, -0.6, 0, Math.PI * 2);
  ctx.fill();
  const eyeY = cy - radius * 0.02;
  const eyeDx = radius * 0.3;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(cx - eyeDx, eyeY, radius * 0.2, 0, Math.PI * 2);
  ctx.arc(cx + eyeDx, eyeY, radius * 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#243042';
  ctx.beginPath();
  ctx.arc(cx - eyeDx + radius * 0.04, eyeY + radius * 0.02, radius * 0.09, 0, Math.PI * 2);
  ctx.arc(cx + eyeDx + radius * 0.04, eyeY + radius * 0.02, radius * 0.09, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,120,140,0.5)';
  ctx.beginPath();
  ctx.arc(cx - radius * 0.52, cy + radius * 0.2, radius * 0.1, 0, Math.PI * 2);
  ctx.arc(cx + radius * 0.52, cy + radius * 0.2, radius * 0.1, 0, Math.PI * 2);
  ctx.fill();
  if (opts.flash) {
    ctx.globalAlpha = opts.flash;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function ghostY() {
  const p = state.piece;
  if (!p) return 0;
  let y = p.y;
  while (canPlace(p.x, y + 1, p.rot)) y += 1;
  return y;
}

function drawNextPuyoPair() {
  const nx = BOARD_X + BOARD_W + 34;
  const ny = BOARD_Y + 78;
  ctx.save();
  ctx.font = '700 15px "Baloo 2", sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.textAlign = 'center';
  ctx.fillText('NEXT', nx + 28, BOARD_Y + 42);
  drawPuyo(nx + 28, ny, 17, state.next[1], {});
  drawPuyo(nx + 28, ny + 38, 17, state.next[0], {});
  ctx.restore();
}

function draw() {
  if (!ctx || !state) return;
  const w = 480;
  const h = 700;
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#2a2050');
  bg.addColorStop(0.55, '#1d2a4d');
  bg.addColorStop(1, '#131d38');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // soft bubbles
  ctx.save();
  ctx.globalAlpha = 0.06;
  ctx.fillStyle = '#ffffff';
  const bubbles = [[36, 130, 34], [446, 330, 26], [30, 470, 18], [452, 640, 30], [380, 60, 14]];
  for (let i = 0; i < bubbles.length; i++) {
    ctx.beginPath();
    ctx.arc(bubbles[i][0], bubbles[i][1], bubbles[i][2], 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // board well
  ctx.fillStyle = 'rgba(9, 14, 30, 0.55)';
  roundRect(BOARD_X - 10, BOARD_Y - 10, BOARD_W + 20, BOARD_H + 20, 18);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 3;
  roundRect(BOARD_X - 10, BOARD_Y - 10, BOARD_W + 20, BOARD_H + 20, 18);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.05)';
  ctx.lineWidth = 1;
  for (let x = 1; x < COLS; x++) {
    ctx.beginPath();
    ctx.moveTo(BOARD_X + x * CELL, BOARD_Y + 4);
    ctx.lineTo(BOARD_X + x * CELL, BOARD_Y + BOARD_H - 4);
    ctx.stroke();
  }
  for (let y = 1; y < ROWS; y++) {
    ctx.beginPath();
    ctx.moveTo(BOARD_X + 4, BOARD_Y + y * CELL);
    ctx.lineTo(BOARD_X + BOARD_W - 4, BOARD_Y + y * CELL);
    ctx.stroke();
  }

  // empty slots
  ctx.strokeStyle = 'rgba(255,255,255,0.055)';
  ctx.lineWidth = 1.4;
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      if (state.board[cellIndex(x, y)] >= 0) continue;
      ctx.beginPath();
      ctx.arc(BOARD_X + x * CELL + CELL / 2, BOARD_Y + y * CELL + CELL / 2, CELL * 0.32, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // settled puyos
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const v = state.board[cellIndex(x, y)];
      if (v < 0) continue;
      const cx = BOARD_X + x * CELL + CELL / 2;
      const cy = BOARD_Y + y * CELL + CELL / 2;
      const clearing = state.clearCells.some((c) => c.x === x && c.y === y);
      if (clearing) {
        const p = Math.max(0, state.clearTimer / state.clearTotal);
        drawPuyo(cx, cy, CELL * 0.4 * (0.7 + 0.3 * p), v, { flash: 0.55 * (1 - p) + 0.15, alpha: 0.5 + 0.5 * p });
      } else {
        drawPuyo(cx, cy, CELL * 0.4, v, {});
      }
    }
  }

  // ghost + falling pair
  if (state.piece && state.status === 'falling') {
    const p = state.piece;
    const gy = ghostY();
    const ghost = pieceCells({ x: p.x, y: gy, rot: p.rot, colors: p.colors });
    ghost.forEach((c) => {
      if (c.y < 0) return;
      drawPuyo(BOARD_X + c.x * CELL + CELL / 2, BOARD_Y + c.y * CELL + CELL / 2, CELL * 0.4, c.color, { alpha: 0.22 });
    });
    const cells = pieceCells(p);
    cells.forEach((c) => {
      if (c.y < 0) return;
      drawPuyo(BOARD_X + c.x * CELL + CELL / 2, BOARD_Y + c.y * CELL + CELL / 2, CELL * 0.4, c.color, {});
    });
  }

  // top danger line
  ctx.strokeStyle = 'rgba(255, 110, 110, 0.25)';
  ctx.lineWidth = 2;
  ctx.setLineDash([7, 7]);
  ctx.beginPath();
  ctx.moveTo(BOARD_X, BOARD_Y + 2 * CELL);
  ctx.lineTo(BOARD_X + BOARD_W, BOARD_Y + 2 * CELL);
  ctx.stroke();
  ctx.setLineDash([]);

  drawNextPuyoPair();

  // popup
  if (state.popup) {
    const p = state.popup;
    const life = Math.min(1, p.t / 1.1);
    ctx.save();
    ctx.globalAlpha = Math.min(1, life * 2.2);
    ctx.textAlign = 'center';
    ctx.font = (p.big ? '800 34px' : '800 26px') + ' "Baloo 2", sans-serif';
    ctx.lineWidth = 7;
    ctx.strokeStyle = 'rgba(20, 20, 40, 0.55)';
    const tx = BOARD_X + BOARD_W / 2;
    const ty = BOARD_Y + BOARD_H * 0.38;
    ctx.strokeText(p.text, tx, ty);
    ctx.fillStyle = p.big ? '#ffe066' : '#ffffff';
    ctx.fillText(p.text, tx, ty);
    ctx.restore();
  }

  // overlay when over
  if (state.status === 'over') {
    ctx.fillStyle = 'rgba(8, 10, 24, 0.55)';
    ctx.fillRect(0, 0, w, h);
  }
}

/* ---------- Setup ---------- */
function init(diff) {
  if (state && state.timer) clearInterval(state.timer);
  lastDiff = DIFFS[diff] ? diff : 'easy';
  const cfg = DIFFS[lastDiff];
  state = {
    diffKey: lastDiff,
    cfg: cfg,
    board: emptyBoard(),
    piece: null,
    next: [randInt(0, cfg.colors - 1), randInt(0, cfg.colors - 1)],
    status: 'falling',
    fallAcc: 0,
    chain: 0,
    maxChain: 0,
    score: 0,
    clearCells: [],
    clearTimer: 0,
    clearTotal: 1,
    popup: null
  };
  const canvas = $('#canvas');
  if (canvas) {
    ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.imageSmoothingEnabled = true;
    }
  }
  if (!uiWired) {
    wireControls();
    uiWired = true;
  }
  const best = saveBest(0);
  state.best = best;
  spawnPiece();
  updateStats();
  draw();
  if (!rafId) {
    lastTs = 0;
    rafId = requestAnimationFrame(loop);
  }
}

function wireControls() {
  const left = $('#left-btn');
  const right = $('#right-btn');
  const rotate = $('#rotate-btn');
  const drop = $('#drop-btn');
  if (left) left.addEventListener('click', () => movePiece(-1));
  if (right) right.addEventListener('click', () => movePiece(1));
  if (rotate) rotate.addEventListener('click', rotatePiece);
  if (drop) drop.addEventListener('click', hardDrop);

  document.addEventListener('keydown', (e) => {
    if (!state || state.status === 'over') return;
    if (e.key === 'ArrowLeft') { e.preventDefault(); movePiece(-1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); movePiece(1); }
    else if (e.key === 'ArrowUp' || e.key === 'x' || e.key === 'X') { e.preventDefault(); rotatePiece(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); softDrop(); }
    else if (e.key === ' ' || e.key === 'Spacebar') { e.preventDefault(); hardDrop(); }
  });
}

initGameFrame({
  title: 'Puyo Pop',
  emoji: '🟣',
  difficulties: [
    { value: 'easy', label: DIFFS.easy.label },
    { value: 'medium', label: DIFFS.medium.label },
    { value: 'hard', label: DIFFS.hard.label }
  ],
  defaultDifficulty: 'easy',
  onDifficulty: (value) => init(value),
  onRestart: () => init(lastDiff)
});

init('easy');
