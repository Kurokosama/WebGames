'use strict';

/*
 * Galaxian — defend the galaxy from fluttering alien swarms.
 * The formation sways side to side, and every few seconds an alien breaks away
 * and dives at your ship. Clear the whole swarm to reach the next wave.
 */

var W = 640, H = 560;
var PLAYER_Y = H - 56;
var BEST_KEY = 'best-galaxian';

var COLS = 7, ROWS = 4;
var COL_GAP = 64, ROW_H = 46;
var FORM_TOP = 96;
var ROW_COLORS = ['#ff8a6b', '#ffd166', '#7cf6d8', '#c79bff'];

var DIFFS = {
  easy:   { fireMs: 1.55, enemyFire: 2.4, diveEvery: 3.0, diveSpeed: 132, label: 'Easy' },
  medium: { fireMs: 1.2,  enemyFire: 1.85, diveEvery: 2.2, diveSpeed: 158, label: 'Medium' },
  hard:   { fireMs: 0.92, enemyFire: 1.4, diveEvery: 1.6, diveSpeed: 188, label: 'Hard' }
};

var state = null;
var keysBound = false;
var padsBound = false;
var rafId = 0;
var lastTime = 0;
var byId = function (id) { return document.getElementById(id); };

function rnd(a, b) { return a + Math.random() * (b - a); }
function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

function readBest() {
  try {
    var v = parseInt(localStorage.getItem(BEST_KEY), 10);
    return isNaN(v) ? 0 : v;
  } catch (e) { return 0; }
}

function saveBest() {
  try {
    if (state.score > readBest()) localStorage.setItem(BEST_KEY, String(state.score));
  } catch (e) { /* ignore */ }
}

function updateStats() {
  var sc = byId('score'); if (sc) sc.textContent = String(state.score);
  var wv = byId('wave'); if (wv) wv.textContent = String(state.wave);
  var lv = byId('lives'); if (lv) lv.textContent = String(state.lives);
  var be = byId('best'); if (be) be.textContent = String(Math.max(readBest(), state.score));
}

function setMessage(text) {
  var el = byId('message');
  if (el) el.textContent = text;
}

function flash(text, color) {
  state.flash = text;
  state.flashColor = color || '#ffd166';
  state.flashT = 1.1;
}

function init(diff) {
  if (rafId) cancelAnimationFrame(rafId);
  var cfg = DIFFS[diff] ? diff : 'medium';
  state = {
    diff: cfg,
    cfg: DIFFS[cfg],
    score: 0,
    wave: 1,
    lives: 3,
    status: 'playing',
    player: { x: W / 2, y: PLAYER_Y, cool: 0, invuln: 1.2 },
    bullets: [],
    enemyBullets: [],
    enemies: [],
    stars: [],
    particles: [],
    keys: { left: false, right: false, fire: false },
    sway: 0,
    time: 0,
    fireTimer: 1.2,
    enemyFireTimer: 1.6,
    diveTimer: 1.4,
    waveTimer: 0,
    flash: '',
    flashColor: '#ffd166',
    flashT: 0
  };
  for (var i = 0; i < 90; i++) {
    state.stars.push({
      x: Math.random() * W,
      y: Math.random() * H,
      size: Math.random() < 0.78 ? 1 : 2,
      speed: 6 + Math.random() * 26,
      alpha: 0.3 + Math.random() * 0.7
    });
  }
  spawnWave();
  bindKeys();
  bindPads();
  updateStats();
  setMessage('Move with the arrow keys and fire with Space. Watch for divers!');
  lastTime = 0;
  flash('WAVE 1', '#7cf6d8');
  rafId = requestAnimationFrame(loop);
}

