'use strict';

var W = 640;
var H = 520;
var BEST_KEY = 'best-arkanoid';
var COLORS = ['#ff8a6b', '#ffd166', '#7cf6d8', '#8ab4ff', '#c79bff', '#f47ba1', '#9be15d'];

var DIFFS = {
  easy: { paddleW: 122, speed: 290, rows: 4, cols: 9, hpTop: 1, lives: 3 },
  medium: { paddleW: 104, speed: 330, rows: 5, cols: 10, hpTop: 1, lives: 3 },
  hard: { paddleW: 88, speed: 362, rows: 6, cols: 10, hpTop: 2, lives: 3 }
};

var canvas = document.getElementById('canvas');
var ctx = canvas.getContext('2d');
var state = null;
var raf = null;
var lastTime = 0;

var AREA = { left: 24, right: W - 24, top: 56, bottom: H - 16 };
var PADDLE_Y = H - 42;

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function randRange(a, b) { return a + Math.random() * (b - a); }
function readBest() {
  try { var v = parseInt(localStorage.getItem(BEST_KEY), 10); return isFinite(v) ? v : 0; } catch (e) { return 0; }
}
function saveBest() {
  try {
    if (!state || state.score <= readBest()) return;
    localStorage.setItem(BEST_KEY, String(state.score));
  } catch (e) { /* ignore */ }
}
function setMessage(text) {
  var el = document.getElementById('message');
  if (el) el.textContent = text;
}
function updateStats() {
  if (!state) return;
  var score = document.getElementById('score');
  var level = document.getElementById('level');
  var lives = document.getElementById('lives');
  var best = document.getElementById('best');
  if (score) score.textContent = String(state.score);
  if (level) level.textContent = String(state.level);
  if (lives) lives.textContent = String(state.lives);
  if (best) best.textContent = state.best > 0 ? String(state.best) : '—';
}

function makeStars() {
  var stars = [];
  for (var i = 0; i < 70; i++) {
    stars.push({ x: Math.random() * W, y: Math.random() * H, r: randRange(0.4, 1.6), a: randRange(0.15, 0.7) });
  }
  return stars;
}

function buildLevel() {
  var cfg = state.cfg;
  var cols = cfg.cols;
  var rows = Math.min(cfg.rows + Math.floor((state.level - 1) / 2), 8);
  var brickW = (AREA.right - AREA.left) / cols;
  var brickH = 22;
  var bricks = [];
  for (var r = 0; r < rows; r++) {
    for (var c = 0; c < cols; c++) {
      var hp = r === 0 && cfg.hpTop > 1 ? cfg.hpTop : 1;
      bricks.push({
        x: AREA.left + c * brickW + 2,
        y: AREA.top + r * brickH + 2,
        w: brickW - 4,
        h: brickH - 4,
        hp: hp,
        maxHp: hp,
        color: COLORS[(r + state.level) % COLORS.length],
        alive: true
      });
    }
  }
  state.bricks = bricks;
}

function resetBall() {
  state.balls = [{
    x: state.paddle.x,
    y: PADDLE_Y - 14,
    px: state.paddle.x,
    py: PADDLE_Y - 14,
    vx: 0,
    vy: 0,
    r: 7,
    stuck: true
  }];
  state.status = 'ready';
  state.combo = 0;
}

function init(diff) {
  if (raf) cancelAnimationFrame(raf);
  raf = null;
  lastTime = 0;
  var cfg = DIFFS[diff] || DIFFS.medium;
  state = {
    diff: DIFFS[diff] ? diff : 'medium',
    cfg: cfg,
    status: 'ready',
    score: 0,
    lives: cfg.lives,
    level: 1,
    best: readBest(),
    speed: cfg.speed,
    paddle: { x: W / 2, baseW: cfg.paddleW, w: cfg.paddleW, h: 13, y: PADDLE_Y, target: W / 2 },
    balls: [],
    bricks: [],
    drops: [],
    particles: [],
    stars: makeStars(),
    keys: { left: false, right: false },
    combo: 0,
    wideT: 0,
    slowT: 0,
    flash: '',
    flashT: 0,
    clearT: 0
  };
  buildLevel();
  resetBall();
  updateStats();
  setMessage('Drag, tap or use ← → — click the board to launch!');
  raf = requestAnimationFrame(loop);
}

