'use strict';

/* Stack Tower — drop sliding blocks into a tall, wobbly tower.
   Overhanging parts get sliced off; landing dead-on keeps the full width. */

const W = 420;
const H = 640;
const BH = 34;
const GROUND = 78;
const START_W = 180;
const MIN_WIDTH = 14;
const BEST_KEY = 'best-stack-tower';
const PALETTE = ['#ff6b6b', '#ffd43b', '#51cf66', '#4dabf7', '#b197fc', '#ffa94d', '#ff8fab'];

const DIFFS = {
  easy: { speed: 105, ramp: 0.9, lives: 4 },
  medium: { speed: 150, ramp: 1.4, lives: 3 },
  hard: { speed: 200, ramp: 2.0, lives: 2 }
};

let state = null;
let canvas = null;
let ctx = null;
let rafId = 0;
let lastTime = 0;
let dpr = 1;

function shade(hex, amount) {
  const num = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.min(255, (num >> 16) + amount));
  const g = Math.max(0, Math.min(255, ((num >> 8) & 255) + amount));
  const b = Math.max(0, Math.min(255, (num & 255) + amount));
  return 'rgb(' + r + ',' + g + ',' + b + ')';
}

function setupCanvas() {
  canvas = $('#canvas');
  if (!canvas) return;
  dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function screenY(worldY) {
  return H - GROUND - (worldY - state.camera);
}

function makeStars() {
  const stars = [];
  let seed = 7;
  const rnd = () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };
  for (let i = 0; i < 70; i++) {
    stars.push({ x: rnd() * W, y: rnd() * (H - GROUND), r: 0.6 + rnd() * 1.6, tw: rnd() * Math.PI * 2 });
  }
  return stars;
}

function newMoving() {
  const top = state.blocks[state.blocks.length - 1];
  const width = Math.max(top.w, MIN_WIDTH);
  const dir = Math.random() < 0.5 ? 1 : -1;
  const x = dir === 1 ? 0 : W - width;
  return { x, w: width, dir };
}

function resetForDiff(diff) {
  const bestRaw = parseInt(localStorage.getItem(BEST_KEY), 10);
  state = {
    diff: diff,
    lives: DIFFS[diff].lives,
    blocks: [{ x: (W - START_W) / 2, w: START_W, color: 0 }],
    moving: null,
    falling: null,
    camera: 0,
    cameraTarget: 0,
    speed: DIFFS[diff].speed,
    particles: [],
    debris: [],
    flash: null,
    stars: makeStars(),
    combo: 0,
    over: false,
    started: false,
    best: Number.isFinite(bestRaw) && bestRaw > 0 ? bestRaw : null
  };
  state.moving = newMoving();
  updateStats();
  const hint = $('#start-hint');
  if (hint) hint.hidden = false;
}

function updateStats() {
  $('#height').textContent = String(state.blocks.length - 1 + (state.over ? 0 : 0));
  $('#best').textContent = state.best === null ? '—' : String(state.best);
  $('#combo').textContent = String(state.combo);
  const livesEl = $('#lives');
  if (livesEl) livesEl.textContent = String(state.lives);
}

function drop() {
  if (state.over || !state.moving || state.falling) return;
  state.started = true;
  const hint = $('#start-hint');
  if (hint) hint.hidden = true;
  const moving = state.moving;
  state.falling = {
    x: moving.x,
    w: moving.w,
    worldY: state.camera + (H - GROUND) - 150,
    vy: 380,
    targetWorldY: state.blocks.length * BH
  };
  state.moving = null;
}

function trim(x, w, top) {
  const left = Math.max(x, top.x);
  const right = Math.min(x + w, top.x + top.w);
  return { x: left, w: right - left };
}

function spawnDebris(x, w, worldY, colorIndex) {
  if (w <= 0) return;
  state.debris.push({
    x: x,
    w: w,
    worldY: worldY,
    vy: 20,
    vx: (Math.random() - 0.5) * 40,
    rot: 0,
    vr: (Math.random() - 0.5) * 4,
    color: PALETTE[colorIndex % PALETTE.length]
  });
}

function burstParticles(x, y, count, color) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 40 + Math.random() * 180;
    state.particles.push({
      x: x,
      y: y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 60,
      life: 1,
      size: 2 + Math.random() * 4,
      color: color
    });
  }
}

