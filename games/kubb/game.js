'use strict';
let state = null;
const canvas = $('#canvas');
const ctx = canvas.getContext('2d');
const W = 900, H = 520, TAU = Math.PI * 2, GROUND = 430;
const THROW = { x: 108, y: 330 };
const G = 900, AIM_K = 4.2, MAX_PULL = 220, MIN_PULL = 26;
const KUBB_W = 24, KUBB_H = 46, KING_W = 36, KING_H = 60;
const PTS_KUBB = 100, PTS_KING = 500, PTS_SPARE = 250, BEST_KEY = 'best-kubb';
const FONT = '"Baloo 2", "Comic Sans MS", "Segoe UI", sans-serif';
// Distance grows and the wind picks up as the tier rises; throws drop 8 → 7 → 6.
const DIFFS = {
  easy: { throws: 8, kubbX: 560, kingX: 752, wind: 0, spread: [-30, -8, 12, 34] },
  medium: { throws: 7, kubbX: 626, kingX: 800, wind: 90, spread: [-30, -8, 12, 34] },
  hard: { throws: 6, kubbX: 686, kingX: 846, wind: 180, spread: [-28, -6, 14, 34] }
};
const el = { throws: $('#throws'), kubbs: $('#kubbs'), score: $('#score'), best: $('#best'), hint: $('#hint') };

// Tracked timers: this single animation loop is the only timer the game runs.
let frameId = 0, generation = 0;
function clearTimers() { generation++; if (frameId) cancelAnimationFrame(frameId); frameId = 0; }
function startLoop() {
  const mine = generation; let last = 0;
  const frame = (now) => {
    if (mine !== generation || !state) return; // stale callback: never re-arm
    frameId = requestAnimationFrame(frame);
    const t = typeof now === 'number' ? now : last + 16.7;
    if (!last) last = t;
    const dt = Math.min(0.05, Math.max(0, (t - last) / 1000));
    last = t;
    if (dt > 0) update(dt);
    draw();
  };
  frameId = requestAnimationFrame(frame);
}
function readBest() {
  try { const n = parseInt(localStorage.getItem(BEST_KEY), 10); return Number.isFinite(n) && n > 0 ? n : 0; } catch (e) { return 0; }
}
function saveBest(v) { try { localStorage.setItem(BEST_KEY, String(v)); } catch (e) { /* storage off */ } }
function popup(title, text) { if (typeof window.showModal === 'function') window.showModal(title, text, 'Play Again', () => init(state.diff)); }
function closeModal() { if (typeof window.hideModal === 'function') window.hideModal(); else $('#modal').classList.add('hidden'); }
function allDown() { return state.kubbs.every((k) => k.down); }
function aimHint() {
  return allDown()
    ? '👑 All 4 kubbs are down! Drag up and to the right to fling the golden King baton at the King on the far baseline!'
    : 'Drag up and to the right on the lawn, then let go to throw at the kubbs! (Keyboard: arrows aim, Space throws.)';
}
function newWind() {
  const w = state.cfg.wind;
  if (!w) return 0;
  const mag = (0.35 + Math.random() * 0.65) * w;
  return Math.round((Math.random() < 0.5 ? -mag : mag) * 10) / 10;
}

function init(diff) {
  clearTimers();
  if (document.activeElement && typeof document.activeElement.blur === 'function') document.activeElement.blur();
  const key = DIFFS[diff] ? diff : 'easy', cfg = DIFFS[key];
  state = {
    diff: key, cfg, phase: 'aim', throwsLeft: cfg.throws, bonus: 0, wind: 0, baton: null, spent: [], aim: null, keyAim: { dx: 100, dy: -112 },
    kubbs: cfg.spread.map((o) => ({ x: cfg.kubbX + o, down: false, fall: 0, dir: 1 })), king: { x: cfg.kingX, down: false, fall: 0, dir: 1 },
    score: 0, best: readBest(), record: false, won: false, restT: 0, msg: '', msgT: 0, msgColor: '#fff', t: 0, shake: 0, armT: 0, fx: []
  };
  state.wind = newWind();
  closeModal(); syncHud(); setHint(aimHint()); draw(); startLoop();
}
function syncHud() {
  const s = state;
  if (el.throws) el.throws.textContent = s.throwsLeft + ' left';
  if (el.kubbs) el.kubbs.textContent = s.kubbs.filter((k) => k.down).length + ' / ' + s.kubbs.length + (allDown() ? ' 👑' : '');
  if (el.score) el.score.textContent = String(s.score);
  if (el.best) el.best.textContent = s.best > 0 ? String(s.best) : '—';
}
function setHint(text) { if (el.hint) el.hint.textContent = text; }

