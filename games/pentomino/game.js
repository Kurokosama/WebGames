'use strict';

var W = 620, H = 540, COLS = 6, ROWS = 6, CELL = 62, X0 = (W - COLS * CELL) / 2, Y0 = 96;
var BEST_KEY = 'best-pentomino';

var SHAPES = [
  { name: 'P', color: '#7cf6d8', cells: [[0, 0], [1, 0], [0, 1], [1, 1], [0, 2]] },
  { name: 'L', color: '#f6c453', cells: [[0, 0], [0, 1], [0, 2], [0, 3], [1, 3]] },
  { name: 'T', color: '#ff8a6b', cells: [[0, 0], [1, 0], [2, 0], [1, 1], [1, 2]] },
  { name: 'V', color: '#9b7edb', cells: [[0, 0], [0, 1], [0, 2], [1, 2], [2, 2]] },
  { name: 'Z', color: '#f47ba1', cells: [[0, 0], [1, 0], [1, 1], [1, 2], [2, 2]] },
  { name: 'X', color: '#4a90c4', cells: [[1, 0], [0, 1], [1, 1], [2, 1], [1, 2]] }
];

var canvas = document.getElementById('canvas');
var ctx = canvas.getContext('2d');
var state = null, raf = null, lastTime = 0;

function readBest() { try { var v = parseInt(localStorage.getItem(BEST_KEY), 10); return isFinite(v) ? v : 0; } catch (e) { return 0; } }
function setMessage(t) { var el = document.getElementById('message'); if (el) el.textContent = t; }
function updateStats() {
  var map = { pieces: state.placed + '/6', time: state.placed >= 6 ? '-' : Math.ceil(state.seconds), best: state.best || readBest() };
  for (var k in map) { var el = document.getElementById(k); if (el) el.textContent = k === 'best' && !map[k] ? '—' : String(map[k]); }
}

function rotateCells(cells, rot) {
  var out = cells.map(function (c) { return c.slice(); });
  var times = ((rot / 90) % 4 + 4) % 4;
  for (var t = 0; t < times; t++) {
    var maxR = Math.max.apply(null, out.map(function (c) { return c[0]; }));
    var maxC = Math.max.apply(null, out.map(function (c) { return c[1]; }));
    out = out.map(function (c) { return [c[1], maxR - c[0]]; });
    void maxC;
  }
  return out;
}

function bounds(cells) {
  var minR = 99, maxR = -1, minC = 99, maxC = -1;
  cells.forEach(function (c) {
    minR = Math.min(minR, c[0]); maxR = Math.max(maxR, c[0]);
    minC = Math.min(minC, c[1]); maxC = Math.max(maxC, c[1]);
  });
  return { minR: minR, maxR: maxR, minC: minC, maxC: maxC, w: maxC - minC + 1, h: maxR - minR + 1 };
}

function makePieces() {
  var spots = [[90, 430], [210, 430], [330, 430], [450, 430], [140, 500], [360, 500]];
  return SHAPES.map(function (def, i) {
    return { id: i, name: def.name, color: def.color, cells: def.cells, rot: 0,
      x: spots[i][0], y: spots[i][1], placed: false, row: -1, col: -1 };
  });
}

function init(diff) {
  if (raf) cancelAnimationFrame(raf);
  raf = null; lastTime = 0;
  state = {
    diff: diff || 'medium', board: new Array(COLS * ROWS).fill(null), pieces: makePieces(),
    dragging: null, dragDX: 0, dragDY: 0, dragStartX: 0, dragStartY: 0, moved: false,
    placed: 0, seconds: 0, best: readBest(), status: 'playing', particles: []
  };
  updateStats();
  setMessage('Drag the six pentominoes onto the 6×6 board. Tap a piece to rotate it!');
  raf = requestAnimationFrame(loop);
}

function cellSize() { return CELL; }
function pieceDims(p) { return bounds(rotateCells(p.cells, p.rot)); }

function cellsAt(p, row, col) {
  var b = pieceDims(p);
  return rotateCells(p.cells, p.rot).map(function (c) { return { r: row + c[0] - b.minR, c: col + c[1] - b.minC }; });
}

function canPlace(p, row, col) {
  var cells = cellsAt(p, row, col);
  for (var i = 0; i < cells.length; i++) {
    var rr = cells[i].r, cc = cells[i].c;
    if (rr < 0 || rr >= ROWS || cc < 0 || cc >= COLS) return false;
    if (state.board[rr * COLS + cc] !== null) return false;
  }
  return true;
}

function placePiece(p, row, col) {
  var cells = cellsAt(p, row, col);
  cells.forEach(function (c) { state.board[c.r * COLS + c.c] = p.id; });
  p.placed = true; p.row = row; p.col = col;
  state.placed += 1;
  updateStats();
  burst(X0 + (col + 0.5) * CELL, Y0 + (row + 0.5) * CELL, p.color, 12);
  setMessage('Placed the ' + p.name + ' piece.');
  if (state.placed >= SHAPES.length) win();
}

function win() {
  state.status = 'over';
  state.best = state.best ? Math.min(state.best, Math.ceil(state.seconds)) : Math.ceil(state.seconds);
  try { localStorage.setItem(BEST_KEY, String(state.best)); } catch (e) { /* ignore */ }
  updateStats();
  burstConfetti(40);
  showModal('🎉 Pentomino Perfect!', 'You fitted all six pieces in ' + Math.ceil(state.seconds) + ' seconds. Best: ' + state.best + ' s.', 'Play Again', function () { init(state.diff); });
}

