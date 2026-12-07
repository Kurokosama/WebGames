'use strict';

var COLS = 20, ROWS = 14, CELL = 32, X0 = 0, Y0 = 40;
var W = 640, H = 520, BEST_KEY = 'best-boulder-dash';
var EMPTY = 0, DIRT = 1, DIAMOND = 2, ROCK = 3, EXIT = 4, WALL = 5;
var DIFFS = {
  easy: { lives: 3, need: 10, rocks: 7 },
  medium: { lives: 3, need: 13, rocks: 10 },
  hard: { lives: 3, need: 16, rocks: 13 }
};

var canvas = document.getElementById('canvas');
var ctx = canvas.getContext('2d');
var state = null, raf = null, lastTime = 0;

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function idx(c, r) { return r * COLS + c; }
function readBest() { try { var v = parseInt(localStorage.getItem(BEST_KEY), 10); return isFinite(v) ? v : 0; } catch (e) { return 0; } }
function saveBest() { try { if (state.score > readBest()) localStorage.setItem(BEST_KEY, String(state.score)); } catch (e) { /* ignore */ } }
function setMessage(t) { var el = document.getElementById('message'); if (el) el.textContent = t; }
function updateStats() {
  var map = { diamonds: state.collected + '/' + state.need, level: state.level, lives: state.lives, best: Math.max(state.best, state.score) };
  for (var k in map) { var el = document.getElementById(k); if (el) el.textContent = k === 'best' && map[k] === 0 ? '—' : String(map[k]); }
}

function buildLevel() {
  var grid = new Array(COLS * ROWS).fill(DIRT);
  for (var c = 0; c < COLS; c++) { grid[idx(c, 0)] = WALL; grid[idx(c, ROWS - 1)] = WALL; }
  for (var r = 0; r < ROWS; r++) { grid[idx(0, r)] = WALL; grid[idx(COLS - 1, r)] = WALL; }
  var need = state.cfg.need + state.level * 2;
  state.need = need;
  var placed = 0, guard = 0;
  while (placed < need && guard++ < 600) {
    var c2 = 1 + Math.floor(Math.random() * (COLS - 2));
    var r2 = 1 + Math.floor(Math.random() * (ROWS - 2));
    if (grid[idx(c2, r2)] === DIRT) { grid[idx(c2, r2)] = DIAMOND; placed++; }
  }
  var rocks = state.cfg.rocks + state.level;
  guard = 0;
  while (rocks > 0 && guard++ < 600) {
    var c3 = 1 + Math.floor(Math.random() * (COLS - 2));
    var r3 = 1 + Math.floor(Math.random() * (ROWS - 2));
    if (grid[idx(c3, r3)] === DIRT && r3 > 1) { grid[idx(c3, r3)] = ROCK; rocks--; }
  }
  var ec = COLS - 2 - Math.floor(Math.random() * 4), er = ROWS - 2;
  grid[idx(ec, er)] = EXIT;
  state.exit = { c: ec, r: er };
  var pc = 1 + Math.floor(Math.random() * (COLS - 2)), pr = 1 + Math.floor(Math.random() * 4);
  grid[idx(pc, pr)] = EMPTY;
  return { grid: grid, pc: pc, pr: pr };
}

function init(diff) {
  if (raf) cancelAnimationFrame(raf);
  raf = null; lastTime = 0;
  var cfg = DIFFS[diff] || DIFFS.medium;
  state = {
    diff: DIFFS[diff] ? diff : 'medium', cfg: cfg,
    score: 0, level: 1, lives: cfg.lives, best: readBest(),
    grid: [], player: { c: 1, r: 1, face: 1 },
    collected: 0, need: cfg.need, exit: { c: 1, r: 1 },
    moveCd: 0, keys: {}, status: 'playing', particles: [],
    flash: '', flashT: 0, locked: true
  };
  loadLevel();
  updateStats();
  setMessage('Collect diamonds — mind the falling boulders!');
  raf = requestAnimationFrame(loop);
}

function loadLevel() {
  var L = buildLevel();
  state.grid = L.grid; state.player.c = L.pc; state.player.r = L.pr;
  state.collected = 0; state.locked = state.need > 0;
  updateStats();
}

