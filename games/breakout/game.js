'use strict';

const W = 560;
const H = 400;
const PADDLE_W = 90;
const PADDLE_H = 14;
const BALL_R = 8;
const BRICK_COLS = 8;
const BRICK_H = 22;

const DIFFS = {
  easy: { rows: 3, speed: 3.4, paddle: 130, lives: 5 },
  medium: { rows: 4, speed: 4.4, paddle: 100, lives: 4 },
  hard: { rows: 5, speed: 5.4, paddle: 85, lives: 3 }
};

const BRICK_COLORS = ['#ff7e67', '#f6c453', '#4cc9f0', '#9b7edb', '#06d6a0', '#f47ba1', '#4a90c4', '#ffd166'];

const canvas = $('#canvas');
const ctx = canvas.getContext('2d');
canvas.width = W;
canvas.height = H;

let state = null;
let raf = null;
let mouseX = W / 2;
let held = 0; // arrow keys: -1, 0, 1
let sparks = [];
let drops = []; // falling power-ups

function init(diff) {
  cancelAnimationFrame(raf);
  const cfg = DIFFS[diff];
  const brickW = (W - 20) / BRICK_COLS;
  const bricks = [];
  for (let r = 0; r < cfg.rows; r++) {
    for (let c = 0; c < BRICK_COLS; c++) {
      bricks.push({
        x: 10 + c * brickW,
        y: 50 + r * (BRICK_H + 8),
        w: brickW - 4,
        h: BRICK_H,
        color: BRICK_COLORS[(r * BRICK_COLS + c) % BRICK_COLORS.length],
        alive: true
      });
    }
  }
  state = {
    diff,
    cfg,
    bricks,
    paddle: { x: W / 2 - cfg.paddle / 2, w: cfg.paddle },
    ball: null,
    lives: cfg.lives,
    waiting: 900,
    score: 0,
    over: false,
    last: performance.now()
  };
  sparks = [];
  drops = [];
  resetBall();
  $('#score').textContent = '0';
  $('#lives').textContent = '❤️'.repeat(state.lives);
  draw();
  raf = requestAnimationFrame(loop);
}

function resetBall() {
  state.ball = {
    x: W / 2,
    y: H - 70,
    r: BALL_R,
    vx: state.cfg.speed * (Math.random() < 0.5 ? -1 : 1) * 0.8,
    vy: -state.cfg.speed
  };
}

