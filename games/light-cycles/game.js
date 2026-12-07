'use strict';

/* Light Cycles — neon Tron-style survival arcade.
   Your bike never stops. Steer with the arrow keys / WASD, leave a glowing
   trail behind you, and trap every rival bike to clear the round. */

const COLS = 52;
const ROWS = 34;
const CELL = 14;
const W = COLS * CELL;
const H = ROWS * CELL;
const BEST_KEY = 'best-light-cycles';

const DIFFS = {
  easy: { ai: 1, speed: 150, lives: 4, label: 'Easy · 1 rival' },
  medium: { ai: 2, speed: 118, lives: 3, label: 'Medium · 2 rivals' },
  hard: { ai: 3, speed: 98, lives: 2, label: 'Hard · 3 rivals' }
};

const COLORS = ['#7cf6d8', '#ff8a6b', '#ffd166', '#c79bff'];
/* dir: 0 up, 1 right, 2 down, 3 left */
const DIRS = [[-1, 0], [0, 1], [1, 0], [0, -1]];

const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');

let state = null;
let rafId = 0;

function cellIndex(x, y) {
  return y * COLS + x;
}

function readBest() {
  const value = parseInt(localStorage.getItem(BEST_KEY) || '0', 10);
  return Number.isFinite(value) ? value : 0;
}

function saveBest(value) {
  if (value > state.best) {
    state.best = value;
    try {
      localStorage.setItem(BEST_KEY, String(value));
    } catch (error) {
      /* storage may be unavailable */
    }
  }
}

function spawnBikes() {
  const midY = Math.floor(ROWS / 2);
  const spots = [
    { x: 6, y: midY, dir: 1 },
    { x: COLS - 7, y: midY - 6, dir: 3 },
    { x: COLS - 12, y: ROWS - 4, dir: 0 },
    { x: 8, y: 3, dir: 2 }
  ];
  const bikes = [];
  const wanted = 1 + state.cfg.ai;
  for (let i = 0; i < wanted; i++) {
    const spot = spots[i];
    bikes.push({
      id: i,
      x: spot.x,
      y: spot.y,
      dir: spot.dir,
      alive: true,
      color: COLORS[i % COLORS.length]
    });
    state.grid[cellIndex(spot.x, spot.y)] = i + 1;
  }
  state.bikes = bikes;
}

function startRound() {
  clearInterval(state.timer);
  clearTimeout(state.introTimer);
  state.grid = new Int8Array(COLS * ROWS);
  state.particles = [];
  spawnBikes();
  state.phase = 'intro';
  state.flashText = 'ROUND ' + state.round;
  state.flash = 1;
  state.introTimer = setTimeout(function () {
    if (state && state.phase === 'intro') state.phase = 'running';
  }, 880);
  updateStats();
  draw();
  state.timer = setInterval(tick, state.speed);
}

function setDirection(dir) {
  if (!state || state.phase !== 'running') return;
  const player = state.bikes[state.player];
  if (!player || !player.alive) return;
  if (dir === (player.dir + 2) % 4) return;
  if (dir === player.dir) return;
  player.dir = dir;
}

function sweepReach(x, y, limit) {
  const seen = new Uint8Array(COLS * ROWS);
  const queue = [cellIndex(x, y)];
  seen[queue[0]] = 1;
  let count = 0;
  while (queue.length && count < limit) {
    const at = queue.shift();
    count++;
    const cx = at % COLS;
    const cy = Math.floor(at / COLS);
    for (let d = 0; d < 4; d++) {
      const nx = cx + DIRS[d][1];
      const ny = cy + DIRS[d][0];
      if (nx < 0 || nx >= COLS || ny < 0 || ny >= ROWS) continue;
      const ni = cellIndex(nx, ny);
      if (seen[ni] || state.grid[ni] !== 0) continue;
      seen[ni] = 1;
      queue.push(ni);
    }
  }
  return count;
}

function aiChooseDir(bike) {
  const back = (bike.dir + 2) % 4;
  let best = bike.dir;
  let bestScore = -Infinity;
  for (let dir = 0; dir < 4; dir++) {
    if (dir === back) continue;
    const nx = bike.x + DIRS[dir][1];
    const ny = bike.y + DIRS[dir][0];
    if (nx < 0 || nx >= COLS || ny < 0 || ny >= ROWS) continue;
    if (state.grid[cellIndex(nx, ny)] !== 0) continue;
    let score = sweepReach(nx, ny, 55);
    if (dir === bike.dir) score += 0.8;
    score += Math.random() * 1.6;
    if (score > bestScore) {
      bestScore = score;
      best = dir;
    }
  }
  return best;
}

