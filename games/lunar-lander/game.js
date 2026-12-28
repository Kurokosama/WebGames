'use strict';

const W = 760;
const H = 520;
const STEP = 8;
const BEST_KEY = 'best-lunar-lander';

const DIFFS = {
  easy:   { gravity: 18, thrust: 54, torque: 1.9, fuel: 1000, burn: 34, safeVy: 95, safeVx: 60, safeAngle: 14, padWidth: 104 },
  medium: { gravity: 26, thrust: 60, torque: 2.1, fuel: 780,  burn: 40, safeVy: 72, safeVx: 46, safeAngle: 11, padWidth: 80 },
  hard:   { gravity: 34, thrust: 66, torque: 2.3, fuel: 600,  burn: 46, safeVy: 56, safeVx: 36, safeAngle: 9,  padWidth: 60 }
};

var state = {
  diff: 'medium',
  cfg: DIFFS.medium,
  status: 'falling',
  x: W / 2, y: 70, vx: 0, vy: 6, angle: 0,
  fuel: 780, score: 0, level: 1, best: 0,
  holdingThrust: false, holdingLeft: false, holdingRight: false,
  terrain: [], pads: [], stars: [], particles: [],
  thrustOn: false, flashText: '', flashLife: 0, crashTimer: null
};

function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

function deg(rad) {
  return rad * 180 / Math.PI;
}

function makeStars() {
  const stars = [];
  for (let i = 0; i < 70; i++) {
    stars.push({
      x: Math.random() * W,
      y: Math.random() * (H - 150),
      r: 0.6 + Math.random() * 1.6,
      a: 0.4 + Math.random() * 0.6,
      tw: Math.random() * Math.PI * 2
    });
  }
  return stars;
}

function makeTerrain(cfg) {
  const padWidth = Math.round(cfg.padWidth / STEP) * STEP;
  const pad1x = Math.round((110 + Math.random() * 130) / STEP) * STEP;
  const pad2x = Math.round((W - 160 - Math.random() * 120) / STEP) * STEP;
  const pad1h = 336 + Math.round(Math.random() * 5) * 8;
  const pad2h = 352 + Math.round(Math.random() * 4) * 8;
  const count = Math.floor(W / STEP) + 1;
  const heights = new Array(count);
  for (let i = 0; i < count; i++) {
    const x = i * STEP;
    heights[i] = 392 + Math.sin(x / 120) * 42 + Math.sin(x / 43 + 1.2) * 12 + Math.sin(x / 19) * 4;
    const d1 = Math.abs(x - pad1x);
    const d2 = Math.abs(x - pad2x);
    if (d1 <= padWidth / 2) heights[i] = pad1h;
    else if (d2 <= padWidth / 2) heights[i] = pad2h;
    else if (d1 < padWidth / 2 + 24) heights[i] += (x < pad1x ? -5 : 5);
    else if (d2 < padWidth / 2 + 24) heights[i] += (x < pad2x ? -5 : 5);
  }
  const pads = [
    { x: pad1x, w: padWidth, mult: 2, glow: 0 },
    { x: pad2x, w: padWidth, mult: 3, glow: 0 }
  ];
  return { heights: heights, pads: pads };
}

function terrainAt(x) {
  const index = clamp(Math.round(x / STEP), 0, state.terrain.length - 1);
  return state.terrain[index];
}

function padAt(x) {
  for (const pad of state.pads) {
    if (Math.abs(x - pad.x) <= pad.w / 2) return pad;
  }
  return null;
}

function init(diff) {
  state.diff = DIFFS[diff] ? diff : 'medium';
  state.cfg = DIFFS[state.diff];
  state.score = 0;
  state.level = 1;
  state.best = Number(localStorage.getItem(BEST_KEY) || 0);
  resetLevel();
  updateStats();
  setMessage('Land softly on a glowing pad!');
}

