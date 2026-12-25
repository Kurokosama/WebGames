'use strict';

let state = null;

/* Leaf Rake — drag the rake through leaves so they bunch up, then let go over the basket. */
const BEST_KEY = 'best-leaf-rake';
const W = 900, H = 620, YARD_TOP = 186, LEAF_TOP = 248, YARD_BOTTOM = H - 46;
const BASKET = { x: 792, y: 524 };
const RAKE_START = { x: 450, y: 350 };
const LEAF_COLORS = ['#e2662b', '#d6452b', '#eea12f', '#f2c14e', '#b8552b', '#c73e2e', '#e07f2e'];
const DIFFS = {
  easy: { time: 60, leaves: 12, goal: 12, grab: 58, gustEvery: 0, gustPower: 0, gustDur: 0, sway: 4, basketR: 92 },
  medium: { time: 53, leaves: 16, goal: 14, grab: 53, gustEvery: 6.5, gustPower: 70, gustDur: 1.5, sway: 6, basketR: 86 },
  hard: { time: 45, leaves: 20, goal: 17, grab: 48, gustEvery: 4.2, gustPower: 150, gustDur: 1.5, sway: 7, basketR: 80 }
};
const canvas = $('#yard');
const ctx = canvas.getContext('2d');
canvas.width = W; canvas.height = H;

/* ---------- One tracked timer helper: the animation frame is generation-guarded ---------- */
const clock = { gen: 0, raf: null };
function clearTimers() {
  clock.gen++;
  if (clock.raf !== null) { cancelAnimationFrame(clock.raf); clock.raf = null; }
}
function frame(fn) {
  const gen = clock.gen;
  const id = requestAnimationFrame((ts) => {
    if (gen !== clock.gen || !state || state.gen !== gen) return;
    if (clock.raf === id) clock.raf = null;
    fn(typeof ts === 'number' && isFinite(ts) ? ts : 0);
  });
  clock.raf = id;
}

/* ---------- Helpers ---------- */
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function readBest() { try { const n = parseInt(localStorage.getItem(BEST_KEY), 10); return Number.isFinite(n) && n > 0 ? n : 0; } catch (e) { return 0; } }
function saveBest(n) { try { localStorage.setItem(BEST_KEY, String(n)); } catch (e) { /* play on without storage */ } }

function makeLeaf(x, y, i) {
  return {
    mode: 'loose', x, y, home: { x, y }, r: 22 + Math.random() * 6,
    color: LEAF_COLORS[Math.floor(Math.random() * LEAF_COLORS.length)], kind: i % 3,
    rot: Math.random() * Math.PI * 2, phase: Math.random() * Math.PI * 2,
    swaySpeed: 0.7 + Math.random() * 0.7, flex: Math.random(), fly: 0
  };
}
function makeLeaves(cfg) {
  // Jittered 6x4 grid: neighbors stay at least ~62px apart (wider than every grab radius),
  // and cells that sit on the basket or the rake's starting spot are left out.
  const gw = (W - 152) / 6, gh = (YARD_BOTTOM - 250) / 4, cells = [];
  for (let r = 0; r < 4; r++) for (let c = 0; c < 6; c++) {
    const x = 76 + (c + 0.5) * gw, y = 250 + (r + 0.5) * gh;
    if (Math.hypot(x - BASKET.x, y - BASKET.y) < 120 || Math.hypot(x - RAKE_START.x, y - RAKE_START.y) < 76) continue;
    cells.push({ x, y });
  }
  for (let i = cells.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = cells[i]; cells[i] = cells[j]; cells[j] = t; }
  const leaves = [];
  for (let i = 0; i < cfg.leaves; i++) {
    const cell = cells[i % cells.length];
    const x = cell.x + (Math.random() - 0.5) * 2 * Math.min(14, gw * 0.11);
    const y = cell.y + (Math.random() - 0.5) * 2 * Math.min(10, gh * 0.12);
    leaves.push(makeLeaf(x, y, i));
  }
  leaves.sort((a, b) => a.y - b.y);
  return leaves;
}

