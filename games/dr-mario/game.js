'use strict';

var COLS = 8, ROWS = 16, CELL = 26, X0 = 96, Y0 = 88;
var W = 400, H = 560, BEST_KEY = 'best-dr-mario';
var COLORS = ['#ff8a6b', '#7cf6d8', '#ffd166', '#c79bff'];
var DIFFS = {
  easy: { viruses: 6, speed: 0.75 },
  medium: { viruses: 9, speed: 0.6 },
  hard: { viruses: 12, speed: 0.48 }
};

var canvas = document.getElementById('canvas');
var ctx = canvas.getContext('2d');
var state = null, raf = null, lastTime = 0;

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function readBest() { try { var v = parseInt(localStorage.getItem(BEST_KEY), 10); return isFinite(v) ? v : 0; } catch (e) { return 0; } }
function saveBest() { try { if (state.score > readBest()) localStorage.setItem(BEST_KEY, String(state.score)); } catch (e) { /* ignore */ } }
function setMessage(t) { var el = document.getElementById('message'); if (el) el.textContent = t; }
function updateStats() {
  var map = { score: state.score, level: state.level, viruses: state.virusesLeft, best: Math.max(state.best, state.score) };
  for (var k in map) { var el = document.getElementById(k); if (el) el.textContent = k === 'best' && map[k] === 0 ? '—' : String(map[k]); }
}

function init(diff) {
  if (raf) cancelAnimationFrame(raf);
  raf = null; lastTime = 0;
  var cfg = DIFFS[diff] || DIFFS.medium;
  state = {
    diff: DIFFS[diff] ? diff : 'medium', cfg: cfg,
    score: 0, level: 1, best: readBest(),
    board: [], viruses: [], piece: null, next: null,
    dropT: 0, moveCd: 0, keys: {}, status: 'playing',
    flash: '', flashT: 0, particles: []
  };
  for (var r = 0; r < ROWS; r++) state.board.push(new Array(COLS).fill(null));
  buildViruses(cfg.viruses);
  state.next = randomPair();
  spawnPiece();
  updateStats();
  setMessage('Match four colours to clear the viruses!');
  raf = requestAnimationFrame(loop);
}

function buildViruses(count) {
  state.viruses = [];
  var guard = 0;
  while (state.viruses.length < count && guard++ < 300) {
    var r = ROWS - 1 - Math.floor(Math.random() * 5);
    var c = Math.floor(Math.random() * COLS);
    if (state.board[r][c]) continue;
    state.viruses.push({ r: r, c: c, color: Math.floor(Math.random() * COLORS.length) });
  }
  state.virusesLeft = state.viruses.length;
}

function randomPair() { return [Math.floor(Math.random() * COLORS.length), Math.floor(Math.random() * COLORS.length)]; }

function spawnPiece() {
  var pair = state.next || randomPair();
  state.next = randomPair();
  state.piece = { r: 0, c: 3, pair: pair.slice(), horiz: false };
  if (occupied(0, 3) || occupied(1, 3)) {
    state.status = 'over'; saveBest();
    showModal('💥 Game Over!', 'You scored ' + state.score + ' points on level ' + state.level + '. Best: ' + readBest() + '.', 'Try Again', function () { init(state.diff); });
  }
  state.dropT = 0;
}

function occupied(r, c) {
  if (r < 0 || r >= ROWS || c < 0 || c >= COLS) return true;
  if (state.board[r][c]) return true;
  for (var i = 0; i < state.viruses.length; i++) if (state.viruses[i].r === r && state.viruses[i].c === c) return true;
  return false;
}

function pieceCells(p) {
  if (!p) return [];
  return p.horiz
    ? [{ r: p.r, c: p.c, color: p.pair[0] }, { r: p.r, c: p.c + 1, color: p.pair[1] }]
    : [{ r: p.r, c: p.c, color: p.pair[0] }, { r: p.r + 1, c: p.c, color: p.pair[1] }];
}

function cellsFit(cells) {
  return cells.every(function (cell) {
    if (cell.r < 0 || cell.r >= ROWS || cell.c < 0 || cell.c >= COLS) return false;
    if (state.board[cell.r][cell.c]) return false;
    for (var i = 0; i < state.viruses.length; i++) if (state.viruses[i].r === cell.r && state.viruses[i].c === cell.c) return false;
    return true;
  });
}

