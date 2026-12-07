'use strict';

/*
 * Jetpack — an endless lab-cave flyer.
 * Hold to thrust, release to fall. Thread the zapper gaps, dodge missiles,
 * grab coins and see how far you can fly.
 */

var W = 640, H = 480;
var PLAYER_X = 150;
var BEST_KEY = 'best-jetpack';
var GRAVITY = 920;
var THRUST = -1720;
var PLAYER_W = 34, PLAYER_H = 40;

var DIFFS = {
  easy:   { speed: 172, gap: 168, spawn: 1.55, missile: 0.28, label: 'Easy' },
  medium: { speed: 208, gap: 142, spawn: 1.28, missile: 0.4,  label: 'Medium' },
  hard:   { speed: 248, gap: 118, spawn: 1.04, missile: 0.52, label: 'Hard' }
};

var state = null;
var rafId = 0;
var lastTime = 0;
var holding = false;
var keysBound = false;
var padsBound = false;
var byId = function (id) { return document.getElementById(id); };

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function rnd(a, b) { return a + Math.random() * (b - a); }

function readBest() {
  try {
    var v = parseInt(localStorage.getItem(BEST_KEY), 10);
    return isNaN(v) ? 0 : v;
  } catch (e) { return 0; }
}

function saveBest(value) {
  try {
    if (value > readBest()) localStorage.setItem(BEST_KEY, String(value));
  } catch (e) { /* ignore */ }
}

function updateStats() {
  var sc = byId('score'); if (sc) sc.textContent = state.distance + ' m';
  var co = byId('coins'); if (co) co.textContent = String(state.coins);
  var lv = byId('lives');
  if (lv) {
    lv.textContent = state.lives > 0 ? '❤️'.repeat(state.lives) : '💔';
  }
  var be = byId('best'); if (be) be.textContent = Math.max(readBest(), state.bestRun) + ' m';
}

function setMessage(text) {
  var el = byId('message');
  if (el) el.textContent = text;
}

function flash(text, color) {
  state.flash = text;
  state.flashColor = color || '#ffd166';
  state.flashT = 1.2;
}

function init(diff) {
  if (rafId) cancelAnimationFrame(rafId);
  if (state) clearTimeout(state.overTimer);
  var key = DIFFS[diff] ? diff : 'medium';
  state = {
    diff: key,
    cfg: DIFFS[key],
    status: 'playing',
    scroll: 0,
    distance: 0,
    coins: 0,
    lives: 3,
    bestRun: readBest(),
    player: { y: H / 2, vy: 0 },
    obstacles: [],
    particles: [],
    stars: [],
    spawnTimer: 1.0,
    invuln: 0,
    flash: '',
    flashColor: '#ffd166',
    flashT: 0,
    shake: 0,
    time: 0,
    overTimer: 0
  };
  for (var i = 0; i < 50; i++) {
    state.stars.push({ x: Math.random() * W, y: Math.random() * H, size: 1 + Math.random() * 2, speed: 20 + Math.random() * 50 });
  }
  bindKeys();
  bindPads();
  updateStats();
  setMessage('Hold Space or the screen to fly!');
  flash('GO!', '#7cf6d8');
  lastTime = 0;
  rafId = requestAnimationFrame(loop);
}

/* ---------- obstacles ---------- */
function spawnObstacle() {
  var cfg = state.cfg;
  var roll = Math.random();
  if (roll < cfg.missile) {
    state.obstacles.push({
      type: 'missile',
      x: W + 40,
      y: rnd(80, H - 120),
      w: 34, h: 18,
      vx: -(cfg.speed * 1.65)
    });
  } else if (roll < cfg.missile + 0.3) {
    var count = 3 + Math.floor(Math.random() * 3);
    var cy = rnd(120, H - 120);
    for (var i = 0; i < count; i++) {
      state.obstacles.push({
        type: 'coin',
        x: W + 40 + i * 44,
        y: cy + Math.sin(i * 0.9) * 48,
        r: 11,
        spin: Math.random() * Math.PI * 2
      });
    }
  } else {
    var gapH = cfg.gap + rnd(-14, 18);
    var gapCenter = rnd(120, H - 140);
    state.obstacles.push({
      type: 'zapper',
      x: W + 40,
      w: 30,
      gapTop: gapCenter - gapH / 2,
      gapBottom: gapCenter + gapH / 2,
      phase: Math.random() * Math.PI * 2
    });
  }
  state.spawnTimer = cfg.spawn * (0.75 + Math.random() * 0.5);
}