/* ---------- HUD & modal ---------- */
function paintHUD() {
  $('#stat-time').textContent = Math.max(0, Math.ceil(state.timeLeft)) + 's';
  $('#stat-leaves').textContent = state.collected + ' / ' + state.goal;
  $('#stat-best').textContent = String(state.best);
}
function openModal(title, text, btnText, onBtn) {
  $('#modal-title').textContent = title;
  $('#modal-text').textContent = text;
  const btn = $('#modal-btn');
  btn.textContent = btnText;
  btn.onclick = () => { closeModal(); if (onBtn) onBtn(); };
  $('#modal').classList.remove('hidden');
}
function closeModal() { $('#modal').classList.add('hidden'); $('#modal-btn').onclick = null; }

/* ---------- Pointer input ---------- */
function eventPos(e) {
  const rect = canvas.getBoundingClientRect ? canvas.getBoundingClientRect() : null;
  let cx = e.clientX, cy = e.clientY;
  if (!Number.isFinite(cx) || !Number.isFinite(cy)) { cx = e.offsetX; cy = e.offsetY; }
  if (!Number.isFinite(cx) || !Number.isFinite(cy)) return null;
  if (rect && rect.width > 0 && rect.height > 0) return { x: (cx - rect.left) * (W / rect.width), y: (cy - rect.top) * (H / rect.height) };
  return { x: cx, y: cy };
}
function setRakeFromEvent(e) {
  const p = eventPos(e);
  if (!p) return;
  const lift = e.pointerType === 'touch' ? 30 : 0;
  const nx = clamp(p.x, 44, W - 44), ny = clamp(p.y - lift, LEAF_TOP - 44, H - 34);
  state.rake.vx = nx - state.rake.x; state.rake.x = nx; state.rake.y = ny;
}
function onDown(e) {
  if (!state || state.phase !== 'play' || state.dragging) return;
  if (e.button !== undefined && e.button !== 0 && e.pointerType !== 'touch') return;
  state.dragging = true; state.pointerId = e.pointerId !== undefined ? e.pointerId : 1;
  setRakeFromEvent(e);
  canvas.classList.add('dragging');
  if (e.pointerId !== undefined && canvas.setPointerCapture) {
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* capture unavailable: release handlers still run */ }
  }
  if (e.preventDefault) e.preventDefault();
  grabLeaves(); draw();
}
function onMove(e) {
  if (!state || state.phase !== 'play' || !state.dragging) return;
  if (e.pointerId !== undefined && state.pointerId !== e.pointerId) return;
  setRakeFromEvent(e); if (e.preventDefault) e.preventDefault();
  grabLeaves(); draw();
}
function onUp(e) {
  if (!state || state.phase !== 'play' || !state.dragging) return;
  if (e && e.pointerId !== undefined && state.pointerId !== e.pointerId) return;
  state.dragging = false;
  const dx = state.rake.x - BASKET.x, dy = state.rake.y - BASKET.y, reach = state.cfg.basketR;
  if (state.held.length && dx * dx + dy * dy <= reach * reach) collectHeld();
  else dropHeld();
  canvas.classList.remove('dragging');
  if (e && e.pointerId !== undefined && canvas.releasePointerCapture) {
    try { canvas.releasePointerCapture(e.pointerId); } catch (err) { /* already released */ }
  }
  draw();
}

