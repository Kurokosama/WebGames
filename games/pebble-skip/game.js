'use strict';

// ---------- Pebble Skip — tuning ----------
const W = 900, H = 540, WATER = H / 3, GRAV = 1100;
const HAND = { x: 128, y: 128 };
const SHORE = 140;
const MAX_DRAG = 190, MAX_THROWS = 6, BEST_KEY = 'best-pebble-skip';
const EMOJI_FONT = '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
const UI_FONT = '"Baloo 2", "Comic Sans MS", "Segoe UI", sans-serif';
// Lily pads float right on the waterline (small offsets so they bob at different heights).
const LANES = [WATER + 5, WATER + 8, WATER + 4, WATER + 7, WATER + 6, WATER + 9];
// minA/maxA = good entry angle below horizontal (deg); minS/maxS = good entry speed (px/s).
const DIFFS = {
  easy:   { key: 'easy',   minA: 8,  maxA: 50, minS: 340, maxS: 1400, amp: 0,   k: 0.02,  w: 0,   pads: 5, padSpeed: 9,  lanes: LANES },
  medium: { key: 'medium', minA: 10, maxA: 44, minS: 360, maxS: 980,  amp: 4.5, k: 0.02,  w: 2.2, pads: 5, padSpeed: 16, lanes: LANES },
  hard:   { key: 'hard',   minA: 11, maxA: 40, minS: 350, maxS: 880,  amp: 7,   k: 0.026, w: 3,   pads: 6, padSpeed: 34, lanes: LANES }
};

const canvas = $('#canvas');
let ctx = null;
let state = null;
let rafId = null;
let best = readBest();

