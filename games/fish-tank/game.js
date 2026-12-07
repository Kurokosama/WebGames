'use strict';
/* Fish Tank — feed hungry fish before the round timer runs out */

const BEST_KEY = 'best-fish-tank';
const W = 900, H = 470;
const SAND_Y = H - 70;
const MAX_PELLETS = 6;
const PELLET_COOLDOWN = 140; // ms

const DIFFS = {
  easy:   { rounds: 3, fishStart: 3, fishAdd: 1, meals: 2, time: 60, mult: 1.0 },
  medium: { rounds: 4, fishStart: 3, fishAdd: 1, meals: 3, time: 55, mult: 1.1 },
  hard:   { rounds: 5, fishStart: 4, fishAdd: 1, meals: 3, time: 50, mult: 1.2 },
};

const FISH_COLORS = ['#ff7a59', '#ffb020', '#3ddc97', '#3aa0ff', '#e879d8', '#f2f2f2', '#ff5d73', '#7d6bff'];

const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');
const startBtn = document.getElementById('start-btn');
const scoreEl = document.getElementById('score');
const roundEl = document.getElementById('round');
const fedEl = document.getElementById('fed');
const timeEl = document.getElementById('time');
const bestEl = document.getElementById('best');
const hintEl = document.getElementById('hint');

const state = {
  status: 'idle', // idle | running | roundClear | over
  difficulty: 'easy',
  cfg: DIFFS.easy,
  round: 1,
  score: 0,
  best: readBest(),
  fish: [],
  pellets: [],
  mealsTotal: 0,
  mealsDone: 0,
  timeLeft: 60,
  lastDrop: 0,
  roundTimer: null,
  raf: null,
  lastTs: 0,
  bubbles: [],
  splashes: [],
  sparks: [],
  fishId: 0,
};

function readBest() {
  try { return Number(localStorage.getItem(BEST_KEY)) || 0; } catch (err) { return 0; }
}
function saveBest(v) {
  try { localStorage.setItem(BEST_KEY, String(v)); } catch (err) { /* ignore */ }
}

function setupCanvas() {
  const dpr = window.devicePixelRatio || 1;
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function setHint(text) { hintEl.textContent = text; }

function updateHud() {
  scoreEl.textContent = Math.round(state.score);
  roundEl.textContent = state.round + ' / ' + state.cfg.rounds;
  fedEl.textContent = state.mealsDone + ' / ' + state.mealsTotal;
  timeEl.textContent = Math.max(0, Math.ceil(state.timeLeft)) + 's';
  bestEl.textContent = Math.round(state.best);
}

function spawnFish(count, meals) {
  const fish = [];
  for (let i = 0; i < count; i++) {
    const size = 24 + Math.random() * 10;
    fish.push({
      id: ++state.fishId,
      x: 120 + Math.random() * (W - 260),
      y: 120 + Math.random() * (SAND_Y - 210),
      vx: (Math.random() < 0.5 ? -1 : 1) * (18 + Math.random() * 26),
      vy: (Math.random() - 0.5) * 16,
      size,
      color: FISH_COLORS[i % FISH_COLORS.length],
      mealsLeft: meals,
      happy: 0,
      wobble: Math.random() * Math.PI * 2,
      target: null,
    });
  }
  return fish;
}

function buildBubbles() {
  const out = [];
  for (let i = 0; i < 26; i++) {
    out.push({ x: 30 + Math.random() * (W - 60), y: Math.random() * H, r: 2 + Math.random() * 5, speed: 12 + Math.random() * 26 });
  }
  return out;
}

function init(difficulty) {
  state.difficulty = DIFFS[difficulty] ? difficulty : 'easy';
  state.cfg = DIFFS[state.difficulty];
  state.status = 'running';
  state.round = 1;
  state.score = 0;
  state.pellets = [];
  state.sparks = [];
  state.splashes = [];
  state.bubbles = buildBubbles();
  startRound();
  if (startBtn) startBtn.textContent = 'Restart';
  setHint('Tap the tank to feed the fish!');
  updateHud();
}

function startRound() {
  const cfg = state.cfg;
  const count = cfg.fishStart + (state.round - 1) * cfg.fishAdd;
  state.fish = spawnFish(count, cfg.meals);
  state.mealsTotal = count * cfg.meals;
  state.mealsDone = 0;
  state.timeLeft = cfg.time;
  state.pellets = [];
  state.status = 'running';
  updateHud();
}

function dropPellet(x, y) {
  if (state.status !== 'running') return false;
  if (state.pellets.length >= MAX_PELLETS) return false;
  const now = performance.now();
  if (now - state.lastDrop < PELLET_COOLDOWN) return false;
  state.lastDrop = now;
  const px = Math.max(30, Math.min(W - 30, x));
  const py = Math.max(40, Math.min(SAND_Y - 5, y));
  state.pellets.push({ x: px, y: py, vy: 34 + Math.random() * 14, sway: Math.random() * Math.PI * 2, r: 5 });
  state.splashes.push({ x: px, y: py, life: 0.5 });
  return true;
}

function findPelletFor(f) {
  let best = null, bestD = Infinity;
  for (const p of state.pellets) {
    if (p.dead) continue;
    const dx = p.x - f.x, dy = p.y - f.y;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = p; }
  }
  return best;
}

