'use strict';

let state = null;
const canvas = $('#canvas');
const ctx = canvas.getContext('2d');
const W = 900, H = 560, MEADOW_TOP = H - 96, PI2 = Math.PI * 2;
const BEST_KEY = 'best-firefly-catch';
const HINT = 'Tap a glowing firefly to catch it — let 🐞 ladybugs pass!';
const GAME_FONT = '"Baloo 2", "Trebuchet MS", sans-serif';
const EMOJI = '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
canvas.width = W; canvas.height = H;
// More fireflies in the air, faster drifting, a shorter timer and a bigger goal as it gets harder.
const DIFFS = {
  easy: { time: 60, goal: 15, fireflies: 10, speed: 26, wobble: 16, goldenEvery: 10, ladyEvery: 8, bugSpeed: 15 },
  medium: { time: 52, goal: 18, fireflies: 11, speed: 33, wobble: 20, goldenEvery: 8, ladyEvery: 6.5, bugSpeed: 19 },
  hard: { time: 45, goal: 20, fireflies: 11, speed: 42, wobble: 24, goldenEvery: 6.5, ladyEvery: 5, bugSpeed: 23 }
};
let generation = 0, rafId = 0, hudKey = '';
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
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
function syncHud() {
  const s = state, secs = Math.max(0, Math.ceil(s.timeLeft - 1e-4));
  const key = secs + '|' + s.caught + '|' + s.score + '|' + s.best;
  if (key === hudKey) return;
  hudKey = key;
  $('#time').textContent = secs + 's';
  $('#jar').textContent = s.caught + ' / ' + s.goal;
  $('#score').textContent = String(s.score);
  $('#best').textContent = s.best > 0 ? String(s.best) : '—';
  $('#time').classList.toggle('low', secs <= 10);
}
function refreshMessage() {
  const s = state;
  const text = s.bannerLife > 0 ? s.banner : HINT;
  if (s.bannerShown === text) return;
  s.bannerShown = text;
  $('#message').textContent = text;
}
function sayBanner(text) {
  if (!state) return;
  state.banner = text;
  state.bannerLife = 1.9;
  refreshMessage();
}
function spawnFirefly(golden) {
  const s = state, cfg = s.cfg;
  const f = {
    kind: golden ? 'golden' : 'fly', x: 70 + Math.random() * (W - 140), y: H + 28 + Math.random() * 26,
    vx: (Math.random() - 0.5) * 28, vy: -cfg.speed * (0.72 + Math.random() * 0.56) * (golden ? 1.2 : 1),
    phase: Math.random() * 6.283, wob: 0.7 + Math.random() * 0.7, amp: cfg.wobble * (0.6 + Math.random() * 0.8),
    r: golden ? 20 : 13 + Math.random() * 3, age: 0
  };
  s.flies.push(f);
  return f;
}
function spawnLadybug() {
  const s = state;
  s.bugs.push({
    x: 90 + Math.random() * (W - 180), y: H + 30 + Math.random() * 20,
    vx: (Math.random() - 0.5) * 24, vy: -s.cfg.bugSpeed * (0.8 + Math.random() * 0.4),
    phase: Math.random() * 6.283, wob: 0.5 + Math.random() * 0.5, amp: s.cfg.wobble * 0.55, r: 19, age: 0
  });
}
function rr(x, y, w, h, r) {
  const q = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath(); ctx.moveTo(x + q, y);
  ctx.arcTo(x + w, y, x + w, y + h, q); ctx.arcTo(x + w, y + h, x, y + h, q);
  ctx.arcTo(x, y + h, x, y, q); ctx.arcTo(x, y, x + w, y, q); ctx.closePath();
}
function dot(x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, PI2); ctx.fill(); }
function init(diff) {
  clearTimers();
  const d = DIFFS[diff] ? diff : 'easy';
  const cfg = DIFFS[d];
  hideModal();
  $('#goal-text').textContent = String(cfg.goal);
  $('#time-text').textContent = String(cfg.time);
  state = {
    diff: d, cfg, t: 0, last: 0, timeLeft: cfg.time, caught: 0, goal: cfg.goal,
    score: 0, best: readBest(), escaped: 0, misses: 0,
    flies: [], bugs: [], sparks: [], floats: [], rings: [],
    spawnIn: 0.2, goldenIn: cfg.goldenEvery * 0.55, ladyIn: cfg.ladyEvery * 0.6,
    banner: '', bannerLife: 0, bannerShown: '', over: false, won: false
  };
  hudKey = '';
  // A few early fireflies so the meadow is already glowing at boot.
  for (let i = 0; i < 4; i++) {
    const f = spawnFirefly(false);
    f.x = 110 + i * ((W - 220) / 3) + (Math.random() - 0.5) * 60;
    f.y = 130 + i * 78 + Math.random() * 30;
    f.vy = -cfg.speed * 0.4;
    f.age = 3;
  }
  syncHud();
  refreshMessage();
  draw();
  schedule();
}
function update(dt) {
  const s = state;
  if (!s || s.over || dt <= 0) return;
  const cfg = s.cfg;
  s.t += dt;
  s.timeLeft = Math.max(0, s.timeLeft - dt);
  s.bannerLife = Math.max(0, s.bannerLife - dt);
  s.spawnIn -= dt;
  if (s.spawnIn <= 0) {
    s.spawnIn = 0.45;
    let plain = 0;
    for (const f of s.flies) if (f.kind === 'fly') plain++;
    if (plain < cfg.fireflies) spawnFirefly(false);
  }
  s.goldenIn -= dt;
  if (s.goldenIn <= 0) {
    s.goldenIn = cfg.goldenEvery;
    if (!s.flies.some((f) => f.kind === 'golden')) spawnFirefly(true);
  }
  s.ladyIn -= dt;
  if (s.ladyIn <= 0) {
    s.ladyIn = cfg.ladyEvery;
    if (s.bugs.length < 2) spawnLadybug();
  }
  for (const f of s.flies) {
    f.age += dt;
    f.x += (f.vx + Math.cos(s.t * f.wob * 2.2 + f.phase) * f.amp) * dt;
    f.y += (f.vy + Math.sin(s.t * f.wob * 1.7 + f.phase) * f.amp * 0.6) * dt;
    f.vx += (Math.random() - 0.5) * 26 * dt;
    if (f.x < 40) f.vx += 40 * dt;
    if (f.x > W - 40) f.vx -= 40 * dt;
    f.vx = clamp(f.vx, -54, 54);
  }
  const fliesBefore = s.flies.length;
  s.flies = s.flies.filter((f) => f.y > -30 && f.x > -70 && f.x < W + 70);
  s.escaped += fliesBefore - s.flies.length;
  for (const b of s.bugs) {
    b.age += dt;
    b.x += (b.vx + Math.cos(s.t * b.wob * 1.6 + b.phase) * b.amp) * dt;
    b.y += b.vy * dt;
    b.vx += (Math.random() - 0.5) * 20 * dt;
    if (b.x < 44) b.vx += 30 * dt;
    if (b.x > W - 44) b.vx -= 30 * dt;
    b.vx = clamp(b.vx, -40, 40);
  }
  s.bugs = s.bugs.filter((b) => b.y > -40);
  s.rings = s.rings.filter((r) => { r.life -= dt; return r.life > 0; });
  for (const p of s.sparks) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 60 * dt; }
  s.sparks = s.sparks.filter((p) => p.life > 0);
  for (const f of s.floats) { f.life -= dt; f.y -= 34 * dt; }
  s.floats = s.floats.filter((f) => f.life > 0);
  refreshMessage();
  syncHud();
  if (s.timeLeft <= 0) finish(false);
}
function tapAt(x, y) {
  const s = state;
  if (!s || s.over) return;
  let best = null, bestKind = '', bestD = Infinity;
  for (const b of s.bugs) {
    const d = (b.x - x) * (b.x - x) + (b.y - y) * (b.y - y);
    if (d < 44 * 44 && d < bestD) { best = b; bestKind = 'bug'; bestD = d; }
  }
  for (const f of s.flies) {
    const dx = f.x - x, dy = f.y - y, d = dx * dx + dy * dy;
    const reach = f.kind === 'golden' ? 54 : 46;
    if (d < reach * reach && d < bestD) { best = f; bestKind = 'fly'; bestD = d; }
  }
  if (!best) {
    s.misses++;
    s.rings.push({ x, y, r: 10, life: 0.32, max: 0.32, color: 'rgba(255, 255, 255, 0.35)' });
    return;
  }
  if (bestKind === 'bug') {
    // Shoo the ladybug away: a small score penalty, never a lost heart or lost time.
    s.bugs = s.bugs.filter((b) => b !== best);
    s.score = Math.max(0, s.score - 15);
    s.floats.push({ x: best.x, y: best.y - 18, text: 'Oops! −15', color: '#ff9b8a', life: 1.15, max: 1.15, size: 28 });
    s.rings.push({ x: best.x, y: best.y, r: best.r, life: 0.45, max: 0.45, color: 'rgba(255, 120, 120, 0.85)' });
    sayBanner('🐞 Ladybugs are friends — let them pass!');
    syncHud();
    return;
  }
  s.flies = s.flies.filter((f) => f !== best);
  const golden = best.kind === 'golden';
  const gain = golden ? 30 : 10;
  s.caught++;
  s.score += gain;
  if (s.score > s.best) { s.best = s.score; writeBest(s.best); }
  s.floats.push({
    x: best.x, y: best.y - 18, text: (golden ? '✨ +' : '+') + gain,
    color: golden ? '#ffe066' : '#f4ffb0', life: golden ? 1.15 : 0.95, max: golden ? 1.15 : 0.95, size: golden ? 36 : 26
  });
  s.rings.push({
    x: best.x, y: best.y, r: best.r + 4, life: 0.5, max: 0.5,
    color: golden ? 'rgba(255, 214, 90, 0.9)' : 'rgba(220, 255, 170, 0.8)'
  });
  const bits = golden ? 16 : 8;
  for (let i = 0; i < bits; i++) {
    const a = Math.random() * PI2, sp = 40 + Math.random() * (golden ? 150 : 90);
    s.sparks.push({
      x: best.x, y: best.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 20,
      life: 0.5 + Math.random() * 0.4, max: 0.9, color: golden ? '#ffd84d' : '#e9ff9b', size: 2 + Math.random() * 2.5
    });
  }
  if (golden) sayBanner('✨ Golden firefly! That is a 30-point bonus!');
  syncHud();
  if (s.caught >= s.goal) finish(true);
}
function finish(win) {
  const s = state, cfg = s.cfg;
  if (s.over) return;
  s.over = true; s.won = win;
  clearTimers();
  syncHud();
  draw();
  const left = Math.max(0, Math.ceil(s.timeLeft - 1e-4));
  const pts = s.score + ' point' + (s.score === 1 ? '' : 's');
  if (win) {
    if (typeof burstConfetti === 'function') burstConfetti();
    const spare = left > 0 ? ' with ' + left + ' second' + (left === 1 ? '' : 's') + ' to spare' : ' right on time';
    const drift = s.escaped > 0 ? ' ' + s.escaped + ' drifted away.' : '';
    showModal('✨ Meadow Glow!',
      'You caught ' + s.caught + ' fireflies' + spare + ' and scored ' + pts + '!' + drift + ' Gentle hands!',
      'Play Again', () => init(s.diff));
  } else {
    showModal('🌙 The Meadow Sleeps',
      'You caught ' + s.caught + ' of ' + cfg.goal + ' fireflies and scored ' + pts +
      '. So close! The fireflies will be back tomorrow — give it another gentle try.',
      'Try Again', () => init(s.diff));
  }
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
function drawSoftGlow(x, y, r, inner, mid) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, Math.max(1, r));
  g.addColorStop(0, inner); g.addColorStop(0.38, mid); g.addColorStop(1, 'rgba(160, 255, 90, 0)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(x, y, Math.max(1, r), 0, PI2); ctx.fill();
}
function drawFirefly(f) {
  const s = state, golden = f.kind === 'golden';
  const pulse = 0.8 + 0.2 * Math.sin(s.t * 4.2 + f.phase);
  const glowR = f.r * (golden ? 3.4 : 2.9) * pulse;
  if (golden) drawSoftGlow(f.x, f.y, glowR, 'rgba(255, 240, 150, 0.95)', 'rgba(255, 205, 70, 0.55)');
  else drawSoftGlow(f.x, f.y, glowR, 'rgba(240, 255, 170, 0.95)', 'rgba(190, 255, 110, 0.5)');
  const flap = 0.5 + 0.5 * Math.sin(s.t * 14 + f.phase);
  ctx.fillStyle = 'rgba(220, 240, 255, 0.5)';
  ctx.beginPath(); ctx.ellipse(f.x - f.r * 0.5, f.y - f.r * 0.55, f.r * 0.6, f.r * 0.3, -0.6 - flap * 0.3, 0, PI2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(f.x + f.r * 0.5, f.y - f.r * 0.55, f.r * 0.6, f.r * 0.3, 0.6 + flap * 0.3, 0, PI2); ctx.fill();
  ctx.fillStyle = golden ? '#ffe680' : '#f4ffb0'; dot(f.x, f.y, f.r);
  ctx.fillStyle = golden ? '#c58c12' : '#7b9c2e'; dot(f.x, f.y + f.r * 0.25, f.r * 0.5);
  ctx.strokeStyle = golden ? '#fff0a8' : '#d8ffa0'; ctx.lineWidth = 1.6; ctx.beginPath();
  ctx.moveTo(f.x - 3, f.y - f.r + 1); ctx.lineTo(f.x - 6, f.y - f.r - 6);
  ctx.moveTo(f.x + 3, f.y - f.r + 1); ctx.lineTo(f.x + 6, f.y - f.r - 6); ctx.stroke();
  if (golden) {
    ctx.strokeStyle = 'rgba(255, 224, 102, 0.9)'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(f.x, f.y, f.r + 9 + Math.sin(s.t * 5) * 2, 0, PI2); ctx.stroke();
    const tw = 4 + 2 * Math.sin(s.t * 7 + f.phase);
    ctx.fillStyle = 'rgba(255, 245, 190, 0.95)';
    ctx.fillRect(f.x - tw, f.y + f.r + 14, tw * 2, 1.8);
    ctx.fillRect(f.x - 0.9, f.y + f.r + 13.1 - tw, 1.8, tw * 2);
  }
}
function drawLadybug(b) {
  ctx.fillStyle = 'rgba(255, 220, 220, 0.14)'; dot(b.x, b.y, b.r + 9);
  ctx.strokeStyle = '#1a1010'; ctx.lineWidth = 2.5; ctx.beginPath();
  for (let i = -1; i <= 1; i++) {
    ctx.moveTo(b.x - 8, b.y + i * 6); ctx.lineTo(b.x - b.r - 4, b.y + i * 7 - 2);
    ctx.moveTo(b.x + 8, b.y + i * 6); ctx.lineTo(b.x + b.r + 4, b.y + i * 7 - 2);
  }
  ctx.stroke();
  ctx.fillStyle = '#e63946';
  ctx.beginPath(); ctx.ellipse(b.x, b.y + 2, b.r, b.r * 0.86, 0, 0, PI2); ctx.fill();
  ctx.fillStyle = '#1c1414'; dot(b.x, b.y - b.r * 0.72, b.r * 0.46);
  ctx.strokeStyle = '#1c1414'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(b.x, b.y - b.r * 0.26); ctx.lineTo(b.x, b.y + b.r * 0.88); ctx.stroke();
  ctx.fillStyle = '#1c1414'; ctx.beginPath();
  ctx.arc(b.x - b.r * 0.45, b.y + b.r * 0.1, b.r * 0.2, 0, PI2); ctx.arc(b.x + b.r * 0.45, b.y + b.r * 0.1, b.r * 0.2, 0, PI2);
  ctx.arc(b.x - b.r * 0.32, b.y + b.r * 0.5, b.r * 0.16, 0, PI2); ctx.arc(b.x + b.r * 0.32, b.y + b.r * 0.5, b.r * 0.16, 0, PI2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(b.x - 4, b.y - b.r * 1.1); ctx.lineTo(b.x - 9, b.y - b.r * 1.45);
  ctx.moveTo(b.x + 4, b.y - b.r * 1.1); ctx.lineTo(b.x + 9, b.y - b.r * 1.45); ctx.stroke();
}
function drawJar() {
  const s = state, jx = W / 2 - 34, jy = H - 84;
  ctx.fillStyle = 'rgba(200, 235, 255, 0.16)'; rr(jx, jy, 68, 64, 10); ctx.fill();
  ctx.strokeStyle = 'rgba(210, 240, 255, 0.6)'; ctx.lineWidth = 3; rr(jx, jy, 68, 64, 10); ctx.stroke();
  ctx.fillStyle = '#c79a5c'; rr(jx - 5, jy - 11, 78, 13, 4); ctx.fill();
  const filled = Math.min(12, Math.round((s.caught / s.goal) * 12));
  for (let i = 0; i < filled; i++) {
    const gx = jx + 12 + (i % 4) * 15, gy = jy + 48 - Math.floor(i / 4) * 13 + Math.sin(s.t * 3 + i) * 2;
    const g = ctx.createRadialGradient(gx, gy, 0, gx, gy, 10);
    g.addColorStop(0, 'rgba(245, 255, 170, 0.95)'); g.addColorStop(1, 'rgba(220, 255, 110, 0)');
    ctx.fillStyle = g; dot(gx, gy, 10);
  }
  ctx.font = '800 16px ' + GAME_FONT; ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(s.caught + ' / ' + s.goal, W / 2, H - 8);
}
function draw() {
  const s = state;
  if (!s) return;
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#0b1636'); sky.addColorStop(0.55, '#1b3157'); sky.addColorStop(1, '#2f4f63');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 46; i++) {
    const x = (i * 197 + 61) % W, y = 18 + ((i * 89 + 37) % 300);
    ctx.globalAlpha = Math.max(0.15, 0.45 + 0.4 * Math.sin(s.t * 1.6 + i * 1.3));
    ctx.fillStyle = i % 5 === 0 ? '#ffe9a8' : '#ffffff';
    dot(x, y, i % 7 === 0 ? 2.2 : 1.4);
  }
  ctx.globalAlpha = 1;
  const mg = ctx.createRadialGradient(748, 96, 20, 748, 96, 130);
  mg.addColorStop(0, 'rgba(255, 246, 200, 0.35)'); mg.addColorStop(1, 'rgba(255, 246, 200, 0)');
  ctx.fillStyle = mg; dot(748, 96, 130);
  ctx.fillStyle = '#fff4c9'; dot(748, 96, 44);
  ctx.fillStyle = 'rgba(226, 205, 150, 0.55)'; dot(735, 86, 9); dot(764, 108, 7); dot(752, 78, 4);
  ctx.fillStyle = '#162b40';
  ctx.beginPath(); ctx.moveTo(0, MEADOW_TOP + 10);
  ctx.quadraticCurveTo(170, MEADOW_TOP - 90, 360, MEADOW_TOP - 6);
  ctx.quadraticCurveTo(560, MEADOW_TOP - 110, 760, MEADOW_TOP - 14);
  ctx.quadraticCurveTo(840, MEADOW_TOP - 50, W, MEADOW_TOP - 6);
  ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.closePath(); ctx.fill();
  const grass = ctx.createLinearGradient(0, MEADOW_TOP, 0, H);
  grass.addColorStop(0, '#2f5d45'); grass.addColorStop(1, '#17362a');
  ctx.fillStyle = grass; ctx.fillRect(0, MEADOW_TOP, W, H - MEADOW_TOP);
  ctx.strokeStyle = 'rgba(120, 200, 140, 0.35)'; ctx.lineWidth = 2; ctx.beginPath();
  for (let i = 0; i < 34; i++) {
    const gx = (i * 64 + 20) % W, sway = Math.sin(s.t * 1.4 + i) * 4;
    ctx.moveTo(gx, MEADOW_TOP + 14 + (i % 3) * 12);
    ctx.quadraticCurveTo(gx + sway, MEADOW_TOP - 8, gx + sway + 6, MEADOW_TOP - 18);
  }
  ctx.stroke();
  ctx.fillStyle = '#122a22';
  ctx.beginPath(); ctx.ellipse(160, MEADOW_TOP + 46, 86, 22, 0, 0, PI2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(790, MEADOW_TOP + 62, 60, 18, 0, 0, PI2); ctx.fill();
  drawJar();
  for (const f of s.flies) drawFirefly(f);
  for (const b of s.bugs) drawLadybug(b);
  for (const r of s.rings) {
    const k = Math.max(0, r.life / r.max);
    ctx.globalAlpha = k; ctx.strokeStyle = r.color; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(r.x, r.y, r.r + (1 - k) * 26, 0, PI2); ctx.stroke();
  }
  for (const p of s.sparks) {
    const k = Math.max(0, p.life / p.max);
    ctx.globalAlpha = Math.min(1, k * 1.4); ctx.fillStyle = p.color;
    dot(p.x, p.y, Math.max(0.4, p.size * k));
  }
  ctx.globalAlpha = 1;
  for (const f of s.floats) {
    ctx.globalAlpha = Math.min(1, (f.life / f.max) * 1.5);
    ctx.font = '800 ' + f.size + 'px ' + GAME_FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(8, 20, 36, 0.85)';
    ctx.strokeText(f.text, f.x, f.y);
    ctx.fillStyle = f.color; ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;
  if (!s.over && s.timeLeft <= 10) {
    ctx.fillStyle = 'rgba(255, 180, 120, ' + (0.07 + 0.05 * Math.sin(s.t * 8)).toFixed(3) + ')';
    ctx.fillRect(0, 0, W, H);
  }
}
function canvasPoint(e) {
  const rect = canvas.getBoundingClientRect();
  const sx = rect.width ? W / rect.width : 1;
  const sy = rect.height ? H / rect.height : 1;
  return { x: (e.clientX - rect.left) * sx, y: (e.clientY - rect.top) * sy };
}
canvas.addEventListener('pointerdown', (e) => {
  if (e && e.preventDefault) e.preventDefault();
  const p = canvasPoint(e);
  tapAt(p.x, p.y);
});
initGameFrame({
  title: 'Firefly Catch', emoji: '✨',
  difficulties: [{ value: 'easy', label: 'Easy' }, { value: 'medium', label: 'Medium' }, { value: 'hard', label: 'Hard' }],
  defaultDifficulty: 'easy',
  onDifficulty: (d) => init(d),
  onRestart: () => init(state ? state.diff : 'easy')
});
init('easy');