function readBest() {
  try {
    const n = parseInt(localStorage.getItem(BEST_KEY), 10);
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch (err) { return null; }
}
function saveBest(v) {
  try { localStorage.setItem(BEST_KEY, String(v)); } catch (err) { /* storage unavailable */ }
}
function setText(id, value) {
  const el = document.getElementById(id);
  if (el) el.textContent = String(value);
}
function plural(n, word) { return n + ' ' + word + (n === 1 ? '' : 's'); }

function updateStats() {
  if (!state) return;
  setText('throws', state.throwsLeft);
  setText('skips', state.skips);
  setText('record', state.recordSkip);
  setText('best', best === null ? '—' : best);
}

// ---------- Setup & lifecycle ----------
function makePads(s) {
  const cfg = s.cfg;
  for (let i = 0; i < cfg.pads; i++) {
    s.pads.push({
      x: 200 + i * ((W - 280) / Math.max(1, cfg.pads - 1)) + randInt(-14, 14),
      y: cfg.lanes[i % cfg.lanes.length],
      phase: Math.random() * 6.28, cool: 0, glow: 0
    });
  }
}
function stopLoop() {
  // The only pending callback is our requestAnimationFrame; cancel it and drop the id.
  if (rafId !== null && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId);
  rafId = null;
}
function startLoop() {
  if (typeof requestAnimationFrame === 'function') rafId = requestAnimationFrame(frame);
}
function init(diff) {
  stopLoop();                                   // cancel any pending frame from the previous game
  const key = DIFFS[diff] ? diff : 'easy';
  best = readBest();
  state = {
    diff: key, cfg: DIFFS[key],
    throwsLeft: MAX_THROWS, score: 0, skips: 0, recordSkip: 0, padBonus: 0, throwSkips: 0,
    phase: 'idle', over: false, time: 0, last: 0, waitT: 0,
    aim: null, stone: null, msg: '', msgT: 0, toast: '', toastT: 0,
    pads: [], particles: [], ripples: [], pops: [], trail: []
  };
  makePads(state);
  if (typeof hideModal === 'function') hideModal();
  if (canvas) { canvas.width = W; canvas.height = H; }
  if (canvas && canvas.getContext) {
    try { ctx = canvas.getContext('2d'); } catch (err) { ctx = null; }
  }
  updateStats();
  render(state);
  startLoop();
}
function frame(now) {
  rafId = null;
  const s = state;
  if (!s) return;
  const t = typeof now === 'number' ? now : 0;
  if (!s.last) s.last = t;
  let dt = (t - s.last) / 1000;
  s.last = t;
  if (!(dt > 0)) dt = 0;
  if (dt > 0.05) dt = 0.05;
  update(s, dt);
  render(s);
  if (state === s && !s.over) rafId = requestAnimationFrame(frame);
}
// ---------- Simulation ----------
function waveOffset(s, x) {
  return s.cfg.amp ? Math.sin(x * s.cfg.k + s.time * s.cfg.w) * s.cfg.amp : 0;
}
function surfaceY(s, x) { return WATER + waveOffset(s, x); }
function padY(s, p) { return p.y + waveOffset(s, p.x); }

function update(s, dt) {
  const cfg = s.cfg;
  s.time += dt;
  if (s.msgT > 0) s.msgT -= dt;
  if (s.toastT > 0) s.toastT -= dt;
  for (const p of s.pads) {
    p.x += cfg.padSpeed * dt;
    if (p.x > W + 30) { p.x = 180; p.y = pick(cfg.lanes); }
    if (p.cool > 0) p.cool -= dt;
    if (p.glow > 0) p.glow -= dt * 1.4;
  }
  // particles, ripples, floating "+1" pops and the stone trail
  for (const p of s.particles) { p.life -= dt; p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; }
  s.particles = s.particles.filter((p) => p.life > 0);
  for (const r of s.ripples) { r.life -= dt; r.r += r.vr * dt; }
  s.ripples = s.ripples.filter((r) => r.life > 0);
  for (const p of s.pops) { p.life -= dt; p.y -= 28 * dt; }
  s.pops = s.pops.filter((p) => p.life > 0);
  for (const tr of s.trail) tr.life -= dt;
  s.trail = s.trail.filter((tr) => tr.life > 0);

  if (s.phase === 'flying') stepStone(s, dt);
  else if (s.phase === 'sinking') {
    const st = s.stone;
    if (!st) { s.phase = 'wait'; s.waitT = 0.2; return; }
    st.sink += dt; st.y += 70 * dt; st.alpha = Math.max(0, 1 - st.sink / 0.8);
    if (st.sink >= 0.85) { s.phase = 'wait'; s.waitT = 0.35; }
  } else if (s.phase === 'wait') {
    s.waitT -= dt;
    if (s.waitT <= 0) afterThrow(s);
  }
}
function stepStone(s, dt) {
  const st = s.stone;
  if (!st) return;
  st.vy += GRAV * dt; st.x += st.vx * dt; st.y += st.vy * dt;
  st.trailT -= dt;
  if (st.trailT <= 0) { s.trail.push({ x: st.x, y: st.y, life: 0.45 }); st.trailT = 0.028; }
  if (st.x > W + 30) { s.phase = 'wait'; s.waitT = 0.3; return; }   // skipped out of the lake
  if (st.x > SHORE && st.vy > 0) {
    const sy = surfaceY(s, st.x);
    if (st.y >= sy) resolveBounce(s, st, sy);
  }
}
function resolveBounce(s, st, sy) {
  const cfg = s.cfg;
  // On wavy lakes the surface is sloped, so the entry angle is measured against the wave.
  const slope = cfg.amp * cfg.k * Math.cos(st.x * cfg.k + s.time * cfg.w);
  const tilt = Math.atan(slope) * 180 / Math.PI;
  const entryAngle = Math.atan2(st.vy, st.vx) * 180 / Math.PI - tilt;
  const entrySpeed = Math.hypot(st.vx, st.vy);
  const good = entryAngle >= cfg.minA && entryAngle <= cfg.maxA &&
    entrySpeed >= cfg.minS && entrySpeed <= cfg.maxS && st.vx > 55;

  if (good) {
    s.skips++; s.score++; s.throwSkips++;
    if (s.throwSkips > s.recordSkip) s.recordSkip = s.throwSkips;
    splash(s, st.x, sy, 12);
    s.ripples.push({ x: st.x, y: sy, r: 8, vr: 80, life: 0.6, life0: 0.6 });
    s.pops.push({ x: st.x, y: sy - 10, text: '+1 skip', life: 0.95, color: '#0b6e99' });
    checkPads(s, st, sy);
    st.y = sy - 1;
    st.vy = -Math.abs(st.vy) * 0.55;   // each skip costs energy
    st.vx *= 0.85;
    updateStats();
    return;
  }
  // Out of the good band: the stone plops in and sinks.
  const why = entryAngle > cfg.maxA ? 'Too steep — plop!'
    : (entrySpeed < cfg.minS || st.vx <= 55) ? 'Too gentle — give it more power!'
    : 'Too flat and fast — it slipped under!';
  splash(s, st.x, sy, 22);
  s.ripples.push({ x: st.x, y: sy, r: 10, vr: 120, life: 0.9, life0: 0.9 });
  st.sink = 0; st.y = sy; st.vx = 0; st.vy = 0;
  s.phase = 'sinking';
  s.msg = why; s.msgT = 2.4;
}
function checkPads(s, st, sy) {
  let hit = null, nearest = 1e9;
  for (const p of s.pads) {
    if (p.cool > 0) continue;
    const dx = Math.abs(st.x - p.x), dy = Math.abs(sy - padY(s, p));
    if (dx < 50 && dy < 40 && dx + dy * 0.6 < nearest) { nearest = dx + dy * 0.6; hit = p; }
  }
  if (!hit) return;
  hit.cool = 3; hit.glow = 1;
  s.padBonus += 5; s.score += 5;
  s.pops.push({ x: hit.x, y: padY(s, hit) - 44, text: '+5 🪷', life: 1.3, color: '#c2255c' });
  sparkle(s, hit.x, padY(s, hit) - 8, 14);
  s.toast = 'Lily pad bonus! +5'; s.toastT = 1.6;
}
function splash(s, x, y, n) {
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.1, sp = 90 + Math.random() * 190, life = 0.45 + Math.random() * 0.45;
    s.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, g: 760, life, life0: life, size: 2 + Math.random() * 3, color: '#e9fbff' });
  }
}
function sparkle(s, x, y, n) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, sp = 40 + Math.random() * 150, life = 0.6 + Math.random() * 0.5;
    s.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 50, g: 70, life, life0: life, size: 15 + Math.random() * 8, text: Math.random() < 0.5 ? '✨' : '⭐' });
  }
}
function afterThrow(s) {
  s.stone = null; s.aim = null;
  if (s.throwsLeft <= 0) { endGame(s); return; }
  s.phase = 'idle'; s.msg = ''; s.msgT = 0;
  updateStats();
}
function endGame(s) {
  if (s.phase === 'over') return;
  s.phase = 'over'; s.over = true; s.aim = null;
  const record = best === null || s.score > best;
  if (record) { best = s.score; saveBest(best); }
  updateStats();
  if (typeof burstConfetti === 'function') burstConfetti();
  const text = `You scored ${plural(s.score, 'point')} — ${plural(s.skips, 'skip')} and ${plural(s.padBonus, 'bonus point')} from lily pads! ` +
    `Your longest throw was ${plural(s.recordSkip, 'skip')}. ` +
    (record ? 'That is a brand-new best score! 🎉' : `Your best score is ${best}. 🌟`);
  showModal('🌊 Splash-tastic!', text, 'Play Again', () => init(s.diff));
}

