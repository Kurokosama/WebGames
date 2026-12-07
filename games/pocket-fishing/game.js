'use strict';
/* =========================================================
   Pocket Fishing — cast, hook and reel in the lake before sunset
   ========================================================= */

const W = 900;
const H = 560;
const SURFACE = 214;
const BEST_KEY = 'best-pocket-fishing';

const DIFFS = {
  easy:   { time: 75, tapGain: 11, pull: 4.5, biteWindow: 1.25, label: 'Easy · 75s' },
  medium: { time: 60, tapGain: 9,  pull: 7.5, biteWindow: 0.95, label: 'Medium · 60s' },
  hard:   { time: 50, tapGain: 7.5, pull: 10.5, biteWindow: 0.65, label: 'Hard · 50s' }
};

const SPECIES = [
  { name: 'Minnow', value: 10, color: '#8fd8ff', size: 11, top: '#d8f3ff', pull: 0.8 },
  { name: 'Sunfish', value: 14, color: '#ffcf6b', size: 13, top: '#fff0bf', pull: 0.9 },
  { name: 'Perch', value: 18, color: '#c8e078', size: 14, top: '#eef7c0', pull: 1.0 },
  { name: 'Bass', value: 26, color: '#79c98d', size: 17, top: '#c9f0d4', pull: 1.2 },
  { name: 'Trout', value: 32, color: '#ff9fb8', size: 18, top: '#ffd6e2', pull: 1.3 },
  { name: 'Catfish', value: 44, color: '#b79bff', size: 22, top: '#e2d6ff', pull: 1.5 },
  { name: 'Golden Carp', value: 120, color: '#ffd15c', size: 24, top: '#fff1b8', pull: 1.9 }
];

const ROD_BASE = { x: W / 2 + 52, y: H + 8 };
const ROD_TIP = { x: W / 2 - 78, y: H - 152 };

let state = null;
let ctx = null;
let rafId = 0;
let lastTs = 0;
let lastDiff = 'easy';
let uiWired = false;

/* ---------- Small helpers ---------- */
function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function depthToSpecies(depth) {
  const goldenChance = 0.03 + depth * 0.08;
  if (Math.random() < goldenChance) return SPECIES[6];
  let pool;
  if (depth < 0.34) pool = SPECIES.slice(0, 2);
  else if (depth < 0.68) pool = SPECIES.slice(2, 5);
  else pool = SPECIES.slice(3, 6);
  return pick(pool);
}

function loadBest() {
  const raw = localStorage.getItem(BEST_KEY);
  const value = raw === null ? null : parseInt(raw, 10);
  return Number.isFinite(value) ? value : null;
}

function formatTime(seconds) {
  const t = Math.max(0, Math.ceil(seconds));
  return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
}

/* ---------- HUD ---------- */
function updateHud() {
  $('#time').textContent = formatTime(state.time);
  $('#score').textContent = state.score;
  $('#best').textContent = state.best === null ? '—' : state.best + ' pts';
}

function setHint(text) {
  $('#hint').textContent = text;
}

function showPop(text, tone) {
  const el = $('#fish-pop');
  el.textContent = text;
  el.className = 'fish-pop' + (tone ? ' ' + tone : '');
  el.classList.remove('show');
  void el.offsetWidth;
  el.classList.add('show');
}

/* ---------- Ambient lake life ---------- */
function makeAmbientFish() {
  const fish = [];
  for (let i = 0; i < 9; i++) {
    const depth = 0.2 + Math.random() * 0.75;
    fish.push({
      x: Math.random() * W,
      y: SURFACE + 40 + depth * (H - SURFACE - 70),
      speed: (14 + Math.random() * 26) * (Math.random() < 0.5 ? -1 : 1),
      size: 6 + depth * 13,
      color: pick(SPECIES).color,
      phase: Math.random() * Math.PI * 2
    });
  }
  return fish;
}

