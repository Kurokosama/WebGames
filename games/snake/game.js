'use strict';

const COLS = 20;
const ROWS = 20;
const CELL = 22;
const canvas = $('#canvas');
const ctx = canvas.getContext('2d');
canvas.width = COLS * CELL;
canvas.height = ROWS * CELL;

const DIFFS = {
  easy: { speed: 280, fastest: 200, step: 1.5, lives: 5, wrap: true, trim: true },
  medium: { speed: 200, fastest: 130, step: 2.5, lives: 3 },
  hard: { speed: 130, fastest: 80, step: 3, lives: 2 }
};

let state = null;
let timer = null;
let sessionBest = 0;
let lastStep = 0; // when the snake last moved, for smooth drawing
let crumbs = [];
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

function init(diff) {
  clearTimeout(timer);
  state = {
    diff,
    lives: DIFFS[diff].lives,
    snake: [{ x: 10, y: 10 }],
    dir: { x: 1, y: 0 },
    nextDir: { x: 1, y: 0 },
    food: null,
    score: 0,
    paused: false,
    over: false,
    speed: DIFFS[diff].speed,
    queued: null,
    bonus: null,
    eaten: 0,
    from: null
  };
  crumbs = [];
  spawnFood();
  $('#score').textContent = '0';
  $('#best').textContent = sessionBest;
  updateLives();
  draw();
  schedule();
}

function schedule() {
  clearTimeout(timer);
  if (state.over || state.paused) return;
  timer = setTimeout(tick, state.speed);
}

function tick() {
  if (state.paused || state.over) return;
  state.dir = state.nextDir;
  if (state.queued) { state.nextDir = state.queued; state.queued = null; }
  const head = {
    x: state.snake[0].x + state.dir.x,
    y: state.snake[0].y + state.dir.y
  };
  if (DIFFS[state.diff].wrap) {
    head.x = (head.x + COLS) % COLS;
    head.y = (head.y + ROWS) % ROWS;
  }

  // wall collision
  if (head.x < 0 || head.x >= COLS || head.y < 0 || head.y >= ROWS) return loseLife();
  // self collision (ignore tail if not growing)
  const eating = head.x === state.food.x && head.y === state.food.y;
  const body = eating ? state.snake : state.snake.slice(0, -1);
  const bite = body.findIndex((s) => s.x === head.x && s.y === head.y);
  if (bite >= 0) {
    if (!DIFFS[state.diff].trim) return loseLife();
    state.snake.length = bite;
  }

  state.from = state.snake.map((s) => ({ x: s.x, y: s.y }));
  lastStep = now();
  state.snake.unshift(head);
  if (state.bonus && head.x === state.bonus.x && head.y === state.bonus.y) {
    state.score += 3;
    burst(head, '#ffd43b');
    state.bonus = null;
    $('#score').textContent = state.score;
  } else if (state.bonus && --state.bonus.steps <= 0) {
    state.bonus = null;
  }
  if (eating) {
    burst(head, '#ff7e67');
    state.eaten++;
    state.score++;
    $('#score').textContent = state.score;
    if (state.score > sessionBest) {
      sessionBest = state.score;
      $('#best').textContent = sessionBest;
    }
    // speed up a little
    state.speed = Math.max(DIFFS[state.diff].fastest, state.speed - DIFFS[state.diff].step);
    spawnFood();
    if (state.eaten % 5 === 0) spawnBonus();
  } else {
    state.snake.pop();
  }
  draw();
  schedule();
}

function spawnFood() {
  const free = [];
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      if (!state.snake.some((s) => s.x === x && s.y === y)) free.push({ x, y });
    }
  }
  if (free.length === 0) return gameOver(); // board full = win
  state.food = pick(free);
}

// a golden star that only waits a little while
function spawnBonus() {
  for (let tries = 0; tries < 60; tries++) {
    const spot = { x: randInt(1, COLS - 2), y: randInt(1, ROWS - 2) };
    const taken = state.snake.concat(state.food).some((s) => s.x === spot.x && s.y === spot.y);
    if (!taken) { state.bonus = { x: spot.x, y: spot.y, steps: 45 }; return; }
  }
}

