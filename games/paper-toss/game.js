'use strict';

/* ============================================================
   Paper Toss — slingshot a crumpled paper ball into the bin
   ============================================================ */

const W = 720, H = 520;
const FLOOR = 430;
const BALL_R = 13;
const BALL_X = 180;
const GRAVITY = 1250;
const LAUNCH_K = 4.1;
const MAX_PULL = 150;
const SHOTS = 10;
const BEST_KEY = 'best-paper-toss';
const DIFFS = {
  easy:   { binW: 122, wind: 0,  label: 'Easy · Still air' },
  medium: { binW: 88, wind: 0,  label: 'Medium · Office bin' },
  hard:   { binW: 62, wind: 80, label: 'Hard · Windy bin' }
};

let state = null;
let ctx = null;
let rafId = 0;
let lastNow = 0;

function readBest() {
  try { return parseInt(localStorage.getItem(BEST_KEY), 10) || 0; } catch (e) { return 0; }
}
function saveBest(v) {
  try { if (v > readBest()) localStorage.setItem(BEST_KEY, String(v)); } catch (e) { /* ignore */ }
}
function setMessage(text) {
  const el = $('#message');
  if (el) el.textContent = text;
}
function updateStats() {
  $('#shot').textContent = Math.min(state.shot, SHOTS) + ' / ' + SHOTS;
  $('#score').textContent = state.score;
  $('#streak').textContent = state.streak;
  $('#best').textContent = state.best > 0 ? state.best : '—';
}
function newBin() {
  const cfg = state.cfg;
  const minX = Math.round(W * 0.58 + cfg.binW / 2);
  const maxX = Math.round(W * 0.90 - cfg.binW / 2);
  return {
    x: randInt(minX, maxX),
    w: cfg.binW,
    mouth: FLOOR - 84,
    h: 84,
    wobble: 0
  };
}
function resetShot() {
  state.ball = {
    x: BALL_X,
    y: FLOOR - BALL_R,
    vx: 0,
    vy: 0,
    rot: 0,
    spin: 0,
    facets: []
  };
  for (let i = 0; i < 7; i++) {
    state.ball.facets.push({ a: (Math.PI * 2 * i) / 7 + Math.random() * 0.3, r: BALL_R * (0.45 + Math.random() * 0.35) });
  }
  state.phase = 'aim';
  state.dragging = false;
  state.pointer = null;
  state.wind = state.cfg.wind ? (Math.random() < 0.5 ? -1 : 1) * state.cfg.wind : 0;
  state.flash = null;
  state.particles = [];
  setMessage(state.wind === 0 ? 'Drag back from the paper ball, then let go!' : 'Wind is pushing ' + (state.wind > 0 ? 'right →' : '← left') + '. Adjust your flick!');
}
function init(diff) {
  if (rafId) cancelAnimationFrame(rafId);
  lastNow = 0;
  const cfg = DIFFS[diff] || DIFFS.medium;
  state = {
    diff: diff,
    cfg: cfg,
    shot: 1,
    score: 0,
    streak: 0,
    best: readBest(),
    bins: [],
    bin: null,
    ball: null,
    particles: [],
    ripples: [],
    phase: 'aim',
    dragging: false,
    pointer: null,
    wind: 0,
    flash: null,
    wobble: 0,
    roundDone: false
  };
  state.bin = newBin();
  resetShot();
  updateStats();
  if (!ctx) {
    const canvas = $('#canvas');
    if (canvas && canvas.getContext) ctx = canvas.getContext('2d');
  }
  rafId = requestAnimationFrame(loop);
}

