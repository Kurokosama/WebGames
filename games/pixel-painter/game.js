/* ============================================================
   Pixel Painter — copy the target picture, pixel by pixel
   ============================================================ */

const BEST_KEY = 'best-pixel-painter';
const N = 16;
const CELL = 32;
const SIZE = N * CELL;

const PALETTE = [
  { key: 'r', color: '#ef476f' },
  { key: 'o', color: '#f78c6b' },
  { key: 'y', color: '#ffd166' },
  { key: 'g', color: '#06d6a0' },
  { key: 'c', color: '#4cc9f0' },
  { key: 'b', color: '#4361ee' },
  { key: 'p', color: '#9b5de5' },
  { key: 'k', color: '#2b2d42' }
];

const COLOR_MAP = {};
PALETTE.forEach((p) => { COLOR_MAP[p.key] = p.color; });

const DIFFS = {
  easy: { label: 'Easy · 90s', time: 90, mult: 1, patterns: ['heart', 'smiley'] },
  medium: { label: 'Medium · 80s', time: 80, mult: 1.2, patterns: ['heart', 'smiley', 'star'] },
  hard: { label: 'Hard · 70s', time: 70, mult: 1.5, patterns: ['heart', 'smiley', 'star', 'flower'] }
};

const PATTERN_LABELS = {
  heart: '❤️ Heart',
  smiley: '🙂 Smiley',
  star: '⭐ Star',
  flower: '🌸 Flower'
};

function blankGrid() {
  return Array.from({ length: N }, () => Array(N).fill(null));
}

function circlePainter(grid, cx, cy, radius, key) {
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      if (dx * dx + dy * dy <= radius * radius) grid[y][x] = key;
    }
  }
}

function buildHeart() {
  const grid = blankGrid();
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const px = (x + 0.5 - 7.5) / 6.4;
      const py = (y + 0.5 - 8.4) / 6.4;
      const val = Math.pow(px * px + py * py - 1, 3) - px * px * Math.pow(py, 3);
      if (val <= 0) grid[y][x] = 'r';
    }
  }
  return grid;
}

function buildSmiley() {
  const grid = blankGrid();
  circlePainter(grid, 8, 8, 7.1, 'y');
  circlePainter(grid, 5.2, 6.2, 1.05, 'k');
  circlePainter(grid, 10.8, 6.2, 1.05, 'k');
  for (let x = 4; x <= 11; x++) {
    const t = (x + 0.5 - 8) / 4.2;
    const mouthY = 10.2 + 2.2 * (1 - t * t);
    const y = Math.min(N - 1, Math.round(mouthY));
    if (Math.abs(t) <= 1) grid[y][x] = 'k';
  }
  return grid;
}

function buildStar() {
  const grid = blankGrid();
  const points = [];
  for (let i = 0; i < 10; i++) {
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const radius = i % 2 === 0 ? 7.4 : 3.2;
    points.push([8 + Math.cos(angle) * radius, 7.8 + Math.sin(angle) * radius]);
  }
  function inside(px, py) {
    let hit = false;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const xi = points[i][0];
      const yi = points[i][1];
      const xj = points[j][0];
      const yj = points[j][1];
      if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) hit = !hit;
    }
    return hit;
  }
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      if (inside(x + 0.5, y + 0.5)) grid[y][x] = 'y';
    }
  }
  return grid;
}

function buildFlower() {
  const grid = blankGrid();
  for (let i = 0; i < 5; i++) {
    const angle = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
    circlePainter(grid, 8 + Math.cos(angle) * 3.4, 6.6 + Math.sin(angle) * 3.4, 2.1, 'r');
  }
  circlePainter(grid, 8, 6.6, 1.7, 'y');
  for (let y = 9; y < N; y++) {
    grid[y][7] = 'g';
    grid[y][8] = 'g';
  }
  grid[12][5] = 'g';
  grid[13][6] = 'g';
  grid[11][10] = 'g';
  grid[12][9] = 'g';
  return grid;
}

