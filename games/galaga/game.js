'use strict';

var W = 640;
var H = 560;
var BEST_KEY = 'best-galaga';
var PLAYER_Y = H - 58;
var ROW_COLORS = ['#ff8a6b', '#ffd166', '#7cf6d8', '#c79bff'];

var DIFFS = {
  easy: { rows: 3, cols: 6, diveEvery: 3.0, diveRate: 0.5, enemyFire: 2.6, playerSpeed: 320 },
  medium: { rows: 4, cols: 7, diveEvery: 2.3, diveRate: 0.62, enemyFire: 1.9, playerSpeed: 340 },
  hard: { rows: 4, cols: 8, diveEvery: 1.7, diveRate: 0.72, enemyFire: 1.4, playerSpeed: 360 }
};

var canvas = document.getElementById('canvas');
var ctx = canvas.getContext('2d');
var state = null;
var raf = null;
var lastTime = 0;

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function randRange(a, b) { return a + Math.random() * (b - a); }
function dist2(ax, ay, bx, by) { var dx = ax - bx; var dy = ay - by; return dx * dx + dy * dy; }

function readBest() {
  try { var v = parseInt(localStorage.getItem(BEST_KEY), 10); return isFinite(v) ? v : 0; } catch (e) { return 0; }
}
function saveBest() {
  try { if (state && state.score > readBest()) localStorage.setItem(BEST_KEY, String(state.score)); } catch (e) { /* ignore */ }
}
function setMessage(text) {
  var el = document.getElementById('message');
  if (el) el.textContent = text;
}
function updateStats() {
  if (!state) return;
  var score = document.getElementById('score');
  var wave = document.getElementById('wave');
  var lives = document.getElementById('lives');
  var best = document.getElementById('best');
  if (score) score.textContent = String(state.score);
  if (wave) wave.textContent = String(state.wave);
  if (lives) lives.textContent = String(state.lives);
  if (best) best.textContent = state.best > 0 ? String(state.best) : '—';
}

function makeStars() {
  var stars = [];
  for (var i = 0; i < 90; i++) {
    stars.push({ x: Math.random() * W, y: Math.random() * H, r: randRange(0.4, 1.7), a: randRange(0.15, 0.8), sp: randRange(6, 26) });
  }
  return stars;
}

function spawnWave() {
  var cfg = state.cfg;
  var spacing = 56;
  var rowH = 44;
  var top = 92;
  var enemies = [];
  for (var r = 0; r < cfg.rows; r++) {
    for (var c = 0; c < cfg.cols; c++) {
      var hx = W / 2 + (c - (cfg.cols - 1) / 2) * spacing;
      var hy = top + r * rowH;
      enemies.push({
        slotR: r, slotC: c, hx: hx, hy: hy, x: hx, y: hy,
        r: 16, row: r, alive: true,
        phase: 'formation', t: 0, sx: hx, sy: hy, tx: hx, fired: false,
        color: ROW_COLORS[r % ROW_COLORS.length],
        wob: Math.random() * Math.PI * 2
      });
    }
  }
  state.enemies = enemies;
  state.swayT = 0;
  state.nextDive = state.cfg.diveEvery;
  state.nextShot = state.cfg.enemyFire;
  state.doubleT = state.wave > 1 ? 8 : 0;
}

function init(diff) {
  if (raf) cancelAnimationFrame(raf);
  raf = null;
  lastTime = 0;
  var cfg = DIFFS[diff] || DIFFS.medium;
  state = {
    diff: DIFFS[diff] ? diff : 'medium',
    cfg: cfg,
    status: 'playing',
    score: 0,
    wave: 1,
    lives: 3,
    best: readBest(),
    player: { x: W / 2, y: PLAYER_Y, w: 40, h: 34, cool: 0, invuln: 0 },
    bullets: [],
    enemyBullets: [],
    enemies: [],
    particles: [],
    stars: makeStars(),
    keys: { left: false, right: false, fire: false },
    pointerX: null,
    swayT: 0,
    nextDive: cfg.diveEvery,
    nextShot: cfg.enemyFire,
    doubleT: 0,
    clearT: 0,
    flash: '',
    flashT: 0
  };
  spawnWave();
  updateStats();
  setMessage('← → or drag to move · Space or tap to shoot!');
  raf = requestAnimationFrame(loop);
}

