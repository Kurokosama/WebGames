'use strict';

/* Pipe Puzzle — rotate every tile until all pipe ends meet.
   The board is a random spanning tree, so exactly one layout has no leaks. */

const N_BIT = 1;
const E_BIT = 2;
const S_BIT = 4;
const W_BIT = 8;
const BOARD = 560;

const DIRS = [
  { dx: 0, dy: -1, bit: N_BIT, opposite: S_BIT },
  { dx: 1, dy: 0, bit: E_BIT, opposite: W_BIT },
  { dx: 0, dy: 1, bit: S_BIT, opposite: N_BIT },
  { dx: -1, dy: 0, bit: W_BIT, opposite: E_BIT }
];

const DIFFS = {
  easy: { size: 5 },
  medium: { size: 6 },
  hard: { size: 7 }
};

const BEST_KEY = 'best-pipe-puzzle';
const HINT_KEY = 'hint-pipe-puzzle';

let state = null;
let canvas = null;
let ctx = null;

function rotateMask(mask, quarter) {
  const q = ((quarter % 4) + 4) % 4;
  return ((mask << q) | (mask >> (4 - q))) & 15;
}

function maskBits(mask) {
  const bits = [];
  if (mask & N_BIT) bits.push(0);
  if (mask & E_BIT) bits.push(1);
  if (mask & S_BIT) bits.push(2);
  if (mask & W_BIT) bits.push(3);
  return bits;
}

function makeTree(size) {
  const masks = new Array(size * size).fill(0);
  const visited = new Array(size * size).fill(false);
  const start = randInt(0, size * size - 1);
  const stack = [start];
  visited[start] = true;
  while (stack.length) {
    const cellIndex = stack[stack.length - 1];
    const [cx, cy] = [cellIndex % size, Math.floor(cellIndex / size)];
    const options = [];
    DIRS.forEach((dir) => {
      const nx = cx + dir.dx;
      const ny = cy + dir.dy;
      if (nx < 0 || ny < 0 || nx >= size || ny >= size) return;
      const ni = ny * size + nx;
      if (!visited[ni]) options.push({ dir, ni });
    });
    if (!options.length) {
      stack.pop();
      continue;
    }
    const choice = options[randInt(0, options.length - 1)];
    masks[cellIndex] |= choice.dir.bit;
    masks[choice.ni] |= choice.dir.opposite;
    visited[choice.ni] = true;
    stack.push(choice.ni);
  }
  return masks;
}

function buildPuzzle(size) {
  const base = makeTree(size);
  const rotations = base.map(() => randInt(0, 3));
  const total = base.reduce((sum, m) => sum + maskBits(m).length, 0) / 2;
  let solved = true;
  for (let i = 0; i < base.length && solved; i++) {
    if (rotateMask(base[i], rotations[i]) !== base[i]) solved = false;
  }
  if (solved) rotations[0] = (rotations[0] + 1) % 4;
  return { base, rotations, total, size };
}

function rotateCell(index) {
  if (state.solved) return;
  state.rotations[index] = (state.rotations[index] + 1) % 4;
  state.fromAngle[index] = state.angle[index];
  state.angle[index] -= Math.PI / 2;
  state.anim[index] = performance.now();
  state.moves++;
  state.hintCell = null;
  state.message = 'Turning…';
  updateStats();
  const solved = isSolved();
  if (solved) win();
}

function currentMask(index) {
  return rotateMask(state.base[index], state.rotations[index]);
}

function leaks() {
  let count = 0;
  for (let i = 0; i < state.base.length; i++) {
    const mask = currentMask(i);
    const [cx, cy] = [i % state.size, Math.floor(i / state.size)];
    maskBits(mask).forEach((dirIndex) => {
      const dir = DIRS[dirIndex];
      const nx = cx + dir.dx;
      const ny = cy + dir.dy;
      if (nx < 0 || ny < 0 || nx >= state.size || ny >= state.size) { count++; return; }
      if (!(currentMask(ny * state.size + nx) & dir.opposite)) count++;
    });
  }
  return count;
}

function isSolved() {
  return leaks() === 0 && state.base.length > 0;
}