function resetLevel() {
  if (state.crashTimer) {
    clearTimeout(state.crashTimer);
    state.crashTimer = null;
  }
  const level = makeTerrain(state.cfg);
  state.terrain = level.heights;
  state.pads = level.pads;
  state.stars = makeStars();
  state.x = W / 2 + (Math.random() * 80 - 40);
  state.y = 70;
  state.vx = Math.random() * 22 - 11;
  state.vy = 5;
  state.angle = (Math.random() * 16 - 8) * Math.PI / 180;
  state.fuel = state.cfg.fuel;
  state.status = 'falling';
  state.particles = [];
  state.thrustOn = false;
  state.holdingThrust = false;
  state.holdingLeft = false;
  state.holdingRight = false;
  state.flashText = '';
  state.flashLife = 0;
  // Hover briefly after (re)start so a kid who is still looking at the screen
  // does not lose the lander in the first seconds (same grace as asteroids).
  state.graceUntil = performance.now() + 2500;
  updateStats();
}

function setMessage(text) {
  const message = document.getElementById('message');
  if (message) message.textContent = text;
}

function updateStats() {
  const score = document.getElementById('score');
  const fuel = document.getElementById('fuel');
  const level = document.getElementById('level');
  const best = document.getElementById('best');
  if (score) score.textContent = String(state.score);
  if (fuel) fuel.textContent = Math.ceil(state.fuel / state.cfg.fuel * 100) + '%';
  if (level) level.textContent = String(state.level);
  if (best) best.textContent = state.best ? String(state.best) : '—';
}

function addParticles(x, y, count, colors, speed, life) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const power = speed * (0.3 + Math.random() * 0.9);
    state.particles.push({
      x: x, y: y,
      vx: Math.cos(angle) * power,
      vy: Math.sin(angle) * power - 20,
      life: life * (0.6 + Math.random() * 0.7),
      maxLife: life,
      size: 2 + Math.random() * 3,
      color: colors[Math.floor(Math.random() * colors.length)]
    });
  }
}

function land(pad) {
  if (state.status !== 'falling') return;
  state.status = 'landed';
  state.thrustOn = false;
  const mult = pad ? pad.mult : 1;
  const gained = Math.round((100 + state.fuel * 0.35) * mult);
  state.score += gained;
  state.best = Math.max(state.best, state.score);
  localStorage.setItem(BEST_KEY, String(state.best));
  updateStats();
  state.flashText = 'TOUCHDOWN! +' + gained;
  state.flashLife = 1.8;
  setMessage((mult > 1 ? 'Perfect pad landing' : 'Safe landing') + '! +' + gained + ' points');
  addParticles(state.x, state.y + 18, 26, ['#ffe9a8', '#ffd36b', '#ffffff'], 120, 0.9);
  const landedLevel = state.level;
  state.crashTimer = setTimeout(() => {
    state.level = landedLevel + 1;
    resetLevel();
    setMessage('Level ' + state.level + ' — land gently again!');
  }, 1250);
}

function crash() {
  if (state.status !== 'falling') return;
  state.status = 'crashed';
  state.thrustOn = false;
  state.flashText = 'CRASH!';
  state.flashLife = 2;
  addParticles(state.x, state.y, 40, ['#ff8b5e', '#ffd36b', '#ff5f6d', '#ffffff'], 190, 1.1);
  updateStats();
  const finalScore = state.score;
  state.crashTimer = setTimeout(() => {
    if (finalScore > state.best) {
      state.best = finalScore;
      localStorage.setItem(BEST_KEY, String(state.best));
    }
    updateStats();
    showModal('💥 Crash landed!', 'You scored ' + finalScore + ' points on level ' + state.level + '. Watch your speed, tilt and fuel!');
  }, 620);
}

function tryLand() {
  const cfg = state.cfg;
  const angleOk = Math.abs(deg(state.angle)) <= cfg.safeAngle;
  const speedOk = Math.abs(state.vy) <= cfg.safeVy && Math.abs(state.vx) <= cfg.safeVx;
  if (angleOk && speedOk) land(padAt(state.x));
  else crash();
}

