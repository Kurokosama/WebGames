'use strict';

let state = null;

/* ================================================================
   Tightrope Walk — keep the balance knob in the green while the
   wire carries you across, then meet the next performer on a
   breezier wire. Score = crossings + style points earned in the green.
   ================================================================ */
const BEST_KEY = 'best-tightrope', W = 900, H = 520, ROPE_X0 = 118, ROPE_X1 = 782, ROPE_Y = 288; const FONT = '"Baloo 2", "Trebuchet MS", "Segoe UI", sans-serif';
// walk = calm seconds for one crossing at performer 1 (gets a little shorter each level).
const DIFFS = {
  easy:   { walk: 26, zone: 0.55, control: 2.8,  gravity: 0.55, damping: 2.2, wind: 0.45, gust: 0.95, gapMin: 4.2, gapMax: 6.2, gustDur: 1.0, grace: 2.0,  style: 8 },
  medium: { walk: 23, zone: 0.45, control: 2.45, gravity: 0.90, damping: 1.8, wind: 0.48, gust: 1.45, gapMin: 2.6, gapMax: 3.9, gustDur: 1.2, grace: 1.5,  style: 10 },
  hard:   { walk: 21, zone: 0.40, control: 2.3,  gravity: 1.0,  damping: 1.7, wind: 0.50, gust: 1.6,  gapMin: 2.2, gapMax: 3.4, gustDur: 1.3, grace: 1.25, style: 12 }
}; const CONFETTI_COLORS = ['#ff7e67', '#ffd166', '#4cc9f0', '#8be0c4', '#f47ba1', '#fff4cf']; let canvasEl = null, ctx = null, rafId = 0, generation = 0;

/* ---------------- timers: one tracked rAF loop ---------------- */
function stopLoop() { if (rafId) cancelAnimationFrame(rafId); rafId = 0; }
function clearTimers() { stopLoop(); }
function startLoop() {
  stopLoop(); if (!state || !ctx) return; const gen = state.gen; let last = 0; const step = (ts) => {
    if (!state || state.gen !== gen) return; const now = typeof ts === 'number' && Number.isFinite(ts) ? ts : last + 16; const dt = last ? Math.min(0.05, Math.max(0, (now - last) / 1000)) : 0.016;
    last = now; update(dt); draw(); const live = state && state.gen === gen && (state.phase === 'play' || state.phase === 'falling' || state.phase === 'crossing');
    rafId = live ? requestAnimationFrame(step) : 0;
  }; rafId = requestAnimationFrame(step);
}

/* ---------------- storage / setup / HUD ---------------- */
function readBest() {
  try { const n = parseInt(localStorage.getItem(BEST_KEY), 10); return Number.isFinite(n) && n > 0 ? n : 0; } catch (e) { return 0; }
}
function saveBest(value) { try { localStorage.setItem(BEST_KEY, String(value)); } catch (e) { /* storage unavailable */ } }

function setupCanvas() {
  canvasEl = document.getElementById('canvas'); ctx = canvasEl ? canvasEl.getContext('2d') : null; if (canvasEl) { canvasEl.width = W; canvasEl.height = H; }
}
function setText(id, value) { const el = document.getElementById(id); if (el) el.textContent = String(value); }
function syncHud() {
  const S = state; if (!S) return; setText('hearts', '❤️'.repeat(S.hearts) + '🤍'.repeat(Math.max(0, S.maxHearts - S.hearts)));
  setText('crossings', S.crossings); setText('score', S.score); setText('best', S.best); setText('performer', S.level);
}
function clearHeld() {
  ['btn-left', 'btn-right'].forEach((id) => { const el = document.getElementById(id); if (el) el.classList.remove('held'); });
}
function walkTime() { return state.cfg.walk * Math.max(0.72, Math.pow(0.96, state.level - 1)); }

