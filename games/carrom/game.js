'use strict';

let state = null;

/* Carrom Board — pull back from the striker, aim, let go, and pocket every coin. */
const W = 640, H = 640, PI2 = Math.PI * 2;
const FRAME = 34, FL = FRAME, FT = FRAME, FR = W - FRAME, FB = H - FRAME;
const POCKETS = [[FL + 32, FT + 32], [FR - 32, FT + 32], [FL + 32, FB - 32], [FR - 32, FB - 32]];
const COIN_R = 12, STRIKER_R = 15, QUEEN_POINTS = 3, MAX_FOULS = 3;
const BASE_L = FL + 96, BASE_R = FR - 96, BASELINE_Y = FB - 62;
const REST = 0.96, WALL_REST = 0.72, STOP_SPEED = 9, MAX_PULL = 190, STEP = 1 / 150;
const BEST_KEY = 'best-carrom';
const FONT = '"Baloo 2", "Trebuchet MS", "Segoe UI", "Apple Color Emoji", "Segoe UI Emoji", sans-serif';
/* Difficulty = coin count + friction (bigger = stops sooner) + pocket size. */
const DIFFS = {
  easy:   { coins: 6,  friction: 0.95, pocketR: 38 },
  medium: { coins: 10, friction: 1.25, pocketR: 34 },
  hard:   { coins: 14, friction: 1.55, pocketR: 30 }
};
const canvas = $('#canvas');
const ctx = canvas.getContext('2d');
canvas.width = W; canvas.height = H;

/* ---------- ONE tracked timer helper: every animation frame is generation-guarded ---------- */
const clock = { gen: 0, raf: 0 };
let hudKey = '';
function clearTimers() {
  clock.gen++;
  if (clock.raf) { cancelAnimationFrame(clock.raf); clock.raf = 0; }
}
function schedule() {
  if (!state || state.over || clock.raf) return;
  const gen = clock.gen;
  clock.raf = requestAnimationFrame((ts) => {
    if (gen !== clock.gen) return;
    clock.raf = 0;
    if (!state || state.over) return;
    loop(typeof ts === 'number' && isFinite(ts) ? ts : 0);
  });
}
function loop(ts) {
  const s = state;
  if (!s || s.over) return;
  let dt = s.last === null ? 1 / 60 : (ts - s.last) / 1000;
  if (!Number.isFinite(dt) || dt < 0) dt = 1 / 60;
  s.last = ts;
  update(Math.min(dt, 0.05));
  if (!state || state.over) return;
  draw();
  schedule();
}

/* ---------- Helpers ---------- */
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
function readBest() {
  try { const raw = localStorage.getItem(BEST_KEY); const n = raw === null ? 0 : parseInt(raw, 10); return Number.isFinite(n) && n > 0 ? n : 0; } catch (err) { return 0; }
}
function saveBest(n) { try { localStorage.setItem(BEST_KEY, String(n)); } catch (err) { /* play on without storage */ } }
function coinsLeft() { return state.pieces.filter((p) => p.alive).length; }
function addFloat(text, x, y, color, size) { state.floats.push({ text, x, y: clamp(y, 20, H - 22), color, size: size || 24, life: 1.2, vy: -34 }); }
function addSparks(x, y, n, color) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * PI2, sp = 55 + Math.random() * 190;
    state.sparks.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.32 + Math.random() * 0.34, r: 2 + Math.random() * 2.6, color });
  }
}

