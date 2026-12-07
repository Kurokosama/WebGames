'use strict';

var W = 700, H = 520, BEST_KEY = 'best-joust';
var GRAVITY = 430, FLAP = -300, ACCEL = 300, MAXVX = 250;
var DIFFS = {
  easy: { waveEnemies: 2, enemySkill: 0.5, lives: 3 },
  medium: { waveEnemies: 3, enemySkill: 0.75, lives: 3 },
  hard: { waveEnemies: 4, enemySkill: 1, lives: 3 }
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
    player: { x: W / 2, y: H - 90, vx: 0, vy: 0, dir: 1, invuln: 1.2, flapT: 0 },
    enemies: [], particles: [], keys: {}, status: 'playing',
    flash: '', flashT: 0, spawnT: 0
  };
  spawnWave();
  updateStats();
  setMessage('Flap with Space — strike from above!');
  raf = requestAnimationFrame(loop);
}

function spawnWave() {
  state.enemies = [];
  for (var i = 0; i < state.cfg.waveEnemies + state.wave; i++) {
    state.enemies.push({
      x: i % 2 ? W - 80 - Math.random() * 180 : 80 + Math.random() * 180,
      y: 60 + Math.random() * 120,
      vx: (Math.random() < 0.5 ? -1 : 1) * (60 + Math.random() * 70),
      vy: 0, dir: 1, alive: true, bob: Math.random() * Math.PI * 2, invuln: 0.8
    });
  }
}

function hurtPlayer() {
  if (state.player.invuln > 0) return;
  state.lives -= 1; updateStats();
  burst(state.player.x, state.player.y, '#ff8a6b', 18);
  state.flash = 'OUCH!'; state.flashT = 0.8;
  if (state.lives <= 0) {
    state.status = 'over'; saveBest();
    showModal('💥 Game Over!', 'You reached wave ' + state.wave + ' with ' + state.score + ' points. Best: ' + readBest() + '.', 'Try Again', function () { init(state.diff); });
    return;
  }
  state.player.x = W / 2; state.player.y = H - 90;
  state.player.vx = 0; state.player.vy = 0; state.player.invuln = 2;
}

function newWave() {
  state.wave += 1; state.score += 120;
  state.player.x = W / 2; state.player.y = H - 90;
  state.player.vx = 0; state.player.vy = 0; state.player.invuln = 1.2;
  spawnWave(); saveBest(); updateStats();
  state.flash = 'WAVE ' + state.wave + '!'; state.flashT = 1.1;
  setMessage('Wave ' + state.wave + ' — more knights incoming!');
}

function update(dt) {
  if (state.status !== 'playing') return;
  var p = state.player, k = state.keys;
  p.invuln = Math.max(0, p.invuln - dt);
  state.flashT = Math.max(0, state.flashT - dt);

  if (k.left) { p.vx -= ACCEL * dt; p.dir = -1; }
  if (k.right) { p.vx += ACCEL * dt; p.dir = 1; }
  p.vx = clamp(p.vx, -MAXVX, MAXVX);
  if (!k.left && !k.right) p.vx *= (1 - 1.8 * dt);

  p.vy += GRAVITY * dt;
  if (k.flap && p.flapT <= 0) { p.vy = FLAP; p.flapT = 0.28; }
  p.flapT = Math.max(0, p.flapT - dt);
  p.x += p.vx * dt; p.y += p.vy * dt;
  if (p.x < 30) { p.x = 30; p.vx = Math.abs(p.vx) * 0.5; }
  if (p.x > W - 30) { p.x = W - 30; p.vx = -Math.abs(p.vx) * 0.5; }
  p.y = clamp(p.y, 40, H - 40);

  state.enemies.forEach(function (e) {
    if (!e.alive) return;
    e.invuln = Math.max(0, e.invuln - dt);
    var dx = p.x - e.x;
    e.vx += Math.sign(dx) * 90 * state.cfg.enemySkill * dt;
    e.vx = clamp(e.vx, -170, 170);
    if (e.vy > -30 && (e.y > p.y - 40 || Math.random() < 0.02 * state.cfg.enemySkill)) e.vy = -230;
    e.vy += GRAVITY * dt;
    e.x += e.vx * dt; e.y += e.vy * dt;
    e.dir = e.vx < 0 ? -1 : 1;
    if (e.x < 30) { e.x = 30; e.vx = Math.abs(e.vx); }
    if (e.x > W - 30) { e.x = W - 30; e.vx = -Math.abs(e.vx); }
    e.y = clamp(e.y, 40, H - 40);
    e.bob += dt * 6;
  });

  state.enemies.forEach(function (e) {
    if (!e.alive) return;
    var d = Math.hypot(e.x - p.x, e.y - p.y);
    if (d > 30) return;
    var fromAbove = p.vy < -20 && p.y < e.y - 6;
    if (fromAbove && e.invuln <= 0) {
      e.alive = false;
      state.score += 100 + state.wave * 10; updateStats();
      burst(e.x, e.y, '#c79bff', 18);
      state.flash = 'JOUSED!'; state.flashT = 0.5;
    } else if (!fromAbove) {
      hurtPlayer();
    }
  });

  if (state.status === 'playing' && state.enemies.every(function (e) { return !e.alive; })) newWave();

  state.particles.forEach(function (q) { q.x += q.vx * dt; q.y += q.vy * dt; q.life -= dt; });
  state.particles = state.particles.filter(function (q) { return q.life > 0; });
}

