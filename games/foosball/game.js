'use strict';

let state = null;

/* Foosball — slide both blue rods, kick with the glowing rod, first to five wins. */
const W = 520, H = 760, PI2 = Math.PI * 2;
const RAIL = 24, FL = RAIL, FR = W - RAIL, FT = RAIL, FB = H - RAIL, CX = W / 2, CY = H / 2;
const BALL_R = 11, FIG_R = 15, GOAL_HALF = 76, WIN_SCORE = 5;
const PLAYER_SPEED = 620, ROD_FOLLOW = 620, PLAYER_KICK = 820, BOUNCE = 0.86, BALL_DRAG = 0.34;
const KICK_WINDOW = 0.22, STEP_RATE = 130, TARGET_MIN = FL + 106, TARGET_MAX = FR - 106;
const BEST_KEY = 'best-foosball';
const FONT = '"Baloo 2", "Trebuchet MS", "Segoe UI", "Apple Color Emoji", "Segoe UI Emoji", sans-serif';
/* First to 5 on every difficulty — the robots get faster, sharper and stronger instead. */
const DIFFS = {
  easy:   { aiSpeed: 190, aiError: 118, aiThink: 0.55, aiKick: 520, aiAim: 190, aiCooldown: 1.15, aiReach: 4 },
  medium: { aiSpeed: 280, aiError: 80,  aiThink: 0.38, aiKick: 620, aiAim: 140, aiCooldown: 0.85, aiReach: 7 },
  hard:   { aiSpeed: 375, aiError: 44,  aiThink: 0.22, aiKick: 720, aiAim: 96,  aiCooldown: 0.6,  aiReach: 10 }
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
function addFloat(text, x, y, color, size) { state.floats.push({ text, x, y, color, size: size || 22, life: 1.0, vy: -26 }); }
function addSparks(x, y, n, color) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * PI2, sp = 50 + Math.random() * 170;
    state.sparks.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.28 + Math.random() * 0.3, r: 2 + Math.random() * 2.6, color });
  }
}

/* ---------- Table setup: [side, role, y, figure offsets]; top = AI goal, bottom = player goal ---------- */
function makeRods() {
  const defs = [
    ['ai', 'goalie', FT + 62, [-42, 42]], ['player', 'forward', FT + 172, [-46, 46]], ['ai', 'mid', FT + 296, [-104, 0, 104]],
    ['player', 'defender', FT + 464, [-92, 0, 92]], ['ai', 'striker', FT + 594, [-104, 0, 104]]
  ];
  return defs.map((d) => {
    const maxOff = Math.max.apply(null, d[3].map((v) => Math.abs(v))), minX = FL + maxOff + 14, maxX = FR - maxOff - 14, home = (minX + maxX) / 2;
    return { side: d[0], role: d[1], y: d[2], offsets: d[3], minX, maxX, x: home, aimX: home, vx: 0, kickTime: 0, kickCooldown: 0, kickUsed: false, think: Math.random() * 0.25, speedNow: 0 };
  });
}
function syncHud() {
  const s = state;
  if (!s) return;
  const rod = s.active ? s.active.role : 'defender', key = [s.score, s.aiScore, rod, s.best].join('|');
  if (key === hudKey) return;
  hudKey = key;
  $('#score').textContent = String(s.score); $('#ai-score').textContent = String(s.aiScore);
  $('#rod').textContent = rod === 'forward' ? 'Forward ⚡' : 'Defender 🛡️';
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
  const key = DIFFS[diff] ? diff : 'easy', rods = makeRods();
  state = {
    diff: key, cfg: DIFFS[key], gen: clock.gen, t: 0, last: null, elapsed: 0, phase: 'play', over: false, won: false,
    ball: { x: CX, y: CY, vx: 0, vy: 0, r: BALL_R }, rods, playerRods: rods.filter((r) => r.side === 'player'), aiRods: rods.filter((r) => r.side === 'ai'),
    active: null, targetX: CX, input: { left: false, right: false }, pointer: null, score: 0, aiScore: 0, best: readBest(),
    resetIn: 0, stillT: 0, kicks: 0, shake: 0, banner: null, floats: [], sparks: []
  };
  hudKey = '';
  hideModal();
  chooseActive();
  serve();
  syncHud();
  draw();
  schedule();
}
function serve() {
  const s = state, b = s.ball;
  b.x = CX; b.y = CY; b.vx = (Math.random() < 0.5 ? -1 : 1) * (60 + Math.random() * 45); b.vy = 95 + Math.random() * 65;
  s.stillT = 0;
  for (const r of s.rods) { r.kickTime = 0; r.kickUsed = false; r.kickCooldown = r.side === 'ai' ? 0.4 : 0; }
  addFloat('⚽ Go!', CX, CY - 54, '#fffdf2', 24);
}

