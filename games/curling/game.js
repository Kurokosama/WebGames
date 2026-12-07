'use strict';

/* Curling — slide stones down the ice and curl them into the house.
   Drag back from the stone to aim and set power, then release. */

const W = 760;
const H = 430;
const BEST_KEY = 'best-curling';

const SHEET = { left: 70, right: 700, top: 74, bottom: 398 };
const HOUSE = { x: 600, y: 236 };
const RINGS = [
  { r: 46, score: 1, color: '#3f7fbf' },
  { r: 30, score: 2, color: '#ffffff' },
  { r: 15, score: 3, color: '#e05252' }
];
const START = { x: 150, y: 236 };
const STONE_R = 17;
const TOTAL_STONES = 8;
const MAX_PULL = 165;
const LAUNCH_K = 3.1;
const STOP_SPEED = 8;
const THROW_MIN_X = 60;
const THROW_MAX_X = 710;
const THROW_MIN_Y = 74;
const THROW_MAX_Y = 398;

const DIFFS = {
  easy:   { wind: 0,  decay: 150, label: 'Easy' },
  medium: { wind: 30, decay: 176, label: 'Medium' },
  hard:   { wind: 58, decay: 200, label: 'Hard' }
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

function randRange(a, b) {
  return a + Math.random() * (b - a);
}

function setMessage(text) {
  const el = document.getElementById('message');
  if (el) el.textContent = text;
}

function updateStats() {
  const scoreEl = document.getElementById('score');
  const shotsEl = document.getElementById('shots');
  const bestEl = document.getElementById('best');
  if (scoreEl) scoreEl.textContent = String(state ? state.score : 0);
  if (shotsEl) shotsEl.textContent = String(state ? state.shots : TOTAL_STONES);
  if (bestEl) bestEl.textContent = state && state.best ? String(state.best) : '—';
}

function stoneScore(stone) {
  const d = Math.hypot(stone.x - HOUSE.x, stone.y - HOUSE.y);
  if (d <= RINGS[2].r) return 3;
  if (d <= RINGS[1].r) return 2;
  if (d <= RINGS[0].r) return 1;
  return 0;
}

function insideSheet(stone) {
  return stone.x > THROW_MIN_X && stone.x < THROW_MAX_X &&
    stone.y > THROW_MIN_Y && stone.y < THROW_MAX_Y;
}

function init(diff) {
  if (rafId) cancelAnimationFrame(rafId);
  const cfg = DIFFS[diff] || DIFFS.medium;
  state = {
    diff: diff in DIFFS ? diff : 'medium',
    cfg: cfg,
    score: 0,
    best: readBest(),
    shots: TOTAL_STONES,
    phase: 'aim',
    stones: [],
    throwStone: null,
    drag: { active: false, sx: 0, sy: 0, x: 0, y: 0 },
    wind: { ax: 0, ay: 0 },
    settleT: 0,
    flash: '',
    flashT: 0,
    particles: [],
    snow: [],
    t: 0
  };
  for (let i = 0; i < 34; i++) {
    state.snow.push({ x: randRange(0, W), y: randRange(0, H), r: randRange(0.6, 1.8), s: randRange(3, 9) });
  }
  setMessage(cfg.wind ? 'Drag back to aim and set power — watch the breeze!' : 'Drag back from the stone to aim and set the power.');
  updateStats();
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
  if (state) rafId = requestAnimationFrame(loop);
}

function pointerPosition(event) {
  const canvas = document.getElementById('canvas');
  const rect = canvas.getBoundingClientRect();
  const x = (event.clientX - rect.left) * (W / rect.width);
  const y = (event.clientY - rect.top) * (H / rect.height);
  return { x: x, y: y };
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
  if (event && event.pointerType) { /* real pointer */ }
  if (pull.power < 0.12) {
    setMessage('Pull back a little further to throw!');
    return;
  }
  throwStone(pull);
}

function throwStone(pull) {
  const stone = {
    x: START.x,
    y: START.y,
    vx: pull.x * LAUNCH_K,
    vy: pull.y * LAUNCH_K,
    stopped: false,
    scored: false,
    trail: []
  };
  state.stones.push(stone);
  state.throwStone = stone;
  const force = Math.hypot(pull.x, pull.y);
  const w = state.cfg.wind;
  state.wind = {
    ax: w ? randRange(-w, w) : 0,
    ay: w ? randRange(-w, w) : 0
  };
  state.phase = 'slide';
  if (w && (Math.abs(state.wind.ax) > 14 || Math.abs(state.wind.ay) > 14)) {
    setMessage('🍃 The breeze is pushing ' + (state.wind.ax > 12 ? 'right' : state.wind.ax < -12 ? 'left' : 'sideways') + '!');
  } else {
    setMessage('Good throw! Watch it curl…');
  }
  void force;
}

function slideStone(stone, dt) {
  if (stone.stopped) return;
  const accel = state.cfg.decay;
  const speed = Math.hypot(stone.vx, stone.vy);
  if (speed > 0) {
    const nx = stone.vx / speed;
    const ny = stone.vy / speed;
    const dec = Math.min(speed, accel * dt);
    stone.vx -= nx * dec;
    stone.vy -= ny * dec;
  }
  stone.vx += state.wind.ax * dt;
  stone.vy += state.wind.ay * dt;
  stone.x += stone.vx * dt;
  stone.y += stone.vy * dt;
  stone.trail.push({ x: stone.x, y: stone.y });
  if (stone.trail.length > 22) stone.trail.shift();
  if (Math.hypot(stone.vx, stone.vy) < STOP_SPEED) {
    stone.vx = 0;
    stone.vy = 0;
    stone.stopped = true;
  }
  if (!insideSheet(stone)) {
    stone.stopped = true;
    stone.out = true;
  }
}

function collideStones() {
  const stones = state.stones;
  for (let i = 0; i < stones.length; i++) {
    for (let j = i + 1; j < stones.length; j++) {
      const a = stones[i];
      const b = stones[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      if (dist === 0 || dist >= STONE_R * 2) continue;
      const nx = dx / dist;
      const ny = dy / dist;
      const overlap = STONE_R * 2 - dist;
      a.x -= nx * overlap / 2;
      a.y -= ny * overlap / 2;
      b.x += nx * overlap / 2;
      b.y += ny * overlap / 2;
      const va = a.vx * nx + a.vy * ny;
      const vb = b.vx * nx + b.vy * ny;
      if (va - vb <= 0) continue;
      const impulse = (va - vb) * 0.92;
      a.vx -= nx * impulse;
      a.vy -= ny * impulse;
      b.vx += nx * impulse;
      b.vy += ny * impulse;
      if (a.stopped || b.stopped) {
        a.stopped = b.stopped = false;
        if (Math.hypot(a.vx, a.vy) < 6) { a.vx = 0; a.vy = 0; a.stopped = true; }
        if (Math.hypot(b.vx, b.vy) < 6) { b.vx = 0; b.vy = 0; b.stopped = true; }
      }
    }
  }
}

function scoreThrow(stone) {
  let points = 0;
  if (!stone.out) points = stoneScore(stone);
  stone.scored = true;
  state.score += points;
  if (points > 0) {
    state.flash = '+' + points + '!';
    state.flashT = 1.1;
    burstAt(stone.x, stone.y, points >= 3 ? 18 : 10);
    if (points >= 3) { /* toast */ }
  } else {
    state.flash = stone.out ? 'OUT!' : 'No score';
    state.flashT = 0.9;
  }
  updateStats();
}

function burstAt(x, y, n) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const s = randRange(30, 120);
    state.particles.push({ x: x, y: y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 20, life: 0.6, max: 0.6, color: '#ffe9a8', r: randRange(2, 4) });
  }
}