function launch() {
  if (!state || (state.status !== 'ready' && state.status !== 'playing')) return;
  var ball = state.balls[0];
  if (!ball || !ball.stuck) return;
  ball.stuck = false;
  var angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.05;
  ball.vx = Math.cos(angle) * state.speed;
  ball.vy = Math.sin(angle) * state.speed;
  state.status = 'playing';
  setMessage('Smash every brick!');
}

function speedNow() {
  return state.speed * (state.slowT > 0 ? 0.72 : 1);
}

function splitBalls() {
  var extra = [];
  state.balls.forEach(function (ball) {
    if (ball.stuck || state.balls.length + extra.length >= 6) return;
    var base = Math.atan2(ball.vy, ball.vx);
    [-0.5, 0.5].forEach(function (offset) {
      if (state.balls.length + extra.length >= 6) return;
      var a = base + offset;
      extra.push({
        x: ball.x, y: ball.y, px: ball.x, py: ball.y,
        vx: Math.cos(a) * state.speed,
        vy: Math.sin(a) * state.speed,
        r: 7, stuck: false
      });
    });
  });
  state.balls = state.balls.concat(extra);
  if (extra.length) {
    state.flash = 'MULTI-BALL!';
    state.flashT = 0.9;
  }
}

function applyDrop(drop) {
  if (drop.type === 'wide') {
    state.wideT = 10;
    state.flash = 'WIDE PADDLE!';
  } else if (drop.type === 'multi') {
    splitBalls();
  } else if (drop.type === 'slow') {
    state.slowT = 8;
    state.flash = 'SLOW MOTION!';
    state.balls.forEach(function (ball) {
      var v = Math.hypot(ball.vx, ball.vy) || state.speed;
      ball.vx = ball.vx / v * speedNow();
      ball.vy = ball.vy / v * speedNow();
    });
  }
  if (drop.type !== 'multi') state.flashT = 1.1;
}

function burst(x, y, color, count) {
  for (var i = 0; i < count; i++) {
    var a = Math.random() * Math.PI * 2;
    var sp = randRange(40, 190);
    state.particles.push({
      x: x, y: y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp,
      life: randRange(0.35, 0.7),
      max: 0.7,
      color: color,
      size: randRange(2, 4)
    });
  }
}

function maybeDrop(x, y) {
  if (Math.random() > 0.13) return;
  var types = ['wide', 'slow', 'multi'];
  state.drops.push({ x: x, y: y, type: types[Math.floor(Math.random() * types.length)], vy: 95, rot: 0 });
}

function hitBrick(ball, brick) {
  var wasX = ball.px < brick.x || ball.px > brick.x + brick.w;
  var wasY = ball.py < brick.y || ball.py > brick.y + brick.h;
  if (wasX && !wasY) ball.vx = -ball.vx;
  else if (wasY && !wasX) ball.vy = -ball.vy;
  else { ball.vx = -ball.vx; ball.vy = -ball.vy; }
  brick.hp -= 1;
  if (brick.hp > 0) {
    state.score += 5;
    burst(ball.x, ball.y, brick.color, 4);
  } else {
    brick.alive = false;
    state.combo = Math.min(state.combo + 1, 5);
    state.score += 10 + state.combo * 2;
    burst(brick.x + brick.w / 2, brick.y + brick.h / 2, brick.color, 12);
    maybeDrop(brick.x + brick.w / 2, brick.y + brick.h / 2);
  }
  updateStats();
  if (state.bricks.every(function (b) { return !b.alive; })) levelClear();
}

