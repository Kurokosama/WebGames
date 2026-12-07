'use strict';

var W = 700, H = 500, WORLD = 1800, BEST_KEY = 'best-defender';
var GRAVITY = 0, SPEED = 300, BULLET_SPEED = 620;
var HUMAN_X = [260, 620, 980, 1340, 1640];
var DIFFS = {
  easy: { enemies: 4, enemySpeed: 70, lives: 3 },
  medium: { enemies: 6, enemySpeed: 92, lives: 3 },
  hard: { enemies: 8, enemySpeed: 116, lives: 3 }
};

var canvas = document.getElementById('canvas');
var ctx = canvas.getContext('2d');
var state = null, raf = null, lastTime = 0;

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function readBest() { try { var v = parseInt(localStorage.getItem(BEST_KEY), 10); return isFinite(v) ? v : 0; } catch (e) { return 0; } }
function saveBest() { try { if (state.score > readBest()) localStorage.setItem(BEST_KEY, String(state.score)); } catch (e) { /* ignore */ } }
function setMessage(t) { var el = document.getElementById('message'); if (el) el.textContent = t; }
function updateStats() {
  var map = { score: state.score, wave: state.wave, lives: state.lives, best: Math.max(state.best, state.score) };
  for (var k in map) { var el = document.getElementById(k); if (el) el.textContent = k === 'best' && map[k] === 0 ? '—' : String(map[k]); }
}

function init(diff) {
  if (raf) cancelAnimationFrame(raf);
  raf = null; lastTime = 0;
  var cfg = DIFFS[diff] || DIFFS.medium;
  state = {
    diff: DIFFS[diff] ? diff : 'medium', cfg: cfg,
    score: 0, wave: 1, lives: cfg.lives, best: readBest(),
    player: { x: WORLD / 2, y: H / 2, vx: 0, vy: 0, cool: 0, invuln: 1.2 },
    bullets: [], enemyBullets: [], enemies: [], humans: [], particles: [],
    stars: [], keys: {}, status: 'playing', flash: '', flashT: 0, fire: false
  };
  HUMAN_X.forEach(function (x, i) { state.humans.push({ x: x, alive: true, phase: i }); });
  for (var i = 0; i < 90; i++) state.stars.push({ x: Math.random() * WORLD, y: Math.random() * H, r: 0.5 + Math.random() * 1.5, a: Math.random() });
  spawnWave();
  updateStats();
  setMessage('Fly with arrows — Space or click to fire!');
  raf = requestAnimationFrame(loop);
}

function spawnWave() {
  state.enemies = [];
  var n = state.cfg.enemies + state.wave;
  for (var i = 0; i < n; i++) {
    var fromLeft = Math.random() < 0.5;
    state.enemies.push({
      x: fromLeft ? -30 - i * 60 : WORLD + 30 + i * 60,
      y: 40 + Math.random() * (H - 120),
      vx: 0, vy: 0, alive: true,
      speed: state.cfg.enemySpeed + state.wave * 8,
      fireT: 1 + Math.random() * 2, bob: Math.random() * 6
    });
  }
}

function hurtPlayer() {
  if (state.player.invuln > 0) return;
  state.lives -= 1; updateStats();
  burst(state.player.x, state.player.y, '#ff8a6b', 20);
  state.flash = 'OUCH!'; state.flashT = 0.8;
  if (state.lives <= 0) {
    state.status = 'over'; saveBest();
    showModal('💥 Game Over!', 'You scored ' + state.score + ' points on wave ' + state.wave + '. Best: ' + readBest() + '.', 'Try Again', function () { init(state.diff); });
    return;
  }
  state.player.x = WORLD / 2; state.player.y = H / 2; state.player.invuln = 2;
}

function newWave() {
  state.wave += 1; state.score += 180;
  spawnWave(); saveBest(); updateStats();
  state.flash = 'WAVE ' + state.wave + '!'; state.flashT = 1.1;
  setMessage('Wave ' + state.wave + ' — the invaders are back!');
}

function shoot() {
  var p = state.player;
  if (p.cool > 0 || state.status !== 'playing') return;
  p.cool = 0.16;
  var dir = p.vx !== 0 ? Math.sign(p.vx) : 1;
  state.bullets.push({ x: p.x + dir * 20, y: p.y, vx: dir * BULLET_SPEED, vy: 0, r: 3 });
}