function shoot() {
  if (!state || state.status !== 'playing') return;
  var p = state.player;
  if (p.cool > 0) return;
  p.cool = state.doubleT > 0 ? 0.17 : 0.22;
  if (state.doubleT > 0) {
    state.bullets.push({ x: p.x - 9, y: p.y - 18, vy: -560, r: 3 });
    state.bullets.push({ x: p.x + 9, y: p.y - 18, vy: -560, r: 3 });
  } else {
    state.bullets.push({ x: p.x, y: p.y - 20, vy: -560, r: 3 });
  }
}

function burst(x, y, color, count) {
  for (var i = 0; i < count; i++) {
    var a = Math.random() * Math.PI * 2;
    var sp = randRange(40, 220);
    state.particles.push({
      x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
      life: randRange(0.3, 0.7), max: 0.7, color: color, size: randRange(2, 4)
    });
  }
}

function launchDive() {
  var formation = state.enemies.filter(function (e) { return e.alive && e.phase === 'formation'; });
  if (!formation.length) return;
  var enemy = formation[Math.floor(Math.random() * formation.length)];
  enemy.phase = 'dive';
  enemy.t = 0;
  enemy.sx = enemy.x;
  enemy.sy = enemy.y;
  enemy.tx = clamp(state.player.x + randRange(-60, 60), 30, W - 30);
  enemy.fired = false;
}

function randomFormationShot() {
  var formation = state.enemies.filter(function (e) { return e.alive && e.phase === 'formation'; });
  if (!formation.length) return;
  var enemy = formation[Math.floor(Math.random() * formation.length)];
  aimedShot(enemy.x, enemy.y + 14);
}

function aimedShot(x, y) {
  var p = state.player;
  var angle = Math.atan2(p.y - y, p.x - x);
  var speed = 230 + state.wave * 12;
  state.enemyBullets.push({ x: x, y: y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, r: 4 });
}

function killEnemy(enemy, giveScore) {
  if (!enemy.alive) return;
  enemy.alive = false;
  burst(enemy.x, enemy.y, enemy.color, 14);
  if (giveScore) {
    state.score += 50 + (state.cfg.rows - enemy.slotR) * 10;
    updateStats();
  }
}

function hitPlayer() {
  var p = state.player;
  if (p.invuln > 0) return;
  state.lives -= 1;
  updateStats();
  burst(p.x, p.y, '#ff8a6b', 22);
  state.flash = 'OUCH!';
  state.flashT = 0.8;
  if (state.lives <= 0) {
    gameOver();
    return;
  }
  p.invuln = 1.8;
  p.x = W / 2;
}

function gameOver() {
  state.status = 'over';
  saveBest();
  state.best = Math.max(state.best, state.score);
  updateStats();
  setMessage('Galaxy lost — but what a run!');
  if (typeof showModal === 'function') {
    showModal('💥 Game Over!', 'You scored ' + state.score + ' points and reached wave ' + state.wave + '. Best: ' + Math.max(state.best, state.score) + '.', 'Try Again', function () { init(state ? state.diff : 'medium'); });
  }
}

function waveClear() {
  state.status = 'waveclear';
  state.clearT = 1.4;
  state.score += 100 * state.wave;
  saveBest();
  updateStats();
  state.flash = 'WAVE CLEAR!';
  state.flashT = 1.3;
  if (typeof burstConfetti === 'function') burstConfetti();
}

function nextWave() {
  state.wave += 1;
  state.cfg = {
    rows: state.cfg.rows,
    cols: state.cfg.cols,
    diveEvery: Math.max(1.0, DIFFS[state.diff].diveEvery - state.wave * 0.1),
    diveRate: DIFFS[state.diff].diveRate + state.wave * 0.015,
    enemyFire: Math.max(0.8, DIFFS[state.diff].enemyFire - state.wave * 0.06),
    playerSpeed: DIFFS[state.diff].playerSpeed
  };
  spawnWave();
  state.status = 'playing';
  state.bullets = [];
  state.enemyBullets = [];
  setMessage('Wave ' + state.wave + ' — double shot unlocked!');
  updateStats();
}