/* ---------- aiming ---------- */
function canvasPoint(ev) {
  const canvas = $('#canvas');
  const rect = canvas && canvas.getBoundingClientRect ? canvas.getBoundingClientRect() : { left: 0, top: 0, width: W, height: H };
  const scaleX = W / (rect.width || W);
  const scaleY = H / (rect.height || H);
  return { x: (ev.clientX - rect.left) * scaleX, y: (ev.clientY - rect.top) * scaleY };
}
function pullVector() {
  if (!state.pointer) return { x: 0, y: 0 };
  let dx = state.pointer.x - state.ball.x;
  let dy = state.pointer.y - (state.ball.y);
  const len = Math.sqrt(dx * dx + dy * dy) || 1;
  const capped = Math.min(len, MAX_PULL);
  return { x: (dx / len) * capped, y: (dy / len) * capped };
}
function onPointerDown(ev) {
  if (!state || state.phase !== 'aim') return;
  const p = canvasPoint(ev);
  const dist = Math.sqrt((p.x - state.ball.x) * (p.x - state.ball.x) + (p.y - state.ball.y) * (p.y - state.ball.y));
  if (dist > 80) return;
  state.dragging = true;
  state.pointer = p;
  ev.preventDefault();
}
function onPointerMove(ev) {
  if (!state || !state.dragging) return;
  state.pointer = canvasPoint(ev);
  ev.preventDefault();
}
function onPointerUp(ev) {
  if (!state || !state.dragging) return;
  const pull = pullVector();
  state.dragging = false;
  state.pointer = null;
  if (Math.sqrt(pull.x * pull.x + pull.y * pull.y) < 14) return;
  throwBall(-pull.x * LAUNCH_K, -pull.y * LAUNCH_K);
  if (ev && ev.preventDefault) ev.preventDefault();
}
function throwBall(vx, vy) {
  if (!state || state.phase !== 'aim') return;
  state.ball.vx = vx;
  state.ball.vy = vy;
  state.ball.spin = vx * 0.02;
  state.phase = 'flying';
  state.flash = null;
  setMessage('Nice flick — watch it fly!');
}

/* ---------- resolution ---------- */
function scoreBasket() {
  state.streak++;
  const points = 10 + Math.max(0, state.streak - 1) * 5;
  state.score += points;
  state.bin.wobble = 1;
  const bx = state.bin.x, by = state.bin.mouth;
  addBurst(bx, by, '#ffd166', 16);
  addBurst(bx, by, '#7cf6d8', 10);
  state.flash = { text: (state.streak > 1 ? 'SWISH ×' + state.streak : 'SWISH!') + ' +' + points, life: 1000, max: 1000 };
  updateStats();
  saveBest(state.score);
  setMessage('In the bin! Streak ' + state.streak + ' — keep it going.');
  state.phase = 'sunk';
  setTimeout(nextShot, 900);
}
function missShot() {
  state.streak = 0;
  state.flash = { text: 'MISS', life: 700, max: 700 };
  state.ripples.push({ x: state.ball.x, life: 420, max: 420, r: 6 });
  updateStats();
  setMessage('Off the mark — line up the next shot.');
  state.phase = 'miss';
  setTimeout(nextShot, 620);
}
function nextShot() {
  if (!state) return;
  if (state.shot >= SHOTS) { endRound(); return; }
  state.shot++;
  state.bin = newBin();
  resetShot();
  updateStats();
}
function endRound() {
  state.phase = 'over';
  state.roundDone = true;
  saveBest(state.score);
  updateStats();
  const made = state.score > 0 ? Math.min(SHOTS, Math.round(state.score / 10)) : 0;
  setMessage('Round over — nice tossing!');
  showModal(
    '🗑️ Round Over!',
    'You scored ' + state.score + ' points with a best streak on the way. Best score: ' + state.best + '. Try to beat it!',
    'Play Again',
    function () { init(state.diff); }
  );
}
function addBurst(x, y, color, count) {
  for (let i = 0; i < count; i++) {
    state.particles.push({
      x: x, y: y,
      vx: (Math.random() - 0.5) * 260,
      vy: -Math.random() * 240 - 40,
      life: 480 + Math.random() * 420,
      max: 900,
      color: color,
      size: 3 + Math.random() * 4
    });
  }
}

/* ---------- update ---------- */
function update(dt, now) {
  for (let i = state.particles.length - 1; i >= 0; i--) {
    const p = state.particles[i];
    p.life -= dt;
    if (p.life <= 0) { state.particles.splice(i, 1); continue; }
    p.vy += 900 * dt / 1000;
    p.x += p.vx * dt / 1000;
    p.y += p.vy * dt / 1000;
  }
  for (let i = state.ripples.length - 1; i >= 0; i--) {
    const r = state.ripples[i];
    r.life -= dt;
    r.r += 90 * dt / 1000;
    if (r.life <= 0) state.ripples.splice(i, 1);
  }
  if (state.bin && state.bin.wobble > 0) state.bin.wobble = Math.max(0, state.bin.wobble - dt / 420);
  if (state.flash) {
    state.flash.life -= dt;
    if (state.flash.life <= 0) state.flash = null;
  }
  if (state.phase !== 'flying') return;
  const b = state.ball;
  const prevY = b.y;
  b.vy += GRAVITY * dt / 1000;
  b.vx += (state.wind || 0) * dt / 1000;
  b.x += b.vx * dt / 1000;
  b.y += b.vy * dt / 1000;
  b.rot += b.spin * dt / 1000;
  if (b.x < BALL_R) { b.x = BALL_R; b.vx = Math.abs(b.vx) * 0.5; }
  if (b.x > W - BALL_R) { b.x = W - BALL_R; b.vx = -Math.abs(b.vx) * 0.5; }
  // did it cross the bin mouth while falling?
  if (prevY < state.bin.mouth && b.y >= state.bin.mouth && b.vy > 0) {
    if (Math.abs(b.x - state.bin.x) < state.bin.w / 2 - 4) { scoreBasket(); return; }
  }
  if (b.y >= FLOOR - BALL_R && b.vy > 0) {
    b.y = FLOOR - BALL_R;
    if (Math.abs(b.x - state.bin.x) < state.bin.w / 2 - 8) { scoreBasket(); return; }
    missShot();
  }
}

