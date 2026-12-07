/* ============================================================
   Spin the Wheel — time your brake, land on prizes, dodge bombs
   ============================================================ */
'use strict';

const canvas = $('#canvas');
const ctx = canvas.getContext('2d');
const W = 900;
const H = 560;
const CX = 450;
const CY = 306;
const R = 218;
const SEG = 12;
const STEP = (Math.PI * 2) / SEG;
const POINTER_ANGLE = -Math.PI / 2;
const BEST_KEY = 'best-spin-wheel';
const SPINS_PER_GAME = 10;
const BOMB_PENALTY = 150;

const DIFFS = {
  easy:   { label: 'Easy · slow wheel',   speed: 7.2,  friction: 26, bump: 0 },
  medium: { label: 'Medium · faster',     speed: 10.5, friction: 40, bump: 0 },
  hard:   { label: 'Hard · wild wheel',   speed: 14.0, friction: 58, bump: 0 }
};

const LAYOUTS = {
  easy: [
    { v: 50 }, { v: 100 }, { v: 150 }, { v: 200 }, { v: 250 }, { v: 300 },
    { v: 50 }, { v: 100 }, { v: 150 }, { v: 200 }, { type: 'x2' }, { type: 'bomb' }
  ],
  medium: [
    { v: 50 }, { v: 100 }, { v: 150 }, { v: 200 }, { v: 300 }, { v: 400 },
    { v: 50 }, { v: 100 }, { v: 150 }, { type: 'x2' }, { type: 'bomb' }, { type: 'bomb' }
  ],
  hard: [
    { v: 50 }, { v: 100 }, { v: 150 }, { v: 200 }, { v: 250 }, { type: 'x2' },
    { v: 50 }, { v: 100 }, { v: 150 }, { type: 'bomb' }, { type: 'bomb' }, { type: 'bomb' }
  ]
};

const PALETTE = ['#ff7e67', '#ffd166', '#06d6a0', '#4cc9f0', '#9b7edb', '#f47ba1'];

const state = {
  difficulty: 'easy',
  status: 'idle',
  angle: 0,
  speed: 0,
  friction: 26,
  spinsLeft: SPINS_PER_GAME,
  score: 0,
  best: 0,
  layout: [],
  lastText: '—',
  popTimer: null,
  nextTimer: null,
  resultTimer: null,
  shakeTimer: null,
  raf: 0,
  lastT: 0
};

function cfg() {
  return DIFFS[state.difficulty] || DIFFS.easy;
}

function readBest() {
  const n = Number(localStorage.getItem(BEST_KEY));
  return Number.isFinite(n) ? n : 0;
}

function normalize(a) {
  const t = Math.PI * 2;
  return ((a % t) + t) % t;
}

function segmentUnderPointer() {
  const rel = normalize(POINTER_ANGLE - state.angle);
  return Math.floor(rel / STEP) % SEG;
}

function segmentLabel(seg) {
  if (seg.type === 'bomb') return '💣';
  if (seg.type === 'x2') return '×2';
  return String(seg.v);
}

function updateHud() {
  $('#score').textContent = state.score;
  $('#spins').textContent = state.spinsLeft;
  $('#last').textContent = state.lastText;
  $('#best').textContent = state.best;
}

function setButton(label, disabled) {
  const btn = $('#spin-btn');
  btn.textContent = label;
  btn.disabled = !!disabled;
  btn.classList.toggle('stopping', label === 'STOP');
  btn.classList.toggle('cooling', !!disabled && label !== 'STOP');
}

function showPop(text, kind) {
  const pop = $('#result-pop');
  pop.textContent = text;
  pop.className = 'result-pop show ' + (kind || 'points');
  if (state.popTimer) clearTimeout(state.popTimer);
  state.popTimer = setTimeout(() => {
    pop.classList.remove('show');
    state.popTimer = null;
  }, 1000);
}

function shakeStage() {
  const stage = $('#stage');
  stage.classList.remove('shake');
  void stage.offsetWidth;
  stage.classList.add('shake');
  if (state.shakeTimer) clearTimeout(state.shakeTimer);
  state.shakeTimer = setTimeout(() => {
    stage.classList.remove('shake');
    state.shakeTimer = null;
  }, 460);
}

function startSpin() {
  if (state.status !== 'idle' && state.status !== 'resolved') return;
  if (state.spinsLeft <= 0) return;
  if (state.nextTimer) { clearTimeout(state.nextTimer); state.nextTimer = null; }
  state.status = 'spinning';
  state.speed = cfg().speed;
  setButton('STOP', false);
  $('#result-pop').classList.remove('show');
}