function diamondsLeft() { return state.grid.filter(function (v) { return v === DIAMOND; }).length; }

function move(dc, dr) {
  var p = state.player;
  if (dr) p.face = dr; if (dc) p.face = dc;
  var c = p.c + dc, r = p.r + dr;
  if (c < 0 || c >= COLS || r < 0 || r >= ROWS) return;
  var v = state.grid[idx(c, r)];
  if (v === WALL || v === ROCK) return;
  if (v === EXIT) {
    if (state.collected >= state.need) { nextLevel(); return; }
    setMessage('Collect ' + (state.need - state.collected) + ' more diamonds to open the exit!');
    return;
  }
  p.c = c; p.r = r;
  if (v === DIRT) { state.grid[idx(c, r)] = EMPTY; }
  if (v === DIAMOND) {
    state.grid[idx(c, r)] = EMPTY; state.collected += 1; state.score += 20;
    burst(X0 + c * CELL + CELL / 2, Y0 + r * CELL + CELL / 2, '#7cf6d8', 8);
    if (state.collected >= state.need) { state.locked = false; setMessage('Exit unlocked! Head for the glowing door!'); state.flash = 'EXIT OPEN!'; state.flashT = 1; }
    updateStats();
  }
  settleRocks();
}

function settleRocks() {
  var p = state.player;
  for (var r = ROWS - 2; r >= 1; r--) {
    for (var c = 1; c < COLS - 1; c++) {
      if (state.grid[idx(c, r)] !== ROCK) continue;
      var below = idx(c, r + 1);
      if (state.grid[below] === EMPTY) {
        state.grid[idx(c, r)] = EMPTY;
        state.grid[below] = ROCK;
        if (p.c === c && p.r === r + 1) { hurtPlayer(); return; }
        burst(X0 + c * CELL + CELL / 2, Y0 + (r + 1) * CELL, 'rgba(180,180,180,0.8)', 4);
      }
    }
  }
}

function hurtPlayer() {
  state.lives -= 1; updateStats();
  var p = state.player;
  burst(X0 + p.c * CELL + CELL / 2, Y0 + p.r * CELL + CELL / 2, '#ff8a6b', 18);
  state.flash = 'OUCH!'; state.flashT = 0.8;
  if (state.lives <= 0) {
    state.status = 'over'; saveBest();
    showModal('💥 Game Over!', 'You collected ' + state.collected + ' of ' + state.need + ' diamonds on level ' + state.level + '. Best: ' + readBest() + '.', 'Try Again', function () { init(state.diff); });
    return;
  }
  state.player.c = 1; state.player.r = 1;
  state.grid[idx(1, 1)] = EMPTY;
  settleRocks();
}

function nextLevel() {
  state.level += 1; state.score += 150 * state.level;
  state.flash = 'LEVEL ' + state.level + '!'; state.flashT = 1.1;
  loadLevel(); saveBest(); updateStats();
  setMessage('Level ' + state.level + ' — collect ' + state.need + ' diamonds!');
}

function update(dt) {
  if (state.status !== 'playing') return;
  state.flashT = Math.max(0, state.flashT - dt);
  state.moveCd -= dt;
  if (state.moveCd <= 0) {
    var k = state.keys;
    if (k.up) { move(0, -1); state.moveCd = 0.15; }
    else if (k.down) { move(0, 1); state.moveCd = 0.15; }
    else if (k.left) { move(-1, 0); state.moveCd = 0.15; }
    else if (k.right) { move(1, 0); state.moveCd = 0.15; }
  }
  state.particles.forEach(function (q) { q.x += q.vx * dt; q.y += q.vy * dt; q.life -= dt; });
  state.particles = state.particles.filter(function (q) { return q.life > 0; });
}

function burst(x, y, color, n) {
  for (var i = 0; i < n; i++) {
    var a = Math.random() * Math.PI * 2, s = 30 + Math.random() * 140;
    state.particles.push({ x: x, y: y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.4 + Math.random() * 0.4, color: color });
  }
}

function roundRect(x, y, w, h, r) { ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h); }

