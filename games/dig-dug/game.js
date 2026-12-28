'use strict';

var COLS = 16, ROWS = 11, CELL = 36, X0 = 32, Y0 = 70;
var W = 640, H = 520, BEST_KEY = 'best-dig-dug';
var DIRT = 1, EMPTY = 0, GEM = 2, ROCK = 3;
var DIFFS = {
  easy: { ghosts: 2, ghostMs: 430, gems: 14, lives: 3 },
  medium: { ghosts: 3, ghostMs: 350, gems: 16, lives: 3 },
  hard: { ghosts: 4, ghostMs: 290, gems: 18, lives: 3 }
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
  var map = { score: state.score, level: state.level, lives: state.lives, best: Math.max(state.best, state.score) };
  for (var k in map) { var el = document.getElementById(k); if (el) el.textContent = k === 'best' && map[k] === 0 ? '—' : String(map[k]); }
}

function buildGrid() {
  var grid = new Array(COLS * ROWS).fill(DIRT);
  state.gems = 0;
  var total = COLS * ROWS;
  for (var i = 0; i < state.cfg.gems; i++) {
    var p = Math.floor(Math.random() * total);
    if (grid[p] === DIRT && p !== idx(7, 0)) { grid[p] = GEM; }
  }
  state.gems = grid.filter(function (v) { return v === GEM; }).length;
  for (var r = 1; r < ROWS; r++) {
    var c = Math.floor(Math.random() * COLS);
    if (grid[idx(c, r)] === DIRT) grid[idx(c, r)] = ROCK;
  }
  grid[idx(7, 0)] = EMPTY;
  return grid;
}

function init(diff) {
  if (raf) cancelAnimationFrame(raf);
  raf = null; lastTime = 0;
  var cfg = DIFFS[diff] || DIFFS.medium;
  state = {
    diff: DIFFS[diff] ? diff : 'medium', cfg: cfg,
    score: 0, level: 1, lives: cfg.lives, best: readBest(),
    grid: [], player: { c: 7, r: 0, dir: -1, face: 1, pumpT: 0 },
    ghosts: [], rocks: [], particles: [],
    moveCd: 0, ghostCd: 0, spawnT: 1.6, status: 'playing',
    flash: '', flashT: 0, keys: {}
  };
  state.grid = buildGrid();
  updateStats();
  setMessage('Dig for gems — Space pumps the ghosts!');
  raf = requestAnimationFrame(loop);
}

function gemsLeft() { return state.grid.filter(function (v) { return v === GEM; }).length; }

function movePlayer(dc, dr) {
  var p = state.player;
  if (dr) p.face = dr;
  if (dc) p.face = dc;
  var c = p.c + dc, r = p.r + dr;
  if (c < 0 || c >= COLS || r < 0 || r >= ROWS) return;
  var cell = state.grid[idx(c, r)];
  if (cell === ROCK) return;
  p.c = c; p.r = r;
  if (cell === DIRT) { state.grid[idx(c, r)] = EMPTY; state.score += 5; }
  if (cell === GEM) { state.grid[idx(c, r)] = EMPTY; state.score += 25; burst(X0 + c * CELL + CELL / 2, Y0 + r * CELL + CELL / 2, '#7cf6d8', 8); }
  updateStats();
  // a rock above a freshly dug hole falls
  if (r > 0 && state.grid[idx(c, r - 1)] === ROCK) dropRock(c, r - 1);
  if (gemsLeft() === 0) nextLevel();
}

function dropRock(c, r) {
  state.grid[idx(c, r)] = EMPTY;
  var rr = r;
  while (rr + 1 < ROWS && state.grid[idx(c, rr + 1)] !== ROCK) {
    rr++;
    if (state.player.c === c && state.player.r === rr) { hurtPlayer(); }
  }
  if (rr > r) { state.grid[idx(c, rr)] = ROCK; burst(X0 + c * CELL + CELL / 2, Y0 + rr * CELL, '#aaa', 6); }
}

function hurtPlayer() {
  state.lives -= 1; updateStats();
  burst(X0 + state.player.c * CELL + CELL / 2, Y0 + state.player.r * CELL + CELL / 2, '#ff8a6b', 18);
  state.flash = 'OUCH!'; state.flashT = 0.8;
  if (state.lives <= 0) {
    state.status = 'over'; saveBest();
    showModal('💥 Game Over!', 'You dug up ' + state.score + ' points on level ' + state.level + '. Best: ' + readBest() + '.', 'Try Again', function () { init(state.diff); });
  } else {
    state.player.c = 7; state.player.r = 0;
    state.player.invuln = 2;
  }
}

function nextLevel() {
  state.level += 1; state.score += 200;
  state.grid = buildGrid();
  state.player.c = 7; state.player.r = 0;
  state.ghosts = []; state.rocks = [];
  state.spawnT = 1.2; state.status = 'playing';
  saveBest(); updateStats();
  state.flash = 'LEVEL ' + state.level + '!'; state.flashT = 1.1;
}