function addBurst(x, y, color, count, speed) {
  for (var i = 0; i < count; i++) {
    var angle = Math.random() * Math.PI * 2;
    var s = (speed || 160) * (0.35 + Math.random() * 0.8);
    state.particles.push({
      x: x, y: y,
      vx: Math.cos(angle) * s,
      vy: Math.sin(angle) * s,
      life: 0.35 + Math.random() * 0.5,
      max: 0.85,
      color: color,
      size: 2 + Math.random() * 3
    });
  }
}

function hurt() {
  if (state.invuln > 0 || state.status !== 'playing') return;
  state.lives -= 1;
  state.invuln = 2.1;
  state.shake = 0.5;
  updateStats();
  addBurst(PLAYER_X, state.player.y, '#ff8a6b', 22, 240);
  flash('OUCH!', '#ff8a6b');
  if (state.lives <= 0) {
    state.status = 'over';
    state.bestRun = Math.max(state.bestRun, state.distance);
    saveBest(state.distance);
    updateStats();
    setMessage('Run over — tap Restart to fly again!');
    state.overTimer = setTimeout(function () {
      showModal('💥 Out of Hearts!', 'You flew ' + state.distance + ' m and grabbed ' + state.coins + ' coins. Best: ' + readBest() + ' m. Nice flying!', 'Fly Again', function () {
        init(state.diff);
      });
    }, 650);
  } else {
    setMessage(state.lives + ' heart(s) left — keep flying!');
  }
}

/* ---------- update ---------- */
function update(dt) {
  state.time += dt;
  if (state.flashT > 0) state.flashT -= dt;
  if (state.shake > 0) state.shake -= dt;
  if (state.status === 'over') return;

  state.scroll += state.cfg.speed * dt;
  state.distance = Math.floor(state.scroll / 40);
  if (state.invuln > 0) state.invuln -= dt;

  var player = state.player;
  player.vy += (holding ? THRUST * 1.35 : THRUST * 0.15) * dt;
  player.vy += GRAVITY * dt;
  player.vy = clamp(player.vy, -520, 480);
  player.y += player.vy * dt;
  if (player.y < 42) { player.y = 42; player.vy = Math.max(0, player.vy); }
  if (player.y > H - 26) { player.y = H - 26; player.vy = Math.min(0, player.vy); }

  if (holding && Math.random() < 0.55) {
    addBurst(PLAYER_X - 12, player.y + 18, Math.random() < 0.5 ? '#ffd166' : '#ff8a6b', 1, 90);
  }

  state.spawnTimer -= dt;
  if (state.spawnTimer <= 0) spawnObstacle();

  var px = PLAYER_X, py = player.y;
  var box = { x: px - PLAYER_W / 2, y: py - PLAYER_H / 2, w: PLAYER_W, h: PLAYER_H };

  for (var i = state.obstacles.length - 1; i >= 0; i--) {
    var ob = state.obstacles[i];
    if (ob.type === 'missile') {
      ob.x += (ob.vx - state.cfg.speed * 0.2) * dt;
      if (ob.x < -80) { state.obstacles.splice(i, 1); continue; }
      if (state.invuln <= 0 && rectsOverlap(box, { x: ob.x - ob.w / 2, y: ob.y - ob.h / 2, w: ob.w, h: ob.h })) {
        state.obstacles.splice(i, 1);
        addBurst(ob.x, ob.y, '#ffd166', 16, 200);
        hurt();
      }
    } else if (ob.type === 'coin') {
      ob.x -= state.cfg.speed * dt;
      ob.spin += dt * 6;
      if (ob.x < -40) { state.obstacles.splice(i, 1); continue; }
      if (Math.hypot(ob.x - px, ob.y - py) < 36) {
        state.obstacles.splice(i, 1);
        state.coins += 1;
        state.scroll += 55;
        addBurst(ob.x, ob.y, '#ffd166', 8, 130);
        updateStats();
      }
    } else {
      ob.x -= state.cfg.speed * dt;
      if (ob.x < -80) { state.obstacles.splice(i, 1); continue; }
      var obW = { x: ob.x - ob.w / 2, w: ob.w };
      if (state.invuln <= 0) {
        var topBar = { x: obW.x, y: 0, w: obW.w, h: Math.max(0, ob.gapTop) };
        var bottomBar = { x: obW.x, y: ob.gapBottom, w: obW.w, h: H - ob.gapBottom };
        if (rectsOverlap(box, topBar) || rectsOverlap(box, bottomBar)) hurt();
      }
    }
  }

  state.particles.forEach(function (pt) {
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.vy += 120 * dt;
    pt.life -= dt;
  });
  state.particles = state.particles.filter(function (pt) { return pt.life > 0; });

  if (state.distance > 0 && state.distance % 500 === 0 && state.distance !== state.lastMilestone) {
    state.lastMilestone = state.distance;
    flash(state.distance + ' m!', '#7cf6d8');
    state.scroll += 90;
  }
  updateStats();
}