function settle() {
  const fall = state.falling;
  const top = state.blocks[state.blocks.length - 1];
  const cut = trim(fall.x, fall.w, top);
  const perfect = Math.abs(fall.x - top.x) < 2.5 && Math.abs(fall.w - top.w) < 2.5;

  if (cut.w < MIN_WIDTH) {
    state.falling = null;
    if (state.lives > 1) {
      // Second chance: the block snaps onto the tower instead of crumbling it.
      state.lives--;
      state.blocks.push({ x: top.x, w: top.w, color: state.blocks.length });
      state.combo = 0;
      state.flash = { text: '❤️ SAVED!', x: W / 2, y: 260, life: 1 };
      state.cameraTarget = Math.max(0, state.blocks.length * BH - H * 0.55);
      state.speed = Math.min(DIFFS[state.diff].speed + state.blocks.length * DIFFS[state.diff].ramp, 430);
      state.moving = newMoving();
      updateStats();
    } else {
      state.lives = 0;
      updateStats();
      gameOver();
    }
    return;
  }

  const colorIndex = state.blocks.length;
  const targetWorldY = state.blocks.length * BH;
  const y = screenY(targetWorldY + BH);

  if (perfect) {
    state.combo++;
    state.blocks.push({ x: top.x, w: top.w, color: colorIndex });
    state.flash = { text: 'PERFECT!', x: W / 2, y: y - 20, life: 1 };
    burstParticles(W / 2, y, 22, PALETTE[colorIndex % PALETTE.length]);
    // A perfect drop earns a small width bonus so the tower can grow.
    const last = state.blocks[state.blocks.length - 1];
    const grow = Math.min(4, (START_W - last.w) / 2);
    last.w = Math.min(START_W, last.w + grow);
    last.x = Math.max(0, Math.min(W - last.w, last.x - grow / 2));
  } else {
    if (state.combo > 1) state.flash = { text: 'COMBO ×' + state.combo + '!', x: W / 2, y: y - 20, life: 1 };
    state.combo = 0;
    if (fall.x < cut.x) spawnDebris(fall.x, cut.x - fall.x, targetWorldY, colorIndex);
    if (fall.x + fall.w > cut.x + cut.w) spawnDebris(cut.x + cut.w, fall.x + fall.w - (cut.x + cut.w), targetWorldY, colorIndex);
    state.blocks.push({ x: cut.x, w: cut.w, color: colorIndex });
    burstParticles(cut.x, y, 8, '#d8dee9');
  }

  state.falling = null;
  state.cameraTarget = Math.max(0, state.blocks.length * BH - H * 0.55);
  state.speed = Math.min(DIFFS[state.diff].speed + state.blocks.length * DIFFS[state.diff].ramp, 430);
  state.moving = newMoving();
  updateStats();
}

function gameOver() {
  state.over = true;
  const height = state.blocks.length - 1;
  if (state.best === null || height > state.best) {
    state.best = height;
    localStorage.setItem(BEST_KEY, String(height));
  }
  updateStats();
  if (height >= 8) burstConfetti();
  showModal('🏗️ Tower crumbled!', 'You stacked ' + height + ' block' + (height === 1 ? '' : 's') + '. Best tower: ' + state.best + '. Tap faster and keep the blocks lined up!', 'Build Again', () => init(state.diff));
}

function step(dt) {
  if (state.over) return;

  if (state.falling) {
    const fall = state.falling;
    fall.vy += 2600 * dt;
    fall.worldY += fall.vy * dt;
    if (fall.worldY >= fall.targetWorldY) {
      fall.worldY = fall.targetWorldY;
      settle();
    }
  }

  if (state.moving && state.started !== false) {
    const moving = state.moving;
    moving.x += moving.dir * state.speed * dt;
    if (moving.x <= 0) {
      moving.x = 0;
      moving.dir = 1;
    } else if (moving.x + moving.w >= W) {
      moving.x = W - moving.w;
      moving.dir = -1;
    }
  }

  state.camera += (state.cameraTarget - state.camera) * Math.min(1, dt * 6);

  state.particles.forEach((p) => {
    p.vy += 520 * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt * 1.4;
  });
  state.particles = state.particles.filter((p) => p.life > 0);

  state.debris.forEach((d) => {
    d.vy += 1600 * dt;
    d.worldY -= d.vy * dt;
    d.x += d.vx * dt;
    d.rot += d.vr * dt;
  });
  state.debris = state.debris.filter((d) => screenY(d.worldY) < H + 120);

  if (state.flash) {
    state.flash.life -= dt * 1.1;
    state.flash.y -= 40 * dt;
    if (state.flash.life <= 0) state.flash = null;
  }
}

