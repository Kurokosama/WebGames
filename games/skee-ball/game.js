'use strict';

/* Skee-Ball — roll the ball up the lane and land it in the high-scoring cups. */

const W = 700;
const H = 520;
const BEST_KEY = 'best-skee-ball';
const LANE = { left: 120, right: 580, top: 150, bottom: 470 };
const BOARD_Y = 196;
const BALL_R = 11;
const TOTAL_BALLS = 9;
const LAUNCH_K = 5.0;
const MAX_PULL = 120;
const FRICTION = 340;
const CUP_VALUES = [10, 20, 50, 20, 10];
const CUP_COLORS = ['#7cf6d8', '#7fb2ff', '#ffd166', '#7fb2ff', '#7cf6d8'];

const DIFFS = {
  easy: { cupW: 94, moving: 0, drift: 0, label: 'Easy' },
  medium: { cupW: 78, moving: 0, drift: 0, label: 'Medium' },
  hard: { cupW: 62, moving: 1, drift: 16, label: 'Hard' }
};

let state = null;
let ctx = null;
let rafId = 0;

function readBest() {
  const n = parseInt(localStorage.getItem(BEST_KEY) || '0', 10);
  return isNaN(n) ? 0 : n;
}

function saveBest(score) {
  const best = readBest();
  if (score > best) {
    localStorage.setItem(BEST_KEY, String(score));
    return score;
  }
  return best;
}

function randRange(a, b) { return a + Math.random() * (b - a); }

function setMessage(text) {
  const el = document.getElementById('message');
  if (el) el.textContent = text;
}

function updateStats() {
  const scoreEl = document.getElementById('score');
  const ballsEl = document.getElementById('balls');
  const bestEl = document.getElementById('best');
  if (scoreEl) scoreEl.textContent = String(state ? state.score : 0);
  if (ballsEl) ballsEl.textContent = String(state ? state.balls : TOTAL_BALLS);
  if (bestEl) bestEl.textContent = state && state.best ? String(state.best) : '—';
}

function cupCenter(i) {
  const gap = (LANE.right - LANE.left);
  const step = gap / CUP_VALUES.length;
  return LANE.left + step * i + step / 2;
}

function buildCups(cfg) {
  const cups = [];
  for (let i = 0; i < CUP_VALUES.length; i++) {
    cups.push({
      cx: cupCenter(i),
      baseX: cupCenter(i),
      w: cfg.cupW,
      value: CUP_VALUES[i],
      color: CUP_COLORS[i]
    });
  }
  return cups;
}

function init(diff) {
  if (rafId) cancelAnimationFrame(rafId);
  const cfg = DIFFS[diff] || DIFFS.medium;
  state = {
    diff: diff in DIFFS ? diff : 'medium',
    cfg: cfg,
    score: 0,
    best: readBest(),
    balls: TOTAL_BALLS,
    phase: 'aim',
    ball: { x: 350, y: 452, vx: 0, vy: 0, trail: [] },
    drag: { active: false, sx: 0, sy: 0, x: 0, y: 0 },
    cups: buildCups(cfg),
    settleT: 0,
    flash: '',
    flashT: 0,
    popup: '',
    popupT: 0,
    popupX: 0,
    popupY: 0,
    particles: [],
    t: 0
  };
  if (!ctx) {
    const canvas = document.getElementById('canvas');
    if (canvas && canvas.getContext) {
      ctx = canvas.getContext('2d');
      canvas.addEventListener('pointerdown', onPointerDown);
      canvas.addEventListener('pointermove', onPointerMove);
      canvas.addEventListener('pointerup', onPointerUp);
      canvas.addEventListener('pointercancel', onPointerUp);
    }
  }
  setMessage('Drag back from the ball, aim and release!');
  updateStats();
  if (state) rafId = requestAnimationFrame(loop);
}

function pullVector() {
  if (!state || !state.drag.active) return { x: 0, y: 0, power: 0 };
  let dx = state.drag.sx - state.drag.x;
  let dy = state.drag.sy - state.drag.y;
  const len = Math.hypot(dx, dy);
  if (len > MAX_PULL) {
    dx = dx / len * MAX_PULL;
    dy = dy / len * MAX_PULL;
  }
  return { x: dx, y: dy, power: Math.min(1, len / MAX_PULL) };
}

function pointerPosition(event) {
  const canvas = document.getElementById('canvas');
  const rect = canvas.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) * (W / rect.width),
    y: (event.clientY - rect.top) * (H / rect.height)
  };
}