function eatPellet(f, p) {
  p.dead = true;
  state.pellets = state.pellets.filter((it) => it !== p);
  f.mealsLeft = Math.max(0, f.mealsLeft - 1);
  f.happy = 1.2;
  state.mealsDone++;
  if (f.mealsLeft === 0) {
    state.score += 150;
    state.sparks.push({ x: f.x, y: f.y - 10, vy: -40, life: 1.1, text: '💛 +150' });
  } else {
    state.score += 50;
    state.sparks.push({ x: f.x, y: f.y - 10, vy: -36, life: 0.8, text: '+50' });
  }
  state.score = Math.round(state.score);
  if (state.mealsDone >= state.mealsTotal) clearRound();
  updateHud();
}

function clearRound() {
  if (state.status !== 'running') return;
  state.status = 'roundClear';
  state.score += 300;
  state.fish.forEach((f) => { f.happy = 2.2; });
  setHint('Round cleared! +300 bonus');
  updateHud();
  state.roundTimer = setTimeout(() => {
    if (state.round >= state.cfg.rounds) finish();
    else { state.round++; startRound(); setHint('Round ' + state.round + '! Feed the new fish.'); }
  }, 1200);
}

function updateFish(f, dt) {
  if (f.mealsLeft > 0) {
    const pellet = findPelletFor(f);
    if (pellet) {
      const dx = pellet.x - f.x, dy = pellet.y - f.y;
      const d = Math.hypot(dx, dy) || 1;
      const speed = 90 + 18 * f.size / 20;
      f.vx = (dx / d) * speed;
      f.vy = (dy / d) * speed;
      if (d < f.size * 0.72 + pellet.r) eatPellet(f, pellet);
    } else {
      wander(f, dt);
    }
  } else {
    wander(f, dt);
  }
  f.x += f.vx * dt;
  f.y += f.vy * dt;
  f.wobble += dt * 5;
  if (f.happy > 0) f.happy = Math.max(0, f.happy - dt);
  const minX = 60 + f.size, maxX = W - 60 - f.size;
  const minY = 80 + f.size, maxY = SAND_Y - 16 - f.size;
  if (f.x < minX) { f.x = minX; f.vx = Math.abs(f.vx); }
  if (f.x > maxX) { f.x = maxX; f.vx = -Math.abs(f.vx); }
  if (f.y < minY) { f.y = minY; f.vy = Math.abs(f.vy); }
  if (f.y > maxY) { f.y = maxY; f.vy = -Math.abs(f.vy); }
}

function wander(f, dt) {
  const targetVx = f.vx > 0 ? 26 : -26;
  f.vx += (targetVx - f.vx) * dt * 0.8;
  f.vy += Math.sin(f.wobble) * 8 * dt;
  f.vy = Math.max(-22, Math.min(22, f.vy));
}

function updatePellets(dt) {
  for (const p of state.pellets) {
    if (p.dead) continue;
    p.y += p.vy * dt;
    p.sway += dt * 3;
    if (p.y > SAND_Y - 4) p.dead = true; // food settles into the sand
  }
  state.pellets = state.pellets.filter((p) => !p.dead);
}

function updateSparks(dt) {
  for (const s of state.sparks) { s.y += s.vy * dt; s.vy += 10 * dt; s.life -= dt; }
  state.sparks = state.sparks.filter((s) => s.life > 0);
  for (const s of state.splashes) s.life -= dt;
  state.splashes = state.splashes.filter((s) => s.life > 0);
}

function finish() {
  state.status = 'over';
  const score = Math.round(state.score);
  if (score > state.best) { state.best = score; saveBest(score); }
  let title = '🐠 Good Feeding!';
  if (score >= 1800) title = '🏆 Aquarium Master!';
  else if (score >= 900) title = '🎉 Great Tank!';
  updateHud();
  showModal('Aquarium Closed', title + ' You scored ' + score + ' points. Every fish went home happy.', function () {
    init(state.difficulty);
  });
  setHint('Game over! Press Play Again to feed more fish.');
}

