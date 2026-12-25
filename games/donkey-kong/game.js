'use strict';

var W = 640, H = 560, BEST_KEY = 'best-donkey-kong';
var PLATFORMS = [
  { x1: 30, x2: 610, y: 500 },
  { x1: 30, x2: 420, y: 410 },
  { x1: 210, x2: 610, y: 320 },
  { x1: 30, x2: 420, y: 230 },
  { x1: 210, x2: 610, y: 140 }
];
var LADDERS = [
  { x: 340, top: 410, bottom: 500 },
  { x: 120, top: 320, bottom: 410 },
  { x: 500, top: 230, bottom: 320 },
  { x: 120, top: 140, bottom: 230 }
];
var DIFFS = {
  easy: { barrelMs: 2600, speed: 62, lives: 3 },
  medium: { barrelMs: 1900, speed: 78, lives: 3 },
  hard: { barrelMs: 1300, speed: 94, lives: 3 }
};

var canvas = document.getElementById('canvas');
var ctx = canvas.getContext('2d');
var state = null, raf = null, lastTime = 0;

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function readBest() { try { var v = parseInt(localStorage.getItem(BEST_KEY), 10); return isFinite(v) ? v : 0; } catch (e) { return 0; } }
function saveBest() { try { if (state.score > readBest()) localStorage.setItem(BEST_KEY, String(state.score)); } catch (e) { /* ignore */ } }
function setMessage(t) { var el = document.getElementById('message'); if (el) el.textContent = t; }
function updateStats() {
  var m = { score: state.score, level: state.level, lives: state.lives, best: Math.max(state.best, state.score) };
  for (var k in m) { var el = document.getElementById(k); if (el) el.textContent = k === 'best' && m[k] === 0 ? '—' : String(m[k]); }
}
function platformAt(y) { for (var i = 0; i < PLATFORMS.length; i++) if (Math.abs(PLATFORMS[i].y - y) < 2) return i; return PLATFORMS.length - 1; }
function ladderAt(x, y) {
  for (var i = 0; i < LADDERS.length; i++) {
    var L = LADDERS[i];
    if (Math.abs(L.x - x) < 26 && y >= L.top - 6 && y <= L.bottom + 6) return L;
  }
  return null;
}

function init(diff) {
  if (raf) cancelAnimationFrame(raf);
  raf = null; lastTime = 0;
  var cfg = DIFFS[diff] || DIFFS.medium;
  state = {
    diff: DIFFS[diff] ? diff : 'medium', cfg: cfg,
    score: 0, level: 1, lives: cfg.lives, best: readBest(),
    player: { x: 70, y: 500, w: 30, h: 38, vy: 0, dir: 1, climbing: false, invuln: 0 },
    barrels: [], spawnT: 0, status: 'playing',
    particles: [], flash: '', flashT: 0, keys: {}
  };
  updateStats();
  setMessage('Climb the ladders and jump the barrels!');
  raf = requestAnimationFrame(loop);
}

function barrelSpawn() {
  var y = PLATFORMS[0].y - 18;
  state.barrels.push({ x: 100, px: PLATFORMS[0].x1, py: PLATFORMS[0].y - 18, y: y, vy: 0, dir: 1, pi: 0, r: 15 });
}

function hurtPlayer() {
  if (state.player.invuln > 0) return;
  state.lives -= 1;
  updateStats();
  burst(state.player.x, state.player.y, '#ff8a6b', 16);
  state.flash = 'OUCH!'; state.flashT = 0.8;
  if (state.lives <= 0) {
    state.status = 'over'; saveBest();
    showModal('💥 Game Over!', 'You reached level ' + state.level + ' with ' + state.score + ' points. Best: ' + readBest() + '.', 'Try Again', function () { init(state.diff); });
    return;
  }
  state.player.x = 70; state.player.y = 500; state.player.vy = 0; state.player.invuln = 2;
}

function nextLevel() {
  state.level += 1; state.score += 150;
  state.player.x = 70; state.player.y = 500; state.player.vy = 0;
  state.barrels = []; state.spawnT = 0;
  saveBest(); updateStats(); setMessage('Level ' + state.level + ' — reach the top!');
  state.flash = 'NICE!' + (state.level > 1 ? '' : ''); state.flashT = 0.9;
}