/* ---------- Fishing flow ---------- */
function castAt(px, py) {
  if (!state || state.status !== 'idle') return;
  const targetX = clamp(px, 90, W - 90);
  const targetY = clamp(py, SURFACE + 62, H - 58);
  const depth = clamp((targetY - (SURFACE + 62)) / (H - 58 - (SURFACE + 62)), 0, 1);
  state.cast = {
    fromX: ROD_TIP.x,
    fromY: ROD_TIP.y,
    toX: targetX,
    toY: targetY,
    t: 0,
    duration: 0.42
  };
  state.fish = depthToSpecies(depth);
  state.depth = depth;
  state.status = 'casting';
  state.bobber.x = ROD_TIP.x;
  state.bobber.y = ROD_TIP.y + 40;
  state.reel.progress = 0;
  state.bite = 0;
  state.waitTimer = 0;
  state.approachTimer = 0;
  setHint('Casting...');
  showPop('🎯 Cast!', 'calm');
}

function landBobber() {
  state.status = 'waiting';
  state.bobber.x = state.cast.toX;
  state.bobber.y = state.cast.toY;
  state.waitTimer = 0.75 + Math.random() * 1.5;
  state.approach = 0;
  addSplash(state.bobber.x, state.bobber.y, 10);
  setHint('Wait for a bite...');
}

function startBite() {
  state.status = 'bite';
  state.bite = state.cfg.biteWindow;
  state.biteMax = state.cfg.biteWindow;
  state.hookPerfect = false;
  setHint('❗ Tap quickly — the bobber is dipping!');
  showPop('❗ BITE!', 'bite');
  addSplash(state.bobber.x, state.bobber.y, 6);
}

function tapAction() {
  if (!state) return;
  if (state.status === 'bite') hookFish();
  else if (state.status === 'reeling') reelTap();
}

function hookFish() {
  state.hookPerfect = state.bite > state.biteMax - 0.3;
  state.status = 'reeling';
  state.reel.progress = 10;
  state.reel.taps = 0;
  state.reel.tapFlash = 0;
  addSplash(state.bobber.x, state.bobber.y, 14);
  setHint('Tap fast to reel it in!');
  showPop(state.hookPerfect ? '⚡ Perfect hook!' : '🎣 Hooked!', 'good');
}

function reelTap() {
  if (!state || state.status !== 'reeling') return;
  state.reel.taps += 1;
  state.reel.progress = Math.min(100, state.reel.progress + state.cfg.tapGain);
  state.reel.tapFlash = 1;
  if (Math.random() < 0.5) addSplash(state.bobber.x + randInt(-6, 6), state.bobber.y, 2);
  if (state.reel.progress >= 100) catchFish();
}

function catchFish() {
  const fish = state.fish || SPECIES[0];
  if (state.time - state.lastCatchTime < 8) state.combo = Math.min(5, state.combo + 1);
  else state.combo = 1;
  state.lastCatchTime = state.time;
  const points = Math.round(fish.value * state.combo * (state.hookPerfect ? 1.5 : 1));
  state.score += points;
  state.caught += 1;
  state.caughtList.push({ name: fish.name, value: points, color: fish.color });
  state.status = 'caught';
  state.caughtTimer = 1.0;
  state.flying = { fish: fish, t: 0 };
  setHint('🎉 Caught a ' + fish.name + '!');
  showPop('+' + points + '  ' + fish.name + (state.combo > 1 ? '  ×' + state.combo : ''), 'good');
  addSplash(state.bobber.x, state.bobber.y, 22);
  updateHud();
}

function finishCatch() {
  state.status = 'idle';
  state.fish = null;
  state.flying = null;
  state.combo = state.combo;
  setHint('Tap the water to cast again!');
}

function escapeBite() {
  state.status = 'idle';
  state.fish = null;
  state.bite = 0;
  state.combo = 0;
  state.streak = 0;
  setHint('It got away... Cast again!');
  showPop('😢 It got away', 'bad');
}