function tryMove(dc, dr) {
  var p = state.piece;
  if (!p) return false;
  var test = { r: p.r + dr, c: p.c + dc, pair: p.pair, horiz: p.horiz };
  if (cellsFit(pieceCells(test))) { p.r = test.r; p.c = test.c; return true; }
  return false;
}

function rotatePiece() {
  var p = state.piece;
  if (!p) return;
  p.horiz = !p.horiz;
  if (!cellsFit(pieceCells(p))) {
    p.c = Math.max(0, Math.min(COLS - (p.horiz ? 2 : 1), p.c - (p.horiz ? 0 : 1)));
    p.horiz = !p.horiz;
  }
}

function lockPiece() {
  var p = state.piece;
  if (!p) return;
  pieceCells(p).forEach(function (cell) { state.board[cell.r][cell.c] = cell.color; });
  state.piece = null;
  resolveMatches(1);
  checkViruses();
  spawnPiece();
}

function clearCell(r, c) {
  var color = state.board[r][c];
  state.board[r][c] = null;
  state.score += 15;
  for (var i = 0; i < state.viruses.length; i++) {
    if (state.viruses[i].r === r && state.viruses[i].c === c) {
      state.viruses.splice(i, 1);
      state.score += 100;
      state.virusesLeft = state.viruses.length;
      burst(X0 + c * CELL + CELL / 2, Y0 + r * CELL + CELL / 2, '#ffd166', 12);
      break;
    }
  }
  if (color !== null) burst(X0 + c * CELL + CELL / 2, Y0 + r * CELL + CELL / 2, COLORS[color], 5);
}

function gridColor(r, c) {
  if (state.board[r][c] !== null) return state.board[r][c];
  for (var i = 0; i < state.viruses.length; i++) if (state.viruses[i].r === r && state.viruses[i].c === c) return state.viruses[i].color;
  return -1;
}

function resolveMatches(chain) {
  var found = {};
  var dirs = [[0, 1], [1, 0], [1, 1], [1, -1]];
  for (var r = 0; r < ROWS; r++) for (var c = 0; c < COLS; c++) {
    var v = gridColor(r, c);
    if (v < 0) continue;
    for (var d = 0; d < 4; d++) {
      var dc = dirs[d][0], dr = dirs[d][1];
      var pr = r - dr, pc = c - dc;
      if (pr >= 0 && pr < ROWS && pc >= 0 && pc < COLS && gridColor(pr, pc) === v) continue;
      var len = 0;
      var rr = r, cc = c;
      while (rr >= 0 && rr < ROWS && cc >= 0 && cc < COLS && gridColor(rr, cc) === v) { len++; rr += dr; cc += dc; }
      if (len >= 4) {
        for (var k = 0; k < len; k++) found[(r + dr * k) + ',' + (c + dc * k)] = true;
      }
    }
  }
  var keys = Object.keys(found);
  if (!keys.length) return;
  keys.forEach(function (key) { var rc = key.split(',').map(Number); clearCell(rc[0], rc[1]); });
  state.flash = chain > 1 ? 'CHAIN ×' + chain + '!' : 'CLEAR!';
  state.flashT = 0.7;
  updateStats();
  resolveMatches(chain + 1);
}

function checkViruses() {
  if (state.viruses.length === 0) {
    state.level += 1; state.score += 300;
    for (var r = 0; r < ROWS; r++) state.board[r] = new Array(COLS).fill(null);
    buildViruses(state.cfg.viruses + state.level * 2);
    state.flash = 'LEVEL ' + state.level + '!'; state.flashT = 1.1;
    updateStats();
  }
}

function activeSpeed() { return Math.max(0.14, state.cfg.speed - (state.level - 1) * 0.04); }

