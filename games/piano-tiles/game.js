/* ============================================================
   Piano Tiles — tap the glowing tiles as they cross the line
   ============================================================ */
'use strict';

const canvas = $('#canvas');
const ctx = canvas.getContext('2d');
const W = canvas.width;
const H = canvas.height;
const LANES = 4;
const LANE_W = W / LANES;
const TILE_W = LANE_W - 34;
const TILE_H = 112;
const HIT_LINE = 470;
const LANE_COLORS = ['#ff7e67', '#4cc9f0', '#ffd166', '#9b7edb'];
const LANE_GLOWS = ['rgba(255,126,103,', 'rgba(76,201,240,', 'rgba(255,209,102,', 'rgba(155,126,219,'];
const LANE_KEYS = ['D', 'F', 'J', 'K'];
const BEST_KEY = 'best-piano-tiles';

const DIFFS = {
  easy:   { label: 'Easy',   start: 160, max: 400, spawn: 0.98, lives: 5 },
  medium: { label: 'Medium', start: 205, max: 500, spawn: 0.80, lives: 4 },
  hard:   { label: 'Hard',   start: 250, max: 610, spawn: 0.64, lives: 3 }
};

const state = {
  difficulty: 'easy',
  status: 'idle',
  score: 0,
  combo: 0,
  maxCombo: 0,
  lives: 3,
  hits: 0,
  misses: 0,
  time: 0,
  speed: 0,
  spawnTimer: 0,
  tiles: [],
  particles: [],
  laneFlash: [0, 0, 0, 0],
  laneFlashColor: ['', '', '', ''],
  shake: 0,
  missCd: 0,
  best: 0,
  rafId: null,
  lastTs: 0
};

function cfg() {
  return DIFFS[state.difficulty] || DIFFS.easy;
}

function readBest() {
  const n = Number(localStorage.getItem(BEST_KEY));
  return Number.isFinite(n) ? n : 0;
}

function updateHud() {
  $('#score').textContent = state.score;
  $('#combo').textContent = state.combo;
  $('#best').textContent = state.best;
  const full = '♥'.repeat(Math.max(0, state.lives));
  const empty = '♡'.repeat(Math.max(0, cfg().lives - state.lives));
  $('#lives').textContent = full + empty;
  $('#lives').classList.toggle('low', state.lives <= 2);
}

function laneCenter(lane) {
  return lane * LANE_W + LANE_W / 2;
}

function popCombo(text, kind) {
  const el = $('#combo-pop');
  el.textContent = text;
  el.className = 'combo-pop show' + (kind ? ' ' + kind : '');
  clearTimeout(state.popTimer);
  state.popTimer = setTimeout(() => { el.className = 'combo-pop'; }, 420);
}

function spawnTile() {
  let lane = randInt(0, LANES - 1);
  if (lane === state.lastLane) lane = (lane + randInt(1, LANES - 1)) % LANES;
  state.lastLane = lane;
  state.tiles.push({ lane: lane, y: -TILE_H, h: TILE_H, hit: false, fade: 0, scored: 0 });
}

function addBurst(lane, perfect) {
  const cx = laneCenter(lane);
  const color = perfect ? '#ffd166' : LANE_COLORS[lane];
  for (let i = 0; i < (perfect ? 18 : 11); i++) {
    state.particles.push({
      x: cx + (Math.random() - 0.5) * 70,
      y: HIT_LINE - 6 + (Math.random() - 0.5) * 26,
      vx: (Math.random() - 0.5) * 340,
      vy: -40 - Math.random() * 260,
      life: 0.5 + Math.random() * 0.45,
      max: 0.9,
      size: 3 + Math.random() * 6,
      color: color
    });
  }
}

function flashLane(lane, kind) {
  state.laneFlash[lane] = 1;
  state.laneFlashColor[lane] = kind || 'good';
}

function hitLane(lane) {
  if (state.status !== 'playing') return;
  let bestTile = null;
  let bestDist = Infinity;
  state.tiles.forEach((tile) => {
    if (tile.hit || tile.lane !== lane) return;
    const bottom = tile.y + tile.h;
    const dist = Math.abs(bottom - HIT_LINE);
    if (dist < bestDist) { bestDist = dist; bestTile = tile; }
  });
  if (!bestTile || bestDist > 92) {
    // Tapped a lane with no tile in reach: light penalty + cooldown
    // so finger-spam cannot cascade into several punishments at once (QA R3-08).
    if (state.missCd > 0) return;
    state.missCd = 1.0;
    state.combo = Math.floor(state.combo / 2);
    state.misses++;
    flashLane(lane, 'bad');
    popCombo('OOPS', 'bad');
    updateHud();
    return;
  }

  const bottom = bestTile.y + bestTile.h;
  const perfect = Math.abs(bottom - HIT_LINE) <= 22;
  const base = perfect ? 150 : 100;
  const points = base + state.combo * 10;
  bestTile.hit = true;
  bestTile.fade = 0;
  state.score += points;
  state.combo++;
  state.maxCombo = Math.max(state.maxCombo, state.combo);
  state.hits++;
  flashLane(lane, perfect ? 'perfect' : 'good');
  addBurst(lane, perfect);
  popCombo(perfect ? 'PERFECT +' + points : '+' + points, perfect ? 'perfect' : 'good');
  updateHud();
}