/* ---------- Core actions ---------- */
function grabLeaves() {
  if (!state || !state.dragging) return;
  const run2 = state.cfg.grab * state.cfg.grab;
  for (const leaf of state.leaves) {
    if (leaf.mode !== 'loose') continue;
    const dx = leaf.x - state.rake.x, dy = leaf.y - state.rake.y;
    if (dx * dx + dy * dy <= run2) {
      leaf.mode = 'held';
      state.held.push(leaf);
      state.hint = false;
    }
  }
}
function dropHeld() {
  for (const leaf of state.held) {
    leaf.mode = 'loose'; leaf.home.x = clamp(leaf.x, 56, W - 56); leaf.home.y = clamp(leaf.y, LEAF_TOP, YARD_BOTTOM);
  }
  state.held = [];
}
function collectHeld() {
  let gained = 0;
  for (const leaf of state.held) {
    if (leaf.mode !== 'held') continue;
    leaf.mode = 'fly'; leaf.fly = 0; gained++;
  }
  state.held = [];
  if (!gained) return;
  for (let i = 0; i < Math.min(10, 4 + gained); i++) {
    state.sparks.push({
      x: BASKET.x + (Math.random() - 0.5) * 46, y: BASKET.y - 16,
      vx: (Math.random() - 0.5) * 150, vy: -70 - Math.random() * 120,
      life: 0.45 + Math.random() * 0.3, size: 3 + Math.random() * 3, color: i % 2 ? '#ffe08a' : '#fff6d8'
    });
  }
  state.collected += gained;
  if (state.collected > state.best) { state.best = state.collected; state.newBest = true; saveBest(state.best); }
  paintHUD();
  if (state.collected >= state.goal) finish(true);
}

/* ---------- Frame update ---------- */
function update(dt) {
  const cfg = state.cfg;
  state.elapsed += dt;
  state.timeLeft = Math.max(0, state.timeLeft - dt);
  if (cfg.gustEvery > 0) {
    if (state.gustLeft > 0) state.gustLeft = Math.max(0, state.gustLeft - dt);
    state.gustIn -= dt;
    if (state.gustIn <= 0) {
      state.gustLeft = cfg.gustDur;
      state.gustAngle = (Math.random() < 0.5 ? 0 : Math.PI) + (Math.random() - 0.5) * 0.9;
      state.gustPower = cfg.gustPower * (0.8 + Math.random() * 0.4);
      state.gustIn = cfg.gustEvery + (Math.random() - 0.5) * 1.6;
    }
  }
  const gusting = state.gustLeft > 0;
  const pushX = gusting ? Math.cos(state.gustAngle) * state.gustPower : 0;
  const pushY = gusting ? Math.sin(state.gustAngle) * state.gustPower * 0.55 : 0;

  for (const leaf of state.leaves) {
    if (leaf.mode !== 'loose') continue;
    if (gusting) {
      const f = 0.7 + leaf.flex * 0.6;
      leaf.home.x = clamp(leaf.home.x + pushX * dt * f, 56, W - 56);
      leaf.home.y = clamp(leaf.home.y + pushY * dt * f, LEAF_TOP, YARD_BOTTOM);
      leaf.rot += dt * (2 + leaf.flex * 2) * (pushX >= 0 ? 1 : -1);
    } else {
      leaf.rot += dt * 0.25 * Math.sin(state.elapsed * 0.9 + leaf.phase);
    }
    leaf.x = clamp(leaf.home.x + Math.sin(state.elapsed * leaf.swaySpeed + leaf.phase) * cfg.sway, 32, W - 32);
    leaf.y = clamp(leaf.home.y + Math.cos(state.elapsed * leaf.swaySpeed * 0.8 + leaf.phase) * cfg.sway * 0.7, LEAF_TOP - 12, YARD_BOTTOM);
  }
  if (state.dragging) grabLeaves();

  for (let i = 0; i < state.held.length; i++) {
    const leaf = state.held[i];
    const ring = Math.floor(i / 6), j = i % 6;
    const ang = j * Math.PI / 3 + ring * 0.55 + state.elapsed * 0.7, rad = 16 + ring * 11;
    const tx = state.rake.x + Math.cos(ang) * rad, ty = state.rake.y + Math.sin(ang) * rad + 6;
    const k = Math.min(1, dt * 16);
    leaf.x += (tx - leaf.x) * k; leaf.y += (ty - leaf.y) * k;
    leaf.rot = Math.sin(state.elapsed * 5 + i * 1.7) * 0.45 + i * 0.4;
  }
  for (let i = state.leaves.length - 1; i >= 0; i--) {
    const leaf = state.leaves[i];
    if (leaf.mode !== 'fly') continue;
    leaf.fly += dt;
    const k = Math.min(1, dt * 11);
    leaf.x += (BASKET.x - leaf.x) * k; leaf.y += (BASKET.y - 10 - leaf.y) * k; leaf.rot += dt * 9;
    if (leaf.fly > 0.42) state.leaves.splice(i, 1);
  }
  for (let i = state.sparks.length - 1; i >= 0; i--) {
    const s = state.sparks[i];
    s.life -= dt; s.x += s.vx * dt; s.y += s.vy * dt; s.vy += 90 * dt;
    if (s.life <= 0) state.sparks.splice(i, 1);
  }
  state.rake.tilt += (clamp(state.rake.vx * 0.012, -0.32, 0.32) - state.rake.tilt) * Math.min(1, dt * 10);
  state.rake.vx *= Math.max(0, 1 - dt * 8);
  if (state.timeLeft <= 0) finish(false);
}