function update(dt) {
  if (state.status !== 'playing') return;
  var p = state.player, k = state.keys;
  p.invuln = Math.max(0, p.invuln - dt);
  p.cool = Math.max(0, p.cool - dt);
  state.flashT = Math.max(0, state.flashT - dt);

  var ax = (k.right ? 1 : 0) - (k.left ? 1 : 0);
  var ay = (k.down ? 1 : 0) - (k.up ? 1 : 0);
  p.vx += ax * 900 * dt;
  p.vy += ay * 900 * dt;
  p.vx = clamp(p.vx, -SPEED, SPEED);
  p.vy = clamp(p.vy, -SPEED, SPEED);
  if (!ax) p.vx *= (1 - 3 * dt);
  if (!ay) p.vy *= (1 - 3 * dt);
  p.x = clamp(p.x + p.vx * dt, 20, WORLD - 20);
  p.y = clamp(p.y + p.vy * dt, 30, H - 70);

  if (state.fire) shoot();

  state.bullets.forEach(function (b) { b.x += b.vx * dt; });
  state.bullets = state.bullets.filter(function (b) { return b.x > -30 && b.x < WORLD + 30; });
  state.enemyBullets.forEach(function (b) { b.x += b.vx * dt; b.y += b.vy * dt; });
  state.enemyBullets = state.enemyBullets.filter(function (b) {
    if (b.x < -30 || b.x > WORLD + 30 || b.y < -30 || b.y > H + 30) return false;
    if (Math.hypot(b.x - p.x, b.y - p.y) < 18) { hurtPlayer(); return false; }
    return true;
  });

  state.enemies.forEach(function (e) {
    if (!e.alive) return;
    var target = null, best = 1e9;
    state.humans.forEach(function (h) {
      if (!h.alive) return;
      var d = Math.abs(h.x - e.x) + Math.abs(H - 40 - e.y);
      if (d < best) { best = d; target = h; }
    });
    var dx = target ? target.x - e.x : p.x - e.x;
    var dy = (target ? H - 60 : p.y) - e.y;
    var len = Math.hypot(dx, dy) || 1;
    e.vx = (dx / len) * e.speed;
    e.vy = (dy / len) * e.speed;
    e.x += e.vx * dt; e.y += e.vy * dt;
    e.bob += dt * 5;
    e.fireT -= dt;
    if (e.fireT <= 0) {
      e.fireT = 2 + Math.random() * 2;
      var ex = p.x - e.x, ey = p.y - e.y, el = Math.hypot(ex, ey) || 1;
      state.enemyBullets.push({ x: e.x, y: e.y, vx: (ex / el) * 240, vy: (ey / el) * 240, r: 4 });
    }
    if (e.y > H - 70) {
      e.alive = false;
      var victim = null;
      state.humans.forEach(function (h) { if (h.alive && Math.abs(h.x - e.x) < 60) victim = h; });
      if (victim) { victim.alive = false; burst(victim.x, H - 40, '#ffd166', 18); state.flash = 'HUMAN LOST!'; state.flashT = 0.9; }
      if (state.humans.every(function (h) { return !h.alive; })) {
        state.status = 'over'; saveBest();
        showModal('💥 City Lost!', 'Every human is gone. You scored ' + state.score + ' points. Best: ' + readBest() + '.', 'Try Again', function () { init(state.diff); });
      }
    }
  });

  for (var i = state.bullets.length - 1; i >= 0; i--) {
    var b = state.bullets[i], hit = false;
    for (var j = 0; j < state.enemies.length; j++) {
      var e = state.enemies[j];
      if (!e.alive) continue;
      if (Math.hypot(b.x - e.x, b.y - e.y) < 24) {
        e.alive = false; state.score += 80; updateStats(); burst(e.x, e.y, '#c79bff', 14);
        hit = true; break;
      }
    }
    if (hit) state.bullets.splice(i, 1);
  }

  if (state.status === 'playing' && state.enemies.every(function (e) { return !e.alive; })) newWave();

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
  var cam = clamp(state.player.x - W / 2, 0, WORLD - W);
  var bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#071a2b'); bg.addColorStop(1, '#123047');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);

  state.stars.forEach(function (s) {
    ctx.globalAlpha = s.a;
    ctx.fillStyle = '#fff';
    var sx = s.x - cam;
    if (sx > -5 && sx < W + 5) { ctx.beginPath(); ctx.arc(sx, s.y, s.r, 0, Math.PI * 2); ctx.fill(); }
  });
  ctx.globalAlpha = 1;

  ctx.fillStyle = '#3b2a1a';
  roundRect(-cam, H - 40, WORLD, 40, 0); ctx.fill();
  state.humans.forEach(function (h) {
    if (!h.alive) return;
    var x = h.x - cam;
    ctx.fillStyle = '#7cf6d8';
    ctx.beginPath(); ctx.arc(x, H - 52, 12, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(x - 4, H - 55, 2, 0, Math.PI * 2); ctx.arc(x + 4, H - 55, 2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(124,246,216,0.4)';
    ctx.beginPath(); ctx.arc(x, H - 52, 20 + Math.sin(performance.now() / 300 + h.phase) * 3, 0, Math.PI * 2); ctx.fill();
  });

  state.enemies.forEach(function (e) {
    if (!e.alive) return;
    var x = e.x - cam;
    ctx.fillStyle = '#c79bff';
    ctx.beginPath();
    ctx.moveTo(x, e.y - 16); ctx.lineTo(x + 20, e.y); ctx.lineTo(x, e.y + 16); ctx.lineTo(x - 20, e.y);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(x, e.y - 2, 3, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(199,155,255,0.4)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x, e.y, 20 + Math.sin(e.bob) * 3, 0, Math.PI * 2); ctx.stroke();
  });

  var p = state.player;
  if (!(p.invuln > 0 && Math.floor(p.invuln * 10) % 2 === 0)) {
    var px = p.x - cam, py = p.y;
    ctx.fillStyle = '#7cf6d8';
    ctx.beginPath(); ctx.moveTo(px + 20, py); ctx.lineTo(px - 16, py - 11); ctx.lineTo(px - 8, py); ctx.lineTo(px - 16, py + 11); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffd166';
    ctx.beginPath(); ctx.arc(px - 2, py, 4, 0, Math.PI * 2); ctx.fill();
    if (Math.random() < 0.6) {
      ctx.fillStyle = 'rgba(255,209,102,0.7)';
      ctx.beginPath(); ctx.arc(px - 20 - Math.random() * 10, py, 3, 0, Math.PI * 2); ctx.fill();
    }
  }

  ctx.fillStyle = '#ffd166';
  state.bullets.forEach(function (b) {
    if (b.x - cam < 0 || b.x - cam > W) return;
    roundRect(b.x - cam - 4, b.y - 2, 8, 4, 2); ctx.fill();
  });
  ctx.fillStyle = '#ff8a6b';
  state.enemyBullets.forEach(function (b) {
    if (b.x - cam < 0 || b.x - cam > W) return;
    ctx.beginPath(); ctx.arc(b.x - cam, b.y, b.r, 0, Math.PI * 2); ctx.fill();
  });

  state.particles.forEach(function (q) {
    var qx = q.x - cam;
    if (qx < -10 || qx > W + 10) return;
    ctx.globalAlpha = Math.max(0, q.life * 2); ctx.fillStyle = q.color;
    ctx.beginPath(); ctx.arc(qx, q.y, 3, 0, Math.PI * 2); ctx.fill();
  });
  ctx.globalAlpha = 1;

  if (state.flashT > 0) {
    ctx.globalAlpha = Math.min(1, state.flashT * 1.8); ctx.fillStyle = '#fff';
    ctx.font = '800 40px "Baloo 2", sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(state.flash, W / 2, 80); ctx.globalAlpha = 1;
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
  if (k === ' ') { state.fire = true; shoot(); e.preventDefault(); }
});
window.addEventListener('keyup', function (e) {
  if (!state) return;
  var k = e.key;
  if (k === 'ArrowLeft' || k === 'a' || k === 'A') state.keys.left = false;
  if (k === 'ArrowRight' || k === 'd' || k === 'D') state.keys.right = false;
  if (k === 'ArrowUp' || k === 'w' || k === 'W') state.keys.up = false;
  if (k === 'ArrowDown' || k === 's' || k === 'S') state.keys.down = false;
  if (k === ' ') state.fire = false;
});
canvas.addEventListener('pointerdown', function () { if (state) { state.fire = true; shoot(); } });
canvas.addEventListener('pointerup', function () { if (state) state.fire = false; });

initGameFrame({
  title: 'Defender', emoji: '🛸',
  difficulties: [{ value: 'easy', label: 'Easy' }, { value: 'medium', label: 'Medium' }, { value: 'hard', label: 'Hard' }],
  defaultDifficulty: 'medium',
  onDifficulty: function (d) { init(d); },
  onRestart: function () { init(state ? state.diff : 'medium'); }
});

init('medium');
