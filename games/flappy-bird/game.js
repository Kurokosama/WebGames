'use strict';

const W = 400;
const H = 540;
const BIRD_X = 90;
const BIRD_R = 14;
const GROUND_H = 60;
const PIPE_W = 54;

const DIFFS = {
  easy: { gap: 200, speed: 1.9, gravity: 0.26, flap: -5.6, lives: 5 },
  medium: { gap: 160, speed: 2.8, gravity: 0.42, flap: -6.8, lives: 3 },
  hard: { gap: 125, speed: 3.4, gravity: 0.5, flap: -7.0, lives: 2 }
};

const canvas = $('#canvas');
const ctx = canvas.getContext('2d');
canvas.width = W;
canvas.height = H;

let state = null;
let raf = null;
let sessionBest = 0;

function init(diff) {
  cancelAnimationFrame(raf);
  const cfg = DIFFS[diff];
  state = {
    diff, cfg,
    lives: cfg.lives,
    invulnUntil: 0,
    bird: { y: H / 2, vy: 0 },
    pipes: [],
    score: 0,
    over: false,
    started: false,
    last: performance.now(),
    pipeTimer: 0
  };
  $('#score').textContent = '0';
  $('#best').textContent = sessionBest;
  updateLives();
  draw();
  raf = requestAnimationFrame(loop);
}

function flap() {
  if (!state || state.over) return;
  state.started = true;
  state.bird.vy = state.cfg.flap;
}

function loop(now) {
  const dt = Math.min(50, now - state.last);
  state.last = now;
  if (!state.over) {
    const b = state.bird;
    if (state.started) {
      b.vy += state.cfg.gravity * (dt / 16.6);
      b.y += b.vy * (dt / 16.6);

      // spawn pipes
      state.pipeTimer += dt;
      if (state.pipeTimer > 1900) {
        state.pipeTimer = 0;
        const gapY = randInt(90, H - GROUND_H - state.cfg.gap - 90);
        state.pipes.push({ x: W + 20, gapY, gap: state.cfg.gap, passed: false });
      }
      // move pipes
      state.pipes.forEach((p) => { p.x -= state.cfg.speed * (dt / 16.6); });
      state.pipes = state.pipes.filter((p) => p.x > -70);

      // score + collision
      for (const p of state.pipes) {
        if (!p.passed && p.x + PIPE_W < BIRD_X) {
          p.passed = true;
          state.score++;
          $('#score').textContent = state.score;
          if (state.score > sessionBest) {
            sessionBest = state.score;
            $('#best').textContent = sessionBest;
          }
        }
        // pipe collision
        if (performance.now() >= state.invulnUntil &&
            BIRD_X + BIRD_R > p.x && BIRD_X - BIRD_R < p.x + PIPE_W) {
          const birdTop = b.y - BIRD_R;
          const birdBottom = b.y + BIRD_R;
          if (birdTop < p.gapY || birdBottom > p.gapY + p.gap) {
            loseLife();
          }
        }
      }
      // ground / ceiling
      if (b.y + BIRD_R > H - GROUND_H && performance.now() >= state.invulnUntil) loseLife();
      if (b.y - BIRD_R < 0) { b.y = BIRD_R; b.vy = 0; }
    }
  }
  draw();
  if (!state.over) raf = requestAnimationFrame(loop);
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
  state.invulnUntil = performance.now() + 1400;
  state.bird.y = H / 2;
  state.bird.vy = 0;
  state.pipes = state.pipes.filter((p) => p.x > BIRD_X + 240);
  state.pipeTimer = 0;
}

function updateLives() {
  const el = $('#lives');
  if (el) el.textContent = String(state.lives);
}

function gameOver() {
  state.over = true;
  cancelAnimationFrame(raf);
  showModal('😅 Game Over', `You scored ${state.score} point${state.score === 1 ? '' : 's'}!`, 'Play Again', () => init(state.diff));
}

function draw() {
  ctx.clearRect(0, 0, W, H);

  const scroll = state.started ? performance.now() / 18 : 0;
  ctx.fillStyle = '#8fd3f4';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  for (let i = 0; i < 4; i++) {
    const x = ((i * 150 - scroll * 0.3) % 600 + 600) % 600 - 80;
    const y = 60 + (i % 3) * 70;
    ctx.beginPath(); ctx.arc(x, y, 22, 0, Math.PI * 2); ctx.arc(x + 26, y - 8, 28, 0, Math.PI * 2); ctx.arc(x + 54, y, 20, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = '#b7e4a8';
  for (let i = 0; i < 6; i++) {
    const x = ((i * 100 - scroll * 0.6) % 600 + 600) % 600 - 80;
    ctx.beginPath(); ctx.arc(x, H - GROUND_H + 14, 62, Math.PI, 0); ctx.fill();
  }

  // pipes: what you see is exactly what you can bump into
  state.pipes.forEach((p) => {
    const low = p.gapY + p.gap;
    ctx.fillStyle = '#43a047';
    ctx.fillRect(p.x, 0, PIPE_W, p.gapY);
    ctx.fillRect(p.x, low, PIPE_W, H - GROUND_H - low);
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.fillRect(p.x + 8, 0, 9, p.gapY);
    ctx.fillRect(p.x + 8, low, 9, H - GROUND_H - low);
    ctx.fillStyle = '#66bb6a';
    ctx.fillRect(p.x - 4, p.gapY - 18, PIPE_W + 8, 18);
    ctx.fillRect(p.x - 4, low, PIPE_W + 8, 18);
  });

  // bird
  ctx.save();
  if (performance.now() < state.invulnUntil) ctx.globalAlpha = 0.45;
  ctx.fillStyle = '#ffd166';
  ctx.beginPath();
  ctx.arc(BIRD_X, state.bird.y, BIRD_R, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f47ba1';
  ctx.beginPath();
  ctx.moveTo(BIRD_X + BIRD_R, state.bird.y);
  ctx.lineTo(BIRD_X + BIRD_R + 12, state.bird.y - 3);
  ctx.lineTo(BIRD_X + BIRD_R + 12, state.bird.y + 5);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(BIRD_X + 5, state.bird.y - 5, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#333';
  ctx.beginPath();
  ctx.arc(BIRD_X + 7, state.bird.y - 5, 2.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  if (!state.started) {
    ctx.fillStyle = '#20343a';
    ctx.textAlign = 'center';
    ctx.font = '800 26px "Baloo 2", sans-serif';
    ctx.fillText('Tap or press Space to fly!', W / 2, H / 2 - 70);
  }

  // ground
  ctx.fillStyle = '#d8b36a';
  ctx.fillRect(0, H - GROUND_H, W, GROUND_H);
  ctx.fillStyle = '#c39a4e';
  ctx.fillRect(0, H - GROUND_H, W, 8);

  // remaining hearts
  ctx.font = '700 18px "Segoe UI Emoji", "Apple Color Emoji", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#fff';
  ctx.fillText('❤️'.repeat(Math.max(0, state.lives)), 12, 30);
}

canvas.addEventListener('pointerdown', (e) => { e.preventDefault(); flap(); });
if (canvas.style) canvas.style.touchAction = 'none';
document.addEventListener('keydown', (e) => {
  if (e.key === ' ' || e.key === 'ArrowUp') { e.preventDefault(); flap(); }
});

initGameFrame({
  title: 'Flappy Bird',
  emoji: '🐦',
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