/* ---------------- lifecycle ---------------- */
function init(diff, autoStart) {
  clearTimers(); generation += 1; const gen = generation; const key = DIFFS[diff] ? diff : 'easy', c = DIFFS[key]; const stars = [], audience = [];
  for (let i = 0; i < 48; i++) stars.push({ x: Math.random() * W, y: Math.random() * 250, r: 0.8 + Math.random() * 1.6, ph: Math.random() * 6.283 });
  for (let i = 0; i < 26; i++) audience.push({ x: 132 + i * 25.4, r: 9 + (i % 4) * 2, row: i % 2 }); state = {
    gen, diff: key, cfg: c, phase: 'ready', level: 1, progress: 0, bal: 0, vel: 0,
    t: 0, wind: 0, gust: 0, gustSign: 1, gustLeft: 0, gustAge: 0, gustWait: 3.4, calm: 0, safeCalm: false,
    wobble: 0, hearts: 3, maxHearts: 3, crossings: 0, styleAcc: 0, score: 0, best: readBest(),
    fallT: 0, fallDir: 1, crossT: 0, banner: null, streakWait: 0,
    keys: { left: false, right: false }, streaks: [], confetti: [], stars, audience
  }; setupCanvas(); hideModal(); clearHeld(); syncHud(); draw(); if (autoStart) {
    beginWalk(gen);
  } else {
    showModal('🎪 Tightrope Walk', 'The wire walks you across by itself. Tap ← and → (or A and D, or hold the big buttons) to keep the balance knob inside the green zone. Gusts get stronger as you go — and every new performer meets a breezier wire!', 'Start Walking', () => beginWalk(gen));
  }
}
function beginWalk(gen) {
  if (!state || state.gen !== gen || state.phase !== 'ready') return; const S = state; S.phase = 'play'; S.t = 0; S.calm = 1.5; S.safeCalm = false; S.gustWait = 3.4;
  S.banner = { text: 'Performer ' + S.level + ' — steady in the green!', t: 2.2 }; hideModal(); draw(); startLoop();
}
function beginFall() {
  const S = state; if (!S || S.phase !== 'play') return; S.phase = 'falling'; S.fallT = 0; S.fallDir = S.bal >= 0 ? 1 : -1; S.hearts = Math.max(0, S.hearts - 1);
  S.wobble = 0; S.gust = 0; S.gustLeft = 0; S.wind = 0; S.keys.left = false; S.keys.right = false; clearHeld(); syncHud();
}
function afterFall() {
  const S = state; if (!S) return; if (S.hearts > 0) {
    S.phase = 'play'; S.bal = 0; S.vel = 0; S.wobble = 0; S.fallT = 0; S.calm = 1.7; S.safeCalm = true; S.gustWait = Math.max(S.gustWait, 3.0); S.gustLeft = 0; S.gust = 0; S.wind = 0;
    S.banner = { text: 'Phew! Back on the wire — take a breath.', t: 2.2 };
  } else {
    S.phase = 'over'; stopLoop(); draw();
    showModal('🎪 Take a Bow!', 'You wobbled off the wire, but what a show! Crossings: ' + S.crossings + ' · Score: ' + S.score + ' · Best: ' + S.best + '. Give it another go — you can do it!', 'Try Again', () => init(S.diff, true));
  }
}
function onCross() {
  const S = state; S.phase = 'crossing'; S.crossT = 0; S.crossings += 1; S.keys.left = false; S.keys.right = false; clearHeld(); S.wind = 0; S.gust = 0; S.gustLeft = 0; S.wobble = 0;
  S.score = S.crossings * 100 + Math.floor(S.styleAcc); if (S.score > S.best) { S.best = S.score; saveBest(S.best); }
  syncHud(); const end = ropePoint(1); for (let i = 0; i < 36; i++) {
    S.confetti.push({
      x: end.x - 24 + Math.random() * 30, y: end.y - 120 - Math.random() * 30,
      vx: -90 + Math.random() * 220, vy: -300 + Math.random() * 230,
      rot: Math.random() * 6.28, vr: -8 + Math.random() * 16, w: 6 + Math.random() * 6, h: 4 + Math.random() * 5,
      life: 1.7, color: CONFETTI_COLORS[i % CONFETTI_COLORS.length]
    });
  }
}
function openCrossModal() {
  const S = state; if (!S || S.phase !== 'crossing') return; S.phase = 'modal'; stopLoop(); burstConfetti();
  showModal('🎪 Crossing Complete!', 'Performer ' + S.level + ' made it across! +100 crossing bonus. Score: ' + S.score + ' · Best: ' + S.best + '. Next up: Performer ' + (S.level + 1) + ' — the wire walks a little faster and the gusts blow a little harder!', 'Next Performer →', () => nextPerformer(S.gen));
}
function nextPerformer(gen) {
  if (!state || state.gen !== gen) return; const S = state; S.level += 1; S.progress = 0; S.bal = 0; S.vel = 0; S.wobble = 0; S.fallT = 0; S.crossT = 0;
  S.hearts = S.maxHearts; S.calm = 1.4; S.safeCalm = false; S.gustWait = 3.0; S.gustLeft = 0; S.gust = 0; S.wind = 0; S.keys.left = false; S.keys.right = false; S.streaks = []; S.confetti = [];
  S.phase = 'play'; S.banner = { text: 'Performer ' + S.level + ' — a breezier wire!', t: 2.4 }; hideModal(); clearHeld(); syncHud(); startLoop();
}