function addBurst(cx, cy, color) {
  for (let i = 0; i < 18; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 0.6 + Math.random() * 2.6;
    state.particles.push({
      x: cx,
      y: cy,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life: 0.5 + Math.random() * 0.4,
      maxLife: 0.9,
      color: color
    });
  }
}

function killBike(bike) {
  if (!bike.alive) return;
  bike.alive = false;
  addBurst(bike.x * CELL + CELL / 2, bike.y * CELL + CELL / 2, bike.color);
}

function advance() {
  const bikes = state.bikes;
  const moves = [];
  for (let i = 0; i < bikes.length; i++) {
    const bike = bikes[i];
    if (!bike.alive) continue;
    const nx = bike.x + DIRS[bike.dir][1];
    const ny = bike.y + DIRS[bike.dir][0];
    const move = { bike: bike, nx: nx, ny: ny, dead: false };
    if (nx < 0 || nx >= COLS || ny < 0 || ny >= ROWS) {
      move.dead = true;
    } else if (state.grid[cellIndex(nx, ny)] !== 0) {
      move.dead = true;
    }
    moves.push(move);
  }

  /* Two bikes reaching the same square crash into each other. */
  for (let i = 0; i < moves.length; i++) {
    for (let j = i + 1; j < moves.length; j++) {
      if (moves[i].dead || moves[j].dead) continue;
      if (moves[i].nx === moves[j].nx && moves[i].ny === moves[j].ny) {
        moves[i].dead = true;
        moves[j].dead = true;
      }
    }
  }

  for (let i = 0; i < moves.length; i++) {
    const move = moves[i];
    if (move.dead) {
      killBike(move.bike);
      continue;
    }
    state.grid[cellIndex(move.nx, move.ny)] = move.bike.id + 1;
    move.bike.x = move.nx;
    move.bike.y = move.ny;
  }

  for (let i = 0; i < bikes.length; i++) {
    const bike = bikes[i];
    if (bike.alive && bike.id !== state.player) bike.dir = aiChooseDir(bike);
  }

  draw();

  const player = bikes[state.player];
  if (!player.alive) {
    if (state.lives > 1) {
      state.lives -= 1;
      state.phase = 'respawn';
      state.flashText = '❤️ ' + state.lives + ' left';
      state.flash = 1;
      updateStats();
      setTimeout(function () {
        if (state && state.phase === 'respawn') startRound();
      }, 950);
      return;
    }
    gameOver();
    return;
  }
  const rivalsAlive = bikes.some(function (bike) {
    return bike.id !== state.player && bike.alive;
  });
  if (!rivalsAlive) roundCleared();
}

function tick() {
  if (!state || state.phase !== 'running') return;
  advance();
}

function roundCleared() {
  state.phase = 'roundwin';
  state.score++;
  state.round++;
  state.speed = Math.max(56, state.speed - 7);
  saveBest(state.score);
  state.flashText = 'CLEAR!';
  state.flash = 1;
  updateStats();
  burstConfetti(26);
  setTimeout(function () {
    if (state && state.phase === 'roundwin') startRound();
  }, 1050);
}

function gameOver() {
  state.phase = 'over';
  clearInterval(state.timer);
  saveBest(state.score);
  updateStats();
  state.flashText = 'WIPED OUT';
  state.flash = 1;
  setTimeout(function () {
    if (!state || state.phase !== 'over') return;
    const best = state.best > 0 ? ' Best: ' + state.best + ' rounds.' : '';
    showModal(
      '💥 Wiped Out!',
      'You cleared ' + state.score + ' round' + (state.score === 1 ? '' : 's') + '.' + best,
      'Try Again',
      function () {
        init(state.diff);
      }
    );
  }, 480);
}

function updateParticles(dt) {
  for (let i = state.particles.length - 1; i >= 0; i--) {
    const p = state.particles[i];
    p.x += p.vx * dt * 60;
    p.y += p.vy * dt * 60;
    p.vx *= 0.97;
    p.vy *= 0.97;
    p.life -= dt;
    if (p.life <= 0) state.particles.splice(i, 1);
  }
  if (state.flash > 0) state.flash = Math.max(0, state.flash - dt * 1.15);
}

function roundedRect(x, y, w, h, r) {
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, r);
  } else {
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
}

function drawGrid() {
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#0a1228');
  bg.addColorStop(1, '#050a18');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  ctx.strokeStyle = 'rgba(110, 190, 255, 0.08)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 0; x <= COLS; x++) {
    ctx.moveTo(x * CELL + 0.5, 0);
    ctx.lineTo(x * CELL + 0.5, H);
  }
  for (let y = 0; y <= ROWS; y++) {
    ctx.moveTo(0, y * CELL + 0.5);
    ctx.lineTo(W, y * CELL + 0.5);
  }
  ctx.stroke();

  ctx.strokeStyle = 'rgba(124, 246, 216, 0.45)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, W - 2, H - 2);
}