function finishGame() {
  if (!state || state.status === 'over') return;
  state.status = 'over';
  cancelAnimationFrame(rafId);
  rafId = 0;
  const isBest = state.best === null || state.score > state.best;
  if (isBest) {
    state.best = state.score;
    localStorage.setItem(BEST_KEY, String(state.best));
  }
  updateHud();
  setHint('The sun has set — great fishing!');
  let title = '🌅 Sunset on the Lake';
  if (state.caught >= 12) title = '🏆 Master Angler!';
  else if (state.caught >= 8) title = '🎣 Great Catch!';
  else if (state.caught >= 4) title = '🐟 Nice Fishing!';
  if (state.caught >= 6) burstConfetti();
  const bestNames = state.caughtList.slice(-3).map((c) => c.name).join(', ');
  showModal(title, 'You caught ' + state.caught + ' fish and scored ' + state.score + ' points.' + (bestNames ? ' Latest catches: ' + bestNames + '.' : '') + (isBest ? ' A new best score!' : ' Best: ' + state.best + ' points.'));
}

/* ---------- Particles & ripples ---------- */
function addSplash(x, y, count) {
  for (let i = 0; i < count; i++) {
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.6;
    const speed = 40 + Math.random() * 120;
    state.particles.push({
      x: x + (Math.random() - 0.5) * 10,
      y: y - 2,
      vx: Math.cos(angle) * speed * 0.6 + (Math.random() - 0.5) * 30,
      vy: Math.sin(angle) * speed,
      life: 0.5 + Math.random() * 0.4,
      maxLife: 0.9,
      size: 1.4 + Math.random() * 2
    });
  }
  state.ripples.push({ x: x, y: y, r: 4, life: 1, maxLife: 1 });
}

/* ---------- Update ---------- */
function update(dt) {
  if (!state) return;
  if (state.status !== 'over') {
    state.time = Math.max(0, state.time - dt);
    if (state.time <= 0) {
      finishGame();
      return;
    }
  }
  state.clock += dt;
  state.reel.tapFlash = Math.max(0, state.reel.tapFlash - dt * 3);

  // Ambient fish swim
  state.ambient.forEach((f) => {
    f.x += f.speed * dt;
    if (f.speed > 0 && f.x > W + 40) f.x = -40;
    if (f.speed < 0 && f.x < -40) f.x = W + 40;
  });

  // Casting arc
  if (state.status === 'casting') {
    const c = state.cast;
    c.t = Math.min(1, c.t + dt / c.duration);
    const t = c.t;
    state.bobber.x = c.fromX + (c.toX - c.fromX) * t;
    state.bobber.y = c.fromY + (c.toY - c.fromY) * t - Math.sin(Math.PI * t) * 70;
    if (c.t >= 1) landBobber();
  } else if (state.status === 'waiting') {
    state.waitTimer -= dt;
    if (state.waitTimer <= 0) {
      state.approach = Math.min(1, state.approach + dt * 1.8);
      if (state.approach >= 1) startBite();
    }
  } else if (state.status === 'bite') {
    state.bite -= dt;
    if (state.bite <= 0) escapeBite();
  } else if (state.status === 'reeling') {
    state.reel.progress = Math.max(0, state.reel.progress - state.cfg.pull * (state.fish ? state.fish.pull : 1) * dt);
    state.reel.shake = Math.sin(state.clock * 30) * 1.6;
  } else if (state.status === 'caught') {
    state.caughtTimer -= dt;
    if (state.flying) state.flying.t = Math.min(1, state.flying.t + dt * 1.6);
    if (state.caughtTimer <= 0) finishCatch();
  }

  // Ripples
  for (let i = state.ripples.length - 1; i >= 0; i--) {
    const r = state.ripples[i];
    r.life -= dt * 1.6;
    r.r += dt * 46;
    if (r.life <= 0) state.ripples.splice(i, 1);
  }

  // Particles
  for (let i = state.particles.length - 1; i >= 0; i--) {
    const p = state.particles[i];
    p.life -= dt;
    if (p.life <= 0) {
      state.particles.splice(i, 1);
      continue;
    }
    p.vy += 190 * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.y > H) p.life = 0;
  }

  updateHud();
}