function onPointerDown(event) {
  if (!state || state.phase !== 'aim') return;
  const p = pointerPosition(event);
  state.drag.active = true;
  state.drag.sx = p.x;
  state.drag.sy = p.y;
  state.drag.x = p.x;
  state.drag.y = p.y;
  event.preventDefault();
}

function onPointerMove(event) {
  if (!state || !state.drag.active) return;
  const p = pointerPosition(event);
  state.drag.x = p.x;
  state.drag.y = p.y;
  event.preventDefault();
}

function onPointerUp(event) {
  if (!state || !state.drag.active || state.phase !== 'aim') return;
  const pull = pullVector();
  state.drag.active = false;
  if (pull.power < 0.12) {
    setMessage('Pull back further to build up some power!');
    return;
  }
  state.ball.vx = pull.x * LAUNCH_K;
  state.ball.vy = pull.y * LAUNCH_K;
  state.ball.trail = [];
  state.phase = 'roll';
  setMessage('Rolling…');
  if (event && event.preventDefault) event.preventDefault();
}

function burstAt(x, y, n, color) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const s = randRange(30, 150);
    state.particles.push({
      x: x, y: y,
      vx: Math.cos(a) * s,
      vy: Math.sin(a) * s,
      life: randRange(0.4, 0.8),
      max: 0.8,
      color: color || '#ffe9a8',
      r: randRange(2, 4)
    });
  }
}

function scoreCup(cup) {
  state.score += cup.value;
  state.popup = '+' + cup.value;
  state.popupT = 1.1;
  state.popupX = cup.cx;
  state.popupY = BOARD_Y - 24;
  state.flash = '+' + cup.value + '!';
  state.flashT = 0.9;
  burstAt(cup.cx, BOARD_Y - 14, cup.value >= 50 ? 26 : 14, cup.color);
  saveBest(state.score);
  state.best = saveBest(state.score);
  updateStats();
  if (cup.value >= 50) {
    setMessage('🎯 Center cup! +' + cup.value);
  } else {
    setMessage('Nice shot! +' + cup.value);
  }
  state.phase = 'settle';
  state.settleT = 0.8;
}

function missBall() {
  state.flash = 'MISS';
  state.flashT = 0.8;
  setMessage('Missed! Try a little more power next time.');
  state.phase = 'settle';
  state.settleT = 0.85;
}

function updateCups(dt) {
  const cfg = state.cfg;
  if (!cfg.moving) return;
  for (const cup of state.cups) {
    cup.cx = cup.baseX + Math.sin(state.t * 1.5 + cup.baseX * 0.02) * cfg.drift;
  }
  void dt;
}

function checkBoard() {
  const ball = state.ball;
  if (ball.vy >= -10) return;
  if (ball.y > BOARD_Y) return;
  const half = 0;
  void half;
  for (const cup of state.cups) {
    if (Math.abs(ball.x - cup.cx) <= cup.w / 2 - BALL_R * 0.4) {
      scoreCup(cup);
      return;
    }
  }
  /* hit the board between cups — bounce back down */
  ball.y = BOARD_Y + 2;
  ball.vy = 130 + Math.abs(ball.vy) * 0.35;
  ball.vx *= 0.7;
  burstAt(ball.x, BOARD_Y, 6, '#cfe3ff');
}

function update(dt) {
  if (!state) return;
  state.t += dt;
  state.flashT = Math.max(0, state.flashT - dt);
  if (state.flashT === 0) state.flash = '';
  state.popupT = Math.max(0, state.popupT - dt);
  if (state.popupT === 0) state.popup = '';
  for (const p of state.particles) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 240 * dt;
    p.life -= dt;
  }
  state.particles = state.particles.filter(function (p) { return p.life > 0; });
  updateCups(dt);

  if (state.phase === 'roll') {
    const ball = state.ball;
    const speed = Math.hypot(ball.vx, ball.vy);
    if (speed > 0) {
      const nx = ball.vx / speed;
      const ny = ball.vy / speed;
      const dec = Math.min(speed, FRICTION * dt);
      ball.vx -= nx * dec;
      ball.vy -= ny * dec;
    }
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    ball.trail.push({ x: ball.x, y: ball.y });
    if (ball.trail.length > 24) ball.trail.shift();
    if (ball.x < LANE.left + BALL_R) {
      ball.x = LANE.left + BALL_R;
      ball.vx = Math.abs(ball.vx) * 0.62;
    }
    if (ball.x > LANE.right - BALL_R) {
      ball.x = LANE.right - BALL_R;
      ball.vx = -Math.abs(ball.vx) * 0.62;
    }
    if (ball.y <= BOARD_Y + 1) checkBoard();
    if (ball.y > H + 20) missBall();
    if (ball.y > 220 && ball.vy > 0 && Math.hypot(ball.vx, ball.vy) < 14) missBall();
  } else if (state.phase === 'settle') {
    state.settleT -= dt;
    if (state.settleT <= 0) {
      state.balls -= 1;
      updateStats();
      if (state.balls <= 0) {
        finishRound();
      } else {
        state.phase = 'aim';
        state.ball.x = 350;
        state.ball.y = 452;
        state.ball.vx = 0;
        state.ball.vy = 0;
        state.ball.trail = [];
        setMessage('Ball ' + (TOTAL_BALLS - state.balls + 1) + ' of ' + TOTAL_BALLS + ' — drag back to roll.');
      }
    }
  }
}