function drawTrails() {
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const value = state.grid[cellIndex(x, y)];
      if (!value) continue;
      ctx.fillStyle = COLORS[(value - 1) % COLORS.length];
      ctx.globalAlpha = 0.55;
      roundedRect(x * CELL + 2, y * CELL + 2, CELL - 4, CELL - 4, 4);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

function drawBikes() {
  for (let i = 0; i < state.bikes.length; i++) {
    const bike = state.bikes[i];
    if (!bike.alive) continue;
    const px = bike.x * CELL + CELL / 2;
    const py = bike.y * CELL + CELL / 2;
    ctx.save();
    ctx.shadowColor = bike.color;
    ctx.shadowBlur = 16;
    ctx.fillStyle = bike.color;
    roundedRect(px - CELL / 2 + 1, py - CELL / 2 + 1, CELL - 2, CELL - 2, 5);
    ctx.fill();
    ctx.restore();

    /* little visor showing the travel direction */
    const dir = DIRS[bike.dir];
    ctx.fillStyle = 'rgba(10, 20, 36, 0.75)';
    ctx.beginPath();
    ctx.arc(px + dir[1] * 3, py + dir[0] * 3, 2.6, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawParticles() {
  for (let i = 0; i < state.particles.length; i++) {
    const p = state.particles[i];
    ctx.globalAlpha = Math.max(0, Math.min(1, p.life / p.maxLife));
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 2.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawFlash() {
  if (state.flash <= 0) return;
  ctx.save();
  ctx.globalAlpha = Math.min(1, state.flash);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 44px "Baloo 2", system-ui, sans-serif';
  ctx.fillStyle = '#eafcff';
  ctx.shadowColor = '#7cf6d8';
  ctx.shadowBlur = 24;
  ctx.fillText(state.flashText, W / 2, H / 2 - 10);
  ctx.restore();
}

function draw() {
  if (!state) return;
  drawGrid();
  drawTrails();
  drawBikes();
  drawParticles();
  drawFlash();
}

function updateStats() {
  const score = document.getElementById('score');
  const round = document.getElementById('round');
  const best = document.getElementById('best');
  const lives = document.getElementById('lives');
  if (score) score.textContent = String(state.score);
  if (lives) lives.textContent = String(state.lives);
  if (round) round.textContent = String(state.round);
  if (best) best.textContent = state.best > 0 ? String(state.best) : '—';
}

function loop(now) {
  if (!state) return;
  const dt = Math.min(0.05, Math.max(0, (now - state.lastTime) / 1000));
  state.lastTime = now;
  updateParticles(dt);
  draw();
  rafId = requestAnimationFrame(loop);
}

function init(diff) {
  state = {
    diff: diff,
    cfg: DIFFS[diff] || DIFFS.easy,
    grid: new Int8Array(COLS * ROWS),
    bikes: [],
    player: 0,
    score: 0,
    lives: (DIFFS[diff] || DIFFS.easy).lives,
    round: 1,
    best: readBest(),
    phase: 'idle',
    speed: (DIFFS[diff] || DIFFS.easy).speed,
    timer: null,
    introTimer: null,
    particles: [],
    flash: 0,
    flashText: '',
    lastTime: performance.now()
  };
  startRound();
  cancelAnimationFrame(rafId);
  rafId = requestAnimationFrame(loop);
}

/* ---------- input ---------- */
const KEY_DIRS = {
  ArrowUp: 0, ArrowDown: 2, ArrowLeft: 3, ArrowRight: 1,
  w: 0, s: 2, a: 3, d: 1,
  W: 0, S: 2, A: 3, D: 1
};

if (window.addEventListener) {
  window.addEventListener('keydown', function (event) {
    const dir = KEY_DIRS[event.key];
    if (dir === undefined) return;
    event.preventDefault();
    setDirection(dir);
  });
}

function bindPad(id, dir) {
  const button = document.getElementById(id);
  if (!button) return;
  button.addEventListener('pointerdown', function (event) {
    event.preventDefault();
    setDirection(dir);
  });
}

bindPad('pad-up', 0);
bindPad('pad-right', 1);
bindPad('pad-down', 2);
bindPad('pad-left', 3);

/* ---------- frame ---------- */
initGameFrame({
  title: 'Light Cycles',
  emoji: '🏍️',
  difficulties: [
    { value: 'easy', label: 'Easy · 1 rival' },
    { value: 'medium', label: 'Medium · 2 rivals' },
    { value: 'hard', label: 'Hard · 3 rivals' }
  ],
  defaultDifficulty: 'easy',
  onDifficulty: function (value) { init(value); },
  onRestart: function () { init(state.diff); }
});

init('easy');