function loop(now) {
  const dt = Math.min(50, now - state.last);
  state.last = now;
  if (!state.over) {
    // paddle follows the pointer or the arrow keys
    mouseX = Math.max(0, Math.min(W, mouseX + held * 0.55 * dt));
    state.paddle.x = mouseX - state.paddle.w / 2;
    state.paddle.x = Math.max(5, Math.min(W - state.paddle.w - 5, state.paddle.x));

    const b = state.ball;
    // a short rest on the paddle before each serve
    if (state.waiting > 0) {
      state.waiting -= dt;
      b.x = state.paddle.x + state.paddle.w / 2;
      b.y = H - PADDLE_H - 8 - b.r;
      draw();
      raf = requestAnimationFrame(loop);
      return;
    }
    b.x += (b.vx * dt) / 16.6;
    b.y += (b.vy * dt) / 16.6;

    // walls
    if (b.x - b.r < 0) { b.x = b.r; b.vx = Math.abs(b.vx); }
    if (b.x + b.r > W) { b.x = W - b.r; b.vx = -Math.abs(b.vx); }
    if (b.y - b.r < 0) { b.y = b.r; b.vy = Math.abs(b.vy); }

    // paddle bounce
    const p = state.paddle;
    if (b.vy > 0 && b.y + b.r >= H - PADDLE_H - 6 && b.y + b.r <= H - 2 &&
        b.x >= p.x - b.r && b.x <= p.x + p.w + b.r) {
      const hit = (b.x - (p.x + p.w / 2)) / (p.w / 2); // -1..1
      b.vx = hit * state.cfg.speed * 1.2;
      b.vy = -Math.abs(b.vy);
      b.y = H - PADDLE_H - 6 - b.r;
    }

    // brick collision
    for (const br of state.bricks) {
      if (!br.alive) continue;
      if (b.x + b.r > br.x && b.x - b.r < br.x + br.w &&
          b.y + b.r > br.y && b.y - b.r < br.y + br.h) {
        br.alive = false;
        for (let i = 0; i < 9; i++) sparks.push({ x: br.x + br.w / 2, y: br.y + br.h / 2, vx: (Math.random() - 0.5) * 5, vy: (Math.random() - 0.7) * 5, life: 28, color: br.color });
        if (Math.random() < 0.14) drops.push({ x: br.x + br.w / 2, y: br.y, kind: Math.random() < 0.7 ? '↔️' : '❤️' });
        if (window.sfx) window.sfx('tap');
        state.score += 10;
        $('#score').textContent = state.score;
        // simple bounce: reverse vy (or vx if hit from side)
        if (b.x < br.x || b.x > br.x + br.w) b.vx = -b.vx;
        else b.vy = -b.vy;
        break;
      }
    }

    drops.forEach((d) => {
      d.y += 0.13 * dt;
      if (!d.done && d.y > H - PADDLE_H - 16 && d.y < H && d.x > p.x - 10 && d.x < p.x + p.w + 10) {
        d.done = true;
        if (d.kind === '❤️') state.lives = Math.min(state.cfg.lives, state.lives + 1);
        else p.w = Math.min(state.cfg.paddle * 1.7, p.w * 1.3);
        $('#lives').textContent = '❤️'.repeat(state.lives);
        if (window.sfx) window.sfx('good');
      }
    });
    drops = drops.filter((d) => !d.done && d.y < H);

    // ball out bottom
    if (b.y - b.r > H) {
      state.lives--;
      $('#lives').textContent = '❤️'.repeat(Math.max(0, state.lives)) + '🖤'.repeat(Math.max(0, state.cfg.lives - state.lives));
      if (window.sfx) window.sfx('bad');
      if (state.lives <= 0) {
        state.over = true;
        showModal('😅 Game Over', `You scored ${state.score} points!`, 'Play Again', () => init(state.diff));
      } else {
        state.waiting = 900;
        resetBall();
      }
    }

    // all bricks cleared
    if (state.bricks.every((br) => !br.alive)) {
      state.over = true;
      burstConfetti();
      showModal('🎉 You Cleared It!', `You smashed every brick with ${state.score} points!`, 'Play Again', () => init(state.diff));
    }
  }
  draw();
  if (!state.over) raf = requestAnimationFrame(loop);
}

function draw() {
  ctx.clearRect(0, 0, W, H);
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#1d2b53');
  sky.addColorStop(1, '#3b5b92');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  sparks.forEach((s) => { s.x += s.vx; s.y += s.vy; s.vy += 0.2; s.life--; ctx.globalAlpha = Math.max(0, s.life / 28); ctx.fillStyle = s.color; ctx.fillRect(s.x, s.y, 5, 5); });
  sparks = sparks.filter((s) => s.life > 0);
  ctx.globalAlpha = 1;
  ctx.font = '20px sans-serif';
  ctx.textAlign = 'center';
  drops.forEach((d) => ctx.fillText(d.kind, d.x, d.y));

  // bricks
  for (const br of state.bricks) {
    if (!br.alive) continue;
    ctx.fillStyle = br.color;
    ctx.beginPath();
    ctx.roundRect(br.x, br.y, br.w, br.h, 5);
    ctx.fill();
  }

  // paddle
  ctx.fillStyle = '#7fd1ff';
  ctx.beginPath();
  ctx.roundRect(state.paddle.x, H - PADDLE_H - 6, state.paddle.w, PADDLE_H, 7);
  ctx.fill();

  // ball
  ctx.fillStyle = '#ff7e67';
  ctx.beginPath();
  ctx.arc(state.ball.x, state.ball.y, state.ball.r, 0, Math.PI * 2);
  ctx.fill();
}

function point(e) {
  const rect = canvas.getBoundingClientRect();
  mouseX = (e.clientX - rect.left) * (W / rect.width);
}
canvas.addEventListener('pointermove', point);
canvas.addEventListener('pointerdown', (e) => { point(e); if (state && state.waiting > 0) state.waiting = 1; });
if (canvas.style) canvas.style.touchAction = 'none';
document.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowLeft' || e.key === 'a') { e.preventDefault(); held = -1; }
  else if (e.key === 'ArrowRight' || e.key === 'd') { e.preventDefault(); held = 1; }
  else if (e.key === ' ') { e.preventDefault(); if (state && state.waiting > 0) state.waiting = 1; }
});
document.addEventListener('keyup', (e) => { if (/^(Arrow(Left|Right)|a|d)$/.test(e.key)) held = 0; });

initGameFrame({
  title: 'Breakout',
  emoji: '🧱',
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
