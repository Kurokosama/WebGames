'use strict';

const W = 900;
const H = 520;
const GRAVITY = 300;
const WIND_ACCEL = 11;
const BEST_KEY = 'best-cannon-duel';

const DIFFS = {
  easy: { wind: 4.5, angErr: 9, pwrErr: 9, enemyHp: 100 },
  medium: { wind: 7, angErr: 4.5, pwrErr: 4.5, enemyHp: 100 },
  hard: { wind: 9.5, angErr: 2, pwrErr: 2.5, enemyHp: 120 }
};

let state = null;
let ctx = null;
let rafId = 0;
let lastTs = 0;
const stars = [];

function init(diff) {
  if (state && state.timerId) clearTimeout(state.timerId);
  const cfg = DIFFS[diff] || DIFFS.easy;
  state = {
    diff,
    cfg,
    heights: makeTerrain(),
    wind: rollWind(cfg.wind),
    you: { x: 96, y: 0, hp: 100, angle: 46, power: 58 },
    enemy: { x: W - 96, y: 0, hp: cfg.enemyHp, maxHp: cfg.enemyHp },
    turn: 'you',
    status: 'playing',
    shots: 0,
    best: Number(localStorage.getItem(BEST_KEY)) || 0,
    projectile: null,
    particles: [],
    floats: [],
    shake: 0,
    flash: 0,
    timerId: 0
  };
  seatCannon(state.you);
  seatCannon(state.enemy);
  prepareStars();
  setupCanvas();
  syncControls();
  bindControls();
  updateStats();
  setMessage('Your turn — aim, set the power and FIRE!');
  draw();
  if (!rafId) {
    lastTs = 0;
    rafId = requestAnimationFrame(loop);
  }
}

function prepareStars() {
  stars.length = 0;
  for (let i = 0; i < 44; i++) {
    stars.push({ x: Math.random() * W, y: Math.random() * 190, r: Math.random() * 1.5 + 0.4, a: Math.random() * 0.5 + 0.25 });
  }
}

function makeTerrain() {
  const heights = new Array(W);
  const phase = Math.random() * Math.PI * 2;
  const hills = [];
  for (let i = 0; i < 4; i++) {
    hills.push({ c: randInt(150, W - 150), a: randInt(24, 70), w: randInt(70, 140) });
  }
  for (let x = 0; x < W; x++) {
    let y = 402 + Math.sin(x / 108 + phase) * 22 + Math.sin(x / 46 + phase * 1.7) * 9;
    for (const h of hills) {
      const dx = (x - h.c) / h.w;
      y -= h.a * Math.exp(-dx * dx);
    }
    const edge = Math.min(x, W - x);
    if (edge < 130) y = 402 + (y - 402) * (edge / 130) * 0.4;
    heights[x] = Math.max(305, Math.min(468, Math.round(y)));
  }
  return heights;
}

function heightAt(x) {
  const xi = Math.max(0, Math.min(W - 1, Math.round(x)));
  return state.heights[xi];
}

function seatCannon(c) {
  c.y = heightAt(c.x);
}

function rollWind(max) {
  return Math.round((Math.random() * 2 - 1) * max * 10) / 10;
}

function setupCanvas() {
  const cv = $('#canvas');
  if (!cv) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.width = W * dpr;
  cv.height = H * dpr;
  cv.style.width = '100%';
  cv.style.height = 'auto';
  ctx = cv.getContext('2d');
  if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function syncControls() {
  const angle = $('#angle-range');
  const power = $('#power-range');
  if (angle) angle.value = String(state.you.angle);
  if (power) power.value = String(state.you.power);
  const angleVal = $('#angle-value');
  const powerVal = $('#power-value');
  if (angleVal) angleVal.textContent = state.you.angle + '°';
  if (powerVal) powerVal.textContent = String(state.you.power);
}

function bindControls() {
  if (window.__cdBound) return;
  window.__cdBound = true;
  const angle = $('#angle-range');
  const power = $('#power-range');
  if (angle) {
    angle.addEventListener('input', () => {
      if (!state) return;
      state.you.angle = Number(angle.value);
      const label = $('#angle-value');
      if (label) label.textContent = state.you.angle + '°';
    });
  }
  if (power) {
    power.addEventListener('input', () => {
      if (!state) return;
      state.you.power = Number(power.value);
      const label = $('#power-value');
      if (label) label.textContent = String(state.you.power);
    });
  }
  const fireBtn = $('#fire-btn');
  if (fireBtn) fireBtn.addEventListener('click', firePlayer);
  document.addEventListener('keydown', (e) => {
    if (!state || state.status !== 'playing') return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      state.you.angle = clamp(state.you.angle + (e.key === 'ArrowLeft' ? -1 : 1), 5, 85);
      syncControls();
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      state.you.power = clamp(state.you.power + (e.key === 'ArrowUp' ? 1 : -1), 15, 100);
      syncControls();
    } else if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      firePlayer();
    }
  });
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function setMessage(text, kind) {
  const el = $('#message');
  if (!el) return;
  el.textContent = text || '';
  el.className = 'game-message' + (kind ? ' cd-msg-' + kind : '');
}