function stopSpin() {
  if (state.status !== 'spinning') return;
  state.status = 'braking';
  state.friction = cfg().friction;
  setButton('BRAKING…', true);
}

function land() {
  const idx = segmentUnderPointer();
  const seg = state.layout[idx] || { v: 0 };
  state.status = 'resolved';

  if (seg.type === 'bomb') {
    const before = state.score;
    state.score = Math.max(0, state.score - BOMB_PENALTY);
    showPop('💥 -' + Math.min(BOMB_PENALTY, before), 'bomb');
    state.lastText = '💥 -' + Math.min(BOMB_PENALTY, before);
    shakeStage();
  } else if (seg.type === 'x2') {
    state.score *= 2;
    showPop('×2!', 'mult');
    state.lastText = '×2';
  } else {
    state.score += seg.v;
    showPop('+' + seg.v, 'points');
    state.lastText = '+' + seg.v;
  }

  state.spinsLeft--;
  updateHud();
  setButton('…', true);

  if (state.nextTimer) clearTimeout(state.nextTimer);
  state.nextTimer = setTimeout(() => {
    state.nextTimer = null;
    if (state.spinsLeft <= 0) {
      finish();
    } else {
      state.status = 'idle';
      setButton('SPIN', false);
    }
  }, 950);
}

function finish() {
  state.status = 'over';
  setButton('DONE', true);
  if (state.score > state.best) {
    state.best = state.score;
    localStorage.setItem(BEST_KEY, String(state.best));
  }
  updateHud();
  if (state.score >= 600) burstConfetti();
  const title = state.score >= 1200 ? '🏆 Wheel Wizard!' : state.score >= 600 ? '🎉 Spin Master!' : '🎡 Nice Spinning!';
  showModal(
    title,
    'You banked ' + state.score + ' points in ' + SPINS_PER_GAME + ' spins. Best score: ' + state.best + '.',
    'Play Again',
    () => init(state.difficulty)
  );
}

// ---------- drawing ----------
function drawBackground(t) {
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#1b1440');
  sky.addColorStop(0.55, '#2a1a55');
  sky.addColorStop(1, '#3a1f52');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  // string lights across the top
  ctx.save();
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 2;
    ctx.moveTo(0, 30 + i * 16);
    ctx.quadraticCurveTo(W / 2, 62 + i * 16, W, 26 + i * 16);
    ctx.stroke();
  }
  const bulbColors = ['#ffd166', '#ff7e67', '#4cc9f0', '#9b7edb', '#06d6a0'];
  for (let i = 0; i < 18; i++) {
    const x = 20 + i * (W - 40) / 17;
    const y = 34 + Math.sin((i / 17) * Math.PI) * 26;
    ctx.fillStyle = bulbColors[i % bulbColors.length];
    ctx.globalAlpha = 0.55 + Math.sin(t * 3 + i) * 0.25;
    ctx.beginPath();
    ctx.arc(x, y, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // floor vignette
  const floor = ctx.createRadialGradient(CX, CY + 190, 60, CX, CY + 190, 380);
  floor.addColorStop(0, 'rgba(255, 214, 120, 0.22)');
  floor.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = floor;
  ctx.fillRect(0, 0, W, H);
}

function drawWheel() {
  ctx.save();
  ctx.translate(CX, CY);

  // rim shadow
  ctx.beginPath();
  ctx.arc(0, 6, R + 18, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fill();

  // segments
  for (let i = 0; i < SEG; i++) {
    const seg = state.layout[i] || { v: 0 };
    const start = state.angle + i * STEP;
    const end = start + STEP;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, R, start, end);
    ctx.closePath();

    let fill = PALETTE[i % PALETTE.length];
    if (seg.type === 'bomb') fill = '#3b2a46';
    if (seg.type === 'x2') fill = '#ffb703';
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 3;
    ctx.stroke();

    // label
    ctx.save();
    ctx.rotate(start + STEP / 2);
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = seg.type === 'bomb' ? '#ffd9d9' : '#fff';
    ctx.font = '800 28px "Baloo 2", sans-serif';
    ctx.shadowColor = 'rgba(0,0,0,0.35)';
    ctx.shadowBlur = 6;
    ctx.fillText(segmentLabel(seg), R - 24, 0);
    ctx.restore();
  }

  // gold rim
  ctx.beginPath();
  ctx.arc(0, 0, R + 7, 0, Math.PI * 2);
  ctx.strokeStyle = '#ffb703';
  ctx.lineWidth = 12;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, R + 16, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255, 183, 3, 0.35)';
  ctx.lineWidth = 6;
  ctx.stroke();

  // rim bulbs
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    const x = Math.cos(a) * (R + 18);
    const y = Math.sin(a) * (R + 18);
    ctx.beginPath();
    ctx.arc(x, y, 5, 0, Math.PI * 2);
    ctx.fillStyle = i % 2 === 0 ? '#fff2b3' : '#ffffff';
    ctx.shadowColor = '#ffd166';
    ctx.shadowBlur = 12;
    ctx.fill();
  }
  ctx.shadowBlur = 0;

  // hub
  ctx.beginPath();
  ctx.arc(0, 0, 62, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, 0, 62, 0, Math.PI * 2);
  ctx.strokeStyle = '#ffb703';
  ctx.lineWidth = 8;
  ctx.stroke();
  ctx.font = '44px "Baloo 2", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('🎡', 0, 2);

  ctx.restore();
}