function rectsOverlap(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

/* ---------- drawing ---------- */
function drawBackground(ctx) {
  var g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#0b1226');
  g.addColorStop(0.55, '#132044');
  g.addColorStop(1, '#1b2c55');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  state.stars.forEach(function (star) {
    star.y += star.speed * 0.016;
    if (star.y > H) { star.y = 0; star.x = Math.random() * W; }
    ctx.fillStyle = 'rgba(180, 220, 255, 0.5)';
    ctx.fillRect(star.x, star.y, star.size, star.size);
  });

  var offset = state.scroll * 0.35 % 240;
  ctx.fillStyle = 'rgba(98, 135, 210, 0.12)';
  for (var x = -offset; x < W + 240; x += 240) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 120, 0);
    ctx.lineTo(x + 60, H);
    ctx.lineTo(x - 60, H);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(255, 209, 102, 0.08)';
  for (var y = 60; y < H; y += 90) ctx.fillRect(0, y, W, 2);
  ctx.fillStyle = 'rgba(6, 10, 22, 0.85)';
  ctx.fillRect(0, H - 16, W, 16);
}

function drawZapper(ctx, ob) {
  var topH = Math.max(0, ob.gapTop);
  var botY = ob.gapBottom;
  var pulse = 0.55 + Math.sin(state.time * 8 + ob.phase) * 0.2;
  var left = ob.x - ob.w / 2;

  ctx.save();
  ctx.shadowColor = '#7cf6d8';
  ctx.shadowBlur = 16;
  ctx.fillStyle = 'rgba(124, 246, 216, ' + pulse + ')';
  ctx.fillRect(left, 0, ob.w, topH);
  ctx.fillRect(left, botY, ob.w, H - botY);
  ctx.restore();

  ctx.strokeStyle = '#e6fffa';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(left + 2, topH - 6);
  ctx.lineTo(left + ob.w - 2, topH - 6);
  ctx.moveTo(left + 2, botY + 6);
  ctx.lineTo(left + ob.w - 2, botY + 6);
  ctx.stroke();

  ctx.fillStyle = '#2e8f86';
  ctx.fillRect(left + ob.w / 2 - 5, topH - 22, 10, 14);
  ctx.fillRect(left + ob.w / 2 - 5, botY + 8, 10, 14);
}