function spawnWave() {
  state.enemies = [];
  var rows = Math.min(ROWS, 2 + Math.ceil(state.wave / 2));
  for (var r = 0; r < rows; r++) {
    for (var c = 0; c < COLS; c++) {
      var hx = W / 2 + (c - (COLS - 1) / 2) * COL_GAP;
      var hy = FORM_TOP + r * ROW_H;
      state.enemies.push({
        col: c, row: r, hx: hx, hy: hy,
        x: hx, y: hy,
        phase: 'formation',
        vx: 0, vy: 0,
        color: ROW_COLORS[r % ROW_COLORS.length],
        alive: true,
        wob: Math.random() * Math.PI * 2
      });
    }
  }
  state.fireTimer = 1.1;
  state.enemyFireTimer = 1.4;
  state.diveTimer = 1.1;
}

function aliveEnemies() {
  return state.enemies.filter(function (enemy) { return enemy.alive; });
}

function fire() {
  if (state.player.cool > 0 || state.status !== 'playing') return;
  state.player.cool = state.cfg.fireMs * 0.55;
  state.bullets.push({
    x: state.player.x,
    y: state.player.y - 18,
    vy: -560,
    life: 2
  });
}

function launchDive() {
  var pool = aliveEnemies().filter(function (enemy) { return enemy.phase === 'formation'; });
  if (!pool.length) return;
  var enemy = pool[Math.floor(Math.random() * pool.length)];
  enemy.phase = 'dive';
  enemy.vx = clamp((state.player.x - enemy.x) * 0.75, -240, 240);
  enemy.vy = state.cfg.diveSpeed + state.wave * 10;
  enemy.wob = Math.random() * Math.PI * 2;
}

function enemyShoot() {
  var pool = aliveEnemies();
  if (!pool.length) return;
  var enemy = pool[Math.floor(Math.random() * pool.length)];
  var aimX = enemy.phase === 'formation' ? state.player.x : enemy.x;
  state.enemyBullets.push({
    x: enemy.x,
    y: enemy.y + 12,
    vx: clamp((aimX - enemy.x) * 0.4, -110, 110),
    vy: 210 + state.wave * 12,
    life: 4
  });
}

function addBurst(x, y, color, count) {
  for (var i = 0; i < count; i++) {
    var angle = Math.random() * Math.PI * 2;
    var speed = 40 + Math.random() * 170;
    state.particles.push({
      x: x, y: y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life: 0.35 + Math.random() * 0.45,
      max: 0.8,
      color: color,
      size: 2 + Math.random() * 3
    });
  }
}

function killEnemy(enemy, points) {
  enemy.alive = false;
  state.score += points;
  updateStats();
  addBurst(enemy.x, enemy.y, enemy.color, 12);
  saveBest();
  if (!aliveEnemies().length && state.status === 'playing') {
    state.status = 'waveclear';
    state.waveTimer = 1.4;
    state.score += 100 * state.wave;
    updateStats();
    saveBest();
    flash('WAVE CLEAR! +' + (100 * state.wave), '#ffd166');
    burstConfetti(24);
    setMessage('Wave cleared! Next wave incoming…');
  }
}

function hitPlayer() {
  if (state.player.invuln > 0 || state.status !== 'playing') return;
  state.lives -= 1;
  updateStats();
  state.player.invuln = 1.8;
  state.player.x = W / 2;
  addBurst(state.player.x, state.player.y, '#ff9f9f', 18);
  flash('OUCH!', '#ff9f9f');
  if (state.lives <= 0) {
    state.status = 'over';
    saveBest();
    showModal('💥 Game Over!', 'Score: ' + state.score + ' · Wave: ' + state.wave + ' · Best: ' + ReadBestDisplay(), 'Try Again', function () {
      init(state.diff);
    });
  } else {
    setMessage(state.lives + ' live(s) left — keep dodging!');
  }
}

function ReadBestDisplay() {
  return Math.max(readBest(), state.score);
}

function updatePlayer(dt) {
  var player = state.player;
  var dir = (state.keys.left ? -1 : 0) + (state.keys.right ? 1 : 0);
  player.x = clamp(player.x + dir * 380 * dt, 28, W - 28);
  if (state.keys.fire) fire();
  if (player.cool > 0) player.cool -= dt;
  if (player.invuln > 0) player.invuln -= dt;
}

