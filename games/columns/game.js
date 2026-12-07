'use strict';

var COLS = 6, ROWS = 13, CELL = 30, X0 = 110, Y0 = 62;
var W = 400, H = 560, BEST_KEY = 'best-columns';
var COLORS = ['#7cf6d8', '#ff8a6b', '#ffd166', '#c79bff', '#8fd0ff'];
var DIFFS = {
  easy: { colors: 3, speed: 0.72 },
  medium: { colors: 4, speed: 0.6 },
  hard: { colors: 5, speed: 0.5 }
};

var canvas = document.getElementById('canvas');
var ctx = canvas.getContext('2d');
var state = null, raf = null, lastTime = 0;

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function readBest() { try { var v = parseInt(localStorage.getItem(BEST_KEY), 10); return isFinite(v) ? v : 0; } catch (e) { return 0; } }
function saveBest() { try { if (state.score > readBest()) localStorage.setItem(BEST_KEY, String(state.score)); } catch (e) { /* ignore */ } }
function setMessage(t) { var el = document.getElementById('message'); if (el) el.textContent = t; }
function updateStats() {
  var map = { score: state.score, lines: state.lines, level: state.level, best: Math.max(state.best, state.score) };
  for (var k in map) { var el = document.getElementById(k); if (el) el.textContent = k === 'best' && map[k] === 0 ? '—' : String(map[k]); }
}

function init(diff) {
  if (raf) cancelAnimationFrame(raf);
  raf = null; lastTime = 0;
  var cfg = DIFFS[diff] || DIFFS.medium;
  state = {
    diff: DIFFS[diff] ? diff : 'medium', cfg: cfg,
    score: 0, lines: 0, level: 1, best: readBest(),
    board: [], piece: null, keys: {}, dropT: 0, moveCd: 0,
    status: 'playing', flash: '', flashT: 0, clears: 0, particles: []
  };
  state.board = [];
  for (var r = 0; r < ROWS; r++) { state.board.push(new Array(COLS).fill(-1)); }
  spawnPiece();
  updateStats();
  setMessage('Match three gems in a row!');
  raf = requestAnimationFrame(loop);
}

function randColor() { return Math.floor(Math.random() * state.cfg.colors); }

function spawnPiece() {
  state.piece = { c: Math.floor(COLS / 2), r: -2, colors: [randColor(), randColor(), randColor()] };
  state.dropT = 0;
  if (!canMove(0, 0)) {
    state.status = 'over';
    saveBest();
    showModal('💥 Game Over!', 'You scored ' + state.score + ' points across ' + state.lines + ' lines. Best: ' + readBest() + '.', 'Try Again', function () { init(state.diff); });
  }
}

function fits(c, r, colors) {
  for (var i = 0; i < 3; i++) {
    var rr = r + i;
    if (rr >= 0 && (rr >= ROWS || state.board[rr][c] !== -1)) return false;
  }
  return true;
}

function canMove(dc, dr) {
  var p = state.piece;
  if (!p) return false;
  return fits(p.c + dc, p.r + dr, p.colors);
}

function movePiece(dc, dr) {
  var p = state.piece;
  if (!p) return false;
  if (fits(p.c + dc, p.r + dr, p.colors)) { p.c += dc; p.r += dr; return true; }
  return false;
}

function rotate() {
  var p = state.piece;
  if (!p) return;
  var first = p.colors.shift();
  p.colors.push(first);
}

function lockPiece() {
  var p = state.piece;
  for (var i = 0; i < 3; i++) { var rr = p.r + i; if (rr >= 0) state.board[rr][p.c] = p.colors[i]; }
  state.piece = null;
  resolveMatches(1);
  spawnPiece();
}

function resolveMatches(chain) {
  var clear = [];
  for (var r = 0; r < ROWS; r++) for (var c = 0; c < COLS; c++) {
    var v = state.board[r][c];
    if (v < 0) continue;
    for (var d = 0; d < 4; d++) {
      var dc = [0, 1, 1, 1][d], dr = [1, 0, 1, -1][d];
      var len = 1;
      while (c - dc * len >= 0 && c - dc * len < COLS && r - dr * len >= 0 && r - dr * len < ROWS && state.board[r - dr * len][c - dc * len] === v) len++;
      var fwd = 0;
      while (c + dc * (fwd + 1) >= 0 && c + dc * (fwd + 1) < COLS && r + dr * (fwd + 1) >= 0 && r + dr * (fwd + 1) < ROWS && state.board[r + dr * (fwd + 1)][c + dc * (fwd + 1)] === v) fwd++;
      if (len + fwd >= 3) {
        for (var k = -len + 1; k <= fwd; k++) clear.push(r + dr * k, c + dc * k);
      }
    }
  }
  var unique = {};
  for (var i = 0; i < clear.length; i += 2) unique[clear[i] + ',' + clear[i + 1]] = true;
  var cells = Object.keys(unique).map(function (k) { return k.split(',').map(Number); });

  if (!cells.length) return;

  cells.forEach(function (rc) {
    var r = rc[0], c = rc[1];
    state.board[r][c] = -1;
    for (var q = 0; q < 5; q++) {
      var a = Math.random() * Math.PI * 2, s = 30 + Math.random() * 120;
      state.particles.push({ x: X0 + c * CELL + CELL / 2, y: Y0 + r * CELL + CELL / 2, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.4, color: COLORS[(rc[0] + rc[1]) % COLORS.length] });
    }
  });
  state.score += cells.length * 10 * chain * state.level;
  state.lines += cells.length;
  state.clears += 1;
  state.flash = chain > 1 ? 'CHAIN ×' + chain + '!' : 'CLEAR!';
  state.flashT = 0.7;

  // compact columns
  for (var c = 0; c < COLS; c++) {
    var write = ROWS - 1;
    for (var r = ROWS - 1; r >= 0; r--) {
      if (state.board[r][c] >= 0) {
        var v = state.board[r][c];
        state.board[r][c] = -1;
        state.board[write][c] = v;
        write--;
      }
    }
  }
  state.level = 1 + Math.floor(state.lines / 10);
  updateStats();
  if (state.piece === null) resolveMatches(chain + 1);
}

