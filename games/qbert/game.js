'use strict';

/* ============================================================
   Q*bert — isometric pyramid hopping game
   ============================================================ */

const W = 640, H = 560;
const CUBE_W = 92, CUBE_H = 46, CUBE_D = 28, ROW_STEP = 64, TOP_Y = 148;
const BEST_KEY = 'best-qbert';
const TARGETS = ['#ffd166', '#ff8a6b', '#7cf6d8'];
const DIRS = [[-1, 0], [-1, 1], [1, 0], [1, 1]]; // ↖, ↗, ↙, ↘
const HOP_MS = 230, ENEMY_HOP_MS = 300;
const DIFFS = {
  easy:   { side: 3, enemyMs: 880, enemies: 1, label: 'Easy · 3 rows' },
  medium: { side: 4, enemyMs: 660, enemies: 1, label: 'Medium · 4 rows' },
  hard:   { side: 5, enemyMs: 520, enemies: 2, label: 'Hard · 5 rows' }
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
  const bestEl = $('#best');
  $('#score').textContent = state.score;
  $('#level').textContent = state.level;
  $('#lives').textContent = Math.max(0, state.lives);
  bestEl.textContent = state.best > 0 ? state.best : '—';
}
function shade(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) + amount, g = ((n >> 8) & 255) + amount, b = (n & 255) + amount;
  r = Math.max(0, Math.min(255, r)); g = Math.max(0, Math.min(255, g)); b = Math.max(0, Math.min(255, b));
  return 'rgb(' + r + ',' + g + ',' + b + ')';
}
function cubeCenter(r, c) {
  return { x: W / 2 + (c - r / 2) * CUBE_W, y: TOP_Y + r * ROW_STEP };
}
function findCube(r, c) {
  for (let i = 0; i < state.cubes.length; i++) {
    const cube = state.cubes[i];
    if (cube.r === r && cube.c === c) return cube;
  }
  return null;
}
function buildCubes(side) {
  const cubes = [];
  for (let r = 0; r < side; r++) {
    for (let c = 0; c <= r; c++) cubes.push({ r: r, c: c, flipped: false });
  }
  return cubes;
}
function spawnEnemies() {
  const list = [];
  const used = {};
  const side = state.side;
  for (let i = 0; i < state.cfg.enemies; i++) {
    let r = side - 1, c = randInt(0, side - 1), guard = 0;
    while ((used[r + ':' + c] || (r === state.player.r && c === state.player.c)) && guard++ < 80) {
      r = side - 1; c = randInt(0, side - 1);
    }
    used[r + ':' + c] = true;
    list.push({ r: r, c: c, hop: null, phase: Math.random() * 6 });
  }
  return list;
}
function startLevel() {
  state.player = { r: 0, c: 0, hop: null };
  state.enemies = spawnEnemies();
  state.particles = [];
  state.phase = 'playing';
  state.clearAt = 0;
  state.hitAt = 0;
  state.modalShown = false;
  state.nextEnemyAt = lastNow + state.cfg.enemyMs;
  state.flash = { text: 'LEVEL ' + state.level, life: 1150, max: 1150 };
  if (state.level > 1) setMessage('Level ' + state.level + ' — turn every cube gold!');
  updateStats();
}
function init(diff) {
  if (rafId) cancelAnimationFrame(rafId);
  lastNow = 0;
  const cfg = DIFFS[diff] || DIFFS.easy;
  state = {
    diff: diff,
    cfg: cfg,
    side: cfg.side,
    level: 1,
    score: 0,
    lives: 3,
    target: TARGETS[0],
    cubes: [],
    player: { r: 0, c: 0, hop: null },
    enemies: [],
    particles: [],
    flash: null,
    phase: 'playing',
    falling: null,
    nextEnemyAt: 0,
    clearAt: 0,
    hitAt: 0,
    overAt: 0,
    modalShown: false,
    best: readBest(),
    stars: []
  };
  for (let i = 0; i < 60; i++) {
    state.stars.push({ x: Math.random() * W, y: Math.random() * (H * 0.55), r: Math.random() * 1.7 + 0.5, a: Math.random() * 0.6 + 0.25 });
  }
  state.cubes = buildCubes(state.side);
  startLevel();
  if (!ctx) {
    const canvas = $('#canvas');
    if (canvas && canvas.getContext) ctx = canvas.getContext('2d');
  }
  rafId = requestAnimationFrame(loop);
}