function draw() {
  var bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#12201a'); bg.addColorStop(1, '#0a120c');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);

  for (var r = 0; r < ROWS; r++) {
    for (var c = 0; c < COLS; c++) {
      var v = state.grid[idx(c, r)], x = X0 + c * CELL, y = Y0 + r * CELL;
      if (v === DIRT) {
        ctx.fillStyle = (r + c) % 2 ? '#7a5232' : '#6d482b';
        ctx.fillRect(x, y, CELL, CELL);
        ctx.fillStyle = 'rgba(255,255,255,0.06)';
        ctx.fillRect(x + 4, y + 4, CELL - 8, 4);
      } else if (v === WALL) {
        ctx.fillStyle = '#3a3a44'; ctx.fillRect(x, y, CELL, CELL);
        ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(x, y, CELL, 3);
      } else if (v === ROCK) {
        ctx.fillStyle = '#8d8d99'; ctx.beginPath(); ctx.arc(x + CELL / 2, y + CELL / 2, CELL / 2 - 2, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.beginPath(); ctx.arc(x + CELL / 2 - 5, y + CELL / 2 - 5, 4, 0, Math.PI * 2); ctx.fill();
      } else if (v === DIAMOND) {
        ctx.fillStyle = '#7cf6d8'; ctx.beginPath();
        ctx.moveTo(x + CELL / 2, y + 5); ctx.lineTo(x + CELL - 6, y + CELL / 2); ctx.lineTo(x + CELL / 2, y + CELL - 5); ctx.lineTo(x + 6, y + CELL / 2);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.beginPath(); ctx.arc(x + CELL / 2 - 4, y + CELL / 2 - 4, 2.5, 0, Math.PI * 2); ctx.fill();
      } else if (v === EXIT) {
        var open = state.collected >= state.need;
        ctx.fillStyle = open ? '#ffd166' : 'rgba(255,209,102,0.18)';
        roundRect(x + 5, y + 5, CELL - 10, CELL - 10, 6); ctx.fill();
        if (open) {
          ctx.fillStyle = 'rgba(255,255,255,0.7)';
          ctx.beginPath(); ctx.arc(x + CELL / 2, y + CELL / 2, 4 + Math.sin(performance.now() / 250) * 2, 0, Math.PI * 2); ctx.fill();
        }
      }
    }
  }

  var p = state.player;
  var px = X0 + p.c * CELL + CELL / 2, py = Y0 + p.r * CELL + CELL / 2;
  ctx.fillStyle = '#4a90c4'; roundRect(px - 9, py - 8, 18, 17, 5); ctx.fill();
  ctx.fillStyle = '#ffd166'; ctx.beginPath(); ctx.arc(px, py - 10, 7, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#33505e'; ctx.beginPath(); ctx.arc(px + 2, py - 11, 1.8, 0, Math.PI * 2); ctx.fill();

  state.particles.forEach(function (q) {
    ctx.globalAlpha = Math.max(0, q.life * 2); ctx.fillStyle = q.color;
    ctx.beginPath(); ctx.arc(q.x, q.y, 3, 0, Math.PI * 2); ctx.fill();
  });
  ctx.globalAlpha = 1;

  ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.font = '700 14px "Baloo 2", sans-serif'; ctx.textAlign = 'left';
  ctx.fillText('💎 ' + state.collected + ' / ' + state.need + (state.locked ? '  ·  exit locked' : '  ·  exit open!'), 12, 26);

  if (state.flashT > 0) {
    ctx.globalAlpha = Math.min(1, state.flashT * 1.8); ctx.fillStyle = '#fff';
    ctx.font = '800 38px "Baloo 2", sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(state.flash, W / 2, H / 2); ctx.globalAlpha = 1;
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
  title: 'Boulder Dash', emoji: '💎',
  difficulties: [{ value: 'easy', label: 'Easy' }, { value: 'medium', label: 'Medium' }, { value: 'hard', label: 'Hard' }],
  defaultDifficulty: 'medium',
  onDifficulty: function (d) { init(d); },
  onRestart: function () { init(state ? state.diff : 'medium'); }
});

init('medium');
