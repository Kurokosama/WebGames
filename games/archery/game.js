'use strict';

var W = 700, H = 520, BEST_KEY = 'best-archery';
var BOW = { x: 92, y: 260 };
var TARGET = { x: 560, y: 255 };
var RINGS = [92, 72, 52, 32, 14];
var ARROWS = 10, GRAVITY = 470, K = 5.2;
var DIFFS = {
  easy: { arrows: 10, wind: 40 },
  medium: { arrows: 10, wind: 80 },
  hard: { arrows: 10, wind: 130 }
};

var canvas = document.getElementById('canvas');
var ctx = canvas.getContext('2d');
var state = null, raf = null, lastTime = 0;

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function readBest() { try { var v = parseInt(localStorage.getItem(BEST_KEY), 10); return isFinite(v) ? v : 0; } catch (e) { return 0; } }
function saveBest() { try { if (state.score > readBest()) localStorage.setItem(BEST_KEY, String(state.score)); } catch (e) { /* ignore */ } }
function setMessage(t) { var el = document.getElementById('message'); if (el) el.textContent = t; }
function updateStats() {
  var map = { score: state.score, arrows: state.arrowsLeft, best: Math.max(state.best, state.score) };
  for (var k in map) { var el = document.getElementById(k); if (el) el.textContent = k === 'best' && map[k] === 0 ? '—' : String(map[k]); }
}

function init(diff) {
  if (raf) cancelAnimationFrame(raf);
  raf = null; lastTime = 0;
  var cfg = DIFFS[diff] || DIFFS.medium;
  var startWind = (Math.random() * 2 - 1) * cfg.wind;
  state = {
    diff: DIFFS[diff] ? diff : 'medium', cfg: cfg,
    score: 0, best: readBest(), arrowsLeft: cfg.arrows,
    arrow: null, trail: [], dragging: false, dragStart: null, dragNow: null,
    wind: startWind, last: 0, status: 'aiming',
    flash: '', flashT: 0, particles: [], shots: 0
  };
  updateStats();
  setMessage('Drag back from the bow and release!');
  raf = requestAnimationFrame(loop);
}

function randWind() { return (Math.random() * 2 - 1) * state.cfg.wind; }

function pointerPos(e) {
  var rect = canvas.getBoundingClientRect();
  return { x: (e.clientX - rect.left) * (W / rect.width), y: (e.clientY - rect.top) * (H / rect.height) };
}

function shoot(vx, vy) {
  var len = Math.hypot(vx, vy);
  if (len < 120) return;
  var speed = Math.min(len, 1150);
  state.arrow = { x: BOW.x, y: BOW.y, vx: vx / len * speed, vy: vy / len * speed, stuck: false };
  state.trail = [];
  state.status = 'flying';
  state.shots += 1;
  state.arrowsLeft -= 1;
  updateStats();
  setMessage('Watch the wind — ' + (state.wind >= 0 ? '→' : '←') + ' ' + Math.abs(Math.round(state.wind)));
}

function scoreHit(dy) {
  var ad = Math.abs(dy);
  var pts = 0;
  if (ad <= RINGS[4]) pts = 10;
  else if (ad <= RINGS[3]) pts = 8;
  else if (ad <= RINGS[2]) pts = 6;
  else if (ad <= RINGS[1]) pts = 4;
  else if (ad <= RINGS[0]) pts = 2;
  return pts;
}

function finishShot(pts, hitY) {
  state.score += pts;
  state.flash = pts === 10 ? 'BULLSEYE! +10' : (pts > 0 ? '+' + pts + ' points!' : 'MISS!');
  state.flashT = 0.9;
  if (pts > 0) {
    burst(TARGET.x, hitY === undefined ? TARGET.y : hitY, '#ffd166', 12);
  }
  updateStats();
  if (state.arrowsLeft <= 0) {
    state.status = 'over';
    saveBest();
    showModal('🏹 Round Complete!', 'You scored ' + state.score + ' points with ' + state.shots + ' arrows. Best: ' + Math.max(state.best, state.score) + '.', 'Shoot Again', function () { init(state.diff); });
  } else {
    state.status = 'aiming';
    state.wind = randWind();
    setMessage('Drag back and release — wind ' + (state.wind >= 0 ? '→' : '←') + ' ' + Math.abs(Math.round(state.wind)));
  }
}