/* ---------------- simulation ---------------- */
function update(dt) {
  const S = state; if (!S) return; S.t += dt; updateFx(dt); if (S.phase === 'falling') { S.fallT += dt; if (S.fallT >= 1.05) afterFall(); return; }
  if (S.phase === 'crossing') { S.crossT += dt; if (S.crossT >= 1.0) openCrossModal(); return; }
  if (S.phase !== 'play') return;

  const c = S.cfg; S.progress += dt / walkTime(); if (S.progress >= 1) { S.progress = 1; onCross(); return; }

  // Wind: gentle breezes all the time, real gusts that grow with the performer number.
  const forceMult = Math.min(1.3, 1 + 0.08 * (S.level - 1)); const gapMult = Math.max(0.65, Math.pow(0.94, S.level - 1)); S.gustWait -= dt; if (S.gustLeft > 0) {
    S.gustAge += dt; S.gustLeft -= dt; const env = Math.max(0, Math.min(1, S.gustAge / 0.25, S.gustLeft / 0.3)); S.gust = S.gustSign * c.gust * forceMult * env;
    if (S.gustLeft <= 0) { S.gustLeft = 0; S.gust = 0; }
  } else {
    S.gust = 0; if (S.gustWait <= 0 && S.calm <= 0) {
      S.gustSign = Math.random() < 0.5 ? -1 : 1; S.gustAge = 0; S.gustLeft = c.gustDur; S.gustWait = (c.gapMin + Math.random() * (c.gapMax - c.gapMin)) * gapMult + c.gustDur;
    }
  }
  if (S.calm > 0) S.calm = Math.max(0, S.calm - dt); const breeze = Math.sin((S.t - 1.5) * 0.5) * c.wind; S.wind = S.calm > 0 ? 0 : S.gust + breeze;

  // During the invulnerable "calm" window after a fall the walker cannot tip or fall.
  if (S.calm > 0 && S.safeCalm) {
    S.bal = 0; S.vel = 0; S.wobble = 0;
  } else {
    // Balance physics: input + unstable tilt + wind, then damping.
    const input = (S.keys.right ? 1 : 0) - (S.keys.left ? 1 : 0); const acc = input * c.control + S.bal * c.gravity + S.wind; S.vel += acc * dt; S.vel *= Math.exp(-c.damping * dt); S.bal += S.vel * dt;
    if (S.bal > 1.15) S.bal = 1.15; else if (S.bal < -1.15) S.bal = -1.15;

    // Green zone = style points; outside = wobble warning.
    if (Math.abs(S.bal) <= c.zone) { S.wobble = 0; S.styleAcc += c.style * dt; } else { S.wobble += dt; }
    const score = S.crossings * 100 + Math.floor(S.styleAcc); if (score !== S.score) {
      S.score = score; if (score > S.best) { S.best = score; saveBest(score); }
      syncHud();
    }
    if (Math.abs(S.bal) >= 1 || S.wobble >= c.grace) beginFall();
  }
}

function updateFx(dt) {
  const S = state; if (S.banner) { S.banner.t -= dt; if (S.banner.t <= 0) S.banner = null; }
  for (let i = S.streaks.length - 1; i >= 0; i--) {
    const w = S.streaks[i]; w.x += w.vx * dt; w.life -= dt; if (w.life <= 0 || w.x < -200 || w.x > W + 200) S.streaks.splice(i, 1);
  }
  for (let i = S.confetti.length - 1; i >= 0; i--) {
    const p = S.confetti[i]; p.vy += 420 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt; p.life -= dt; if (p.life <= 0) S.confetti.splice(i, 1);
  }
  if (S.phase === 'play' && Math.abs(S.gust) > 0.3) {
    S.streakWait -= dt; if (S.streakWait <= 0) {
      S.streakWait = 0.06; const d = S.gust > 0 ? 1 : -1;
      S.streaks.push({ x: d > 0 ? -90 : W + 90, y: 70 + Math.random() * 380, len: 46 + Math.random() * 70, vx: d * (560 + Math.random() * 280), life: 0.95, a: 0.16 + Math.random() * 0.22 });
    }
  }
}