function levelClear() {
  state.score += 100 * state.level;
  state.status = 'levelclear';
  state.clearT = 1.25;
  state.flash = 'LEVEL CLEAR!';
  state.flashT = 1.2;
  saveBest();
  updateStats();
  if (typeof burstConfetti === 'function') burstConfetti();
}

function nextLevel() {
  state.level += 1;
  state.speed = state.cfg.speed * (1 + (state.level - 1) * 0.05);
  state.wideT = 0;
  state.slowT = 0;
  state.drops = [];
  buildLevel();
  resetBall();
  setMessage('Level ' + state.level + ' — tougher bricks!');
  updateStats();
}

function loseLife() {
  state.lives -= 1;
  updateStats();
  if (state.lives <= 0) {
    gameOver();
    return;
  }
  resetBall();
  setMessage('Oops! ' + state.lives + ' ' + (state.lives === 1 ? 'life' : 'lives') + ' left — launch again!');
}

function gameOver() {
  state.status = 'over';
  saveBest();
  state.best = Math.max(state.best, state.score);
  updateStats();
  setMessage('Game over — nice run!');
  if (typeof showModal === 'function') {
    showModal('💥 Game Over!', 'You scored ' + state.score + ' points and reached level ' + state.level + '. Best: ' + Math.max(state.best, state.score) + ' points.', 'Try Again', function () { init(state ? state.diff : 'medium'); });
  }
}

function circleRect(cx, cy, r, rx, ry, rw, rh) {
  var nx = clamp(cx, rx, rx + rw);
  var ny = clamp(cy, ry, ry + rh);
  var dx = cx - nx;
  var dy = cy - ny;
  return dx * dx + dy * dy <= r * r;
}

function stepBall(ball, dt) {
  ball.px = ball.x;
  ball.py = ball.y;
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;

  if (ball.x - ball.r < AREA.left) { ball.x = AREA.left + ball.r; ball.vx = Math.abs(ball.vx); }
  if (ball.x + ball.r > AREA.right) { ball.x = AREA.right - ball.r; ball.vx = -Math.abs(ball.vx); }
  if (ball.y - ball.r < AREA.top) { ball.y = AREA.top + ball.r; ball.vy = Math.abs(ball.vy); }

  var p = state.paddle;
  if (ball.vy > 0 && ball.y + ball.r >= p.y && ball.y - ball.r <= p.y + p.h && Math.abs(ball.x - p.x) <= p.w / 2 + ball.r) {
    var rel = clamp((ball.x - p.x) / (p.w / 2), -1, 1);
    var angle = -Math.PI / 2 + rel * (Math.PI / 3);
    ball.vx = Math.cos(angle) * speedNow();
    ball.vy = Math.sin(angle) * speedNow();
    ball.y = p.y - ball.r - 1;
    state.combo = 0;
    burst(ball.x, p.y, '#7cf6d8', 6);
  }

  for (var i = 0; i < state.bricks.length; i++) {
    var brick = state.bricks[i];
    if (!brick.alive) continue;
    if (circleRect(ball.x, ball.y, ball.r, brick.x, brick.y, brick.w, brick.h)) {
      hitBrick(ball, brick);
      break;
    }
  }
}

