'use strict';

/* ============================================================
   Missile Defense — click the sky, blow up the incoming missiles
   ============================================================ */

const W = 720;
const H = 520;
const GROUND = 470;
const BEST_KEY = 'best-missile-defense';

const BLAST_GAP = 0.18;

const DIFFS = {
  easy:   { speed: 108, spawn: 1.65, blast: 88, waveStep: 8,  label: 'Easy' },
  medium: { speed: 142, spawn: 1.22, blast: 72, waveStep: 10, label: 'Medium' },
  hard:   { speed: 180, spawn: 0.92, blast: 58, waveStep: 12, label: 'Hard' }
};

const BUILDING_COLORS = ['#33505e', '#3d6273', '#2b4653', '#456b7d', '#33505e', '#3d6273'];

const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');

let state = null;
let hudEls = {};
let rafId = 0;
let lastT = 0;

function byId(id) { return document.getElementById(id); }

function readBest() {
  const raw = localStorage.getItem(BEST_KEY);
  return raw === null ? 0 : Number(raw) || 0;
}

function saveBest() {
  if (state.best > readBest()) localStorage.setItem(BEST_KEY, String(state.best));
}

function makeStars() {
  const s = [];
  for (let i = 0; i < 70; i++) {
    s.push({ x: Math.random() * W, y: Math.random() * (GROUND - 40), r: 0.6 + Math.random() * 1.8, p: Math.random() * 6.28 });
  }
  return s;
}

function makeBuildings() {
  const list = [];
  const width = 74;
  for (let i = 0; i < 6; i++) {
    const h = 58 + ((i * 37 + 23) % 3) * 22;
    list.push({
      x: 46 + i * 110,
      w: width,
      h,
      color: BUILDING_COLORS[i],
      alive: true,
      shake: 0,
      seed: i * 7 + 3
    });
  }
  return list;
}

function batteryFor(x) {
  const xs = [110, 360, 610];
  let best = xs[0];
  for (const bx of xs) if (Math.abs(bx - x) < Math.abs(best - x)) best = bx;
  return best;
}

/* ---------- spawn / effects ---------- */

function spawnMissile() {
  const alive = state.buildings.filter(b => b.alive);
  const target = alive.length ? alive[Math.floor(Math.random() * alive.length)] : null;
  const x = 40 + Math.random() * (W - 80);
  const tx = target ? target.x + target.w / 2 : 360;
  const ty = target ? GROUND - target.h : GROUND;
  const dx = tx - x;
  const dy = ty - 10;
  const len = Math.hypot(dx, dy) || 1;
  const speed = state.cfg.speed + state.wave * 9;
  state.missiles.push({
    x, y: -14,
    vx: (dx / len) * speed,
    vy: (dy / len) * speed,
    tx, ty, spin: Math.random() * 6.28
  });
}

function explode(x, y, radius) {
  state.explosions.push({ x, y, r: 6, maxR: radius, life: 0.55, maxLife: 0.55 });
}

function addBurst(x, y, color, n) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = 60 + Math.random() * 220;
    state.particles.push({
      x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
      r: 1.5 + Math.random() * 3.5, color, life: 0.5 + Math.random() * 0.6, maxLife: 1.1
    });
  }
}

function updateParticles(dt) {
  for (const p of state.particles) {
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 260 * dt;
  }
  state.particles = state.particles.filter(p => p.life > 0);
}

/* ---------- input ---------- */

function defend(x, y) {
  if (!state || state.status !== 'playing') return;
  if (state.cooldown > 0) return;
  if (y > GROUND - 48) y = GROUND - 48;
  if (y < 36) y = 36;
  state.cooldown = BLAST_GAP;
  const fromX = batteryFor(x);
  state.interceptors.push({
    x: fromX, y: GROUND - 24, tx: x, ty: y, speed: 820,
    trail: []
  });
}

/* ---------- update ---------- */