function update(dt) {
  if (state.status === 'running') {
    state.timeLeft -= dt;
    if (state.timeLeft <= 0) { state.timeLeft = 0; updateHud(); finish(); return; }
    updateFishAll(dt);
    updatePellets(dt);
  }
  for (const b of state.bubbles) {
    b.y -= b.speed * dt;
    if (b.y < -10) { b.y = H + 10; b.x = 30 + Math.random() * (W - 60); }
  }
  updateSparks(dt);
  updateHud();
  draw();
}

function updateFishAll(dt) {
  for (const f of state.fish) updateFish(f, dt);
}

/* ---------- drawing ---------- */

function draw() {
  ctx.clearRect(0, 0, W, H);
  drawWater();
  drawSand();
  drawPlants();
  drawBubbles();
  state.pellets.forEach(drawPellet);
  state.fish.forEach(drawFish);
  drawSparks();
  drawSplashes();
  if (state.status === 'roundClear') drawCenterBanner('Round ' + state.round + ' cleared!');
  if (state.status === 'over') drawCenterBanner('Game Over');
}

function drawWater() {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#7fd4ff');
  g.addColorStop(0.55, '#2d9bd8');
  g.addColorStop(1, '#0c5f9e');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // sunlight rays
  ctx.save();
  ctx.globalAlpha = 0.16;
  ctx.fillStyle = '#ffffff';
  for (let i = 0; i < 5; i++) {
    const x = 80 + i * 175 + Math.sin(performance.now() / 2400 + i) * 18;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 52, 0);
    ctx.lineTo(x + 130, H);
    ctx.lineTo(x + 70, H);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  // caustic sparkle near surface
  ctx.save();
  ctx.globalAlpha = 0.22;
  ctx.strokeStyle = '#eaffff';
  ctx.lineWidth = 2;
  for (let i = 0; i < 6; i++) {
    const x = 40 + i * 150 + Math.sin(performance.now() / 900 + i * 2) * 26;
    ctx.beginPath();
    ctx.ellipse(x, 26, 34, 7, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawPlants() {
  const t = performance.now() / 1000;
  for (let i = 0; i < 7; i++) {
    const baseX = 60 + i * 125;
    const height = 108 + (i % 3) * 38;
    ctx.strokeStyle = i % 2 ? '#1c9c62' : '#2fbe7c';
    ctx.lineWidth = 8 - (i % 3);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(baseX, SAND_Y + 20);
    for (let s = 1; s <= 4; s++) {
      const yy = SAND_Y + 20 - (height * s) / 4;
      const xx = baseX + Math.sin(t * 1.3 + i + s) * 10;
      ctx.lineTo(xx, yy);
    }
    ctx.stroke();
  }
}

function drawSand() {
  const g = ctx.createLinearGradient(0, SAND_Y - 30, 0, H);
  g.addColorStop(0, '#f4e0b0');
  g.addColorStop(1, '#d9b878');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(0, SAND_Y + 12);
  for (let x = 0; x <= W; x += 60) {
    ctx.lineTo(x, SAND_Y + 12 + Math.sin(x / 90) * 8);
  }
  ctx.lineTo(W, H);
  ctx.lineTo(0, H);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(180,140,90,.5)';
  for (let i = 0; i < 24; i++) {
    const x = (i * 137) % W;
    const y = SAND_Y + 26 + ((i * 53) % 34);
    ctx.beginPath();
    ctx.arc(x, y, 2 + (i % 3), 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawBubbles() {
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,.55)';
  ctx.fillStyle = 'rgba(255,255,255,.18)';
  ctx.lineWidth = 1.5;
  for (const b of state.bubbles) {
    ctx.beginPath();
    ctx.arc(b.x + Math.sin(b.y / 40) * 6, b.y, b.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function drawPellet(p) {
  ctx.save();
  ctx.fillStyle = '#ff9d3c';
  ctx.strokeStyle = '#c96a12';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(p.x + Math.sin(p.sway) * 3, p.y, p.r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,.65)';
  ctx.beginPath();
  ctx.arc(p.x - 1.5 + Math.sin(p.sway) * 3, p.y - 1.5, 1.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawFish(f) {
  const dir = f.vx >= 0 ? 1 : -1;
  const size = f.size;
  const happy = f.happy > 0;
  ctx.save();
  ctx.translate(f.x, f.y + Math.sin(f.wobble) * 3);
  ctx.scale(dir, 1);
  if (happy) ctx.rotate(Math.sin(f.wobble * 3) * 0.08);
  // tail
  ctx.fillStyle = f.color;
  ctx.beginPath();
  ctx.moveTo(-size * 0.9, 0);
  ctx.lineTo(-size * 1.55, -size * 0.55);
  ctx.lineTo(-size * 1.55, size * 0.55);
  ctx.closePath();
  ctx.fill();
  // body
  const g = ctx.createLinearGradient(0, -size * 0.55, 0, size * 0.55);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.35, f.color);
  g.addColorStop(1, f.color);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(0, 0, size, size * 0.58, 0, 0, Math.PI * 2);
  ctx.fill();
  // eye
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(size * 0.42, -size * 0.12, size * 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#16202b';
  ctx.beginPath();
  ctx.arc(size * 0.48, -size * 0.12, size * 0.1, 0, Math.PI * 2);
  ctx.fill();
  // smile / frown
  ctx.strokeStyle = 'rgba(20,30,40,.7)';
  ctx.lineWidth = Math.max(1.4, size * 0.06);
  ctx.beginPath();
  if (happy || f.mealsLeft === 0) ctx.arc(size * 0.72, size * 0.1, size * 0.16, 0.15 * Math.PI, 0.85 * Math.PI);
  else ctx.arc(size * 0.72, size * 0.2, size * 0.14, 1.1 * Math.PI, 1.9 * Math.PI);
  ctx.stroke();
  // fin
  ctx.fillStyle = 'rgba(255,255,255,.35)';
  ctx.beginPath();
  ctx.moveTo(size * 0.1, size * 0.5);
  ctx.lineTo(size * 0.3, size * 0.95);
  ctx.lineTo(size * 0.55, size * 0.5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  if (happy) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, f.happy);
    ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.fillStyle = '#fff3a6';
    ctx.fillText('💛', f.x + 14, f.y - f.size - 8);
    ctx.restore();
  }
}

function drawSparks() {
  ctx.save();
  ctx.font = 'bold 19px system-ui, sans-serif';
  ctx.textAlign = 'center';
  for (const s of state.sparks) {
    ctx.globalAlpha = Math.max(0, Math.min(1, s.life));
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = 'rgba(6,40,70,.8)';
    ctx.lineWidth = 3;
    ctx.strokeText(s.text, s.x, s.y);
    ctx.fillText(s.text, s.x, s.y);
  }
  ctx.restore();
}

function drawSplashes() {
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,.8)';
  ctx.lineWidth = 2;
  for (const s of state.splashes) {
    const k = 1 - s.life / 0.5;
    ctx.globalAlpha = s.life / 0.5;
    ctx.beginPath();
    ctx.arc(s.x, s.y, 6 + k * 18, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawCenterBanner(text) {
  ctx.save();
  ctx.fillStyle = 'rgba(4,30,53,.55)';
  ctx.fillRect(0, H / 2 - 46, W, 92);
  ctx.fillStyle = '#fff';
  ctx.font = '800 40px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(text, W / 2, H / 2 + 14);
  ctx.restore();
}

/* ---------- loop ---------- */

function loop(ts) {
  if (!state.lastTs) state.lastTs = ts;
  const dt = Math.min(0.05, (ts - state.lastTs) / 1000);
  state.lastTs = ts;
  if (state.status !== 'idle') update(dt);
  state.raf = requestAnimationFrame(loop);
}

/* ---------- events / wiring ---------- */

function canvasPos(ev) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((ev.clientX - rect.left) / rect.width) * W,
    y: ((ev.clientY - rect.top) / rect.height) * H,
  };
}

function onPointerDown(ev) {
  ev.preventDefault();
  const pos = canvasPos(ev);
  dropPellet(pos.x, pos.y);
}

function initGame(difficulty) {
  init(difficulty);
}

setupCanvas();
state.bubbles = buildBubbles();
ctx.fillStyle = '#2d9bd8';
ctx.fillRect(0, 0, W, H);
draw();

canvas.addEventListener('pointerdown', onPointerDown);
if (startBtn) {
  startBtn.addEventListener('click', function () {
    if (state.roundTimer) { clearTimeout(state.roundTimer); state.roundTimer = null; }
    init(state.difficulty);
  });
}
document.addEventListener('keydown', function (ev) {
  if (ev.code === 'Space' && startBtn) { ev.preventDefault(); startBtn.click(); }
});

window.addEventListener('resize', setupCanvas);
window.__ft = { state, init: initGame, dropPellet: dropPellet, updateFishAll: updateFishAll, eatPellet: eatPellet, finish: finish, cfg: DIFFS };

initGameFrame({
  title: 'Fish Tank',
  emoji: '🐠',
  difficulties: [
    { value: 'easy', label: 'Easy' },
    { value: 'medium', label: 'Medium' },
    { value: 'hard', label: 'Hard' }
  ],
  defaultDifficulty: 'easy',
  onDifficulty: (value) => init(value),
  onRestart: () => init(state.difficulty)
});
state.best = readBest();
init('easy');
requestAnimationFrame(loop);