/* ---------- Board setup: queen in the center, coins spiraled around her ---------- */
function scatterCoins(cfg) {
  const pieces = [{ kind: 'queen', x: W / 2, y: H / 2, r: COIN_R, vx: 0, vy: 0, alive: true, mass: 1 }], spin = Math.random() * PI2;
  for (let i = 0; i < cfg.coins; i++) {
    let spot = null;
    for (let attempt = 0; attempt < 40 && !spot; attempt++) {
      const a = spin + i * 2.39996 + (attempt ? (Math.random() - 0.5) * 0.9 : 0), rad = 54 + 22 * Math.sqrt(i + 0.5) + (attempt ? (Math.random() - 0.5) * 7 : 0);
      const x = W / 2 + Math.cos(a) * rad, y = H / 2 + Math.sin(a) * rad * 0.88;
      if (x < FL + 75 || x > FR - 75 || y < FT + 75 || y > BASELINE_Y - 84) continue;
      if (pieces.every((p) => Math.hypot(p.x - x, p.y - y) >= COIN_R * 2 + 5)) spot = { x, y };
    }
    if (!spot) spot = { x: W / 2 + ((i % 7) - 3) * 46, y: H / 2 - 70 + Math.floor(i / 7) * 44 };
    pieces.push({ kind: i % 2 ? 'black' : 'white', x: spot.x, y: spot.y, r: COIN_R, vx: 0, vy: 0, alive: true, mass: 1 });
  }
  return pieces;
}
function findSpot(preferred) {
  const s = state, x0 = clamp(preferred, BASE_L, BASE_R);
  for (let off = 0; off <= 190; off += 5) {
    for (const dir of off === 0 ? [0] : [-1, 1]) {
      const x = clamp(x0 + dir * off, BASE_L, BASE_R);
      if (s.pieces.every((p) => !p.alive || Math.hypot(p.x - x, p.y - BASELINE_Y) >= p.r + STRIKER_R + 3)) return x;
    }
  }
  return x0;
}

/* ---------- HUD & modal ---------- */
function syncHud() {
  const s = state;
  if (!s) return;
  const left = coinsLeft(), key = [s.score, left, s.queenPocketed, s.fouls, s.best].join('|');
  if (key === hudKey) return;
  hudKey = key;
  $('#score').textContent = String(s.score); $('#coins-left').textContent = String(left);
  $('#queen').textContent = s.queenPocketed ? 'pocketed +3 👑' : 'on board'; $('#fouls').textContent = s.fouls + ' / ' + MAX_FOULS;
  $('#best').textContent = s.best > 0 ? String(s.best) : '—';
}
function openModal(title, text, btnText, onBtn) {
  $('#modal-title').textContent = title; $('#modal-text').textContent = text;
  const btn = $('#modal-btn');
  btn.textContent = btnText;
  btn.onclick = () => { hideModal(); if (onBtn) onBtn(); };
  $('#modal').classList.remove('hidden');
}

/* ---------- Init: rebuilds every bit of state and the HUD ---------- */
function init(diff) {
  clearTimers();
  const key = DIFFS[diff] ? diff : 'easy', cfg = DIFFS[key], striker = { kind: 'striker', x: W / 2, y: BASELINE_Y, r: STRIKER_R, vx: 0, vy: 0, alive: true, mass: 1.35 };
  state = {
    diff: key, cfg, gen: clock.gen, t: 0, last: null, phase: 'aim', over: false, won: false, pieces: scatterCoins(cfg), striker,
    strikerPocketed: false, score: 0, fouls: 0, queenPocketed: false, best: readBest(), baseX: striker.x, drag: null, hint: true,
    shotT: 0, shake: 0, floats: [], sparks: []
  };
  hudKey = '';
  canvas.classList.remove('dragging');
  hideModal();
  syncHud();
  draw();
  schedule();
}