// ---------- Aiming & input ----------
function setAim(s, px, py) {
  let dx = px - HAND.x, dy = py - HAND.y;
  const dist = Math.hypot(dx, dy), pull = Math.min(dist, MAX_DRAG);
  if (dist > 0.001) { dx /= dist; dy /= dist; }
  const power = Math.min(1, dist / MAX_DRAG);
  const lo = 6 * Math.PI / 180, hi = 80 * Math.PI / 180;
  const angle = Math.max(lo, Math.min(hi, dx < 0.05 ? hi : Math.atan2(-dy, dx)));
  s.aim = { px: HAND.x + dx * pull, py: HAND.y + dy * pull, power, angle, dx: px - HAND.x };
}
function launch(s) {
  const a = s.aim;
  s.phase = 'idle'; s.aim = null;
  if (!a) return;
  if (a.dx < 12) { s.msg = 'Drag to the right, toward the lake!'; s.msgT = 1.5; return; }
  if (a.power < 0.1) { s.msg = 'Drag a little farther for more power!'; s.msgT = 1.5; return; }
  const speed = 300 + a.power * 560;
  s.throwsLeft--; s.throwSkips = 0; s.phase = 'flying';
  s.stone = { x: HAND.x, y: HAND.y, vx: Math.cos(a.angle) * speed, vy: -Math.sin(a.angle) * speed, sink: 0, alpha: 1, trailT: 0 };
  s.msg = ''; s.msgT = 0;
  updateStats();
}
function pointerPos(e) {
  if (!canvas || !canvas.getBoundingClientRect) return { x: HAND.x + 90, y: HAND.y - 60 };
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) * (r.width ? W / r.width : 1), y: (e.clientY - r.top) * (r.height ? H / r.height : 1) };
}
function onDown(e) {
  const s = state;
  if (!s || s.over || s.phase !== 'idle' || (e && e.button > 0)) return;
  if (e && e.preventDefault) e.preventDefault();
  s.phase = 'aiming'; s.msg = ''; s.msgT = 0;
  const p = pointerPos(e); setAim(s, p.x, p.y);
  if (canvas && canvas.setPointerCapture && e.pointerId !== undefined) {
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* pointer capture is optional */ }
  }
}
function onMove(e) {
  if (!state || state.phase !== 'aiming') return;
  if (e && e.preventDefault) e.preventDefault();
  const p = pointerPos(e); setAim(state, p.x, p.y);
}
function onUp(e) {
  if (!state || state.phase !== 'aiming') return;
  const p = pointerPos(e); setAim(state, p.x, p.y);
  launch(state);
}
function onCancel() {
  if (state && state.phase === 'aiming') { state.phase = 'idle'; state.aim = null; }
}
if (canvas && canvas.addEventListener) {
  canvas.addEventListener('pointerdown', onDown);
  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  }
}