function activeSpeed() { return Math.max(0.16, state.cfg.speed - (state.level - 1) * 0.05); }

function update(dt) {
  if (state.status !== 'playing') return;
  state.flashT = Math.max(0, state.flashT - dt);
  state.moveCd -= dt;

  var p = state.piece;
  if (p) {
    state.dropT += dt;
    if (state.dropT >= activeSpeed()) {
      state.dropT = 0;
      if (!movePiece(0, 1)) lockPiece();
    }
    if (state.keys.left && state.moveCd <= 0) { if (movePiece(-1, 0)) state.moveCd = 0.12; }
    if (state.keys.right && state.moveCd <= 0) { if (movePiece(1, 0)) state.moveCd = 0.12; }
    if (state.keys.down && state.moveCd <= 0) { if (movePiece(0, 1)) state.moveCd = 0.06; else lockPiece(); }
  }

  state.particles.forEach(function (q) { q.x += q.vx * dt; q.y += q.vy * dt; q.life -= dt; });
  state.particles = state.particles.filter(function (q) { return q.life > 0; });
}

function roundRect(x, y, w, h, r) { ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h); }

function drawBlock(x, y, color, size) {
  ctx.fillStyle = color;
  roundRect(x + 2, y + 2, size - 4, size - 4, 6); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  roundRect(x + 5, y + 5, size - 16, 5, 2); ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  roundRect(x + 5, y + size - 9, size - 10, 4, 2); ctx.fill();
}

function draw() {
  var bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#241a3d'); bg.addColorStop(1, '#110b20');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  roundRect(X0 - 8, Y0 - 8, COLS * CELL + 16, ROWS * CELL + 16, 14); ctx.fill();

  for (var r = 0; r < ROWS; r++) for (var c = 0; c < COLS; c++) {
    var x = X0 + c * CELL, y = Y0 + r * CELL;
    ctx.strokeStyle = 'rgba(255,255,255,0.05)'; ctx.strokeRect(x, y, CELL, CELL);
    var v = state.board[r][c];
    if (v >= 0) drawBlock(x, y, COLORS[v % COLORS.length], CELL);
  }

  var p = state.piece;
  if (p) {
    for (var i = 0; i < 3; i++) {
      var rr = p.r + i;
      if (rr < 0 || rr >= ROWS) continue;
      drawBlock(X0 + p.c * CELL, Y0 + rr * CELL, COLORS[p.colors[i] % COLORS.length], CELL);
    }
  }

  state.particles.forEach(function (q) {
    ctx.globalAlpha = Math.max(0, q.life * 2.5); ctx.fillStyle = q.color;
    ctx.beginPath(); ctx.arc(q.x, q.y, 3, 0, Math.PI * 2); ctx.fill();
  });
  ctx.globalAlpha = 1;

  ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.font = '700 14px "Baloo 2", sans-serif'; ctx.textAlign = 'left';
  ctx.fillText('Level ' + state.level + ' · ' + state.lines + ' gems cleared', 20, 32);

  if (state.flashT > 0) {
    ctx.globalAlpha = Math.min(1, state.flashT * 1.8); ctx.fillStyle = '#fff';
    ctx.font = '800 28px "Baloo 2", sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(state.flash, W / 2, 34); ctx.globalAlpha = 1;
  }
}

function loop(now) {
  var dt = lastTime ? Math.min((now - lastTime) / 1000, 0.05) : 0.016;
  lastTime = now;
  if (state) { update(dt); draw(); }
  raf = requestAnimationFrame(loop);
}

window.addEventListener('keydown', function (e) {
  if (!state) return;
  var k = e.key;
  if (k === 'ArrowLeft' || k === 'a' || k === 'A') { state.keys.left = true; e.preventDefault(); }
  if (k === 'ArrowRight' || k === 'd' || k === 'D') { state.keys.right = true; e.preventDefault(); }
  if (k === 'ArrowDown' || k === 's' || k === 'S') { state.keys.down = true; e.preventDefault(); }
  if (k === 'ArrowUp' || k === 'w' || k === 'W' || k === ' ') { rotate(); e.preventDefault(); }
});
window.addEventListener('keyup', function (e) {
  if (!state) return;
  var k = e.key;
  if (k === 'ArrowLeft' || k === 'a' || k === 'A') state.keys.left = false;
  if (k === 'ArrowRight' || k === 'd' || k === 'D') state.keys.right = false;
  if (k === 'ArrowDown' || k === 's' || k === 'S') state.keys.down = false;
});

initGameFrame({
  title: 'Columns', emoji: '🧱',
  difficulties: [{ value: 'easy', label: 'Easy' }, { value: 'medium', label: 'Medium' }, { value: 'hard', label: 'Hard' }],
  defaultDifficulty: 'medium',
  onDifficulty: function (d) { init(d); },
  onRestart: function () { init(state ? state.diff : 'medium'); }
});

init('medium');