function spawnGhost() {
  for (var attempt = 0; attempt < 40; attempt++) {
    var c = Math.floor(Math.random() * COLS), r = Math.floor(Math.random() * ROWS);
    if (Math.abs(c - state.player.c) + Math.abs(r - state.player.r) < 5) continue;
    if (state.grid[idx(c, r)] === EMPTY) {
      state.ghosts.push({ c: c, r: r, stun: 0, color: ['#ff8a6b', '#c79bff', '#ffd166', '#7cf6d8'][state.ghosts.length % 4] });
      return true;
    }
  }
  return false;
}

function ghostStep(g) {
  var p = state.player;
  var options = [];
  [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (d) {
    var c = g.c + d[0], r = g.r + d[1];
    if (c < 0 || c >= COLS || r < 0 || r >= ROWS) return;
    var v = state.grid[idx(c, r)];
    if (v === EMPTY || v === GEM) options.push({ c: c, r: r, dist: Math.abs(c - p.c) + Math.abs(r - p.r) });
  });
  if (!options.length) return;
  options.sort(function (a, b) { return a.dist - b.dist; });
  var pick = options[0];
  if (Math.random() < 0.2 && options.length > 1) pick = options[1];
  g.c = pick.c; g.r = pick.r;
  if (g.c === p.c && g.r === p.r) hurtPlayer();
}

function popGhost(g) {
  state.ghosts = state.ghosts.filter(function (x) { return x !== g; });
  state.score += 200; updateStats();
  burst(X0 + g.c * CELL + CELL / 2, Y0 + g.r * CELL + CELL / 2, g.color, 16);
}

function pump() {
  var p = state.player;
  p.pumpT = 0.25;
  var hit = false;
  state.ghosts.forEach(function (g) {
    var dc = g.c - p.c, dr = g.r - p.r;
    if (dr === 0 && Math.abs(dc) <= 3 && (Math.sign(dc) === p.face || dc === 0)) { g.stun = 2.2; hit = true; }
    if (dc === 0 && Math.abs(dr) <= 3 && dr === p.face) { g.stun = 2.2; hit = true; }
  });
  if (hit) burst(X0 + p.c * CELL + CELL / 2 + p.face * 30, Y0 + p.r * CELL + CELL / 2, '#7cf6d8', 8);
}

function update(dt) {
  if (state.status !== 'playing') return;
  var p = state.player;
  state.flashT = Math.max(0, state.flashT - dt);
  p.pumpT = Math.max(0, p.pumpT - dt);

  state.moveCd -= dt;
  if (state.moveCd <= 0) {
    var k = state.keys;
    if (k.up) { movePlayer(0, -1); state.moveCd = 0.15; }
    else if (k.down) { movePlayer(0, 1); state.moveCd = 0.15; }
    else if (k.left) { movePlayer(-1, 0); state.moveCd = 0.15; }
    else if (k.right) { movePlayer(1, 0); state.moveCd = 0.15; }
  }

  state.spawnT -= dt;
  if (state.spawnT <= 0 && state.ghosts.length < state.cfg.ghosts) {
    if (spawnGhost()) state.spawnT = 2.5;
    else state.spawnT = 0.5;
  }

  state.ghostCd -= dt;
  if (state.ghostCd <= 0) {
    state.ghostCd = state.cfg.ghostMs / 1000;
    state.ghosts.forEach(function (g) {
      if (g.stun > 0) { g.stun -= state.cfg.ghostMs / 1000; return; }
      ghostStep(g);
    });
  }

  state.ghosts.forEach(function (g) {
    if (g.stun <= 0 && g.c === p.c && g.r === p.r) hurtPlayer();
    if (g.stun > 0 && g.c === p.c && g.r === p.r) popGhost(g);
  });

  state.particles.forEach(function (q) { q.x += q.vx * dt; q.y += q.vy * dt; q.life -= dt; });
  state.particles = state.particles.filter(function (q) { return q.life > 0; });
}

function burst(x, y, color, n) {
  for (var i = 0; i < n; i++) {
    var a = Math.random() * Math.PI * 2, s = 40 + Math.random() * 150;
    state.particles.push({ x: x, y: y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.5 + Math.random() * 0.4, color: color });
  }
}

function roundRect(x, y, w, h, r) { ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h); }