function updateEnemies(dt) {
  state.sway += dt * (1.1 + state.wave * 0.06);
  var formationOffset = Math.sin(state.sway) * 16;
  state.enemies.forEach(function (enemy) {
    if (!enemy.alive) return;
    if (enemy.phase === 'formation') {
      var tx = enemy.hx + formationOffset;
      var ty = enemy.hy + Math.sin(state.sway * 2 + enemy.wob) * 4;
      enemy.x += (tx - enemy.x) * Math.min(1, dt * 6);
      enemy.y += (ty - enemy.y) * Math.min(1, dt * 6);
    } else if (enemy.phase === 'dive') {
      enemy.vx += Math.sin(state.time * 4 + enemy.wob) * 180 * dt;
      enemy.x += enemy.vx * dt;
      enemy.y += enemy.vy * dt;
      if (enemy.x < 20 || enemy.x > W - 20) enemy.vx *= -1;
      if (enemy.y > H - 96) enemy.phase = 'return';
    } else {
      var dx = enemy.hx + formationOffset - enemy.x;
      var dy = enemy.hy - enemy.y;
      var dist = Math.hypot(dx, dy);
      if (dist < 10) {
        enemy.phase = 'formation';
      } else {
        var speed = 210;
        enemy.x += (dx / dist) * speed * dt;
        enemy.y += (dy / dist) * speed * dt;
      }
    }
  });
}

function updateBullets(dt) {
  state.bullets.forEach(function (bullet) {
    bullet.y += bullet.vy * dt;
    bullet.life -= dt;
  });
  state.bullets = state.bullets.filter(function (bullet) { return bullet.life > 0 && bullet.y > -20; });

  state.enemyBullets.forEach(function (bullet) {
    bullet.x += bullet.vx * dt;
    bullet.y += bullet.vy * dt;
    bullet.life -= dt;
  });
  state.enemyBullets = state.enemyBullets.filter(function (bullet) {
    return bullet.life > 0 && bullet.y < H + 20 && bullet.x > -20 && bullet.x < W + 20;
  });

  /* player bullets vs aliens */
  for (var i = state.bullets.length - 1; i >= 0; i--) {
    var bullet = state.bullets[i];
    var hit = null;
    state.enemies.forEach(function (enemy) {
      if (!hit && enemy.alive && Math.hypot(enemy.x - bullet.x, enemy.y - bullet.y) < 20) hit = enemy;
    });
    if (hit) {
      state.bullets.splice(i, 1);
      killEnemy(hit, 20 + (hit.phase === 'dive' ? 30 : 0));
    }
  }

  /* enemy bullets vs player */
  for (var j = state.enemyBullets.length - 1; j >= 0; j--) {
    var eb = state.enemyBullets[j];
    if (Math.hypot(eb.x - state.player.x, eb.y - state.player.y) < 16) {
      state.enemyBullets.splice(j, 1);
      hitPlayer();
    }
  }

  /* diving aliens vs player */
  state.enemies.forEach(function (enemy) {
    if (enemy.alive && enemy.phase === 'dive' && Math.hypot(enemy.x - state.player.x, enemy.y - state.player.y) < 30) {
      killEnemy(enemy, 25);
      hitPlayer();
    }
  });
}