// ---- tiny fx ----
function puff(x, y, color) { state.fx.push({ x, y, vx: -14 - Math.random() * 34, vy: -10 - Math.random() * 26, g: 30, life: 0.45, max: 0.45, r: 4 + Math.random() * 3, grow: 1, color }); }
function spark(x, y, color) {
  const a = Math.random() * TAU, v = 50 + Math.random() * 140;
  state.fx.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 50, g: 200, life: 0.55 + Math.random() * 0.4, max: 1, r: 2 + Math.random() * 2.6, color });
}
function fxFloat(x, y, text, color) { state.fx.push({ x, y, vx: 0, vy: -46, g: 0, life: 1.1, max: 1.1, text, color }); }
function updateFx(dt) {
  const fx = state.fx;
  for (let i = fx.length - 1; i >= 0; i--) {
    const f = fx[i];
    f.life -= dt;
    if (f.life <= 0) { fx.splice(i, 1); continue; }
    f.x += f.vx * dt; f.y += f.vy * dt; f.vy += (f.g || 0) * dt;
  }
}

// ---- aiming ----
function clamped(dx, dy) {
  const len = Math.hypot(dx, dy), k = len > MAX_PULL ? MAX_PULL / len : 1;
  return { dx: dx * k, dy: dy * k, len: Math.min(len, MAX_PULL) };
}
function currentAim() {
  const s = state;
  return s.aim ? clamped(s.aim.dx, s.aim.dy) : clamped(s.keyAim.dx, s.keyAim.dy);
}
function toCanvas(e) {
  const r = canvas.getBoundingClientRect(), w = r.width || W, h = r.height || H;
  return { x: (e.clientX - r.left) * W / w, y: (e.clientY - r.top) * H / h };
}
function onDown(e) {
  if (!state || state.phase !== 'aim') return;
  if (e.preventDefault) e.preventDefault();
  const p = toCanvas(e);
  state.aim = { x0: p.x, y0: p.y, dx: 0, dy: 0 };
}
function onMove(e) {
  if (!state || !state.aim) return;
  const p = toCanvas(e);
  state.aim.dx = p.x - state.aim.x0; state.aim.dy = p.y - state.aim.y0;
}
function onUp(e) {
  if (!state || !state.aim) return;
  if (e && typeof e.clientX === 'number') onMove(e);
  const a = state.aim; state.aim = null;
  tryRelease(a.dx, a.dy);
}
function onCancel() { if (state) state.aim = null; }
function tryRelease(dx, dy) {
  const s = state;
  if (!s || s.phase !== 'aim') return false;
  const a = clamped(dx, dy);
  if (a.dx < 16 || a.dy > -8 || a.len < MIN_PULL) { setHint('Drag up and to the right, then let go to throw! 🏏'); return false; }
  s.aim = null; s.keyAim = { dx: a.dx, dy: a.dy };
  launch(a.dx * AIM_K, a.dy * AIM_K);
  return true;
}
function launch(vx, vy) {
  const s = state;
  s.throwsLeft--; s.phase = 'fly'; s.armT = 0.4; s.aim = null;
  s.baton = { x0: THROW.x, y0: THROW.y, x: THROW.x, y: THROW.y, vx0: vx, vy0: vy, age: 0, rot: 0, rotV: 15, king: allDown(), bounces: 0, bumped: false, trail: [] };
  setHint(s.baton.king ? '👑 Golden King baton away! Watch the crown…' : 'Nice throw! Watch the baton hop, skip and topple the kubbs.');
  syncHud();
}

