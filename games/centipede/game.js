'use strict';

/* Centipede — arcade classic: shoot the wiggly chain before it reaches you. */

const W = 640;
const H = 700;
const CELL = 30;
const COLS = 20;
const ROWS = 17;
const OX = 20;
const OY = 44;
const PLAYER_Y = OY + ROWS * CELL + 34;
const BEST_KEY = 'best-centipede';

const DIFFS = {
  easy: { speed: 230, segments: 6, mushrooms: 32, fireRate: 0.24 },
  medium: { speed: 170, segments: 8, mushrooms: 44, fireRate: 0.2 },
  hard: { speed: 120, segments: 10, mushrooms: 54, fireRate: 0.16 }
};

const CAP_COLORS = ['#ff8fab', '#ffd166', '#7ef0b8', '#9bbef0', '#c7a4f0', '#ffa94d'];
let state = null;
let ctx = null;
let rafId = 0;
let lastTime = 0;

function cellCenter(col, row) {
  return { x: OX + col * CELL + CELL / 2, y: OY + row * CELL + CELL / 2 };
}

function keyOf(col, row) {
  return col + ',' + row;
}

function setupCanvas() {
  const canvas = $('#canvas');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

/* ---------- world ---------- */

function buildMushrooms(count) {
  const set = new Set();
  let guard = 0;
  while (set.size < count && guard++ < 4000) {
    const col = randInt(1, COLS - 2);
    const row = randInt(1, ROWS - 4);
    set.add(keyOf(col, row));
  }
  return set;
}

function spawnChains(wave) {
  const baseLen = DIFFS[state.diff].segments + (wave - 1) * 2;
  const chains = [];
  for (let c = 0; c < 2; c++) {
    const len = Math.max(4, Math.floor(baseLen / 2));
    const dir = c === 0 ? 1 : -1;
    const startCol = c === 0 ? 2 : COLS - 3;
    const segments = [];
    for (let i = 0; i < len; i++) {
      segments.push({ col: Math.max(0, Math.min(COLS - 1, startCol - dir * i)), row: 0 });
    }
    chains.push({ segments, dir, speedMul: 1 });
  }
  return chains;
}

function resetWorld(keepScore) {
  state.mushrooms = buildMushrooms(DIFFS[state.diff].mushrooms + (state.wave - 1) * 4);
  state.chains = spawnChains(state.wave);
  state.bullets = [];
  state.particles = [];
  state.moveTimer = 0;
  state.fireTimer = 0;
  state.flash = 0;
  state.playerX = W / 2;
  if (!keepScore) state.score = 0;
  updateStats();
}

function startRound() {
  state.lives = 3;
  state.wave = 1;
  state.score = 0;
  state.phase = 'playing';
  state.gameOver = false;
  hideModal();
  resetWorld(false);
  banner('Wave 1 — shoot every segment!');
}

function nextWave() {
  state.wave++;
  state.moveTimer = 0;
  state.chains = spawnChains(state.wave);
  state.bullets = [];
  state.flash = 0;
  updateStats();
  banner('Wave ' + state.wave + ' — they are getting faster!');
  burstAt(W / 2, OY + 60, ['#7ef0b8', '#ffd166', '#ff8fab'], 26);
}

/* ---------- movement ---------- */

function stepChains() {
  for (const chain of state.chains) {
    const head = chain.segments[0];
    if (!head) continue;
    let nextCol = head.col + chain.dir;
    let nextRow = head.row;
    let hitWall = nextCol < 0 || nextCol >= COLS;
    let hitMushroom = !hitWall && state.mushrooms.has(keyOf(nextCol, head.row));

    if (hitWall || hitMushroom) {
      chain.dir *= -1;
      nextCol = head.col;
      nextRow = head.row + 1;
      if (nextRow >= ROWS - 1) {
        loseLife();
        return;
      }
    }

    const newSegments = [{ col: nextCol, row: nextRow }].concat(chain.segments.slice(0, chain.segments.length - 1));
    chain.segments = newSegments;
  }
}

function loseLife() {
  if (state.phase !== 'playing') return;
  state.lives--;
  state.flash = 0.45;
  burstAt(state.playerX, PLAYER_Y, ['#ff8fab', '#ff6b6b', '#ffd166'], 30);
  updateStats();
  if (state.lives <= 0) {
    endGame();
    return;
  }
  state.chains = spawnChains(state.wave);
  state.bullets = [];
  banner('Ouch! A centipede got through — ' + state.lives + ' lives left.');
}

/* ---------- shooting ---------- */

function fire() {
  if (state.phase !== 'playing') return;
  if (state.fireTimer > 0) return;
  state.fireTimer = DIFFS[state.diff].fireRate;
  state.bullets.push({ x: state.playerX, y: PLAYER_Y - 18, vy: -680 });
}

function hitAt(x, y) {
  const col = Math.floor((x - OX) / CELL);
  const row = Math.floor((y - OY) / CELL);
  return { col, row, key: keyOf(col, row) };
}

function processBullets(dt) {
  for (const bullet of state.bullets) {
    bullet.y += bullet.vy * dt;
  }
  const remaining = [];
  for (const bullet of state.bullets) {
    if (bullet.y < OY - 10) continue;
    const cell = hitAt(bullet.x, bullet.y);
    const chainHit = findSegment(cell.col, cell.row);
    if (chainHit) {
      shootSegment(chainHit.chainIndex, chainHit.segIndex);
      burstAt(bullet.x, bullet.y, ['#7ef0b8', '#d4ffe9', '#ffd166'], 14);
      continue;
    }
    if (state.mushrooms.has(cell.key)) {
      state.mushrooms.delete(cell.key);
      state.score += 1;
      burstAt(bullet.x, bullet.y, ['#ff8fab', '#ffd166', '#ffffff'], 10);
      updateStats();
      continue;
    }
    remaining.push(bullet);
  }
  state.bullets = remaining;
}

function findSegment(col, row) {
  for (let ci = 0; ci < state.chains.length; ci++) {
    const segs = state.chains[ci].segments;
    for (let si = 0; si < segs.length; si++) {
      if (segs[si].col === col && segs[si].row === row) return { chainIndex: ci, segIndex: si };
    }
  }
  return null;
}

function shootSegment(chainIndex, segIndex) {
  const chain = state.chains[chainIndex];
  const seg = chain.segments[segIndex];
  state.score += 10 * (state.wave);
  state.mushrooms.add(keyOf(seg.col, seg.row));
  if (chain.segments.length === 1) {
    state.chains.splice(chainIndex, 1);
  } else if (segIndex === 0) {
    chain.segments.shift();
  } else if (segIndex === chain.segments.length - 1) {
    chain.segments.pop();
  } else {
    const left = chain.segments.slice(0, segIndex);
    const right = chain.segments.slice(segIndex + 1).map((s, i) => ({ col: Math.min(COLS - 1, s.col), row: s.row }));
    state.chains.splice(chainIndex, 1, { segments: left, dir: chain.dir, speedMul: 1 }, { segments: right, dir: -chain.dir, speedMul: 1 });
  }
  state.flash = Math.min(state.flash + 0.06, 0.2);
  updateStats();
  if (state.chains.length === 0) {
    banner('Wave cleared! 🎉');
    setTimeout(() => {
      if (state && state.phase === 'playing') nextWave();
    }, 900);
  }
}

/* ---------- particles/effects ---------- */

function burstAt(x, y, colors, count) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const speed = 50 + Math.random() * 220;
    state.particles.push({
      x, y,
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed,
      life: 0.5 + Math.random() * 0.6,
      color: colors[randInt(0, colors.length - 1)],
      size: 2 + Math.random() * 4
    });
  }
}