function finishRound() {
  state.phase = 'over';
  const best = saveBest(state.score);
  state.best = best;
  updateStats();
  setMessage('Round complete! Final score: ' + state.score + '.');
  if (window.burstConfetti) burstConfetti(46);
  if (window.showModal) {
    showModal('🎳 Round Complete!', 'You scored ' + state.score + ' points. Best: ' + best + '.', 'Play Again', function () {
      init(state.diff);
    });
  }
}

function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
  else {
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
}

function drawBackdrop() {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#170f34');
  g.addColorStop(0.5, '#221546');
  g.addColorStop(1, '#120d26');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  /* arcade marquee */
  roundRect(90, 14, W - 180, 52, 14);
  ctx.fillStyle = 'rgba(255, 209, 102, 0.1)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 209, 102, 0.7)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.font = '800 30px "Baloo 2", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd166';
  ctx.shadowColor = '#ffb347';
  ctx.shadowBlur = 14;
  ctx.fillText('SKEE-BALL', W / 2, 52);
  ctx.shadowBlur = 0;
}

function drawLane() {
  const g = ctx.createLinearGradient(0, LANE.top, 0, LANE.bottom);
  g.addColorStop(0, '#c8935a');
  g.addColorStop(0.5, '#a97843');
  g.addColorStop(1, '#8a5b2e');
  roundRect(LANE.left - 12, LANE.top - 8, LANE.right - LANE.left + 24, LANE.bottom - LANE.top + 26, 16);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = 'rgba(60, 35, 12, 0.55)';
  ctx.lineWidth = 3;
  ctx.stroke();
  /* planks */
  ctx.strokeStyle = 'rgba(90, 55, 22, 0.35)';
  ctx.lineWidth = 1.5;
  for (let i = 1; i < 8; i++) {
    const x = LANE.left + (LANE.right - LANE.left) * i / 8;
    ctx.beginPath();
    ctx.moveTo(x, LANE.top);
    ctx.lineTo(x, LANE.bottom);
    ctx.stroke();
  }
  /* neon rails */
  ctx.strokeStyle = 'rgba(255, 209, 102, 0.35)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(LANE.left + 2, LANE.top + 8);
  ctx.lineTo(LANE.left + 2, LANE.bottom - 6);
  ctx.moveTo(LANE.right - 2, LANE.top + 8);
  ctx.lineTo(LANE.right - 2, LANE.bottom - 6);
  ctx.stroke();
  /* lane arrows */
  ctx.fillStyle = 'rgba(255, 233, 168, 0.3)';
  for (let i = 0; i < 3; i++) {
    const x = 300 + i * 50;
    ctx.beginPath();
    ctx.moveTo(x, 420);
    ctx.lineTo(x - 10, 436);
    ctx.lineTo(x + 10, 436);
    ctx.closePath();
    ctx.fill();
  }
}

function drawCups() {
  const boardLeft = LANE.left;
  const boardRight = LANE.right;
  roundRect(boardLeft - 10, BOARD_Y - 74, boardRight - boardLeft + 20, 92, 16);
  ctx.fillStyle = '#2c1836';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 209, 102, 0.55)';
  ctx.lineWidth = 2;
  ctx.stroke();
  for (const cup of state.cups) {
    /* outer colored ring */
    ctx.beginPath();
    ctx.ellipse(cup.cx, BOARD_Y - 28, cup.w / 2, 26, 0, 0, Math.PI * 2);
    ctx.fillStyle = cup.color;
    ctx.globalAlpha = 0.85;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 2;
    ctx.stroke();
    /* hole */
    ctx.beginPath();
    ctx.ellipse(cup.cx, BOARD_Y - 28, cup.w / 2 - 9, 17, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#120b22';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 209, 102, 0.45)';
    ctx.stroke();
    /* value */
    ctx.save();
    ctx.font = '800 22px "Baloo 2", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(20, 10, 34, 0.9)';
    ctx.strokeText(String(cup.value), cup.cx, BOARD_Y - 20);
    ctx.fillStyle = '#ffe9a8';
    ctx.shadowColor = cup.color;
    ctx.shadowBlur = 10;
    ctx.fillText(String(cup.value), cup.cx, BOARD_Y - 20);
    ctx.restore();
  }
  ctx.font = '700 13px "Baloo 2", system-ui, sans-serif';
  ctx.fillStyle = '#ffe9a8';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = 4;
  ctx.textAlign = 'center';
  ctx.fillText('ROLL INTO THE CUPS', W / 2, BOARD_Y + 38);
  ctx.shadowBlur = 0;
}