/* ---------- Input: pull back from the striker and release ---------- */
function eventPos(e) {
  const rect = canvas.getBoundingClientRect ? canvas.getBoundingClientRect() : null;
  let cx = e.clientX, cy = e.clientY;
  if (!Number.isFinite(cx) || !Number.isFinite(cy)) { cx = e.offsetX; cy = e.offsetY; }
  if (!Number.isFinite(cx) || !Number.isFinite(cy)) return null;
  if (rect && rect.width > 0 && rect.height > 0) return { x: (cx - rect.left) * (W / rect.width), y: (cy - rect.top) * (H / rect.height) };
  return { x: cx, y: cy };
}
function aimFromPointer(p) {
  const s = state, st = s.striker, d = s.drag;
  let dx = st.x - p.x, dy = st.y - p.y;
  const len = Math.hypot(dx, dy);
  if (len < 0.0001) { dx = 0; dy = -1; } else { dx /= len; dy /= len; }
  d.px = p.x; d.py = p.y; d.nx = dx; d.ny = dy; d.len = len; d.power = clamp(len / MAX_PULL, 0, 1);
}
function onDown(e) {
  const s = state;
  if (!s || s.over || s.phase !== 'aim' || s.drag) return;
  if (e.button !== undefined && e.button !== 0 && e.pointerType !== 'touch') return;
  const p = eventPos(e);
  if (!p) return;
  const st = s.striker, nearStriker = Math.hypot(p.x - st.x, p.y - st.y) <= 56;
  if (!nearStriker && !(p.x >= FL && p.x <= FR && p.y >= BASELINE_Y - 58 && p.y <= FB)) return;
  if (!nearStriker) { st.x = findSpot(clamp(p.x, BASE_L, BASE_R)); st.y = BASELINE_Y; s.baseX = st.x; } // slide the striker along the baseline
  s.drag = { id: e.pointerId !== undefined ? e.pointerId : 1, px: p.x, py: p.y, nx: 0, ny: -1, len: 0, power: 0 };
  canvas.classList.add('dragging');
  if (e.pointerId !== undefined && canvas.setPointerCapture) { try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* capture unavailable: window handlers still finish the shot */ } }
  if (e.preventDefault) e.preventDefault();
  aimFromPointer(p);
  draw();
}
function onMove(e) {
  const s = state;
  if (!s || s.phase !== 'aim' || !s.drag) return;
  if (e.pointerId !== undefined && s.drag.id !== e.pointerId) return;
  const p = eventPos(e);
  if (!p) return;
  aimFromPointer(p);
  if (e.preventDefault) e.preventDefault();
  draw();
}
function cancelDrag() {
  if (!state || !state.drag) return;
  state.drag = null; canvas.classList.remove('dragging'); draw();
}
function onUp(e) {
  const s = state;
  if (!s || s.phase !== 'aim' || !s.drag) return;
  if (e && e.pointerId !== undefined && s.drag.id !== e.pointerId) return;
  if (e && e.type === 'pointercancel') { cancelDrag(); return; }
  const d = s.drag;
  s.drag = null; canvas.classList.remove('dragging');
  if (e && e.pointerId !== undefined && canvas.releasePointerCapture) { try { canvas.releasePointerCapture(e.pointerId); } catch (err) { /* already released */ } }
  if (d.power < 0.08) { draw(); return; }
  const speed = Math.max(260, d.power * 980);
  s.striker.vx = d.nx * speed; s.striker.vy = d.ny * speed;
  s.phase = 'moving'; s.shotT = 0; s.hint = false; s.strikerPocketed = false;
  draw();
}

