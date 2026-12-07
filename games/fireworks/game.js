'use strict';
/* =========================================================
   Fireworks — tap the night sky, launch rockets, build combos
   ========================================================= */

const W = 900;
const H = 560;
const BEST_KEY = 'best-fireworks';
const GROUND_Y = H - 34;

const DIFFS = {
  easy:   { time: 45, mult: 1,    stars: [400, 800, 1200],  label: 'Easy · 45s' },
  medium: { time: 40, mult: 1.25, stars: [500, 1000, 1500], label: 'Medium · 40s' },
  hard:   { time: 35, mult: 1.5,  stars: [600, 1200, 1800], label: 'Hard · 35s' }
};

const PALETTES = [
  ['#ff5d73', '#ffb3c1', '#ffd166'],
  ['#ffd166', '#ff9f45', '#fff3b0'],
  ['#5ee7ff', '#7cf0c1', '#b6f7ff'],
  ['#b28dff', '#ff8df5', '#ffd1fb'],
  ['#8dff9e', '#d4ff8d', '#f4ffb0'],
  ['#ff7b54', '#ffb26b', '#ffe29a'],
  ['#7db8ff', '#9fe0ff', '#e0f3ff']
];

const BURST_TYPES = ['peony', 'peony', 'ring', 'willow', 'double', 'crackle'];

let state = null;
let ctx = null;
let rafId = 0;
let lastTs = 0;
let lastDiff = 'easy';
let uiWired = false;

/* ---------- Utilities ---------- */
function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function now() {
  return performance.now() / 1000;
}

function starField() {
  const stars = [];
  for (let i = 0; i < 80; i++) {
    stars.push({
      x: randInt(0, W),
      y: randInt(0, Math.round(H * 0.62)),
      r: randInt(1, 2) * 0.9 + Math.random() * 0.5,
      phase: Math.random() * Math.PI * 2,
      speed: 0.6 + Math.random() * 1.6
    });
  }
  return stars;
}

function buildSkyline() {
  const buildings = [];
  let x = -10;
  while (x < W + 20) {
    const w = randInt(34, 76);
    const h = randInt(46, 150);
    const windows = [];
    const rows = Math.max(1, Math.floor((h - 14) / 15));
    const cols = Math.max(1, Math.floor((w - 12) / 13));
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (Math.random() < 0.24) {
          windows.push({
            x: 7 + c * 13,
            y: 9 + r * 15,
            lit: Math.random() < 0.6
          });
        }
      }
    }
    buildings.push({ x: x, w: w, h: h, windows: windows });
    x += w + randInt(2, 12);
  }
  return buildings;
}

function loadBest() {
  const raw = localStorage.getItem(BEST_KEY);
  const value = raw === null ? null : parseInt(raw, 10);
  return Number.isFinite(value) ? value : null;
}

/* ---------- HUD ---------- */
function updateHud() {
  const t = Math.max(0, Math.ceil(state.time));
  $('#timer').textContent = Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
  $('#score').textContent = state.score;
  $('#best').textContent = state.best === null ? '—' : state.best + ' pts';
}

function showCombo(text, big) {
  const el = $('#combo-pop');
  el.textContent = text;
  el.className = 'combo-pop' + (big ? ' big' : '');
  el.classList.remove('pop');
  void el.offsetWidth;
  el.classList.add('pop');
}

/* ---------- Launching & explosions ---------- */
function launchAt(px, py) {
  if (!state || state.status !== 'playing') return null;
  const startX = clamp(px + randInt(-36, 36), 60, W - 60);
  const targetX = clamp(px, 70, W - 70);
  const targetY = clamp(py, 64, H - 200);
  const flight = 0.55 + Math.abs(GROUND_Y - targetY) / 1500 + Math.random() * 0.12;
  const rocket = {
    x: startX,
    y: GROUND_Y,
    vx: (targetX - startX) / flight,
    vy: (targetY - GROUND_Y) / flight,
    fuse: flight,
    trailTimer: 0,
    palette: pick(PALETTES)
  };
  state.rockets.push(rocket);
  state.launched += 1;
  return rocket;
}

function randomLaunch() {
  launchAt(randInt(120, W - 120), randInt(100, Math.round(H * 0.58)));
}

function addParticle(p) {
  if (state.particles.length < 900) state.particles.push(p);
}