/* ---------- Kicks ---------- */
function kickBall(rod, fx) {
  const s = state, cfg = s.cfg, b = s.ball, player = rod.side === 'player';
  rod.kickUsed = true;
  const tx = player ? CX + clamp((b.x - fx) * 0.45, -46, 46) + (Math.random() - 0.5) * 14 : CX + clamp((b.x - fx) * 0.3, -26, 26) + (Math.random() * 2 - 1) * cfg.aiAim;
  const power = player ? PLAYER_KICK : cfg.aiKick, dx = tx - b.x, dy = (player ? FT - 28 : FB + 28) - b.y, d = Math.hypot(dx, dy) || 1;
  b.vx = dx / d * power; b.vy = dy / d * power;
  if (player) { s.kicks++; addSparks(b.x, b.y, 7, '#ffe066'); } else addSparks(b.x, b.y, 6, '#ffb3a8');
}
function kickActive() {
  const s = state;
  if (!s || s.phase !== 'play' || s.resetIn > 0) return;
  const rod = s.active, b = s.ball;
  if (!rod || rod.kickTime > 0 || rod.kickCooldown > 0) return;
  rod.kickTime = KICK_WINDOW; rod.kickCooldown = 0.28; rod.kickUsed = false;
  if (b.y > rod.y + 2) return; // the ball is behind this rod: the swing cannot reach it
  for (const off of rod.offsets) { // generous swing reach so a ball sitting in the gap between two figures still connects
    const fx = rod.x + off;
    if (Math.hypot(b.x - fx, b.y - rod.y) <= FIG_R + BALL_R + 32) { kickBall(rod, fx); break; }
  }
}
function aiKicks() {
  const s = state, cfg = s.cfg, b = s.ball, reach = FIG_R + BALL_R + cfg.aiReach;
  for (const rod of s.aiRods) {
    if (rod.kickTime > 0 || rod.kickCooldown > 0 || b.y < rod.y - 2) continue; // robots only strike balls on their shooting side
    for (const off of rod.offsets) {
      const fx = rod.x + off;
      if (Math.hypot(b.x - fx, b.y - rod.y) <= reach) { rod.kickTime = KICK_WINDOW; rod.kickCooldown = cfg.aiCooldown; rod.kickUsed = false; kickBall(rod, fx); break; }
    }
  }
}

/* ---------- Rod movement ---------- */
function chooseActive() {
  const s = state, b = s.ball;
  let best = null, bestD = Infinity;
  for (const r of s.playerRods) {
    if (b.y > r.y + 2) continue; // only a rod behind the ball can shoot it forward
    const d = Math.abs(r.y - b.y);
    if (d < bestD) { bestD = d; best = r; }
  }
  if (!best) for (const r of s.playerRods) { const d = Math.abs(r.y - b.y); if (d < bestD) { bestD = d; best = r; } }
  if (s.active && best && s.active !== best && Math.abs(s.active.y - b.y) <= bestD + 22) best = s.active;
  s.active = best;
}
function moveRods(dt) {
  const s = state, cfg = s.cfg, dir = (s.input.right ? 1 : 0) - (s.input.left ? 1 : 0);
  if (dir !== 0 && !s.pointer) s.targetX = clamp(s.targetX + dir * PLAYER_SPEED * dt, TARGET_MIN, TARGET_MAX);
  for (const r of s.playerRods) {
    const prev = r.x, diff = s.targetX - r.x, step = ROD_FOLLOW * dt;
    r.x += Math.abs(diff) <= step ? diff : Math.sign(diff) * step; r.vx = dt > 0 ? (r.x - prev) / dt : 0;
  }
  for (const r of s.aiRods) {
    r.think -= dt;
    if (r.think <= 0) { // think, then chase with a speed cap: that speed cap is the robot's reaction lag
      const goalie = r.role === 'goalie';
      r.think = cfg.aiThink * (goalie ? 0.7 : 1) * (0.85 + Math.random() * 0.35);
      r.aimX = clamp(s.ball.x + (Math.random() * 2 - 1) * cfg.aiError * (goalie ? 0.55 : 1), r.minX, r.maxX);
      r.speedNow = cfg.aiSpeed * (goalie ? 1.15 : r.role === 'striker' ? 0.95 : 1);
    }
    const prev = r.x, diff = r.aimX - r.x, step = (r.speedNow || cfg.aiSpeed) * dt;
    r.x += Math.abs(diff) <= step ? diff : Math.sign(diff) * step; r.vx = dt > 0 ? (r.x - prev) / dt : 0;
  }
}