/* ---------------- drawing helpers ---------------- */
function circle(x, y, r, fill) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = fill; ctx.fill(); }
function ellipseAt(x, y, rx, ry, fill) { ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.fillStyle = fill; ctx.fill(); }
function rrect(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, Math.max(0, Math.min(r, w / 2, h / 2))); }
function fillRR(x, y, w, h, r, fill) { rrect(x, y, w, h, r); ctx.fillStyle = fill; ctx.fill(); }
function label(str, x, y, size, color, align, weight) {
  ctx.font = (weight || 800) + ' ' + size + 'px ' + FONT; ctx.textAlign = align || 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = color; ctx.fillText(str, x, y);
}
function outlined(str, x, y, size, color, outline) {
  ctx.font = '800 ' + size + 'px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(4, size / 6); ctx.strokeStyle = outline; ctx.strokeText(str, x, y); ctx.fillStyle = color; ctx.fillText(str, x, y);
}
function star(cx, cy, r, fill) {
  ctx.beginPath(); for (let i = 0; i < 10; i++) {
    const rad = i % 2 ? r * 0.45 : r, a = -Math.PI / 2 + (i * Math.PI) / 5; const px = cx + Math.cos(a) * rad, py = cy + Math.sin(a) * rad; if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
}
function heart(x, y, s, fill) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s / 16, s / 16); ctx.beginPath(); ctx.moveTo(0, 7); ctx.bezierCurveTo(-15, -3, -9, -16, 0, -8); ctx.bezierCurveTo(9, -16, 15, -3, 0, 7);
  ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); ctx.restore();
}
function ropePoint(p) { return { x: ROPE_X0 + (ROPE_X1 - ROPE_X0) * p, y: ROPE_Y + 92 * p * (1 - p) }; }

/* ---------------- scene ---------------- */
function drawBackdrop(S) {
  const g = ctx; const sky = g.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, '#120e30'); sky.addColorStop(0.4, '#33205e'); sky.addColorStop(0.72, '#7c3a72'); sky.addColorStop(1, '#2a1838');
  g.fillStyle = sky; g.fillRect(0, 0, W, H); for (let i = 0; i < S.stars.length; i++) {
    const st = S.stars[i]; g.globalAlpha = 0.3 + 0.5 * (0.5 + 0.5 * Math.sin(S.t * 2.1 + st.ph)); circle(st.x, st.y, st.r, '#fff4cf');
  }
  g.globalAlpha = 1; const halo = g.createRadialGradient(768, 84, 12, 768, 84, 120); halo.addColorStop(0, 'rgba(255, 236, 170, 0.5)'); halo.addColorStop(1, 'rgba(255, 236, 170, 0)');
  g.fillStyle = halo; g.fillRect(640, -40, 260, 260); circle(768, 84, 42, '#ffe9a8'); circle(754, 72, 9, 'rgba(219, 184, 104, 0.45)');
  circle(784, 98, 12, 'rgba(219, 184, 104, 0.45)'); circle(766, 106, 5, 'rgba(219, 184, 104, 0.45)');
}