function missTile(tile) {
  tile.hit = true;
  tile.missed = true;
  tile.fade = 0;
  state.misses++;
  // One mistake costs at most one life per 1s window (QA R3-08).
  if (state.missCd > 0) { popCombo('MISS', 'bad'); updateHud(); return; }
  state.missCd = 1.0;
  state.lives--;
  state.combo = 0;
  state.shake = 12;
  popCombo('MISS', 'bad');
  updateHud();
  if (state.lives <= 0) gameOver();
}

function update(dt) {
  if (state.status !== 'playing') {
    state.particles.forEach((p) => {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 900 * dt;
      p.life -= dt;
    });
    state.particles = state.particles.filter((p) => p.life > 0);
    return;
  }
  if (state.missCd > 0) state.missCd -= dt;

  state.time += dt;
  state.speed = cfg().start + (cfg().max - cfg().start) * Math.min(1, state.time / 95);

  state.spawnTimer -= dt;
  if (state.spawnTimer <= 0) {
    spawnTile();
    const jitter = 0.9 + Math.random() * 0.22;
    state.spawnTimer = Math.max(0.34, cfg().spawn * jitter - state.time * 0.0035);
  }

  state.tiles.forEach((tile) => {
    if (!tile.hit) {
      tile.y += state.speed * dt;
      if (tile.y + tile.h > HIT_LINE + 82) missTile(tile);
    } else {
      tile.fade += dt;
    }
  });

  state.tiles = state.tiles.filter((tile) => !(tile.hit && tile.fade > 0.32));

  state.particles.forEach((p) => {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 900 * dt;
    p.life -= dt;
  });
  state.particles = state.particles.filter((p) => p.life > 0);

  for (let i = 0; i < LANES; i++) state.laneFlash[i] = Math.max(0, state.laneFlash[i] - dt * 4.5);
  state.shake = Math.max(0, state.shake - dt * 40);
}