/* ---------- turning ---------- */
function turnCube() {
  const cube = findCube(state.player.r, state.player.c);
  if (!cube || cube.flipped) return;
  cube.flipped = true;
  state.score += 10;
  const p = cubeCenter(cube.r, cube.c);
  addBurst(p.x, p.y - 8, state.target, 8);
  updateStats();
  if (state.cubes.every(function (c) { return c.flipped; })) clearLevel();
}
function clearLevel() {
  state.phase = 'cleared';
  const bonus = 50 * state.level;
  state.score += bonus;
  state.flash = { text: 'LEVEL CLEAR! +' + bonus, life: 1300, max: 1300 };
  state.clearAt = lastNow + 1200;
  saveBest(state.score);
  burstConfetti();
  updateStats();
  setMessage('Perfect! Every cube is gold — here comes a faster level…');
}
function hitPlayer(message) {
  if (state.phase !== 'playing') return;
  state.lives--;
  state.phase = 'hit';
  state.hitAt = lastNow + 720;
  state.flash = { text: 'OUCH!', life: 900, max: 900 };
  addBurst(cubeCenter(state.player.r, state.player.c).x, cubeCenter(state.player.r, state.player.c).y - 10, '#ff7e67', 16);
  updateStats();
  setMessage(message);
}
function fallOff() {
  state.phase = 'falling';
  state.falling = { t: 0, x: cubeCenter(state.player.r, state.player.c).x, y: cubeCenter(state.player.r, state.player.c).y };
  setMessage('Whoops — off the edge!');
}
function gameOver() {
  state.phase = 'over';
  state.overAt = lastNow + 650;
  saveBest(state.score);
  state.flash = { text: 'GAME OVER', life: 1400, max: 1400 };
  updateStats();
}
function resetPositions() {
  state.player = { r: 0, c: 0, hop: null };
  state.enemies = spawnEnemies();
  state.phase = 'playing';
  state.nextEnemyAt = lastNow + state.cfg.enemyMs;
  state.flash = { text: 'TRY AGAIN', life: 900, max: 900 };
}
function hop(dir) {
  if (!state || state.phase !== 'playing' || state.player.hop) return;
  const d = DIRS[dir];
  if (!d) return;
  const nr = state.player.r + d[0];
  const nc = state.player.c + d[1];
  if (nr < 0 || nc < 0 || nr >= state.side || nc > nr) { fallOff(); return; }
  state.player.hop = {
    fromR: state.player.r, fromC: state.player.c,
    toR: nr, toC: nc, t: 0
  };
}
function knockPlayer() {
  state.lives--;
  state.phase = 'hit';
  state.hitAt = lastNow + 720;
  state.flash = { text: 'OUCH!', life: 900, max: 900 };
  addBurst(cubeCenter(state.player.r, state.player.c).x, cubeCenter(state.player.r, state.player.c).y - 10, '#ff7e67', 16);
  updateStats();
}

/* ---------- enemies ---------- */
function startEnemyHops() {
  let chasing = Math.random() < 0.72;
  for (let i = 0; i < state.enemies.length; i++) {
    const e = state.enemies[i];
    if (e.hop) continue;
    const options = [];
    for (let d = 0; d < 4; d++) {
      const nr = e.r + DIRS[d][0], nc = e.c + DIRS[d][1];
      if (nr >= 0 && nc >= 0 && nr < state.side && nc <= nr) {
        const dist = Math.abs(nr - state.player.r) + Math.abs(nc - state.player.c);
        options.push({ d: d, nr: nr, nc: nc, dist: dist });
      }
    }
    if (!options.length) continue;
    let choice;
    if (chasing) {
      choice = options[0];
      for (let k = 1; k < options.length; k++) if (options[k].dist < choice.dist) choice = options[k];
    } else {
      choice = pick(options);
    }
    e.hop = { fromR: e.r, fromC: e.c, toR: choice.nr, toC: choice.nc, t: 0 };
  }
}
function resolveEnemyLanding(e) {
  if (e.r === state.player.r && e.c === state.player.c) knockPlayer('A bouncer got you!');
}
function addBurst(x, y, color, count) {
  for (let i = 0; i < count; i++) {
    state.particles.push({
      x: x, y: y,
      vx: (Math.random() - 0.5) * 210,
      vy: -Math.random() * 170 - 30,
      life: 520 + Math.random() * 320,
      max: 840,
      color: color,
      size: 3 + Math.random() * 4
    });
  }
}

