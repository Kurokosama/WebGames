'use strict';

var W = 700, H = 480, BEST_KEY = 'best-tennis';
var WIN_SCORE = 7;
var DIFFS = {
  easy: { cpuSpeed: 300, error: 46, ballSpeed: 300 },
  medium: { cpuSpeed: 390, error: 30, ballSpeed: 330 },
  hard: { cpuSpeed: 480, error: 16, ballSpeed: 360 }
};

var canvas = document.getElementById('canvas');
var ctx = canvas.getContext('2d');
var state = null, raf = null, lastTime = 0;

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function readBest() { try { var v = parseInt(localStorage.getItem(BEST_KEY), 10); return isFinite(v) ? v : 0; } catch (e) { return 0; } }
function saveBest() { try { if (state.bestRally > readBest()) localStorage.setItem(BEST_KEY, String(state.bestRally)); } catch (e) { /* ignore */ } }
function setMessage(t) { var el = document.getElementById('message'); if (el) el.textContent = t; }
function updateStats() {
  var map = { you: state.you, cpu: state.cpu, best: Math.max(state.bestRally, readBest()) };
  for (var k in map) { var el = document.getElementById(k); if (el) el.textContent = String(map[k]); }
}

function serve(toPlayer) {
  state.ball = {
    x: W / 2 + (Math.random() - 0.5) * 120,
    y: H / 2,
    vx: (Math.random() < 0.5 ? -1 : 1) * (80 + Math.random() * 60),
    vy: toPlayer ? state.cfg.ballSpeed : -state.cfg.ballSpeed,
    r: 9, lastHitter: null
  };
  state.status = 'playing';
  state.rally = 0;
  state.flash = toPlayer ? 'YOUR SERVE' : 'CPU SERVE';
  state.flashT = 0.7;
}

function init(diff) {
  if (raf) cancelAnimationFrame(raf);
  raf = null; lastTime = 0;
  var cfg = DIFFS[diff] || DIFFS.medium;
  state = {
    diff: DIFFS[diff] ? diff : 'medium', cfg: cfg,
    you: 0, cpu: 0, bestRally: readBest(),
    player: { x: W / 2, w: 116, targetX: W / 2 },
    cpuP: { x: W / 2, w: 110 },
    ball: null, rally: 0, status: 'playing', keys: {},
    flash: '', flashT: 0, particles: [], trail: []
  };
  updateStats();
  setMessage('Move with ← → and return the ball!');
  serve(true);
  raf = requestAnimationFrame(loop);
}

function scorePoint(who) {
  if (who === 'you') { state.you += 1; } else { state.cpu += 1; }
  state.bestRally = Math.max(state.bestRally, state.rally);
  saveBest();
  updateStats();
  state.flash = who === 'you' ? 'POINT YOU!' : 'POINT CPU'; state.flashT = 0.8;
  burst(state.ball.x, who === 'you' ? 20 : H - 20, who === 'you' ? '#7cf6d8' : '#ff8a6b', 14);
  state.ball = null;
  if (state.you >= WIN_SCORE || state.cpu >= WIN_SCORE) {
    state.status = 'over';
    var win = state.you > state.cpu;
    showModal(win ? '🏆 Set Won!' : '🎾 Good Game!', 'Final score ' + state.you + ' – ' + state.cpu + ' · best rally ' + state.bestRally + ' hits.', 'Play Again', function () { init(state.diff); });
    return;
  }
  setTimeout(function () { if (state && state.status !== 'over') serve(state.cpu < state.you); }, 900);
}

function bounceOffPaddle(paddle, fromPlayer) {
  var b = state.ball;
  var off = (b.x - paddle.x) / (paddle.w / 2);
  var speed = Math.hypot(b.vx, b.vy) * 1.05;
  b.vx = off * 300 + b.vx * 0.15;
  b.vy = fromPlayer ? -Math.abs(speed) : Math.abs(speed);
  b.vx = clamp(b.vx, -420, 420);
  state.rally += 1;
  state.bestRally = Math.max(state.bestRally, state.rally);
  updateStats();
  burst(b.x, b.y, '#ffd166', 6);
  state.flash = 'RALLY ' + state.rally + '!'; state.flashT = 0.35;
}