function explode(x, y, palette) {
  const type = pick(BURST_TYPES);
  const count = type === 'ring' ? 50 : type === 'willow' ? 38 : 62;
  const baseLife = 1.15 + Math.random() * 0.5;

  addParticle({
    x: x,
    y: y,
    vx: 0,
    vy: 0,
    life: 0.5,
    maxLife: 0.5,
    size: 66 + Math.random() * 26,
    color: palette[0],
    gravity: 0,
    drag: 0.9,
    twinkle: false,
    spark: false,
    glow: true
  });

  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 * i) / count + Math.random() * 0.12;
    let speed;
    if (type === 'ring') speed = 150 + Math.random() * 8;
    else if (type === 'willow') speed = 70 + Math.random() * 90;
    else speed = 24 + Math.sqrt(Math.random()) * 195;
    let a = angle;
    if (type === 'willow') a = -Math.PI / 2 + (Math.random() - 0.5) * 1.9;
    addParticle({
      x: x,
      y: y,
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed,
      life: baseLife * (0.75 + Math.random() * 0.6),
      maxLife: baseLife,
      size: 2.1 + Math.random() * 2.1,
      color: palette[i % palette.length],
      gravity: type === 'willow' ? 95 : 58,
      drag: type === 'ring' ? 0.972 : 0.985,
      twinkle: Math.random() < 0.35,
      spark: false
    });
  }

  if (type === 'double') {
    for (let i = 0; i < 26; i++) {
      const a = (Math.PI * 2 * i) / 26;
      addParticle({
        x: x,
        y: y,
        vx: Math.cos(a) * (44 + Math.random() * 30),
        vy: Math.sin(a) * (44 + Math.random() * 30),
        life: 0.9 + Math.random() * 0.4,
        maxLife: 1.3,
        size: 1.4 + Math.random() * 1.2,
        color: '#ffffff',
        gravity: 34,
        drag: 0.97,
        twinkle: true,
        spark: true
      });
    }
  }

  if (type === 'crackle') {
    for (let i = 0; i < 22; i++) {
      addParticle({
        x: x + (Math.random() - 0.5) * 40,
        y: y + (Math.random() - 0.5) * 40,
        vx: (Math.random() - 0.5) * 120,
        vy: (Math.random() - 0.5) * 120,
        life: 0.45 + Math.random() * 0.4,
        maxLife: 0.85,
        size: 1.1 + Math.random(),
        color: '#fff6c9',
        gravity: 20,
        drag: 0.94,
        twinkle: true,
        spark: true
      });
    }
  }

  state.flash = Math.max(state.flash, 0.16 + Math.random() * 0.12);
  registerBurst(x, y);
}

function registerBurst(x, y) {
  const t = now();
  if (t - state.lastBurstAt < 1.15) state.combo = Math.min(6, state.combo + 1);
  else state.combo = 1;
  state.lastBurstAt = t;
  state.bursts += 1;
  const altitude = 1 - clamp(y / (H - 200), 0, 1);
  const points = Math.round((20 + altitude * 30) * state.combo * state.cfg.mult);
  state.score += points;
  if (state.combo > 1) showCombo('COMBO ×' + state.combo + '   +' + points, true);
  else showCombo('+' + points, false);
  updateHud();
}

/* ---------- Update ---------- */
function update(dt) {
  if (!state) return;
  if (state.status === 'playing' || state.status === 'finale') {
    state.time = Math.max(0, state.time - dt);
    if (state.time <= 0 && state.status === 'playing') beginFinale();
  }

  // Stars twinkle phase
  state.twinkle += dt;

  // Rockets
  for (let i = state.rockets.length - 1; i >= 0; i--) {
    const r = state.rockets[i];
    r.fuse -= dt;
    r.x += r.vx * dt;
    r.y += r.vy * dt;
    r.trailTimer -= dt;
    if (r.trailTimer <= 0) {
      r.trailTimer = 0.014;
      addParticle({
        x: r.x + (Math.random() - 0.5) * 3,
        y: r.y,
        vx: -r.vx * 0.08,
        vy: 26 + Math.random() * 22,
        life: 0.35 + Math.random() * 0.25,
        maxLife: 0.6,
        size: 1.1 + Math.random() * 1.2,
        color: '#ffd27a',
        gravity: 10,
        drag: 0.96,
        twinkle: true,
        spark: true
      });
    }
    if (r.fuse <= 0 || r.y <= 66) {
      explode(r.x, Math.max(66, r.y), r.palette);
      state.rockets.splice(i, 1);
    }
  }

  // Finale launches
  if (state.status === 'finale') {
    state.finaleElapsed += dt;
    state.finaleTimer -= dt;
    if (state.finaleTimer <= 0 && state.finaleLaunches < 8) {
      state.finaleLaunches += 1;
      state.finaleTimer = 0.3;
      launchAt(randInt(110, W - 110), randInt(90, Math.round(H * 0.5)));
    }
    if (state.finaleElapsed > 4.2) finishGame();
  }

  // Particles
  for (let i = state.particles.length - 1; i >= 0; i--) {
    const p = state.particles[i];
    p.life -= dt;
    if (p.life <= 0) {
      state.particles.splice(i, 1);
      continue;
    }
    p.px = p.x;
    p.py = p.y;
    p.vx *= Math.pow(p.drag, dt * 60);
    p.vy = p.vy * Math.pow(p.drag, dt * 60) + p.gravity * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }

  state.flash = Math.max(0, state.flash - dt * 1.9);
  updateTimerIfChanged();
}