/* ---------- update ---------- */
function update(dt, now) {
  if (state.phase === 'playing' || state.phase === 'falling' || state.phase === 'hit' || state.phase === 'cleared') {
    if (state.player.hop) {
      const h = state.player.hop;
      h.t += dt / HOP_MS;
      if (h.t >= 1) {
        state.player.r = h.toR; state.player.c = h.toC;
        state.player.hop = null;
        if (state.phase === 'playing') {
          turnCube();
          for (let i = 0; i < state.enemies.length; i++) {
            const e = state.enemies[i];
            if (e.r === state.player.r && e.c === state.player.c) { knockPlayer('A bouncer got you!'); break; }
          }
        }
      }
    }
    if (state.falling) {
      state.falling.t += dt / 620;
      if (state.falling.t >= 1) {
        state.falling = null;
        state.lives--;
        updateStats();
        if (state.lives > 0) { resetPositions(); }
        else { gameOver(); }
      }
    }
    for (let i = 0; i < state.enemies.length; i++) {
      const e = state.enemies[i];
      if (!e.hop) continue;
      e.hop.t += dt / ENEMY_HOP_MS;
      if (e.hop.t >= 1) {
        e.r = e.hop.toR; e.c = e.hop.toC;
        e.hop = null;
        resolveEnemyLanding(e);
        if (state.phase !== 'playing') break;
      }
    }
    if (state.phase === 'playing' && now >= state.nextEnemyAt) {
      startEnemyHops();
      const speed = Math.max(300, state.cfg.enemyMs - (state.level - 1) * 40);
      state.nextEnemyAt = now + speed;
    }
    if (state.phase === 'cleared' && now >= state.clearAt) {
      state.level++;
      state.target = TARGETS[(state.level - 1) % TARGETS.length];
      state.cubes = buildCubes(state.side);
      startLevel();
    }
    if (state.phase === 'hit' && now >= state.hitAt) {
      if (state.lives <= 0) gameOver();
      else resetPositions();
    }
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.life -= dt;
      if (p.life <= 0) { state.particles.splice(i, 1); continue; }
      p.vy += 520 * dt / 1000;
      p.x += p.vx * dt / 1000;
      p.y += p.vy * dt / 1000;
    }
    if (state.flash) {
      state.flash.life -= dt;
      if (state.flash.life <= 0) state.flash = null;
    }
  }
  if (state.phase === 'over' && !state.modalShown && now >= state.overAt) {
    state.modalShown = true;
    showModal('💥 Game Over!', 'You painted your way to ' + state.score + ' points and reached level ' + state.level + '. Best: ' + state.best + '.', 'Try Again', function () { init(state.diff); });
  }
}

/* ---------- drawing ---------- */
function hopOffset(hop, from, to) {
  const t = hop ? Math.min(1, hop.t) : 1;
  const x = from.x + (to.x - from.x) * t;
  const y = from.y + (to.y - from.y) * t - Math.sin(Math.PI * t) * 36;
  return { x: x, y: y, t: t };
}
function drawCubeTop(cx, cy, color) {
  ctx.beginPath();
  ctx.moveTo(cx, cy - CUBE_H / 2);
  ctx.lineTo(cx + CUBE_W / 2, cy);
  ctx.lineTo(cx, cy + CUBE_H / 2);
  ctx.lineTo(cx - CUBE_W / 2, cy);
  ctx.closePath();
  const g = ctx.createLinearGradient(cx - CUBE_W / 2, cy - CUBE_H / 2, cx + CUBE_W / 2, cy + CUBE_H / 2);
  g.addColorStop(0, shade(color, 26));
  g.addColorStop(1, color);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}