/* ---------- Physics ---------- */
function sinkPiece(p, pk) {
  const s = state;
  p.alive = false; p.vx = 0; p.vy = 0; p.x = pk[0]; p.y = pk[1];
  if (p.kind === 'striker') {
    s.strikerPocketed = true; s.shake = 0.35;
    addFloat('Foul!', pk[0] + (pk[0] < W / 2 ? 42 : -42), pk[1] - 26, '#ff7a6b', 24); addSparks(pk[0], pk[1], 8, '#8b5a3c');
    return;
  }
  const queen = p.kind === 'queen';
  s.score += queen ? QUEEN_POINTS : 1;
  if (queen) s.queenPocketed = true;
  addSparks(pk[0], pk[1], queen ? 15 : 9, queen ? '#ffd166' : '#fff3c4');
  addFloat(queen ? '👑 +3' : '+1', pk[0], pk[1] - 24, queen ? '#ffcf40' : '#fffaf0', queen ? 27 : 24);
  if (s.score > s.best) { s.best = s.score; saveBest(s.best); }
  syncHud();
}
function keepIn(p) { p.x = clamp(p.x, FL + p.r, FR - p.r); p.y = clamp(p.y, FT + p.r, FB - p.r); }
function resolvePair(a, b) {
  let dx = b.x - a.x, dy = b.y - a.y;
  const min = a.r + b.r;
  let d2 = dx * dx + dy * dy;
  if (d2 >= min * min) return;
  let d = Math.sqrt(d2);
  if (d < 0.0001) { dx = 1; dy = 0; d = 1; }
  const nx = dx / d, ny = dy / d, overlap = min - d, invA = 1 / a.mass, invB = 1 / b.mass, share = 1 / (invA + invB);
  a.x -= nx * overlap * invA * share; a.y -= ny * overlap * invA * share;
  b.x += nx * overlap * invB * share; b.y += ny * overlap * invB * share;
  const rvn = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
  if (rvn > 0) { // elastic circle-circle impulse (restitution REST)
    const imp = (1 + REST) * rvn * share;
    a.vx -= imp * invA * nx; a.vy -= imp * invA * ny; b.vx += imp * invB * nx; b.vy += imp * invB * ny;
    if (Math.hypot(a.vx, a.vy) < STOP_SPEED) { a.vx = 0; a.vy = 0; }
    if (Math.hypot(b.vx, b.vy) < STOP_SPEED) { b.vx = 0; b.vy = 0; }
  }
  keepIn(a); keepIn(b);
}
function movePiece(p, h, damp) {
  const r = p.r, pr = state.cfg.pocketR;
  if (p.vx !== 0 || p.vy !== 0) { p.vx *= damp; p.vy *= damp; if (Math.hypot(p.vx, p.vy) < STOP_SPEED) { p.vx = 0; p.vy = 0; } }
  p.x += p.vx * h; p.y += p.vy * h;
  for (const pk of POCKETS) {
    const dx = p.x - pk[0], dy = p.y - pk[1];
    if (dx * dx + dy * dy < pr * pr) { sinkPiece(p, pk); return; }
  }
  if (p.x < FL + r) { p.x = FL + r; if (p.vx < 0) p.vx = -p.vx * WALL_REST; } else if (p.x > FR - r) { p.x = FR - r; if (p.vx > 0) p.vx = -p.vx * WALL_REST; }
  if (p.y < FT + r) { p.y = FT + r; if (p.vy < 0) p.vy = -p.vy * WALL_REST; } else if (p.y > FB - r) { p.y = FB - r; if (p.vy > 0) p.vy = -p.vy * WALL_REST; }
  if (Math.hypot(p.vx, p.vy) < STOP_SPEED) { p.vx = 0; p.vy = 0; }
}
function simulate(h) {
  const s = state, damp = Math.exp(-s.cfg.friction * h);
  for (const p of s.pieces) if (p.alive) movePiece(p, h, damp);
  if (s.striker.alive) movePiece(s.striker, h, damp);
  for (let i = 0; i < s.pieces.length; i++) {
    const a = s.pieces[i];
    if (!a.alive) continue;
    for (let j = i + 1; j < s.pieces.length; j++) if (s.pieces[j].alive) resolvePair(a, s.pieces[j]);
    if (s.striker.alive) resolvePair(a, s.striker);
  }
}
function allStopped() {
  const s = state;
  for (const p of s.pieces) if (p.alive && (p.vx !== 0 || p.vy !== 0)) return false;
  return !s.striker.alive || (s.striker.vx === 0 && s.striker.vy === 0);
}
function settleStroke() {
  const s = state;
  if (!s || s.phase !== 'moving') return;
  for (const p of s.pieces) { p.vx = 0; p.vy = 0; }
  s.striker.vx = 0; s.striker.vy = 0;
  if (coinsLeft() === 0) { win(); return; } // clearing the board beats even a third foul on the same stroke
  const st = s.striker;
  if (s.strikerPocketed) {
    s.fouls++;
    if (s.score > 0) s.score--; // never let a child's score drop below zero
    s.shake = 0.35;
    if (s.fouls >= MAX_FOULS) { lose(); return; }
    st.alive = true; st.x = findSpot(s.baseX); st.y = BASELINE_Y; st.vx = 0; st.vy = 0;
    s.strikerPocketed = false; s.baseX = st.x;
    addFloat('Fresh striker!', W / 2, BASELINE_Y - 58, '#fffaf0', 21);
  } else if (st.alive) { st.x = findSpot(clamp(st.x, BASE_L, BASE_R)); st.y = BASELINE_Y; st.vx = 0; st.vy = 0; s.baseX = st.x; }
  s.phase = 'aim';
  syncHud();
  draw();
}