function update(dt) {
  if (!state || state.status === 'over') return;

  if (state.status === 'waveclear') {
    state.clearT -= dt;
    state.flashT = Math.max(0, state.flashT - dt);
    updateParticles(dt);
    if (state.clearT <= 0) nextWave();
    return;
  }

  var p = state.player;
  state.swayT += dt;
  var dir = (state.keys.left ? -1 : 0) + (state.keys.right ? 1 : 0);
  if (dir !== 0) p.x += dir * state.cfg.playerSpeed * dt;
  else if (state.pointerX !== null) {
    var dx = state.pointerX - p.x;
    p.x += clamp(dx, -state.cfg.playerSpeed * 1.5 * dt, state.cfg.playerSpeed * 1.5 * dt);
  }
  p.x = clamp(p.x, 26, W - 26);
  p.cool = Math.max(0, p.cool - dt);
  p.invuln = Math.max(0, p.invuln - dt);
  state.doubleT = Math.max(0, state.doubleT - dt);
  state.flashT = Math.max(0, state.flashT - dt);

  if (state.keys.fire) shoot();

  state.bullets.forEach(function (b) { b.y += b.vy * dt; });
  state.bullets = state.bullets.filter(function (b) { return b.y > -20; });

  state.enemyBullets.forEach(function (b) {
    b.x += b.vx * dt;
    b.y += b.vy * dt;
  });
  state.enemyBullets = state.enemyBullets.filter(function (b) {
    if (b.x < -20 || b.x > W + 20 || b.y > H + 20) return false;
    if (dist2(b.x, b.y, p.x, p.y) < 18 * 18) { hitPlayer(); return false; }
    return true;
  });

  state.enemies.forEach(function (enemy) {
    if (!enemy.alive) return;
    if (enemy.phase === 'formation') {
      enemy.x = enemy.hx + Math.sin(state.swayT * 1.1 + enemy.wob) * (14 + state.wave * 2.5);
      enemy.y = enemy.hy + Math.sin(state.swayT * 1.7 + enemy.wob) * 4;
    } else if (enemy.phase === 'dive') {
      enemy.t += state.cfg.diveRate * dt;
      var t = Math.min(enemy.t, 1);
      enemy.x = enemy.sx + (enemy.tx - enemy.sx) * t + Math.sin(t * Math.PI * 3) * 70;
      enemy.y = enemy.sy + t * (H + 90 - enemy.sy);
      if (!enemy.fired && t > 0.45) {
        enemy.fired = true;
        aimedShot(enemy.x, enemy.y + 10);
      }
      if (enemy.t >= 1) {
        enemy.phase = 'return';
        enemy.x = enemy.hx;
        enemy.y = -50;
      }
    } else if (enemy.phase === 'return') {
      enemy.y += 330 * dt;
      if (enemy.y >= enemy.hy) {
        enemy.y = enemy.hy;
        enemy.phase = 'formation';
      }
    }
  });

  for (var i = state.bullets.length - 1; i >= 0; i--) {
    var bullet = state.bullets[i];
    var hit = false;
    for (var j = 0; j < state.enemies.length; j++) {
      var enemy = state.enemies[j];
      if (!enemy.alive) continue;
      if (dist2(bullet.x, bullet.y, enemy.x, enemy.y) < (enemy.r + bullet.r) * (enemy.r + bullet.r)) {
        killEnemy(enemy, true);
        hit = true;
        break;
      }
    }
    if (hit) state.bullets.splice(i, 1);
  }

  state.enemies.forEach(function (enemy) {
    if (!enemy.alive) return;
    if (dist2(enemy.x, enemy.y, p.x, p.y) < (enemy.r + 14) * (enemy.r + 14)) {
      killEnemy(enemy, false);
      hitPlayer();
    }
  });

  if (state.status !== 'over' && state.enemies.every(function (e) { return !e.alive; })) {
    waveClear();
  }

  updateParticles(dt);

  if (state.status !== 'playing') return;

  state.nextDive -= dt;
  if (state.nextDive <= 0) {
    launchDive();
    state.nextDive = Math.max(0.9, state.cfg.diveEvery - state.wave * 0.05) + randRange(-0.2, 0.5);
  }
  state.nextShot -= dt;
  if (state.nextShot <= 0) {
    randomFormationShot();
    state.nextShot = Math.max(0.7, state.cfg.enemyFire) + randRange(-0.2, 0.4);
  }

  state.stars.forEach(function (star) {
    star.y += star.sp * dt;
    if (star.y > H) { star.y = -2; star.x = Math.random() * W; }
  });
}