function updateStats() {
  if (!state) return;
  const you = $('#hp-you');
  const enemy = $('#hp-enemy');
  const wind = $('#wind');
  const best = $('#best');
  if (you) you.textContent = String(Math.max(0, state.you.hp));
  if (enemy) enemy.textContent = String(Math.max(0, state.enemy.hp));
  if (wind) {
    const abs = Math.abs(state.wind);
    if (abs < 0.3) wind.textContent = 'calm';
    else wind.textContent = (state.wind > 0 ? '→ ' : '← ') + abs.toFixed(1);
  }
  if (best) best.textContent = state.best ? String(state.best) : '—';
}

function firePlayer() {
  if (!state || state.status !== 'playing' || state.turn !== 'you' || state.projectile) return;
  state.shots += 1;
  state.turn = 'firing';
  launch('you', state.you.angle, state.you.power);
  setMessage('Cannonball away! 🎯');
}

function launch(owner, angle, power) {
  const c = owner === 'you' ? state.you : state.enemy;
  const dir = owner === 'you' ? 1 : -1;
  const rad = (angle * Math.PI) / 180;
  const speed = power * 8.2;
  const mx = c.x + Math.cos(rad) * dir * 36;
  const my = c.y - 28 - Math.sin(rad) * 36;
  state.projectile = {
    owner,
    power,
    x: mx,
    y: my,
    vx: Math.cos(rad) * speed * dir,
    vy: -Math.sin(rad) * speed,
    trail: [],
    age: 0
  };
}

function stepProjectile(dt) {
  const p = state.projectile;
  if (!p) return false;
  p.age += dt;
  p.vx += state.wind * WIND_ACCEL * dt;
  p.vy += GRAVITY * dt;
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  if (p.trail.length === 0 || Math.hypot(p.x - p.trail[p.trail.length - 1].x, p.y - p.trail[p.trail.length - 1].y) > 5) {
    p.trail.push({ x: p.x, y: p.y });
    if (p.trail.length > 26) p.trail.shift();
  }
  if (p.x < -80 || p.x > W + 80 || p.y > H + 60) {
    missShot(p.owner);
    return true;
  }
  if (p.y >= heightAt(p.x)) {
    explode(p.x, p.y, p.power, p.owner);
    return true;
  }
  return false;
}

function missShot(owner) {
  state.projectile = null;
  addFloat(owner === 'you' ? state.enemy.x - 30 : state.you.x + 30, 120, 'MISS', '#9fb4c9');
  afterShot(owner);
}

function explode(x, y, power, owner) {
  state.projectile = null;
  const radius = 30 + power * 0.42;
  const depth = 8 + power * 0.2;
  const lo = Math.max(0, Math.floor(x - radius));
  const hi = Math.min(W - 1, Math.ceil(x + radius));
  for (let px = lo; px <= hi; px++) {
    const dx = Math.abs(px - x) / radius;
    if (dx >= 1) continue;
    state.heights[px] = Math.min(H - 16, state.heights[px] + depth * (1 - dx * dx));
  }
  for (let i = 0; i < 26; i++) {
    state.particles.push({
      x,
      y,
      vx: (Math.random() * 2 - 1) * 240,
      vy: -Math.random() * 220 - 30,
      life: 0.7 + Math.random() * 0.5,
      max: 1.2,
      color: pick(['#ffd166', '#ff9f1c', '#ff7e67', '#f6c453', '#fff3c4'])
    });
  }
  state.shake = 0.32;
  state.flash = 0.22;
  for (const target of [state.you, state.enemy]) {
    const dx = x - target.x;
    const dy = y - (target.y - 18);
    const dist = Math.hypot(dx, dy);
    const dmg = clamp(Math.round(58 - dist * 0.19), 0, 58);
    if (!dmg) continue;
    target.hp = Math.max(0, target.hp - dmg);
    addFloat(target.x + (target === state.you ? 20 : -20), target.y - 76, '-' + dmg, '#ff7e67');
    if (target === state.you) state.you.flash = 0.4; else state.enemy.flash = 0.4;
  }
  seatCannon(state.you);
  seatCannon(state.enemy);
  updateStats();
  if (state.enemy.hp <= 0) return finish('won');
  if (state.you.hp <= 0) return finish('lost');
  afterShot(owner);
}