function drawCubeFaces(cx, cy, color) {
  const hw = CUBE_W / 2, hh = CUBE_H / 2;
  // left face
  ctx.beginPath();
  ctx.moveTo(cx - hw, cy);
  ctx.lineTo(cx, cy + hh);
  ctx.lineTo(cx, cy + hh + CUBE_D);
  ctx.lineTo(cx - hw, cy + CUBE_D);
  ctx.closePath();
  ctx.fillStyle = shade(color, -42);
  ctx.fill();
  // right face
  ctx.beginPath();
  ctx.moveTo(cx + hw, cy);
  ctx.lineTo(cx, cy + hh);
  ctx.lineTo(cx, cy + hh + CUBE_D);
  ctx.lineTo(cx + hw, cy + CUBE_D);
  ctx.closePath();
  ctx.fillStyle = shade(color, -22);
  ctx.fill();
}
function drawPyramid() {
  for (let r = 0; r < state.side; r++) {
    for (let c = 0; c <= r; c++) {
      const cube = findCube(r, c);
      if (!cube) continue;
      const p = cubeCenter(r, c);
      const color = cube.flipped ? state.target : '#4a90c4';
      drawCubeFaces(p.x, p.y, color);
      drawCubeTop(p.x, p.y, color);
      if (cube.flipped) {
        ctx.fillStyle = 'rgba(255,255,255,0.55)';
        ctx.beginPath();
        ctx.arc(p.x, p.y, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}
function drawFrog() {
  const from = cubeCenter(state.player.hop ? state.player.hop.fromR : state.player.r, state.player.hop ? state.player.hop.fromC : state.player.c);
  const to = cubeCenter(state.player.hop ? state.player.hop.toR : state.player.r, state.player.hop ? state.player.hop.toC : state.player.c);
  const pos = hopOffset(state.player.hop, from, to);
  let x = pos.x, y = pos.y - 14, rot = 0;
  if (state.phase === 'falling' && state.falling) {
    const t = Math.min(1, state.falling.t);
    x = state.falling.x + 90 * t;
    y = state.falling.y - 14 + 240 * t * t;
    rot = t * 2.4;
  }
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.fillStyle = '#7cf6d8';
  ctx.beginPath();
  ctx.ellipse(0, 2, 17, 15, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#0f766e';
  ctx.lineWidth = 2;
  ctx.stroke();
  // eyes
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(-7, -7, 6, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(7, -7, 6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#0f172a';
  ctx.beginPath(); ctx.arc(-6, -6, 2.8, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(8, -6, 2.8, 0, Math.PI * 2); ctx.fill();
  // snout
  ctx.fillStyle = '#ff8a6b';
  ctx.beginPath(); ctx.arc(0, 6, 4.5, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}
function drawEnemy(e) {
  const from = cubeCenter(e.hop ? e.hop.fromR : e.r, e.hop ? e.hop.fromC : e.c);
  const to = cubeCenter(e.hop ? e.hop.toR : e.r, e.hop ? e.hop.toC : e.c);
  const pos = hopOffset(e.hop, from, to);
  const bob = Math.sin((Date.now() / 220) + e.phase) * 3;
  const x = pos.x, y = pos.y - 15 + bob;
  ctx.fillStyle = '#c79bff';
  ctx.beginPath();
  ctx.arc(x, y, 13, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#6d28d9';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(x - 4.5, y - 4, 4, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(x + 4.5, y - 4, 4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#1e1b4b';
  ctx.beginPath(); ctx.arc(x - 4, y - 4, 1.8, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(x + 5, y - 4, 1.8, 0, Math.PI * 2); ctx.fill();
  // angry brows
  ctx.strokeStyle = '#4c1d95';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(x - 8, y - 10); ctx.lineTo(x - 2, y - 8); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x + 8, y - 10); ctx.lineTo(x + 2, y - 8); ctx.stroke();
}
function drawParticles() {
  for (let i = 0; i < state.particles.length; i++) {
    const p = state.particles[i];
    ctx.globalAlpha = Math.max(0, p.life / p.max);
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
  }
  ctx.globalAlpha = 1;
}
function drawFlash() {
  if (!state.flash) return;
  const f = state.flash;
  ctx.globalAlpha = Math.max(0, Math.min(1, f.life / 400));
  ctx.font = '800 40px "Baloo 2", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff7d6';
  ctx.shadowColor = 'rgba(255,209,102,0.85)';
  ctx.shadowBlur = 22;
  ctx.fillText(f.text, W / 2, 92);
  ctx.shadowBlur = 0;
  ctx.globalAlpha = 1;
}
function draw() {
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#1b1445');
  sky.addColorStop(0.6, '#2b1b5e');
  sky.addColorStop(1, '#3d1f63');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < state.stars.length; i++) {
    const s = state.stars[i];
    ctx.globalAlpha = s.a;
    ctx.fillStyle = '#fff8e1';
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  drawPyramid();
  for (let i = 0; i < state.enemies.length; i++) drawEnemy(state.enemies[i]);
  drawFrog();
  drawParticles();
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
function bindPad(id, dir) {
  const btn = $('#' + id);
  if (!btn) return;
  btn.addEventListener('click', function () { hop(dir); });
}
bindPad('pad-ul', 0);
bindPad('pad-ur', 1);
bindPad('pad-dl', 2);
bindPad('pad-dr', 3);

const KEY_DIRS = {
  ArrowLeft: 0, KeyA: 0, q: 0, Q: 0,
  ArrowUp: 1, KeyW: 1, e: 1, E: 1,
  ArrowDown: 2, KeyS: 2, z: 2, Z: 2,
  ArrowRight: 3, KeyD: 3, c: 3, C: 3
};
if (window.addEventListener) {
  window.addEventListener('keydown', function (ev) {
    if (ev.key === ' ' || ev.key === 'Spacebar') { ev.preventDefault(); return; }
    const dir = KEY_DIRS[ev.code] !== undefined ? KEY_DIRS[ev.code] : KEY_DIRS[ev.key];
    if (dir !== undefined) { ev.preventDefault(); hop(dir); }
  });
}

initGameFrame({
  title: 'Q*bert',
  emoji: '🐸',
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