function drawTent() {
  const g = ctx; const ax = 450, ay = 64, by = 356, half = 356, n = 12; for (let i = 0; i < n; i++) {
    const x1 = ax - half + (i * 2 * half) / n, x2 = x1 + (2 * half) / n; g.beginPath(); g.moveTo(ax, ay); g.lineTo(x1, by); g.lineTo(x2, by); g.closePath();
    g.fillStyle = i % 2 ? '#c4976b' : '#7d3566'; g.fill();
  }
  const shade = g.createLinearGradient(0, ay, 0, by); shade.addColorStop(0, 'rgba(20, 12, 46, 0.08)'); shade.addColorStop(1, 'rgba(20, 12, 46, 0.58)');
  g.fillStyle = shade; g.fillRect(ax - half, ay, 2 * half, by - ay);
  // string lights
  for (let side = -1; side <= 1; side += 2) {
    const ex = ax + side * 336, ey = 336, cyy = 438; g.strokeStyle = 'rgba(20, 12, 46, 0.55)'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(ax, ay + 22); g.quadraticCurveTo(ax + side * 120, cyy, ex, ey); g.stroke(); for (let i = 1; i <= 7; i++) {
      const t = i / 8, m = 1 - t; const x = m * m * ax + 2 * m * t * (ax + side * 120) + t * t * ex; const y = m * m * (ay + 22) + 2 * m * t * cyy + t * t * ey;
      circle(x, y, 7, 'rgba(255, 240, 180, 0.18)'); circle(x, y, 4.5, CONFETTI_COLORS[i % 5]);
    }
  }
  // scalloped valance
  g.fillStyle = '#5a2952'; g.fillRect(ax - half, by, 2 * half, 20); for (let i = 0; i < n; i++) {
    const cx = ax - half + (i + 0.5) * ((2 * half) / n); g.beginPath(); g.arc(cx, by + 20, half / n, 0, Math.PI); g.closePath(); g.fillStyle = i % 2 ? '#f0c27b' : '#e76b7d'; g.fill();
  }
  // wall, glowing doorway and curtains
  g.fillStyle = '#1a1134'; g.fillRect(92, 376, 716, 86); fillRR(402, 292, 96, 172, 44, '#2b1a4a'); const glow = g.createLinearGradient(0, 318, 0, 464);
  glow.addColorStop(0, 'rgba(255, 205, 120, 0.55)'); glow.addColorStop(1, 'rgba(255, 205, 120, 0)'); fillRR(412, 304, 76, 160, 36, glow); g.fillStyle = '#e76b7d';
  g.beginPath(); g.moveTo(402, 464); g.quadraticCurveTo(428, 396, 406, 300); g.lineTo(402, 292); g.closePath(); g.fill();
  g.beginPath(); g.moveTo(498, 464); g.quadraticCurveTo(472, 396, 494, 300); g.lineTo(498, 292); g.closePath(); g.fill();
  // pennant on the roof
  g.strokeStyle = '#f6e4b8'; g.lineWidth = 4; g.beginPath(); g.moveTo(ax, ay); g.lineTo(ax, ay - 34); g.stroke();
  g.fillStyle = '#ffd166'; g.beginPath(); g.moveTo(ax, ay - 34); g.lineTo(ax + 44, ay - 23); g.lineTo(ax, ay - 12); g.closePath(); g.fill();
}

function drawAudience(S) {
  const g = ctx; for (let i = 0; i < S.audience.length; i++) {
    const a = S.audience[i], y = 430 + a.row * 20; g.fillStyle = 'rgba(12, 8, 28, 0.92)'; g.beginPath(); g.arc(a.x, y, a.r, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.ellipse(a.x, y + a.r + 18, a.r * 1.6, a.r * 1.2, 0, 0, Math.PI * 2); g.fill(); if (i % 4 === 0) circle(a.x + a.r + 6, y - a.r - 4, 3.4, i % 8 === 0 ? '#ffd166' : '#4cc9f0');
  }
}

function drawFloor() {
  const g = ctx; const fl = g.createLinearGradient(0, 458, 0, H); fl.addColorStop(0, '#392250'); fl.addColorStop(1, '#160e29'); g.fillStyle = fl; g.fillRect(0, 458, W, H - 458);
  g.beginPath(); g.ellipse(450, 500, 420, 36, 0, 0, Math.PI * 2); g.fillStyle = 'rgba(240, 190, 120, 0.16)'; g.fill(); g.strokeStyle = 'rgba(246, 196, 83, 0.25)'; g.lineWidth = 3;
  g.beginPath(); g.ellipse(450, 500, 420, 36, 0, 0, Math.PI * 2); g.stroke();
}

function drawRope() {
  const g = ctx; const trace = () => { g.beginPath(); g.moveTo(ROPE_X0, ROPE_Y); g.quadraticCurveTo(450, ROPE_Y + 46, ROPE_X1, ROPE_Y); }; g.lineCap = 'round';
  g.save(); g.translate(0, 5); g.strokeStyle = 'rgba(0, 0, 0, 0.35)'; g.lineWidth = 7; trace(); g.stroke(); g.restore(); g.strokeStyle = '#f6e4b8'; g.lineWidth = 5; trace(); g.stroke();
  g.strokeStyle = 'rgba(255, 255, 255, 0.55)'; g.lineWidth = 1.5; trace(); g.stroke();
}

function drawTowers() {
  const g = ctx; for (let side = 0; side < 2; side++) {
    const tx = side === 0 ? 82 : 786, pw = 32; for (let i = 0; i < 6; i++) { g.fillStyle = i % 2 ? '#f3dfbd' : '#e7657a'; g.fillRect(tx, 290 + i * 29, pw, 29); }
    g.fillStyle = 'rgba(0, 0, 0, 0.2)'; g.fillRect(tx + pw - 9, 290, 9, 174); fillRR(tx - 14, 273, pw + 28, 17, 7, '#f6c453');
    g.fillStyle = 'rgba(0, 0, 0, 0.18)'; g.fillRect(tx - 10, 286, pw + 20, 4); fillRR(tx - 18, 461, pw + 36, 16, 7, '#d9a441'); g.strokeStyle = '#f6e4b8'; g.lineWidth = 4; g.lineCap = 'round';
    g.beginPath(); g.moveTo(tx + pw / 2, 273); g.lineTo(tx + pw / 2, 210); g.stroke(); circle(tx + pw / 2, 210, 4.5, '#ffd166'); if (side === 0) {
      g.fillStyle = '#4cc9f0'; g.beginPath(); g.moveTo(tx + pw / 2, 212); g.lineTo(tx + pw / 2 + 36, 223); g.lineTo(tx + pw / 2, 234); g.closePath(); g.fill();
    } else {
      for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) {
        g.fillStyle = (r + c) % 2 ? '#1c1238' : '#fff7e6'; g.fillRect(tx + pw / 2 + c * 11, 212 + r * 11, 11, 11);
      }
    }
  }
  circle(ROPE_X0, ROPE_Y, 5, '#f6c453'); circle(ROPE_X1, ROPE_Y, 5, '#f6c453');
}