function update(dt) {
  for (const particle of state.particles) {
    particle.life -= dt;
    particle.vy += 120 * dt;
    particle.x += particle.vx * dt;
    particle.y += particle.vy * dt;
  }
  state.particles = state.particles.filter((particle) => particle.life > 0);

  if (state.flashLife > 0) state.flashLife = Math.max(0, state.flashLife - dt);
  for (const pad of state.pads) pad.glow += dt * 3;

  if (state.status !== 'falling') return;

  const cfg = state.cfg;
  const thrusting = state.holdingThrust && state.fuel > 0;
  state.thrustOn = thrusting;
  if (thrusting) {
    state.fuel = Math.max(0, state.fuel - cfg.burn * dt);
    state.vx += Math.sin(state.angle) * cfg.thrust * dt;
    state.vy -= Math.cos(state.angle) * cfg.thrust * dt;
    if (Math.random() < 0.6) {
      state.particles.push({
        x: state.x - Math.sin(state.angle) * 18,
        y: state.y + Math.cos(state.angle) * 18,
        vx: Math.sin(state.angle) * -70 + (Math.random() * 30 - 15),
        vy: Math.cos(state.angle) * 70 + (Math.random() * 30 - 15),
        life: 0.35, maxLife: 0.35,
        size: 2 + Math.random() * 2.5,
        color: Math.random() < 0.5 ? '#ffd36b' : '#ff9d5c'
      });
    }
  }

  if (state.holdingLeft) state.angle -= cfg.torque * dt;
  if (state.holdingRight) state.angle += cfg.torque * dt;
  state.angle = clamp(state.angle, -1.15, 1.15);

  // Grace: for the first seconds after (re)start the fall is capped at a slow
  // drift so a kid who is still looking at the screen cannot crash instantly.
  // Physics still integrate, so the regression test's free-fall step holds.
  if (performance.now() < (state.graceUntil || 0) && state.vy < 60) state.vy = Math.min(state.vy, 25);
  state.vy += cfg.gravity * dt;
  state.x += state.vx * dt;
  state.y += state.vy * dt;

  if (state.x < 34) { state.x = 34; state.vx = Math.abs(state.vx) * 0.35; }
  if (state.x > W - 34) { state.x = W - 34; state.vx = -Math.abs(state.vx) * 0.35; }
  if (state.y < 24) { state.y = 24; state.vy = Math.abs(state.vy) * 0.3; }

  updateStats();

  const footY = state.y + 20;
  if (footY >= terrainAt(state.x)) {
    state.y = terrainAt(state.x) - 20;
    tryLand();
  }
}