function update(dt) {
  var p = state.player, k = state.keys;
  if (state.status !== 'playing') return;
  p.invuln = Math.max(0, p.invuln - dt);
  state.flashT = Math.max(0, state.flashT - dt);

  var pi = platformAt(p.y);
  var plat = PLATFORMS[pi];
  var L = ladderAt(p.x, p.y);
  p.climbing = false;

  if ((k.up || k.down) && L) {
    p.climbing = true;
    p.x = L.x;
    if (k.up) p.y = Math.max(L.top, p.y - 150 * dt);
    if (k.down) p.y = Math.min(L.bottom, p.y + 150 * dt);
  } else {
    var dir = (k.right ? 1 : 0) - (k.left ? 1 : 0);
    if (dir) { p.dir = dir; p.x = clamp(p.x + dir * 175 * dt, plat.x1 + 4, plat.x2 - 4); }
  }

  if (!p.climbing) {
    p.vy += 900 * dt;
    p.y += p.vy * dt;
    var landed = false;
    for (var i = 0; i < PLATFORMS.length; i++) {
      var P = PLATFORMS[i];
      if (p.vy >= 0 && p.y >= P.y && p.y - p.vy * dt <= P.y + 8 && p.x >= P.x1 && p.x <= P.x2) {
        p.y = P.y; p.vy = 0; landed = true; break;
      }
    }
    if (p.vy < 0 && p.y < 100) { p.y = 100; p.vy = 0; }
  }

  if (k.jump) {
    k.jump = false;
    if (!p.climbing && p.y <= 502 && p.vy === 0) p.vy = -430;
  }

  if (p.y >= 140 && pi === 4 && p.x < 200) nextLevel();

  state.spawnT += dt * 1000;
  if (state.spawnT >= state.cfg.barrelMs) {
    state.spawnT = 0; barrelSpawn();
    if (state.level > 1) state.barrels.push(null) && state.barrels.pop();
  }

  state.barrels.forEach(function (b) {
    if (!b) return;
    b.y += b.vy * dt;
    if (b.vy > 0) {
      for (var i = 1; i < PLATFORMS.length; i++) {
        var P = PLATFORMS[i];
        if (b.x >= P.x1 && b.x <= P.x2 && b.y >= P.y - 10 && b.y - b.vy * dt <= P.y) {
          b.y = P.y - 18; b.vy = 0; b.pi = i; break;
        }
      }
    } else {
      b.x += b.dir * (state.cfg.speed + state.level * 6) * dt;
      var cur = PLATFORMS[b.pi];
      if (b.x > cur.x2 - 14) { b.x = cur.x2 - 14; b.dir = -1; }
      if (b.x < cur.x1 + 14) { b.x = cur.x1 + 14; b.dir = 1; }
      if (b.x >= cur.x2 - 15 || b.x <= cur.x1 + 15) {
        var below = PLATFORMS[b.pi + 1];
        if (below) { b.vy = 210; b.y += 4; } else { b.y = 9999; }
      }
    }
    if (Math.abs(b.x - p.x) < 24 && Math.abs(b.y - (p.y - 10)) < 28) {
      hurtPlayer(); b.y = 9999;
    }
  });
  state.barrels = state.barrels.filter(function (b) { return b && b.y < 900; });
  state.particles.forEach(function (q) { q.x += q.vx * dt; q.y += q.vy * dt; q.life -= dt; });
  state.particles = state.particles.filter(function (q) { return q.life > 0; });
}

function burst(x, y, color, n) {
  for (var i = 0; i < n; i++) {
    var a = Math.random() * Math.PI * 2, s = 40 + Math.random() * 180;
    state.particles.push({ x: x, y: y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.5 + Math.random() * 0.4, color: color });
  }
}

function roundRect(x, y, w, h, r) { ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h); }

function draw() {
  var grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#241a52'); grad.addColorStop(1, '#0e0a20');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  for (var s = 0; s < 40; s++) {
    var sx = (s * 97) % W, sy = (s * 151) % 130;
    ctx.beginPath(); ctx.arc(sx, sy, 1.5, 0, Math.PI * 2); ctx.fill();
  }

  PLATFORMS.forEach(function (P) {
    ctx.fillStyle = '#ff8a6b';
    roundRect(P.x1, P.y, P.x2 - P.x1, 14, 6); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    roundRect(P.x1, P.y, P.x2 - P.x1, 4, 2); ctx.fill();
  });
  LADDERS.forEach(function (L) {
    ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(L.x - 12, L.top + 8); ctx.lineTo(L.x - 12, L.bottom); ctx.moveTo(L.x + 12, L.top + 8); ctx.lineTo(L.x + 12, L.bottom); ctx.stroke();
    ctx.lineWidth = 3;
    for (var y = L.top + 14; y < L.bottom; y += 14) { ctx.beginPath(); ctx.moveTo(L.x - 12, y); ctx.lineTo(L.x + 12, y); ctx.stroke(); }
  });

  // princess at the top
  ctx.font = '30px sans-serif'; ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
  ctx.beginPath(); ctx.arc(268, 118, 24, 0, 7); ctx.fill();
  ctx.fillText('👸', 268, 128);

  state.barrels.forEach(function (b) {
    ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(performance.now() / 140 * b.dir);
    ctx.fillStyle = '#c0742e'; ctx.beginPath(); ctx.arc(0, 0, 15, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#8a4f1c'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, 0, 15, 0.3, 2.6); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, 15, 3.5, 5.8); ctx.stroke();
    ctx.restore();
  });

  var p = state.player;
  if (!(p.invuln > 0 && Math.floor(p.invuln * 10) % 2 === 0)) {
    ctx.save(); ctx.translate(p.x, p.y - 18);
    ctx.fillStyle = '#4a90c4'; roundRect(-11, -12, 22, 22, 6); ctx.fill();
    ctx.fillStyle = '#ffd166'; ctx.beginPath(); ctx.arc(0, -16, 9, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#33505e'; ctx.beginPath(); ctx.arc(3, -17, 2.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ff8a6b'; roundRect(-13, 8, 8, 12, 3); ctx.fill(); roundRect(5, 8, 8, 12, 3); ctx.fill();
    ctx.restore();
  }

  state.particles.forEach(function (q) {
    ctx.globalAlpha = Math.max(0, q.life * 2); ctx.fillStyle = q.color;
    ctx.beginPath(); ctx.arc(q.x, q.y, 3, 0, Math.PI * 2); ctx.fill();
  });
  ctx.globalAlpha = 1;

  if (state.flashT > 0) {
    ctx.globalAlpha = Math.min(1, state.flashT * 1.8);
    ctx.fillStyle = '#fff'; ctx.font = '800 40px "Baloo 2", sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(state.flash, W / 2, H / 2 - 20);
    ctx.globalAlpha = 1;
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
  if (k === ' ') { state.keys.jump = true; e.preventDefault(); }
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
  title: 'Donkey Kong', emoji: '🦍',
  difficulties: [{ value: 'easy', label: 'Easy' }, { value: 'medium', label: 'Medium' }, { value: 'hard', label: 'Hard' }],
  defaultDifficulty: 'easy',
  onDifficulty: function (d) { init(d); },
  onRestart: function () { init(state ? state.diff : 'medium'); }
});

init('easy');