function roundRect(x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawBackground() {
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#0b0f24');
  sky.addColorStop(0.55, '#151b3d');
  sky.addColorStop(1, '#232a52');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  // Soft moving glow columns behind each lane.
  for (let i = 0; i < LANES; i++) {
    const pulse = 0.1 + 0.05 * Math.sin(state.time * 1.6 + i * 1.3);
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, LANE_GLOWS[i] + '0)');
    grad.addColorStop(0.55, LANE_GLOWS[i] + pulse + ')');
    grad.addColorStop(1, LANE_GLOWS[i] + '0.02)');
    ctx.fillStyle = grad;
    ctx.fillRect(i * LANE_W, 0, LANE_W, H);
  }

  // Lane dividers.
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 2;
  for (let i = 1; i < LANES; i++) {
    ctx.beginPath();
    ctx.moveTo(i * LANE_W, 30);
    ctx.lineTo(i * LANE_W, H);
    ctx.stroke();
  }

  // Floating dust twinkles.
  for (let i = 0; i < 24; i++) {
    const x = (i * 137.5 + state.time * (12 + i % 5) * 3) % W;
    const y = (i * 89.3 + state.time * (18 + i % 7) * 2) % H;
    ctx.fillStyle = 'rgba(255, 255, 255, ' + (0.05 + (i % 4) * 0.03) + ')';
    ctx.beginPath();
    ctx.arc(x, y, 1.6 + (i % 3), 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawKeyPads() {
  for (let i = 0; i < LANES; i++) {
    const x = i * LANE_W + 12;
    const y = H - 54;
    const w = LANE_W - 24;
    const flash = state.laneFlash[i];
    const color = LANE_COLORS[i];
    ctx.save();
    roundRect(x, y, w, 40, 12);
    if (flash > 0.05) {
      ctx.fillStyle = state.laneFlashColor[i] === 'bad'
        ? 'rgba(255, 90, 90, ' + (0.25 + flash * 0.5) + ')'
        : color;
      ctx.globalAlpha = 0.35 + flash * 0.65;
    } else {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.07)';
    }
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.restore();

    ctx.save();
    ctx.font = '800 19px "Baloo 2", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = flash > 0.05 ? '#141a33' : 'rgba(255, 255, 255, 0.72)';
    ctx.fillText(LANE_KEYS[i], i * LANE_W + LANE_W / 2, y + 21);
    ctx.restore();
  }
}

function drawTiles() {
  state.tiles.forEach((tile) => {
    const x = laneCenter(tile.lane) - TILE_W / 2;
    let alpha = 1;
    let scale = 1;
    if (tile.hit) {
      alpha = Math.max(0, 1 - tile.fade / 0.32);
      scale = 1 + tile.fade * 0.35;
      return;
    }
    const near = Math.max(0, 1 - Math.abs(tile.y + tile.h - HIT_LINE) / 200);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(laneCenter(tile.lane), tile.y + tile.h / 2);
    ctx.scale(scale, scale);
    ctx.shadowColor = LANE_COLORS[tile.lane];
    ctx.shadowBlur = 18 + near * 26;
    const grad = ctx.createLinearGradient(0, -TILE_H / 2, 0, TILE_H / 2);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.18, LANE_COLORS[tile.lane]);
    grad.addColorStop(0.82, LANE_COLORS[tile.lane]);
    grad.addColorStop(1, '#ffffff');
    ctx.fillStyle = grad;
    roundRect(-TILE_W / 2, -TILE_H / 2, TILE_W, TILE_H, 18);
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
    roundRect(-TILE_W / 2 + 10, -TILE_H / 2 + 10, TILE_W - 20, 16, 8);
    ctx.fill();

    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.font = '800 30px "Baloo 2", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('♪', 0, 4);
    ctx.restore();
  });
}

function drawHitLine() {
  const pulse = 0.6 + 0.4 * Math.sin(state.time * 5);
  ctx.save();
  ctx.shadowColor = 'rgba(255, 209, 102, 0.9)';
  ctx.shadowBlur = 12 + pulse * 12;
  const grad = ctx.createLinearGradient(0, 0, W, 0);
  grad.addColorStop(0, 'rgba(255, 209, 102, 0.25)');
  grad.addColorStop(0.5, 'rgba(255, 233, 168, 1)');
  grad.addColorStop(1, 'rgba(255, 209, 102, 0.25)');
  ctx.fillStyle = grad;
  roundRect(18, HIT_LINE - 3, W - 36, 6, 3);
  ctx.fill();
  ctx.restore();
}

function drawParticles() {
  state.particles.forEach((p) => {
    const a = Math.max(0, p.life / p.max);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    ctx.restore();
  });
}

function draw() {
  ctx.save();
  if (state.shake > 0.2) {
    ctx.translate((Math.random() - 0.5) * state.shake, (Math.random() - 0.5) * state.shake);
  }
  drawBackground();
  drawHitLine();
  drawTiles();
  drawKeyPads();
  drawParticles();
  ctx.restore();
}

function loop(ts) {
  if (state.status !== 'playing') return;
  if (!state.lastTs) state.lastTs = ts;
  const dt = Math.min(0.05, (ts - state.lastTs) / 1000);
  state.lastTs = ts;
  update(dt);
  draw();
  state.rafId = requestAnimationFrame(loop);
}

function gameOver() {
  state.status = 'over';
  if (state.rafId) { cancelAnimationFrame(state.rafId); state.rafId = null; }
  if (state.score > state.best) {
    state.best = state.score;
    localStorage.setItem(BEST_KEY, String(state.best));
  }
  updateHud();
  burstConfetti();
  const title = state.score >= 3000 ? '🏆 Piano Master!' : state.score >= 1500 ? '🎉 Brilliant Rhythm!' : '🎹 Nice Playing!';
  showModal(
    title,
    'You scored ' + state.score + ' points with a best combo of ' + state.maxCombo + '. Best score: ' + state.best + '.',
    'Play Again',
    () => init(state.difficulty)
  );
}

function init(diff) {
  if (state.rafId) { cancelAnimationFrame(state.rafId); state.rafId = null; }
  if (window.hideModal) hideModal();
  state.difficulty = DIFFS[diff] ? diff : 'easy';
  state.status = 'playing';
  state.score = 0;
  state.combo = 0;
  state.maxCombo = 0;
  state.lives = cfg().lives;
  state.hits = 0;
  state.misses = 0;
  state.time = 0;
  state.speed = cfg().start;
  state.spawnTimer = 0.35;
  state.tiles = [];
  state.particles = [];
  state.laneFlash = [0, 0, 0, 0];
  state.laneFlashColor = ['', '', '', ''];
  state.shake = 0;
  state.missCd = 0;
  clearTimeout(state.popTimer);
  $('#combo-pop').className = 'combo-pop';
  state.lastLane = -1;
  state.best = readBest();
  state.lastTs = 0;
  $('#piano-stage').classList.add('playing');
  updateHud();
  draw();
  state.rafId = requestAnimationFrame(loop);
}

function laneFromEvent(event) {
  const rect = canvas.getBoundingClientRect();
  const x = (event.clientX - rect.left) * (W / rect.width);
  return Math.max(0, Math.min(LANES - 1, Math.floor(x / LANE_W)));
}

function wireEvents() {
  canvas.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    hitLane(laneFromEvent(event));
  });

  document.addEventListener('keydown', (event) => {
    const key = event.key.toLowerCase();
    const lane = LANE_KEYS.findIndex((k) => k.toLowerCase() === key);
    if (lane >= 0) {
      event.preventDefault();
      hitLane(lane);
    }
  });
}

wireEvents();

initGameFrame({
  title: 'Piano Tiles',
  emoji: '🎹',
  difficulties: [
    { value: 'easy', label: 'Easy' },
    { value: 'medium', label: 'Medium' },
    { value: 'hard', label: 'Hard' }
  ],
  defaultDifficulty: 'easy',
  onDifficulty: (value) => init(value),
  onRestart: () => init(state.difficulty)
});

init('easy');