// ---- flight ----
function toppleKubb(k, b) {
  const s = state;
  k.down = true; k.fall = 0.001; k.dir = (b.vx0 + s.wind * b.age) >= 0 ? 1 : -1;
  s.score += PTS_KUBB;
  fxFloat(k.x, GROUND - KUBB_H - 16, '+100', '#fff3b0');
  for (let i = 0; i < 7; i++) { puff(k.x + (Math.random() - 0.5) * 16, GROUND - 4, '#ffe9c4'); spark(k.x, GROUND - KUBB_H / 2, i % 2 ? '#ffe08a' : '#c6ffb0'); }
  s.shake = 0.7;
  if (allDown()) { s.msg = '👑 All kubbs down!'; s.msgColor = '#ffe08a'; } else { s.msg = 'KUBB! +100'; s.msgColor = '#fff3b0'; }
  s.msgT = 1.0;
  syncHud();
}
function hitKing(b) {
  const s = state, K = s.king;
  if (K.down) return;
  if (!b.king) {
    if (b.bumped) return;
    b.bumped = true; b.x0 = b.x; b.y0 = b.y; b.vx0 = -Math.abs(b.vx0 + s.wind * b.age) * 0.3 - 40; b.vy0 = -150; b.age = 0; b.rotV *= -0.6; b.trail = [];
    s.msg = 'The King needs all 4 kubbs down first!'; s.msgT = 1.3; s.msgColor = '#fff3b0'; s.shake = 0.4;
    for (let i = 0; i < 6; i++) spark(K.x - 14, GROUND - 40, '#ffffff');
    return;
  }
  K.down = true; K.fall = 0.001; K.dir = (b.vx0 + s.wind * b.age) >= 0 ? 1 : -1;
  s.score += PTS_KING;
  if (typeof burstConfetti === 'function') burstConfetti();
  s.msg = '👑 KING DOWN! +500'; s.msgT = 1.6; s.msgColor = '#ffe08a'; s.shake = 1;
  fxFloat(K.x, GROUND - KING_H - 30, '+500', '#ffe08a');
  for (let i = 0; i < 22; i++) spark(K.x + (Math.random() - 0.5) * 50, GROUND - KING_H + (Math.random() - 0.5) * 30, i % 3 === 0 ? '#ff7e67' : '#ffe08a');
  syncHud();
}
function collisions(b) {
  const s = state, c = Math.cos(b.rot), sn = Math.sin(b.rot);
  const pts = [[b.x, b.y], [b.x + c * 15, b.y + sn * 15], [b.x - c * 15, b.y - sn * 15]];
  for (const k of s.kubbs) {
    if (k.down) continue;
    for (const p of pts) if (p[0] > k.x - 14 && p[0] < k.x + 14 && p[1] > GROUND - KUBB_H - 2 && p[1] < GROUND + 2) { toppleKubb(k, b); break; }
  }
  const K = s.king;
  if (!K.down) {
    for (const p of pts) if (p[0] > K.x - KING_W / 2 - 2 && p[0] < K.x + KING_W / 2 + 2 && p[1] > GROUND - KING_H - 2 && p[1] < GROUND + 2) { hitKing(b); break; }
  }
}
function restBaton(b) {
  const s = state, n = Math.round(b.rot / Math.PI);
  s.spent.push({ x: b.x, y: Math.min(b.y, GROUND - 7), rot: n * Math.PI + (n % 2 ? -0.07 : 0.07), king: b.king });
  if (s.spent.length > 10) s.spent.shift();
  s.baton = null; s.phase = 'settle'; s.restT = 0.5;
}
function updateFlight(dt) {
  const s = state, b = s.baton;
  b.age += dt;
  b.x = b.x0 + b.vx0 * b.age + 0.5 * s.wind * b.age * b.age; b.y = b.y0 + b.vy0 * b.age + 0.5 * G * b.age * b.age; b.rot += b.rotV * dt;
  b.trail.push({ x: b.x, y: b.y }); if (b.trail.length > 9) b.trail.shift();
  const vy = b.vy0 + G * b.age;
  collisions(b);
  if (b.x > W + 50 || b.x < -60 || b.age > 4.5) { restBaton(b); return; }
  if (b.y + 7 >= GROUND && vy > 0) {
    if (b.bounces < 1 && vy > 150 && b.x < W - 10) {
      b.x0 = b.x; b.y0 = GROUND - 7; b.vx0 = (b.vx0 + s.wind * b.age) * 0.42; b.vy0 = -vy * 0.3; b.age = 0; b.bounces++; b.rotV *= 0.6; b.trail = [];
      for (let i = 0; i < 5; i++) puff(b.x, GROUND - 3, '#f7e2bd');
    } else restBaton(b);
  }
}
function resolveThrow() {
  const s = state;
  if (s.king.down) { finish(true); return; }
  if (s.throwsLeft <= 0) { finish(false); return; }
  s.wind = newWind(); s.phase = 'aim'; s.keyAim = { dx: 100, dy: -112 }; s.armT = 0;
  if (allDown()) { s.msg = '👑 King time! Aim for the King.'; s.msgT = 1.4; s.msgColor = '#ffe08a'; }
  setHint(aimHint()); syncHud();
}
function finish(won) {
  const s = state, down = s.kubbs.filter((k) => k.down).length, left = 4 - down;
  s.phase = 'over'; s.won = won; s.aim = null;
  if (won) { s.bonus = s.throwsLeft * PTS_SPARE; s.score += s.bonus; }
  if (s.score > s.best) { s.best = s.score; s.record = true; saveBest(s.best); }
  syncHud();
  if (won) {
    s.msg = 'CHAMPION!'; s.msgT = 2; s.msgColor = '#ffe08a'; setHint('🏆 Champion kubb thrower! Press Play Again for another match.');
    popup('👑 King Down — You Win!', 'You toppled all 4 kubbs and the King with ' + s.throwsLeft + ' throw' + (s.throwsLeft === 1 ? '' : 's') + ' to spare! Spare-throw bonus: +' + s.bonus +
      '. Score: ' + s.score + ' · Best: ' + s.best + '.' + (s.record ? ' That is a new best!' : ''));
    return;
  }
  s.msg = down === 4 ? 'So close!' : 'Great throwing!'; s.msgT = 2; s.msgColor = '#ffe08a'; setHint('💪 Great throwing! Press Play Again to knock them all down.');
  popup(down === 4 ? '😅 So Close!' : '💪 Great Throwing!', (down === 4 ? 'Every kubb is down — the King just would not wobble this time! ' : 'You toppled ' + down + ' of 4 kubbs' + (left === 1 ? ' — just one kubb left! ' : ' and left ' + left + ' standing. ')) +
    'Score: ' + s.score + '. ' + (s.record ? 'That is a new best!' : 'Best: ' + s.best + '.') + ' Try a little more or less power on the next match — you have got this!');
}
function update(dt) {
  const s = state;
  s.t += dt; s.msgT = Math.max(0, s.msgT - dt); s.shake = Math.max(0, s.shake - dt * 3); s.armT = Math.max(0, s.armT - dt);
  updateFx(dt);
  for (const k of s.kubbs) if (k.down) k.fall = Math.min(1, k.fall + dt / 0.36);
  if (s.king.down) s.king.fall = Math.min(1, s.king.fall + dt / 0.5);
  if (s.phase === 'fly' && s.baton) updateFlight(dt); else if (s.phase === 'settle') { s.restT -= dt; if (s.restT <= 0) resolveThrow(); }
}