function drawWalker(x, y, tilt, S) {
  const g = ctx, wob = S.phase === 'play' && Math.abs(S.bal) > S.cfg.zone; g.save(); g.translate(x, y - 3); g.rotate(tilt); g.lineCap = 'round';
  // legs + shoes
  g.strokeStyle = '#2a2f6b'; g.lineWidth = 6; g.beginPath(); g.moveTo(-6, -20); g.lineTo(-10, -4); g.stroke(); g.beginPath(); g.moveTo(6, -20); g.lineTo(11, -4); g.stroke();
  ellipseAt(-12, -1, 7, 4, '#ffd166'); ellipseAt(13, -1, 7, 4, '#ffd166');
  // balancing pole
  g.strokeStyle = '#f2dfb5'; g.lineWidth = 5; g.beginPath(); g.moveTo(-86, -62); g.lineTo(86, -62); g.stroke();
  g.strokeStyle = 'rgba(255, 255, 255, 0.45)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(-84, -64); g.lineTo(84, -64); g.stroke(); circle(-90, -62, 8, '#ff7e67'); circle(90, -62, 8, '#4cc9f0');
  // body, belt and star
  fillRR(-15, -56, 30, 38, 12, '#ff7e67'); g.fillStyle = '#ffe9a8'; g.fillRect(-15, -31, 30, 5); star(0, -45, 7, '#fff4cf');
  // arms
  g.strokeStyle = '#ffd9b0'; g.lineWidth = 6; g.beginPath(); g.moveTo(-11, -49); g.lineTo(-28, -62); g.stroke(); g.beginPath(); g.moveTo(11, -49); g.lineTo(28, -62); g.stroke();
  // head + face
  circle(0, -72, 14, '#ffd9b0'); circle(-5, -74, 2.3, '#2b2140'); circle(5, -74, 2.3, '#2b2140');
  g.strokeStyle = '#a3473f'; g.lineWidth = 2.2; g.beginPath(); g.arc(0, -69, 6, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke();
  circle(-9, -67, 2.6, 'rgba(255, 126, 103, 0.55)'); circle(9, -67, 2.6, 'rgba(255, 126, 103, 0.55)');
  // jester hat
  g.fillStyle = '#4cc9f0'; g.beginPath(); g.moveTo(-13, -82); g.lineTo(-26, -106); g.lineTo(-2, -84); g.closePath(); g.fill();
  g.fillStyle = '#ffd166'; g.beginPath(); g.moveTo(-7, -84); g.lineTo(2, -116); g.lineTo(11, -84); g.closePath(); g.fill();
  g.fillStyle = '#8be0c4'; g.beginPath(); g.moveTo(3, -83); g.lineTo(27, -105); g.lineTo(14, -81); g.closePath(); g.fill();
  circle(-26, -108, 4, '#fff4cf'); circle(2, -118, 4, '#fff4cf'); circle(27, -107, 4, '#fff4cf'); fillRR(-14, -86, 28, 6, 3, '#fff4cf'); if (wob) {
    g.fillStyle = '#bfe9ff'; g.beginPath(); g.arc(20, -84, 4, 0, Math.PI * 2); g.fill(); g.beginPath(); g.moveTo(20, -93); g.lineTo(17, -85); g.lineTo(23, -85); g.closePath(); g.fill();
  }
  g.restore();
}

function drawPerformer(S) {
  const p = ropePoint(S.progress); let x = p.x, y = p.y, tilt = S.bal * 0.55; if (S.phase === 'falling') {
    tilt = S.fallDir * (0.5 + 2.4 * S.fallT); y += 430 * S.fallT * S.fallT;
  } else if (S.phase === 'crossing') {
    y -= Math.abs(Math.sin(S.crossT * Math.PI * 2)) * 16; tilt = Math.sin(S.crossT * 22) * 0.12;
  }
  if (S.calm > 0 && S.phase === 'play') {
    const pulse = 0.5 + 0.5 * Math.sin(S.t * 7); circle(x, y - 58, 84, 'rgba(139, 224, 196, 0.1)');
    ctx.strokeStyle = 'rgba(139, 224, 196, ' + (0.35 + pulse * 0.35).toFixed(2) + ')'; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(x, y - 58, 74, 88, 0, 0, Math.PI * 2); ctx.stroke();
  }
  drawWalker(x, y, tilt, S);
}

function drawFx(S) {
  const g = ctx; g.lineCap = 'round'; for (let i = 0; i < S.streaks.length; i++) {
    const w = S.streaks[i], d = w.vx > 0 ? 1 : -1; g.globalAlpha = Math.min(1, w.a * Math.max(0, w.life) * 1.4); g.strokeStyle = '#cfeeff'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(w.x, w.y); g.quadraticCurveTo(w.x - d * w.len * 0.5, w.y - 8, w.x - d * w.len, w.y); g.stroke();
  }
  g.globalAlpha = 1; for (let i = 0; i < S.confetti.length; i++) {
    const p = S.confetti[i]; g.save(); g.translate(p.x, p.y); g.rotate(p.rot); g.globalAlpha = Math.min(1, p.life * 2); g.fillStyle = p.color; g.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); g.restore();
  }
  g.globalAlpha = 1;
}

