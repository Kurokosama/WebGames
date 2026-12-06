'use strict';

/* Car Racer — dodge traffic, collect coins, race the highway. */

const W = 760;
const H = 540;
const ROAD_L = 168;
const ROAD_R = 592;
const LANES = 3;
const LANE_W = (ROAD_R - ROAD_L) / LANES;
const PLAYER_Y = 430;
const CAR_W = 48;
const CAR_H = 84;
const BEST_KEY = 'best-car-racer';

const DIFFS = {
  easy:   { speed: 220, spawn: 0.95, traffic: 0.75, coinRate: 0.55 },
  medium: { speed: 280, spawn: 0.78, traffic: 1,    coinRate: 0.45 },
  hard:   { speed: 340, spawn: 0.62, traffic: 1.25, coinRate: 0.38 }
};

const CAR_COLORS = ['#ff8a5c', '#5c9dff', '#b996ff', '#ffd166', '#64d6a8', '#ff7fa8', '#8ad4ff'];
const TREES = ['#5cb85c', '#4aa34a', '#76c76f'];

const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');
const scoreEl = document.getElementById('score');
const coinsEl = document.getElementById('coins');
const bestEl = document.getElementById('best');
const messageEl = document.getElementById('message');

let state = null;
let rafId = 0;
let lastTime = 0;

function laneCenter(lane) {
  return ROAD_L + LANE_W * (lane + 0.5);
}

function init(diff) {
  const cfg = DIFFS[diff] || DIFFS.medium;
  const bestRaw = Number(localStorage.getItem(BEST_KEY));
  state = {
    diff,
    cfg,
    status: 'idle',
    best: Number.isFinite(bestRaw) && bestRaw > 0 ? bestRaw : 0,
    distance: 0,
    speed: cfg.speed,
    score: 0,
    coins: 0,
    lane: 1,
    x: laneCenter(1),
    targets: [],
    enemies: [],
    particles: [],
    nextSpawnAt: 0,
    nextCoinAt: 0,
    flash: 0,
    shake: 0,
    trees: []
  };
  for (let i = 0; i < 10; i++) {
    state.trees.push({ side: i % 2, y: -i * 130, kind: i % 3 });
  }
  updateHud();
  messageEl.textContent = 'Arrow keys or tap the road to change lanes — press Space to drive!';
  hideModal();
  cancelAnimationFrame(rafId);
  lastTime = 0;
  rafId = requestAnimationFrame(loop);
}

function updateHud() {
  if (!state) return;
  scoreEl.textContent = state.score;
  coinsEl.textContent = state.coins;
  bestEl.textContent = state.best || '—';
}

function startRun() {
  if (!state || state.status === 'over') return;
  state.status = 'running';
  state.distance = 0;
  state.speed = state.cfg.speed;
  state.score = 0;
  state.coins = 0;
  state.enemies = [];
  state.targets = [];
  state.particles = [];
  state.nextSpawnAt = 420;
  state.nextCoinAt = 260;
  messageEl.textContent = 'Dodge the traffic and grab those coins!';
  updateHud();
}

function moveLane(dir) {
  if (!state) return;
  if (state.status === 'idle') { startRun(); return; }
  if (state.status !== 'running') return;
  state.lane = Math.max(0, Math.min(LANES - 1, state.lane + dir));
}

function spawnEnemy() {
  const lanes = [0, 1, 2].filter((lane) => lane !== state.lane || Math.random() < 0.25);
  const lane = pick(lanes.length ? lanes : [0, 1, 2]);
  state.enemies.push({
    lane,
    x: laneCenter(lane),
    y: -110,
    w: CAR_W,
    h: CAR_H,
    color: pick(CAR_COLORS),
    speed: randInt(90, 190) * state.cfg.traffic
  });
}

function spawnCoin() {
  const lane = randInt(0, LANES - 1);
  state.targets.push({ lane, x: laneCenter(lane), y: -90, phase: Math.random() * Math.PI * 2 });
}

function playerRect() {
  return { x: state.x - CAR_W / 2 + 6, y: PLAYER_Y - CAR_H / 2 + 6, w: CAR_W - 12, h: CAR_H - 12 };
}