function update(dt) {
  if (state.flashT > 0) state.flashT -= dt;
  var p = state.player;
  if (state.keys.left) p.targetX -= 520 * dt;
  if (state.keys.right) p.targetX += 520 * dt;
  p.targetX = clamp(p.targetX, p.w / 2 + 8, W - p.w / 2 - 8);
  p.x += clamp(p.targetX - p.x, -900 * dt, 900 * dt);
  p.x = clamp(p.x, p.w / 2 + 8, W - p.w / 2 - 8);

  if (state.status !== 'playing' || !state.ball) return;
  var b = state.ball;

  // CPU tracking with difficulty error
  var aim = b.x + (Math.random() - 0.5) * state.cfg.error;
  var dx = clamp(aim - state.cpuP.x, -state.cfg.cpuSpeed * dt, state.cfg.cpuSpeed * dt);
  state.cpuP.x = clamp(state.cpuP.x + dx, state.cpuP.w / 2 + 8, W - state.cpuP.w / 2 - 8);

  b.x += b.vx * dt;
  b.y += b.vy * dt;
  if (b.x < b.r) { b.x = b.r; b.vx = Math.abs(b.vx); }
  if (b.x > W - b.r) { b.x = W - b.r; b.vx = -Math.abs(b.vx); }

  state.trail.push({ x: b.x, y: b.y });
  if (state.trail.length > 14) state.trail.shift();

  if (b.vy > 0 && b.y + b.r >= H - 56 && b.y + b.r <= H - 30 && Math.abs(b.x - p.x) <= p.w / 2 + 10) {
    bounceOffPaddle(p, true);
  }
  if (b.vy < 0 && b.y - b.r <= 56 && b.y - b.r >= 30 && Math.abs(b.x - state.cpuP.x) <= state.cpuP.w / 2 + 10) {
    bounceOffPaddle(state.cpuP, false);
  }

  if (b.y > H + 20) { scorePoint('cpu'); }
  else if (b.y < -20) { scorePoint('you'); }

  state.particles.forEach(function (q) { q.x += q.vx * dt; q.y += q.vy * dt; q.life -= dt; });
  state.particles = state.particles.filter(function (q) { return q.life > 0; });
}

function burst(x, y, color, n) {
  for (var i = 0; i < n; i++) {
    var a = Math.random() * Math.PI * 2, s = 30 + Math.random() * 130;
    state.particles.push({ x: x, y: y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.45, color: color });
  }
}

function roundRect(x, y, w, h, r) { ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h); }

function draw() {
  var bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#123047'); bg.addColorStop(1, '#1b4a63');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = '#2f7a4f'; ctx.fillRect(20, 20, W - 40, H - 40);
  ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 4;
  ctx.strokeRect(20, 20, W - 40, H - 40);
  ctx.setLineDash([12, 12]); ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(20, H / 2); ctx.lineTo(W - 20, H / 2); ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.font = '700 15px "Baloo 2", sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('YOU', W / 2, H - 9);
  ctx.fillText('CPU', W / 2, 16);

  // paddles
  ctx.fillStyle = '#7cf6d8';
  roundRect(state.player.x - state.player.w / 2, H - 44, state.player.w, 12, 6); ctx.fill();
  ctx.fillStyle = '#ff8a6b';
  roundRect(state.cpuP.x - state.cpuP.w / 2, 32, state.cpuP.w, 12, 6); ctx.fill();

  state.trail.forEach(function (t) {
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.beginPath(); ctx.arc(t.x, t.y, 7, 0, Math.PI * 2); ctx.fill();
  });

  if (state.ball) {
    var b = state.ball;
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath(); ctx.ellipse(b.x + 4, b.y + 6, b.r, b.r * 0.7, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f7f3e8';
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#33505e'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r, -0.6, 1.2); ctx.stroke();
  }

  state.particles.forEach(function (q) {
    ctx.globalAlpha = Math.max(0, q.life * 2); ctx.fillStyle = q.color;
    ctx.beginPath(); ctx.arc(q.x, q.y, 3, 0, Math.PI * 2); ctx.fill();
  });
  ctx.globalAlpha = 1;

  if (state.flashT > 0) {
    ctx.globalAlpha = Math.min(1, state.flashT * 2); ctx.fillStyle = '#fff';
    ctx.font = '800 32px "Baloo 2", sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(state.flash, W / 2, H / 2 - 40); ctx.globalAlpha = 1;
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
  if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') { state.keys.left = true; e.preventDefault(); }
  if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') { state.keys.right = true; e.preventDefault(); }
});
window.addEventListener('keyup', function (e) {
  if (!state) return;
  if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') state.keys.left = false;
  if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') state.keys.right = false;
});
canvas.addEventListener('pointermove', function (e) {
  if (!state) return;
  var rect = canvas.getBoundingClientRect();
  state.player.targetX = (e.clientX - rect.left) * (W / rect.width);
});
canvas.addEventListener('pointerdown', function (e) {
  if (!state) return;
  var rect = canvas.getBoundingClientRect();
  state.player.targetX = (e.clientX - rect.left) * (W / rect.width);
});

initGameFrame({
  title: 'Tennis', emoji: '🎾',
  difficulties: [{ value: 'easy', label: 'Easy' }, { value: 'medium', label: 'Medium' }, { value: 'hard', label: 'Hard' }],
  defaultDifficulty: 'medium',
  onDifficulty: function (d) { init(d); },
  onRestart: function () { init(state ? state.diff : 'medium'); }
});

init('medium');