function update(dt) {
  if (!state || state.status === 'over') return;

  if (state.status === 'levelclear') {
    state.clearT -= dt;
    state.flashT = Math.max(0, state.flashT - dt);
    updateParticles(dt);
    if (state.clearT <= 0) nextLevel();
    return;
  }

  var p = state.paddle;
  var dir = (state.keys.left ? -1 : 0) + (state.keys.right ? 1 : 0);
  if (dir !== 0) p.target = p.x + dir * 2000 * dt * 0.5 + dir * 160;
  p.w = p.baseW * (state.wideT > 0 ? 1.5 : 1);
  var step = 720 * dt;
  p.x += clamp(p.target - p.x, -step, step);
  p.x = clamp(p.x, p.w / 2 + 2, W - p.w / 2 - 2);

  if (state.wideT > 0) state.wideT = Math.max(0, state.wideT - dt);
  if (state.slowT > 0) state.slowT = Math.max(0, state.slowT - dt);
  state.flashT = Math.max(0, state.flashT - dt);

  state.drops.forEach(function (drop) {
    drop.y += drop.vy * dt;
    drop.rot += dt * 2;
    if (drop.y > p.y - 12 && drop.y < p.y + p.h + 10 && Math.abs(drop.x - p.x) <= p.w / 2 + 16) {
      applyDrop(drop);
      drop.dead = true;
      burst(drop.x, drop.y, '#ffd166', 8);
    }
    if (drop.y > H + 20) drop.dead = true;
  });
  state.drops = state.drops.filter(function (d) { return !d.dead; });

  var aliveBalls = [];
  state.balls.forEach(function (ball) {
    if (ball.stuck) {
      ball.x = p.x;
      ball.y = p.y - ball.r - 6;
      ball.px = ball.x;
      ball.py = ball.y;
      aliveBalls.push(ball);
      return;
    }
    var speed = Math.hypot(ball.vx, ball.vy) || 1;
    var target = speedNow();
    ball.vx = ball.vx / speed * target;
    ball.vy = ball.vy / speed * target;
    var steps = Math.max(1, Math.ceil(target * dt / 5));
    for (var s = 0; s < steps; s++) stepBall(ball, dt / steps);
    if (ball.y - ball.r > H) {
      burst(ball.x, H - 20, '#ff8a6b', 10);
      if (state.balls.length === 1 && aliveBalls.length === 0) {
        loseLife();
        return;
      }
      return;
    }
    aliveBalls.push(ball);
  });

  if (state.status === 'over' || state.status === 'levelclear') return;
  var hadBall = state.balls.length > 0;
  state.balls = aliveBalls;
  if (hadBall && state.balls.length === 0) {
    loseLife();
  }

  updateParticles(dt);
}

function updateParticles(dt) {
  state.particles.forEach(function (part) {
    part.x += part.vx * dt;
    part.y += part.vy * dt;
    part.vy += 340 * dt;
    part.life -= dt;
  });
  state.particles = state.particles.filter(function (part) { return part.life > 0; });
}

function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) { ctx.roundRect(x, y, w, h, r); }
  else {
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
}

