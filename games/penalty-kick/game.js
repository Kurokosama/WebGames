'use strict';

/* Penalty Kick — aim, shoot, beat the diving goalkeeper. Five kicks per match. */

const W = 760;
const H = 520;
const GOAL = { left: 120, right: 640, top: 150, bottom: 330 };
const SPOT = { x: 380, y: 452 };
const KICKS = 5;
const BEST_KEY = 'best-penalty-kick';

const DIFFS = {
  easy: { reach: 30, bias: 0.25, keeperSpeed: 2.4 },
  medium: { reach: 46, bias: 0.55, keeperSpeed: 3.2 },
  hard: { reach: 62, bias: 0.8, keeperSpeed: 4.2 }
};
const KEEPER_ZONES = [GOAL.left + 90, GOAL.left + 190, 380, GOAL.right - 190, GOAL.right - 90];
const CROWD_COLORS = ['#ff8fab', '#ffd166', '#84d8c4', '#9bbef0', '#f7a072', '#c7a4f0'];

let state = null;

function classifyShot(tx, ty, keeperX, reach) {
  if (tx < GOAL.left + 8 || tx > GOAL.right - 8) return 'wide';
  if (ty < GOAL.top + 8) return 'high';
  if (Math.abs(tx - keeperX) < reach && ty > GOAL.top + 48) return 'saved';
  return 'goal';
}

function chooseKeeperDive(aimX, cfg) {
  if (Math.random() < cfg.bias) {
    const side = aimX < 380 ? -1 : 1;
    const target = aimX + side * randInt(70, 170);
    return Math.max(GOAL.left + 46, Math.min(GOAL.right - 46, target));
  }
  return KEEPER_ZONES[randInt(0, KEEPER_ZONES.length - 1)];
}

/* ---------- canvas ---------- */

let ctx = null;