function afterShot(owner) {
  if (state.status !== 'playing') return;
  state.turn = owner === 'you' ? 'enemy' : 'you';
  state.wind = rollWind(state.cfg.wind);
  updateStats();
  if (state.turn === 'enemy') {
    setMessage('🤖 Enemy is aiming…');
    state.timerId = setTimeout(() => cpuFire(), 1100);
  } else {
    setMessage('Your turn — wind has shifted!');
  }
}

function simulateLanding(angle, power, startX, dir) {
  const rad = (angle * Math.PI) / 180;
  const speed = power * 8.2;
  let x = startX + Math.cos(rad) * dir * 36;
  let y = heightAt(startX) - 28 - Math.sin(rad) * 36;
  let vx = Math.cos(rad) * speed * dir;
  let vy = -Math.sin(rad) * speed;
  const dt = 1 / 60;
  for (let i = 0; i < 1400; i++) {
    vx += state.wind * WIND_ACCEL * dt;
    vy += GRAVITY * dt;
    x += vx * dt;
    y += vy * dt;
    if (x < -60 || x > W + 60 || y > H + 40) return { x, y, hit: false };
    if (y >= heightAt(x)) return { x, y, hit: true };
  }
  return { x, y, hit: false };
}

function cpuFire() {
  if (!state || state.status !== 'playing' || state.turn !== 'enemy') return;
  const targetX = state.you.x;
  let best = null;
  for (let angle = 22; angle <= 80; angle += 3) {
    for (let power = 22; power <= 100; power += 4) {
      const land = simulateLanding(angle, power, state.enemy.x, -1);
      if (!land.hit) continue;
      const err = Math.abs(land.x - targetX);
      if (!best || err < best.err) best = { angle, power, err };
    }
  }
  if (!best) best = { angle: 46, power: 60 };
  const angle = clamp(best.angle + (Math.random() * 2 - 1) * state.cfg.angErr, 5, 85);
  const power = clamp(best.power + (Math.random() * 2 - 1) * state.cfg.pwrErr, 15, 100);
  state.turn = 'firing';
  launch('enemy', angle, power);
  setMessage('💥 Enemy fired!');
}

function addFloat(x, y, text, color) {
  state.floats.push({ x, y, text, color, life: 1.1, max: 1.1 });
}

function finish(result) {
  if (state.status !== 'playing') return;
  state.status = result;
  if (state.timerId) clearTimeout(state.timerId);
  if (result === 'won') {
    if (!state.best || state.shots < state.best) {
      state.best = state.shots;
      localStorage.setItem(BEST_KEY, String(state.shots));
    }
    updateStats();
    setMessage('🏆 Enemy cannon destroyed!', 'good');
    burstConfetti();
    showModal('🏆 Victory!', 'You toppled the enemy cannon in ' + state.shots + ' shots. Best: ' + state.best + '.', 'Play Again', () => init(state ? state.diff : 'easy'));
  } else {
    updateStats();
    setMessage('💥 Your cannon was destroyed…', 'bad');
    showModal('💥 Defeated!', 'The enemy cannon got you. Try a new duel!', 'Play Again', () => init(state ? state.diff : 'easy'));
  }
}

function loop(ts) {
  const dt = lastTs ? Math.min(0.033, (ts - lastTs) / 1000) : 0.016;
  lastTs = ts;
  if (state) {
    if (state.projectile && state.status === 'playing') {
      for (let i = 0; i < 2; i++) if (stepProjectile(dt / 2)) break;
    }
    if (state.shake > 0) state.shake = Math.max(0, state.shake - dt);
    if (state.flash > 0) state.flash = Math.max(0, state.flash - dt * 2.4);
    updateParticles(dt);
    updateFloats(dt);
    draw();
  }
  rafId = requestAnimationFrame(loop);
}

function updateParticles(dt) {
  state.particles = state.particles.filter((p) => {
    p.life -= dt;
    if (p.life <= 0) return false;
    p.vy += 420 * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    return true;
  });
}

function updateFloats(dt) {
  state.floats = state.floats.filter((f) => {
    f.life -= dt;
    f.y -= 26 * dt;
    return f.life > 0;
  });
}