function update(dt) {
  if (state.status !== 'playing') return;
  state.flashT = Math.max(0, state.flashT - dt);
  state.moveCd -= dt;
  var p = state.piece;
  if (p) {
    state.dropT += dt;
    if (state.dropT >= activeSpeed()) { state.dropT = 0; if (!tryMove(0, 1)) lockPiece(); }
    if (state.keys.left && state.moveCd <= 0) { if (tryMove(-1, 0)) state.moveCd = 0.11; }
    if (state.keys.right && state.moveCd <= 0) { if (tryMove(1, 0)) state.moveCd = 0.11; }
    if (state.keys.down && state.moveCd <= 0) { if (tryMove(0, 1)) state.moveCd = 0.05; else lockPiece(); }
  }
  state.particles.forEach(function (q) { q.x += q.vx * dt; q.y += q.vy * dt; q.life -= dt; });
  state.particles = state.particles.filter(function (q) { return q.life > 0; });
}

function burst(x, y, color, n) {
  for (var i = 0; i < n; i++) {
    var a = Math.random() * Math.PI * 2, s = 30 + Math.random() * 120;
    state.particles.push({ x: x, y: y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.45, color: color });
  }
}

function roundRect(x, y, w, h, r) { ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h); }

function draw() {
  var bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#20143d'); bg.addColorStop(1, '#100a1f');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = 'rgba(255,255,255,0.07)';
  roundRect(X0 - 8, Y0 - 8, COLS * CELL + 16, ROWS * CELL + 16, 14); ctx.fill();

  for (var r = 0; r < ROWS; r++) for (var c = 0; c < COLS; c++) {
    var v = gridColor(r, c);
    var x = X0 + c * CELL, y = Y0 + r * CELL;
    ctx.strokeStyle = 'rgba(255,255,255,0.05)'; ctx.strokeRect(x, y, CELL, CELL);
    if (v >= 0) {
      ctx.fillStyle = COLORS[v % COLORS.length];
      roundRect(x + 2, y + 2, CELL - 4, CELL - 4, 8); ctx.fill();
      var isVirus = state.viruses.some(function (vv) { return vv.r === r && vv.c === c; });
      if (isVirus) {
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.beginPath(); ctx.arc(x + 9, y + 10, 2.4, 0, Math.PI * 2); ctx.arc(x + CELL - 9, y + 10, 2.4, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.arc(x + CELL / 2, y + CELL - 10, 4, Math.PI, 0); ctx.stroke();
      }
    }
  }

  var p = state.piece;
  if (p) {
    pieceCells(p).forEach(function (cell) {
      var x = X0 + cell.c * CELL, y = Y0 + cell.r * CELL;
      ctx.fillStyle = COLORS[cell.color % COLORS.length];
      roundRect(x + 2, y + 2, CELL - 4, CELL - 4, 8); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.4)';
      roundRect(x + 6, y + 5, CELL - 16, 4, 2); ctx.fill();
    });
  }

  state.particles.forEach(function (q) {
    ctx.globalAlpha = Math.max(0, q.life * 2.5); ctx.fillStyle = q.color;
    ctx.beginPath(); ctx.arc(q.x, q.y, 3, 0, Math.PI * 2); ctx.fill();
  });
  ctx.globalAlpha = 1;

  ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.font = '700 14px "Baloo 2", sans-serif'; ctx.textAlign = 'left';
  ctx.fillText('Viruses left: ' + state.virusesLeft, X0 - 4, Y0 - 16);

  if (state.flashT > 0) {
    ctx.globalAlpha = Math.min(1, state.flashT * 1.8); ctx.fillStyle = '#fff';
    ctx.font = '800 28px "Baloo 2", sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(state.flash, W / 2, 46); ctx.globalAlpha = 1;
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
  if (k === 'ArrowUp' || k === 'w' || k === 'W' || k === ' ') { rotatePiece(); e.preventDefault(); }
});
window.addEventListener('keyup', function (e) {
  if (!state) return;
  var k = e.key;
  if (k === 'ArrowLeft' || k === 'a' || k === 'A') state.keys.left = false;
  if (k === 'ArrowRight' || k === 'd' || k === 'D') state.keys.right = false;
  if (k === 'ArrowDown' || k === 's' || k === 'S') state.keys.down = false;
});

initGameFrame({
  title: 'Dr. Mario', emoji: '💊',
  difficulties: [{ value: 'easy', label: 'Easy' }, { value: 'medium', label: 'Medium' }, { value: 'hard', label: 'Hard' }],
  defaultDifficulty: 'medium',
  onDifficulty: function (d) { init(d); },
  onRestart: function () { init(state ? state.diff : 'medium'); }
});

init('medium');