function update(dt) {
  if (dt > 0.05) dt = 0.05;
  state.time += dt;
  state.hudT = (state.hudT || 0) + dt;
  if (state.hudT > 0.25) { state.hudT = 0; updateStats(); }
  if (state.cooldown > 0) state.cooldown -= dt;
  if (state.flashT > 0) state.flashT -= dt;
  updateParticles(dt);

  if (state.status !== 'playing') return;

  // spawning
  state.spawnTimer -= dt;
  if (state.spawnTimer <= 0) {
    state.spawnTimer = Math.max(0.42, state.cfg.spawn - state.wave * 0.055);
    spawnMissile();
    state.spawned++;
    if (state.spawned % state.cfg.waveStep === 0) {
      state.wave++;
      state.flashText = 'WAVE ' + state.wave;
      state.flashT = 1.5;
      state.message = 'Wave ' + state.wave + ' incoming!';
      state.messageT = 2;
      burstConfetti(18);
    }
  }

  // missiles
  for (const m of state.missiles) {
    m.x += m.vx * dt;
    m.y += m.vy * dt;
    m.spin += dt * 3;

    // building hit
    for (const b of state.buildings) {
      if (!b.alive) continue;
      if (m.y > GROUND - b.h - 6 && m.y < GROUND + 4 &&
          m.x > b.x && m.x < b.x + b.w) {
        m.dead = true;
        b.alive = false;
        b.shake = 0.6;
        explode(m.x, GROUND - b.h / 2, 46);
        addBurst(m.x, GROUND - b.h / 2, '#ff8a6b', 16);
        state.message = 'City block hit!';
        state.messageT = 1.8;
        if (!state.buildings.some(bb => bb.alive)) gameOver();
        break;
      }
    }
    if (m.dead) continue;
    if (m.y > GROUND || m.x < -30 || m.x > W + 30) m.dead = true;
  }
  state.missiles = state.missiles.filter(m => !m.dead);

  // interceptors
  for (const it of state.interceptors) {
    const dx = it.tx - it.x;
    const dy = it.ty - it.y;
    const dist = Math.hypot(dx, dy) || 1;
    const step = it.speed * dt;
    it.trail.push({ x: it.x, y: it.y });
    if (it.trail.length > 12) it.trail.shift();
    if (dist <= step) {
      it.x = it.tx;
      it.y = it.ty;
      it.dead = true;
      detonate(it.tx, it.ty);
    } else {
      it.x += (dx / dist) * step;
      it.y += (dy / dist) * step;
    }
    if (it.y < 20) it.y = 20;
  }
  state.interceptors = state.interceptors.filter(it => !it.dead);

  // explosions kill missiles (also chained kills by re-checking every frame)
  for (const ex of state.explosions) {
    ex.life -= dt;
    ex.r = ex.maxR * Math.min(1, (1 - ex.life / ex.maxLife) * 2.4 + 0.25);
    if (ex.life > 0) {
      for (const m of state.missiles) {
        if (m.dead) continue;
        if (Math.hypot(m.x - ex.x, m.y - ex.y) < ex.maxR) {
          m.dead = true;
          state.score += 25;
          addBurst(m.x, m.y, '#ffd166', 9);
        }
      }
    }
  }
  state.explosions = state.explosions.filter(ex => ex.life > 0);

  // shake decay
  for (const b of state.buildings) if (b.shake > 0) b.shake -= dt;
}

function detonate(x, y) {
  explode(x, y, state.cfg.blast);
  state.score += 10; // interceptor itself is cheap, missiles are the points
}

function gameOver() {
  state.status = 'over';
  state.best = Math.max(state.best, state.score);
  saveBest();
  state.flashText = 'CITY LOST';
  state.flashT = 2.5;
  setTimeout(() => {
    showModal('💥 City Lost!',
      'You scored ' + state.score + ' points and reached wave ' + state.wave + '. Best: ' + state.best + '.',
      'Try Again', () => init(state.diff));
  }, 700);
}

/* ---------- draw ---------- */

function roundRect(c, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  c.beginPath();
  c.moveTo(x + rad, y);
  c.arcTo(x + w, y, x + w, y + h, rad);
  c.arcTo(x + w, y + h, x, y + h, rad);
  c.arcTo(x, y + h, x, y, rad);
  c.arcTo(x, y, x + w, y, rad);
  c.closePath();
}