const PATTERN_BUILDERS = {
  heart: buildHeart,
  smiley: buildSmiley,
  star: buildStar,
  flower: buildFlower
};

const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');
const targetCanvas = document.getElementById('target');
const targetCtx = targetCanvas.getContext('2d');

const state = {
  difficulty: 'easy',
  patternName: 'heart',
  target: null,
  grid: null,
  selected: 'r',
  time: 0,
  status: 'idle',
  score: 0,
  accuracy: 0,
  best: 0,
  timer: null,
  painting: false
};

function cfg() {
  return DIFFS[state.difficulty] || DIFFS.easy;
}

function readBest() {
  const n = Number(localStorage.getItem(BEST_KEY));
  return Number.isFinite(n) ? n : 0;
}

function accuracyPct() {
  let matches = 0;
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      if (state.grid[y][x] === state.target[y][x]) matches++;
    }
  }
  return (matches / (N * N)) * 100;
}

function liveScore() {
  return Math.round(state.accuracy * 10 * cfg().mult);
}

function updateHud() {
  document.getElementById('score').textContent = state.score;
  document.getElementById('time').textContent = Math.max(0, Math.ceil(state.time));
  document.getElementById('accuracy').textContent = Math.round(state.accuracy);
  document.getElementById('best').textContent = state.best;
  document.getElementById('pattern-name').textContent = 'Copy the picture: ' + PATTERN_LABELS[state.patternName];
}

function refreshAccuracy() {
  state.accuracy = accuracyPct();
  if (state.status === 'playing') state.score = liveScore();
}

function drawBoard() {
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const key = state.grid[y][x];
      ctx.fillStyle = key ? COLOR_MAP[key] : '#ffffff';
      ctx.fillRect(x * CELL, y * CELL, CELL, CELL);
    }
  }
  ctx.strokeStyle = 'rgba(51, 80, 94, 0.16)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= N; i++) {
    ctx.beginPath();
    ctx.moveTo(i * CELL + 0.5, 0);
    ctx.lineTo(i * CELL + 0.5, SIZE);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i * CELL + 0.5);
    ctx.lineTo(SIZE, i * CELL + 0.5);
    ctx.stroke();
  }
}

function drawTarget() {
  const cell = targetCanvas.width / N;
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const key = state.target[y][x];
      targetCtx.fillStyle = key ? COLOR_MAP[key] : '#f4f7f9';
      targetCtx.fillRect(x * cell, y * cell, cell, cell);
    }
  }
  targetCtx.strokeStyle = 'rgba(51, 80, 94, 0.12)';
  targetCtx.lineWidth = 1;
  for (let i = 0; i <= N; i++) {
    targetCtx.beginPath();
    targetCtx.moveTo(i * cell + 0.5, 0);
    targetCtx.lineTo(i * cell + 0.5, targetCanvas.height);
    targetCtx.stroke();
    targetCtx.beginPath();
    targetCtx.moveTo(0, i * cell + 0.5);
    targetCtx.lineTo(targetCanvas.width, i * cell + 0.5);
    targetCtx.stroke();
  }
}

function buildPalette() {
  const wrap = document.getElementById('palette');
  wrap.innerHTML = '';
  PALETTE.forEach((p) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'swatch' + (state.selected === p.key ? ' active' : '');
    btn.style.setProperty('--swatch', p.color);
    btn.dataset.key = p.key;
    btn.setAttribute('aria-label', 'Color ' + p.key);
    btn.textContent = state.selected === p.key ? '✓' : '';
    wrap.appendChild(btn);
  });
  const eraser = document.createElement('button');
  eraser.type = 'button';
  eraser.className = 'swatch eraser' + (state.selected === null ? ' active' : '');
  eraser.dataset.key = 'eraser';
  eraser.setAttribute('aria-label', 'Eraser');
  eraser.textContent = '⌫';
  wrap.appendChild(eraser);
}

function cellFromEvent(event) {
  const rect = canvas.getBoundingClientRect();
  const x = Math.floor(((event.clientX - rect.left) * SIZE) / rect.width);
  const y = Math.floor(((event.clientY - rect.top) * SIZE) / rect.height);
  if (x < 0 || y < 0 || x >= N || y >= N) return -1;
  return y * N + x;
}