function update(dt) {
  state.time += dt;
  state.stars.forEach(function (star) {
    star.y += star.speed * dt;
    if (star.y > H) { star.y = 0; star.x = Math.random() * W; }
  });
  if (state.flashT > 0) state.flashT -= dt;
  state.particles.forEach(function (pt) {
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.life -= dt;
  });
  state.particles = state.particles.filter(function (pt) { return pt.life > 0; });

  if (state.status === 'over') return;
  if (state.status === 'waveclear') {
    state.waveTimer -= dt;
    if (state.waveTimer <= 0) {
      state.wave += 1;
      state.status = 'playing';
      spawnWave();
      updateStats();
      flash('WAVE ' + state.wave, '#7cf6d8');
      setMessage('Wave ' + state.wave + ' — stay sharp!');
    }
    return;
  }

  updatePlayer(dt);
  updateEnemies(dt);
  updateBullets(dt);

  state.fireTimer -= dt;
  if (state.fireTimer <= 0 && state.bullets.length < 3) {
    state.fireTimer = state.cfg.fireMs;
    fire();
  }
  state.enemyFireTimer -= dt;
  if (state.enemyFireTimer <= 0) {
    state.enemyFireTimer = state.cfg.enemyFire * (0.75 + Math.random() * 0.5);
    enemyShoot();
  }
  state.diveTimer -= dt;
  if (state.diveTimer <= 0) {
    state.diveTimer = state.cfg.diveEvery * (0.7 + Math.random() * 0.6);
    launchDive();
    if (state.wave >= 4 && Math.random() < 0.5) launchDive();
  }
}