function burst(x, y, color, n) {
  for (var i = 0; i < n; i++) {
    var a = Math.random() * Math.PI * 2, s = 40 + Math.random() * 170;
    state.particles.push({ x: x, y: y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.5 + Math.random() * 0.4, color: color });
  }
}

function drawKnight(x, y, dir, flap, color, invuln) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(dir, 1);
  if (invuln > 0 && Math.floor(invuln * 10) % 2 === 0) ctx.globalAlpha = 0.35;
  var flapA = Math.sin(flap) * 0.5;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(0, 6, 24, 12, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-4, 2); ctx.quadraticCurveTo(-14, -12 + flapA * 14, -24, 0); ctx.quadraticCurveTo(-12, 4, -4, 10);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(4, 2); ctx.quadraticCurveTo(14, -12 + flapA * 14, 24, 0); ctx.quadraticCurveTo(12, 4, 4, 10);
  ctx.fill();
  ctx.fillStyle = '#ffd166';
  ctx.beginPath(); ctx.arc(0, -10, 6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#33505e';
  ctx.beginPath(); ctx.arc(2, -11, 1.6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.moveTo(22, 2); ctx.lineTo(42, -6); ctx.lineTo(22, 10); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#c79bff';
  ctx.fillRect(-2, -22, 3, 12);
  ctx.beginPath(); ctx.moveTo(1, -22); ctx.lineTo(9, -18); ctx.lineTo(1, -14); ctx.closePath(); ctx.fill();
  ctx.restore();
}

function roundRect(x, y, w, h, r) { ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h); }

function draw() {
  var bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#1b2c5e'); bg.addColorStop(0.65, '#4a6aa8'); bg.addColorStop(1, '#7fb0d8');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = 'rgba(255,255,255,0.2)';
  for (var i = 0; i < 6; i++) {
    var cx = (i * 137 + (performance.now() / 90) * (i % 2 ? 1 : -1)) % (W + 120) - 30;
    ctx.beginPath(); ctx.ellipse(cx, 70 + i * 42, 60, 18, 0, 0, Math.PI * 2); ctx.fill();
  }

  ctx.fillStyle = '#2f6b3a';
  ctx.beginPath(); ctx.moveTo(0, H); ctx.lineTo(0, H - 40);
  for (var x = 0; x <= W; x += 70) ctx.lineTo(x, H - 40 - Math.sin(x / 70) * 18);
  ctx.lineTo(W, H); ctx.closePath(); ctx.fill();

  state.enemies.forEach(function (e) { if (e.alive) drawKnight(e.x, e.y, e.dir, e.bob, '#c79bff', e.invuln); });
  drawKnight(state.player.x, state.player.y, state.player.dir, performance.now() / 90, '#7cf6d8', state.player.invuln);

  state.particles.forEach(function (q) {
    ctx.globalAlpha = Math.max(0, q.life * 2); ctx.fillStyle = q.color;
    ctx.beginPath(); ctx.arc(q.x, q.y, 3, 0, Math.PI * 2); ctx.fill();
  });
  ctx.globalAlpha = 1;

  if (state.flashT > 0) {
    ctx.globalAlpha = Math.min(1, state.flashT * 1.8); ctx.fillStyle = '#fff';
    ctx.font = '800 42px "Baloo 2", sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(state.flash, W / 2, 90); ctx.globalAlpha = 1;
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
  if (e.key === ' ' || e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') { state.keys.flap = true; e.preventDefault(); }
  if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') { state.keys.left = true; e.preventDefault(); }
  if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') { state.keys.right = true; e.preventDefault(); }
});
window.addEventListener('keyup', function (e) {
  if (!state) return;
  if (e.key === ' ' || e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') state.keys.flap = false;
  if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') state.keys.left = false;
  if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') state.keys.right = false;
});

initGameFrame({
  title: 'Joust', emoji: '🦅',
  difficulties: [{ value: 'easy', label: 'Easy' }, { value: 'medium', label: 'Medium' }, { value: 'hard', label: 'Hard' }],
  defaultDifficulty: 'medium',
  onDifficulty: function (d) { init(d); },
  onRestart: function () { init(state ? state.diff : 'medium'); }
});

init('medium');