function loop(ts) {
  if (!state || state.gen !== clock.gen || state.phase !== 'play') return;
  let dt = 1 / 60;
  if (state.lastTs !== null) dt = Math.min(0.05, Math.max(0, (ts - state.lastTs) / 1000));
  state.lastTs = ts;
  update(dt);
  draw();
  if (state.phase === 'play') frame(loop);
}

function finish(win) {
  if (!state || state.phase !== 'play') return;
  state.phase = 'over';
  state.dragging = false;
  const diff = state.diff;
  let record = state.newBest;
  if (state.collected > state.best) { state.best = state.collected; record = true; }
  if (record) saveBest(state.best);
  clearTimers();
  canvas.classList.remove('dragging');
  paintHUD();
  draw();
  if (win) {
    if (typeof burstConfetti === 'function') burstConfetti();
    const secs = Math.max(0, Math.ceil(state.timeLeft));
    let text = state.collected >= state.total
      ? 'You gathered every single leaf — ' + state.collected + ' of ' + state.total + ' — with ' + secs + 's to spare. The yard is sparkling clean!'
      : 'You gathered ' + state.collected + ' of ' + state.total + ' leaves with ' + secs + 's to spare. The yard looks lovely!';
    if (record) text += ' That is a new best!';
    openModal('🍂 Cozy Yard!', text, 'Rake Again', () => init(diff));
  } else {
    const left = state.goal - state.collected;
    const text = 'The wind got too busy! You gathered ' + state.collected + ' of ' + state.goal + ' leaves' +
      (left > 0 ? ' — just ' + left + ' short.' : '.') + ' The yard will wait for you, so give it another go!';
    openModal('🌬️ The Wind Got Busy!', text, 'Try Again', () => init(diff));
  }
}