/* ---------- Ball physics ---------- */
function moveBall(h) {
  const b = state.ball, damp = Math.exp(-BALL_DRAG * h);
  b.vx *= damp; b.vy *= damp;
  if (Math.hypot(b.vx, b.vy) < 5) { b.vx = 0; b.vy = 0; }
  b.x += b.vx * h; b.y += b.vy * h;
  const mouth = Math.abs(b.x - CX) <= GOAL_HALF - 7;
  if (mouth && b.y - b.r <= FT + 10) { scoreGoal('player'); return true; }
  if (mouth && b.y + b.r >= FB - 10) { scoreGoal('ai'); return true; }
  if (b.x - b.r < FL) { b.x = FL + b.r; if (b.vx < 0) b.vx = -b.vx * BOUNCE; } else if (b.x + b.r > FR) { b.x = FR - b.r; if (b.vx > 0) b.vx = -b.vx * BOUNCE; }
  if (b.y - b.r < FT) { b.y = FT + b.r; if (b.vy < 0) b.vy = -b.vy * BOUNCE; } else if (b.y + b.r > FB) { b.y = FB - b.r; if (b.vy > 0) b.vy = -b.vy * BOUNCE; }
  return false;
}
function collideBallAndRods() {
  const s = state, b = s.ball;
  for (const rod of s.rods) {
    const rr = FIG_R + BALL_R + (rod.side === 'player' && rod.kickTime > 0 && !rod.kickUsed ? 5 : 0);
    for (const off of rod.offsets) {
      const fx = rod.x + off, fy = rod.y;
      let dx = b.x - fx, dy = b.y - fy, d = Math.hypot(dx, dy);
      if (d >= rr) continue;
      if (d < 0.0001) { dx = 0; dy = rod.side === 'player' ? -1 : 1; d = 1; }
      const nx = dx / d, ny = dy / d;
      b.x = clamp(fx + nx * (rr + 0.4), FL + BALL_R, FR - BALL_R); b.y = clamp(fy + ny * (rr + 0.4), FT + BALL_R, FB - BALL_R);
      const relVn = (b.vx - rod.vx) * nx + b.vy * ny;
      if (relVn < 0) { b.vx -= (1 + BOUNCE) * relVn * nx; b.vy -= (1 + BOUNCE) * relVn * ny; b.vx += rod.vx * 0.4; }
      if (rod.side === 'player' && rod.kickTime > 0 && !rod.kickUsed && b.y <= rod.y + 2) kickBall(rod, fx);
    }
  }
  const sp = Math.hypot(b.vx, b.vy);
  if (sp > 1050) { b.vx *= 1050 / sp; b.vy *= 1050 / sp; }
}
function scoreGoal(side) {
  const s = state, b = s.ball;
  if (s.phase !== 'play' || s.resetIn > 0) return;
  b.vx = 0; b.vy = 0; s.stillT = 0; s.shake = 0.3;
  if (side === 'player') {
    s.score++; s.banner = { text: '⚽ GOAL!', color: '#ffe066', life: 1.1, max: 1.1 }; addSparks(b.x, b.y, 18, '#ffe066');
    if (s.score >= WIN_SCORE) { finish(true); return; }
  } else { // any ball in the bottom goal counts for the robots, own goals included
    s.aiScore++; s.banner = { text: '🤖 Robots score!', color: '#ffb9ad', life: 1.1, max: 1.1 }; addSparks(b.x, b.y, 14, '#ffb9ad');
    if (s.aiScore >= WIN_SCORE) { finish(false); return; }
  }
  s.resetIn = 1.15;
  syncHud();
}
function finish(win) {
  const s = state;
  if (s.over) return;
  s.over = true; s.won = win; s.phase = 'over'; s.pointer = null; s.input.left = false; s.input.right = false;
  clearTimers();
  let record = false;
  if (win) { const margin = s.score - s.aiScore; if (margin > s.best) { s.best = margin; saveBest(s.best); record = true; } }
  syncHud(); draw();
  const diff = s.diff, secs = Math.max(1, Math.round(s.elapsed));
  if (win) {
    if (typeof burstConfetti === 'function') burstConfetti();
    const margin = s.score - s.aiScore;
    openModal('🏆 You Win!', 'First to ' + WIN_SCORE + '! You beat the robots ' + s.score + '–' + s.aiScore + ' in ' + secs + ' second' + (secs === 1 ? '' : 's') +
      ' — a winning margin of ' + margin + '. ' + (record ? 'That is a new best winning margin!' : 'Your best winning margin is still ' + s.best + '.'), 'Play Again', () => init(diff));
  } else {
    openModal('🙂 Great Match!', 'The robots reached ' + WIN_SCORE + ' first this time — final score ' + s.score + '–' + s.aiScore + '. You scored ' + s.score +
      ' goal' + (s.score === 1 ? '' : 's') + ' in ' + secs + ' seconds. Line up another match and go for your comeback!', 'Try Again', () => init(diff));
  }
}
function updatePlay(dt) {
  const s = state;
  s.elapsed += dt;
  for (const rod of s.rods) {
    if (rod.kickTime > 0) rod.kickTime = Math.max(0, rod.kickTime - dt);
    if (rod.kickCooldown > 0) rod.kickCooldown = Math.max(0, rod.kickCooldown - dt);
  }
  moveRods(dt); chooseActive();
  const n = Math.max(1, Math.min(8, Math.ceil(dt * STEP_RATE))), h = dt / n;
  for (let i = 0; i < n && s.phase === 'play' && s.resetIn <= 0; i++) { if (moveBall(h)) break; aiKicks(); collideBallAndRods(); }
  if (s.phase !== 'play' || s.resetIn > 0) return;
  const b = s.ball;
  if (Math.hypot(b.vx, b.vy) < 24) s.stillT += dt; else s.stillT = 0;
  if (s.stillT > 2.1) serve(); // gentle drop-ball so a resting ball never stalls the match
}
function update(dt) {
  const s = state;
  if (!s) return;
  s.t += dt;
  if (s.shake > 0) s.shake = Math.max(0, s.shake - dt);
  for (const f of s.floats) { f.life -= dt; f.y += f.vy * dt; }
  s.floats = s.floats.filter((f) => f.life > 0);
  if (s.banner && (s.banner.life -= dt) <= 0) s.banner = null;
  for (const p of s.sparks) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; const k = Math.max(0, 1 - dt * 3); p.vx *= k; p.vy *= k; }
  s.sparks = s.sparks.filter((p) => p.life > 0);
  if (s.phase !== 'play') return;
  if (s.resetIn > 0) { s.resetIn -= dt; if (s.resetIn <= 0) { s.resetIn = 0; serve(); } return; }
  updatePlay(dt);
  if (state && state.phase === 'play') syncHud();
}