function drawBall() {
  const ball = state.ball;
  if (state.phase === 'roll' || state.phase === 'settle') {
    if (ball.trail.length > 1) {
      ctx.beginPath();
      for (let i = 0; i < ball.trail.length; i++) {
        const p = ball.trail[i];
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      ctx.strokeStyle = 'rgba(255, 233, 168, 0.35)';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
  }
  if (state.phase === 'settle' && state.score > 0) { /* keep drawing ball */ }
  ctx.save();
  ctx.translate(ball.x, ball.y);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
  ctx.beginPath();
  ctx.ellipse(2, 4, BALL_R, BALL_R * 0.7, 0, 0, Math.PI * 2);
  ctx.fill();
  const g = ctx.createRadialGradient(-4, -4, 2, 0, 0, BALL_R);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.7, '#e8e4da');
  g.addColorStop(1, '#b9b2a4');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, BALL_R, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(120, 110, 95, 0.85)';
  for (let i = 0; i < 3; i++) {
    const a = state.t * 1.5 + i * (Math.PI * 2 / 3);
    ctx.beginPath();
    ctx.arc(Math.cos(a) * 4.5, Math.sin(a) * 4.5, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawAim() {
  if (state.phase !== 'aim' || !state.drag.active) return;
  const pull = pullVector();
  let dx = pull.x;
  let dy = pull.y;
  const len = Math.hypot(dx, dy) || 1;
  dx /= len;
  dy /= len;
  const ball = state.ball;
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 233, 168, 0.8)';
  ctx.lineWidth = 4;
  ctx.setLineDash([9, 7]);
  ctx.beginPath();
  ctx.moveTo(ball.x, ball.y);
  ctx.lineTo(ball.x + dx * (50 + pull.power * 170), ball.y + dy * (50 + pull.power * 170));
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.arc(ball.x, ball.y, 30, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pull.power);
  ctx.strokeStyle = 'rgba(255, 126, 103, 0.95)';
  ctx.lineWidth = 6;
  ctx.stroke();
  ctx.font = '800 15px "Baloo 2", system-ui, sans-serif';
  ctx.fillStyle = '#eaf2ff';
  ctx.textAlign = 'center';
  ctx.fillText('Power ' + Math.round(pull.power * 100) + '%', ball.x, ball.y + 62);
  ctx.restore();
}

function drawParticles() {
  for (const p of state.particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.max);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}

function drawFlash() {
  if (state.flash) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, state.flashT / 0.4);
    ctx.font = '800 46px "Baloo 2", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffe9a8';
    ctx.strokeStyle = 'rgba(40, 20, 60, 0.7)';
    ctx.lineWidth = 8;
    ctx.strokeText(state.flash, W / 2, 300);
    ctx.fillText(state.flash, W / 2, 300);
    ctx.restore();
  }
  if (state.popup) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, state.popupT / 0.4);
    ctx.font = '800 30px "Baloo 2", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd166';
    ctx.fillText(state.popup, state.popupX, state.popupY - (1 - state.popupT) * 24);
    ctx.restore();
  }
}

function draw() {
  ctx.clearRect(0, 0, W, H);
  drawBackdrop();
  drawLane();
  drawCups();
  drawAim();
  drawBall();
  drawParticles();
  drawFlash();
}

function loop(now) {
  if (!state) return;
  let dt = state.last ? (now - state.last) / 1000 : 0.016;
  state.last = now;
  dt = Math.min(0.05, Math.max(0, dt));
  update(dt);
  draw();
  rafId = requestAnimationFrame(loop);
}

initGameFrame({
  title: 'Skee-Ball',
  emoji: '🎳',
  difficulties: [
    { value: 'easy', label: 'Easy' },
    { value: 'medium', label: 'Medium' },
    { value: 'hard', label: 'Hard' }
  ],
  defaultDifficulty: 'easy',
  onDifficulty: function (diff) { init(diff); },
  onRestart: function () { init(state ? state.diff : 'medium'); }
});

init('easy');