/* ---------- Drawing ---------- */
function disc(x, y, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}
function rr(x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h); ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r); ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
}
function cloud(x, y, s) {
  const c = 'rgba(255, 255, 255, 0.78)';
  disc(x, y, 24 * s, c); disc(x + 28 * s, y - 10 * s, 31 * s, c); disc(x + 62 * s, y, 23 * s, c); disc(x + 30 * s, y + 6 * s, 26 * s, c);
}
function tree(x, by, s, c) {
  ctx.fillStyle = '#8a5a3b'; rr(x - 10 * s, by, 20 * s, 74 * s, 6); ctx.fill();
  disc(x - 40 * s, by - 4 * s, 38 * s, c[0]); disc(x + 36 * s, by - 8 * s, 36 * s, c[1]); disc(x, by - 44 * s, 44 * s, c[2]);
  disc(x - 6 * s, by - 16 * s, 38 * s, c[0]); disc(x - 18 * s, by - 58 * s, 14 * s, 'rgba(255, 235, 180, 0.22)');
}
function drawBackdrop() {
  ctx.fillStyle = '#ffe7c6'; ctx.fillRect(0, 0, W, 200);
  ctx.fillStyle = '#ffdcb0'; ctx.fillRect(0, 112, W, 90);
  disc(112, 88, 76, 'rgba(255, 214, 120, 0.32)'); disc(112, 88, 44, '#ffe08f');
  cloud(560, 76, 1); cloud(352, 108, 0.66); cloud(770, 46, 0.5);
  ctx.fillStyle = '#eab27d'; ctx.beginPath(); ctx.moveTo(0, 178); ctx.quadraticCurveTo(180, 104, 380, 172); ctx.quadraticCurveTo(560, 120, 760, 170); ctx.quadraticCurveTo(840, 140, 900, 160); ctx.lineTo(900, 192); ctx.lineTo(0, 192); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#dd9a66'; ctx.beginPath(); ctx.moveTo(0, 188); ctx.quadraticCurveTo(140, 138, 300, 186); ctx.quadraticCurveTo(470, 146, 640, 188); ctx.lineTo(640, 194); ctx.lineTo(0, 194); ctx.closePath(); ctx.fill();
  tree(58, 134, 1, ['#e07a3f', '#d9632f', '#f0a040']); tree(W - 56, 126, 0.86, ['#d9632f', '#c8552d', '#eea23e']);
  ctx.fillStyle = '#e7d2b0'; ctx.fillRect(0, 160, W, 9); ctx.fillRect(0, 178, W, 7);
  for (let x = -6; x < W; x += 44) { ctx.fillStyle = '#f4e4c8'; rr(x, 150, 20, 44, 5); ctx.fill(); ctx.fillStyle = 'rgba(160, 120, 70, 0.18)'; ctx.fillRect(x + 15, 152, 4, 40); }
  ctx.fillStyle = '#a9bf6a'; ctx.fillRect(0, YARD_TOP, W, H - YARD_TOP);
  for (let y = YARD_TOP, i = 0; y < H; y += 62, i++) { ctx.fillStyle = i % 2 ? 'rgba(255, 240, 170, 0.10)' : 'rgba(70, 100, 40, 0.07)'; ctx.fillRect(0, y, W, 31); }
  ctx.fillStyle = 'rgba(255, 205, 120, 0.10)'; ctx.fillRect(0, H - 120, W, 120);
  ctx.strokeStyle = 'rgba(90, 122, 56, 0.45)'; ctx.lineWidth = 2; ctx.lineCap = 'round';
  for (let i = 0; i < 18; i++) {
    const gx = 30 + ((i * 173) % (W - 60)), gy = 214 + ((i * 97) % 360);
    ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(gx - 4, gy - 8); ctx.moveTo(gx, gy); ctx.lineTo(gx + 1, gy - 11); ctx.moveTo(gx, gy); ctx.lineTo(gx + 5, gy - 7); ctx.stroke();
  }
}
function drawBasket() {
  const x = BASKET.x, y = BASKET.y;
  ctx.fillStyle = 'rgba(70, 50, 20, 0.18)'; ctx.beginPath(); ctx.ellipse(x, y + 58, 68, 16, 0, 0, Math.PI * 2); ctx.fill();
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#8a5a34'; ctx.lineWidth = 9; ctx.beginPath(); ctx.moveTo(x - 40, y - 26); ctx.quadraticCurveTo(x, y - 108, x + 40, y - 26); ctx.stroke();
  ctx.strokeStyle = 'rgba(255, 220, 170, 0.35)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x - 32, y - 34); ctx.quadraticCurveTo(x - 4, y - 92, x + 26, y - 44); ctx.stroke();
  ctx.fillStyle = '#b97a3f'; ctx.beginPath(); ctx.moveTo(x - 56, y - 28); ctx.lineTo(x + 56, y - 28); ctx.lineTo(x + 42, y + 52); ctx.quadraticCurveTo(x + 40, y + 60, x + 30, y + 60); ctx.lineTo(x - 30, y + 60); ctx.quadraticCurveTo(x - 40, y + 60, x - 42, y + 52); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(110, 66, 30, 0.45)'; ctx.lineWidth = 3;
  for (let i = 0; i < 4; i++) { const yy = y - 8 + i * 16, half = 55 - i * 3; ctx.beginPath(); ctx.moveTo(x - half, yy); ctx.lineTo(x + half, yy); ctx.stroke(); }
  for (let i = -3; i <= 3; i++) { ctx.beginPath(); ctx.moveTo(x + i * 14, y - 26); ctx.lineTo(x + i * 11, y + 56); ctx.stroke(); }
  ctx.strokeStyle = 'rgba(255, 220, 170, 0.35)';
  for (let i = -3; i <= 3; i += 2) { ctx.beginPath(); ctx.moveTo(x + i * 14 + 5, y - 24); ctx.lineTo(x + i * 11 + 4, y + 2); ctx.stroke(); }
  ctx.fillStyle = '#d59b57'; rr(x - 62, y - 42, 124, 22, 11); ctx.fill();
  ctx.fillStyle = '#7a4a24'; ctx.beginPath(); ctx.ellipse(x, y - 36, 48, 8, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#9a6233'; ctx.beginPath(); ctx.ellipse(x, y - 35, 40, 5.5, 0, 0, Math.PI * 2); ctx.fill();
}
function drawLeaf(leaf, alpha) {
  const r = leaf.r, stemW = Math.max(2, r * 0.11), veinW = Math.max(1.2, r * 0.072);
  ctx.save(); ctx.translate(leaf.x, leaf.y); ctx.rotate(leaf.rot);
  if (leaf.mode !== 'fly') { ctx.fillStyle = 'rgba(60, 45, 20, 0.13)'; ctx.beginPath(); ctx.ellipse(r * 0.12, r * 0.26, r * 0.86, r * 0.34, 0, 0, Math.PI * 2); ctx.fill(); }
  ctx.globalAlpha = alpha; ctx.fillStyle = leaf.color; ctx.lineCap = 'round';
  if (leaf.kind === 0) {
    ctx.beginPath(); ctx.moveTo(-r, 0); ctx.bezierCurveTo(-r * 0.55, -r * 0.78, r * 0.5, -r * 0.7, r, 0); ctx.bezierCurveTo(r * 0.5, r * 0.7, -r * 0.55, r * 0.78, -r, 0); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#7a4a24'; ctx.lineWidth = stemW; ctx.beginPath(); ctx.moveTo(r - 1, 0); ctx.lineTo(r * 1.32, -r * 0.08); ctx.stroke();
    ctx.strokeStyle = 'rgba(90, 40, 15, 0.35)'; ctx.lineWidth = veinW; ctx.beginPath(); ctx.moveTo(-r * 0.72, 0); ctx.lineTo(r * 0.82, 0); ctx.moveTo(-r * 0.25, 0); ctx.lineTo(r * 0.06, -r * 0.32); ctx.moveTo(-r * 0.25, 0); ctx.lineTo(r * 0.06, r * 0.32); ctx.stroke();
  } else if (leaf.kind === 1) {
    ctx.beginPath(); ctx.moveTo(-r * 1.02, 0); ctx.bezierCurveTo(-r * 0.7, -r * 0.35, -r * 0.55, -r * 0.95, 0, -r * 0.82); ctx.bezierCurveTo(r * 0.2, -r * 0.55, r * 0.55, -r * 0.5, r * 0.8, -r * 0.35); ctx.bezierCurveTo(r * 0.62, -r * 0.2, r * 0.62, -r * 0.1, r, 0); ctx.bezierCurveTo(r * 0.62, r * 0.1, r * 0.62, r * 0.2, r * 0.8, r * 0.35); ctx.bezierCurveTo(r * 0.55, r * 0.5, r * 0.2, r * 0.55, 0, r * 0.82); ctx.bezierCurveTo(-r * 0.55, r * 0.95, -r * 0.7, r * 0.35, -r * 1.02, 0); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#7a4a24'; ctx.lineWidth = stemW; ctx.beginPath(); ctx.moveTo(-r * 0.95, 0); ctx.lineTo(-r * 1.35, r * 0.1); ctx.stroke();
    ctx.strokeStyle = 'rgba(90, 40, 15, 0.32)'; ctx.lineWidth = veinW; ctx.beginPath(); ctx.moveTo(-r * 0.85, 0); ctx.lineTo(r * 0.72, 0); ctx.stroke();
  } else {
    ctx.beginPath(); ctx.ellipse(0, 0, r * 0.86, r * 0.68, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#7a4a24'; ctx.lineWidth = stemW; ctx.beginPath(); ctx.moveTo(r * 0.8, 0); ctx.lineTo(r * 1.22, r * 0.12); ctx.stroke();
    ctx.strokeStyle = 'rgba(90, 40, 15, 0.35)'; ctx.lineWidth = veinW; ctx.beginPath(); ctx.moveTo(-r * 0.72, 0); ctx.lineTo(r * 0.7, 0); ctx.moveTo(-r * 0.3, 0); ctx.lineTo(-r * 0.05, -r * 0.3); ctx.moveTo(-r * 0.3, 0); ctx.lineTo(-r * 0.05, r * 0.3); ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255, 255, 255, 0.22)'; ctx.beginPath(); ctx.ellipse(-r * 0.25, -r * 0.28, r * 0.34, r * 0.14, -0.5, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}
function drawRake() {
  const rk = state.rake;
  ctx.fillStyle = 'rgba(50, 40, 15, 0.16)'; ctx.beginPath(); ctx.ellipse(rk.x + 4, rk.y + 22, 48, 12, 0, 0, Math.PI * 2); ctx.fill();
  ctx.save(); ctx.translate(rk.x, rk.y); ctx.rotate(rk.tilt); ctx.lineCap = 'round';
  ctx.strokeStyle = '#8a5a34'; ctx.lineWidth = 10; ctx.beginPath(); ctx.moveTo(0, -18); ctx.lineTo(0, -142); ctx.stroke();
  ctx.strokeStyle = '#c58a4f'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(-1, -22); ctx.lineTo(-1, -138); ctx.stroke();
  ctx.strokeStyle = '#8a5a34'; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(-20, -146); ctx.lineTo(20, -146); ctx.stroke();
  ctx.strokeStyle = '#c58a4f'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-17, -147); ctx.lineTo(17, -147); ctx.stroke();
  ctx.strokeStyle = '#d9a441'; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(-42, -10); ctx.quadraticCurveTo(0, -24, 42, -10); ctx.stroke();
  ctx.strokeStyle = '#b57d2a'; ctx.lineWidth = 4;
  for (let i = -3; i <= 3; i++) {
    const tx = i * 13;
    ctx.beginPath(); ctx.moveTo(tx * 0.92, -15 + Math.abs(i) * 1.2); ctx.lineTo(tx * 1.28, 24 - Math.abs(i) * 2); ctx.stroke();
  }
  for (let i = -3; i <= 3; i++) disc(i * 16.6, 24 - Math.abs(i) * 2, 3, '#d9a441');
  ctx.restore();
}
function drawGust() {
  const strength = Math.min(1, state.gustLeft / 0.4), dir = Math.cos(state.gustAngle) >= 0 ? 1 : -1, span = W + 360;
  ctx.strokeStyle = 'rgba(255, 255, 255, ' + (0.55 * strength).toFixed(2) + ')'; ctx.lineWidth = 4; ctx.lineCap = 'round';
  for (let i = 0; i < 7; i++) {
    const raw = state.elapsed * 520 * dir + i * 197 + 900;
    const px = ((raw % span) + span) % span - 180, py = 208 + ((i * 83) % 330) + Math.sin(state.elapsed * 3 + i) * 14;
    ctx.beginPath(); ctx.moveTo(px, py); ctx.quadraticCurveTo(px + 45 * dir, py - 18, px + 96 * dir, py); ctx.quadraticCurveTo(px + 140 * dir, py + 14, px + 170 * dir, py - 4); ctx.stroke();
  }
}
function drawOverlay() {
  if (state.phase !== 'play') return;
  const pulse = 0.5 + 0.5 * Math.sin(state.elapsed * 7);
  if (state.dragging && state.held.length) {
    const dx = state.rake.x - BASKET.x, dy = state.rake.y - BASKET.y;
    if (dx * dx + dy * dy <= state.cfg.basketR * state.cfg.basketR) {
      disc(BASKET.x, BASKET.y - 4, 82 + pulse * 8, 'rgba(255, 224, 130, 0.22)');
      ctx.strokeStyle = 'rgba(255, 208, 90, 0.95)'; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(BASKET.x, BASKET.y - 4, 78 + pulse * 6, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#5b3a1c'; ctx.font = '800 30px "Baloo 2", "Comic Sans MS", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('Let go!', BASKET.x, BASKET.y - 112);
    }
  }
  if (state.hint) {
    ctx.fillStyle = 'rgba(255, 250, 236, 0.92)'; rr(130, 202, 640, 40, 20); ctx.fill();
    ctx.strokeStyle = 'rgba(160, 110, 60, 0.25)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#6b4a2a'; ctx.font = '700 18px "Baloo 2", "Comic Sans MS", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('Drag the rake 🧹 over leaves — then let go over the basket 🧺', W / 2, 223);
  }
}
function draw() {
  if (!state) return;
  ctx.clearRect(0, 0, W, H);
  drawBackdrop();
  drawBasket();
  for (const leaf of state.leaves) if (leaf.mode === 'loose') drawLeaf(leaf, 1);
  if (state.phase === 'play' && state.gustLeft > 0) drawGust();
  drawRake();
  for (const leaf of state.leaves) {
    if (leaf.mode === 'held') drawLeaf(leaf, 1);
    else if (leaf.mode === 'fly') drawLeaf(leaf, Math.max(0.3, 1 - leaf.fly * 1.4));
  }
  for (const s of state.sparks) { ctx.globalAlpha = Math.max(0, Math.min(1, s.life * 2)); disc(s.x, s.y, s.size, s.color); }
  ctx.globalAlpha = 1;
  drawOverlay();
}

/* ---------- Setup ---------- */
function init(diff) {
  clearTimers();
  const key = DIFFS[diff] ? diff : 'easy';
  const cfg = DIFFS[key];
  const gen = clock.gen;
  state = {
    diff: key, cfg, gen, phase: 'play', timeLeft: cfg.time, elapsed: 0, lastTs: null,
    collected: 0, goal: cfg.goal, total: cfg.leaves, best: readBest(), newBest: false,
    leaves: [], held: [], sparks: [], dragging: false, pointerId: null, hint: true,
    rake: { x: RAKE_START.x, y: RAKE_START.y, tilt: 0, vx: 0 },
    gustIn: cfg.gustEvery > 0 ? cfg.gustEvery * 0.8 : 0, gustLeft: 0, gustAngle: 0, gustPower: 0
  };
  state.leaves = makeLeaves(cfg);
  canvas.width = W; canvas.height = H;
  canvas.classList.remove('dragging'); closeModal();
  paintHUD();
  draw();
  frame(loop);
}

canvas.addEventListener('pointerdown', onDown);
canvas.addEventListener('pointermove', onMove);
canvas.addEventListener('pointerup', onUp);
canvas.addEventListener('pointercancel', onUp);
if (typeof window !== 'undefined' && window.addEventListener) {
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);
  window.addEventListener('blur', () => { if (state && state.dragging) onUp({}); });
}

initGameFrame({
  title: 'Leaf Rake',
  emoji: '🍁',
  difficulties: [
    { value: 'easy', label: 'Easy' },
    { value: 'medium', label: 'Medium' },
    { value: 'hard', label: 'Hard' }
  ],
  defaultDifficulty: 'easy',
  onDifficulty: (d) => init(d),
  onRestart: () => init(state ? state.diff : 'easy')
});

init('easy');