function roundRect(x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  if (ctx.roundRect) {
    ctx.roundRect(x, y, w, h, radius);
    return;
  }
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawBackground() {
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#141b3d');
  sky.addColorStop(0.45, '#3e2d68');
  sky.addColorStop(0.75, '#8a4f7d');
  sky.addColorStop(1, '#ff9a76');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  state.stars.forEach((star) => {
    const twinkle = 0.5 + 0.5 * Math.sin(state.camera * 0.01 + star.tw);
    ctx.globalAlpha = 0.35 + twinkle * 0.55;
    ctx.fillStyle = '#fff8e7';
    ctx.beginPath();
    ctx.arc(star.x, star.y + state.camera * 0.06, star.r, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.globalAlpha = 1;

  ctx.fillStyle = 'rgba(255, 244, 214, 0.9)';
  ctx.beginPath();
  ctx.arc(W - 62, 86, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(20, 27, 61, 0.18)';
  ctx.beginPath();
  ctx.arc(W - 72, 78, 9, 0, Math.PI * 2);
  ctx.arc(W - 52, 96, 6, 0, Math.PI * 2);
  ctx.fill();

  // City silhouette at the bottom.
  ctx.fillStyle = '#1d1838';
  const skyline = [40, 62, 30, 78, 52, 90, 44, 66, 36, 72];
  let bx = 0;
  skyline.forEach((hgt, i) => {
    const bw = W / skyline.length;
    ctx.fillRect(bx, H - GROUND - hgt + 8, bw + 1, hgt);
    ctx.fillStyle = 'rgba(255, 214, 102, 0.6)';
    for (let wy = 0; wy < hgt - 18; wy += 16) {
      for (let wx = 0; wx < bw - 8; wx += 14) {
        if ((i + wy + wx) % 3 === 0) ctx.fillRect(bx + wx + 4, H - GROUND - hgt + wy + 12, 4, 6);
      }
    }
    ctx.fillStyle = '#1d1838';
    bx += bw;
  });

  const ground = ctx.createLinearGradient(0, H - GROUND, 0, H);
  ground.addColorStop(0, '#2c2450');
  ground.addColorStop(1, '#191430');
  ctx.fillStyle = ground;
  ctx.fillRect(0, H - GROUND, W, GROUND);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.fillRect(0, H - GROUND, W, 3);
}

function drawBlock(x, w, bottomY, colorIndex, alpha) {
  const color = PALETTE[colorIndex % PALETTE.length];
  const top = bottomY - BH + 4;
  ctx.save();
  if (alpha !== undefined) ctx.globalAlpha = alpha;
  const grad = ctx.createLinearGradient(x, top, x, top + BH);
  grad.addColorStop(0, shade(color, 38));
  grad.addColorStop(0.5, color);
  grad.addColorStop(1, shade(color, -26));
  ctx.fillStyle = grad;
  roundRect(x + 1, top, Math.max(2, w - 2), BH - 5, 7);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
  roundRect(x + 5, top + 3, Math.max(2, w - 10), 5, 3);
  ctx.fill();
  ctx.restore();
}

function draw() {
  ctx.clearRect(0, 0, W, H);
  drawBackground();

  state.blocks.forEach((block, i) => {
    const bottomY = screenY((i + 1) * BH);
    drawBlock(block.x, block.w, bottomY, block.color !== undefined ? block.color : i);
  });

  state.debris.forEach((d) => {
    ctx.save();
    ctx.translate(d.x + d.w / 2, screenY(d.worldY));
    ctx.rotate(d.rot);
    ctx.fillStyle = d.color;
    roundRect(-d.w / 2, -BH / 2, Math.max(2, d.w), BH - 6, 5);
    ctx.fill();
    ctx.restore();
  });

  if (state.falling) {
    drawBlock(state.falling.x, state.falling.w, screenY(state.falling.worldY), state.blocks.length, 0.98);
  } else if (state.moving) {
    const worldY = state.camera + (H - GROUND) - 170;
    drawBlock(state.moving.x, state.moving.w, screenY(worldY + BH), state.blocks.length);
    // Guide line straight down from the block.
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 8]);
    ctx.beginPath();
    ctx.moveTo(state.moving.x + state.moving.w / 2, screenY(worldY + BH));
    ctx.lineTo(state.moving.x + state.moving.w / 2, screenY(state.blocks.length * BH));
    ctx.stroke();
    ctx.setLineDash([]);
  }

  state.particles.forEach((p) => {
    ctx.globalAlpha = Math.max(0, p.life);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.globalAlpha = 1;

  if (state.flash) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, state.flash.life * 1.6));
    ctx.fillStyle = '#fff8e7';
    ctx.font = '800 30px "Baloo 2", "Comic Sans MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.shadowColor = 'rgba(255, 126, 103, 0.9)';
    ctx.shadowBlur = 16;
    ctx.fillText(state.flash.text, state.flash.x, state.flash.y);
    ctx.restore();
  }

  if (!state.started && state.blocks.length === 1) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.font = '700 15px "Baloo 2", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Line it up…', W / 2, 200);
  }
}

function loop(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000 || 0.016);
  lastTime = now;
  step(dt);
  draw();
  rafId = window.requestAnimationFrame(loop);
}

function init(diff) {
  const key = DIFFS[diff] ? diff : 'easy';
  cancelAnimationFrame(rafId);
  resetForDiff(key);
  hideModal();
  setupCanvas();
  if (!ctx) return;
  lastTime = 0;
  draw();
  rafId = window.requestAnimationFrame(loop);
}

function onPointerDown(event) {
  if (event && event.preventDefault) event.preventDefault();
  drop();
}

function onKey(event) {
  if (event.key === ' ' || event.key === 'Enter' || event.key === 'ArrowDown') {
    event.preventDefault();
    drop();
  }
}

initGameFrame({
  title: 'Stack Tower',
  difficulties: [
    { value: 'easy', label: 'Easy' },
    { value: 'medium', label: 'Medium' },
    { value: 'hard', label: 'Hard' }
  ],
  defaultDifficulty: 'easy',
  onDifficulty: (d) => init(d),
  onRestart: () => init(state ? state.diff : 'easy')
});

if ($('#canvas')) {
  $('#canvas').addEventListener('pointerdown', onPointerDown);
}
document.addEventListener('keydown', onKey);

init('easy');
