'use strict';

var COLS = 15, ROWS = 11, CELL = 40, X0 = 20, Y0 = 50;
var W = 640, H = 520, BEST_KEY = 'best-marble-madness';
var WALL = 1, FLOOR = 0, GEM = 2, HOLE = 3, GOAL = 4;
var DIFFS = {
  easy: { holes: 7, time: 90 },
  medium: { holes: 10, time: 75 },
  hard: { holes: 14, time: 60 }
};

var canvas = document.getElementById('canvas');
var ctx = canvas.getContext('2d');
var state = null, raf = null, lastTime = 0;

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function idx(c, r) { return r * COLS + c; }
function readBest() { try { var v = parseInt(localStorage.getItem(BEST_KEY), 10); return isFinite(v) ? v : 0; } catch (e) { return 0; } }
function saveBest() { try { if (state.gemsGot > readBest()) localStorage.setItem(BEST_KEY, String(state.gemsGot)); } catch (e) { /* ignore */ } }
function setMessage(t) { var el = document.getElementById('message'); if (el) el.textContent = t; }
function updateStats() {
  var map = { gems: state.gemsGot + '/' + state.need, time: Math.max(0, Math.ceil(state.timeLeft)), best: Math.max(state.gemsGot, readBest()) };
  for (var k in map) { var el = document.getElementById(k); if (el) el.textContent = k === 'best' && map[k] === 0 ? '—' : String(map[k]); }
}

function buildMaze() {
  var grid = new Array(COLS * ROWS).fill(FLOOR);
  for (var c = 0; c < COLS; c++) { grid[idx(c, 0)] = WALL; grid[idx(c, ROWS - 1)] = WALL; }
  for (var r = 0; r < ROWS; r++) { grid[idx(0, r)] = WALL; grid[idx(COLS - 1, r)] = WALL; }
  state.need = 8 + state.level * 2;
  var gems = 0, guard = 0;
  while (gems < state.need && guard++ < 400) {
    var c2 = 1 + Math.floor(Math.random() * (COLS - 2));
    var r2 = 1 + Math.floor(Math.random() * (ROWS - 2));
    if (grid[idx(c2, r2)] === FLOOR) { grid[idx(c2, r2)] = GEM; gems++; }
  }
  var holes = state.cfg.holes, guard2 = 0;
  while (holes > 0 && guard2++ < 400) {
    var c3 = 1 + Math.floor(Math.random() * (COLS - 2));
    var r3 = 1 + Math.floor(Math.random() * (ROWS - 2));
    if (grid[idx(c3, r3)] === FLOOR) { grid[idx(c3, r3)] = HOLE; holes--; }
  }
  grid[idx(COLS - 2, ROWS - 2)] = GOAL;
  state.goal = { c: COLS - 2, r: ROWS - 2 };
  state.marble = { x: X0 + CELL * 1.5, y: Y0 + CELL * 1.5, vx: 0, vy: 0, r: 12 };
  return grid;
}

function init(diff) {
  if (raf) cancelAnimationFrame(raf);
  raf = null; lastTime = 0;
  var cfg = DIFFS[diff] || DIFFS.medium;
  state = {
    diff: DIFFS[diff] ? diff : 'medium', cfg: cfg,
    level: 1, lives: 3, gemsGot: 0, need: 10, best: readBest(),
    grid: [], goal: null, marble: null, timeLeft: cfg.time,
    keys: {}, status: 'playing', particles: [], flash: '', flashT: 0, over: null
  };
  state.grid = buildMaze();
  updateStats();
  setMessage('Roll with the arrow keys — collect every gem!');
  raf = requestAnimationFrame(loop);
}

function cellAt(x, y) {
  var c = Math.floor((x - X0) / CELL), r = Math.floor((y - Y0) / CELL);
  if (c < 0 || c >= COLS || r < 0 || r >= ROWS) return WALL;
  return state.grid[idx(c, r)];
}

function updateMarble(m) {
  var k = state.keys;
  var ax = (k.right ? 1 : 0) - (k.left ? 1 : 0);
  var ay = (k.down ? 1 : 0) - (k.up ? 1 : 0);
  m.vx += ax * 900 * (1 / 60);
  m.vy += ay * 900 * (1 / 60);
  m.vx *= 0.985; m.vy *= 0.985;

  var nx = m.x + m.vx * (1 / 60), ny = m.y + m.vy * (1 / 60);
  if (cellAt(nx + m.r, m.y) === WALL || cellAt(nx - m.r, m.y) === WALL) { m.vx = 0; nx = m.x; }
  if (cellAt(m.x, ny + m.r) === WALL || cellAt(m.x, ny - m.r) === WALL) { m.vy = 0; ny = m.y; }
  m.x = nx; m.y = ny;

  var c = Math.floor((m.x - X0) / CELL), r = Math.floor((m.y - Y0) / CELL);
  if (c >= 0 && c < COLS && r >= 0 && r < ROWS) {
    var v = state.grid[idx(c, r)];
    if (v === GEM) {
      state.grid[idx(c, r)] = FLOOR; state.gemsGot += 1; updateStats();
      burst(m.x, m.y, '#7cf6d8', 8);
    } else if (v === HOLE && Math.hypot(m.x - (X0 + c * CELL + CELL / 2), m.y - (Y0 + r * CELL + CELL / 2)) < 14) {
      loseLife();
    } else if (v === GOAL && state.gemsGot >= state.need) {
      nextLevel();
    }
  }
}