function drawOverlay(S) {
  const g = ctx, c = S.cfg; fillRR(16, 16, 212, 42, 21, 'rgba(14, 9, 34, 0.62)'); label('Performer ' + S.level, 32, 38, 24, '#ffe9a8', 'left');
  for (let i = 0; i < S.maxHearts; i++) heart(822 + i * 25, 37, 24, i < S.hearts ? '#ff7e8b' : 'rgba(255, 255, 255, 0.16)');

  if (S.banner && S.banner.t > 0) {
    const w = Math.min(840, S.banner.text.length * 14 + 52); g.globalAlpha = Math.min(1, S.banner.t * 2); fillRR(450 - w / 2, 78, w, 46, 23, 'rgba(14, 9, 34, 0.72)');
    label(S.banner.text, 450, 102, 25, '#fff4cf'); g.globalAlpha = 1;
  }

  const inZoneNow = Math.abs(S.bal) <= c.zone; if (S.phase === 'play') {
    if (Math.abs(S.gust) > 0.25) {
      fillRR(325, 140, 250, 40, 20, 'rgba(74, 144, 196, 0.9)'); label(S.gust > 0 ? 'GUST blowing right →' : '← GUST blowing left', 450, 161, 24, '#ffffff');
    } else if (S.calm > 0 && S.safeCalm) {
      fillRR(336, 140, 228, 40, 20, 'rgba(47, 143, 118, 0.92)'); label('Calm for ' + S.calm.toFixed(1) + 's', 450, 161, 24, '#ffffff');
    }
    if (!inZoneNow) {
      const pulse = 0.5 + 0.5 * Math.sin(S.t * 16); const glow = g.createLinearGradient(0, 0, 90, 0);
      glow.addColorStop(0, 'rgba(255, 70, 90, ' + (0.18 + 0.28 * pulse).toFixed(3) + ')'); glow.addColorStop(1, 'rgba(255, 70, 90, 0)'); g.fillStyle = glow; g.fillRect(0, 0, 90, H);
      const glow2 = g.createLinearGradient(W, 0, W - 90, 0); glow2.addColorStop(0, 'rgba(255, 70, 90, ' + (0.18 + 0.28 * pulse).toFixed(3) + ')'); glow2.addColorStop(1, 'rgba(255, 70, 90, 0)');
      g.fillStyle = glow2; g.fillRect(W - 90, 0, 90, H); outlined('Whoa — steady!', 450, 224, 48, '#ffe9a8', '#5c1f38');
      label('Back to the green in ' + Math.max(0, c.grace - S.wobble).toFixed(1) + 's', 450, 268, 24, '#ffd7d7');
    }
  } else if (S.phase === 'falling') {
    outlined('Whoa!', 450, 206, 56, '#ffe9a8', '#5c1f38');
  } else if (S.phase === 'crossing') {
    outlined('🎉 You made it across!', 450, 206, 46, '#ffe9a8', '#1b1138');
  }

  // balance meter band
  g.fillStyle = 'rgba(12, 8, 28, 0.76)'; g.fillRect(0, 456, W, H - 456); const cx = 450, half = 204, my = 486, mh = 20, x0 = cx - half; g.save(); rrect(x0, my, half * 2, mh, mh / 2); g.clip();
  g.fillStyle = '#e0555f'; g.fillRect(x0, my, half * 2, mh); g.fillStyle = '#f2c14e'; g.fillRect(cx - 0.86 * half, my, 1.72 * half, mh);
  g.fillStyle = '#38d39f'; g.fillRect(cx - c.zone * half, my, 2 * c.zone * half, mh); g.restore();
  rrect(x0, my, half * 2, mh, mh / 2); g.strokeStyle = 'rgba(255, 244, 207, 0.65)'; g.lineWidth = 2; g.stroke(); const nearEdge = Math.abs(S.bal) > 0.86;
  const knobX = cx + Math.max(-1, Math.min(1, S.bal)) * half; circle(knobX, my + mh / 2, 13, '#1b1138'); circle(knobX, my + mh / 2, 10, inZoneNow ? '#ffffff' : (nearEdge ? '#ff6470' : '#ffe9a8'));
  circle(knobX, my + mh / 2, 4, inZoneNow ? '#2aa87d' : '#c2405b'); label('BALANCE', 18, my + mh / 2 + 1, 22, 'rgba(255, 233, 168, 0.9)', 'left');
  label(inZoneNow ? 'IN THE GREEN' : 'WOBBLE!', W - 18, my + mh / 2 + 1, 22, inZoneNow ? '#8be0c4' : '#ffb3b3', 'right');
}