/* ---------- Input: ← → / drag slide both rods, Space / click / tap kicks the glowing rod ---------- */
function eventPos(e) {
  const rect = canvas.getBoundingClientRect ? canvas.getBoundingClientRect() : null;
  let cx = e.clientX, cy = e.clientY;
  if (!Number.isFinite(cx) || !Number.isFinite(cy)) { cx = e.offsetX; cy = e.offsetY; }
  if (!Number.isFinite(cx) || !Number.isFinite(cy)) return null;
  if (rect && rect.width > 0 && rect.height > 0) return { x: (cx - rect.left) * (W / rect.width), y: (cy - rect.top) * (H / rect.height) };
  return { x: cx, y: cy };
}
function onPointerDown(e) {
  const s = state;
  if (!s || s.phase !== 'play' || s.resetIn > 0 || s.pointer) return;
  if (e.button !== undefined && e.button !== 0 && e.pointerType !== 'touch') return;
  const p = eventPos(e);
  if (!p) return;
  s.pointer = { id: e.pointerId !== undefined ? e.pointerId : 1, startX: p.x, startY: p.y, baseTarget: s.targetX, moved: false };
  if (e.pointerId !== undefined && canvas.setPointerCapture) { try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* capture unavailable: window handlers still end the drag */ } }
  if (e.preventDefault) e.preventDefault();
}
function onPointerMove(e) {
  const s = state, pt = s && s.pointer;
  if (!s || !pt || s.phase !== 'play') return;
  if (e.pointerId !== undefined && pt.id !== e.pointerId) return;
  const p = eventPos(e);
  if (!p) return;
  if (!pt.moved && Math.abs(p.x - pt.startX) > 9) pt.moved = true;
  if (pt.moved && s.resetIn <= 0) s.targetX = clamp(pt.baseTarget + (p.x - pt.startX) * 1.15, TARGET_MIN, TARGET_MAX);
  if (e.preventDefault) e.preventDefault();
}
function onPointerUp(e) {
  const s = state, pt = s && s.pointer;
  if (!s || !pt) return;
  if (e && e.pointerId !== undefined && pt.id !== e.pointerId) return;
  s.pointer = null;
  if (e && e.pointerId !== undefined && canvas.releasePointerCapture) { try { canvas.releasePointerCapture(e.pointerId); } catch (err) { /* already released */ } }
  if (e && e.type === 'pointercancel') return;
  if (!pt.moved) kickActive(); // a tap (no drag) kicks the glowing rod
}
function typingTarget(e) { const tag = e.target && e.target.tagName ? String(e.target.tagName).toUpperCase() : ''; return tag === 'SELECT' || tag === 'INPUT' || tag === 'TEXTAREA'; }
document.addEventListener('keydown', (e) => {
  const s = state;
  if (!s || typingTarget(e)) return;
  const k = e.key || '';
  if (k === 'ArrowLeft' || k === 'a' || k === 'A') { e.preventDefault(); s.input.left = true; }
  else if (k === 'ArrowRight' || k === 'd' || k === 'D') { e.preventDefault(); s.input.right = true; }
  else if (k === ' ' || k === 'Spacebar') { e.preventDefault(); if (!e.repeat) kickActive(); }
});
document.addEventListener('keyup', (e) => {
  const s = state, k = e.key || '';
  if (!s) return;
  if (k === 'ArrowLeft' || k === 'a' || k === 'A') s.input.left = false;
  else if (k === 'ArrowRight' || k === 'd' || k === 'D') s.input.right = false;
});