function hit(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function update(dt) {
  if (!state) return;
  state.x += (laneCenter(state.lane) - state.x) * Math.min(1, dt * 12);
  state.trees.forEach((tree) => {
    tree.y += state.speed * dt * (tree.side ? 0.9 : 1);
    if (tree.y > H + 80) { tree.y = -randInt(60, 220); tree.kind = randInt(0, 2); }
  });

  if (state.status !== 'running') return;

  state.speed = state.cfg.speed + Math.min(240, state.distance / 120);
  state.distance += state.speed * dt;
  state.score = Math.floor(state.distance / 12) + state.coins * 25;

  if (state.distance >= state.nextSpawnAt) {
    spawnEnemy();
    state.nextSpawnAt = state.distance + randInt(240, 420) * state.cfg.spawn;
  }
  if (state.distance >= state.nextCoinAt) {
    spawnCoin();
    state.nextCoinAt = state.distance + randInt(300, 700);
  }

  state.enemies.forEach((enemy) => { enemy.y += Math.max(50, state.speed - enemy.speed) * dt; });
  state.enemies = state.enemies.filter((enemy) => enemy.y < H + 120);
  state.targets.forEach((coin) => { coin.y += state.speed * dt; coin.phase += dt * 6; });
  state.targets = state.targets.filter((coin) => coin.y < H + 60);

  const rect = playerRect();
  for (const enemy of state.enemies) {
    const box = { x: enemy.x - CAR_W / 2 + 6, y: enemy.y - CAR_H / 2 + 6, w: CAR_W - 12, h: CAR_H - 12 };
    if (hit(rect, box)) { crash(); break; }
  }
  if (state.status !== 'running') return;

  state.targets = state.targets.filter((coin) => {
    const box = { x: coin.x - 15, y: coin.y - 15, w: 30, h: 30 };
    if (hit(rect, box)) {
      state.coins++;
      state.score = Math.floor(state.distance / 12) + state.coins * 25;
      for (let i = 0; i < 8; i++) {
        state.particles.push({
          x: coin.x, y: coin.y, vx: (Math.random() - 0.5) * 200, vy: -Math.random() * 160,
          life: 1, size: 3 + Math.random() * 3, color: '#ffd166'
        });
      }
      updateHud();
      return false;
    }
    return true;
  });

  state.particles.forEach((part) => {
    part.x += part.vx * dt;
    part.y += part.vy * dt;
    part.vy += 500 * dt;
    part.life -= dt * 1.5;
  });
  state.particles = state.particles.filter((part) => part.life > 0);
  if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 40);
  updateHud();
}

function crash() {
  state.status = 'over';
  state.shake = 14;
  for (let i = 0; i < 24; i++) {
    state.particles.push({
      x: state.x, y: PLAYER_Y, vx: (Math.random() - 0.5) * 420, vy: (Math.random() - 0.5) * 320,
      life: 1, size: 3 + Math.random() * 5, color: pick(['#ff8a5c', '#ffd166', '#fff1d6', '#5c9dff'])
    });
  }
  const score = state.score;
  if (score > state.best) {
    state.best = score;
    localStorage.setItem(BEST_KEY, String(score));
  }
  messageEl.textContent = 'Crash! Tap the road to race again.';
  updateHud();
  setTimeout(() => {
    if (!state || state.status !== 'over') return;
    showModal('💥 Crash!', `You scored ${score} and collected ${state.coins} coins. Best: ${state.best}.`, 'Race Again', () => init(state.diff));
  }, 650);
}

function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
  else {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }
}