function draw() {
  const S = state; if (!S || !ctx) return; drawBackdrop(S); drawTent(); drawAudience(S); drawFloor(); drawRope(); drawTowers(); drawPerformer(S); drawFx(S); drawOverlay(S);
}

/* ---------------- input ---------------- */
function keySide(e) {
  const code = e.code || '', key = (e.key || '').toLowerCase(); if (code === 'ArrowLeft' || code === 'KeyA' || key === 'arrowleft' || key === 'a') return 'left';
  if (code === 'ArrowRight' || code === 'KeyD' || key === 'arrowright' || key === 'd') return 'right'; return null;
}
document.addEventListener('keydown', (e) => {
  const side = keySide(e); if (!side || !state) return; state.keys[side] = true; if (e.preventDefault) e.preventDefault();
}); document.addEventListener('keyup', (e) => {
  const side = keySide(e); if (side && state) state.keys[side] = false;
}); window.addEventListener('blur', () => {
  if (state) { state.keys.left = false; state.keys.right = false; }
  clearHeld();
});

function bindPad(id, side) {
  const el = document.getElementById(id); if (!el) return; const down = (e) => { if (e && e.preventDefault) e.preventDefault(); el.classList.add('held'); if (state) state.keys[side] = true; };
  const up = () => { el.classList.remove('held'); if (state) state.keys[side] = false; }; el.addEventListener('pointerdown', down); el.addEventListener('pointerup', up);
  el.addEventListener('pointerleave', up); el.addEventListener('pointercancel', up);
}
bindPad('btn-left', 'left'); bindPad('btn-right', 'right');

initGameFrame({
  title: 'Tightrope Walk',
  emoji: '🎪',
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