function updateStats() {
  const moves = $('#moves');
  if (!moves) return;
  moves.textContent = String(state.moves);
  const leakCount = leaks();
  $('#leaks').textContent = String(leakCount);
  $('#best').textContent = state.best == null ? '—' : state.best + ' turns';
  const message = $('#message');
  if (message) {
    if (state.solved) message.textContent = 'Water flows through every pipe — you win!';
    else if (leakCount === 0) message.textContent = 'Almost — give the pipes one more look!';
    else message.textContent = leakCount === 1 ? 'One leak left — keep turning!' : leakCount + ' leaks — keep turning!';
  }
}

function win() {
  state.solved = true;
  const best = state.best == null || state.moves < state.best ? state.moves : state.best;
  state.best = best;
  localStorage.setItem(BEST_KEY, String(best));
  updateStats();
  burstConfetti();
  sparkleBurst();
  setTimeout(() => {
    if (!state || !state.solved) return;
    showModal('💧 Water flows!', `Every pipe connects after ${state.moves} turns. Best: ${best} turns.`, 'Play Again', () => init(state.diff));
  }, 700);
}

function sparkleBurst() {
  const cx = BOARD / 2;
  const cy = BOARD / 2;
  for (let i = 0; i < 26; i++) {
    state.particles.push({
      x: cx + randInt(-180, 180),
      y: cy + randInt(-160, 160),
      vx: randInt(-40, 40) / 60,
      vy: randInt(-90, -30) / 60,
      life: 1,
      size: randInt(3, 7)
    });
  }
}

function fitCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = BOARD * dpr;
  canvas.height = BOARD * dpr;
  ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function drawTile(index, now) {
  const size = state.size;
  const cellSize = BOARD / size;
  const [cx, cy] = [index % size, Math.floor(index / size)];
  const x = cx * cellSize;
  const y = cy * cellSize;
  const centerX = x + cellSize / 2;
  const centerY = y + cellSize / 2;
  const progress = state.anim[index] ? Math.min(1, (now - state.anim[index]) / 150) : 1;
  const eased = 1 - Math.pow(1 - progress, 3);
  const angle = state.anim[index]
    ? state.fromAngle[index] + eased * (state.angle[index] - state.fromAngle[index])
    : state.angle[index];

  ctx.save();
  ctx.translate(centerX, centerY);
  ctx.rotate(angle);

  const bitCount = maskBits(state.base[index]).length;
  const solvedStyle = state.solved;
  const outer = solvedStyle ? 'rgba(21, 128, 96, 0.95)' : 'rgba(64, 128, 178, 0.92)';
  const inner = solvedStyle ? '#8df3c9' : '#c9ecff';
  const width = cellSize * 0.24;

  ctx.lineCap = 'round';
  ctx.lineWidth = width;
  ctx.strokeStyle = outer;
  maskBits(state.base[index]).forEach((dirIndex) => {
    const dir = DIRS[dirIndex];
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(dir.dx * cellSize / 2, dir.dy * cellSize / 2);
    ctx.stroke();
  });

  ctx.lineWidth = width * 0.58;
  ctx.strokeStyle = inner;
  maskBits(state.base[index]).forEach((dirIndex) => {
    const dir = DIRS[dirIndex];
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(dir.dx * cellSize / 2 * 0.97, dir.dy * cellSize / 2 * 0.97);
    ctx.stroke();
  });

  ctx.beginPath();
  ctx.arc(0, 0, width * 0.5, 0, Math.PI * 2);
  ctx.fillStyle = outer;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, 0, width * 0.28, 0, Math.PI * 2);
  ctx.fillStyle = inner;
  ctx.fill();

  if (state.solved) {
    ctx.lineWidth = width * 0.2;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.setLineDash([cellSize * 0.16, cellSize * 0.2]);
    ctx.lineDashOffset = -(now / 45) % (cellSize * 0.36);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -cellSize / 2 * 0.9);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.restore();
}