/* ---------- Win / lose ---------- */
function win() {
  const s = state;
  if (s.over) return;
  s.over = true; s.won = true; s.phase = 'over'; s.drag = null;
  if (s.score > s.best) { s.best = s.score; saveBest(s.best); }
  clearTimers(); canvas.classList.remove('dragging'); syncHud(); draw();
  if (typeof burstConfetti === 'function') burstConfetti();
  const diff = s.diff;
  openModal('🏆 Board Cleared!', 'Every coin is pocketed — what a clean board! You scored ' + s.score + ' point' + (s.score === 1 ? '' : 's') +
    (s.queenPocketed ? ', including the 👑 queen bonus' : '') + ', with ' + s.fouls + ' foul' + (s.fouls === 1 ? '' : 's') + '.' +
    (diff === 'hard' ? ' Hard mode cleared — superstar flicking!' : ' Try a harder level for a bigger challenge!'), 'Play Again', () => init(diff));
}
function lose() {
  const s = state;
  if (s.over) return;
  s.over = true; s.won = false; s.phase = 'over'; s.drag = null;
  clearTimers(); canvas.classList.remove('dragging'); syncHud(); draw();
  const diff = s.diff, left = coinsLeft();
  openModal('😅 Three Fouls', 'The striker slipped into a pocket three times! You still scored ' + s.score + ' point' + (s.score === 1 ? '' : 's') +
    (left > 0 ? ', with ' + left + ' still on the board' : '') + '. Shake it off — one more go will do it!', 'Try Again', () => init(diff));
}

/* ---------- Frame update ---------- */
function update(dt) {
  const s = state;
  if (!s) return;
  s.t += dt;
  if (s.shake > 0) s.shake = Math.max(0, s.shake - dt);
  for (const f of s.floats) { f.life -= dt; f.y = Math.max(18, f.y + f.vy * dt); }
  s.floats = s.floats.filter((f) => f.life > 0);
  for (const p of s.sparks) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; const k = Math.max(0, 1 - dt * 2.4); p.vx *= k; p.vy *= k; }
  s.sparks = s.sparks.filter((p) => p.life > 0);
  if (s.phase !== 'moving') return;
  s.shotT += dt;
  let remain = dt;
  while (remain > 0.000001 && s.phase === 'moving') {
    const h = Math.min(STEP, remain);
    remain -= h;
    simulate(h);
    if (s.phase === 'moving' && (allStopped() || s.shotT > 14)) settleStroke();
  }
}