/* ---------- drawing ---------- */
function drawRoom() {
  const wall = ctx.createLinearGradient(0, 0, 0, FLOOR);
  wall.addColorStop(0, '#fff8ec');
  wall.addColorStop(1, '#f4e3c8');
  ctx.fillStyle = wall;
  ctx.fillRect(0, 0, W, FLOOR);
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  for (let y = 46; y < FLOOR - 30; y += 66) {
    for (let x = 40; x < W; x += 76) {
      ctx.beginPath();
      ctx.arc(x + (y % 132 ? 38 : 0), y, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.fillStyle = 'rgba(214,170,110,0.28)';
  ctx.fillRect(0, FLOOR - 8, W, 8);
  const floor = ctx.createLinearGradient(0, FLOOR, 0, H);
  floor.addColorStop(0, '#d9b98c');
  floor.addColorStop(1, '#c9a273');
  ctx.fillStyle = floor;
  ctx.fillRect(0, FLOOR, W, H - FLOOR);
  ctx.strokeStyle = 'rgba(120,84,46,0.18)';
  ctx.lineWidth = 2;
  for (let x = -60; x < W + 120; x += 84) {
    ctx.beginPath();
    ctx.moveTo(x, FLOOR);
    ctx.lineTo(x - 50, H);
    ctx.stroke();
  }
}
function drawBin() {
  const bin = state.bin;
  const w = bin.w;
  const x = bin.x;
  const mouth = bin.mouth;
  const bottom = FLOOR + 2;
  const wob = Math.sin(nowTime() / 60) * bin.wobble * 4;
  ctx.save();
  ctx.translate(x + wob, 0);
  ctx.fillStyle = 'rgba(90,60,30,0.16)';
  ctx.beginPath();
  ctx.ellipse(0, bottom + 4, w / 2 + 12, 9, 0, 0, Math.PI * 2);
  ctx.fill();
  // bin bag inside
  ctx.fillStyle = '#374151';
  ctx.beginPath();
  ctx.moveTo(-w / 2 + 6, mouth + 4);
  ctx.lineTo(w / 2 - 6, mouth + 4);
  ctx.lineTo(w / 2 - 12, bottom - 6);
  ctx.lineTo(-w / 2 + 12, bottom - 6);
  ctx.closePath();
  ctx.fill();
  // bin body
  const body = ctx.createLinearGradient(-w / 2, mouth, w / 2, bottom);
  body.addColorStop(0, '#4a90c4');
  body.addColorStop(0.5, '#3a7aa9');
  body.addColorStop(1, '#2f6b96');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(-w / 2, mouth);
  ctx.lineTo(w / 2, mouth);
  ctx.lineTo(w / 2 - 14, bottom);
  ctx.lineTo(-w / 2 + 14, bottom);
  ctx.closePath();
  ctx.fill();
  // rim
  ctx.fillStyle = '#7cf6d8';
  ctx.beginPath();
  ctx.roundRect(-w / 2 - 5, mouth - 7, w + 10, 12, 6);
  ctx.fill();
  ctx.fillStyle = 'rgba(15,118,110,0.35)';
  ctx.fillRect(-w / 2 - 5, mouth + 2, w + 10, 3);
  // vertical ribs
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 2;
  for (let i = 1; i < 4; i++) {
    const fx = -w / 2 + (w * i) / 4;
    ctx.beginPath();
    ctx.moveTo(fx * 0.94, mouth + 8);
    ctx.lineTo(fx * 0.86, bottom - 6);
    ctx.stroke();
  }
  ctx.restore();
}
function drawBall() {
  const b = state.ball;
  ctx.save();
  ctx.translate(b.x, b.y);
  ctx.rotate(b.rot);
  ctx.fillStyle = '#fdfdf7';
  ctx.beginPath();
  ctx.arc(0, 0, BALL_R, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#d7d3c4';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.strokeStyle = '#cfcaba';
  for (let i = 0; i < b.facets.length; i++) {
    const f = b.facets[i];
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(f.a) * BALL_R, Math.sin(f.a) * BALL_R);
    ctx.lineTo(Math.cos(f.a + 0.9) * f.r, Math.sin(f.a + 0.9) * f.r);
    ctx.stroke();
  }
  ctx.restore();
}
function drawAim() {
  if (!state.dragging || !state.pointer) return;
  const pull = pullVector();
  const b = state.ball;
  ctx.setLineDash([7, 7]);
  ctx.strokeStyle = 'rgba(255,126,103,0.85)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(b.x, b.y);
  ctx.lineTo(b.x + pull.x, b.y + pull.y);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = '#ff7e67';
  ctx.beginPath();
  ctx.arc(b.x + pull.x, b.y + pull.y, 7, 0, Math.PI * 2);
  ctx.fill();
  // predicted arc
  let sx = b.x, sy = b.y, svx = -pull.x * LAUNCH_K, svy = -pull.y * LAUNCH_K;
  ctx.fillStyle = 'rgba(74,144,196,0.5)';
  for (let i = 0; i < 26; i++) {
    const dt = 0.045;
    svy += GRAVITY * dt;
    sx += svx * dt;
    sy += svy * dt;
    if (sy > FLOOR || sx > W) break;
    if (i % 2 === 0) { ctx.beginPath(); ctx.arc(sx, sy, 2.6, 0, Math.PI * 2); ctx.fill(); }
  }
}
function drawWind() {
  if (!state.wind) return;
  const dir = state.wind > 0 ? 1 : -1;
  const cx = W - 74, cy = 44;
  ctx.strokeStyle = 'rgba(74,144,196,0.85)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(cx - 26 * dir, cy);
  ctx.lineTo(cx + 26 * dir, cy);
  ctx.stroke();
  ctx.fillStyle = 'rgba(74,144,196,0.9)';
  ctx.beginPath();
  ctx.moveTo(cx + 34 * dir, cy);
  ctx.lineTo(cx + 18 * dir, cy - 10);
  ctx.lineTo(cx + 18 * dir, cy + 10);
  ctx.closePath();
  ctx.fill();
}
function drawParticles() {
  for (let i = 0; i < state.particles.length; i++) {
    const p = state.particles[i];
    ctx.globalAlpha = Math.max(0, p.life / p.max);
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
  }
  ctx.globalAlpha = 1;
  for (let i = 0; i < state.ripples.length; i++) {
    const r = state.ripples[i];
    ctx.globalAlpha = Math.max(0, r.life / r.max) * 0.6;
    ctx.strokeStyle = '#a0784e';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(r.x, FLOOR - 4, r.r, r.r * 0.38, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}
function drawFlash() {
  if (!state.flash) return;
  const f = state.flash;
  ctx.globalAlpha = Math.max(0, Math.min(1, f.life / 380));
  ctx.font = '800 42px "Baloo 2", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ff7e67';
  ctx.shadowColor = 'rgba(255,209,102,0.9)';
  ctx.shadowBlur = 20;
  ctx.fillText(f.text, W / 2, 96);
  ctx.shadowBlur = 0;
  ctx.globalAlpha = 1;
}
function nowTime() {
  return Date.now();
}
function draw() {
  drawRoom();
  drawBin();
  drawAim();
  drawBall();
  drawParticles();
  drawWind();
  drawFlash();
}
function loop(now) {
  if (lastNow === 0) lastNow = now;
  const dt = Math.min(50, now - lastNow);
  lastNow = now;
  if (state) {
    update(dt, now);
    draw();
  }
  rafId = requestAnimationFrame(loop);
}

/* ---------- input ---------- */
const canvasEl = $('#canvas');
if (canvasEl && canvasEl.addEventListener) {
  canvasEl.addEventListener('pointerdown', onPointerDown);
  canvasEl.addEventListener('pointermove', onPointerMove);
  canvasEl.addEventListener('pointerup', onPointerUp);
  canvasEl.addEventListener('pointercancel', onPointerUp);
}
if (window.addEventListener) {
  window.addEventListener('pointerup', function (ev) { onPointerUp(ev); });
}

initGameFrame({
  title: 'Paper Toss',
  emoji: '🗑️',
  difficulties: [
    { value: 'easy', label: 'Easy' },
    { value: 'medium', label: 'Medium' },
    { value: 'hard', label: 'Hard' }
  ],
  defaultDifficulty: 'medium',
  onDifficulty: function (value) { init(value); },
  onRestart: function () { init(state ? state.diff : 'medium'); }
});

init('medium');