function drawMissile(ctx, ob) {
  ctx.save();
  ctx.translate(ob.x, ob.y);
  ctx.fillStyle = '#ff8a6b';
  ctx.beginPath();
  ctx.moveTo(20, 0);
  ctx.lineTo(-6, -10);
  ctx.lineTo(-14, 0);
  ctx.lineTo(-6, 10);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ffd166';
  ctx.beginPath();
  ctx.moveTo(-14, 0);
  ctx.lineTo(-26 - Math.random() * 10, -4);
  ctx.lineTo(-26 - Math.random() * 10, 4);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawCoin(ctx, ob) {
  var sx = Math.abs(Math.sin(ob.spin));
  ctx.save();
  ctx.translate(ob.x, ob.y);
  ctx.fillStyle = '#ffd166';
  ctx.beginPath();
  ctx.ellipse(0, 0, ob.r * (0.35 + sx * 0.65), ob.r, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#b98e1f';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = '#fff4c7';
  ctx.beginPath();
  ctx.arc(-3 * sx, -3, 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawPlayer(ctx) {
  var x = PLAYER_X, y = state.player.y;
  ctx.save();
  if (state.invuln > 0) ctx.globalAlpha = 0.55 + Math.sin(state.time * 26) * 0.3;

  /* jetpack */
  ctx.fillStyle = '#9aa7c7';
  ctx.fillRect(x - 22, y - 12, 10, 28);
  if (holding) {
    ctx.fillStyle = Math.random() < 0.5 ? '#ffd166' : '#ff8a6b';
    ctx.beginPath();
    ctx.moveTo(x - 20, y + 16);
    ctx.lineTo(x - 12, y + 16);
    ctx.lineTo(x - 16, y + 30 + Math.random() * 14);
    ctx.closePath();
    ctx.fill();
  }

  /* body */
  ctx.fillStyle = '#2e8f86';
  ctx.beginPath();
  ctx.roundRect(x - 11, y - 8, 24, 28, 8);
  ctx.fill();
  /* helmet */
  ctx.fillStyle = '#ffd9a0';
  ctx.beginPath();
  ctx.arc(x + 2, y - 18, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#1b2c55';
  ctx.beginPath();
  ctx.arc(x + 5, y - 18, 5, 0, Math.PI * 2);
  ctx.fill();
  /* goggles shine */
  ctx.fillStyle = 'rgba(124,246,216,0.9)';
  ctx.beginPath();
  ctx.arc(x + 7, y - 20, 2, 0, Math.PI * 2);
  ctx.fill();
  /* cape */
  ctx.fillStyle = '#e05d4f';
  ctx.beginPath();
  ctx.moveTo(x - 8, y - 6);
  ctx.lineTo(x - 26 - Math.sin(state.time * 18) * 4, y + 4);
  ctx.lineTo(x - 20, y + 18);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function draw(ctx) {
  ctx.save();
  if (state.shake > 0) {
    ctx.translate(rnd(-3, 3), rnd(-3, 3));
  }
  drawBackground(ctx);

  state.obstacles.forEach(function (ob) {
    if (ob.type === 'zapper') drawZapper(ctx, ob);
    else if (ob.type === 'missile') drawMissile(ctx, ob);
    else drawCoin(ctx, ob);
  });

  drawPlayer(ctx);

  state.particles.forEach(function (pt) {
    ctx.globalAlpha = Math.max(0, pt.life / pt.max);
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.globalAlpha = 1;
  ctx.restore();

  /* HUD inside canvas */
  ctx.fillStyle = 'rgba(255,255,255,0.86)';
  ctx.font = '800 16px "Baloo 2", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('DISTANCE ' + state.distance + ' m', 22, 34);
  ctx.fillStyle = '#ffd166';
  ctx.fillText('COINS ' + state.coins, 22, 58);
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(255,255,255,0.86)';
  ctx.fillText('BEST ' + Math.max(readBest(), state.bestRun) + ' m', W - 22, 34);

  if (state.flashT > 0) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, state.flashT * 1.8);
    ctx.font = '800 48px "Baloo 2", "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = state.flashColor;
    ctx.shadowBlur = 20;
    ctx.fillStyle = '#fffbe8';
    ctx.fillText(state.flash, W / 2, H / 2 - 20);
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
function setHolding(value) {
  holding = value;
  if (value && state && state.status === 'playing' && !state.touched) {
    state.touched = true;
    setMessage('Nice! Let go to fall, hold to climb.');
  }
}

function bindKeys() {
  if (keysBound) return;
  keysBound = true;
  window.addEventListener('keydown', function (event) {
    if (event.key === ' ' || event.key === 'Spacebar' || event.key === 'ArrowUp' || event.key === 'w' || event.key === 'W') {
      setHolding(true);
      event.preventDefault();
    }
  });
  window.addEventListener('keyup', function (event) {
    if (event.key === ' ' || event.key === 'Spacebar' || event.key === 'ArrowUp' || event.key === 'w' || event.key === 'W') {
      setHolding(false);
    }
  });
  window.addEventListener('blur', function () { setHolding(false); });
}

function bindPads() {
  if (padsBound) return;
  padsBound = true;
  var el = byId('pad-fly');
  if (!el) return;
  el.addEventListener('pointerdown', function (event) { event.preventDefault(); setHolding(true); });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (type) {
    el.addEventListener(type, function () { setHolding(false); });
  });
}

initGameFrame({
  title: 'Jetpack',
  emoji: '🚀',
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