let lastTimerText = '';
function updateTimerIfChanged() {
  const t = Math.max(0, Math.ceil(state.time));
  const text = Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
  if (text !== lastTimerText) {
    lastTimerText = text;
    $('#timer').textContent = text;
  }
}

function beginFinale() {
  state.status = 'finale';
  state.finaleElapsed = 0;
  state.finaleTimer = 0;
  state.finaleLaunches = 0;
  showCombo('🎆 GRAND FINALE! 🎆', true);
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
  const thresholds = state.cfg.stars;
  let stars = 1;
  if (state.score >= thresholds[2]) stars = 3;
  else if (state.score >= thresholds[1]) stars = 2;
  else if (state.score < thresholds[0]) stars = 0;
  const starText = '⭐'.repeat(stars) + '☆'.repeat(3 - stars);
  let title = '🎆 What a Show!';
  if (stars === 3) title = '🏆 Pyrotechnic Legend!';
  else if (stars === 2) title = '🎇 Spectacular Show!';
  else if (stars === 0) title = '🌙 Nice Warm-Up!';
  if (stars >= 2) burstConfetti();
  showCombo(starText, true);
  showModal(title, 'You fired ' + state.bursts + ' fireworks and scored ' + state.score + ' points — ' + starText + (isBest ? ' New best score!' : ' Best: ' + state.best + ' points.'));
}

