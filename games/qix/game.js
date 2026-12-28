/* Qix — Kids Game Land */
'use strict';

let state = null;
let keysBound = false;
let padsBound = false;

const CELL = 8;
const COLS = 83;
const ROWS = 57;
const FIELD = { left: 28, top: 40, right: 28 + COLS * CELL, bottom: 40 + ROWS * CELL };
const BEST_KEY = 'best-qix';
const TARGET_PCT = { easy: 60, medium: 70, hard: 75 };
const DIFFS = {
  easy:   { sparks: 1, sparkSpeed: 72,  moveMs: 50, lives: 3 },
  medium: { sparks: 2, sparkSpeed: 96,  moveMs: 44, lives: 3 },
  hard:   { sparks: 3, sparkSpeed: 122, moveMs: 38, lives: 3 }
};
const MAX_SPARKS = 5;

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function idx(x, y) { return y * COLS + x; }
function cellCenter(c, r) { return { x: FIELD.left + c * CELL + CELL / 2, y: FIELD.top + r * CELL + CELL / 2 }; }
function readBest() {
  const v = parseInt(localStorage.getItem(BEST_KEY), 10);
  return isNaN(v) ? 0 : v;
}
function saveBest(v) { if (v > readBest()) localStorage.setItem(BEST_KEY, String(v)); }
function setMessage(text) { const el = $('#message'); if (el) el.textContent = text; }
function updateStats() {
  const pct = state.claimedPct;
  const claimedEl = $('#claimed'); if (claimedEl) claimedEl.textContent = pct + '%';
  const livesEl = $('#lives'); if (livesEl) livesEl.textContent = state.lives;
  const levelEl = $('#level'); if (levelEl) levelEl.textContent = state.level;
  const bestEl = $('#best'); if (bestEl) bestEl.textContent = state.best ? state.best + '%' : '—';
}
function makeBorderGrid() {
  const grid = new Uint8Array(COLS * ROWS);
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    if (r === 0 || r === ROWS - 1 || c === 0 || c === COLS - 1) grid[idx(c, r)] = 1;
  }
  return grid;
}
function countClaimed() {
  let n = 0;
  for (let i = 0; i < state.grid.length; i++) n += state.grid[i];
  return n;
}
function fieldArea() { return COLS * ROWS; }
function setClaimedPct() {
  state.claimedPct = Math.round((countClaimed() / fieldArea()) * 100);
  updateStats();
}
function makeSparks() {
  const list = [];
  for (let i = 0; i < Math.min(state.cfg.sparks + Math.max(0, state.level - 1), MAX_SPARKS); i++) {
    list.push({
      x: FIELD.left + 80 + Math.random() * (FIELD.right - FIELD.left - 160),
      y: FIELD.top + 70 + Math.random() * (FIELD.bottom - FIELD.top - 140),
      vx: (Math.random() < 0.5 ? -1 : 1) * state.cfg.sparkSpeed * (0.8 + Math.random() * 0.5),
      vy: (Math.random() < 0.5 ? -1 : 1) * state.cfg.sparkSpeed * (0.6 + Math.random() * 0.5),
      r: 9,
      hue: i % 2 === 0 ? 16 : 340
    });
  }
  return list;
}
function resetGrid() {
  state.grid = makeBorderGrid();
  state.trail = [];
  state.trailSet = new Set();
  state.drawing = false;
  state.player.c = 0;
  state.player.r = Math.floor(ROWS / 2);
  state.player.dir = { dx: 0, dy: 1 };
  state.safe = { c: state.player.c, r: state.player.r };
  state.moveAcc = 0;
  state.invuln = 0;
  state.claimedPct = 0;
  setClaimedPct();
}
function resetLevel() {
  resetGrid();
  state.sparks = makeSparks();
  setMessage('Cut the field — close a loop to claim it!');
}
function startLevel() {
  state.level++;
  resetLevel();
  updateStats();
}
function beginDrawing(c, r) {
  state.safe = { c: state.player.c, r: state.player.r };
  state.drawing = true;
  state.trail = [{ c: c, r: r }];
  state.trailSet = new Set([c + ',' + r]);
  setMessage('Return to a claimed edge to close the loop!');
}
function addTrail(c, r) {
  state.trail.push({ c: c, r: r });
  state.trailSet.add(c + ',' + r);
}
function isTrail(c, r) { return state.trailSet.has(c + ',' + r); }
function clearTrail(reason) {
  state.trail = [];
  state.trailSet = new Set();
  state.drawing = false;
  state.player.c = state.safe.c;
  state.player.r = state.safe.r;
  if (reason) setMessage(reason);
}
function componentsOfUnclaimed() {
  const seen = new Uint8Array(COLS * ROWS);
  const comps = [];
  for (let r = 1; r < ROWS - 1; r++) {
    for (let c = 1; c < COLS - 1; c++) {
      if (state.grid[idx(c, r)] || seen[idx(c, r)]) continue;
      const comp = [];
      const stack = [idx(c, r)];
      seen[idx(c, r)] = 1;
      while (stack.length) {
        const i = stack.pop();
        const cc = i % COLS, rr = Math.floor(i / COLS);
        comp.push(i);
        const nbrs = [[cc - 1, rr], [cc + 1, rr], [cc, rr - 1], [cc, rr + 1]];
        for (let n = 0; n < 4; n++) {
          const nc = nbrs[n][0], nr = nbrs[n][1];
          if (nc < 0 || nr < 0 || nc >= COLS || nr >= ROWS) continue;
          const ni = idx(nc, nr);
          if (!state.grid[ni] && !seen[ni]) { seen[ni] = 1; stack.push(ni); }
        }
      }
      comps.push(comp);
    }
  }
  return comps;
}
function closeTrail() {
  const trail = state.trail.slice();
  if (!trail.length) return;
  trail.forEach(t => { state.grid[idx(t.c, t.r)] = 1; });
  const comps = componentsOfUnclaimed();
  let filled = [];
  if (comps.length >= 2) {
    comps.sort((a, b) => a.length - b.length);
    filled = comps[0];
    filled.forEach(i => { state.grid[i] = 1; });
  }
  state.trail = [];
  state.trailSet = new Set();
  state.drawing = false;
  state.safe = { c: state.player.c, r: state.player.r };
  const before = state.claimedPct;
  setClaimedPct();
  if (filled.length) burst(filled);
  const gained = state.claimedPct - before;
  if (gained > 0) flash('+' + gained + '%');
  if (state.claimedPct >= TARGET_PCT[state.diff]) { levelClear(); return; }
  setMessage(filled.length ? 'Nice cut! Claim ' + (TARGET_PCT[state.diff] - state.claimedPct) + '% more.' : 'Loop closed — keep cutting!');
  if (state.player.c === 0 || state.player.c === COLS - 1 || state.player.r === 0 || state.player.r === ROWS - 1) {
    setMessage('Loop closed! Walk the edge, then dive in again.');
  }
}
function stepPlayer() {
  const p = state.player;
  const nx = p.c + p.dir.dx, ny = p.r + p.dir.dy;
  if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS) return;
  const claimed = state.grid[idx(nx, ny)] === 1;
  if (!state.drawing) {
    if (claimed) { p.c = nx; p.r = ny; return; }
    beginDrawing(nx, ny);
    p.c = nx; p.r = ny;
    return;
  }
  if (claimed) {
    p.c = nx; p.r = ny;
    closeTrail();
    return;
  }
  if (isTrail(nx, ny)) {
    if (state.trail.length > 1) {
      const prev = state.trail[state.trail.length - 2];
      if (prev.c === nx && prev.r === ny) {
        state.trail.pop();
        state.trailSet.delete(nx + ',' + ny);
        p.c = nx; p.r = ny;
      }
    }
    return;
  }
  addTrail(nx, ny);
  p.c = nx; p.r = ny;
}
function hitPlayer() {
  if (state.invuln > 0 || state.status !== 'playing') return;
  state.lives--;
  state.invuln = 1.4;
  updateStats();
  addParticles(cellCenter(state.player.c, state.player.r).x, cellCenter(state.player.c, state.player.r).y, 26, '#ff8a6b');
  clearTrail('💥 A spark caught you!');
  if (state.lives <= 0) { gameOver(); return; }
  setMessage('💥 A spark caught you! Lives: ' + state.lives);
}
function levelClear() {
  state.status = 'levelclear';
  state.score += 100 * state.level;
  saveBest(Math.max(readBest(), state.claimedPct));
  state.best = Math.max(state.best, state.claimedPct);
  updateStats();
  flash('LEVEL CLEAR!');
  burst([]);
  burstConfetti(34);
  setMessage('🎉 Field cut! Level ' + (state.level + 1) + ' incoming…');
  setTimeout(() => { if (state.status === 'levelclear') { state.status = 'playing'; startLevel(); } }, 1100);
}
function gameOver() {
  state.status = 'over';
  saveBest(Math.max(readBest(), state.claimedPct));
  state.best = readBest();
  updateStats();
  setTimeout(() => {
    if (state.status !== 'over') return;
    showModal('💥 Sparks Got You!', 'You claimed ' + state.claimedPct + '% on level ' + state.level + '. Best: ' + state.best + '%.', 'Try Again', () => init(state.diff));
  }, 520);
}
function updateSparks(dt) {
  state.sparks.forEach(s => {
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    if (s.x < FIELD.left + s.r) { s.x = FIELD.left + s.r; s.vx = Math.abs(s.vx); }
    if (s.x > FIELD.right - s.r) { s.x = FIELD.right - s.r; s.vx = -Math.abs(s.vx); }
    if (s.y < FIELD.top + s.r) { s.y = FIELD.top + s.r; s.vy = Math.abs(s.vy); }
    if (s.y > FIELD.bottom - s.r) { s.y = FIELD.bottom - s.r; s.vy = -Math.abs(s.vy); }
  });
}
function checkSparkHits() {
  const p = cellCenter(state.player.c, state.player.r);
  state.sparks.forEach(s => {
    if (state.drawing && Math.hypot(s.x - p.x, s.y - p.y) < s.r + 8) hitPlayer();
    if (state.drawing && state.trail.length) {
      for (let i = 0; i < state.trail.length; i++) {
        const t = cellCenter(state.trail[i].c, state.trail[i].r);
        if (Math.hypot(s.x - t.x, s.y - t.y) < s.r + 3) {
          clearTrail('✂️ Your line was cut — try again!');
          break;
        }
      }
    }
  });
}
function addParticles(x, y, count, color) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2, sp = 30 + Math.random() * 110;
    state.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.5 + Math.random() * 0.5, max: 1, color });
  }
}
function burst(cells) {
  const list = cells && cells.length ? cells : [{ c: state.player.c, r: state.player.r }];
  const step = Math.max(1, Math.floor(list.length / 90));
  for (let i = 0; i < list.length; i += step) {
    const cell = Array.isArray(list[i]) ? list[i] : list[i];
    const c = cell.c !== undefined ? cell.c : cell % COLS;
    const r = cell.r !== undefined ? cell.r : Math.floor(cell / COLS);
    const p = cellCenter(c, r);
    addParticles(p.x, p.y, 2, ['#7cf6d8', '#ffd166', '#4a90c4'][Math.floor(Math.random() * 3)]);
  }
}
function updateParticles(dt) {
  for (let i = state.particles.length - 1; i >= 0; i--) {
    const p = state.particles[i];
    p.x += p.vx * dt; p.y += p.vy * dt;
    p.vx *= 0.96; p.vy = p.vy * 0.96 + 60 * dt;
    p.life -= dt;
    if (p.life <= 0) state.particles.splice(i, 1);
  }
}
function flash(text) { state.flash = text; state.flashT = 1.1; }
function draw() {
  const ctx = state.ctx;
  ctx.clearRect(0, 0, 720, 520);
  const sky = ctx.createLinearGradient(0, 0, 720, 520);
  sky.addColorStop(0, '#0a1b2e');
  sky.addColorStop(0.6, '#0d2439');
  sky.addColorStop(1, '#081422');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 720, 520);

  // claimed cells (two shades, batched paths)
  const shadeA = [], shadeB = [];
  for (let r = 1; r < ROWS - 1; r++) {
    for (let c = 1; c < COLS - 1; c++) {
      if (!state.grid[idx(c, r)]) continue;
      const x = FIELD.left + c * CELL, y = FIELD.top + r * CELL;
      ((c + r) % 2 === 0 ? shadeA : shadeB).push([x, y]);
    }
  }
  const palette = ['#0fb6a8', '#19c9b0'];
  [shadeA, shadeB].forEach((list, i) => {
    ctx.fillStyle = palette[i];
    for (let n = 0; n < list.length; n++) ctx.fillRect(list[n][0], list[n][1], CELL, CELL);
  });

  // border frame
  ctx.strokeStyle = '#ffd166';
  ctx.lineWidth = 3;
  ctx.strokeRect(FIELD.left + 1.5, FIELD.top + 1.5, COLS * CELL - 3, ROWS * CELL - 3);

  // subtle grid dots on unclaimed area
  ctx.fillStyle = 'rgba(124, 246, 216, 0.12)';
  for (let r = 2; r < ROWS - 2; r += 3) for (let c = 2; c < COLS - 2; c += 3) {
    if (!state.grid[idx(c, r)]) ctx.fillRect(FIELD.left + c * CELL + 3, FIELD.top + r * CELL + 3, 2, 2);
  }

  // trail
  if (state.trail.length) {
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.shadowColor = '#7cf6d8';
    ctx.shadowBlur = 14;
    ctx.strokeStyle = '#eafffb';
    ctx.lineWidth = 3;
    ctx.beginPath();
    const first = cellCenter(state.trail[0].c, state.trail[0].r);
    ctx.moveTo(first.x, first.y);
    for (let i = 1; i < state.trail.length; i++) {
      const p = cellCenter(state.trail[i].c, state.trail[i].r);
      ctx.lineTo(p.x, p.y);
    }
    if (state.drawing) {
      const pp = cellCenter(state.player.c, state.player.r);
      ctx.lineTo(pp.x, pp.y);
    }
    ctx.stroke();
    ctx.shadowBlur = 0;
  }

  // sparks
  state.sparks.forEach(s => {
    const g = ctx.createRadialGradient(s.x - 3, s.y - 3, 1, s.x, s.y, s.r + 6);
    g.addColorStop(0, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.35, s.hue === 16 ? '#ffb347' : '#ff7ea8');
    g.addColorStop(1, 'rgba(255,107,107,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r + 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = s.hue === 16 ? '#ffd166' : '#ff8fb3';
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r * 0.6, 0, Math.PI * 2);
    ctx.fill();
  });

  // player diamond
  const p = cellCenter(state.player.c, state.player.r);
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(Math.PI / 4);
  ctx.shadowColor = '#7cf6d8';
  ctx.shadowBlur = 16;
  ctx.fillStyle = state.drawing ? '#ffffff' : '#7cf6d8';
  ctx.strokeStyle = '#04313a';
  ctx.lineWidth = 2;
  ctx.fillRect(-6, -6, 12, 12);
  ctx.strokeRect(-6, -6, 12, 12);
  ctx.restore();
  ctx.shadowBlur = 0;

  // particles
  state.particles.forEach(pt => {
    ctx.globalAlpha = clamp(pt.life / pt.max, 0, 1);
    ctx.fillStyle = pt.color;
    ctx.fillRect(pt.x - 2, pt.y - 2, 4, 4);
  });
  ctx.globalAlpha = 1;

  // flash
  if (state.flashT > 0 && state.flash) {
    ctx.globalAlpha = clamp(state.flashT, 0, 1);
    ctx.font = '800 38px "Baloo 2", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd166';
    ctx.shadowColor = '#ffd166';
    ctx.shadowBlur = 18;
    ctx.fillText(state.flash, 360, 102);
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
  }
}
function update(dt) {
  if (state.status !== 'playing') {
    updateParticles(dt);
    updateSparks(dt);
    return;
  }
  state.moveAcc += dt;
  const ms = state.cfg.moveMs / 1000;
  let guard = 0;
  while (state.moveAcc >= ms && guard++ < 6) { state.moveAcc -= ms; stepPlayer(); }
  updateSparks(dt);
  if (state.invuln > 0) state.invuln -= dt;
  checkSparkHits();
  updateParticles(dt);
  if (state.flashT > 0) state.flashT -= dt;
}
function loop(now) {
  if (!state.running) return;
  const dt = Math.min((now - state.last) / 1000, 0.05);
  state.last = now;
  update(dt);
  draw();
  state.raf = requestAnimationFrame(loop);
}
function onKeyDown(e) {
  const k = e.key;
  let handled = true;
  if (k === 'ArrowLeft' || k === 'a' || k === 'A') state.player.dir = { dx: -1, dy: 0 };
  else if (k === 'ArrowRight' || k === 'd' || k === 'D') state.player.dir = { dx: 1, dy: 0 };
  else if (k === 'ArrowUp' || k === 'w' || k === 'W') state.player.dir = { dx: 0, dy: -1 };
  else if (k === 'ArrowDown' || k === 's' || k === 'S') state.player.dir = { dx: 0, dy: 1 };
  else handled = false;
  if (handled && e.preventDefault) e.preventDefault();
}
function bindPads() {
  if (padsBound) return;
  padsBound = true;
  const map = [['pad-up', 0, -1], ['pad-right', 1, 0], ['pad-down', 0, 1], ['pad-left', -1, 0]];
  map.forEach(([id, dx, dy]) => {
    const el = $('#' + id);
    if (!el) return;
    el.addEventListener('pointerdown', ev => {
      if (ev.preventDefault) ev.preventDefault();
      state.player.dir = { dx, dy };
    });
  });
}
function init(diff) {
  if (state && state.raf) cancelAnimationFrame(state.raf);
  const cfg = DIFFS[diff] || DIFFS.medium;
  const canvas = $('#canvas');
  state = {
    diff: diff || 'medium',
    cfg,
    status: 'playing',
    ctx: canvas.getContext('2d'),
    grid: null,
    trail: [],
    trailSet: new Set(),
    drawing: false,
    claimedPct: 0,
    lives: cfg.lives,
    level: 1,
    score: 0,
    best: readBest(),
    sparks: [],
    particles: [],
    player: { c: 0, r: Math.floor(ROWS / 2), dir: { dx: 0, dy: 1 } },
    safe: { c: 0, r: Math.floor(ROWS / 2) },
    moveAcc: 0,
    invuln: 0,
    flash: '',
    flashT: 0,
    last: 0,
    running: true,
    raf: 0
  };
  resetLevel();
  updateStats();
  bindPads();
  if (!keysBound) {
    window.addEventListener('keydown', onKeyDown);
    keysBound = true;
  }
  state.last = performance.now ? performance.now() : 0;
  state.raf = requestAnimationFrame(loop);
}

initGameFrame({
  title: 'Qix',
  emoji: '💠',
  difficulties: [
    { value: 'easy', label: 'Easy · 1 spark' },
    { value: 'medium', label: 'Medium · 2 sparks' },
    { value: 'hard', label: 'Hard · 3 sparks' }
  ],
  defaultDifficulty: 'easy',
  onDifficulty: init,
  onRestart: () => init(state ? state.diff : 'medium')
});

init('easy');