function burst(cell, color) {
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    crumbs.push({ x: (cell.x + 0.5) * CELL, y: (cell.y + 0.5) * CELL, vx: Math.cos(a) * 2.4, vy: Math.sin(a) * 2.4, life: 22, color });
  }
}

function loseLife() {
  if (!state || state.over) return;
  if (state.lives <= 1) {
    state.lives = 0;
    updateLives();
    gameOver();
    return;
  }
  state.lives--;
  updateLives();
  state.snake = [{ x: 10, y: 10 }];
  state.dir = { x: 1, y: 0 };
  state.nextDir = { x: 1, y: 0 };
  state.queued = null;
  state.from = null;
  state.speed = Math.min(DIFFS[state.diff].speed, state.speed + 20);
  if (state.food && state.food.x === 10 && state.food.y === 10) spawnFood();
  draw();
  schedule();
}

function updateLives() {
  const el = $('#lives');
  if (el) el.textContent = String(state.lives);
}

function gameOver() {
  state.over = true;
  clearTimeout(timer);
  const isWin = state.score >= COLS * ROWS - 1;
  if (isWin) {
    burstConfetti();
    showModal('🏆 Incredible!', 'You filled the whole board!', 'Play Again', () => init(state.diff));
  } else {
    showModal('😅 Game Over', `You scored ${state.score} point${state.score === 1 ? '' : 's'}!`, 'Play Again', () => init(state.diff));
  }
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // subtle grid
  ctx.strokeStyle = 'rgba(76,175,155,0.12)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= COLS; i++) {
    ctx.beginPath(); ctx.moveTo(i * CELL, 0); ctx.lineTo(i * CELL, canvas.height); ctx.stroke();
  }
  for (let i = 0; i <= ROWS; i++) {
    ctx.beginPath(); ctx.moveTo(0, i * CELL); ctx.lineTo(canvas.width, i * CELL); ctx.stroke();
  }

  if (state.bonus) {
    const glow = 1 + Math.sin(now() / 130) * 0.12;
    ctx.font = `${Math.round(CELL * glow)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('⭐', (state.bonus.x + 0.5) * CELL, (state.bonus.y + 0.5) * CELL);
    ctx.textBaseline = 'alphabetic';
  }

  // food
  if (state.food) {
    ctx.fillStyle = '#ff7e67';
    ctx.beginPath();
    ctx.arc(state.food.x * CELL + CELL / 2, state.food.y * CELL + CELL / 2, CELL / 2 - 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2e7d32';
    ctx.beginPath();
    ctx.arc(state.food.x * CELL + CELL / 2, state.food.y * CELL + CELL / 2 - CELL / 2 + 3, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  // snake
  const t = state.over || state.paused ? 1 : Math.min(1, (now() - lastStep) / state.speed);
  for (let i = state.snake.length - 1; i >= 0; i--) {
    const seg = state.snake[i];
    const was = state.from && state.from[Math.min(i, state.from.length - 1)];
    // glide from the previous cell, except across a wrapped edge
    const glide = was && Math.abs(was.x - seg.x) <= 1 && Math.abs(was.y - seg.y) <= 1;
    const x = (glide ? was.x + (seg.x - was.x) * t : seg.x) * CELL;
    const y = (glide ? was.y + (seg.y - was.y) * t : seg.y) * CELL;
    const pad = i === 0 ? 0.5 : 1.5;
    ctx.fillStyle = i === 0 ? '#2e8b7a' : i % 2 ? '#4caf9b' : '#63c6b1';
    ctx.beginPath();
    ctx.roundRect(x + pad, y + pad, CELL - pad * 2, CELL - pad * 2, i === 0 ? 9 : 7);
    ctx.fill();
    if (i === 0) {
      const cx = x + CELL / 2 + state.dir.x * 4, cy = y + CELL / 2 + state.dir.y * 4;
      for (const side of [-1, 1]) {
        const ex = cx + state.dir.y * side * 5, ey = cy + state.dir.x * side * 5;
        ctx.fillStyle = '#fff';
        ctx.beginPath(); ctx.arc(ex, ey, 3.6, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#14332d';
        ctx.beginPath(); ctx.arc(ex + state.dir.x, ey + state.dir.y, 1.8, 0, Math.PI * 2); ctx.fill();
      }
    }
  }

  crumbs.forEach((c) => {
    ctx.globalAlpha = c.life / 22;
    ctx.fillStyle = c.color;
    ctx.fillRect(c.x - 2.5, c.y - 2.5, 5, 5);
  });
  ctx.globalAlpha = 1;

  // remaining hearts
  ctx.font = '700 18px "Segoe UI Emoji", "Apple Color Emoji", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#20343a';
  ctx.fillText('❤️'.repeat(Math.max(0, state.lives)), 12, 28);

  // paused overlay
  if (state.paused) {
    ctx.fillStyle = 'rgba(51,80,94,0.55)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#fff';
    ctx.font = '800 28px "Baloo 2", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Paused', canvas.width / 2, canvas.height / 2);
  }
}

function setDirection(dx, dy) {
  if (!state || state.over) return;
  const pending = state.nextDir.x !== state.dir.x || state.nextDir.y !== state.dir.y;
  const base = pending ? state.nextDir : state.dir;
  // prevent reversing
  if (base.x === -dx && base.y === -dy) return;
  // a second quick turn waits for the next step instead of replacing the first
  if (pending) state.queued = { x: dx, y: dy };
  else state.nextDir = { x: dx, y: dy };
}

// swipe on touch screens
let swipeFrom = null;
canvas.addEventListener('pointerdown', (e) => { swipeFrom = { x: e.clientX, y: e.clientY }; });
canvas.addEventListener('pointermove', (e) => {
  if (!swipeFrom) return;
  const dx = e.clientX - swipeFrom.x, dy = e.clientY - swipeFrom.y;
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
  if (Math.abs(dx) > Math.abs(dy)) setDirection(Math.sign(dx), 0); else setDirection(0, Math.sign(dy));
  swipeFrom = { x: e.clientX, y: e.clientY };
});
window.addEventListener('pointerup', () => { swipeFrom = null; });
if (canvas.style) canvas.style.touchAction = 'none';

function frame() {
  crumbs.forEach((c) => { c.x += c.vx; c.y += c.vy; c.life--; });
  crumbs = crumbs.filter((c) => c.life > 0);
  if (state && !state.over) draw();
  requestAnimationFrame(frame);
}

document.addEventListener('keydown', (e) => {
  const key = e.key.toLowerCase();
  if (key === 'arrowup' || key === 'w') { e.preventDefault(); setDirection(0, -1); }
  else if (key === 'arrowdown' || key === 's') { e.preventDefault(); setDirection(0, 1); }
  else if (key === 'arrowleft' || key === 'a') { e.preventDefault(); setDirection(-1, 0); }
  else if (key === 'arrowright' || key === 'd') { e.preventDefault(); setDirection(1, 0); }
  else if (key === ' ' || key === 'p') {
    e.preventDefault();
    if (state && !state.over) {
      state.paused = !state.paused;
      if (!state.paused) schedule();
      draw();
    }
  }
});

initGameFrame({
  title: 'Snake',
  emoji: '🐍',
  difficulties: [
    { value: 'easy', label: 'Easy' },
    { value: 'medium', label: 'Medium' },
    { value: 'hard', label: 'Hard' }
  ],
  defaultDifficulty: 'easy',
  onDifficulty: (d) => init(d),
  onRestart: () => init(state.diff)
});

init('easy');
if (typeof requestAnimationFrame === 'function') requestAnimationFrame(frame);