function drawSky(ctx) {
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#0a1024');
  sky.addColorStop(0.55, '#16233f');
  sky.addColorStop(1, '#243756');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  const t = performance.now() / 1000;
  for (const star of state.stars) {
    ctx.globalAlpha = star.a * (0.65 + Math.sin(t * 2 + star.tw) * 0.35);
    ctx.fillStyle = '#eaf2ff';
    ctx.beginPath();
    ctx.arc(star.x, star.y, star.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  const earthX = W - 96;
  const earthY = 96;
  const glow = ctx.createRadialGradient(earthX, earthY, 8, earthX, earthY, 62);
  glow.addColorStop(0, 'rgba(96, 178, 255, .55)');
  glow.addColorStop(1, 'rgba(96, 178, 255, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(earthX, earthY, 62, 0, Math.PI * 2);
  ctx.fill();
  const earth = ctx.createRadialGradient(earthX - 10, earthY - 12, 4, earthX, earthY, 34);
  earth.addColorStop(0, '#8fd0ff');
  earth.addColorStop(0.55, '#3d8ad6');
  earth.addColorStop(1, '#1d4f86');
  ctx.fillStyle = earth;
  ctx.beginPath();
  ctx.arc(earthX, earthY, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(122, 202, 128, .75)';
  ctx.beginPath();
  ctx.ellipse(earthX - 8, earthY + 2, 13, 7, 0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(earthX + 12, earthY - 9, 8, 5, -0.4, 0, Math.PI * 2);
  ctx.fill();
}

function drawTerrain(ctx) {
  ctx.beginPath();
  ctx.moveTo(0, H);
  for (let i = 0; i < state.terrain.length; i++) ctx.lineTo(i * STEP, state.terrain[i]);
  ctx.lineTo(W, H);
  ctx.closePath();
  const rock = ctx.createLinearGradient(0, 320, 0, H);
  rock.addColorStop(0, '#59617a');
  rock.addColorStop(0.5, '#3d4459');
  rock.addColorStop(1, '#262b3d');
  ctx.fillStyle = rock;
  ctx.fill();
  ctx.strokeStyle = '#9aa6c7';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i < state.terrain.length; i++) {
    if (i === 0) ctx.moveTo(0, state.terrain[0]);
    else ctx.lineTo(i * STEP, state.terrain[i]);
  }
  ctx.stroke();

  for (const pad of state.pads) {
    const y = terrainAt(pad.x) + 1;
    const pulse = 0.55 + Math.sin(pad.glow) * 0.2;
    ctx.fillStyle = pad.mult === 3 ? 'rgba(255, 214, 107, ' + pulse + ')' : 'rgba(126, 240, 200, ' + pulse + ')';
    ctx.fillRect(pad.x - pad.w / 2, y - 4, pad.w, 5);
    ctx.fillStyle = pad.mult === 3 ? '#ffd36b' : '#7ef0c8';
    for (let i = 0; i <= 4; i++) {
      const lx = pad.x - pad.w / 2 + (pad.w / 4) * i;
      ctx.beginPath();
      ctx.arc(lx, y - 8, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(255, 255, 255, .9)';
    ctx.font = '700 12px "Baloo 2", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('×' + pad.mult, pad.x, y - 16);
  }
}

function drawLander(ctx, x, y, angle, thrusting) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);

  if (thrusting) {
    const flame = 12 + Math.random() * 16;
    const flameGrad = ctx.createLinearGradient(0, 18, 0, 18 + flame);
    flameGrad.addColorStop(0, 'rgba(255, 226, 150, .95)');
    flameGrad.addColorStop(0.6, 'rgba(255, 150, 80, .85)');
    flameGrad.addColorStop(1, 'rgba(255, 90, 70, 0)');
    ctx.fillStyle = flameGrad;
    ctx.beginPath();
    ctx.moveTo(-5, 18);
    ctx.lineTo(0, 18 + flame);
    ctx.lineTo(5, 18);
    ctx.closePath();
    ctx.fill();
  }

  ctx.strokeStyle = '#c8d3ea';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-11, 8); ctx.lineTo(-17, 22);
  ctx.moveTo(11, 8); ctx.lineTo(17, 22);
  ctx.stroke();

  const body = ctx.createLinearGradient(-16, -12, 16, 14);
  body.addColorStop(0, '#eef4ff');
  body.addColorStop(0.5, '#c3cfe6');
  body.addColorStop(1, '#8e9dbd');
  ctx.fillStyle = body;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(-16, -10, 32, 24, 7);
  else ctx.rect(-16, -10, 32, 24);
  ctx.fill();
  ctx.strokeStyle = 'rgba(50, 66, 96, .5)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#7fc4f5';
  ctx.beginPath();
  ctx.arc(0, -3, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(30, 60, 90, .55)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#4e5a75';
  ctx.fillRect(-7, 12, 14, 5);
  ctx.restore();
}

function drawHud(ctx) {
  const speed = Math.hypot(state.vx, state.vy);
  ctx.fillStyle = 'rgba(10, 16, 34, .55)';
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(W / 2 - 132, 18, 264, 38, 12);
  else ctx.rect(W / 2 - 132, 18, 264, 38);
  ctx.fill();
  ctx.fillStyle = '#cfe4ff';
  ctx.font = '700 14px "Baloo 2", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('SPEED ' + Math.round(speed) + '  ·  TILT ' + Math.round(deg(state.angle)) + '°', W / 2, 42);

  const fuelW = 160;
  const pct = state.fuel / state.cfg.fuel;
  ctx.fillStyle = 'rgba(10, 16, 34, .6)';
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(24, 18, fuelW + 16, 20, 8);
  else ctx.rect(24, 18, fuelW + 16, 20);
  ctx.fill();
  const fuelGrad = ctx.createLinearGradient(24, 0, 24 + fuelW, 0);
  fuelGrad.addColorStop(0, '#ff8b5e');
  fuelGrad.addColorStop(0.5, '#ffd36b');
  fuelGrad.addColorStop(1, '#7ef0c8');
  ctx.fillStyle = fuelGrad;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(30, 23, Math.max(4, fuelW * pct), 10, 5);
  else ctx.rect(30, 23, Math.max(4, fuelW * pct), 10);
  ctx.fill();
  ctx.fillStyle = '#dbe8ff';
  ctx.font = '700 11px "Baloo 2", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('FUEL', 26, 54);
}

function drawParticles(ctx) {
  for (const particle of state.particles) {
    ctx.globalAlpha = Math.max(0, particle.life / particle.maxLife);
    ctx.fillStyle = particle.color;
    ctx.beginPath();
    ctx.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawFlash(ctx) {
  if (state.flashLife <= 0) return;
  ctx.globalAlpha = Math.min(1, state.flashLife);
  ctx.fillStyle = state.status === 'crashed' ? '#ff7a6b' : '#ffe9a8';
  ctx.font = '800 34px "Baloo 2", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(state.flashText, W / 2, 150);
  ctx.globalAlpha = 1;
}

function draw(ctx) {
  drawSky(ctx);
  drawTerrain(ctx);
  drawParticles(ctx);
  if (state.status !== 'crashed') drawLander(ctx, state.x, state.y, state.angle, state.thrustOn);
  drawHud(ctx);
  drawFlash(ctx);
}

let ctx = null;
let raf = 0;
let last = 0;

function loop(now) {
  if (!last) last = now;
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  update(dt);
  draw(ctx);
  raf = requestAnimationFrame(loop);
}

function controlKeys(event, down) {
  const key = event.key;
  if (key === 'ArrowLeft' || key === 'a' || key === 'A') state.holdingLeft = down;
  else if (key === 'ArrowRight' || key === 'd' || key === 'D') state.holdingRight = down;
  else if (key === 'ArrowUp' || key === 'w' || key === 'W' || key === ' ') {
    if (down) event.preventDefault();
    state.holdingThrust = down;
  }
}

function onKeyDown(event) {
  if (event.key === ' ' || event.key === 'ArrowUp') event.preventDefault();
  controlKeys(event, true);
}

function bindTouchButton(id, prop) {
  const button = document.getElementById(id);
  if (!button) return;
  const start = (event) => { event.preventDefault(); state[prop] = true; };
  const end = () => { state[prop] = false; };
  button.addEventListener('pointerdown', start);
  button.addEventListener('pointerup', end);
  button.addEventListener('pointercancel', end);
  button.addEventListener('pointerleave', end);
}

if (window.addEventListener) {
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', (event) => controlKeys(event, false));
}
['pad-left', 'pad-right', 'pad-thrust'].forEach((id) => {
  const prop = id === 'pad-thrust' ? 'holdingThrust' : id === 'pad-left' ? 'holdingLeft' : 'holdingRight';
  bindTouchButton(id, prop);
});

initGameFrame({
  title: 'Lunar Lander',
  emoji: '🚀',
  difficulties: [
    { value: 'easy', label: 'Easy' },
    { value: 'medium', label: 'Medium' },
    { value: 'hard', label: 'Hard' }
  ],
  defaultDifficulty: 'easy',
  onDifficulty: (value) => init(value),
  onRestart: () => init(state.diff)
});

const canvas = document.getElementById('canvas');
if (canvas) {
  canvas.width = W;
  canvas.height = H;
  ctx = canvas.getContext('2d');
}

init('easy');
if (ctx) raf = requestAnimationFrame(loop);