// ---------- Drawing ----------
function rrect(x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function label(text, x, y, size, color, outline) {
  ctx.font = '800 ' + size + 'px ' + UI_FONT;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(4, size * 0.2); ctx.strokeStyle = outline || 'rgba(255,255,255,0.92)';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color; ctx.fillText(text, x, y);
  ctx.textBaseline = 'alphabetic';
}
function drawCloud(x, y, sc) {
  ctx.fillStyle = 'rgba(255,255,255,0.88)'; ctx.beginPath();
  ctx.arc(x, y, 24 * sc, 0, Math.PI * 2); ctx.arc(x + 26 * sc, y - 12 * sc, 28 * sc, 0, Math.PI * 2);
  ctx.arc(x + 58 * sc, y, 22 * sc, 0, Math.PI * 2); ctx.arc(x + 28 * sc, y + 8 * sc, 24 * sc, 0, Math.PI * 2);
  ctx.fill();
}

function drawAim(s) {
  const a = s.aim, dirx = Math.cos(a.angle), diry = -Math.sin(a.angle), len = 70 + a.power * 130;
  const ex = a.px + dirx * len, ey = a.py + diry * len;
  // slingshot band + predicted launch direction
  ctx.strokeStyle = '#ff7e67'; ctx.lineWidth = 4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(HAND.x, HAND.y - 4); ctx.lineTo(a.px, a.py - 4); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(HAND.x, HAND.y + 4); ctx.lineTo(a.px, a.py + 4); ctx.stroke();
  ctx.setLineDash([12, 10]); ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(a.px + dirx * 24, a.py + diry * 24); ctx.lineTo(ex, ey); ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = '#ffd84d'; ctx.beginPath();
  ctx.moveTo(ex + dirx * 18, ey + diry * 18); ctx.lineTo(ex - diry * 11, ey + dirx * 11); ctx.lineTo(ex + diry * 11, ey - dirx * 11);
  ctx.closePath(); ctx.fill();
  ctx.font = '28px ' + EMOJI_FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('🪨', a.px, a.py); ctx.textBaseline = 'alphabetic';
  // power meter
  const mx = 26, my = H - 48, mw = 260, mh = 22;
  ctx.fillStyle = 'rgba(255,255,255,0.8)'; rrect(mx - 10, my - 32, mw + 138, mh + 42, 16); ctx.fill();
  ctx.font = '800 18px ' + UI_FONT; ctx.fillStyle = '#1f4d63'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText('Power ' + Math.round(a.power * 100) + '%', mx, my - 15);
  ctx.fillText('Angle ' + Math.round(a.angle * 180 / Math.PI) + '°', mx + mw + 4, my - 15);
  ctx.fillStyle = 'rgba(51, 80, 94, 0.25)'; rrect(mx, my, mw, mh, 11); ctx.fill();
  ctx.fillStyle = a.power < 0.35 ? '#f4a63a' : (a.power > 0.85 ? '#ff7e67' : '#4caf9b');
  rrect(mx, my, Math.max(8, mw * a.power), mh, 11); ctx.fill();
  ctx.textBaseline = 'alphabetic';
}

function render(s) {
  if (!ctx) return;
  const t = s.time;
  // Sky, sun and drifting clouds
  ctx.fillStyle = '#cdefff'; ctx.fillRect(0, 0, W, WATER + 24);
  ctx.fillStyle = '#ffe27a'; ctx.beginPath(); ctx.arc(W - 96, 74, 34, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fff1b0'; ctx.beginPath(); ctx.arc(W - 96, 74, 18, 0, Math.PI * 2); ctx.fill();
  drawCloud(((t * 9 + 150) % (W + 220)) - 110, 62, 1);
  drawCloud(((t * 6 + 520) % (W + 220)) - 110, 108, 0.75);
  // Far hills
  ctx.fillStyle = '#9fdcb6'; ctx.beginPath(); ctx.moveTo(0, WATER + 8);
  ctx.quadraticCurveTo(150, WATER - 84, 330, WATER - 8); ctx.quadraticCurveTo(500, WATER - 72, 690, WATER - 10);
  ctx.quadraticCurveTo(800, WATER - 44, W, WATER - 4); ctx.lineTo(W, WATER + 30); ctx.lineTo(0, WATER + 30); ctx.closePath(); ctx.fill();
  // Lake (wavy surface on medium/hard)
  ctx.fillStyle = '#5ab8e8'; ctx.beginPath(); ctx.moveTo(0, H);
  for (let x = 0; x <= W; x += 15) ctx.lineTo(x, surfaceY(s, x));
  ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(16, 94, 146, 0.045)';
  for (let i = 0; i < 5; i++) ctx.fillRect(0, WATER + 80 + i * 56, W, H - WATER - 80 - i * 56);
  ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  for (let i = 0; i < 5; i++) {
    const yy = WATER + 46 + i * 38, xx = ((i * 173 + t * (10 + i * 4)) % (W + 120)) - 60, x2 = (xx + 430) % W;
    ctx.beginPath(); ctx.moveTo(xx, yy); ctx.lineTo(xx + 56, yy); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x2, yy + 16); ctx.lineTo(x2 + 40, yy + 16); ctx.stroke();
  }
  // Shore bank on the left with the thrower
  ctx.fillStyle = '#f3d489'; ctx.beginPath(); ctx.moveTo(0, WATER - 22);
  ctx.quadraticCurveTo(96, WATER - 22, 128, WATER - 6); ctx.quadraticCurveTo(164, WATER + 40, 142, WATER + 120);
  ctx.quadraticCurveTo(132, WATER + 200, 118, H); ctx.lineTo(0, H); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.beginPath(); ctx.ellipse(38, WATER - 17, 26, 6, -0.08, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#d9b56a';
  for (const b of [[26, 300, 7], [64, 250, 5], [40, 405, 9], [86, 350, 4], [22, 470, 6]]) {
    ctx.beginPath(); ctx.arc(b[0], b[1], b[2], 0, Math.PI * 2); ctx.fill();
  }
  ctx.font = '52px ' + EMOJI_FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  ctx.fillText('🧍', 72, WATER - 12);

  // Glowing lily pads
  for (const p of s.pads) {
    const y = padY(s, p) + Math.sin(t * 1.5 + p.phase) * 2, glow = 0.5 + 0.5 * Math.sin(t * 2.2 + p.phase);
    ctx.save(); ctx.shadowColor = 'rgba(255, 240, 130, 0.95)';
    ctx.shadowBlur = p.cool > 0 ? 0 : (p.glow > 0 ? 32 : 12 + glow * 10);
    ctx.fillStyle = '#43b06d'; ctx.beginPath(); ctx.ellipse(p.x, y, 31, 12, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    ctx.fillStyle = 'rgba(24, 125, 180, 0.55)'; ctx.beginPath();
    ctx.moveTo(p.x + 30, y); ctx.lineTo(p.x + 9, y - 5); ctx.lineTo(p.x + 9, y + 5); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 2; ctx.beginPath();
    ctx.ellipse(p.x, y, 21, 7, 0, Math.PI * 0.15, Math.PI * 0.85); ctx.stroke();
    ctx.globalAlpha = p.cool > 0 ? 0.4 : 1;
    ctx.font = '25px ' + EMOJI_FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🪷', p.x - 2, y - 6);
    ctx.textBaseline = 'alphabetic'; ctx.globalAlpha = 1;
  }
  // Ripple rings
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.5;
  for (const r of s.ripples) {
    ctx.globalAlpha = Math.max(0, r.life / r.life0) * 0.8;
    ctx.beginPath(); ctx.ellipse(r.x, r.y, r.r, r.r * 0.3, 0, 0, Math.PI * 2); ctx.stroke();
  }
  // Stone trail, flying stone, splash droplets and sparkles
  ctx.fillStyle = '#ffffff';
  for (const tr of s.trail) {
    ctx.globalAlpha = Math.max(0, tr.life / 0.45) * 0.5;
    ctx.beginPath(); ctx.arc(tr.x, tr.y, 4, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  if (s.stone) {
    ctx.globalAlpha = s.stone.alpha; ctx.font = '26px ' + EMOJI_FONT;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🪨', s.stone.x, s.stone.y); ctx.textBaseline = 'alphabetic'; ctx.globalAlpha = 1;
  }
  for (const p of s.particles) {
    ctx.globalAlpha = Math.max(0, Math.min(1, p.life / (p.life0 || 0.8)));
    if (p.text) {
      ctx.font = p.size + 'px ' + EMOJI_FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(p.text, p.x, p.y); ctx.textBaseline = 'alphabetic';
    } else {
      ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.globalAlpha = 1;

  if (s.phase === 'aiming' && s.aim) drawAim(s);

  // Floating score pops, score, toast and messages
  for (const p of s.pops) {
    ctx.globalAlpha = Math.max(0, Math.min(1, p.life / 0.5));
    label(p.text, p.x, p.y, 24, p.color, 'rgba(255,255,255,0.92)');
    ctx.globalAlpha = 1;
  }
  label('Score ' + s.score, 104, 38, 26, '#174e6b', 'rgba(255,255,255,0.92)');
  if (s.toastT > 0 && s.toast) label(s.toast, W / 2, 74, 28, '#c2255c', 'rgba(255,255,255,0.95)');
  if (s.msgT > 0 && s.msg) label(s.msg, W / 2 + 24, 112, 30, '#d6335c', 'rgba(255,255,255,0.95)');
  else if (s.phase === 'idle' && !s.over) {
    label('Drag from the thrower toward the lake, then let go to throw!', W / 2 + 30, WATER + 46, 25, '#ffffff', 'rgba(10, 80, 120, 0.8)');
  }
}

initGameFrame({
  title: 'Pebble Skip',
  emoji: '🌊',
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