/* ---------- draw ---------- */

function drawMushroom(cx, cy, color) {
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath();
  ctx.ellipse(cx, cy + 10, 12, 4, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#f3ead7';
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(cx - 4, cy - 1, 8, 12, 3) : ctx.rect(cx - 4, cy - 1, 8, 12);
  ctx.fill();

  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(cx, cy - 2, 11, Math.PI, 0);
  ctx.fill();

  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath();
  ctx.arc(cx - 4, cy - 5, 2, 0, Math.PI * 2);
  ctx.arc(cx + 3, cy - 3, 1.6, 0, Math.PI * 2);
  ctx.fill();
}

function drawCentipede() {
  const colors = ['#7ef0b8', '#5ddca2', '#3fbf85'];
  for (const chain of state.chains) {
    chain.segments.forEach((seg, i) => {
      const p = cellCenter(seg.col, seg.row);
      const r = 11;
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath();
      ctx.ellipse(p.x, p.y + 7, r, 5, 0, 0, Math.PI * 2);
      ctx.fill();

      const g = ctx.createRadialGradient(p.x - 3, p.y - 4, 2, p.x, p.y, r + 4);
      g.addColorStop(0, '#d8ffe9');
      g.addColorStop(1, colors[i % colors.length]);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(22, 80, 55, 0.35)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.strokeStyle = '#2f7a58';
      ctx.lineWidth = 2;
      for (let k = 0; k < 3; k++) {
        const lx = p.x - 7 + k * 7;
        ctx.beginPath();
        ctx.moveTo(lx, p.y + 8);
        ctx.lineTo(lx - 4, p.y + 14);
        ctx.stroke();
      }

      if (i === 0) {
        ctx.fillStyle = '#123a2a';
        ctx.beginPath();
        ctx.arc(p.x - 3, p.y - 2, 2.2, 0, Math.PI * 2);
        ctx.arc(p.x + 4, p.y - 2, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    });
  }
}

function drawPlayer() {
  const x = state.playerX;
  const y = PLAYER_Y;
  ctx.save();
  ctx.translate(x, y);

  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(0, 18, 20, 6, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#4dabf7';
  ctx.beginPath();
  ctx.moveTo(0, -20);
  ctx.lineTo(16, 14);
  ctx.lineTo(0, 7);
  ctx.lineTo(-16, 14);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#cfeaff';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#ffd166';
  ctx.beginPath();
  ctx.arc(0, -2, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawHUD() {
  ctx.fillStyle = '#0c1526';
  ctx.fillRect(0, 0, W, 34);
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.font = '700 15px "Baloo 2", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('SCORE ' + state.score, 18, 23);
  ctx.textAlign = 'center';
  ctx.fillText('WAVE ' + state.wave, W / 2, 23);
  ctx.textAlign = 'right';
  ctx.fillText('LIVES ' + '❤️'.repeat(Math.max(0, state.lives)), W - 18, 23);
}

function draw() {
  ctx.fillStyle = '#101b31';
  ctx.fillRect(0, 0, W, H);

  const grad = ctx.createLinearGradient(0, OY, 0, OY + ROWS * CELL);
  grad.addColorStop(0, '#16233f');
  grad.addColorStop(1, '#1c2f4d');
  ctx.fillStyle = grad;
  ctx.fillRect(OX, OY, COLS * CELL, ROWS * CELL);

  ctx.strokeStyle = 'rgba(126, 240, 184, 0.07)';
  ctx.lineWidth = 1;
  for (let c = 0; c <= COLS; c++) {
    ctx.beginPath();
    ctx.moveTo(OX + c * CELL, OY);
    ctx.lineTo(OX + c * CELL, OY + ROWS * CELL);
    ctx.stroke();
  }
  for (let r = 0; r <= ROWS; r++) {
    ctx.beginPath();
    ctx.moveTo(OX, OY + r * CELL);
    ctx.lineTo(OX + COLS * CELL, OY + r * CELL);
    ctx.stroke();
  }

  for (const key of state.mushrooms) {
    const parts = key.split(',');
    const p = cellCenter(Number(parts[0]), Number(parts[1]));
    drawMushroom(p.x, p.y, CAP_COLORS[(Number(parts[0]) + Number(parts[1])) % CAP_COLORS.length]);
  }

  drawCentipede();

  for (const bullet of state.bullets) {
    ctx.fillStyle = '#fff3b0';
    ctx.beginPath();
    ctx.arc(bullet.x, bullet.y, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 243, 176, 0.35)';
    ctx.beginPath();
    ctx.arc(bullet.x, bullet.y + 8, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  drawPlayer();

  for (const p of state.particles) {
    ctx.globalAlpha = Math.max(0, Math.min(1, p.life));
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
  }
  ctx.globalAlpha = 1;

  if (state.flash > 0) {
    ctx.fillStyle = 'rgba(255, 90, 90, ' + Math.min(0.35, state.flash) + ')';
    ctx.fillRect(0, 0, W, H);
  }

  drawHUD();
}

/* ---------- loop ---------- */

function loop(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000 || 0.016);
  lastTime = now;
  if (state && state.phase === 'playing') {
    state.fireTimer = Math.max(0, state.fireTimer - dt);
    state.moveTimer += dt;
    const interval = (DIFFS[state.diff].speed / 1000) / (1 + (state.wave - 1) * 0.08);
    if (state.moveTimer >= interval) {
      state.moveTimer = 0;
      stepChains();
    }
    processBullets(dt);
    state.flash = Math.max(0, state.flash - dt);

    state.particles.forEach((p) => {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 240 * dt;
      p.life -= dt;
    });
    state.particles = state.particles.filter((p) => p.life > 0);
  }
  draw();
  rafId = requestAnimationFrame(loop);
}

/* ---------- game flow ---------- */

function updateStats() {
  $('#score').textContent = String(state.score || 0);
  $('#wave').textContent = String(state.wave || 1);
  $('#lives').textContent = '❤️'.repeat(Math.max(0, state.lives || 0)) || '💀';
  $('#best').textContent = state.best === null ? '—' : String(state.best);
}

function endGame() {
  state.phase = 'over';
  state.gameOver = true;
  if (state.best === null || state.score > state.best) {
    state.best = state.score;
    localStorage.setItem(BEST_KEY, String(state.best));
  }
  updateStats();
  burstAt(W / 2, OY + ROWS * CELL / 2, ['#ff8fab', '#ffd166', '#7ef0b8', '#9bbef0'], 40);
  showModal('🐛 Game over!', 'The centipede got through! You scored ' + state.score + ' points and reached wave ' + state.wave + '. Best score: ' + state.best + '.', 'Play Again', () => init(state.diff));
}

function banner(text) {
  $('#banner').textContent = text;
}

function pointerX(ev) {
  const rect = $('#canvas').getBoundingClientRect();
  const x = ((ev.clientX - rect.left) / rect.width) * W;
  return Math.max(OX + 18, Math.min(W - OX - 18, x));
}

function init(diff) {
  const key = DIFFS[diff] ? diff : 'easy';
  const bestRaw = parseInt(localStorage.getItem(BEST_KEY), 10);
  cancelAnimationFrame(rafId);
  state = {
    diff: key,
    best: Number.isFinite(bestRaw) && bestRaw > 0 ? bestRaw : null,
    phase: 'playing',
    score: 0,
    wave: 1,
    lives: 3,
    playerX: W / 2,
    mushrooms: new Set(),
    chains: [],
    bullets: [],
    particles: [],
    moveTimer: 0,
    fireTimer: 0,
    flash: 0,
    gameOver: false
  };
  setupCanvas();
  startRound();
  lastTime = performance.now();
  rafId = requestAnimationFrame(loop);
}

initGameFrame({
  title: 'Centipede',
  difficulties: [
    { value: 'easy', label: 'Easy' },
    { value: 'medium', label: 'Medium' },
    { value: 'hard', label: 'Hard' }
  ],
  defaultDifficulty: 'easy',
  onDifficulty: (d) => init(d),
  onRestart: () => { if (state) init(state.diff); }
});

$('#canvas').addEventListener('pointermove', (ev) => {
  if (!state || state.phase !== 'playing') return;
  state.playerX = pointerX(ev);
});
$('#canvas').addEventListener('pointerdown', (ev) => {
  if (!state || state.phase !== 'playing') return;
  ev.preventDefault();
  state.playerX = pointerX(ev);
  fire();
});

document.addEventListener('keydown', (ev) => {
  if (!state || state.phase !== 'playing') return;
  if (ev.code === 'ArrowLeft' || ev.code === 'KeyA') {
    state.playerX = Math.max(OX + 18, state.playerX - 34);
    ev.preventDefault();
  } else if (ev.code === 'ArrowRight' || ev.code === 'KeyD') {
    state.playerX = Math.min(W - OX - 18, state.playerX + 34);
    ev.preventDefault();
  } else if (ev.code === 'Space') {
    ev.preventDefault();
    fire();
  }
});

init('easy');