function drawCar(x, y, color, isPlayer) {
  ctx.save();
  ctx.translate(x, y);
  if (isPlayer) ctx.translate(0, -6);
  ctx.fillStyle = 'rgba(40, 54, 64, 0.22)';
  ctx.beginPath();
  ctx.ellipse(0, CAR_H / 2 + 8, CAR_W * 0.52, 12, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#2f3944';
  roundRect(-CAR_W / 2 - 3, -CAR_H / 2 + 12, 8, 20, 3); ctx.fill();
  roundRect(CAR_W / 2 - 5, -CAR_H / 2 + 12, 8, 20, 3); ctx.fill();
  roundRect(-CAR_W / 2 - 3, CAR_H / 2 - 34, 8, 20, 3); ctx.fill();
  roundRect(CAR_W / 2 - 5, CAR_H / 2 - 34, 8, 20, 3); ctx.fill();

  const body = ctx.createLinearGradient(-CAR_W / 2, 0, CAR_W / 2, 0);
  body.addColorStop(0, color);
  body.addColorStop(0.5, '#ffffff');
  body.addColorStop(1, color);
  ctx.fillStyle = body;
  ctx.strokeStyle = 'rgba(45, 60, 70, 0.35)';
  ctx.lineWidth = 2;
  roundRect(-CAR_W / 2, -CAR_H / 2, CAR_W, CAR_H, 16);
  ctx.fill(); ctx.stroke();

  ctx.fillStyle = 'rgba(41, 61, 76, 0.82)';
  roundRect(-CAR_W / 2 + 8, -CAR_H / 2 + 10, CAR_W - 16, 22, 8); ctx.fill();
  roundRect(-CAR_W / 2 + 8, CAR_H / 2 - 34, CAR_W - 16, 18, 8); ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.34)';
  roundRect(-CAR_W / 2 + 13, -CAR_H / 2 + 14, CAR_W - 26, 6, 3); ctx.fill();

  ctx.fillStyle = isPlayer ? '#fff3b0' : '#ffb3a7';
  roundRect(-CAR_W / 2 + 7, isPlayer ? -CAR_H / 2 + 1 : CAR_H / 2 - 7, 12, 6, 3); ctx.fill();
  roundRect(CAR_W / 2 - 19, isPlayer ? -CAR_H / 2 + 1 : CAR_H / 2 - 7, 12, 6, 3); ctx.fill();
  ctx.restore();
}