function paintCell(index) {
  if (state.status !== 'playing' || index < 0) return false;
  const x = index % N;
  const y = Math.floor(index / N);
  if (state.grid[y][x] === state.selected) return false;
  state.grid[y][x] = state.selected;
  refreshAccuracy();
  updateHud();
  drawBoard();
  return true;
}

function clearGrid() {
  if (state.status !== 'playing') return;
  state.grid = blankGrid();
  refreshAccuracy();
  updateHud();
  drawBoard();
}

function tick() {
  if (state.status !== 'playing') return;
  state.time = Math.max(0, state.time - 0.1);
  updateHud();
  if (state.time <= 0) finish();
}

function finish() {
  if (state.status !== 'playing') return;
  state.status = 'over';
  if (state.timer) { clearInterval(state.timer); state.timer = null; }
  refreshAccuracy();
  const acc = Math.round(state.accuracy);
  let score = Math.round(state.accuracy * 10 * cfg().mult);
  if (acc === 100) score += 100;
  state.score = score;
  if (score > state.best) {
    state.best = score;
    localStorage.setItem(BEST_KEY, String(state.best));
  }
  updateHud();
  if (acc >= 95) burstConfetti();
  const title = acc >= 100 ? '🏆 Perfect Painting!' : acc >= 80 ? '🎉 Gorgeous!' : acc >= 50 ? '🖌️ Nice Work!' : '💡 Keep Practicing!';
  showModal(
    title,
    'You matched ' + acc + '% of the pixels (' + Math.round((acc / 100) * N * N) + ' of ' + N * N +
      ') for ' + score + ' points. Best score: ' + state.best + '.',
    'Play Again',
    () => init(state.difficulty)
  );
}

function init(diff) {
  if (state.timer) { clearInterval(state.timer); state.timer = null; }
  state.difficulty = DIFFS[diff] ? diff : 'easy';
  const patterns = cfg().patterns;
  state.patternName = shuffle(patterns)[0];
  state.target = PATTERN_BUILDERS[state.patternName]();
  state.grid = blankGrid();
  state.selected = 'r';
  state.time = cfg().time;
  state.status = 'playing';
  state.score = 0;
  state.accuracy = 0;
  state.best = readBest();
  hideModal();
  buildPalette();
  drawTarget();
  drawBoard();
  updateHud();
  state.timer = setInterval(tick, 100);
}

function wireEvents() {
  canvas.addEventListener('pointerdown', (event) => {
    if (state.status !== 'playing') return;
    event.preventDefault();
    state.painting = true;
    if (canvas.setPointerCapture) canvas.setPointerCapture(event.pointerId);
    paintCell(cellFromEvent(event));
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!state.painting) return;
    paintCell(cellFromEvent(event));
  });
  if (typeof window.addEventListener === 'function') {
    window.addEventListener('pointerup', () => { state.painting = false; });
  }
  canvas.addEventListener('pointerleave', () => { state.painting = false; });

  document.getElementById('palette').addEventListener('click', (event) => {
    const btn = event.target.closest('.swatch');
    if (!btn) return;
    state.selected = btn.dataset.key === 'eraser' ? null : btn.dataset.key;
    buildPalette();
  });

  document.getElementById('clear-btn').addEventListener('click', () => {
    if (state.status !== 'playing') return;
    state.grid = blankGrid();
    refreshAccuracy();
    updateHud();
    drawBoard();
  });

  document.getElementById('done-btn').addEventListener('click', () => finish());
}

wireEvents();

initGameFrame({
  title: 'Pixel Painter',
  emoji: '🎨',
  difficulties: [
    { value: 'easy', label: DIFFS.easy.label },
    { value: 'medium', label: DIFFS.medium.label },
    { value: 'hard', label: DIFFS.hard.label }
  ],
  defaultDifficulty: 'easy',
  onDifficulty: (value) => init(value),
  onRestart: () => init(state.difficulty)
});

init('easy');
