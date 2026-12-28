/* Fruit Ninja — full-window canvas, gentle arcs, forgiving rules. */
'use strict';

const canvas = $('#game-canvas');
const ctx = canvas.getContext('2d');
const W = 1280;
const H = 720;
const GRAVITY = 620;          // px / s², floaty on purpose
const FRUITS = [
  { e: '🍉', juice: '#ff4d6d' }, { e: '🍎', juice: '#ff5a4d' }, { e: '🍌', juice: '#ffe14d' },
  { e: '🍇', juice: '#a463f2' }, { e: '🍓', juice: '#ff4d6d' }, { e: '🍊', juice: '#ff9f1c' },
  { e: '🍍', juice: '#ffd23f' }, { e: '🥝', juice: '#8ac926' },
];
const LEVELS = {
  easy: { lives: 6, every: 1.5, bomb: 0.06, max: 2 },
  normal: { lives: 5, every: 1.25, bomb: 0.1, max: 3 },
  hard: { lives: 3, every: 0.95, bomb: 0.16, max: 4 },
};

let level = 'easy';
let state = null;
let rafId = null;
let lastTime = 0;
let best = 0;
try { best = Number(localStorage.getItem('kgl.fruit.best')) || 0; } catch (e) { /* private mode */ }

function initState() {
  state = {
    score: 0, lives: LEVELS[level].lives, time: 0, spawnIn: 0.6,
    fruits: [], halves: [], drops: [], words: [], trail: [],
    down: false, last: null, swipeCount: 0, flash: 0, over: false, started: false,
  };
}

function spawn(forceFruit) {
  const rules = LEVELS[level];
  // no bombs during the first 12 seconds
  const bomb = !forceFruit && state.time > 12 && Math.random() < rules.bomb;
  const kind = bomb ? { e: '💣', juice: '#555' } : pick(FRUITS);
  const x = randInt(180, W - 180);
  // peak between 55% and 85% of the screen, so there is time to react
  const rise = H * (0.55 + Math.random() * 0.3) + 80;
  const vy = -Math.sqrt(2 * GRAVITY * rise);
  state.fruits.push({
    x, y: H + 70, vx: (W / 2 - x) * 0.18 + randInt(-60, 60), vy,
    r: bomb ? 50 : 66, kind, bomb, rot: 0, vrot: (Math.random() - 0.5) * 2,
  });
}

function say(text, x, y, color) {
  state.words.push({ text, x, y, color, life: 1 });
}

function loseLife(x, y, text) {
  state.lives--;
  say(text, x, y, '#d7263d');
  if (window.sfx) window.sfx('bad');
  updateUI();
  if (state.lives <= 0) endGame();
}

function update(dt) {
  if (state.over) return;
  state.time += dt;
  state.spawnIn -= dt;
  if (state.spawnIn <= 0) {
    const rules = LEVELS[level];
    const count = 1 + Math.floor(Math.random() * Math.min(rules.max, 1 + state.time / 20));
    for (let i = 0; i < count; i++) spawn(i === 0);
    state.spawnIn = Math.max(rules.every * 0.7, rules.every + 0.5 - state.time / 120);
  }
  for (const f of state.fruits) {
    f.vy += GRAVITY * dt;
    f.x += f.vx * dt;
    f.y += f.vy * dt;
    f.rot += f.vrot * dt;
    if (f.y > H + 90 && f.vy > 0) {
      f.gone = true;
      if (!f.bomb) loseLife(Math.max(90, Math.min(W - 90, f.x)), H - 50, 'Missed!');
      if (state.over) return;
    }
  }
  state.fruits = state.fruits.filter((f) => !f.gone);
  for (const h of state.halves) { h.vy += GRAVITY * 1.6 * dt; h.x += h.vx * dt; h.y += h.vy * dt; h.rot += h.vrot * dt; }
  state.halves = state.halves.filter((h) => h.y < H + 120);
  for (const d of state.drops) { d.vy += GRAVITY * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.life -= dt; }
  state.drops = state.drops.filter((d) => d.life > 0);
  for (const w of state.words) { w.y -= 50 * dt; w.life -= dt; }
  state.words = state.words.filter((w) => w.life > 0);
  state.trail.forEach((p) => { p.life -= dt; });
  state.trail = state.trail.filter((p) => p.life > 0);
  state.flash = Math.max(0, state.flash - dt);
}

function slice(f, angle) {
  f.gone = true;
  if (f.bomb) {
    state.flash = 0.4;
    loseLife(f.x, f.y, 'Boom!');
    return;
  }
  state.score += 1;
  state.swipeCount++;
  if (state.swipeCount >= 2) {
    state.score += 1;
    say('Combo x' + state.swipeCount + '!', f.x, f.y - 70, '#e8590c');
  }
  // every 30 points earns a heart back
  if (state.score % 30 === 0 && state.lives < LEVELS[level].lives) {
    state.lives++;
    say('+❤️', W / 2, 120, '#d7263d');
  }
  for (const side of [-1, 1]) {
    state.halves.push({
      x: f.x, y: f.y, vx: f.vx + Math.cos(angle + Math.PI / 2) * 220 * side,
      vy: f.vy * 0.4 + Math.sin(angle + Math.PI / 2) * 220 * side,
      rot: 0, vrot: side * 3, side, angle, kind: f.kind, r: f.r,
    });
  }
  for (let i = 0; i < 18; i++) {
    const a = Math.random() * Math.PI * 2;
    const s = 80 + Math.random() * 360;
    state.drops.push({ x: f.x, y: f.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, r: 4 + Math.random() * 9, life: 0.7, color: f.kind.juice });
  }
  if (window.sfx) window.sfx('slice');
  updateUI();
}