// ---- canvas helpers ----
function rr(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }
function fillR(x, y, w, h, r, col) { ctx.fillStyle = col; rr(x, y, w, h, r); ctx.fill(); }
function dot(x, y, r, col) { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); }
function seg(pts, col, w) {
  ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  ctx.stroke();
}
function txt(str, x, y, size, col, align) {
  ctx.fillStyle = col; ctx.font = '800 ' + size + 'px ' + FONT; ctx.textAlign = align || 'left'; ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}
function cloud(x, y, sc) {
  ctx.fillStyle = 'rgba(255,255,255,0.88)'; ctx.beginPath();
  ctx.arc(x, y, 22 * sc, 0, TAU); ctx.arc(x + 26 * sc, y - 10 * sc, 26 * sc, 0, TAU);
  ctx.arc(x + 56 * sc, y, 20 * sc, 0, TAU); ctx.arc(x + 28 * sc, y + 8 * sc, 22 * sc, 0, TAU); ctx.fill();
}

// ---- scenery ----
function drawBackdrop() {
  const sky = ctx.createLinearGradient(0, 0, 0, 310);
  sky.addColorStop(0, '#8fd0f7'); sky.addColorStop(0.6, '#cdeeff'); sky.addColorStop(1, '#eefae4');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, 312);
  dot(742, 80, 58, 'rgba(255,240,170,0.42)'); dot(742, 80, 34, '#ffe58a');
  cloud(150, 64, 1); cloud(420, 44, 0.72); cloud(600, 110, 0.56); cloud(40, 122, 0.5);
  ctx.fillStyle = '#b9e5a4'; ctx.beginPath(); ctx.moveTo(0, 304);
  ctx.quadraticCurveTo(160, 234, 330, 288); ctx.quadraticCurveTo(520, 226, 720, 282); ctx.quadraticCurveTo(820, 250, 900, 278); ctx.lineTo(900, 330); ctx.lineTo(0, 330); ctx.fill();
  for (const [tx, ty, r, col] of [[64, 280, 30, '#74c487'], [104, 292, 21, '#64b57a'], [286, 286, 27, '#74c487'], [512, 290, 24, '#64b57a'], [552, 280, 31, '#74c487'], [812, 284, 29, '#64b57a']]) {
    ctx.fillStyle = '#8a6245'; ctx.fillRect(tx - 4, ty, 8, 34);
    dot(tx, ty - 2, r, col); dot(tx - r * 0.55, ty + 6, r * 0.62, col); dot(tx + r * 0.55, ty + 6, r * 0.62, col);
  }
  for (let x = 4; x < W; x += 34) fillR(x, 300, 13, 30, 5, '#fffaf0');
  const lg = ctx.createLinearGradient(0, 310, 0, H);
  lg.addColorStop(0, '#a8e28d'); lg.addColorStop(0.55, '#86d078'); lg.addColorStop(1, '#55a95e');
  ctx.fillStyle = lg; ctx.fillRect(0, 310, W, H - 310);
  ctx.fillStyle = 'rgba(255,255,255,0.065)';
  for (let x = -70; x < W + 70; x += 120) { ctx.beginPath(); ctx.moveTo(x, 310); ctx.lineTo(x + 54, 310); ctx.lineTo(x + 124, H); ctx.lineTo(x + 42, H); ctx.fill(); }
  ctx.fillStyle = 'rgba(24,74,44,0.13)'; ctx.fillRect(0, GROUND, W, 5);
  for (const f of [[210, 470], [260, 504], [340, 486], [470, 506], [520, 478], [610, 502], [700, 484], [790, 504], [860, 476], [30, 500]]) {
    for (let k = 0; k < 5; k++) { const a = k / 5 * TAU; dot(f[0] + Math.cos(a) * 4.5, f[1] + Math.sin(a) * 4.5, 2.8, 'rgba(255,255,255,0.9)'); }
    dot(f[0], f[1], 2.6, '#ffd166');
  }
  ctx.strokeStyle = 'rgba(46,120,66,0.5)'; ctx.lineWidth = 2;
  for (const g of [[170, 492], [300, 464], [440, 498], [580, 470], [680, 502], [830, 492]]) {
    ctx.beginPath(); ctx.moveTo(g[0], g[1]); ctx.lineTo(g[0] - 5, g[1] - 9); ctx.moveTo(g[0], g[1]); ctx.lineTo(g[0] + 1, g[1] - 11); ctx.moveTo(g[0], g[1]); ctx.lineTo(g[0] + 6, g[1] - 8); ctx.stroke();
  }
}
function drawChalk() {
  const s = state;
  ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.ellipse(s.king.x, GROUND + 5, 34, 9, 0, 0, TAU); ctx.stroke();
  ctx.setLineDash([10, 12]); ctx.beginPath(); ctx.moveTo(s.cfg.kubbX - 62, GROUND + 5); ctx.lineTo(s.cfg.kubbX + 66, GROUND + 5); ctx.stroke(); ctx.setLineDash([]);
}
function drawStick(x, y, rot, gold, scale) {
  const k = scale || 1;
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
  fillR(-18 * k, -4.5 * k, 36 * k, 9 * k, 4.5 * k, gold ? '#f3c34a' : '#d9a05b');
  fillR(-18 * k, -4.5 * k, 36 * k, 3.6 * k, 2 * k, gold ? '#ffe38f' : '#f0c98d');
  fillR(11 * k, -4.5 * k, 7 * k, 9 * k, 3.5 * k, gold ? '#c99222' : '#a9713a');
  ctx.restore();
}
function fallAngle(f) {
  const t = Math.min(1, f), s = 1.3, u = t - 1;
  return Math.min(1.05, 1 + (s + 1) * u * u * u + s * u * u) * (Math.PI / 2);
}
function drawKubb(k) {
  const w = KUBB_W, h = KUBB_H, ang = k.down ? k.dir * fallAngle(k.fall) : 0;
  ctx.fillStyle = 'rgba(24,70,44,0.22)'; ctx.beginPath(); ctx.ellipse(k.x + (k.down ? 18 * k.dir * Math.sin(Math.min(1, k.fall * 1.4) * 1.57) : 0), GROUND + 6, 20, 6, 0, 0, TAU); ctx.fill();
  ctx.save(); ctx.translate(k.x, GROUND - Math.sin(Math.abs(ang)) * 11); ctx.rotate(ang);
  fillR(-w / 2, -h, w, h, 6, '#d9a05b'); fillR(-w / 2 + 2, -h + 2, w - 8, 8, 4, '#f2c98c'); fillR(w / 2 - 6, -h + 6, 5, h - 8, 2.5, '#b9803f');
  seg([-6, -19, -6, -12], 'rgba(140,88,38,0.4)', 1.6); seg([3, -12, 3, -7], 'rgba(140,88,38,0.4)', 1.6);
  if (k.down) {
    ctx.strokeStyle = '#5b3a1e'; ctx.lineWidth = 2.2; ctx.lineCap = 'round';
    for (const ex of [-5, 5]) { ctx.beginPath(); ctx.moveTo(ex - 2.6, -34); ctx.lineTo(ex + 2.6, -29); ctx.moveTo(ex + 2.6, -34); ctx.lineTo(ex - 2.6, -29); ctx.stroke(); }
    dot(0, -23, 2.2, '#5b3a1e');
  } else {
    dot(-5, -31, 2.3, '#4b2f18'); dot(5, -31, 2.3, '#4b2f18'); dot(-9, -27, 2.1, 'rgba(255,126,103,0.45)'); dot(9, -27, 2.1, 'rgba(255,126,103,0.45)');
    ctx.strokeStyle = '#4b2f18'; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.beginPath(); ctx.arc(0, -25, 4.2, 0.2, Math.PI - 0.2); ctx.stroke();
  }
  ctx.restore();
}
function drawKing(K) {
  const w = KING_W, h = KING_H, ang = K.down ? K.dir * fallAngle(K.fall) : 0;
  ctx.fillStyle = 'rgba(24,70,44,0.24)'; ctx.beginPath(); ctx.ellipse(K.x + (K.down ? 24 * K.dir * Math.sin(Math.min(1, K.fall * 1.4) * 1.57) : 0), GROUND + 6, 26, 7, 0, 0, TAU); ctx.fill();
  ctx.save(); ctx.translate(K.x, GROUND - Math.sin(Math.abs(ang)) * 12); ctx.rotate(ang);
  fillR(-w / 2 - 3, -h + 12, w + 6, h - 8, 8, '#b05f8f'); // cape
  fillR(-w / 2, -h, w, h, 7, '#dba768'); fillR(-w / 2 + 2, -h + 2, w - 10, 9, 4.5, '#f6d398'); fillR(w / 2 - 8, -h + 8, 7, h - 10, 3.5, '#bb8348');
  // crown
  ctx.fillStyle = '#f6c453'; ctx.beginPath(); ctx.moveTo(-16, -h + 3); ctx.lineTo(-19, -h - 15); ctx.lineTo(-9, -h - 6); ctx.lineTo(0, -h - 20); ctx.lineTo(9, -h - 6); ctx.lineTo(19, -h - 15); ctx.lineTo(16, -h + 3); ctx.closePath(); ctx.fill();
  fillR(-16, -h - 2, 32, 6, 3, '#e2a92f'); dot(0, -h - 11, 3, '#ff7e67'); dot(-10, -h - 4, 2.2, '#4a90c4'); dot(10, -h - 4, 2.2, '#4a90c4');
  // royal face
  if (K.down) {
    ctx.strokeStyle = '#5b3a1e'; ctx.lineWidth = 2.6; ctx.lineCap = 'round';
    for (const ex of [-8, 8]) { ctx.beginPath(); ctx.moveTo(ex - 3.2, -42); ctx.lineTo(ex + 3.2, -36); ctx.moveTo(ex + 3.2, -42); ctx.lineTo(ex - 3.2, -36); ctx.stroke(); }
  } else {
    dot(-8, -39, 2.8, '#4b2f18'); dot(8, -39, 2.8, '#4b2f18');
    ctx.strokeStyle = '#4b2f18'; ctx.lineWidth = 2.2; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(-12, -45); ctx.lineTo(-5, -44); ctx.moveTo(12, -45); ctx.lineTo(5, -44); ctx.stroke();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 4.2; ctx.beginPath(); ctx.moveTo(-9, -29); ctx.quadraticCurveTo(-4, -25, 0, -29); ctx.quadraticCurveTo(4, -25, 9, -29); ctx.stroke();
  }
  ctx.strokeStyle = '#4b2f18'; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.beginPath(); ctx.arc(0, -25, K.down ? 3.2 : 4.8, 0.25, Math.PI - 0.25); ctx.stroke();
  dot(-12, -32, 2.4, 'rgba(255,126,103,0.4)'); dot(12, -32, 2.4, 'rgba(255,126,103,0.4)');
  ctx.restore();
}
function drawThrower() {
  const s = state, bx = 74, base = GROUND, hipY = base - 40, shY = base - 82;
  const n = Math.min(8, s.throwsLeft);
  for (let i = 0; i < n; i++) seg([8 + i * 5, GROUND - 1, 17 + i * 5, GROUND - 34], i % 2 ? '#d9a05b' : '#e2b072', 4);
  ctx.fillStyle = 'rgba(24,70,44,0.24)'; ctx.beginPath(); ctx.ellipse(bx + 2, base + 5, 30, 6, 0, 0, TAU); ctx.fill();
  seg([bx - 4, hipY, bx - 12, base - 4], '#d99f78', 9); seg([bx + 3, hipY, bx + 12, base - 4], '#f2b48c', 9);
  ctx.fillStyle = '#2f6f9c'; ctx.beginPath(); ctx.ellipse(bx - 15, base - 2, 10, 5, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#3f83b3'; ctx.beginPath(); ctx.ellipse(bx + 15, base - 2, 10, 5, 0, 0, TAU); ctx.fill();
  seg([bx - 3, hipY - 2, bx + 1, hipY + 8], '#2f7f92', 16);
  seg([bx, hipY, bx + 2, shY], '#4a90c4', 22); seg([bx + 1, hipY - 10, bx + 2, shY + 10], 'rgba(255,255,255,0.85)', 4);
  dot(bx + 4, shY - 17, 13.5, '#ffd3ab');
  ctx.fillStyle = '#ff7e67'; ctx.beginPath(); ctx.arc(bx + 4, shY - 20, 14.2, Math.PI, TAU); ctx.fill();
  fillR(bx + 13, shY - 24, 17, 5.5, 2.7, '#ff7e67'); dot(bx + 10, shY - 15, 2.1, '#33505e');
  ctx.strokeStyle = '#a8664a'; ctx.lineWidth = 1.8; ctx.lineCap = 'round'; ctx.beginPath(); ctx.arc(bx + 8, shY - 12, 4.5, 0.3, 1.3); ctx.stroke();
  const shX = bx + 2, sy = shY + 4;
  if (s.phase === 'aim') {
    const a = currentAim(), len = Math.hypot(a.dx, a.dy), ang = len > 10 ? Math.atan2(a.dy, a.dx) : -1.0;
    const hx = shX + Math.cos(ang) * 32, hy = sy + Math.sin(ang) * 32;
    seg([shX, sy, hx, hy], '#f2b48c', 8);
    drawStick(hx + Math.cos(ang) * 16, hy + Math.sin(ang) * 16, ang, allDown(), 0.8);
  } else {
    const swing = s.armT * 2;
    seg([shX, sy, shX + 24 + swing * 10, sy + 14 - swing * 30], '#f2b48c', 8);
  }
}
function drawAim() {
  const s = state;
  if (s.phase !== 'aim') return;
  const a = currentAim();
  if (a.dx < 15 || a.dy > -6) return;
  const vx = a.dx * AIM_K, vy = a.dy * AIM_K;
  for (let i = 1; i <= 36; i++) {
    const t = i * 0.055, x = THROW.x + vx * t + 0.5 * s.wind * t * t, y = THROW.y + vy * t + 0.5 * G * t * t;
    if (y > GROUND - 5 || x > W + 30 || x < -30) break;
    const f = i / 36;
    dot(x, y, 5.4 - f * 2.8, 'rgba(255,255,255,' + (0.9 - f * 0.45).toFixed(2) + ')');
    dot(x, y, 2.4 - f * 0.8, 'rgba(255,206,84,' + (0.95 - f * 0.35).toFixed(2) + ')');
  }
  if (s.aim) {
    const pw = Math.min(1, a.len / MAX_PULL), bx = 30, by = 478;
    fillR(bx, by, 190, 14, 7, 'rgba(16,40,54,0.5)'); fillR(bx + 2, by + 2, Math.max(10, 186 * pw), 10, 5, pw > 0.85 ? '#ff8a75' : '#ffe08a');
    txt('POWER', bx + 200, by + 7, 15, '#ffffff');
  }
}
function drawBaton() {
  const s = state, b = s.baton;
  for (const st of s.spent) drawStick(st.x, st.y, st.rot, st.king);
  if (!b) return;
  for (let i = 0; i < b.trail.length; i++) { const p = b.trail[i], f = (i + 1) / b.trail.length; dot(p.x, p.y, 2 + 4 * f, 'rgba(255,240,180,' + (0.35 * f).toFixed(2) + ')'); }
  drawStick(b.x, b.y, b.rot, b.king);
}
function drawFx() {
  for (const f of state.fx) {
    const a = Math.max(0, Math.min(1, f.life / f.max));
    ctx.globalAlpha = a;
    if (f.text) txt(f.text, f.x, f.y, 30, f.color, 'center'); else dot(f.x, f.y, f.r * (f.grow ? 1 + (1 - a) * 1.4 : 1), f.color);
  }
  ctx.globalAlpha = 1;
}
function drawHud() {
  const s = state;
  fillR(16, 16, 214, 48, 20, 'rgba(16,40,54,0.72)'); txt('THROWS', 32, 40, 17, '#ffffff');
  for (let i = 0; i < s.throwsLeft; i++) { const x = 126 + i * 12; seg([x, 46, x + 5, 30], allDown() ? '#ffe08a' : '#f0c98d', 4); }
  fillR(W - 232, 16, 216, 48, 20, 'rgba(16,40,54,0.72)'); txt('WIND', W - 216, 40, 17, '#ffffff');
  const w = s.wind, mag = Math.abs(w), ax = W - 136, ay = 40;
  if (mag < 1) txt('Calm', ax - 8, ay, 19, '#c9ffe0');
  else {
    const dir = w > 0 ? 1 : -1, col = w > 0 ? '#9ef0c2' : '#ffb3a3';
    ctx.lineCap = 'round'; seg([ax - 16 * dir, ay, ax + 14 * dir, ay], col, 4);
    ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(ax + 24 * dir, ay); ctx.lineTo(ax + 10 * dir, ay - 9); ctx.lineTo(ax + 10 * dir, ay + 9); ctx.fill();
    txt((mag / 45).toFixed(1) + ' m/s', W - 102, ay, 18, col);
  }
  if (s.msgT > 0 && s.msg) {
    ctx.save(); ctx.globalAlpha = Math.min(1, s.msgT / 0.25); ctx.font = '800 25px ' + FONT;
    const tw = Math.min(750, ctx.measureText(s.msg).width + 70);
    fillR(W / 2 - tw / 2, 82, tw, 48, 24, 'rgba(16,40,54,0.86)'); txt(s.msg, W / 2, 107, 25, s.msgColor, 'center'); ctx.restore();
  }
  if (s.phase === 'aim' && allDown()) { ctx.save(); ctx.globalAlpha = 0.72 + 0.28 * Math.sin(s.t * 5); fillR(W / 2 - 150, 138, 300, 40, 20, 'rgba(246,196,83,0.94)'); txt('👑 AIM FOR THE KING!', W / 2, 159, 21, '#4a2f12', 'center'); ctx.restore(); }
}
function draw() {
  const s = state;
  if (!ctx || !s) return;
  ctx.save(); ctx.globalAlpha = 1; ctx.setLineDash([]); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  if (s.shake > 0) ctx.translate(Math.sin(s.t * 70) * 5 * s.shake, Math.cos(s.t * 60) * 2 * s.shake);
  drawBackdrop(); drawChalk(); drawThrower();
  for (const k of s.kubbs) drawKubb(k);
  drawKing(s.king); drawAim(); drawBaton(); drawFx();
  ctx.restore(); drawHud();
}

// ---- input ----
function onKey(e) {
  const s = state;
  if (!s || s.phase !== 'aim') return;
  const tag = e.target && e.target.tagName, code = e.code || '', key = e.key || '';
  if (tag === 'SELECT' || tag === 'INPUT' || tag === 'TEXTAREA') return;
  if (code === 'ArrowLeft' || code === 'KeyA' || key === 'ArrowLeft' || key === 'a' || key === 'A') { e.preventDefault(); s.keyAim.dx = Math.max(18, s.keyAim.dx - 6); }
  else if (code === 'ArrowRight' || code === 'KeyD' || key === 'ArrowRight' || key === 'd' || key === 'D') { e.preventDefault(); s.keyAim.dx = Math.min(214, s.keyAim.dx + 6); }
  else if (code === 'ArrowUp' || code === 'KeyW' || key === 'ArrowUp' || key === 'w' || key === 'W') { e.preventDefault(); s.keyAim.dy = Math.max(-214, s.keyAim.dy - 6); }
  else if (code === 'ArrowDown' || code === 'KeyS' || key === 'ArrowDown' || key === 's' || key === 'S') { e.preventDefault(); s.keyAim.dy = Math.min(-10, s.keyAim.dy + 6); }
  else if (code === 'Space' || code === 'Enter' || key === ' ' || key === 'Spacebar' || key === 'Enter') { if (tag === 'BUTTON') return; e.preventDefault(); tryRelease(s.keyAim.dx, s.keyAim.dy); }
}
canvas.addEventListener('pointerdown', onDown);
window.addEventListener('pointermove', onMove);
window.addEventListener('pointerup', onUp);
window.addEventListener('pointercancel', onCancel);
document.addEventListener('keydown', onKey);

// Read-only handle used by the automated play-test harness.
window.__kubb = {
  get state() { return state; }, init, tryRelease, DIFFS,
  THROW, G, AIM_K, MAX_PULL, PTS_KUBB, PTS_KING, PTS_SPARE, KUBB_W, KUBB_H, KING_W, KING_H, GROUND
};
initGameFrame({
  title: 'Kubb Throw',
  emoji: '🪵',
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