function drawBackdrop() {
  var bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#16234f');
  bg.addColorStop(1, '#0a1026');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  state.stars.forEach(function (star) {
    ctx.globalAlpha = star.a;
    ctx.fillStyle = '#dfe9ff';
    ctx.beginPath();
    ctx.arc(star.x, star.y, star.r, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.globalAlpha = 1;
  ctx.strokeStyle = 'rgba(124,246,216,0.22)';
  ctx.lineWidth = 2;
  roundRect(AREA.left - 6, AREA.top - 6, AREA.right - AREA.left + 12, H - AREA.top + 2, 14);
  ctx.stroke();
}

function drawBricks() {
  state.bricks.forEach(function (brick) {
    if (!brick.alive) return;
    var grad = ctx.createLinearGradient(brick.x, brick.y, brick.x, brick.y + brick.h);
    grad.addColorStop(0, brick.color);
    grad.addColorStop(1, shade(brick.color, -34));
    ctx.fillStyle = grad;
    roundRect(brick.x, brick.y, brick.w, brick.h, 6);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    roundRect(brick.x + 4, brick.y + 3, brick.w - 8, 3, 2);
    ctx.fill();
    if (brick.hp > 1) {
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 2;
      roundRect(brick.x + 2, brick.y + 2, brick.w - 4, brick.h - 4, 5);
      ctx.stroke();
    }
  });
}

function shade(hex, amount) {
  var n = parseInt(hex.slice(1), 16);
  var r = clamp(((n >> 16) & 255) + amount, 0, 255);
  var g = clamp(((n >> 8) & 255) + amount, 0, 255);
  var b = clamp((n & 255) + amount, 0, 255);
  return 'rgb(' + r + ',' + g + ',' + b + ')';
}

function drawPaddle() {
  var p = state.paddle;
  var grad = ctx.createLinearGradient(0, p.y, 0, p.y + p.h);
  grad.addColorStop(0, state.wideT > 0 ? '#ffd166' : '#7cf6d8');
  grad.addColorStop(1, state.wideT > 0 ? '#e0a800' : '#38b39d');
  ctx.shadowColor = state.wideT > 0 ? 'rgba(255,209,102,0.8)' : 'rgba(124,246,216,0.7)';
  ctx.shadowBlur = 16;
  ctx.fillStyle = grad;
  roundRect(p.x - p.w / 2, p.y, p.w, p.h, 7);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  roundRect(p.x - p.w / 2 + 5, p.y + 3, p.w - 10, 3, 2);
  ctx.fill();
}

function drawBalls() {
  state.balls.forEach(function (ball) {
    var grad = ctx.createRadialGradient(ball.x - 2, ball.y - 2, 1, ball.x, ball.y, ball.r);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(1, '#ffd166');
    ctx.fillStyle = grad;
    ctx.shadowColor = 'rgba(255,209,102,0.9)';
    ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, ball.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
  });
}

function drawDrops() {
  var icons = { wide: 'W', multi: 'M', slow: 'S' };
  var colors = { wide: '#7cf6d8', multi: '#ffd166', slow: '#8ab4ff' };
  state.drops.forEach(function (drop) {
    ctx.save();
    ctx.translate(drop.x, drop.y);
    ctx.rotate(Math.sin(drop.rot) * 0.25);
    ctx.fillStyle = colors[drop.type];
    ctx.shadowColor = colors[drop.type];
    ctx.shadowBlur = 12;
    roundRect(-11, -11, 22, 22, 6);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#10203f';
    ctx.font = '800 14px "Baloo 2", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(icons[drop.type], 0, 1);
    ctx.restore();
  });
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
  ctx.font = '800 40px "Baloo 2", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(255,209,102,0.9)';
  ctx.shadowBlur = 18;
  ctx.fillText(state.flash, W / 2, H / 2 - 40);
  ctx.shadowBlur = 0;
  ctx.globalAlpha = 1;
}

function drawOverlay() {
  if (state.status === 'ready') {
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.font = '700 18px "Baloo 2", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Click or press Space to launch', W / 2, PADDLE_Y - 60);
  } else if (state.status === 'levelclear') {
    ctx.fillStyle = 'rgba(124,246,216,0.95)';
    ctx.font = '800 26px "Baloo 2", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Level ' + (state.level + 1) + ' incoming…', W / 2, H / 2 + 20);
  }
}

function draw() {
  if (!state) return;
  drawBackdrop();
  drawBricks();
  drawDrops();
  drawPaddle();
  drawBalls();
  drawParticles();
  drawFlash();
  drawOverlay();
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
  var scale = W / rect.width;
  return (event.clientX - rect.left) * scale;
}

canvas.addEventListener('pointermove', function (event) {
  if (!state) return;
  state.paddle.target = pointerX(event);
});
canvas.addEventListener('pointerdown', function (event) {
  if (!state) return;
  state.paddle.target = pointerX(event);
  launch();
});
canvas.addEventListener('pointerleave', function () {
  /* keep paddle where it is */
});

window.addEventListener('keydown', function (event) {
  if (!state) return;
  var key = event.key;
  if (key === 'ArrowLeft' || key === 'a' || key === 'A') { state.keys.left = true; event.preventDefault(); }
  if (key === 'ArrowRight' || key === 'd' || key === 'D') { state.keys.right = true; event.preventDefault(); }
  if (key === ' ' || key === 'Spacebar') { launch(); event.preventDefault(); }
});
window.addEventListener('keyup', function (event) {
  if (!state) return;
  var key = event.key;
  if (key === 'ArrowLeft' || key === 'a' || key === 'A') state.keys.left = false;
  if (key === 'ArrowRight' || key === 'd' || key === 'D') state.keys.right = false;
});

initGameFrame({
  title: 'Arkanoid',
  emoji: '🧱',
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