function update(dt) {
  state.flashT = Math.max(0, state.flashT - dt);
  if (state.status === 'flying' && state.arrow) {
    var a = state.arrow;
    a.vx += state.wind * dt;
    a.vy += GRAVITY * dt;
    a.x += a.vx * dt;
    a.y += a.vy * dt;
    state.trail.push({ x: a.x, y: a.y });
    if (state.trail.length > 40) state.trail.shift();

    var prevX = a.x - a.vx * dt, prevY = a.y - a.vy * dt;
    if (prevX < TARGET.x && a.x >= TARGET.x) {
      var t = (TARGET.x - prevX) / (a.x - prevX || 1);
      var yAtTarget = prevY + (a.y - prevY) * t;
      var pts = scoreHit(yAtTarget - TARGET.y);
      a.stuck = true;
      a.x = TARGET.x; a.y = yAtTarget;
      state.status = 'hit';
      setTimeout(function () { finishShot(pts, yAtTarget); }, 420);
    } else if (a.x > W - 20 || a.y > H - 6 || a.y < 0) {
      state.arrow = null;
      state.status = 'hit';
      setTimeout(function () { finishShot(0); }, 260);
    }
  }
  state.particles.forEach(function (q) { q.x += q.vx * dt; q.y += q.vy * dt; q.life -= dt; });
  state.particles = state.particles.filter(function (q) { return q.life > 0; });
}

function burst(x, y, color, n) {
  for (var i = 0; i < n; i++) {
    var a = Math.random() * Math.PI * 2, s = 30 + Math.random() * 140;
    state.particles.push({ x: x, y: y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.5, color: color });
  }
}

function drawTarget() {
  var cx = TARGET.x, cy = TARGET.y;
  [['#f7f3e8', 92], ['#ff8a6b', 72], ['#f7f3e8', 52], ['#4a90c4', 32], ['#ffd166', 14]].forEach(function (ring) {
    ctx.fillStyle = ring[0];
    ctx.beginPath(); ctx.arc(cx, cy, ring[1], 0, Math.PI * 2); ctx.fill();
  });
  ctx.strokeStyle = 'rgba(51,80,94,0.5)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(cx, cy, 92, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#33505e'; ctx.font = '800 16px "Baloo 2", sans-serif'; ctx.textAlign = 'center'; ctx.fillText('10', cx, cy + 5);
  ctx.fillStyle = '#33505e'; ctx.font = '700 13px "Baloo 2", sans-serif'; ctx.fillText('🎯', cx, cy - 108);
}