function drawPointer() {
  ctx.save();
  ctx.translate(CX, CY - R - 34);
  ctx.beginPath();
  ctx.moveTo(-20, -10);
  ctx.lineTo(20, -10);
  ctx.lineTo(0, 34);
  ctx.closePath();
  ctx.fillStyle = '#ff3d6e';
  ctx.fill();
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 5;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, -14, 15, 0, Math.PI * 2);
  ctx.fillStyle = '#ff3d6e';
  ctx.fill();
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.restore();
}

function draw(t) {
  drawBackground(t);
  drawWheel();
  drawPointer();
}

// ---------- update loop ----------
function update(dt) {
  if (state.status === 'spinning') {
    state.angle += state.speed * dt;
  } else if (state.status === 'braking') {
    state.angle += state.speed * dt;
    state.speed -= state.friction * dt;
    if (state.speed <= 0) {
      state.speed = 0;
      land();
    }
  } else if (state.status === 'idle' || state.status === 'resolved') {
    state.angle += 0.45 * dt;
  }
  state.angle = normalize(state.angle);
}

function loop(now) {
  const t = now / 1000;
  const dt = state.lastT ? Math.min((now - state.lastT) / 1000, 0.034) : 0.016;
  state.lastT = now;
  update(dt);
  draw(t);
  state.raf = requestAnimationFrame(loop);
}

// ---------- setup ----------
function setupCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  canvas.style.width = '';
  canvas.style.height = '';
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  window.__wheelCtx = ctx;
}

function tapAction() {
  if (state.status === 'idle' || state.status === 'resolved') {
    startSpin();
  } else if (state.status === 'spinning') {
    stopSpin();
  }
}

function wireEvents() {
  $('#spin-btn').addEventListener('click', (event) => {
    event.preventDefault();
    tapAction();
  });
  canvas.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    tapAction();
  });
  document.addEventListener('keydown', (event) => {
    if (event.code === 'Space' || event.key === ' ') {
      event.preventDefault();
      tapAction();
    }
  });
}

function init(diff) {
  if (state.nextTimer) { clearTimeout(state.nextTimer); state.nextTimer = null; }
  if (state.popTimer) { clearTimeout(state.popTimer); state.popTimer = null; }
  if (state.resultTimer) { clearTimeout(state.resultTimer); state.resultTimer = null; }
  state.difficulty = DIFFS[diff] ? diff : 'easy';
  state.layout = shuffle(LAYOUTS[state.difficulty].map((x) => Object.assign({}, x)));
  state.status = 'idle';
  state.angle = Math.random() * Math.PI * 2;
  state.speed = 0;
  state.friction = cfg().friction;
  state.spinsLeft = SPINS_PER_GAME;
  state.score = 0;
  state.best = readBest();
  state.lastText = '—';
  hideModal();
  $('#result-pop').classList.remove('show');
  $('#stage').classList.remove('shake');
  updateHud();
  setButton('SPIN', false);
  if (!state.raf) {
    state.lastT = 0;
    state.raf = requestAnimationFrame(loop);
  }
}

initGameFrame({
  title: 'Spin the Wheel',
  emoji: '🎡',
  difficulties: [
    { value: 'easy', label: DIFFS.easy.label },
    { value: 'medium', label: DIFFS.medium.label },
    { value: 'hard', label: DIFFS.hard.label }
  ],
  defaultDifficulty: 'easy',
  onDifficulty: (value) => init(value),
  onRestart: () => init(state.difficulty)
});

setupCanvas();
wireEvents();
init('easy');