function loseLife() {
  state.lives -= 1; updateStats();
  state.flash = 'FELL IN A HOLE!'; state.flashT = 1;
  burst(state.marble.x, state.marble.y, '#ff8a6b', 18);
  state.marble.x = X0 + CELL * 1.5; state.marble.y = Y0 + CELL * 1.5;
  state.marble.vx = 0; state.marble.vy = 0;
  if (state.lives <= 0) gameOver('💥 Out of Marbles!');
}

function gameOver(title) {
  state.status = 'over'; saveBest();
  showModal(title, 'You collected ' + state.gemsGot + ' gems on level ' + state.level + '. Best: ' + readBest() + '.', 'Try Again', function () { init(state.diff); });
}

function nextLevel() {
  state.level += 1;
  state.gemsGot = 0;
  state.timeLeft = state.cfg.time;
  state.grid = buildMaze();
  state.flash = 'LEVEL ' + state.level + '!'; state.flashT = 1;
  updateStats();
  setMessage('Level ' + state.level + ' — ' + state.need + ' gems to go!');
}

function update(dt) {
  if (state.status !== 'playing') return;
  state.timeLeft -= dt;
  state.flashT = Math.max(0, state.flashT - dt);
  if (state.timeLeft <= 0) { gameOver('⏰ Time Up!'); return; }
  updateMarble(state.marble);
  updateStats();
  state.particles.forEach(function (q) { q.x += q.vx * dt; q.y += q.vy * dt; q.life -= dt; });
  state.particles = state.particles.filter(function (q) { return q.life > 0; });
}

function burst(x, y, color, n) {
  for (var i = 0; i < n; i++) {
    var a = Math.random() * Math.PI * 2, s = 30 + Math.random() * 120;
    state.particles.push({ x: x, y: y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.4, color: color });
  }
}

function draw() {
  var bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#141a3d'); bg.addColorStop(1, '#080719');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);

  for (var r = 0; r < ROWS; r++) for (var c = 0; c < COLS; c++) {
    var v = state.grid[idx(c, r)], x = X0 + c * CELL, y = Y0 + r * CELL;
    if (v === WALL) {
      ctx.fillStyle = '#2c3566'; ctx.fillRect(x, y, CELL, CELL);
      ctx.fillStyle = 'rgba(255,255,255,0.1)'; ctx.fillRect(x, y, CELL, 4);
    } else {
      ctx.fillStyle = (r + c) % 2 ? '#1a2148' : '#1d2550'; ctx.fillRect(x, y, CELL, CELL);
    }
    if (v === GEM) {
      ctx.fillStyle = '#7cf6d8'; ctx.beginPath();
      ctx.moveTo(x + 20, y + 11); ctx.lineTo(x + 29, y + 20); ctx.lineTo(x + 20, y + 29); ctx.lineTo(x + 11, y + 20);
      ctx.closePath(); ctx.fill();
    }
    if (v === HOLE) {
      ctx.fillStyle = '#05030c'; ctx.beginPath(); ctx.arc(x + 20, y + 20, 14, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(199,155,255,0.5)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x + 20, y + 20, 14, 0, Math.PI * 2); ctx.stroke();
    }
    if (v === GOAL) {
      ctx.fillStyle = 'rgba(255,209,102,0.9)'; ctx.beginPath(); ctx.arc(x + 20, y + 20, 13 + Math.sin(performance.now() / 200) * 2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#33505e'; ctx.font = '16px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('★', x + 20, y + 26);
    }
  }

  var m = state.marble;
  var grad = ctx.createRadialGradient(m.x - 4, m.y - 5, 2, m.x, m.y, 13);
  grad.addColorStop(0, '#ffffff'); grad.addColorStop(0.5, '#b8c8e8'); grad.addColorStop(1, '#5f76b0');
  ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2); ctx.fill();

  state.particles.forEach(function (q) {
    ctx.globalAlpha = Math.max(0, q.life * 2.5); ctx.fillStyle = q.color;
    ctx.beginPath(); ctx.arc(q.x, q.y, 3, 0, Math.PI * 2); ctx.fill();
  });
  ctx.globalAlpha = 1;

  if (state.flashT > 0) {
    ctx.globalAlpha = Math.min(1, state.flashT * 1.5); ctx.fillStyle = '#fff';
    ctx.font = '800 32px "Baloo 2", sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(state.flash, W / 2, 40); ctx.globalAlpha = 1;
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
  if (k === 'ArrowUp' || k === 'w' || k === 'W') { state.keys.up = true; e.preventDefault(); }
  if (k === 'ArrowDown' || k === 's' || k === 'S') { state.keys.down = true; e.preventDefault(); }
});
window.addEventListener('keyup', function (e) {
  if (!state) return;
  var k = e.key;
  if (k === 'ArrowLeft' || k === 'a' || k === 'A') state.keys.left = false;
  if (k === 'ArrowRight' || k === 'd' || k === 'D') state.keys.right = false;
  if (k === 'ArrowUp' || k === 'w' || k === 'W') state.keys.up = false;
  if (k === 'ArrowDown' || k === 's' || k === 'S') state.keys.down = false;
});

initGameFrame({
  title: 'Marble Madness', emoji: '🔮',
  difficulties: [{ value: 'easy', label: 'Easy' }, { value: 'medium', label: 'Medium' }, { value: 'hard', label: 'Hard' }],
  defaultDifficulty: 'medium',
  onDifficulty: function (d) { init(d); },
  onRestart: function () { init(state ? state.diff : 'medium'); }
});

init('medium');