/* ---------- Drawing ---------- */
function disc(x, y, r, color) { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, r, 0, PI2); ctx.fill(); }
function rr(x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h); ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r); ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
}
function drawTable() {
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, '#c98f59'); g.addColorStop(0.5, '#b17743'); g.addColorStop(1, '#93602f');
  ctx.fillStyle = g; ctx.fillRect(-12, -12, W + 24, H + 24);
  ctx.strokeStyle = 'rgba(80, 48, 20, 0.14)'; ctx.lineWidth = 2;
  for (let i = 0; i < 8; i++) { const x = 14 + i * 69; ctx.beginPath(); ctx.moveTo(x, 0); ctx.quadraticCurveTo(x + 8, H / 2, x + 2, H); ctx.stroke(); }
  ctx.strokeStyle = 'rgba(255, 232, 196, 0.4)'; ctx.lineWidth = 3; ctx.strokeRect(4, 4, W - 8, H - 8);
  const fg = ctx.createLinearGradient(0, FT, 0, FB);
  fg.addColorStop(0, '#3f9f63'); fg.addColorStop(0.5, '#348a55'); fg.addColorStop(1, '#2b7749');
  ctx.fillStyle = fg; ctx.fillRect(FL, FT, FR - FL, FB - FT);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.045)';
  for (let y = FT, i = 0; y < FB; y += 76, i++) if (i % 2 === 0) ctx.fillRect(FL, y, FR - FL, Math.min(76, FB - y));
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)'; ctx.lineWidth = 2;
  ctx.strokeRect(FL + 10, FT + 10, FR - FL - 20, FB - FT - 20);
  ctx.beginPath(); ctx.moveTo(FL, CY); ctx.lineTo(FR, CY); ctx.stroke();
  ctx.beginPath(); ctx.arc(CX, CY, 58, 0, PI2); ctx.stroke();
  ctx.strokeRect(CX - 112, FT + 10, 224, 86); ctx.strokeRect(CX - 112, FB - 96, 224, 86);
  disc(CX, CY, 4, 'rgba(255, 255, 255, 0.45)');
  ctx.strokeStyle = '#6d4420'; ctx.lineWidth = 5; ctx.strokeRect(FL - 2, FT - 2, FR - FL + 4, FB - FT + 4);
  for (const top of [true, false]) { // goal mouths cut into the end rails, with nets and posts
    const gy = top ? 0 : H - 42;
    ctx.fillStyle = '#1f2a31'; ctx.fillRect(CX - GOAL_HALF, gy, GOAL_HALF * 2, 42);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)'; ctx.lineWidth = 1; ctx.beginPath();
    for (let x = CX - GOAL_HALF + 10; x < CX + GOAL_HALF; x += 11) { ctx.moveTo(x, gy); ctx.lineTo(x, gy + 42); }
    for (let y = gy + 8; y < gy + 42; y += 8) { ctx.moveTo(CX - GOAL_HALF, y); ctx.lineTo(CX + GOAL_HALF, y); }
    ctx.stroke();
    ctx.fillStyle = '#fff6e2';
    rr(CX - GOAL_HALF - 5, top ? 0 : H - 44, 7, 44, 3); ctx.fill(); rr(CX + GOAL_HALF - 2, top ? 0 : H - 44, 7, 44, 3); ctx.fill();
  }
  ctx.fillStyle = 'rgba(255, 244, 224, 0.88)'; ctx.font = '700 12px ' + FONT; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
  ctx.fillText('🤖 AI', CX - GOAL_HALF - 12, RAIL / 2 + 1); ctx.fillText('You ⭐', CX - GOAL_HALF - 12, H - RAIL / 2 + 1);
}
function drawRod(rod) {
  const s = state, active = rod === s.active && s.phase === 'play', player = rod.side === 'player';
  ctx.fillStyle = 'rgba(0, 0, 0, 0.22)'; ctx.fillRect(FL, rod.y, FR - FL, 8);
  ctx.fillStyle = '#d6e0e5'; ctx.fillRect(FL, rod.y - 3, FR - FL, 6);
  ctx.fillStyle = '#f3f8fa'; ctx.fillRect(FL, rod.y - 3, FR - FL, 2);
  for (const kx of [RAIL / 2, W - RAIL / 2]) { disc(kx, rod.y, 8.5, player ? '#1f6fb2' : '#c2473a'); ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(kx, rod.y, 8.5, 0, PI2); ctx.stroke(); }
  const dir = player ? -1 : 1, swing = rod.kickTime > 0 ? rod.kickTime / KICK_WINDOW : 0;
  for (const off of rod.offsets) {
    const fx = rod.x + off, fy = rod.y + dir * swing * 10;
    if (active) { ctx.strokeStyle = 'rgba(255, 224, 102, ' + (0.6 + 0.35 * Math.sin(s.t * 7)).toFixed(2) + ')'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(fx, fy, FIG_R + 5, 0, PI2); ctx.stroke(); }
    ctx.fillStyle = 'rgba(0, 0, 0, 0.24)'; ctx.beginPath(); ctx.ellipse(fx + 2, fy + 6, FIG_R, FIG_R * 0.6, 0, 0, PI2); ctx.fill();
    const g = ctx.createRadialGradient(fx - 5, fy - 6, 2, fx, fy, FIG_R);
    if (player) { g.addColorStop(0, '#8fd0ff'); g.addColorStop(1, '#2070b6'); } else { g.addColorStop(0, '#ffb29f'); g.addColorStop(1, '#c4473a'); }
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(fx, fy, FIG_R, 0, PI2); ctx.fill();
    ctx.strokeStyle = player ? '#12466f' : '#6e231b'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(fx, fy, FIG_R - 1, 0, PI2); ctx.stroke();
    rr(fx - 5, dir < 0 ? fy - FIG_R - 6 : fy + FIG_R - 3, 10, 9, 4); ctx.fillStyle = player ? '#e8f5ff' : '#ffe4db'; ctx.fill();
    disc(fx - 4, fy - 5, 2.8, 'rgba(255, 255, 255, 0.55)');
  }
}
function drawBall() {
  const s = state, b = s.ball, g = ctx.createRadialGradient(b.x - 4, b.y - 5, 2, b.x, b.y, b.r + 1);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.28)'; ctx.beginPath(); ctx.ellipse(b.x + 2, b.y + 5, b.r, b.r * 0.62, 0, 0, PI2); ctx.fill();
  g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#dfe5e2');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, PI2); ctx.fill();
  ctx.strokeStyle = '#26363f'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(b.x, b.y, b.r - 1, 0, PI2); ctx.stroke();
  for (let k = 0; k < 3; k++) { const a = s.t * 0.6 + k * (PI2 / 3); disc(b.x + Math.cos(a) * 6.4, b.y + Math.sin(a) * 6.4, 2.4, '#26363f'); }
  disc(b.x, b.y, 2.8, '#26363f'); disc(b.x - 4.5, b.y - 4.5, 2.2, 'rgba(255, 255, 255, 0.9)');
}
function drawFx() {
  const s = state, ban = s.banner;
  for (const p of s.sparks) { ctx.globalAlpha = clamp(p.life / 0.32, 0, 1); disc(p.x, p.y, p.r, p.color); }
  ctx.globalAlpha = 1;
  for (const f of s.floats) {
    ctx.globalAlpha = clamp(f.life / 0.45, 0, 1); ctx.font = '800 ' + f.size + 'px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(18, 52, 34, 0.8)'; ctx.strokeText(f.text, f.x, f.y); ctx.fillStyle = f.color; ctx.fillText(f.text, f.x, f.y);
  }
  if (!ban) { ctx.globalAlpha = 1; return; }
  const pop = 1 + 0.12 * Math.sin(clamp(1 - ban.life / ban.max, 0, 1) * Math.PI);
  ctx.save(); ctx.translate(CX, CY - 8); ctx.scale(pop, pop); ctx.globalAlpha = clamp(ban.life / 0.35, 0, 1);
  ctx.font = '800 44px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineWidth = 9; ctx.strokeStyle = 'rgba(16, 44, 30, 0.85)'; ctx.strokeText(ban.text, 0, 0); ctx.fillStyle = ban.color; ctx.fillText(ban.text, 0, 0);
  ctx.restore(); ctx.globalAlpha = 1;
}
function draw() {
  const s = state;
  if (!s) return;
  ctx.clearRect(0, 0, W, H);
  ctx.save();
  if (s.shake > 0) { const k = s.shake / 0.3; ctx.translate(Math.sin(s.t * 80) * 4 * k, Math.cos(s.t * 65) * 3 * k); }
  drawTable();
  for (const rod of s.rods) drawRod(rod);
  drawBall();
  drawFx();
  ctx.restore();
}

/* ---------- Wiring ---------- */
canvas.addEventListener('pointerdown', onPointerDown);
canvas.addEventListener('pointermove', onPointerMove);
canvas.addEventListener('pointerup', onPointerUp);
canvas.addEventListener('pointercancel', onPointerUp);
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
window.addEventListener('pointerup', onPointerUp);
window.addEventListener('pointercancel', onPointerUp);
window.addEventListener('blur', () => { const s = state; if (!s) return; s.input.left = false; s.input.right = false; s.pointer = null; });

initGameFrame({
  title: 'Foosball',
  emoji: '🥅',
  difficulties: [{ value: 'easy', label: 'Easy' }, { value: 'medium', label: 'Medium' }, { value: 'hard', label: 'Hard' }],
  defaultDifficulty: 'easy',
  onDifficulty: (d) => init(d),
  onRestart: () => init(state ? state.diff : 'easy')
});

init('easy');