function drawSky(t) {
  const g = ctx.createLinearGradient(0, 0, 0, GROUND);
  g.addColorStop(0, '#0d1b2a');
  g.addColorStop(0.6, '#1b3a5c');
  g.addColorStop(1, '#28536f');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, GROUND);

  for (const s of state.stars) {
    const a = 0.3 + 0.7 * Math.abs(Math.sin(t * 1.4 + s.p));
    ctx.globalAlpha = a;
    ctx.fillStyle = '#dcefff';
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // moon
  const mx = 600;
  const my = 84;
  const mg = ctx.createRadialGradient(mx, my, 6, mx, my, 60);
  mg.addColorStop(0, 'rgba(255,244,186,.9)');
  mg.addColorStop(0.4, 'rgba(255,244,186,.22)');
  mg.addColorStop(1, 'rgba(255,244,186,0)');
  ctx.fillStyle = mg;
  ctx.beginPath();
  ctx.arc(mx, my, 60, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff4ba';
  ctx.beginPath();
  ctx.arc(mx, my, 22, 0, Math.PI * 2);
  ctx.fill();

  // distant hills
  ctx.fillStyle = 'rgba(13,27,42,.55)';
  ctx.beginPath();
  ctx.moveTo(0, GROUND);
  for (let x = 0; x <= W; x += 40) {
    ctx.lineTo(x, GROUND - 30 - Math.sin(x / 90) * 22 - Math.sin(x / 37) * 8);
  }
  ctx.lineTo(W, GROUND);
  ctx.closePath();
  ctx.fill();
}

function drawBuilding(b) {
  const shake = b.shake > 0 ? Math.sin(b.shake * 60) * 3 : 0;
  const x = b.x + shake;
  const y = GROUND - b.h;
  if (b.alive) {
    ctx.fillStyle = b.color;
    roundRect(ctx, x, y, b.w, b.h, 4);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.08)';
    ctx.fillRect(x + 4, y + 4, b.w - 8, 4);
    // windows
    for (let wy = y + 12; wy < GROUND - 8; wy += 14) {
      for (let wx = x + 9; wx < x + b.w - 10; wx += 16) {
        const lit = ((wx * 7 + wy * 3 + b.seed * 11) % 5) !== 0;
        ctx.fillStyle = lit ? '#ffd166' : 'rgba(15,35,51,.55)';
        ctx.fillRect(wx, wy, 6, 7);
      }
    }
    // roof
    ctx.fillStyle = '#24404d';
    ctx.fillRect(x - 3, y - 4, b.w + 6, 5);
  } else {
    ctx.fillStyle = '#1d323d';
    ctx.beginPath();
    ctx.moveTo(x, GROUND);
    ctx.lineTo(x + 4, y + b.h * 0.45);
    ctx.lineTo(x + b.w * 0.3, y + b.h * 0.6);
    ctx.lineTo(x + b.w * 0.55, y + b.h * 0.3);
    ctx.lineTo(x + b.w - 6, y + b.h * 0.5);
    ctx.lineTo(x + b.w, GROUND);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,138,107,.25)';
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(x + 14 + i * 22, y + b.h * 0.4 - (state.time * 18 + i * 9) % 30, 4 + (i % 2) * 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawGround() {
  ctx.fillStyle = '#14322c';
  ctx.fillRect(0, GROUND, W, H - GROUND);
  ctx.fillStyle = '#1d463c';
  ctx.fillRect(0, GROUND, W, 8);
  // battery pads
  for (const bx of [110, 360, 610]) {
    ctx.fillStyle = '#24404d';
    roundRect(ctx, bx - 26, GROUND - 22, 52, 22, 6);
    ctx.fill();
    ctx.fillStyle = '#7cf6d8';
    ctx.beginPath();
    ctx.arc(bx, GROUND - 16, 5, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawMissile(m) {
  const trailLen = 26;
  const g = ctx.createLinearGradient(m.x, m.y, m.x - m.vx * 0.04, m.y - m.vy * 0.04);
  g.addColorStop(0, 'rgba(255,138,107,.85)');
  g.addColorStop(1, 'rgba(255,138,107,0)');
  ctx.strokeStyle = g;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(m.x, m.y);
  ctx.lineTo(m.x - m.vx * 0.06, m.y - m.vy * 0.06);
  ctx.stroke();

  ctx.save();
  ctx.translate(m.x, m.y);
  ctx.rotate(Math.atan2(m.vy, m.vx) + Math.PI / 2);
  ctx.fillStyle = '#ff8a6b';
  ctx.beginPath();
  ctx.moveTo(0, -9);
  ctx.lineTo(5, 6);
  ctx.lineTo(0, 3);
  ctx.lineTo(-5, 6);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ffe9a8';
  ctx.beginPath();
  ctx.arc(0, -2, 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawInterceptors() {
  for (const it of state.interceptors) {
    ctx.strokeStyle = 'rgba(124,246,216,.75)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    it.trail.forEach((p, i) => { if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y); });
    ctx.lineTo(it.x, it.y);
    ctx.stroke();
    ctx.fillStyle = '#e8fffb';
    ctx.beginPath();
    ctx.arc(it.x, it.y, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(124,246,216,.55)';
    ctx.beginPath();
    ctx.arc(it.x, it.y, 8, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawExplosions() {
  for (const ex of state.explosions) {
    const a = Math.max(0, ex.life / ex.maxLife);
    ctx.globalAlpha = a;
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(ex.x, ex.y, ex.r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#ff8a6b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(ex.x, ex.y, ex.r * 0.65, 0, Math.PI * 2);
    ctx.stroke();
    const g = ctx.createRadialGradient(ex.x, ex.y, 2, ex.x, ex.y, ex.maxR);
    g.addColorStop(0, 'rgba(255,244,186,.55)');
    g.addColorStop(0.6, 'rgba(255,138,107,.25)');
    g.addColorStop(1, 'rgba(255,138,107,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(ex.x, ex.y, ex.maxR, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawParticles() {
  for (const p of state.particles) {
    const a = Math.max(0, p.life / p.maxLife);
    ctx.globalAlpha = a;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawCrosshair() {
  const p = state.pointer;
  if (!p) return;
  ctx.strokeStyle = 'rgba(124,246,216,.65)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(p.x, p.y, state.cfg.blast * (state.cooldown > 0 ? 0.75 : 1), 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(p.x - 13, p.y); ctx.lineTo(p.x - 5, p.y);
  ctx.moveTo(p.x + 5, p.y); ctx.lineTo(p.x + 13, p.y);
  ctx.moveTo(p.x, p.y - 13); ctx.lineTo(p.x, p.y - 5);
  ctx.moveTo(p.x, p.y + 5); ctx.lineTo(p.x, p.y + 13);
  ctx.stroke();
}

function drawFlash() {
  if (state.flashT <= 0) return;
  const a = Math.min(1, state.flashT * 2);
  ctx.save();
  ctx.globalAlpha = a;
  ctx.textAlign = 'center';
  ctx.font = '800 46px "Baloo 2", cursive';
  ctx.lineWidth = 8;
  ctx.strokeStyle = 'rgba(13,27,42,.7)';
  ctx.fillStyle = '#ffd166';
  ctx.strokeText(state.flashText, W / 2, 120);
  ctx.fillText(state.flashText, W / 2, 120);
  ctx.restore();
}

function draw() {
  drawSky(state.time);
  drawGround();
  for (const b of state.buildings) drawBuilding(b);
  for (const m of state.missiles) drawMissile(m);
  drawInterceptors();
  drawExplosions();
  drawParticles();
  drawCrosshair();
  drawFlash();
}

function loop(now) {
  if (!state) return;
  if (!lastT) lastT = now;
  const dt = (now - lastT) / 1000;
  lastT = now;
  update(dt);
  draw();
  rafId = requestAnimationFrame(loop);
}

/* ---------- lifecycle ---------- */

function init(diff) {
  const cfg = DIFFS[diff] || DIFFS.medium;
  state = {
    diff: Object.keys(DIFFS).includes(diff) ? diff : 'medium',
    cfg,
    status: 'playing',
    score: 0,
    wave: 1,
    best: readBest(),
    buildings: makeBuildings(),
    missiles: [],
    interceptors: [],
    explosions: [],
    particles: [],
    stars: makeStars(),
    spawnTimer: 0.7,
    spawned: 0,
    cooldown: 0,
    time: 0,
    pointer: null,
    message: 'Blow up the missiles!',
    messageT: 2.2,
    flashText: '',
    flashT: 0
  };
  updateStats();
  bindInput();
  setTimeout(() => runLoop(), 30);
}

function updateStats() {
  if (!state) return;
  if (!hudEls.score) {
    hudEls.score = byId('score');
    hudEls.wave = byId('wave');
    hudEls.cities = byId('cities');
    hudEls.best = byId('best');
    if (!hudEls.score) return;
  }
  hudEls.score.textContent = String(state.score);
  hudEls.wave.textContent = String(state.wave);
  hudEls.cities.textContent = String(state.buildings.filter(b => b.alive).length);
  hudEls.best.textContent = state.best > 0 || state.score > 0 ? String(Math.max(state.best, state.score)) : '—';
  const msg = byId('message');
  if (msg) msg.textContent = state.messageT > 0 ? state.message : 'Click the sky to launch interceptors.';
}

function bindInput() {
  if (canvas._defenseBound) return;
  canvas._defenseBound = true;

  const toLocal = (e) => {
    const rect = canvas.getBoundingClientRect();
    const scaleX = W / (rect.width || W);
    const scaleY = H / (rect.height || H);
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY
    };
  };

  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const p = toLocal(e);
    state.pointer = p;
    defend(p.x, p.y);
  });
  canvas.addEventListener('pointermove', (e) => {
    state.pointer = toLocal(e);
  });
  canvas.addEventListener('pointerleave', () => { state.pointer = null; });
}

function runLoop() {
  if (rafId) cancelAnimationFrame(rafId);
  lastT = 0;
  rafId = requestAnimationFrame(loop);
}

/* ---------- start ---------- */

initGameFrame({
  title: 'Missile Defense',
  emoji: '🛡️',
  difficulties: [
    { value: 'easy', label: 'Easy' },
    { value: 'medium', label: 'Medium' },
    { value: 'hard', label: 'Hard' }
  ],
  defaultDifficulty: 'medium',
  onDifficulty: (value) => init(value),
  onRestart: () => init(state ? state.diff : 'medium')
});

init('medium');