function draw(now) {
  const size = state.size;
  const cellSize = BOARD / size;
  ctx.clearRect(0, 0, BOARD, BOARD);

  const bg = ctx.createLinearGradient(0, 0, BOARD, BOARD);
  bg.addColorStop(0, '#e8f6ff');
  bg.addColorStop(0.5, '#d8ecfb');
  bg.addColorStop(1, '#c7e3f7');
  ctx.fillStyle = bg;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(0, 0, BOARD, BOARD, 28);
  else ctx.rect(0, 0, BOARD, BOARD);
  ctx.fill();

  for (let i = 0; i < size * size; i++) {
    const x = (i % size) * cellSize;
    const y = Math.floor(i / size) * cellSize;
    ctx.fillStyle = i === state.hintCell ? 'rgba(255, 238, 150, 0.9)' : 'rgba(255, 255, 255, 0.32)';
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x + 2, y + 2, cellSize - 4, cellSize - 4, cellSize * 0.18);
    else ctx.rect(x + 2, y + 2, cellSize - 4, cellSize - 4);
    ctx.fill();
  }

  for (let i = 0; i < size * size; i++) drawTile(i, now);

  state.particles.forEach((p) => {
    p.x += p.vx;
    p.y += p.vy;
    p.life -= 0.012;
    ctx.globalAlpha = Math.max(0, p.life);
    ctx.fillStyle = '#7be0b8';
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.globalAlpha = 1;
  state.particles = state.particles.filter((p) => p.life > 0);
}

let animationId = null;

function loop(now) {
  if (!state) return;
  state.anim.forEach((stamp, index) => {
    if (stamp && now - stamp >= 150) state.anim[index] = 0;
  });
  draw(now);
  animationId = requestAnimationFrame(loop);
}

function canvasCell(event) {
  const rect = canvas.getBoundingClientRect();
  const x = ((event.clientX - rect.left) / rect.width) * BOARD;
  const y = ((event.clientY - rect.top) / rect.height) * BOARD;
  const cellSize = BOARD / state.size;
  const col = Math.floor(x / cellSize);
  const row = Math.floor(y / cellSize);
  if (col < 0 || row < 0 || col >= state.size || row >= state.size) return -1;
  return row * state.size + col;
}

function hint() {
  if (!state || state.solved) return;
  if (localStorage.getItem(HINT_KEY) === 'used') {
    $('#message').textContent = 'You already used your hint on this board.';
    return;
  }
  for (let i = 0; i < state.base.length; i++) {
    const mask = currentMask(i);
    const [cx, cy] = [i % state.size, Math.floor(i / state.size)];
    let bad = false;
    maskBits(mask).forEach((dirIndex) => {
      const dir = DIRS[dirIndex];
      const nx = cx + dir.dx;
      const ny = cy + dir.dy;
      if (nx < 0 || ny < 0 || nx >= state.size || ny >= state.size) bad = true;
      else if (!(currentMask(ny * state.size + nx) & dir.opposite)) bad = true;
    });
    if (bad) {
      localStorage.setItem(HINT_KEY, 'used');
      state.hintCell = i;
      $('#message').textContent = 'Hint: the glowing tile is out of line.';
      setTimeout(() => { if (state) { state.hintCell = null; updateStats(); } }, 1800);
      return;
    }
  }
}

function onRotate(event) {
  if (!state || state.solved) return;
  const index = canvasCell(event);
  if (index < 0) return;
  state.anim[index] = performance.now();
  rotateCell(index);
}

function init(diff) {
  const key = DIFFS[diff] ? diff : 'easy';
  const cfg = DIFFS[key];
  const puzzle = buildPuzzle(cfg.size);
  const bestRaw = parseInt(localStorage.getItem(BEST_KEY), 10);
  state = {
    diff: key,
    size: cfg.size,
    base: puzzle.base,
    rotations: puzzle.rotations,
    angle: new Array(puzzle.base.length).fill(0),
    fromAngle: new Array(puzzle.base.length).fill(0),
    anim: new Array(puzzle.base.length).fill(0),
    moves: 0,
    best: Number.isFinite(bestRaw) && bestRaw > 0 ? bestRaw : null,
    solved: false,
    hintCell: null,
    particles: []
  };
  localStorage.removeItem(HINT_KEY);
  hideModal();
  fitCanvas();
  updateStats();
  if (!animationId) animationId = requestAnimationFrame(loop);
}

canvas = $('#canvas');
canvas.addEventListener('pointerdown', onRotate);
$('#hint-btn').addEventListener('click', hint);

initGameFrame({
  title: 'Pipe Puzzle',
  emoji: '🔧',
  difficulties: [
    { value: 'easy', label: 'Easy · 5×5' },
    { value: 'medium', label: 'Medium · 6×6' },
    { value: 'hard', label: 'Hard · 7×7' }
  ],
  defaultDifficulty: 'easy',
  onDifficulty: (d) => init(d),
  onRestart: () => { if (state) init(state.diff); }
});

init('easy');