function burst(x, y, color, n) {
  for (var i = 0; i < n; i++) {
    var a = Math.random() * Math.PI * 2, s = 40 + Math.random() * 110;
    state.particles.push({ x: x, y: y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.5, color: color });
  }
}

function canvasPos(e) {
  var rect = canvas.getBoundingClientRect();
  return { x: (e.clientX - rect.left) * (W / rect.width), y: (e.clientY - rect.top) * (H / rect.height) };
}

function pieceHit(p, x, y) {
  var b = pieceDims(p);
  var w = b.w * CELL, h = b.h * CELL;
  return x > p.x - w / 2 - 8 && x < p.x + w / 2 + 8 && y > p.y - h / 2 - 8 && y < p.y + h / 2 + 8;
}

function onDown(e) {
  if (!state || state.status !== 'playing') return;
  var pos = canvasPos(e);
  for (var i = state.pieces.length - 1; i >= 0; i--) {
    var p = state.pieces[i];
    if (p.placed) continue;
    if (pieceHit(p, pos.x, pos.y)) {
      state.dragging = p;
      state.dragDX = p.x - pos.x; state.dragDY = p.y - pos.y;
      state.dragStartX = pos.x; state.dragStartY = pos.y;
      state.moved = false;
      state.pieces.splice(i, 1); state.pieces.push(p);
      return;
    }
  }
}

function onMove(e) {
  if (!state || !state.dragging) return;
  var pos = canvasPos(e);
  if (Math.abs(pos.x - state.dragStartX) > 6 || Math.abs(pos.y - state.dragStartY) > 6) state.moved = true;
  state.dragging.x = pos.x + state.dragDX;
  state.dragging.y = pos.y + state.dragDY;
}

function onUp() {
  if (!state || !state.dragging) return;
  var p = state.dragging;
  state.dragging = null;
  if (!state.moved) { p.rot = (p.rot + 90) % 360; setMessage('Rotated the ' + p.name + ' piece.'); return; }

  var b = pieceDims(p);
  var left = p.x - (b.w * CELL) / 2, top = p.y - (b.h * CELL) / 2;
  var col = Math.round((left - X0) / CELL), row = Math.round((top - Y0) / CELL);
  if (left > X0 - CELL && left < X0 + COLS * CELL && top > Y0 - CELL && top < Y0 + ROWS * CELL && canPlace(p, row, col)) {
    placePiece(p, row, col);
  } else {
    var spot = [[90, 430], [210, 430], [330, 430], [450, 430], [140, 500], [360, 500]][p.id];
    p.x = spot[0]; p.y = spot[1];
    setMessage('That does not fit there — try another spot.');
  }
}

function drawBoardCell(x, y, fill, stroke) {
  ctx.fillStyle = fill;
  ctx.strokeStyle = stroke || 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(x + 2, y + 2, CELL - 4, CELL - 4, 8) : ctx.rect(x + 2, y + 2, CELL - 4, CELL - 4);
  ctx.fill(); ctx.stroke();
}

function drawPiece(p, x, y) {
  var cells = rotateCells(p.cells, p.rot);
  var b = bounds(cells);
  var gw = b.w * CELL, gh = b.h * CELL;
  var ox = x - gw / 2, oy = y - gh / 2;
  cells.forEach(function (c) {
    var cx = ox + (c[1] - b.minC) * CELL, cy = oy + (c[0] - b.minR) * CELL;
    ctx.fillStyle = p.color;
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(cx + 1, cy + 1, CELL - 2, CELL - 2, 8) : ctx.rect(cx + 1, cy + 1, CELL - 2, CELL - 2);
    ctx.fill(); ctx.stroke();
  });
}

function draw() {
  var bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#182244'); bg.addColorStop(1, '#0a0c1e');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);

  for (var r = 0; r < ROWS; r++) for (var c = 0; c < COLS; c++) {
    var id = state.board[r * COLS + c];
    var color = id === null ? 'rgba(255,255,255,0.08)' : SHAPES[id].color;
    drawBoardCell(X0 + c * CELL, Y0 + r * CELL, color);
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 3;
  ctx.strokeRect(X0, Y0, COLS * CELL, ROWS * CELL);

  state.pieces.forEach(function (p) {
    if (p.placed) return;
    drawPiece(p, p.x, p.y);
  });

  state.particles.forEach(function (q) {
    ctx.globalAlpha = Math.max(0, q.life * 2);
    ctx.fillStyle = q.color;
    ctx.beginPath(); ctx.arc(q.x, q.y, 3, 0, Math.PI * 2); ctx.fill();
  });
  ctx.globalAlpha = 1;
}

function loop(now) {
  var dt = lastTime ? Math.min((now - lastTime) / 1000, 0.05) : 0.016;
  lastTime = now;
  if (state) {
    if (state.status === 'playing') state.seconds += dt;
    state.particles.forEach(function (q) { q.x += q.vx * dt; q.y += q.vy * dt; q.life -= dt; });
    state.particles = state.particles.filter(function (q) { return q.life > 0; });
    draw();
    updateStats();
  }
  raf = requestAnimationFrame(loop);
}

canvas.addEventListener('pointerdown', onDown);
canvas.addEventListener('pointermove', onMove);
canvas.addEventListener('pointerup', onUp);
canvas.addEventListener('pointercancel', function () { if (state) state.dragging = null; });

initGameFrame({
  title: 'Pentomino', emoji: '🧩',
  difficulties: [{ value: 'easy', label: 'Easy' }, { value: 'medium', label: 'Medium' }, { value: 'hard', label: 'Hard' }],
  defaultDifficulty: 'medium',
  onDifficulty: function (d) { init(d); },
  onRestart: function () { init(state ? state.diff : 'medium'); }
});

init('medium');