function update(dt) {
  if (!state) return;
  state.t += dt;
  state.flashT = Math.max(0, state.flashT - dt);
  if (state.flashT === 0) state.flash = '';
  for (const p of state.particles) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 220 * dt;
    p.life -= dt;
  }
  state.particles = state.particles.filter(function (p) { return p.life > 0; });
  for (const s of state.snow) {
    s.y += s.s * dt;
    s.x += Math.sin(state.t + s.r * 9) * 6 * dt;
    if (s.y > H) { s.y = -4; s.x = randRange(0, W); }
  }

  if (state.phase === 'slide') {
    const stone = state.throwStone;
    if (stone) slideStone(stone, dt);
    for (const s of state.stones) if (s !== stone) slideStone(s, dt);
    collideStones();
    const allStopped = state.stones.every(function (s) { return s.stopped; });
    if (!stone) return;
    if (stone.stopped || allStopped) {
      if (!stone.scored) scoreThrow(stone);
      state.throwStone = null;
      state.shots -= 1;
      updateStats();
      state.phase = 'settle';
      state.settleT = 0.75;
    }
  } else if (state.phase === 'settle') {
    state.settleT -= dt;
    if (state.settleT <= 0) {
      if (state.shots <= 0) {
        finishRound();
      } else {
        state.phase = 'aim';
        state.wind = { ax: 0, ay: 0 };
        setMessage('Stone ' + (TOTAL_STONES - state.shots + 1) + ' of ' + TOTAL_STONES + ' — drag back to aim.');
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
    showModal('🥌 End of the End!', 'You scored ' + state.score + ' point' + (state.score === 1 ? '' : 's') + '. Best: ' + best + '.', 'Play Again', function () {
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

function drawSheet() {
  const g = ctx.createLinearGradient(0, SHEET.top, 0, SHEET.bottom);
  g.addColorStop(0, '#f2fbff');
  g.addColorStop(0.55, '#dceefc');
  g.addColorStop(1, '#c9e4f7');
  roundRect(SHEET.left, SHEET.top, SHEET.right - SHEET.left, SHEET.bottom - SHEET.top, 22);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = 'rgba(74, 144, 196, 0.55)';
  ctx.lineWidth = 3;
  ctx.stroke();
  /* pebbled ice texture */
  for (let i = 0; i < 90; i++) {
    const x = SHEET.left + ((i * 97) % (SHEET.right - SHEET.left));
    const y = SHEET.top + ((i * 53) % (SHEET.bottom - SHEET.top));
    ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.5)' : 'rgba(140,190,225,0.25)';
    ctx.beginPath();
    ctx.arc(x, y, 1.2, 0, Math.PI * 2);
    ctx.fill();
  }
  /* hog lines and center line */
  ctx.strokeStyle = 'rgba(230, 70, 70, 0.55)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(265, SHEET.top + 10);
  ctx.lineTo(265, SHEET.bottom - 10);
  ctx.moveTo(520, SHEET.top + 10);
  ctx.lineTo(520, SHEET.bottom - 10);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(74, 144, 196, 0.3)';
  ctx.beginPath();
  ctx.moveTo(SHEET.left + 12, HOUSE.y);
  ctx.lineTo(SHEET.right - 12, HOUSE.y);
  ctx.stroke();
}

function drawHouse() {
  for (let i = 0; i < RINGS.length; i++) {
    ctx.beginPath();
    ctx.arc(HOUSE.x, HOUSE.y, RINGS[i].r, 0, Math.PI * 2);
    ctx.fillStyle = RINGS[i].color;
    ctx.globalAlpha = 0.92;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  ctx.fillStyle = '#b73333';
  ctx.beginPath();
  ctx.arc(HOUSE.x, HOUSE.y, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = '700 16px "Baloo 2", system-ui, sans-serif';
  ctx.fillStyle = 'rgba(30, 70, 110, 0.85)';
  ctx.textAlign = 'center';
  ctx.fillText('THE HOUSE', HOUSE.x, HOUSE.y - 68);
}

function drawStone(stone) {
  ctx.save();
  ctx.translate(stone.x, stone.y);
  ctx.fillStyle = 'rgba(30, 60, 90, 0.25)';
  ctx.beginPath();
  ctx.ellipse(3, 6, STONE_R, STONE_R * 0.6, 0, 0, Math.PI * 2);
  ctx.fill();
  const g = ctx.createRadialGradient(-5, -5, 3, 0, 0, STONE_R);
  g.addColorStop(0, '#8795a6');
  g.addColorStop(0.55, '#566374');
  g.addColorStop(1, '#2e3844');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, STONE_R, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(15, 25, 35, 0.8)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#e0a800';
  ctx.beginPath();
  ctx.arc(0, 0, STONE_R * 0.45, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#b73333';
  ctx.beginPath();
  ctx.arc(0, 0, STONE_R * 0.22, 0, Math.PI * 2);
  ctx.fill();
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
  const highlight = START;
  ctx.save();
  ctx.strokeStyle = 'rgba(53, 110, 160, 0.75)';
  ctx.lineWidth = 4;
  ctx.setLineDash([10, 8]);
  ctx.beginPath();
  ctx.moveTo(highlight.x, highlight.y);
  ctx.lineTo(highlight.x + dx * (60 + pull.power * 150), highlight.y + dy * (60 + pull.power * 150));
  ctx.stroke();
  ctx.setLineDash([]);
  /* power arc */
  ctx.beginPath();
  ctx.arc(highlight.x, highlight.y, 34, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pull.power);
  ctx.strokeStyle = 'rgba(255, 126, 103, 0.95)';
  ctx.lineWidth = 7;
  ctx.stroke();
  ctx.font = '800 15px "Baloo 2", system-ui, sans-serif';
  ctx.fillStyle = '#33505e';
  ctx.textAlign = 'center';
  ctx.fillText('Power ' + Math.round(pull.power * 100) + '%', highlight.x, highlight.y + 66);
  ctx.restore();
}

function drawStartMarker() {
  if (state.phase !== 'aim') return;
  ctx.save();
  ctx.strokeStyle = 'rgba(74, 144, 196, 0.8)';
  ctx.lineWidth = 3;
  ctx.setLineDash([6, 6]);
  ctx.beginPath();
  ctx.arc(START.x, START.y, STONE_R + 5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = '#566374';
  ctx.beginPath();
  ctx.arc(START.x, START.y, STONE_R - 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawTrails() {
  for (const s of state.stones) {
    if (!s.trail.length) continue;
    ctx.beginPath();
    for (let i = 0; i < s.trail.length; i++) {
      const p = s.trail[i];
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.strokeStyle = 'rgba(130, 175, 210, 0.4)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}

function drawWind() {
  if (!state.cfg.wind || (state.wind.ax === 0 && state.wind.ay === 0)) return;
  const mag = Math.hypot(state.wind.ax, state.wind.ay);
  const ox = 130;
  const oy = 54;
  ctx.save();
  ctx.font = '700 14px "Baloo 2", system-ui, sans-serif';
  ctx.fillStyle = '#3f6f9e';
  ctx.textAlign = 'left';
  ctx.fillText('Breeze', ox - 6, oy - 12);
  ctx.translate(ox, oy);
  ctx.rotate(Math.atan2(state.wind.ay, state.wind.ax));
  ctx.strokeStyle = 'rgba(63, 111, 158, 0.9)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-14, 0);
  ctx.lineTo(26, 0);
  ctx.lineTo(17, -6);
  ctx.moveTo(26, 0);
  ctx.lineTo(17, 6);
  ctx.stroke();
  ctx.restore();
  ctx.fillStyle = '#3f6f9e';
  ctx.font = '700 12px "Baloo 2", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(Math.round(mag) + '', ox + 34, oy + 4);
}

function drawParticles() {
  for (const p of state.particles) {
    const alpha = Math.max(0, p.life / p.max);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}

function drawFlash() {
  if (!state.flash) return;
  ctx.save();
  ctx.globalAlpha = Math.min(1, state.flashT / 0.4);
  ctx.font = '800 46px "Baloo 2", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffe9a8';
  ctx.strokeStyle = 'rgba(60, 40, 10, 0.55)';
  ctx.lineWidth = 8;
  ctx.strokeText(state.flash, W / 2, 178);
  ctx.fillText(state.flash, W / 2, 178);
  ctx.restore();
}

function drawSnow() {
  for (const s of state.snow) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawBackdrop() {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#b9e3ff');
  g.addColorStop(0.45, '#d8f1ff');
  g.addColorStop(1, '#eaf8ff');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  /* distant snow hills */
  ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.beginPath();
  ctx.moveTo(0, 92);
  ctx.quadraticCurveTo(120, 46, 250, 90);
  ctx.quadraticCurveTo(370, 132, 520, 88);
  ctx.quadraticCurveTo(660, 48, 760, 96);
  ctx.lineTo(W, 80);
  ctx.lineTo(W, 0);
  ctx.lineTo(0, 0);
  ctx.closePath();
  ctx.fill();
}

function draw() {
  ctx.clearRect(0, 0, W, H);
  drawBackdrop();
  drawSnow();
  drawSheet();
  drawHouse();
  drawTrails();
  drawStartMarker();
  for (const s of state.stones) drawStone(s);
  drawAim();
  drawWind();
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
  title: 'Curling',
  emoji: '🥌',
  difficulties: [
    { value: 'easy', label: 'Easy' },
    { value: 'medium', label: 'Medium' },
    { value: 'hard', label: 'Hard' }
  ],
  defaultDifficulty: 'medium',
  onDifficulty: function (diff) { init(diff); },
  onRestart: function () { init(state ? state.diff : 'medium'); }
});

init('medium');