/* ---------- Drawing ---------- */
function drawBackground() {
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#040a1e');
  sky.addColorStop(0.45, '#0d1c3d');
  sky.addColorStop(0.78, '#241a44');
  sky.addColorStop(1, '#3a2350');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  // Moon
  const moonX = W - 150;
  const moonY = 86;
  const glow = ctx.createRadialGradient(moonX, moonY, 12, moonX, moonY, 90);
  glow.addColorStop(0, 'rgba(255, 247, 214, .5)');
  glow.addColorStop(1, 'rgba(255, 247, 214, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(moonX, moonY, 90, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff5cf';
  ctx.beginPath();
  ctx.arc(moonX, moonY, 26, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(220, 205, 160, .55)';
  ctx.beginPath();
  ctx.arc(moonX - 7, moonY - 5, 5, 0, Math.PI * 2);
  ctx.arc(moonX + 8, moonY + 7, 3.4, 0, Math.PI * 2);
  ctx.fill();

  // Stars
  const tw = state.twinkle;
  ctx.fillStyle = '#ffffff';
  state.stars.forEach((s) => {
    const alpha = 0.35 + 0.45 * Math.abs(Math.sin(tw * s.speed + s.phase));
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.globalAlpha = 1;
}

function drawSkyline() {
  const baseY = GROUND_Y + 15;
  const horizon = ctx.createLinearGradient(0, H - 260, 0, GROUND_Y);
  horizon.addColorStop(0, 'rgba(120, 80, 190, 0)');
  horizon.addColorStop(0.6, 'rgba(150, 90, 200, .16)');
  horizon.addColorStop(1, 'rgba(255, 130, 170, .2)');
  ctx.fillStyle = horizon;
  ctx.fillRect(0, H - 260, W, GROUND_Y - (H - 260));
  state.skyline.forEach((b) => {
    ctx.fillStyle = '#0a1228';
    ctx.fillRect(b.x, baseY - b.h, b.w, b.h + 20);
    ctx.fillStyle = 'rgba(120, 170, 255, .16)';
    ctx.fillRect(b.x, baseY - b.h, b.w, 3);
    b.windows.forEach((win) => {
      ctx.fillStyle = win.lit ? 'rgba(255, 220, 140, .7)' : 'rgba(120, 160, 230, .14)';
      ctx.fillRect(b.x + win.x, baseY - b.h + win.y, 4, 6);
    });
  });

  // Water
  const water = ctx.createLinearGradient(0, GROUND_Y, 0, H);
  water.addColorStop(0, 'rgba(38, 34, 74, .95)');
  water.addColorStop(1, '#0a0e24');
  ctx.fillStyle = water;
  ctx.fillRect(0, GROUND_Y, W, H - GROUND_Y);
  ctx.strokeStyle = 'rgba(160, 190, 255, .18)';
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 9; i++) {
    const y = GROUND_Y + 7 + i * 3;
    const offset = (Math.sin(state.twinkle * 0.8 + i) * 30);
    ctx.beginPath();
    ctx.moveTo((i * 110 + offset + 900) % 900, y);
    ctx.lineTo((i * 110 + offset + 900) % 900 + 46, y);
    ctx.stroke();
  }
}

function drawParticles() {
  ctx.globalCompositeOperation = 'lighter';
  state.particles.forEach((p) => {
    const lifeRatio = clamp(p.life / p.maxLife, 0, 1);
    if (p.glow) {
      const g = ctx.createRadialGradient(p.x, p.y, 2, p.x, p.y, p.size * (1.4 - lifeRatio * 0.5));
      g.addColorStop(0, 'rgba(255, 250, 230, ' + (lifeRatio * 0.75).toFixed(3) + ')');
      g.addColorStop(0.45, 'rgba(255, 230, 180, ' + (lifeRatio * 0.3).toFixed(3) + ')');
      g.addColorStop(1, 'rgba(255, 220, 160, 0)');
      ctx.globalAlpha = 1;
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (1.4 - lifeRatio * 0.5), 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    let alpha = lifeRatio;
    if (p.twinkle) alpha *= 0.55 + 0.45 * Math.abs(Math.sin(state.twinkle * 22 + p.x * 0.01));
    ctx.globalAlpha = clamp(alpha, 0, 1);
    ctx.strokeStyle = p.color;
    ctx.fillStyle = p.color;
    const radius = Math.max(0.4, p.size * (0.45 + lifeRatio * 0.55));
    if (p.px !== undefined && (Math.abs(p.x - p.px) + Math.abs(p.y - p.py)) > 1.2) {
      ctx.lineWidth = radius * 1.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(p.px, p.py);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
  });
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

function drawRockets() {
  state.rockets.forEach((r) => {
    ctx.strokeStyle = 'rgba(255, 210, 122, .8)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(r.x - r.vx * 0.02, r.y - r.vy * 0.02);
    ctx.lineTo(r.x, r.y);
    ctx.stroke();
    ctx.fillStyle = '#fff0c2';
    ctx.beginPath();
    ctx.arc(r.x, r.y, 2.6, 0, Math.PI * 2);
    ctx.fill();
  });
}

function draw() {
  if (!ctx || !state) return;
  drawBackground();
  drawSkyline();
  drawParticles();
  drawRockets();
  if (state.flash > 0) {
    ctx.fillStyle = 'rgba(255, 245, 220, ' + state.flash.toFixed(3) + ')';
    ctx.fillRect(0, 0, W, H);
  }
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
  lastTimerText = '';
  state = {
    diff: key,
    cfg: cfg,
    time: cfg.time,
    score: 0,
    best: loadBest(),
    status: 'playing',
    launched: 0,
    bursts: 0,
    combo: 0,
    lastBurstAt: -10,
    particles: [],
    rockets: [],
    flash: 0,
    twinkle: Math.random() * 10,
    finaleElapsed: 0,
    finaleTimer: 0,
    finaleLaunches: 0,
    stars: starField(),
    skyline: buildSkyline()
  };
  ctx = $('#canvas').getContext('2d');
  updateHud();
  showCombo('Tap the sky to launch! 🎆', false);
  draw();
  lastTs = performance.now();
  rafId = requestAnimationFrame(loop);
}

function wireEvents() {
  const canvas = $('#canvas');
  canvas.addEventListener('pointerdown', (event) => {
    if (!state || state.status !== 'playing') return;
    const rect = canvas.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * W;
    const y = ((event.clientY - rect.top) / rect.height) * H;
    launchAt(x, y);
  });
  $('#launch-btn').addEventListener('click', () => {
    if (state && state.status === 'playing') randomLaunch();
  });
  document.addEventListener('keydown', (event) => {
    if (event.code === 'Space' || event.key === 'Enter') {
      if (document.activeElement && document.activeElement.tagName === 'BUTTON') return;
      event.preventDefault();
      if (state && state.status === 'playing') randomLaunch();
    }
  });
}

initGameFrame({
  title: 'Fireworks',
  emoji: '🎆',
  difficulties: [
    { value: 'easy', label: 'Easy · 45s' },
    { value: 'medium', label: 'Medium · 40s' },
    { value: 'hard', label: 'Hard · 35s' }
  ],
  onDifficulty: function (d) { init(d); },
  onRestart: init
});

window.addEventListener('resize', () => { if (state) draw(); });
wireEvents();
init('easy');