function setupCanvas() {
  const canvas = $('#canvas');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function roundRectPath(x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) {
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

function drawSky() {
  const sky = ctx.createLinearGradient(0, 0, 0, 330);
  sky.addColorStop(0, '#1b2a55');
  sky.addColorStop(0.45, '#31437c');
  sky.addColorStop(1, '#6a5a94');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, 330);

  for (let i = 0; i < 40; i++) {
    const x = (i * 97 + 31) % W;
    const y = 16 + ((i * 53) % 90);
    ctx.fillStyle = 'rgba(255, 255, 255, ' + (0.25 + (i % 5) * 0.1) + ')';
    ctx.beginPath();
    ctx.arc(x, y, 1 + (i % 3), 0, Math.PI * 2);
    ctx.fill();
  }

  const rows = 6;
  for (let r = 0; r < rows; r++) {
    const y = 210 + r * 18;
    for (let i = 0; i < 34; i++) {
      const x = 20 + i * 22 + ((r % 2) * 11);
      ctx.fillStyle = CROWD_COLORS[(i + r * 3) % CROWD_COLORS.length];
      ctx.beginPath();
      ctx.arc(x, y + Math.sin(i * 0.7 + r) * 3, 5.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.fillStyle = 'rgba(20, 30, 60, 0.45)';
  ctx.fillRect(0, 200, W, 20);
}

function drawPitch() {
  const grass = ctx.createLinearGradient(0, 330, 0, H);
  grass.addColorStop(0, '#3d9b62');
  grass.addColorStop(1, '#2b7b4a');
  ctx.fillStyle = grass;
  ctx.fillRect(0, 330, W, H - 330);
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i % 2 ? 'rgba(255, 255, 255, 0.045)' : 'rgba(0, 0, 0, 0.04)';
    ctx.fillRect(i * 95, 330, 95, H - 330);
  }
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 500);
  ctx.lineTo(W, 500);
  ctx.stroke();
  ctx.setLineDash([8, 9]);
  ctx.beginPath();
  ctx.moveTo(20, 470);
  ctx.lineTo(740, 470);
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawGoal() {
  ctx.fillStyle = 'rgba(15, 24, 44, 0.55)';
  ctx.fillRect(GOAL.left + 16, GOAL.top + 14, GOAL.right - GOAL.left, GOAL.bottom - GOAL.top);

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
  ctx.lineWidth = 1;
  for (let x = GOAL.left + 20; x < GOAL.right; x += 26) {
    ctx.beginPath();
    ctx.moveTo(x, GOAL.top + 8);
    ctx.lineTo(x, GOAL.bottom - 4);
    ctx.stroke();
  }
  for (let y = GOAL.top + 18; y < GOAL.bottom; y += 24) {
    ctx.beginPath();
    ctx.moveTo(GOAL.left + 8, y);
    ctx.lineTo(GOAL.right - 8, y);
    ctx.stroke();
  }

  ctx.strokeStyle = '#f4f7fb';
  ctx.lineWidth = 9;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(GOAL.left, GOAL.bottom + 4);
  ctx.lineTo(GOAL.left, GOAL.top);
  ctx.lineTo(GOAL.right, GOAL.top);
  ctx.lineTo(GOAL.right, GOAL.bottom + 4);
  ctx.stroke();
  ctx.lineCap = 'butt';

  ctx.strokeStyle = 'rgba(0, 0, 0, 0.18)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(GOAL.left - 2, GOAL.bottom + 10);
  ctx.lineTo(GOAL.right + 2, GOAL.bottom + 10);
  ctx.stroke();
}

function drawKeeper(x, dive, t) {
  const baseY = GOAL.bottom - 14;
  const lean = dive * Math.min(1, t * 1.5);
  const y = baseY - Math.abs(lean) * 26;

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(lean * 0.5);

  ctx.fillStyle = 'rgba(0, 0, 0, 0.18)';
  ctx.beginPath();
  ctx.ellipse(0, 10, 30, 8, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#26324f';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(-8, 4);
  ctx.lineTo(-14, 26);
  ctx.moveTo(8, 4);
  ctx.lineTo(14, 26);
  ctx.stroke();

  ctx.fillStyle = '#ffd166';
  ctx.beginPath();
  ctx.arc(0, -12, 9, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#ffd166';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(0, -3);
  ctx.lineTo(0, 9);
  ctx.stroke();

  ctx.strokeStyle = '#ffd166';
  ctx.lineWidth = 6;
  const arm = 16 + lean * 10;
  ctx.beginPath();
  ctx.moveTo(0, -1);
  ctx.lineTo(-arm, 6 - Math.abs(lean) * 12);
  ctx.moveTo(0, -1);
  ctx.lineTo(arm, 6 - Math.abs(lean) * 12);
  ctx.stroke();

  ctx.fillStyle = '#3aa76d';
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(-11, -6, 22, 14, 5) : ctx.rect(-11, -6, 22, 14);
  ctx.fill();

  ctx.restore();
}

function drawBall(x, y, scale) {
  ctx.save();
  ctx.translate(x, y);

  ctx.fillStyle = 'rgba(0, 0, 0, 0.2)';
  ctx.beginPath();
  ctx.ellipse(0, 8 * scale, 13 * scale, 5 * scale, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#39414f';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, 13 * scale, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#2f3745';
  ctx.beginPath();
  ctx.arc(0, 0, 5 * scale, 0, Math.PI * 2);
  ctx.fill();
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + state.spin * 0.04;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * 9.5 * scale, Math.sin(a) * 9.5 * scale, 2.4 * scale, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawAim(tx, ty, visible) {
  if (!visible) return;
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
  ctx.lineWidth = 2;
  ctx.setLineDash([5, 5]);
  ctx.beginPath();
  ctx.moveTo(SPOT.x, SPOT.y);
  ctx.lineTo(tx, ty);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = '#ffd166';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(tx, ty, 13, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(tx - 19, ty);
  ctx.lineTo(tx - 8, ty);
  ctx.moveTo(tx + 8, ty);
  ctx.lineTo(tx + 19, ty);
  ctx.moveTo(tx, ty - 19);
  ctx.lineTo(tx, ty - 8);
  ctx.moveTo(tx, ty + 8);
  ctx.lineTo(tx, ty + 19);
  ctx.stroke();
  ctx.restore();
}

function draw() {
  drawSky();
  drawPitch();
  drawGoal();
  const st = state;
  drawKeeper(st.keeperX, st.keeperDive, st.keeperT);
  if (st.phase === 'shoot' || st.phase === 'result') {
    drawBall(st.ballX, st.ballY, st.ballScale);
  } else {
    drawBall(SPOT.x, SPOT.y, 1);
  }
  drawAim(st.aimX, st.aimY, st.phase === 'aim');
  if (st.result && st.resultT > 0.15) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, st.resultT / 0.5);
    ctx.font = '800 56px "Baloo 2", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 9;
    ctx.strokeStyle = 'rgba(24, 32, 56, 0.7)';
    ctx.fillStyle = st.result === 'goal' ? '#7ef0b8' : st.result === 'saved' ? '#ffe08a' : '#ff9d9d';
    const label = st.result === 'goal' ? 'GOAL!' : st.result === 'saved' ? 'SAVED!' : 'MISS!';
    ctx.strokeText(label, W / 2, 250);
    ctx.fillText(label, W / 2, 250);
    ctx.restore();
  }
  if (st.particles) {
    st.particles.forEach((p) => {
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life));
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    });
    ctx.globalAlpha = 1;
  }
}

/* ---------- animation loop ---------- */

let rafId = 0;
let lastTime = 0;

function loop(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000 || 0.016);
  lastTime = now;
  step(dt);
  draw();
  rafId = requestAnimationFrame(loop);
}

function step(dt) {
  const st = state;
  if (!st) return;

  if (st.phase === 'aim') {
    st.keeperIdle += dt;
    st.keeperX = 380 + Math.sin(st.keeperIdle * 1.4) * 26;
    st.keeperDive = 0;
    st.keeperT = 0;
  } else if (st.phase === 'shoot' || st.phase === 'result') {
    st.shotT = Math.min(1, st.shotT + dt / 0.5);
    const t = st.shotT;
    st.ballX = SPOT.x + (st.targetX - SPOT.x) * t;
    st.ballY = SPOT.y + (st.targetY - SPOT.y) * t - Math.sin(Math.PI * t) * 55;
    st.ballScale = 1 - t * 0.55;
    st.spin += dt * 900;
    st.keeperT = Math.min(1, st.keeperT + dt * 2.4);
    st.keeperX += (st.keeperTarget - st.keeperX) * Math.min(1, dt * (4 + st.keeperSpeed));
    if (st.phase === 'shoot' && t >= 1) {
      finishShot();
    }
  }

  st.particles.forEach((p) => {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 260 * dt;
    p.life -= dt;
  });
  st.particles = st.particles.filter((p) => p.life > 0);

  if (st.result) st.resultT += dt;

  if (st.phase === 'result') {
    st.waitT -= dt;
    if (st.waitT <= 0) nextKick();
  }
}

/* ---------- game flow ---------- */

function startMatch() {
  state.kicks = 0;
  state.goals = 0;
  state.streak = 0;
  state.results = [];
  state.phase = 'aim';
  state.result = null;
  state.resultT = 0;
  state.ballX = SPOT.x;
  state.ballY = SPOT.y;
  state.ballScale = 1;
  state.spin = 0;
  state.keeperIdle = 0;
  state.keeperX = 380;
  state.keeperDive = 0;
  state.keeperT = 0;
  state.particles = [];
  state.aimX = 380;
  state.aimY = 260;
  updateStats();
  banner('Aim and click to shoot!');
  $('#banner').classList.remove('hidden');
}

function shootAt(tx, ty) {
  const st = state;
  if (!st || st.phase !== 'aim') return;
  st.phase = 'shoot';
  st.shotT = 0;
  st.targetX = tx;
  st.targetY = ty;
  st.keeperTarget = chooseKeeperDive(tx, DIFFS[st.diff]);
  st.keeperDive = st.keeperTarget < 380 ? -1 : 1;
  st.result = null;
  st.resultT = 0;
  $('#banner').classList.add('hidden');
}

function finishShot() {
  const st = state;
  const cfg = DIFFS[st.diff];
  const result = classifyShot(st.targetX, st.targetY, st.keeperX, cfg.reach);
  st.result = result;
  st.resultT = 0;
  st.phase = 'result';
  st.kicks++;
  st.results.push(result);

  if (result === 'goal') {
    st.goals++;
    st.streak++;
    if (st.best === null || st.streak > st.best) {
      st.best = st.streak;
      localStorage.setItem(BEST_KEY, String(st.streak));
    }
    burstParticles(380, 240, ['#ffd166', '#7ef0b8', '#ff8fab', '#9bbef0', '#c7a4f0'], 46);
  } else {
    st.streak = 0;
    if (result === 'saved') burstParticles(st.keeperX, GOAL.bottom - 50, ['#ffffff', '#ffd166'], 14);
  }

  updateStats();
  st.waitT = 1.55;
  if (st.kicks >= KICKS) st.waitT = 2.1;

  if (result === 'goal') banner(st.goals >= 3 ? '⚽ GOAL! What a strike!' : '⚽ GOAL!');
  else if (result === 'saved') banner('🧤 SAVED! Try the other corner.');
  else banner('😮 Off target! Aim inside the goal.');
  $('#banner').classList.remove('hidden');
}

function nextKick() {
  const st = state;
  if (st.kicks >= KICKS) {
    finishMatch();
    return;
  }
  st.phase = 'aim';
  st.result = null;
  st.resultT = 0;
  st.ballX = SPOT.x;
  st.ballY = SPOT.y;
  st.ballScale = 1;
  st.shotT = 0;
  st.keeperDive = 0;
  st.keeperT = 0;
  banner('Kick ' + (st.kicks + 1) + ' of ' + KICKS + ' — aim!');
  $('#banner').classList.remove('hidden');
  updateStats();
}

function finishMatch() {
  const st = state;
  st.phase = 'over';
  const msg = st.goals === 5 ? 'PERFECT! Five out of five — you are a penalty hero! 🏆' :
    st.goals >= 4 ? 'Fantastic finishing! The crowd is on their feet! ' :
    st.goals >= 2 ? 'Nice kicking — the keeper will remember you. ' :
    'Tough luck — the keeper was on fire. Try aiming for the corners! ';
  showModal(st.goals >= 4 ? '🏆 Super striker!' : '⚽ Full time!', msg + 'You scored ' + st.goals + ' of ' + KICKS + '. Best streak: ' + (state.best || 0) + '.', 'Play Again', () => startMatch());
}

function updateStats() {
  $('#kick-count').textContent = Math.min(state.kicks + 1, KICKS) + ' / ' + KICKS;
  $('#goals').textContent = String(state.goals);
  $('#streak').textContent = String(state.streak);
  $('#best').textContent = state.best === null ? '—' : String(state.best);
}

function banner(text) {
  $('#banner').textContent = text;
}

function burstParticles(x, y, colors, count) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const speed = 80 + Math.random() * 240;
    state.particles.push({
      x,
      y,
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed - 80,
      life: 0.9 + Math.random() * 0.6,
      color: colors[randInt(0, colors.length - 1)],
      size: 3 + Math.random() * 5
    });
  }
}

function pointerToCanvas(ev) {
  const canvas = $('#canvas');
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((ev.clientX - rect.left) / rect.width) * W,
    y: ((ev.clientY - rect.top) / rect.height) * H
  };
}