/* ---------- Fish drawing ---------- */
function drawFish(fx, fy, size, color, dir, alpha, topColor) {
  ctx.save();
  ctx.globalAlpha = alpha === undefined ? 1 : alpha;
  ctx.translate(fx, fy);
  ctx.scale(dir < 0 ? -1 : 1, 1);
  const body = ctx.createLinearGradient(0, -size * 0.5, 0, size * 0.6);
  body.addColorStop(0, topColor || color);
  body.addColorStop(1, color);
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.ellipse(0, 0, size, size * 0.56, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-size * 0.72, 0);
  ctx.lineTo(-size * 1.35, -size * 0.5);
  ctx.lineTo(-size * 1.35, size * 0.5);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, .7)';
  ctx.beginPath();
  ctx.arc(size * 0.35, -size * 0.12, size * 0.16, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#1a2433';
  ctx.beginPath();
  ctx.arc(size * 0.38, -size * 0.12, size * 0.08, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/* ---------- Drawing ---------- */
function drawBackground() {
  const sky = ctx.createLinearGradient(0, 0, 0, SURFACE);
  sky.addColorStop(0, '#2a3570');
  sky.addColorStop(0.55, '#7a6aa8');
  sky.addColorStop(1, '#ffb37b');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, SURFACE);

  // Sun
  const sunX = W - 190;
  const sunY = SURFACE - 46;
  const glow = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 130);
  glow.addColorStop(0, 'rgba(255, 244, 200, .95)');
  glow.addColorStop(0.4, 'rgba(255, 200, 120, .35)');
  glow.addColorStop(1, 'rgba(255, 170, 90, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(sunX, sunY, 130, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff0c4';
  ctx.beginPath();
  ctx.arc(sunX, sunY, 34, 0, Math.PI * 2);
  ctx.fill();

  // Clouds
  const cloudShift = (state.clock * 6) % (W + 300);
  ctx.fillStyle = 'rgba(255, 226, 196, .28)';
  for (let i = 0; i < 3; i++) {
    const cx = ((i * 340 + cloudShift) % (W + 300)) - 150;
    const cy = 48 + i * 34;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 74, 16, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 52, cy + 6, 48, 12, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Hills silhouette
  ctx.fillStyle = '#2a2547';
  ctx.beginPath();
  ctx.moveTo(0, SURFACE);
  for (let x = 0; x <= W; x += 60) {
    ctx.lineTo(x, SURFACE - 24 - Math.sin(x * 0.011) * 16 - Math.sin(x * 0.03) * 8);
  }
  ctx.lineTo(W, SURFACE);
  ctx.closePath();
  ctx.fill();
}

function drawWater() {
  const water = ctx.createLinearGradient(0, SURFACE, 0, H);
  water.addColorStop(0, '#205a7a');
  water.addColorStop(0.35, '#12445f');
  water.addColorStop(1, '#071f30');
  ctx.fillStyle = water;
  ctx.fillRect(0, SURFACE, W, H - SURFACE);

  // Sun reflection — warm shimmering path on the water
  const sunX = W - 190;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const column = ctx.createLinearGradient(0, SURFACE, 0, SURFACE + 190);
  column.addColorStop(0, 'rgba(255, 196, 120, .24)');
  column.addColorStop(0.55, 'rgba(255, 168, 90, .12)');
  column.addColorStop(1, 'rgba(255, 150, 70, 0)');
  ctx.fillStyle = column;
  ctx.beginPath();
  ctx.moveTo(sunX - 34, SURFACE);
  ctx.lineTo(sunX + 34, SURFACE);
  ctx.lineTo(sunX + 96, SURFACE + 190);
  ctx.lineTo(sunX - 96, SURFACE + 190);
  ctx.closePath();
  ctx.fill();
  for (let i = 0; i < 10; i++) {
    const t = i / 10;
    const y = SURFACE + 9 + i * 16 + Math.sin(state.clock * 1.1 + i) * 2;
    const wobble = Math.sin(state.clock * 1.6 + i * 1.4);
    const width = (16 + t * 40) * (0.75 + 0.25 * wobble);
    const alpha = 0.3 * (1 - t * 0.8);
    ctx.fillStyle = 'rgba(255, 232, 186, ' + alpha.toFixed(3) + ')';
    ctx.beginPath();
    ctx.ellipse(sunX + wobble * 14, y, width / 2, 2.6, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Wave lines
  ctx.strokeStyle = 'rgba(150, 220, 255, .12)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 12; i++) {
    const y = SURFACE + 18 + i * 26;
    ctx.beginPath();
    for (let x = 0; x <= W; x += 26) {
      const yy = y + Math.sin(x * 0.02 + state.clock * 1.6 + i) * 3;
      if (x === 0) ctx.moveTo(x, yy);
      else ctx.lineTo(x, yy);
    }
    ctx.stroke();
  }
}

function drawAmbient() {
  state.ambient.forEach((f) => {
    const bob = Math.sin(state.clock * 2 + f.phase) * 2;
    drawFish(f.x, f.y + bob, f.size, f.color, f.speed > 0 ? 1 : -1, 0.3, f.color);
  });
}

function drawRodAndLine() {
  // Rod
  ctx.strokeStyle = '#7a4a2b';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(ROD_BASE.x, ROD_BASE.y);
  ctx.quadraticCurveTo(ROD_BASE.x - 40, H - 40, ROD_TIP.x, ROD_TIP.y);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255, 220, 160, .35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(ROD_BASE.x, ROD_BASE.y);
  ctx.quadraticCurveTo(ROD_BASE.x - 40, H - 40, ROD_TIP.x, ROD_TIP.y);
  ctx.stroke();

  // Line from tip to bobber with sag
  const bx = state.bobber.x;
  const by = state.bobber.y;
  let taut = 0.5;
  if (state.status === 'reeling') taut = 0.06;
  else if (state.status === 'casting') taut = 0.2;
  ctx.strokeStyle = 'rgba(235, 245, 255, .75)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(ROD_TIP.x, ROD_TIP.y);
  const midX = (ROD_TIP.x + bx) / 2;
  const midY = (ROD_TIP.y + by) / 2 + 30 * taut;
  ctx.quadraticCurveTo(midX, midY, bx, by);
  ctx.stroke();
}

function drawBobber() {
  const bx = state.bobber.x + (state.status === 'reeling' ? state.reel.shake : 0);
  const by = state.bobber.y;

  // Ripples
  state.ripples.forEach((r) => {
    const alpha = Math.max(0, r.life) * 0.6;
    ctx.strokeStyle = 'rgba(210, 240, 255, ' + alpha.toFixed(2) + ')';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(r.x, r.y, r.r, r.r * 0.36, 0, 0, Math.PI * 2);
    ctx.stroke();
  });

  const dip = state.status === 'bite' ? 3 + Math.sin(state.clock * 26) * 2 : 0;
  ctx.save();
  ctx.translate(bx, by + dip);
  ctx.fillStyle = '#e0453a';
  ctx.beginPath();
  ctx.arc(0, 0, 9, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = '#f6f7fb';
  ctx.beginPath();
  ctx.arc(0, 0, 9, 0, Math.PI);
  ctx.fill();
  ctx.strokeStyle = 'rgba(20, 30, 45, .5)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(0, 0, 9, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#28323f';
  ctx.fillRect(-1, -13, 2, 6);
  ctx.restore();

  if (state.status === 'bite') {
    ctx.fillStyle = '#fff3b0';
    ctx.font = '700 26px "Baloo 2", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('!', bx, by - 30 + Math.sin(state.clock * 12) * 4);
  }

  if (state.status === 'reeling' && state.fish) {
    const wobble = Math.sin(state.clock * 16) * 5;
    drawFish(bx + wobble, by + 16, state.fish.size * 0.8, state.fish.color, wobble < 0 ? 1 : -1, 0.9, state.fish.top);
    // progress ring under water
    const pct = state.reel.progress / 100;
    ctx.strokeStyle = 'rgba(120, 220, 255, .3)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(bx, by + 16, 26, -Math.PI / 2, Math.PI * 1.5);
    ctx.stroke();
    ctx.strokeStyle = pct > 0.8 ? '#7dffb0' : '#5ee7ff';
    ctx.beginPath();
    ctx.arc(bx, by + 16, 26, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pct);
    ctx.stroke();
  }
}

function drawCaughtFish() {
  if (!state.flying) return;
  const f = state.flying;
  const t = f.t;
  const fromX = state.bobber.x;
  const fromY = state.bobber.y;
  const x = fromX + (ROD_TIP.x - fromX) * t;
  const y = fromY + (ROD_TIP.y - fromY) * t - Math.sin(Math.PI * t) * 120;
  drawFish(x, y, f.fish.size * (1 - t * 0.3), f.fish.color, 1, 1, f.fish.top);
}

function drawParticles() {
  state.particles.forEach((p) => {
    const alpha = clamp(p.life / 0.5, 0, 1);
    ctx.fillStyle = 'rgba(210, 245, 255, ' + alpha.toFixed(2) + ')';
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  });
}

function draw() {
  if (!ctx || !state) return;
  drawBackground();
  drawWater();
  drawAmbient();
  drawRodAndLine();
  drawBobber();
  drawCaughtFish();
  drawParticles();
}

function loop(ts) {
  if (!state) return;
  if (!lastTs) lastTs = ts;
  let dt = (ts - lastTs) / 1000;
  lastTs = ts;
  if (dt > 0.05) dt = 0.05;
  update(dt);
  draw();
  if (state.status !== 'over') rafId = requestAnimationFrame(loop);
}

/* ---------- Setup ---------- */
function init(diff) {
  const key = DIFFS[diff] ? diff : 'easy';
  lastDiff = key;
  const cfg = DIFFS[key];
  cancelAnimationFrame(rafId);
  rafId = 0;
  lastTs = 0;
  state = {
    diff: key,
    cfg: cfg,
    time: cfg.time,
    score: 0,
    best: loadBest(),
    status: 'idle',
    clock: 0,
    combo: 0,
    lastCatchTime: -100,
    caught: 0,
    caughtList: [],
    cast: null,
    depth: 0,
    fish: null,
    bobber: { x: ROD_TIP.x, y: ROD_TIP.y + 34 },
    waitTimer: 0,
    approach: 0,
    bite: 0,
    biteMax: cfg.biteWindow,
    hookPerfect: false,
    reel: { progress: 0, taps: 0, tapFlash: 0, shake: 0 },
    caughtTimer: 0,
    flying: null,
    particles: [],
    ripples: [],
    ambient: makeAmbientFish()
  };
  ctx = $('#canvas').getContext('2d');
  setHint('Tap the water to cast your line!');
  showPop('🌅 Tight lines!', 'calm');
  updateHud();
  draw();
  lastTs = performance.now();
  rafId = requestAnimationFrame(loop);
}

function wireEvents() {
  const canvas = $('#canvas');
  canvas.addEventListener('pointerdown', (event) => {
    if (!state) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * W;
    const y = ((event.clientY - rect.top) / rect.height) * H;
    if (state.status === 'idle') {
      castAt(x, y);
    } else {
      tapAction();
    }
  });
  document.addEventListener('keydown', (event) => {
    if (event.code === 'Space' || event.key === 'Enter') {
      if (document.activeElement && document.activeElement.tagName === 'BUTTON') return;
      event.preventDefault();
      if (!state) return;
      if (state.status === 'idle') castAt(randInt(160, W - 160), randInt(SURFACE + 80, H - 70));
      else tapAction();
    }
  });
}

initGameFrame({
  title: 'Pocket Fishing',
  emoji: '🎣',
  difficulties: [
    { value: 'easy', label: 'Easy · 75s' },
    { value: 'medium', label: 'Medium · 60s' },
    { value: 'hard', label: 'Hard · 50s' }
  ],
  onDifficulty: function (d) { init(d); },
  onRestart: init
});

window.addEventListener('resize', () => { if (state) draw(); });
wireEvents();
init('easy');