function drawTree(side, y, kind) {
  const x = side === 0 ? ROAD_L - 52 : ROAD_R + 52;
  if (kind === 0) {
    ctx.fillStyle = '#8a6642';
    ctx.fillRect(x - 5, y, 10, 26);
    ctx.fillStyle = TREES[0];
    ctx.beginPath(); ctx.arc(x, y - 8, 24, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.beginPath(); ctx.arc(x - 7, y - 15, 10, 0, Math.PI * 2); ctx.fill();
  } else if (kind === 1) {
    ctx.fillStyle = '#c8a06a';
    roundRect(x - 15, y - 4, 30, 30, 6); ctx.fill();
    ctx.fillStyle = '#e76f51';
    ctx.beginPath();
    ctx.moveTo(x - 20, y - 4); ctx.lineTo(x, y - 24); ctx.lineTo(x + 20, y - 4);
    ctx.closePath(); ctx.fill();
  } else {
    ctx.fillStyle = '#f4f1de';
    roundRect(x - 6, y - 30, 12, 60, 6); ctx.fill();
    ctx.fillStyle = '#7a9e7e';
    roundRect(x - 18, y - 44, 36, 10, 4); ctx.fill();
  }
}

function drawBackground() {
  const grass = ctx.createLinearGradient(0, 0, 0, H);
  grass.addColorStop(0, '#9bdc94');
  grass.addColorStop(1, '#6fc277');
  ctx.fillStyle = grass;
  ctx.fillRect(0, 0, W, H);

  state.trees.forEach((tree) => drawTree(tree.side, tree.y, tree.kind));

  const road = ctx.createLinearGradient(ROAD_L, 0, ROAD_R, 0);
  road.addColorStop(0, '#5b6470');
  road.addColorStop(0.5, '#6b747f');
  road.addColorStop(1, '#5b6470');
  ctx.fillStyle = road;
  ctx.fillRect(ROAD_L, 0, ROAD_R - ROAD_L, H);

  ctx.fillStyle = '#f5f2e8';
  ctx.fillRect(ROAD_L + 4, 0, 5, H);
  ctx.fillRect(ROAD_R - 9, 0, 5, H);
  ctx.fillStyle = '#f0c14b';
  ctx.fillRect(ROAD_L + 14, 0, 3, H);
  ctx.fillRect(ROAD_R - 17, 0, 3, H);

  const offset = state ? (state.distance % 100) : 0;
  ctx.fillStyle = '#f4f1ea';
  for (let lane = 1; lane < LANES; lane++) {
    const x = ROAD_L + LANE_W * lane;
    for (let y = -100; y < H + 100; y += 100) {
      roundRect(x - 3, y - offset, 6, 46, 3);
      ctx.fill();
    }
  }
}

function drawCoin(coin) {
  const bob = Math.sin(coin.phase) * 3;
  const x = coin.x;
  const y = coin.y + bob;
  ctx.fillStyle = 'rgba(93, 70, 30, 0.18)';
  ctx.beginPath(); ctx.ellipse(x, y + 16, 14, 6, 0, 0, Math.PI * 2); ctx.fill();
  const gold = ctx.createRadialGradient(x - 5, y - 6, 2, x, y, 17);
  gold.addColorStop(0, '#fff4bf');
  gold.addColorStop(0.55, '#ffd25c');
  gold.addColorStop(1, '#e6a82c');
  ctx.fillStyle = gold;
  ctx.beginPath(); ctx.arc(x, y, 15, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#d99a22';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#fffbe8';
  ctx.font = '700 15px "Baloo 2", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('★', x, y + 1);
}

function draw() {
  ctx.save();
  if (state && state.shake > 0.2) {
    ctx.translate((Math.random() - 0.5) * state.shake, (Math.random() - 0.5) * state.shake);
  }
  drawBackground();
  if (state) {
    state.targets.forEach(drawCoin);
    state.enemies.forEach((enemy) => drawCar(enemy.x, enemy.y, enemy.color, false));
    drawCar(state.x, PLAYER_Y, '#ff8a5c', true);
    state.particles.forEach((part) => {
      ctx.globalAlpha = Math.max(0, part.life);
      ctx.fillStyle = part.color;
      ctx.fillRect(part.x, part.y, part.size, part.size);
    });
    ctx.globalAlpha = 1;
  }
  if (state && state.status === 'idle') {
    ctx.fillStyle = 'rgba(35, 52, 63, 0.68)';
    roundRect(W / 2 - 190, 178, 380, 84, 20); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = '700 26px "Baloo 2", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('Press Space to start driving!', W / 2, 216);
    ctx.font = '600 15px "Baloo 2", sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.82)';
    ctx.fillText('← → or tap to change lanes', W / 2, 242);
  }
  if (state && state.status === 'over') {
    ctx.fillStyle = 'rgba(60, 40, 40, 0.22)';
    ctx.fillRect(0, 0, W, H);
  }
  ctx.restore();
}

function loop(now) {
  if (!state) return;
  const dt = lastTime ? Math.min(0.045, (now - lastTime) / 1000) : 0.016;
  lastTime = now;
  update(dt);
  draw();
  rafId = requestAnimationFrame(loop);
}

/* Input */
window.addEventListener('keydown', (event) => {
  if (event.code === 'ArrowLeft' || event.code === 'KeyA') {
    event.preventDefault();
    moveLane(-1);
  } else if (event.code === 'ArrowRight' || event.code === 'KeyD') {
    event.preventDefault();
    moveLane(1);
  } else if (event.code === 'Space' || event.code === 'ArrowUp') {
    event.preventDefault();
    if (state && state.status === 'idle') startRun();
  }
});

canvas.addEventListener('pointerdown', (event) => {
  if (!state) return;
  if (state.status === 'idle') { startRun(); return; }
  if (state.status !== 'running') return;
  const rect = canvas.getBoundingClientRect();
  const local = (event.clientX - rect.left) / rect.width;
  const lane = Math.max(0, Math.min(LANES - 1, Math.floor(((local * W) - ROAD_L) / LANE_W)));
  if (lane < state.lane) moveLane(-1);
  else if (lane > state.lane) moveLane(1);
});

initGameFrame({
  title: 'Car Racer',
  emoji: '🏎️',
  difficulties: [
    { value: 'easy', label: 'Easy · Sunday drive' },
    { value: 'medium', label: 'Medium · highway' },
    { value: 'hard', label: 'Hard · rush hour' }
  ],
  defaultDifficulty: 'medium',
  onDifficulty: (value) => init(value),
  onRestart: () => init(state.diff)
});
init('medium');