function draw() {
  var sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#12352e'); sky.addColorStop(0.7, '#2b6b52'); sky.addColorStop(1, '#8fc7a1');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.font = '700 15px "Baloo 2", sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('Wind', TARGET.x, 40);
  ctx.font = '700 20px "Baloo 2", sans-serif';
  ctx.fillText(state.wind >= 0 ? '→ ' + Math.abs(Math.round(state.wind)) : '← ' + Math.abs(Math.round(state.wind)), TARGET.x, 66);

  drawTarget();

  ctx.fillStyle = '#2f6b3a';
  ctx.beginPath(); ctx.moveTo(0, H); ctx.lineTo(0, H - 46);
  for (var x = 0; x <= W; x += 80) ctx.lineTo(x, H - 46 - Math.sin(x / 80) * 10);
  ctx.lineTo(W, H); ctx.closePath(); ctx.fill();

  // bow
  ctx.strokeStyle = '#c0742e'; ctx.lineWidth = 6;
  ctx.beginPath(); ctx.arc(BOW.x, BOW.y, 48, -1.25, 1.25); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(BOW.x + 15, BOW.y - 46); ctx.lineTo(BOW.x + 15, BOW.y + 46); ctx.stroke();

  if (state.dragging && state.dragNow) {
    var pull = { x: state.dragStart.x - state.dragNow.x, y: state.dragStart.y - state.dragNow.y };
    var len = Math.hypot(pull.x, pull.y);
    var power = Math.min(len / 230, 1);
    ctx.strokeStyle = 'rgba(255,209,102,' + (0.4 + power * 0.6) + ')'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(BOW.x + 15, BOW.y); ctx.lineTo(state.dragNow.x, state.dragNow.y); ctx.stroke();
    ctx.fillStyle = 'rgba(255,209,102,0.9)';
    ctx.font = '700 14px "Baloo 2", sans-serif'; ctx.fillText('Power ' + Math.round(power * 100) + '%', BOW.x + 20, BOW.y - 66);
  }

  state.trail.forEach(function (p) { ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.beginPath(); ctx.arc(p.x, p.y, 2, 0, Math.PI * 2); ctx.fill(); });

  if (state.arrow) {
    var a = state.arrow;
    var ang = Math.atan2(a.vy, a.vx);
    ctx.save(); ctx.translate(a.x, a.y); ctx.rotate(ang);
    ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(-22, 0); ctx.lineTo(12, 0); ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.moveTo(12, 0); ctx.lineTo(2, -5); ctx.lineTo(2, 5); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#ff8a6b';
    ctx.beginPath(); ctx.moveTo(-22, 0); ctx.lineTo(-14, -6); ctx.moveTo(-22, 0); ctx.lineTo(-14, 6); ctx.stroke();
    ctx.restore();
  }

  state.particles.forEach(function (q) {
    ctx.globalAlpha = Math.max(0, q.life * 2); ctx.fillStyle = q.color;
    ctx.beginPath(); ctx.arc(q.x, q.y, 3, 0, Math.PI * 2); ctx.fill();
  });
  ctx.globalAlpha = 1;

  if (state.flashT > 0) {
    ctx.globalAlpha = Math.min(1, state.flashT * 1.6); ctx.fillStyle = '#fff';
    ctx.font = '800 34px "Baloo 2", sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(state.flash, W / 2, 140); ctx.globalAlpha = 1;
  }
}

function loop(now) {
  var dt = lastTime ? Math.min((now - lastTime) / 1000, 0.05) : 0.016;
  lastTime = now;
  if (state) { update(dt); draw(); }
  raf = requestAnimationFrame(loop);
}

canvas.addEventListener('pointerdown', function (e) {
  if (!state || state.status !== 'aiming') return;
  state.dragging = true;
  state.dragStart = pointerPos(e);
  state.dragNow = state.dragStart;
});
canvas.addEventListener('pointermove', function (e) {
  if (!state || !state.dragging) return;
  state.dragNow = pointerPos(e);
});
function releaseDrag() {
  if (!state || !state.dragging) return;
  state.dragging = false;
  if (!state.dragNow) return;
  var pull = { x: state.dragStart.x - state.dragNow.x, y: state.dragStart.y - state.dragNow.y };
  state.dragNow = null;
  shoot(pull.x * K, pull.y * K);
}
canvas.addEventListener('pointerup', releaseDrag);
canvas.addEventListener('pointercancel', function () {
  if (!state) return;
  state.dragging = false; state.dragNow = null;
});

initGameFrame({
  title: 'Archery', emoji: '🏹',
  difficulties: [{ value: 'easy', label: 'Easy' }, { value: 'medium', label: 'Medium' }, { value: 'hard', label: 'Hard' }],
  defaultDifficulty: 'medium',
  onDifficulty: function (d) { init(d); },
  onRestart: function () { init(state ? state.diff : 'medium'); }
});

init('medium');