function updateParticles(dt) {
  state.particles.forEach(function (part) {
    part.x += part.vx * dt;
    part.y += part.vy * dt;
    part.life -= dt;
  });
  state.particles = state.particles.filter(function (part) { return part.life > 0; });
}

function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
}

function drawStars() {
  ctx.fillStyle = 'rgba(223,233,255,0.8)';
  state.stars.forEach(function (star) {
    ctx.globalAlpha = star.a;
    ctx.beginPath();
    ctx.arc(star.x, star.y, star.r, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.globalAlpha = 1;
}

function drawEnemy(enemy) {
  var s = 1 + (enemy.phase === 'dive' ? 0.12 * Math.sin(enemy.t * 20) : 0);
  ctx.save();
  ctx.translate(enemy.x, enemy.y);
  ctx.scale(s, s);
  if (enemy.phase === 'dive') {
    ctx.shadowColor = enemy.color;
    ctx.shadowBlur = 16;
  }
  ctx.fillStyle = enemy.color;
  ctx.beginPath();
  ctx.ellipse(0, 0, 17, 12, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = shade(enemy.color, -55);
  ctx.beginPath();
  ctx.moveTo(-16, 2); ctx.lineTo(-26, 10); ctx.lineTo(-8, 8);
  ctx.moveTo(16, 2); ctx.lineTo(26, 10); ctx.lineTo(8, 8);
  ctx.fill();
  ctx.fillStyle = '#0b0a1f';
  ctx.beginPath();
  ctx.arc(-5, -2, 3.4, 0, Math.PI * 2);
  ctx.arc(5, -2, 3.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath();
  ctx.arc(-6, -3.4, 1.2, 0, Math.PI * 2);
  ctx.arc(4, -3.4, 1.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.restore();
}

function drawPlayer() {
  var p = state.player;
  if (p.invuln > 0 && Math.floor(p.invuln * 12) % 2 === 0) return;
  ctx.save();
  ctx.translate(p.x, p.y);
  var grad = ctx.createLinearGradient(0, -22, 0, 22);
  grad.addColorStop(0, '#9ff7e4');
  grad.addColorStop(1, '#2a8f7d');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(0, -24);
  ctx.lineTo(11, -6);
  ctx.lineTo(24, 8);
  ctx.lineTo(10, 10);
  ctx.lineTo(4, 20);
  ctx.lineTo(-4, 20);
  ctx.lineTo(-10, 10);
  ctx.lineTo(-24, 8);
  ctx.lineTo(-11, -6);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ffd166';
  ctx.beginPath();
  ctx.moveTo(0, -14);
  ctx.lineTo(5, -2);
  ctx.lineTo(-5, -2);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(255,138,107,0.9)';
  ctx.beginPath();
  ctx.moveTo(-6, 14);
  ctx.lineTo(0, 26 + Math.sin(Date.now() / 60) * 3);
  ctx.lineTo(6, 14);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawBullets() {
  ctx.fillStyle = '#ffd166';
  ctx.shadowColor = 'rgba(255,209,102,0.9)';
  ctx.shadowBlur = 10;
  state.bullets.forEach(function (b) {
    roundRect(b.x - 2, b.y - 8, 4, 14, 2);
    ctx.fill();
  });
  ctx.shadowColor = 'rgba(255,138,107,0.9)';
  ctx.fillStyle = '#ff8a6b';
  state.enemyBullets.forEach(function (b) {
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.shadowBlur = 0;
}

function drawParticles() {
  state.particles.forEach(function (part) {
    ctx.globalAlpha = Math.max(0, part.life / part.max);
    ctx.fillStyle = part.color;
    ctx.beginPath();
    ctx.arc(part.x, part.y, part.size, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.globalAlpha = 1;
}

function drawFlash() {
  if (state.flashT <= 0 || !state.flash) return;
  ctx.globalAlpha = Math.min(1, state.flashT * 1.6);
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 38px "Baloo 2", sans-serif';
  ctx.textAlign = 'center';
  ctx.shadowColor = 'rgba(199,155,255,0.9)';
  ctx.shadowBlur = 18;
  ctx.fillText(state.flash, W / 2, H / 2 - 30);
  ctx.shadowBlur = 0;
  ctx.globalAlpha = 1;
}

function shade(hex, amount) {
  var n = parseInt(hex.slice(1), 16);
  var r = clamp(((n >> 16) & 255) + amount, 0, 255);
  var g = clamp(((n >> 8) & 255) + amount, 0, 255);
  var b = clamp((n & 255) + amount, 0, 255);
  return 'rgb(' + r + ',' + g + ',' + b + ')';
}

function draw() {
  if (!state) return;
  var bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#120a33');
  bg.addColorStop(1, '#060512');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  drawStars();
  state.enemies.forEach(function (enemy) { if (enemy.alive) drawEnemy(enemy); });
  drawBullets();
  drawPlayer();
  drawParticles();
  drawFlash();
  if (state.status === 'waveclear') {
    ctx.fillStyle = 'rgba(124,246,216,0.95)';
    ctx.font = '800 24px "Baloo 2", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Wave ' + (state.wave + 1) + ' incoming…', W / 2, H / 2 + 30);
  }
}

function loop(now) {
  var dt = lastTime ? Math.min((now - lastTime) / 1000, 0.05) : 0.016;
  lastTime = now;
  if (state) {
    update(dt);
    draw();
  }
  raf = requestAnimationFrame(loop);
}

function pointerX(event) {
  var rect = canvas.getBoundingClientRect();
  return (event.clientX - rect.left) * (W / rect.width);
}

canvas.addEventListener('pointermove', function (event) {
  if (state) state.pointerX = pointerX(event);
});
canvas.addEventListener('pointerdown', function (event) {
  if (!state) return;
  state.pointerX = pointerX(event);
  state.keys.fire = true;
  shoot();
});
canvas.addEventListener('pointerup', function () { if (state) state.keys.fire = false; });
canvas.addEventListener('pointercancel', function () { if (state) state.keys.fire = false; });

window.addEventListener('keydown', function (event) {
  if (!state) return;
  var key = event.key;
  if (key === 'ArrowLeft' || key === 'a' || key === 'A') { state.keys.left = true; event.preventDefault(); }
  if (key === 'ArrowRight' || key === 'd' || key === 'D') { state.keys.right = true; event.preventDefault(); }
  if (key === ' ' || key === 'Spacebar') { state.keys.fire = true; shoot(); event.preventDefault(); }
});
window.addEventListener('keyup', function (event) {
  if (!state) return;
  var key = event.key;
  if (key === 'ArrowLeft' || key === 'a' || key === 'A') state.keys.left = false;
  if (key === 'ArrowRight' || key === 'd' || key === 'D') state.keys.right = false;
  if (key === ' ' || key === 'Spacebar') state.keys.fire = false;
});

initGameFrame({
  title: 'Galaga',
  emoji: '🚀',
  difficulties: [
    { value: 'easy', label: 'Easy' },
    { value: 'medium', label: 'Medium' },
    { value: 'hard', label: 'Hard' }
  ],
  defaultDifficulty: 'medium',
  onDifficulty: function (diff) { init(diff); },
  onRestart: function () { init(state ? state.diff : 'medium'); }
});

init('medium');