// does the swipe segment a→b cross this fruit? (generous hit radius)
function sliceSegment(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const len2 = dx * dx + dy * dy || 1;
  for (const f of state.fruits) {
    if (f.gone || state.over) continue;
    const t = Math.max(0, Math.min(1, ((f.x - a.x) * dx + (f.y - a.y) * dy) / len2));
    const reach = f.bomb ? f.r * 0.8 : f.r * 1.15;
    if (Math.hypot(a.x + dx * t - f.x, a.y + dy * t - f.y) <= reach) slice(f, Math.atan2(dy, dx));
  }
}

function emoji(e, size) {
  ctx.font = `${size}px serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#000';
  ctx.fillText(e, 0, 0);
}

function draw() {
  ctx.clearRect(0, 0, W, H);
  for (const d of state.drops) {
    ctx.globalAlpha = Math.min(1, d.life * 2);
    ctx.fillStyle = d.color;
    ctx.beginPath();
    ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const h of state.halves) {
    ctx.save();
    ctx.translate(h.x, h.y);
    ctx.rotate(h.angle + h.rot);
    ctx.beginPath();
    ctx.rect(-h.r * 2, h.side < 0 ? -h.r * 2 : 0, h.r * 4, h.r * 2);
    ctx.clip();
    ctx.rotate(-h.angle);
    emoji(h.kind.e, h.r * 2);
    ctx.restore();
  }
  for (const f of state.fruits) {
    ctx.save();
    ctx.translate(f.x, f.y);
    ctx.rotate(f.rot);
    if (f.bomb) {
      ctx.fillStyle = 'rgba(215, 38, 61, 0.25)';
      ctx.beginPath();
      ctx.arc(0, 0, f.r * 1.25, 0, Math.PI * 2);
      ctx.fill();
    }
    emoji(f.kind.e, f.r * 2);
    ctx.restore();
  }
  ctx.lineCap = 'round';
  for (let i = 1; i < state.trail.length; i++) {
    const a = state.trail[i - 1], b = state.trail[i];
    if (b.first) continue;
    ctx.strokeStyle = `rgba(255,255,255,${Math.min(1, b.life * 6)})`;
    ctx.lineWidth = Math.max(2, b.life * 90);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  for (const w of state.words) {
    ctx.globalAlpha = Math.min(1, w.life * 2);
    ctx.font = '800 48px "Baloo 2", sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#fff';
    ctx.strokeText(w.text, w.x, w.y);
    ctx.fillStyle = w.color;
    ctx.fillText(w.text, w.x, w.y);
  }
  ctx.globalAlpha = 1;
  if (!state.started) {
    ctx.font = '800 44px "Baloo 2", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#33505e';
    ctx.fillText('Hold and swipe across the fruit!', W / 2, H * 0.3);
  }
  if (state.flash) {
    ctx.fillStyle = `rgba(255,80,60,${state.flash})`;
    ctx.fillRect(0, 0, W, H);
  }
}

function updateUI() {
  $('#score').textContent = state.score;
  $('#best').textContent = Math.max(best, state.score);
  $('#lives').textContent = '❤️'.repeat(Math.max(0, state.lives)) || '💔';
}

function endGame() {
  state.over = true;
  const record = state.score > best;
  if (record) {
    best = state.score;
    try { localStorage.setItem('kgl.fruit.best', String(best)); } catch (e) { /* private mode */ }
  }
  updateUI();
  $('#fruit-overlay').classList.remove('hidden');
  $('#fruit-overlay-title').textContent = record ? '🏆 New best!' : '🍉 Nice slicing!';
  $('#fruit-overlay-text').textContent = `You sliced your way to ${state.score} points.`;
  if (record) burstConfetti();
}

function pointFrom(e) {
  const rect = canvas.getBoundingClientRect();
  return { x: (e.clientX - rect.left) * (W / rect.width), y: (e.clientY - rect.top) * (H / rect.height) };
}
canvas.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  state.down = true;
  state.started = true;
  state.swipeCount = 0;
  state.last = pointFrom(e);
  state.trail.push({ ...state.last, life: 0.16, first: true });
});
canvas.addEventListener('pointermove', (e) => {
  if (!state.down || state.over) return;
  const p = pointFrom(e);
  sliceSegment(state.last, p);
  state.trail.push({ ...p, life: 0.16 });
  state.last = p;
});
for (const type of ['pointerup', 'pointercancel']) {
  window.addEventListener(type, () => { state.down = false; });
}

function loop(t) {
  const dt = Math.min(0.05, (t - lastTime) / 1000 || 0.016);
  lastTime = t;
  update(dt);
  draw();
  rafId = requestAnimationFrame(loop);
}

function restart() {
  cancelAnimationFrame(rafId);
  initState();
  $('#fruit-overlay').classList.add('hidden');
  updateUI();
  lastTime = 0;
  rafId = requestAnimationFrame(loop);
}

initGameFrame({
  title: 'Fruit Ninja',
  emoji: '🍉',
  difficulties: ['easy', 'normal', 'hard'],
  defaultDifficulty: 'easy',
  onDifficulty: (d) => { level = d; restart(); },
  onRestart: restart,
});
$('#fruit-restart-btn').addEventListener('click', restart);
restart();