function draw() {
  var bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#3b2018'); bg.addColorStop(1, '#1a0e0a');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);

  for (var r = 0; r < ROWS; r++) {
    for (var c = 0; c < COLS; c++) {
      var v = state.grid[idx(c, r)], x = X0 + c * CELL, y = Y0 + r * CELL;
      if (v === DIRT) {
        ctx.fillStyle = (r + c) % 2 ? '#a0603a' : '#965633';
        roundRect(x + 1, y + 1, CELL - 2, CELL - 2, 4); ctx.fill();
      } else {
        ctx.fillStyle = 'rgba(10,6,4,0.55)';
        roundRect(x + 1, y + 1, CELL - 2, CELL - 2, 4); ctx.fill();
      }
    }
  }

  state.grid.forEach(function (v, i) {
    var c = i % COLS, r = Math.floor(i / COLS), x = X0 + c * CELL + CELL / 2, y = Y0 + r * CELL + CELL / 2;
    if (v === GEM) {
      ctx.fillStyle = '#7cf6d8'; ctx.beginPath();
      ctx.moveTo(x, y - 12); ctx.lineTo(x + 11, y); ctx.lineTo(x, y + 12); ctx.lineTo(x - 11, y); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.beginPath(); ctx.arc(x - 3, y - 4, 2.5, 0, Math.PI * 2); ctx.fill();
    }
    if (v === ROCK) {
      ctx.fillStyle = '#8d8d99'; ctx.beginPath(); ctx.arc(x, y, 13, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.beginPath(); ctx.arc(x - 4, y - 4, 4, 0, Math.PI * 2); ctx.fill();
    }
  });

  state.ghosts.forEach(function (g) {
    var x = X0 + g.c * CELL + CELL / 2, y = Y0 + g.r * CELL + CELL / 2;
    ctx.globalAlpha = g.stun > 0 ? 0.55 : 1;
    ctx.fillStyle = g.color;
    ctx.beginPath(); ctx.arc(x, y - 4, 13, Math.PI, 0); ctx.lineTo(x + 13, y + 10);
    for (var i = 0; i < 3; i++) ctx.lineTo(x + 13 - i * 9 - 5, y + 10 - (i % 2 ? 0 : 5));
    ctx.lineTo(x - 13, y + 10); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#0b0a1f'; ctx.beginPath(); ctx.arc(x - 5, y - 5, 2.5, 0, Math.PI * 2); ctx.arc(x + 5, y - 5, 2.5, 0, Math.PI * 2); ctx.fill();
    if (g.stun > 0) { ctx.fillStyle = '#fff'; ctx.font = '12px sans-serif'; ctx.fillText('💫', x, y - 20); }
    ctx.globalAlpha = 1;
  });

  var p = state.player;
  if (!(p.invuln > 0 && Math.floor(p.invuln * 10) % 2 === 0)) {
    var px = X0 + p.c * CELL + CELL / 2, py = Y0 + p.r * CELL + CELL / 2;
    ctx.fillStyle = '#4a90c4'; roundRect(px - 11, py - 8, 22, 20, 6); ctx.fill();
    ctx.fillStyle = '#ffd166'; ctx.beginPath(); ctx.arc(px, py - 10, 8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#33505e'; ctx.beginPath(); ctx.arc(px + 3, py - 11, 2, 0, Math.PI * 2); ctx.fill();
    if (p.pumpT > 0) {
      ctx.strokeStyle = '#7cf6d8'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(px + p.face * 20, py, 14, 0, Math.PI * 2); ctx.stroke();
    }
  }

  state.particles.forEach(function (q) {
    ctx.globalAlpha = Math.max(0, q.life * 2); ctx.fillStyle = q.color;
    ctx.beginPath(); ctx.arc(q.x, q.y, 3, 0, Math.PI * 2); ctx.fill();
  });
  ctx.globalAlpha = 1;

  ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.font = '700 15px "Baloo 2", sans-serif'; ctx.textAlign = 'left';
  ctx.fillText('Gems left: ' + gemsLeft(), X0, 34);

  if (state.flashT > 0) {
    ctx.globalAlpha = Math.min(1, state.flashT * 1.8); ctx.fillStyle = '#fff';
    ctx.font = '800 40px "Baloo 2", sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(state.flash, W / 2, H / 2 - 10); ctx.globalAlpha = 1;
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
  if (k === ' ') { pump(); e.preventDefault(); }
});
window.addEventListener('keyup', function (e) {
  if (!state) return;
  var k = e.key;
  if (k === 'ArrowLeft' || k === 'a' || k === 'A') state.keys.left = false;
  if (k === 'ArrowRight' || k === 'd' || k === 'D') state.keys.right = false;
  if (k === 'ArrowUp' || k === 'w' || k === 'W') state.keys.up = false;
  if (k === 'ArrowDown' || k === 's' || k === 'S') state.keys.down = false;
});

function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

// Visible confirmation that a difficulty change took effect (QA R3-05).
function qaToast(text) {
  var el = document.getElementById('qa-toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'qa-toast';
    el.setAttribute('role', 'status');
    el.style.cssText = 'position:fixed;left:50%;bottom:18px;transform:translateX(-50%);background:#111827;color:#fff;padding:8px 14px;border-radius:10px;font:600 14px system-ui,sans-serif;z-index:9999;box-shadow:0 4px 14px rgba(0,0,0,.35);pointer-events:none;opacity:0;transition:opacity .18s';
    document.body.appendChild(el);
  }
  el.textContent = text;
  el.style.opacity = '1';
  clearTimeout(el._qaT);
  el._qaT = setTimeout(function () { el.style.opacity = '0'; }, 1800);
}

initGameFrame({
  title: 'Dig Dug', emoji: '⛏️',
  difficulties: [{ value: 'easy', label: 'Easy' }, { value: 'medium', label: 'Medium' }, { value: 'hard', label: 'Hard' }],
  defaultDifficulty: 'easy',
  onDifficulty: function (d) { init(d); qaToast('⛏️ Difficulty: ' + cap(d)); },
  onRestart: function () { init(state ? state.diff : 'medium'); }
});

init('easy');