/* ---------- Drawing ---------- */
function disc(x, y, r, color) { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, r, 0, PI2); ctx.fill(); }
function rr(x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h); ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r); ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
}
function drawBoard() {
  const pr = state.cfg.pocketR, g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, '#dba66b'); g.addColorStop(0.5, '#c18a52'); g.addColorStop(1, '#a06b3a');
  ctx.fillStyle = g; ctx.fillRect(-14, -14, W + 28, H + 28);
  ctx.strokeStyle = 'rgba(90, 55, 25, 0.13)'; ctx.lineWidth = 2;
  for (let i = 0; i < 9; i++) { const y = 10 + i * 78; ctx.beginPath(); ctx.moveTo(0, y); ctx.quadraticCurveTo(W / 2, y + 10, W, y + 1); ctx.stroke(); }
  ctx.strokeStyle = 'rgba(255, 236, 204, 0.4)'; ctx.lineWidth = 3; ctx.strokeRect(5, 5, W - 10, H - 10);
  const fg = ctx.createLinearGradient(0, FT, 0, FB);
  fg.addColorStop(0, '#fcf2d9'); fg.addColorStop(1, '#f2e0b9');
  ctx.fillStyle = fg; ctx.fillRect(FL, FT, FR - FL, FB - FT);
  ctx.strokeStyle = '#7b4a24'; ctx.lineWidth = 4; ctx.strokeRect(FL - 2, FT - 2, FR - FL + 4, FB - FT + 4);
  ctx.strokeStyle = 'rgba(123, 74, 36, 0.38)'; ctx.lineWidth = 2; ctx.strokeRect(FL + 15, FT + 15, FR - FL - 30, FB - FT - 30);
  for (const by of [BASELINE_Y, H - BASELINE_Y]) { // base lines with red base circles at both ends
    const x1 = BASE_L - 14, x2 = BASE_R + 14;
    ctx.strokeStyle = '#a5522f'; ctx.lineWidth = 3; ctx.beginPath();
    ctx.moveTo(x1, by - 24); ctx.lineTo(x2, by - 24); ctx.moveTo(x1, by + 24); ctx.lineTo(x2, by + 24); ctx.stroke();
    for (const bx of [x1, x2]) { disc(bx, by, 9, '#c8553d'); ctx.strokeStyle = 'rgba(255, 240, 210, 0.75)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(bx, by, 5, 0, PI2); ctx.stroke(); }
  }
  ctx.strokeStyle = '#b3613d'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(W / 2, H / 2, 54, 0, PI2); ctx.stroke();
  ctx.strokeStyle = 'rgba(179, 97, 61, 0.5)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(W / 2, H / 2, 41, 0, PI2); ctx.stroke();
  for (const pk of POCKETS) {
    disc(pk[0], pk[1], pr + 7, '#7d4a22'); disc(pk[0], pk[1], pr + 3, '#3a2212'); disc(pk[0], pk[1], pr, '#1c1008');
    ctx.strokeStyle = 'rgba(255, 220, 170, 0.32)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(pk[0], pk[1], pr - 2, Math.PI * 0.15, Math.PI * 0.85); ctx.stroke();
  }
}
function drawCoin(p) {
  const x = p.x, y = p.y, r = p.r;
  ctx.fillStyle = 'rgba(60, 35, 15, 0.22)'; ctx.beginPath(); ctx.ellipse(x + 2, y + 4, r * 0.95, r * 0.62, 0, 0, PI2); ctx.fill();
  if (p.kind === 'queen') {
    disc(x, y, r, '#e44d3f');
    ctx.strokeStyle = '#f4c64e'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(x, y, r - 2.5, 0, PI2); ctx.stroke();
    ctx.fillStyle = '#ffe9a8'; ctx.font = '700 15px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('♛', x, y + 1);
    return;
  }
  const white = p.kind === 'white', g = ctx.createRadialGradient(x - 4, y - 4, 2, x, y, r);
  if (white) { g.addColorStop(0, '#fffdf6'); g.addColorStop(1, '#e9dabb'); } else { g.addColorStop(0, '#5f676f'); g.addColorStop(1, '#22272c'); }
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, PI2); ctx.fill();
  ctx.strokeStyle = white ? '#b39a72' : '#10151a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, r - 1, 0, PI2); ctx.stroke();
  ctx.strokeStyle = white ? 'rgba(160, 135, 95, 0.55)' : 'rgba(200, 210, 220, 0.4)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, r - 5, 0, PI2); ctx.stroke();
  disc(x - 4, y - 4, 2.5, white ? 'rgba(255, 255, 255, 0.9)' : 'rgba(255, 255, 255, 0.45)');
}
function drawStriker() {
  const s = state, st = s.striker, x = st.x, y = st.y, r = st.r, g = ctx.createRadialGradient(x - 5, y - 6, 3, x, y, r + 1);
  ctx.fillStyle = 'rgba(30, 20, 10, 0.26)'; ctx.beginPath(); ctx.ellipse(x + 2, y + 5, r, r * 0.62, 0, 0, PI2); ctx.fill();
  g.addColorStop(0, '#a6dcff'); g.addColorStop(0.55, '#3f9be0'); g.addColorStop(1, '#1d66a8');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, PI2); ctx.fill();
  ctx.strokeStyle = '#fdf6e3'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y, r - 1.5, 0, PI2); ctx.stroke();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.6)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, r - 6, 0, PI2); ctx.stroke();
  disc(x, y, 3.2, '#fdf6e3');
  if (s.phase === 'aim' && !s.drag && !s.over) {
    const pulse = 0.5 + 0.5 * Math.sin(s.t * 5);
    ctx.strokeStyle = 'rgba(255, 224, 102, ' + (0.3 + pulse * 0.55).toFixed(2) + ')'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y, r + 6 + pulse * 3, 0, PI2); ctx.stroke();
  }
}
function drawAim() {
  const s = state;
  if (s.phase !== 'aim') return;
  if (s.hint && !s.drag) {
    rr(W / 2 - 208, FT + 14, 416, 36, 18); ctx.fillStyle = 'rgba(255, 252, 244, 0.94)'; ctx.fill();
    ctx.strokeStyle = '#d9b98a'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#6b4326'; ctx.font = '700 16px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🎯 Pull back from the striker, then let go!', W / 2, FT + 33);
  }
  const d = s.drag;
  if (!d) return;
  const st = s.striker, color = d.power < 0.08 ? '#b9a48a' : d.power < 0.5 ? '#3fbf7f' : d.power < 0.85 ? '#f2b134' : '#f0604d';
  ctx.strokeStyle = 'rgba(255, 250, 238, 0.9)'; ctx.lineWidth = 4; ctx.setLineDash([8, 7]);
  ctx.beginPath(); ctx.moveTo(st.x, st.y); ctx.lineTo(d.px, d.py); ctx.stroke(); ctx.setLineDash([]);
  disc(d.px, d.py, 9, 'rgba(255, 250, 238, 0.9)'); disc(d.px, d.py, 4.5, '#3f9be0');
  for (let i = 0; i < 6; i++) {
    const dist = st.r + 16 + i * (16 + d.power * 16), px = st.x + d.nx * dist, py = st.y + d.ny * dist;
    if (px < FL + 8 || px > FR - 8 || py < FT + 8 || py > FB - 8) break;
    ctx.globalAlpha = 1 - i * 0.13; disc(px, py, 5.5 - i * 0.55, color);
  }
  ctx.globalAlpha = 1;
  const bx = W / 2 - 120, by = FT + 18;
  rr(bx, by, 240, 18, 9); ctx.fillStyle = 'rgba(60, 35, 15, 0.28)'; ctx.fill();
  if (d.power > 0.02) { rr(bx + 2, by + 2, Math.max(8, 236 * d.power), 14, 7); ctx.fillStyle = color; ctx.fill(); }
  ctx.fillStyle = '#6b4326'; ctx.font = '700 13px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(d.power < 0.08 ? 'Pull back a little more…' : 'Power ' + Math.round(d.power * 100) + '%', W / 2, by + 42);
}
function drawFx() {
  const s = state;
  for (const p of s.sparks) { ctx.globalAlpha = clamp(p.life / 0.32, 0, 1); disc(p.x, p.y, p.r, p.color); }
  ctx.globalAlpha = 1;
  for (const f of s.floats) {
    ctx.globalAlpha = clamp(f.life / 0.4, 0, 1); ctx.font = '800 ' + f.size + 'px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(56, 34, 16, 0.8)'; ctx.strokeText(f.text, f.x, f.y); ctx.fillStyle = f.color; ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;
}
function draw() {
  const s = state;
  if (!s) return;
  ctx.clearRect(0, 0, W, H);
  ctx.save();
  if (s.shake > 0) { const k = s.shake / 0.35; ctx.translate(Math.sin(s.t * 75) * 5 * k, Math.cos(s.t * 60) * 4 * k); }
  drawBoard();
  for (const p of s.pieces) if (p.alive) drawCoin(p);
  if (s.striker.alive) drawStriker();
  drawAim();
  drawFx();
  ctx.restore();
}

/* ---------- Wiring ---------- */
canvas.addEventListener('pointerdown', onDown);
canvas.addEventListener('pointermove', onMove);
canvas.addEventListener('pointerup', onUp);
canvas.addEventListener('pointercancel', onUp);
window.addEventListener('pointerup', onUp);
window.addEventListener('pointercancel', onUp);
window.addEventListener('blur', cancelDrag);

initGameFrame({
  title: 'Carrom Board',
  emoji: '🥏',
  difficulties: [{ value: 'easy', label: 'Easy' }, { value: 'medium', label: 'Medium' }, { value: 'hard', label: 'Hard' }],
  defaultDifficulty: 'easy',
  onDifficulty: (d) => init(d),
  onRestart: () => init(state ? state.diff : 'easy')
});

init('easy');