function onPointerMove(ev) {
  if (!state || state.phase !== 'aim') return;
  const p = pointerToCanvas(ev);
  state.aimX = Math.max(GOAL.left - 90, Math.min(GOAL.right + 90, p.x));
  state.aimY = Math.max(GOAL.top - 40, Math.min(GOAL.bottom - 4, p.y));
}

function onPointerDown(ev) {
  if (!state || state.phase !== 'aim') return;
  ev.preventDefault();
  const p = pointerToCanvas(ev);
  shootAt(p.x, p.y);
}

function init(diff) {
  const key = DIFFS[diff] ? diff : 'easy';
  const bestRaw = parseInt(localStorage.getItem(BEST_KEY), 10);
  cancelAnimationFrame(rafId);
  state = {
    diff: key,
    kicks: 0,
    goals: 0,
    streak: 0,
    results: [],
    best: Number.isFinite(bestRaw) && bestRaw > 0 ? bestRaw : null,
    phase: 'aim',
    result: null,
    resultT: 0,
    ballX: SPOT.x,
    ballY: SPOT.y,
    ballScale: 1,
    spin: 0,
    keeperX: 380,
    keeperTarget: 380,
    keeperDive: 0,
    keeperT: 0,
    keeperIdle: 0,
    keeperSpeed: DIFFS[key].keeperSpeed,
    particles: [],
    aimX: 380,
    aimY: 260,
    shotT: 0,
    waitT: 0
  };
  setupCanvas();
  hideModal();
  startMatch();
  lastTime = performance.now();
  rafId = requestAnimationFrame(loop);
}

initGameFrame({
  title: 'Penalty Kick',
  difficulties: [
    { value: 'easy', label: 'Easy keeper' },
    { value: 'medium', label: 'Medium keeper' },
    { value: 'hard', label: 'Hard keeper' }
  ],
  defaultDifficulty: 'easy',
  onDifficulty: (d) => init(d),
  onRestart: () => { if (state) init(state.diff); }
});

$('#canvas').addEventListener('pointermove', onPointerMove);
$('#canvas').addEventListener('pointerdown', onPointerDown);
document.addEventListener('keydown', (ev) => {
  if (ev.code === 'Space' && state && state.phase === 'aim') {
    ev.preventDefault();
    shootAt(state.aimX, state.aimY);
  }
});


init('easy');
