'use strict';

let state = null;
const canvas = $('#canvas');
const ctx = canvas.getContext('2d');
const W = 900, H = 560, GROUND = H - 46, CEIL = 48, BALLOON_R = 22, PI2 = Math.PI * 2;
const BEST_KEY = 'best-hot-air-balloon';
const EMOJI = '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
const GAME_FONT = '"Baloo 2", "Trebuchet MS", sans-serif';
const BREEZE = 22, STEER_MAX = 96;
canvas.width = W; canvas.height = H;
// Difficulty = how busy the sky is, how fast hazards travel and how hard the gusts blow.
const DIFFS = {
  easy: { goal: 4200, hearts: 3, spawnEvery: 1.55, maxHazards: 5, hazardSpeed: 62, mountEvery: 3.6, gustEvery: [10, 16], gustPower: 30, gustTime: 2.6, peakMin: 0.2, peakMax: 0.5, rise: 150, sink: 104 },
  medium: { goal: 4600, hearts: 3, spawnEvery: 1.1, maxHazards: 6, hazardSpeed: 82, mountEvery: 2.8, gustEvery: [7, 11], gustPower: 46, gustTime: 2.6, peakMin: 0.26, peakMax: 0.58, rise: 150, sink: 112 },
  hard: { goal: 5000, hearts: 3, spawnEvery: 0.8, maxHazards: 7, hazardSpeed: 104, mountEvery: 2.1, gustEvery: [4.5, 7.5], gustPower: 64, gustTime: 2.8, peakMin: 0.32, peakMax: 0.64, rise: 146, sink: 120 }
};
let generation = 0, rafId = 0, hudKey = '';
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const metres = (px) => Math.round(px / 4);
const altitude = () => clamp((GROUND - state.balloon.y) / (GROUND - CEIL), 0, 1);
const readBest = () => { try { const n = parseInt(localStorage.getItem(BEST_KEY), 10); return Number.isFinite(n) && n > 0 ? n : 0; } catch (err) { return 0; } };
const writeBest = (n) => { try { localStorage.setItem(BEST_KEY, String(n)); } catch (err) { /* storage may be off */ } };
// ONE tracked timer helper for the whole game. clearTimers() bumps the generation
// so an animation frame queued by an old run can never touch the new state.
function clearTimers() {
  generation++;
  if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
}
function schedule() {
  if (!state || state.over) return;
  const gen = generation;
  rafId = requestAnimationFrame((now) => {
    if (gen !== generation || !state || state.over) return;
    rafId = 0;
    frame(now);
  });
}
// Rounded-rect path using only basic canvas calls.
function rr(x, y, w, h, r) {
  const q = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath(); ctx.moveTo(x + q, y);
  ctx.arcTo(x + w, y, x + w, y + h, q); ctx.arcTo(x + w, y + h, x, y + h, q); ctx.arcTo(x, y + h, x, y, q); ctx.arcTo(x, y, x + w, y, q); ctx.closePath();
}
function dot(x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, PI2); ctx.fill(); }
function syncHud() {
  const s = state, dist = metres(Math.min(s.balloon.x, s.cfg.goal)), alt = Math.round(altitude() * 100);
  const wind = s.gust ? (s.gust.power < 0 ? '← headwind' : '→ tailwind') : 'calm';
  const key = [dist, alt, s.lives, s.score, s.best, wind].join('|');
  if (key === hudKey) return;
  hudKey = key;
  $('#distance').textContent = dist + ' / ' + metres(s.cfg.goal) + ' m';
  $('#altitude').textContent = alt + '%';
  $('#lives').textContent = '❤️'.repeat(Math.max(0, s.lives)) || '—';
  $('#score').textContent = String(s.score);
  $('#best').textContent = s.best > 0 ? String(s.best) : '—';
  $('#wind').textContent = wind;
}
function init(diff) {
  clearTimers();
  const d = DIFFS[diff] ? diff : 'easy';
  const cfg = DIFFS[d];
  hideModal();
  state = {
    diff: d, cfg, t: 0, last: 0, cam: -150, steer: 0, invuln: 0, flash: 0, shake: 0,
    balloon: { x: 0, y: GROUND - (GROUND - CEIL) * 0.56, vy: 0, vx: BREEZE },
    lives: cfg.hearts, score: 0, best: readBest(),
    hazards: [], mountains: [], pickups: [], floats: [],
    spawnIn: 1.3, mountIn: cfg.mountEvery, pickupIn: 0.9, pickupCount: 0,
    gust: null, gustIn: cfg.gustEvery[0] * 0.7,
    input: { heat: false, left: false, right: false }, over: false, won: false
  };
  hudKey = '';
  syncHud();
  draw();
  schedule();
}
function spawnHazard() {
  const s = state, cfg = s.cfg;
  if (s.hazards.length >= cfg.maxHazards) return;
  const x = s.cam + W + 60, phase = Math.random() * 6.28;
  if (Math.random() < 0.64) {
    const y = CEIL + 30 + Math.random() * (GROUND - CEIL - 110);
    s.hazards.push({ kind: 'bird', x, baseY: y, y, phase, bob: 14 + Math.random() * 14, r: 20, speed: cfg.hazardSpeed * (1.05 + Math.random() * 0.25) });
  } else {
    const y = CEIL + 56 + Math.random() * (GROUND - CEIL - 220);
    s.hazards.push({ kind: 'storm', x, baseY: y, y, phase, bob: 8, r: 36, speed: cfg.hazardSpeed * 0.68 });
  }
}
function spawnMountain() {
  const s = state, cfg = s.cfg;
  if (s.mountains.length >= 2) return;
  const x = s.cam + W + 80 + Math.random() * 90;
  const last = s.mountains[s.mountains.length - 1];
  if (last && x - last.x < 520) return;
  const halfW = 64 + Math.random() * 44;
  const peakY = GROUND - (cfg.peakMin + Math.random() * (cfg.peakMax - cfg.peakMin)) * (GROUND - CEIL);
  s.mountains.push({ x, halfW, peakY });
}
function spawnPickup() {
  const s = state;
  const x = s.cam + W + 40 + Math.random() * 80;
  if (x > s.cfg.goal - 60) return;
  let y = GROUND - (0.3 + Math.random() * 0.56) * (GROUND - CEIL);
  for (const m of s.mountains) {
    const dx = Math.abs(x - m.x);
    if (dx < m.halfW + 30) y = Math.min(y, m.peakY + (GROUND - m.peakY) * Math.min(1, dx / m.halfW) - 46);
  }
  if (y < CEIL + 26) return;
  s.pickupCount++;
  s.pickups.push({ kind: s.pickupCount % 3 === 0 ? 'basket' : 'star', x, y, phase: Math.random() * 6.28, taken: false });
}
function hurt(kind) {
  const s = state, b = s.balloon;
  if (s.over || s.invuln > 0) return;
  s.lives--; s.invuln = 1.9; s.flash = 0.45; s.shake = 0.4; b.vy = -60;
  // Clear the danger around the balloon instead of ending the run.
  s.hazards = s.hazards.filter((h) => h.x < b.x - 60 || h.x > b.x + 430);
  s.mountains = s.mountains.filter((m) => m.x + m.halfW < b.x - 20 || m.x - m.halfW > b.x + 30);
  s.floats.push({
    x: b.x, y: b.y - 78, life: 1.4, max: 1.4, size: 24, vy: -22, color: '#ff6b6b',
    text: kind === 'mountain' ? '💥 Watch the peaks!' : kind === 'storm' ? '⛈️ Stormy sky!' : '🐦 Shoo, birdie!'
  });
  if (s.lives > 0) { syncHud(); return; }
  s.lives = 0;
  finish(false);
}
function collect() {
  const s = state, b = s.balloon;
  for (const p of s.pickups) {
    if (p.taken) continue;
    const dx = p.x - b.x, dy = p.y - b.y;
    if (dx * dx + dy * dy >= 1600) continue;
    p.taken = true;
    const gain = p.kind === 'basket' ? 25 : 10;
    s.score += gain;
    if (s.score > s.best) { s.best = s.score; writeBest(s.best); }
    s.floats.push({
      x: p.x, y: p.y - 24, life: 1.05, max: 1.05, size: 26, vy: -40,
      text: (p.kind === 'basket' ? '🧺 +' : '⭐ +') + gain, color: p.kind === 'basket' ? '#ffe066' : '#ffffff'
    });
  }
  if (s.invuln > 0) return;
  for (const h of s.hazards) {
    const dx = h.x - b.x, dy = h.y - b.y, reach = h.r + BALLOON_R - 4;
    if (dx * dx + dy * dy < reach * reach) { hurt(h.kind); return; }
  }
  for (const m of s.mountains) {
    const dx = Math.abs(b.x - m.x);
    if (dx > m.halfW - 6) continue;
    if (b.y + 20 > m.peakY + (GROUND - m.peakY) * (dx / m.halfW)) { hurt('mountain'); return; }
  }
}
function finish(win) {
  const s = state, cfg = s.cfg;
  if (s.over) return;
  s.over = true; s.won = win;
  let bonus = 0;
  if (win) {
    bonus = s.lives * 25;
    s.score += bonus;
    if (s.score > s.best) { s.best = s.score; writeBest(s.best); }
  }
  clearTimers();
  syncHud();
  draw();
  if (win) {
    if (typeof burstConfetti === 'function') burstConfetti();
    showModal('🏰 Castle Ahoy!',
      'You sailed ' + metres(cfg.goal) + ' m to the castle with ' + s.lives + ' heart' + (s.lives === 1 ? '' : 's') +
      ' to spare! Score: ' + s.score + ' (includes a ' + bonus + '-point landing bonus).',
      'Sail Again', () => init(s.diff));
  } else {
    showModal('☁️ What a Voyage!',
      'The sky got a little wild! You traveled ' + metres(s.balloon.x) + ' m of ' + metres(cfg.goal) +
      ' m and scored ' + s.score + ' point' + (s.score === 1 ? '' : 's') + '. The castle is still waiting — float back up!',
      'Try Again', () => init(s.diff));
  }
}
function update(dt) {
  const s = state;
  if (!s || s.over || dt <= 0) return;
  const cfg = s.cfg, b = s.balloon;
  s.t += dt;
  s.invuln = Math.max(0, s.invuln - dt); s.flash = Math.max(0, s.flash - dt); s.shake = Math.max(0, s.shake - dt);
  // Hold to heat (rise); let go to sink. Smooth, balloon-like, never a tap-flap.
  const targetVy = s.input.heat ? -cfg.rise : cfg.sink;
  b.vy += (targetVy - b.vy) * (1 - Math.exp(-dt / 0.28));
  b.y += b.vy * dt;
  if (b.y < CEIL + 6) { b.y = CEIL + 6; if (b.vy < 0) b.vy = 0; }
  if (b.y > GROUND - 30) { b.y = GROUND - 30; if (b.vy > 0) b.vy = 0; }
  // Wind gusts push the balloon sideways (headwind or tailwind).
  s.gustIn -= dt;
  if (!s.gust && s.gustIn <= 0) {
    const dir = Math.random() < 0.55 ? -1 : 1;
    s.gust = { left: cfg.gustTime, power: dir * cfg.gustPower };
    s.gustIn = cfg.gustEvery[0] + Math.random() * (cfg.gustEvery[1] - cfg.gustEvery[0]) + cfg.gustTime;
    s.floats.push({
      x: b.x + 90, y: CEIL + 52, life: 1.8, max: 1.8, size: 26, vy: -14,
      text: dir < 0 ? '💨 Headwind — drift right!' : '💨 Tailwind — enjoy the ride!', color: dir < 0 ? '#ff6b6b' : '#1f8a6b'
    });
  }
  if (s.gust) { s.gust.left -= dt; if (s.gust.left <= 0) s.gust = null; }
  const want = ((s.input.right ? 1 : 0) - (s.input.left ? 1 : 0)) * STEER_MAX;
  s.steer += (want - s.steer) * (1 - Math.exp(-dt / 0.28));
  b.vx = BREEZE + s.steer + (s.gust ? s.gust.power : 0);
  b.x = Math.max(0, b.x + b.vx * dt);
  s.cam += (Math.max(-150, b.x - W * 0.3) - s.cam) * (1 - Math.exp(-dt / 0.22));
  s.spawnIn -= dt; if (s.spawnIn <= 0) { s.spawnIn += cfg.spawnEvery; spawnHazard(); }
  s.mountIn -= dt; if (s.mountIn <= 0) { s.mountIn += cfg.mountEvery; spawnMountain(); }
  s.pickupIn -= dt; if (s.pickupIn <= 0) { s.pickupIn += 1.5 + Math.random() * 0.9; spawnPickup(); }
  for (const h of s.hazards) { h.x -= h.speed * dt; h.y = h.baseY + Math.sin(s.t * 2.2 + h.phase) * h.bob; }
  s.hazards = s.hazards.filter((h) => h.x > s.cam - 120);
  for (const p of s.pickups) p.y += Math.sin(s.t * 2.6 + p.phase) * 12 * dt;
  s.pickups = s.pickups.filter((p) => !p.taken && p.x > s.cam - 80);
  s.mountains = s.mountains.filter((m) => m.x + m.halfW > s.cam - 80);
  s.floats = s.floats.filter((f) => { f.life -= dt; f.y += f.vy * dt; return f.life > 0; });
  collect();
  if (b.x >= cfg.goal) { finish(true); return; }
  syncHud();
}
function frame(now) {
  const s = state;
  if (!s) return;
  const dt = s.last ? clamp((now - s.last) / 1000, 0, 0.05) : 0;
  s.last = now;
  update(dt);
  if (!state || state.over) return;
  draw();
  schedule();
}
function draw() {
  const s = state;
  if (!s) return;
  ctx.save();
  if (s.shake > 0) {
    const k = s.shake / 0.4;
    ctx.translate(Math.sin(s.t * 90) * 5 * k, Math.cos(s.t * 70) * 4 * k);
  }
  drawSky(); drawBackdrop(); drawGround(); drawCastle(); drawMountains();
  drawPickups(); drawHazards(); drawBalloon(); drawFloats();
  ctx.restore();
  drawGauge(); drawGust();
  if (s.flash > 0) { ctx.fillStyle = 'rgba(255, 90, 90, ' + (s.flash * 0.9).toFixed(3) + ')'; ctx.fillRect(0, 0, W, H); }
  if (s.invuln > 0 && !s.over) { ctx.fillStyle = 'rgba(255, 255, 255, ' + (0.08 + 0.05 * Math.sin(s.t * 18)).toFixed(3) + ')'; ctx.fillRect(0, 0, W, H); }
}
function drawSky() {
  const g = ctx.createLinearGradient(0, 0, 0, GROUND);
  g.addColorStop(0, '#4aa8e0'); g.addColorStop(0.55, '#9ed8f2'); g.addColorStop(1, '#ffe8c2');
  ctx.fillStyle = g; ctx.fillRect(-14, -14, W + 28, H + 28);
  ctx.fillStyle = 'rgba(255, 246, 200, 0.35)'; dot(W - 110, 92, 70);
  ctx.fillStyle = 'rgba(255, 236, 170, 0.95)'; dot(W - 110, 92, 44);
}
function cloud(x, y, k) {
  ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
  ctx.beginPath();
  ctx.arc(x, y, 30 * k, 0, PI2); ctx.arc(x + 34 * k, y + 6 * k, 24 * k, 0, PI2);
  ctx.arc(x - 34 * k, y + 8 * k, 22 * k, 0, PI2); ctx.arc(x + 64 * k, y + 14 * k, 18 * k, 0, PI2);
  ctx.fill();
}
function drawBackdrop() {
  const cam = state.cam, hillOff = (cam * 0.25) % 420;
  ctx.fillStyle = '#b7dfe0';
  for (let i = -1; i < 4; i++) {
    const hx = i * 420 - hillOff;
    ctx.beginPath(); ctx.moveTo(hx - 50, GROUND);
    ctx.quadraticCurveTo(hx + 150, GROUND - 180, hx + 350, GROUND); ctx.closePath(); ctx.fill();
  }
  const cOff = (cam * 0.5) % 1500;
  for (let i = -1; i < 2; i++) {
    const bx = i * 1500 - cOff;
    cloud(bx + 120, 118, 1); cloud(bx + 520, 208, 0.72); cloud(bx + 880, 132, 1.08); cloud(bx + 1240, 236, 0.8);
  }
}
function drawGround() {
  const cam = state.cam, start = Math.floor(cam / 96) * 96;
  ctx.fillStyle = '#8fc96b'; ctx.fillRect(0, GROUND, W, H - GROUND);
  ctx.fillStyle = '#7db85c';
  for (let wx = start; wx < cam + W + 96; wx += 96) {
    ctx.beginPath(); ctx.ellipse(wx - cam + (wx % 192 === 0 ? 30 : 62), GROUND + 14, 14, 7, 0, 0, PI2); ctx.fill();
  }
  for (let wx = start; wx < cam + W + 96; wx += 192) {
    ctx.fillStyle = (wx / 192) % 2 === 0 ? '#fff3c4' : '#ffd0dc';
    dot(wx - cam + 100, GROUND + 24, 3.5);
  }
  ctx.fillStyle = '#6aa84f'; ctx.fillRect(0, GROUND, W, 5);
}
function drawCastle() {
  const sx = state.cfg.goal - state.cam;
  if (sx < -160 || sx > W + 160) return;
  ctx.fillStyle = 'rgba(255, 240, 180, 0.55)'; dot(sx, GROUND - 42, 72);
  ctx.font = '86px ' + EMOJI; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
  ctx.fillText('🏰', sx, GROUND + 6);
  ctx.font = '800 20px ' + GAME_FONT; ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(51, 80, 94, 0.8)';
  ctx.strokeText('Castle!', sx, GROUND - 94);
  ctx.fillStyle = '#ffffff'; ctx.fillText('Castle!', sx, GROUND - 94);
}
function drawMountains() {
  const cam = state.cam;
  for (const m of state.mountains) {
    const sx = m.x - cam;
    if (sx < -200 || sx > W + 200) continue;
    ctx.fillStyle = '#6c8ea3';
    ctx.beginPath(); ctx.moveTo(sx - m.halfW, GROUND); ctx.lineTo(sx, m.peakY); ctx.lineTo(sx + m.halfW, GROUND); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#8aafc2';
    ctx.beginPath(); ctx.moveTo(sx, m.peakY); ctx.lineTo(sx + m.halfW, GROUND); ctx.lineTo(sx + m.halfW * 0.25, GROUND); ctx.closePath(); ctx.fill();
    const capY = m.peakY + (GROUND - m.peakY) * 0.24;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.moveTo(sx, m.peakY); ctx.lineTo(sx + m.halfW * 0.24, capY);
    ctx.lineTo(sx + m.halfW * 0.08, capY - 8); ctx.lineTo(sx - m.halfW * 0.05, capY + 4); ctx.lineTo(sx - m.halfW * 0.24, capY);
    ctx.closePath(); ctx.fill();
  }
}
function drawPickups() {
  const s = state;
  for (const p of s.pickups) {
    if (p.taken) continue;
    const sx = p.x - s.cam;
    if (sx < -50 || sx > W + 50) continue;
    const bob = Math.sin(s.t * 3 + p.phase) * 4;
    ctx.fillStyle = p.kind === 'basket' ? 'rgba(255, 214, 102, 0.4)' : 'rgba(255, 255, 255, 0.5)';
    dot(sx, p.y + bob, 22 + Math.sin(s.t * 4 + p.phase) * 3);
    ctx.font = (p.kind === 'basket' ? '34px ' : '30px ') + EMOJI; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(p.kind === 'basket' ? '🧺' : '⭐', sx, p.y + bob + 1);
  }
}
function drawHazards() {
  const s = state;
  for (const h of s.hazards) {
    const sx = h.x - s.cam;
    if (sx < -80 || sx > W + 80) continue;
    if (h.kind === 'bird') {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.55)'; dot(sx, h.y, 21);
      ctx.save(); ctx.translate(sx, h.y); ctx.scale(1, 1 + Math.sin(s.t * 12 + h.phase) * 0.08);
      ctx.font = '34px ' + EMOJI; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('🐦', 0, 0);
      ctx.restore();
      continue;
    }
    ctx.fillStyle = 'rgba(58, 72, 110, 0.32)'; dot(sx, h.y, 40);
    ctx.font = '54px ' + EMOJI; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('⛈️', sx, h.y);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)'; ctx.lineWidth = 2; ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      const rx = sx - 24 + i * 16, ry = h.y + 26 + ((s.t * 150 + i * 23) % 26);
      ctx.moveTo(rx, ry); ctx.lineTo(rx - 3, ry + 10);
    }
    ctx.stroke();
  }
}
function drawBalloon() {
  const s = state, b = s.balloon, x = b.x - s.cam, y = b.y;
  const blink = s.invuln > 0 && Math.floor(s.t * 14) % 2 === 0;
  ctx.save(); ctx.globalAlpha = blink ? 0.45 : 1;
  ctx.strokeStyle = '#8b5e3c'; ctx.lineWidth = 2; ctx.beginPath();
  ctx.moveTo(x - 20, y + 14); ctx.lineTo(x - 13, y + 32); ctx.moveTo(x + 20, y + 14); ctx.lineTo(x + 13, y + 32); ctx.stroke();
  rr(x - 15, y + 30, 30, 22, 6); ctx.fillStyle = '#b07a45'; ctx.fill();
  ctx.beginPath(); ctx.moveTo(x - 12, y + 39); ctx.lineTo(x + 12, y + 39); ctx.moveTo(x - 11, y + 46); ctx.lineTo(x + 11, y + 46); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(x, y - 14, 32, 37, 0, 0, PI2); ctx.fillStyle = '#ff8a6b'; ctx.fill();
  ctx.save();
  ctx.beginPath(); ctx.ellipse(x, y - 14, 32, 37, 0, 0, PI2); ctx.clip();
  ctx.fillStyle = '#ffe3a3'; ctx.fillRect(x - 9, y - 55, 18, 84);
  ctx.fillStyle = '#5fc2e8'; ctx.fillRect(x - 26, y - 55, 7, 84); ctx.fillRect(x + 19, y - 55, 7, 84);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.beginPath(); ctx.ellipse(x - 12, y - 30, 9, 15, -0.4, 0, PI2); ctx.fill();
  ctx.restore();
  ctx.strokeStyle = '#d9694f'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.ellipse(x, y - 14, 32, 37, 0, 0, PI2); ctx.stroke();
  if (s.input.heat && !s.over) {
    const f = 11 + Math.sin(s.t * 22) * 2;
    ctx.fillStyle = '#ffb703';
    ctx.beginPath(); ctx.moveTo(x, y + 10 - f); ctx.quadraticCurveTo(x + f * 0.7, y + 12, x, y + 20);
    ctx.quadraticCurveTo(x - f * 0.7, y + 12, x, y + 10 - f); ctx.fill();
    ctx.fillStyle = '#ff6b2c';
    ctx.beginPath(); ctx.moveTo(x, y + 15 - f * 0.5); ctx.quadraticCurveTo(x + f * 0.4, y + 14, x, y + 19);
    ctx.quadraticCurveTo(x - f * 0.4, y + 14, x, y + 15 - f * 0.5); ctx.fill();
  }
  ctx.restore();
}
function drawFloats() {
  const s = state;
  for (const f of s.floats) {
    const sx = f.x - s.cam;
    ctx.globalAlpha = Math.max(0, Math.min(1, (f.life / f.max) * 1.6));
    ctx.font = '800 ' + f.size + 'px ' + GAME_FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(51, 80, 94, 0.85)';
    ctx.strokeText(f.text, sx, f.y);
    ctx.fillStyle = f.color; ctx.fillText(f.text, sx, f.y);
  }
  ctx.globalAlpha = 1;
}
function drawGauge() {
  const x = 20, top = CEIL + 36, bottom = GROUND - 14, h = bottom - top;
  rr(x, top, 16, h, 8); ctx.fillStyle = 'rgba(255, 255, 255, 0.6)'; ctx.fill();
  const f = altitude(), fh = Math.max(8, f * (h - 4)), py = bottom - 2 - fh;
  rr(x + 2, bottom - 2 - fh, 12, fh, 6); ctx.fillStyle = '#4a90c4'; ctx.fill();
  ctx.fillStyle = '#ff7e67'; ctx.beginPath();
  ctx.moveTo(x + 20, py); ctx.lineTo(x + 31, py - 7); ctx.lineTo(x + 31, py + 7); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#33505e'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = '700 13px ' + GAME_FONT; ctx.fillText('☁️', x + 8, top - 16);
  ctx.font = '700 14px ' + GAME_FONT; ctx.textAlign = 'left'; ctx.fillStyle = '#ffffff';
  ctx.fillText(Math.round(f * 100) + '%', x + 36, Math.max(top + 10, Math.min(bottom - 10, py)));
}
function drawGust() {
  const s = state;
  if (!s.gust) return;
  const dir = s.gust.power < 0 ? -1 : 1, secs = Math.max(0, Math.ceil(s.gust.left));
  const text = dir < 0 ? '💨 Headwind — hold Drift ▶!  ' + secs + 's' : '💨 Tailwind — enjoy the ride!  ' + secs + 's';
  rr(W / 2 - 250, 14, 500, 40, 20); ctx.fillStyle = 'rgba(51, 80, 94, 0.78)'; ctx.fill();
  ctx.font = '800 22px ' + GAME_FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = dir < 0 ? '#ffd166' : '#b8f2d8'; ctx.fillText(text, W / 2, 35);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)'; ctx.lineWidth = 2;
  for (let i = 0; i < 6; i++) {
    const span = W + 160;
    let wx = (s.t * (dir < 0 ? -240 : 240) + i * 173) % span;
    if (wx < 0) wx += span;
    const wy = 150 + i * 58 + Math.sin(i * 1.7) * 16;
    ctx.beginPath(); ctx.moveTo(wx - 80, wy); ctx.lineTo(wx - 80 + dir * 46, wy); ctx.stroke();
  }
}
function setInput(key, on) { if (state) state.input[key] = on; }
function bindHold(el, key) {
  const down = (e) => {
    if (e && e.preventDefault) e.preventDefault();
    el.classList.add('held');
    if (el.setPointerCapture && e && e.pointerId !== undefined) {
      try { el.setPointerCapture(e.pointerId); } catch (err) { /* not supported */ }
    }
    setInput(key, true);
  };
  const up = () => { el.classList.remove('held'); setInput(key, false); };
  el.addEventListener('pointerdown', down);
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  el.addEventListener('pointerleave', up);
  el.addEventListener('lostpointercapture', up);
  el.addEventListener('contextmenu', (e) => e.preventDefault());
}
bindHold(canvas, 'heat'); bindHold($('#btn-heat'), 'heat');
bindHold($('#btn-left'), 'left'); bindHold($('#btn-right'), 'right');
document.addEventListener('keydown', (e) => {
  if (!state) return;
  const tag = e.target && e.target.tagName ? String(e.target.tagName).toUpperCase() : '';
  if (tag === 'SELECT' || tag === 'INPUT') return;
  const k = e.key || '';
  if (k === ' ' || k === 'Spacebar' || k === 'ArrowUp' || k === 'w' || k === 'W') { e.preventDefault(); state.input.heat = true; }
  else if (k === 'ArrowLeft' || k === 'a' || k === 'A') { e.preventDefault(); state.input.left = true; }
  else if (k === 'ArrowRight' || k === 'd' || k === 'D') { e.preventDefault(); state.input.right = true; }
});
document.addEventListener('keyup', (e) => {
  if (!state) return;
  const k = e.key || '';
  if (k === ' ' || k === 'Spacebar' || k === 'ArrowUp' || k === 'w' || k === 'W') state.input.heat = false;
  else if (k === 'ArrowLeft' || k === 'a' || k === 'A') state.input.left = false;
  else if (k === 'ArrowRight' || k === 'd' || k === 'D') state.input.right = false;
});
window.addEventListener('blur', () => {
  if (!state) return;
  state.input.heat = false; state.input.left = false; state.input.right = false;
});
initGameFrame({
  title: 'Balloon Voyage', emoji: '☁️',
  difficulties: [{ value: 'easy', label: 'Easy' }, { value: 'medium', label: 'Medium' }, { value: 'hard', label: 'Hard' }],
  defaultDifficulty: 'easy', onDifficulty: (d) => init(d), onRestart: () => init(state ? state.diff : 'easy')
});
init('easy');