function draw() {
  if (!ctx) return;
  ctx.save();
  if (state.shake > 0) {
    const s = state.shake * 12;
    ctx.translate((Math.random() * 2 - 1) * s, (Math.random() * 2 - 1) * s);
  }
  drawSky();
  drawMountains();
  drawTerrain();
  drawPreview();
  drawCannon(state.you, '#4cc9f0', 'YOU');
  drawCannon(state.enemy, '#ff7e67', 'BOT');
  drawProjectile();
  drawParticles();
  drawFloats();
  drawWind();
  drawTurnBanner();
  ctx.restore();
  if (state.flash > 0) {
    ctx.fillStyle = 'rgba(255, 235, 190, ' + state.flash * 0.55 + ')';
    ctx.fillRect(0, 0, W, H);
  }
}

function drawSky() {
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#1e3048');
  sky.addColorStop(0.55, '#233a52');
  sky.addColorStop(1, '#101a28');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);
  for (const s of stars) {
    ctx.globalAlpha = s.a;
    ctx.fillStyle = '#ffe9b0';
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  const moon = ctx.createRadialGradient(754, 84, 6, 754, 84, 54);
  moon.addColorStop(0, 'rgba(255, 244, 205, 0.95)');
  moon.addColorStop(0.45, 'rgba(255, 236, 180, 0.35)');
  moon.addColorStop(1, 'rgba(255, 236, 180, 0)');
  ctx.fillStyle = moon;
  ctx.beginPath();
  ctx.arc(754, 84, 54, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff3c4';
  ctx.beginPath();
  ctx.arc(754, 84, 20, 0, Math.PI * 2);
  ctx.fill();
}

function drawMountains() {
  const layers = [
    { base: 320, amp: 46, freq: 0.0062, phase: 0.6, color: 'rgba(32, 52, 74, 0.85)' },
    { base: 360, amp: 34, freq: 0.0105, phase: 2.1, color: 'rgba(22, 38, 56, 0.9)' }
  ];
  for (const layer of layers) {
    ctx.fillStyle = layer.color;
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = 0; x <= W; x += 8) {
      const y = layer.base - Math.sin(x * layer.freq + layer.phase) * layer.amp - Math.sin(x * layer.freq * 2.7 + layer.phase) * layer.amp * 0.35;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fill();
  }
}

function drawTerrain() {
  const ground = ctx.createLinearGradient(0, 300, 0, H);
  ground.addColorStop(0, '#54683f');
  ground.addColorStop(0.25, '#3c4c2c');
  ground.addColorStop(1, '#1b2415');
  ctx.fillStyle = ground;
  ctx.beginPath();
  ctx.moveTo(0, H);
  for (let x = 0; x <= W; x += 4) ctx.lineTo(x, state.heights[Math.min(W - 1, x)]);
  ctx.lineTo(W, H);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#8fae5e';
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let x = 0; x <= W; x += 4) {
    const y = state.heights[Math.min(W - 1, x)];
    if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.stroke();
}

function barrelPose(c) {
  const rad = (c.angle * Math.PI) / 180;
  const dir = c === state.you ? 1 : -1;
  return { mx: c.x + Math.cos(rad) * dir * 36, my: c.y - 28 - Math.sin(rad) * 36, angle: c.angle, dir };
}

function drawCannon(c, color, label) {
  const { mx, my, dir } = barrelPose(c);
  ctx.save();
  ctx.translate(c.x, c.y);
  const wheel = ctx.createRadialGradient(-6, -8, 2, 0, 0, 18);
  wheel.addColorStop(0, '#8a6b3f');
  wheel.addColorStop(1, '#4d3520');
  ctx.fillStyle = wheel;
  ctx.beginPath();
  ctx.arc(0, 0, 15, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#33230f';
  ctx.beginPath();
  ctx.arc(0, 0, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = c.flash > 0 ? '#ffe9b0' : '#2a3a4a';
  ctx.lineWidth = 15;
  ctx.beginPath();
  ctx.moveTo(c.x, c.y - 27);
  ctx.lineTo(mx, my);
  ctx.stroke();
  if (c.flash > 0) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(c.x, c.y - 27);
    ctx.lineTo(mx, my);
    ctx.stroke();
  }
  ctx.fillStyle = '#22303f';
  ctx.beginPath();
  ctx.arc(c.x, c.y - 28, 13, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(c.x, c.y - 30, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(c.x + dir * 30, c.y - 52);
  ctx.lineTo(c.x + dir * 30, c.y - 80);
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(c.x + dir * 30, c.y - 80);
  ctx.lineTo(c.x + dir * 48, c.y - 74);
  ctx.lineTo(c.x + dir * 30, c.y - 68);
  ctx.closePath();
  ctx.fill();
  const barW = 92;
  const barX = c.x - barW / 2;
  const barY = c.y - 106;
  ctx.fillStyle = 'rgba(10, 18, 26, 0.75)';
  ctx.fillRect(barX - 2, barY - 2, barW + 4, 12);
  const hpRatio = Math.max(0, c.hp) / (c === state.enemy ? c.maxHp : 100);
  ctx.fillStyle = color;
  ctx.fillRect(barX, barY, barW * hpRatio, 8);
  ctx.fillStyle = '#dce9f3';
  ctx.font = '700 12px "Baloo 2", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(label, c.x, barY - 8);
}

function drawProjectile() {
  const p = state.projectile;
  if (!p) return;
  for (let i = 0; i < p.trail.length; i++) {
    const t = p.trail[i];
    ctx.globalAlpha = (i / p.trail.length) * 0.6;
    ctx.fillStyle = p.owner === 'you' ? '#ffe9b0' : '#ffb4a3';
    ctx.beginPath();
    ctx.arc(t.x, t.y, 2.4 + (i / p.trail.length) * 2.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#1a232c';
  ctx.beginPath();
  ctx.arc(p.x, p.y, 7.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = p.owner === 'you' ? '#8fd8ff' : '#ff9c88';
  ctx.beginPath();
  ctx.arc(p.x - 2, p.y - 2, 3, 0, Math.PI * 2);
  ctx.fill();
}

function drawPreview() {
  if (!state || state.status !== 'playing' || state.turn !== 'you' || state.projectile) return;
  const rad = (state.you.angle * Math.PI) / 180;
  const speed = state.you.power * 8.2;
  let x = state.you.x + Math.cos(rad) * 36;
  let y = state.you.y - 28 - Math.sin(rad) * 36;
  let vx = Math.cos(rad) * speed;
  let vy = -Math.sin(rad) * speed;
  const dt = 1 / 60;
  ctx.save();
  for (let i = 0; i < 260; i++) {
    vx += state.wind * WIND_ACCEL * dt;
    vy += GRAVITY * dt;
    x += vx * dt;
    y += vy * dt;
    if (i % 7 === 0) {
      const fade = 1 - i / 260;
      ctx.globalAlpha = 0.16 + fade * 0.5;
      ctx.fillStyle = '#ffe9b0';
      ctx.beginPath();
      ctx.arc(x, y, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
    if (y >= heightAt(x)) break;
    if (x < 0 || x > W) break;
  }
  ctx.restore();
}

function drawParticles() {
  for (const p of state.particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.max);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 3.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawFloats() {
  ctx.textAlign = 'center';
  for (const f of state.floats) {
    ctx.globalAlpha = Math.max(0, f.life / f.max);
    ctx.fillStyle = f.color || '#ffd166';
    ctx.font = '800 20px "Baloo 2", sans-serif';
    ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;
  ctx.textAlign = 'left';
}

function drawWind() {
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(220, 233, 243, 0.8)';
  ctx.font = '700 13px "Baloo 2", sans-serif';
  const abs = Math.abs(state.wind);
  const label = abs < 0.3 ? 'WIND: CALM' : 'WIND: ' + (state.wind > 0 ? '→' : '←') + ' ' + abs.toFixed(1);
  ctx.fillText(label, W / 2, 28);
  ctx.textAlign = 'left';
}

function drawTurnBanner() {
  if (state.status !== 'playing') return;
  const text = state.turn === 'you' ? 'YOUR TURN' : state.turn === 'enemy' ? 'ENEMY TURN' : '…';
  ctx.textAlign = 'center';
  ctx.fillStyle = state.turn === 'you' ? 'rgba(76, 201, 240, 0.9)' : 'rgba(255, 126, 103, 0.9)';
  ctx.font = '800 15px "Baloo 2", sans-serif';
  ctx.fillText(text, W / 2, 50);
  ctx.textAlign = 'left';
}

window.__cannonDuel = {
  get state() { return state; },
  init,
  firePlayer,
  cpuFire,
  explode,
  step: (dt) => stepProjectile(dt),
  simulateLanding
};

initGameFrame({
  title: 'Cannon Duel',
  emoji: '💥',
  difficulties: [
    { value: 'easy', label: 'Easy', default: true },
    { value: 'medium', label: 'Medium' },
    { value: 'hard', label: 'Hard' }
  ],
  onRestart: () => init(state ? state.diff : 'easy'),
  onDifficulty: (d) => init(d)
});

init('easy');