/* ---------- drawing ---------- */
function drawBackdrop(ctx) {
  var g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#05051a');
  g.addColorStop(0.55, '#0d0a2b');
  g.addColorStop(1, '#1a0f33');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  state.stars.forEach(function (star) {
    ctx.globalAlpha = star.alpha * (0.7 + Math.sin(state.time * 2 + star.x) * 0.3);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(star.x, star.y, star.size, star.size);
  });
  ctx.globalAlpha = 1;

  ctx.fillStyle = 'rgba(123,97,201,0.16)';
  ctx.beginPath();
  ctx.ellipse(W / 2, H + 60, W * 0.7, 170, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawEnemy(ctx, enemy) {
  if (!enemy.alive) return;
  ctx.save();
  ctx.translate(enemy.x, enemy.y);
  var flap = Math.sin(state.time * 9 + enemy.wob) * 3;
  if (enemy.phase === 'dive') {
    ctx.rotate(Math.atan2(enemy.vy, enemy.vx) - Math.PI / 2);
  }
  ctx.fillStyle = enemy.color;
  ctx.beginPath();
  ctx.moveTo(0, 16);
  ctx.lineTo(-16, 2 + flap);
  ctx.lineTo(-12, -10);
  ctx.lineTo(-4, -4);
  ctx.lineTo(0, -14);
  ctx.lineTo(4, -4);
  ctx.lineTo(12, -10);
  ctx.lineTo(16, 2 + flap);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#05051a';
  ctx.beginPath();
  ctx.arc(-5, -1, 2.4, 0, Math.PI * 2);
  ctx.arc(5, -1, 2.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawShip(ctx) {
  var player = state.player;
  ctx.save();
  ctx.translate(player.x, player.y);
  if (player.invuln > 0) ctx.globalAlpha = 0.45 + Math.sin(state.time * 24) * 0.35;

  ctx.fillStyle = '#7cf6d8';
  ctx.beginPath();
  ctx.moveTo(0, -20);
  ctx.lineTo(-19, 14);
  ctx.lineTo(-7, 10);
  ctx.lineTo(0, 16);
  ctx.lineTo(7, 10);
  ctx.lineTo(19, 14);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#2e8f86';
  ctx.fillRect(-4, -8, 8, 16);
  ctx.fillStyle = '#ffd166';
  ctx.beginPath();
  ctx.arc(0, -8, 3.4, 0, Math.PI * 2);
  ctx.fill();
  if (state.keys.fire || player.cool > 0) {
    ctx.fillStyle = 'rgba(255,138,107,0.9)';
    ctx.beginPath();
    ctx.moveTo(-6, 16);
    ctx.lineTo(0, 26 + Math.random() * 8);
    ctx.lineTo(6, 16);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawBullets(ctx) {
  state.bullets.forEach(function (bullet) {
    ctx.fillStyle = '#fff6c9';
    ctx.shadowColor = '#ffd166';
    ctx.shadowBlur = 12;
    ctx.fillRect(bullet.x - 2.5, bullet.y - 10, 5, 16);
    ctx.shadowBlur = 0;
  });
  state.enemyBullets.forEach(function (bullet) {
    ctx.fillStyle = '#ff8a6b';
    ctx.shadowColor = '#ff8a6b';
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.arc(bullet.x, bullet.y, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
  });
}

function drawParticles(ctx) {
  state.particles.forEach(function (pt) {
    ctx.globalAlpha = Math.max(0, pt.life / pt.max);
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.globalAlpha = 1;
}

function draw(ctx) {
  drawBackdrop(ctx);
  state.enemies.forEach(function (enemy) { drawEnemy(ctx, enemy); });
  drawBullets(ctx);
  drawShip(ctx);
  drawParticles(ctx);

  ctx.fillStyle = 'rgba(255,255,255,0.72)';
  ctx.font = '800 15px "Baloo 2", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('SCORE ' + state.score + '   WAVE ' + state.wave + '   LIVES ' + state.lives, W / 2, 26);

  if (state.status === 'waveclear') {
    ctx.fillStyle = 'rgba(5,5,26,0.5)';
    ctx.fillRect(0, 0, W, H);
  }

  if (state.flashT > 0) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, state.flashT * 1.7);
    ctx.font = '800 42px "Baloo 2", "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = state.flashColor;
    ctx.shadowBlur = 18;
    ctx.fillStyle = '#fffbe8';
    ctx.fillText(state.flash, W / 2, H / 2 - 40);
    ctx.restore();
  }
}

function loop(timestamp) {
  rafId = requestAnimationFrame(loop);
  if (!lastTime) lastTime = timestamp;
  var dt = Math.min(0.05, (timestamp - lastTime) / 1000);
  lastTime = timestamp;
  if (!state) return;
  var canvas = byId('canvas');
  if (!canvas) return;
  update(dt);
  draw(canvas.getContext('2d'));
}

/* ---------- input ---------- */
function bindKeys() {
  if (keysBound) return;
  keysBound = true;
  window.addEventListener('keydown', function (event) {
    var k = event.key;
    if (k === 'ArrowLeft' || k === 'a' || k === 'A') { state.keys.left = true; event.preventDefault(); }
    else if (k === 'ArrowRight' || k === 'd' || k === 'D') { state.keys.right = true; event.preventDefault(); }
    else if (k === ' ' || k === 'Spacebar' || k === 'ArrowUp' || k === 'w' || k === 'W') { state.keys.fire = true; fire(); event.preventDefault(); }
  });
  window.addEventListener('keyup', function (event) {
    var k = event.key;
    if (k === 'ArrowLeft' || k === 'a' || k === 'A') state.keys.left = false;
    if (k === 'ArrowRight' || k === 'd' || k === 'D') state.keys.right = false;
    if (k === ' ' || k === 'Spacebar' || k === 'ArrowUp' || k === 'w' || k === 'W') state.keys.fire = false;
  });
}

function holdPad(id, setter) {
  var el = byId(id);
  if (!el) return;
  el.addEventListener('pointerdown', function (event) { event.preventDefault(); setter(true); });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (type) {
    el.addEventListener(type, function () { setter(false); });
  });
}

function bindPads() {
  if (padsBound) return;
  padsBound = true;
  holdPad('pad-left', function (active) { state.keys.left = active; });
  holdPad('pad-right', function (active) { state.keys.right = active; });
  var fireBtn = byId('pad-fire');
  if (fireBtn) {
    fireBtn.addEventListener('pointerdown', function (event) { event.preventDefault(); state.keys.fire = true; fire(); });
    fireBtn.addEventListener('pointerup', function () { state.keys.fire = false; });
    fireBtn.addEventListener('pointerleave', function () { state.keys.fire = false; });
  }
}

initGameFrame({
  title: 'Galaxian',
  emoji: '🛸',
  difficulties: [
    { value: 'easy', label: 'Easy' },
    { value: 'medium', label: 'Medium' },
    { value: 'hard', label: 'Hard' }
  ],
  defaultDifficulty: 'medium',
  onDifficulty: function (value) { init(value); },
  onRestart: function () { init(state ? state.diff : 'medium'); }
});

init('medium');
