'use strict';

/* Vine Swing — hold to grab a jungle vine, release to fly, and reach the temple. */

const VW = 960, VH = 540;
const FLOOR = 470;             // lowest point a swinging monkey may reach
const TAU = Math.PI * 2; const BEST_KEY = 'best-vine-swing';
const EMOJI_FONT = '"Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';
const UI_FONT = '"Baloo 2", "Comic Sans MS", "Segoe UI", sans-serif';

const DIFFS = {
  easy:   { anchors: 11, spacing: 150, gapJit: 0.10, gapCap: 236, reach: 305, gravity: 950,  damping: 0.50, maxOmega: 2.2, pump: 1.7, pumpAmp: 0.95, wind: 0, yStep: 24, leafChance: 0.90 },
  medium: { anchors: 12, spacing: 175, gapJit: 0.10, gapCap: 228, reach: 295, gravity: 975,  damping: 0.22, maxOmega: 2.6, pump: 1.9, pumpAmp: 1.05, wind: 0, yStep: 26, leafChance: 0.82 },
  hard:   { anchors: 13, spacing: 195, gapJit: 0.10, gapCap: 222, reach: 290, gravity: 1000, damping: 0.05, maxOmega: 3.0, pump: 2.1, pumpAmp: 1.15, wind: 1, yStep: 28, leafChance: 0.78 }
};

const canvas = $('#canvas'); const ctx = canvas.getContext('2d');
canvas.width = VW; canvas.height = VH;

let state = null; let rafId = 0;
let lastT = 0; let best = readBest();
let pointerHeld = false; let spaceHeld = false;

// ---------------------------------------------------------------- helpers
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function rnd(a, b) { return a + Math.random() * (b - a); }
function readBest() {
  try { const n = parseInt(localStorage.getItem(BEST_KEY), 10); return Number.isFinite(n) && n > 0 ? n : 0; }
  catch (e) { return 0; }
}
function saveBest(n) { try { localStorage.setItem(BEST_KEY, String(n)); } catch (e) { /* storage may be blocked */ } }
function put(el, text) { if (el && el.textContent !== text) el.textContent = text; }

function emoji(ch, x, y, size, rot) {
  ctx.save(); ctx.translate(x, y); if (rot) ctx.rotate(rot);
  ctx.font = size + 'px ' + EMOJI_FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(ch, 0, 0); ctx.restore();
}
function rrect(x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2); ctx.beginPath(); ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function pill(text, x, y, bg, fg, size) {
  ctx.font = '800 ' + size + 'px ' + UI_FONT; const w = ctx.measureText(text).width + size * 1.3, h = size * 1.9;
  ctx.fillStyle = bg; rrect(x - w / 2, y - h / 2, w, h, h / 2); ctx.fill();
  ctx.fillStyle = fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, x, y + 1); return w;
}

// ---------------------------------------------------------------- level + state
function buildLevel(diff, level) {
  const cfg = DIFFS[diff]; const spacing = Math.min(cfg.spacing * (1 + 0.05 * (level - 1)), cfg.gapCap);
  const count = cfg.anchors + (level - 1) * 2; const anchors = [];
  let x = 160, y = 180;
  for (let i = 0; i < count; i++) {
    if (i > 0) {
      x += Math.min(spacing * rnd(1 - cfg.gapJit, 1 + cfg.gapJit), cfg.gapCap);
      y = clamp(y + rnd(-cfg.yStep, cfg.yStep) + (180 - y) * 0.3, 138, 222);
    }
    anchors.push({ x, y, checkpoint: i === 0 });
  }
  anchors[Math.round((count - 1) / 3)].checkpoint = true;
  anchors[Math.round((count - 1) * 2 / 3)].checkpoint = true;
  const templeX = Math.round(anchors[count - 1].x + 135); const leaves = [];
  for (let i = 1; i < count; i++) {
    if (Math.random() > cfg.leafChance) continue; const a = anchors[i - 1], b = anchors[i];
    leaves.push({
      x: a.x + (b.x - a.x) * rnd(0.28, 0.72), y: clamp((a.y + b.y) / 2 + rnd(90, 215), 250, 458),
      taken: false, ph: rnd(0, TAU)
    });
  }
  return { anchors, leaves, templeX, length: templeX + 240 };
}

function makeState(diff, level, score, lives) {
  const cfg = DIFFS[diff]; const lvl = buildLevel(diff, level);
  const a0 = lvl.anchors[0], L = Math.min(175, FLOOR - a0.y), th = -0.85;
  return {
    diff, cfg, level, score, lives,
    anchors: lvl.anchors, leaves: lvl.leaves, templeX: lvl.templeX, length: lvl.length,
    mode: 'hang', anchor: a0, lastAnchor: null, theta: th, omega: 0.55, L,
    x: a0.x + L * Math.sin(th), y: a0.y + L * Math.cos(th), vx: 0, vy: 0,
    holding: false, grabCool: 0, camX: 0, maxX: 0, t: 0,
    wind: { dir: 1, strength: 0, timer: 1.4, gust: false },
    wisps: [], pops: [], trail: [], windSpawn: 0,
    toast: null, shake: 0, over: false, won: false, newBest: false
  };
}

// No setTimeout/setInterval is used anywhere: the rAF loop is the only scheduled work.
function newGame(diff, level, score, lives) {
  cancelAnimationFrame(rafId); rafId = 0; pointerHeld = false; spaceHeld = false;
  if (typeof hideModal === 'function') hideModal(); state = makeState(diff, level, score, lives);
  state.camX = clamp(state.x - VW * 0.36, 0, Math.max(0, state.length - VW)); lastT = 0;
  updateHud(); draw();
  rafId = requestAnimationFrame(frame);
}
function init(diff) { if (!DIFFS[diff]) diff = 'easy'; newGame(diff, 1, 0, 3); }
function nextLevel() { if (state) newGame(state.diff, state.level + 1, state.score, 3); }

function frame(now) {
  if (!state) return; if (!lastT) lastT = now;
  let dt = (now - lastT) / 1000; lastT = now;
  if (!(dt > 0)) dt = 0; if (dt > 0.05) dt = 0.05;
  if (!state.over) update(dt); draw();
  if (state && !state.over) rafId = requestAnimationFrame(frame);
  else rafId = 0;
}

// ---------------------------------------------------------------- physics
function findGrab(s) {
  let target = null, bestD = Infinity;
  for (const a of s.anchors) {
    if (a === s.lastAnchor || s.y < a.y - 8) continue; const dx = a.x - s.x, dy = a.y - s.y;
    if (dx < -30) continue; const d = Math.hypot(dx, dy);
    if (d > Math.min(s.cfg.reach, FLOOR - a.y)) continue;
    if (d < bestD) { bestD = d; target = a; }
  }
  return target ? { a: target, d: bestD } : null;
}

function attach(s, a, d) {
  const cfg = s.cfg; const L = clamp(d, 66, Math.min(cfg.reach, FLOOR - a.y));
  const th = Math.atan2(s.x - a.x, s.y - a.y); const w = (s.vx * Math.cos(th) - s.vy * Math.sin(th)) / L;
  s.mode = 'hang'; s.anchor = a; s.lastAnchor = null;
  s.L = L; s.theta = th; s.omega = clamp(w, -cfg.maxOmega, cfg.maxOmega);
  s.x = a.x + L * Math.sin(th); s.y = a.y + L * Math.cos(th); s.trail.length = 0;
  s.pops.push({ x: a.x, y: a.y + 4, text: '✨', t: 0.4, color: '#c98a00' });
}

function doRelease() {
  const s = state; if (!s || s.mode !== 'hang' || s.over) return;
  s.vx = s.L * s.omega * Math.cos(s.theta); s.vy = -s.L * s.omega * Math.sin(s.theta);
  s.mode = 'fly'; s.lastAnchor = s.anchor; s.anchor = null; s.grabCool = 0.12; s.trail.length = 0;
}

function stepHang(s, dt) {
  const cfg = s.cfg, g = cfg.gravity, L = s.L; let w = s.omega, th = s.theta;
  const energy = 0.5 * L * L * w * w + g * L * (1 - Math.cos(th));
  if (energy < g * L * (1 - Math.cos(cfg.pumpAmp))) {
    // gentle auto-pump: the swing never dies out, so nobody gets stranded mid-air
    const dir = Math.abs(w) > 0.03 ? Math.sign(w) : (th >= 0 ? 1 : -1); w += dir * cfg.pump * dt;
  }
  w -= (g / L) * Math.sin(th) * dt; w *= Math.exp(-cfg.damping * dt);
  w = clamp(w, -cfg.maxOmega, cfg.maxOmega); th += w * dt;
  s.theta = th; s.omega = w; s.x = s.anchor.x + L * Math.sin(th); s.y = s.anchor.y + L * Math.cos(th);
  s.vx = L * w * Math.cos(th); s.vy = -L * w * Math.sin(th);
}

function stepFly(s, dt) {
  s.vy += s.cfg.gravity * dt; if (s.wind.strength) s.vx += s.wind.dir * s.wind.strength * dt;
  s.x += s.vx * dt; s.y += s.vy * dt;
  if (s.holding && s.grabCool <= 0) {
    const g = findGrab(s); if (g) attach(s, g.a, g.d);
  }
}

function updateWind(s, dt) {
  if (!s.cfg.wind) return; const w = s.wind;
  w.timer -= dt;
  if (w.timer <= 0) {
    w.gust = !w.gust;
    if (w.gust) {
      w.dir = Math.random() < 0.5 ? -1 : 1; w.strength = rnd(115, 175);
      w.timer = rnd(2.2, 3.3);
    } else { w.strength = 0; w.timer = rnd(1.1, 1.8); }
    s.toast = { text: w.gust ? (w.dir > 0 ? 'Wind gust →→' : '←← Wind gust') : 'The wind calms…', t: 1.2 };
  }
  if (w.strength) {
    s.windSpawn -= dt;
    if (s.windSpawn <= 0) {
      s.windSpawn = 0.06;
      s.wisps.push({
        x: s.camX + rnd(0, VW), y: rnd(70, VH - 90), vx: w.dir * rnd(150, 300), vy: rnd(-25, 30),
        t: rnd(0.9, 1.6), size: rnd(10, 18), rot: rnd(0, TAU)
      });
    }
  }
}

function collectLeaf(s, l) {
  l.taken = true; s.score += 1;
  s.pops.push({ x: l.x, y: l.y - 12, text: '+1', t: 0.85, color: '#23704f' });
  if (s.score > best) { best = s.score; s.newBest = true; saveBest(best); }
}

function loseHeart() {
  const s = state; if (s.over) return;
  s.lives -= 1; s.shake = 0.4; updateHud();
  if (s.lives <= 0) { endRun(); return; }
  let cp = s.anchors[0]; for (const a of s.anchors) if (a.checkpoint && a.x <= s.maxX + 30) cp = a;
  const L = Math.min(175, FLOOR - cp.y); s.mode = 'hang'; s.anchor = cp; s.lastAnchor = null;
  s.theta = -0.85; s.omega = 0.55; s.L = L; s.x = cp.x + L * Math.sin(s.theta); s.y = cp.y + L * Math.cos(s.theta);
  s.vx = 0; s.vy = 0; s.holding = false; s.grabCool = 0; s.trail.length = 0;
  s.camX = clamp(cp.x - VW * 0.36, 0, Math.max(0, s.length - VW));
  s.toast = { text: 'So close! Swing again 💪', t: 1.6 }; pointerHeld = false; spaceHeld = false;
}

function endRun() {
  const s = state; s.over = true;
  if (s.newBest) burstConfetti(); const title = s.newBest ? '🌿 New Best!' : '🌿 Great swinging!';
  const text = s.newBest
    ? `You gathered ${s.score} leaves and set a new best! Press Try Again for another jungle adventure.`
    : `You gathered ${s.score} leaves. Your best is ${best}. Every swing makes you stronger — try again!`;
  showModal(title, text, 'Try Again', () => init(s.diff));
}

function winLevel() {
  const s = state; if (s.over) return;
  s.over = true; s.won = true; burstConfetti();
  const text = s.newBest
    ? `You reached the temple with ${s.score} leaves — a brand-new best! Level ${s.level + 1} is longer with wider vine gaps.`
    : `You reached the temple with ${s.score} leaves! Best: ${best}. Level ${s.level + 1} is longer with wider vine gaps.`;
  showModal('🛕 Temple reached!', text, 'Next Level →', () => nextLevel());
}

function update(dt) {
  const s = state; s.t += dt;
  s.grabCool = Math.max(0, s.grabCool - dt); s.shake = Math.max(0, s.shake - dt);
  if (s.toast) { s.toast.t -= dt; if (s.toast.t <= 0) s.toast = null; }
  updateWind(s, dt); if (s.mode === 'hang') stepHang(s, dt); else stepFly(s, dt);

  for (let i = s.wisps.length - 1; i >= 0; i--) {
    const p = s.wisps[i]; p.t -= dt; p.x += p.vx * dt; p.y += p.vy * dt;
    if (p.t <= 0) s.wisps.splice(i, 1);
  }
  for (let i = s.pops.length - 1; i >= 0; i--) {
    const p = s.pops[i]; p.t -= dt; p.y -= 46 * dt;
    if (p.t <= 0) s.pops.splice(i, 1);
  }
  for (let i = s.trail.length - 1; i >= 0; i--) {
    s.trail[i].t -= dt; if (s.trail[i].t <= 0) s.trail.splice(i, 1);
  }
  if (s.mode === 'fly' && Math.random() < dt * 40) s.trail.push({ x: s.x, y: s.y + 8, t: 0.3 });

  for (const l of s.leaves) if (!l.taken && Math.hypot(l.x - s.x, l.y - s.y) < 30) collectLeaf(s, l);

  s.maxX = Math.max(s.maxX, s.x); const camTarget = clamp(s.x - VW * 0.36, 0, Math.max(0, s.length - VW));
  s.camX += (camTarget - s.camX) * Math.min(1, dt * 7); updateHud();
  if (s.over) return; if (s.x >= s.templeX - 45) winLevel();
  else if (s.y > VH + 30) loseHeart();
}

function updateHud() {
  const s = state; if (!s) return;
  put($('#hearts'), '❤️'.repeat(Math.max(0, s.lives)) + '🤍'.repeat(Math.max(0, 3 - s.lives)));
  put($('#leaves'), String(s.score));
  put($('#progress'), Math.min(100, Math.floor((s.maxX / s.templeX) * 100)) + '%'); put($('#best'), String(best));
}

// ---------------------------------------------------------------- input
function press() { if (state && !state.over) state.holding = true; }
function unpress() {
  if (!state) return; state.holding = false;
  if (!state.over && state.mode === 'hang') doRelease();
}
canvas.addEventListener('pointerdown', (e) => {
  if (!state || state.over) return; if (e.button !== undefined && e.button !== 0) return;
  e.preventDefault(); pointerHeld = true;
  press();
});
window.addEventListener('pointerup', () => { if (pointerHeld) { pointerHeld = false; unpress(); } });
window.addEventListener('pointercancel', () => { if (pointerHeld) { pointerHeld = false; unpress(); } });
window.addEventListener('keydown', (e) => {
  if (e.code !== 'Space' && e.key !== ' ') return; if (!state || state.over) return;
  e.preventDefault();
  if (!spaceHeld) { spaceHeld = true; press(); }
});
window.addEventListener('keyup', (e) => {
  if (e.code !== 'Space' && e.key !== ' ') return;
  if (spaceHeld) { spaceHeld = false; unpress(); }
});
window.addEventListener('blur', () => {
  pointerHeld = false; spaceHeld = false; if (state) state.holding = false;
});

// ---------------------------------------------------------------- drawing
function drawCloud(x, y, sc) {
  ctx.fillStyle = 'rgba(255,255,255,0.72)'; ctx.beginPath();
  ctx.arc(x, y, 26 * sc, 0, TAU); ctx.arc(x + 28 * sc, y + 6 * sc, 20 * sc, 0, TAU);
  ctx.arc(x - 28 * sc, y + 8 * sc, 18 * sc, 0, TAU); ctx.arc(x + 6 * sc, y - 14 * sc, 20 * sc, 0, TAU); ctx.fill();
}

function drawHills(cam) {
  const off = -((cam * 0.25) % 520); ctx.fillStyle = '#c3ebd2';
  for (let i = -1; i < 3; i++) {
    const cx = off + i * 520 + 260; ctx.beginPath();
    ctx.ellipse(cx, 476, 330, 200, 0, Math.PI, TAU);
    ctx.lineTo(cx + 330, VH + 30); ctx.lineTo(cx - 330, VH + 30); ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = '#9fd9b6';
  for (let i = -1; i < 4; i++) {
    const cx = off + i * 520 + 450; ctx.beginPath();
    ctx.ellipse(cx, 500, 260, 150, 0, Math.PI, TAU);
    ctx.lineTo(cx + 260, VH + 30); ctx.lineTo(cx - 260, VH + 30); ctx.closePath(); ctx.fill();
  }
}

function drawCanopy(cam) {
  const off = -((cam * 0.5) % 240); ctx.fillStyle = '#2d7a55';
  ctx.fillRect(0, 0, VW, 44);
  for (let i = -1; i < 6; i++) {
    ctx.beginPath(); ctx.arc(off + i * 240 + 50, 42, 64, 0, Math.PI); ctx.fill();
    ctx.beginPath(); ctx.arc(off + i * 240 + 168, 42, 46, 0, Math.PI); ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  for (let i = -1; i < 6; i++) {
    ctx.beginPath(); ctx.ellipse(off + i * 240 + 40, 16, 54, 16, -0.2, 0, TAU); ctx.fill();
  }
  for (let i = -1; i < 5; i++) emoji('🌿', off + i * 240 + (i % 2 ? 110 : 30), 30 + (i % 2) * 20, 30, i % 2 ? 0.35 : -0.3);
}

function drawTemple(s) {
  const tx = s.templeX, baseY = 400; if (tx < s.camX - 220 || tx > s.camX + VW + 220) return;
  const glow = ctx.createRadialGradient(tx, baseY, 20, tx, baseY, 150);
  glow.addColorStop(0, 'rgba(255,225,140,0.55)'); glow.addColorStop(1, 'rgba(255,225,140,0)');
  ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(tx, baseY, 150, 0, TAU); ctx.fill(); emoji('🛕', tx, baseY, 130, 0);
  pill('Temple', tx, baseY - 92, 'rgba(255,255,255,0.9)', '#a8621b', 18);
  for (let i = 0; i < 7; i++) {
    const ang = s.t * 1.4 + i * TAU / 7; ctx.fillStyle = 'rgba(255,236,160,0.9)';
    ctx.beginPath(); ctx.arc(tx + Math.cos(ang) * 96, baseY + Math.sin(ang) * 68 - 10, 4, 0, TAU); ctx.fill();
  }
}

function drawVines(s, grab) {
  for (const a of s.anchors) {
    if (a.x < s.camX - 90 || a.x > s.camX + VW + 90) continue;
    ctx.strokeStyle = '#3e8b5c'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(a.x + 8, 0); ctx.quadraticCurveTo(a.x - 16, a.y * 0.55, a.x, a.y); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.22)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(a.x + 5, 0); ctx.quadraticCurveTo(a.x - 19, a.y * 0.55, a.x - 2, a.y - 4); ctx.stroke();
    emoji('🌱', a.x - 12, a.y * 0.45 + 20, 18, -0.4); if (a.checkpoint) emoji('🚩', a.x + 30, a.y - 24, 24, 0);
    if (grab === a) {
      const pulse = 26 + Math.sin(s.t * 9) * 4;
      ctx.fillStyle = 'rgba(255,236,140,0.30)'; ctx.beginPath(); ctx.arc(a.x, a.y, pulse + 6, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#ffe27a'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(a.x, a.y, pulse, 0, TAU); ctx.stroke();
    }
    emoji('🍃', a.x, a.y, 36, Math.sin(s.t * 1.6 + a.x * 0.01) * 0.12);
  }
}

function drawLeaves(s) {
  for (const l of s.leaves) {
    if (l.taken || l.x < s.camX - 50 || l.x > s.camX + VW + 50) continue; ctx.save();
    ctx.translate(l.x, l.y + Math.sin(s.t * 2.2 + l.ph) * 6); ctx.rotate(Math.sin(s.t * 1.4 + l.ph) * 0.3);
    ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.beginPath(); ctx.arc(0, 0, 19, 0, TAU); ctx.fill();
    emoji('🍃', 0, 0, 29, 0); ctx.restore();
  }
}

function drawTrail(s) {
  for (const p of s.trail) {
    ctx.fillStyle = 'rgba(255,255,255,' + clamp(p.t * 1.8, 0, 0.6).toFixed(2) + ')';
    ctx.beginPath(); ctx.arc(p.x, p.y, 4 + p.t * 8, 0, TAU); ctx.fill();
  }
}

function drawMonkey(s, grab) {
  if (s.mode === 'hang' && s.anchor) {
    ctx.strokeStyle = '#6b4a2f'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(s.anchor.x, s.anchor.y + 6); ctx.lineTo(s.x, s.y - 8); ctx.stroke();
  } else {
    ctx.save(); ctx.setLineDash([7, 11]); ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(s.x, s.y, s.cfg.reach, 0, TAU); ctx.stroke(); ctx.restore();
  }
  const rot = s.mode === 'hang'
    ? s.theta * 0.8
    : clamp(Math.atan2(s.vy, Math.abs(s.vx) + 120) * 0.5, -0.8, 0.8);
  ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(rot);
  ctx.fillStyle = 'rgba(255,255,255,0.92)'; ctx.beginPath(); ctx.arc(0, 0, 24, 0, TAU); ctx.fill();
  ctx.strokeStyle = 'rgba(255,214,100,0.95)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, 24, 0, TAU); ctx.stroke();
  emoji('🐒', 0, 1, 40, 0); ctx.restore();
  if (grab && !s.holding) pill('✋ Hold to grab!', grab.x, Math.max(64, grab.y - 46), 'rgba(255,255,255,0.94)', '#256b4d', 17);
}

function drawPops(s) {
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const p of s.pops) {
    ctx.globalAlpha = clamp(p.t * 2, 0, 1); ctx.font = '800 19px ' + UI_FONT; ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.strokeText(p.text, p.x, p.y);
    ctx.fillStyle = p.color || '#33505e'; ctx.fillText(p.text, p.x, p.y);
  }
  ctx.globalAlpha = 1;
}

function drawHud(s) {
  pill('🌿 Level ' + s.level, 86, 30, 'rgba(255,255,255,0.88)', '#2b6b50', 18);
  const bw = 300, bx = VW / 2 - bw / 2, by = 20, bh = 14;
  ctx.fillStyle = 'rgba(255,255,255,0.74)'; rrect(bx, by, bw, bh, 7); ctx.fill();
  const pct = clamp(s.maxX / s.templeX, 0, 1);
  ctx.fillStyle = '#4caf9b'; rrect(bx, by, Math.max(bh, bw * pct), bh, 7); ctx.fill();
  emoji('🛕', bx + bw + 22, by + 7, 24, 0); emoji('🐒', bx + Math.max(12, bw * pct) - 2, by + 2, 21, 0);
  if (s.cfg.wind) {
    const w = s.wind;
    pill(w.strength ? (w.dir > 0 ? 'Wind gust →→' : '←← Wind gust') : 'Wind calm',
      VW - 104, 30, w.strength ? 'rgba(255,238,186,0.95)' : 'rgba(255,255,255,0.84)', '#8a5b12', 17);
  }
  if (s.toast) {
    ctx.globalAlpha = clamp(s.toast.t * 2.5, 0, 1);
    pill(s.toast.text, VW / 2, 82, 'rgba(51,80,94,0.84)', '#ffffff', 19); ctx.globalAlpha = 1;
  }
  if (s.level === 1 && s.t < 6) {
    ctx.globalAlpha = clamp((6 - s.t) / 1.5, 0, 1) * 0.95;
    pill('Hold to grab  ·  Let go to fly!', VW / 2, VH - 34, 'rgba(51,80,94,0.82)', '#ffffff', 19);
    ctx.globalAlpha = 1;
  }
}

function draw() {
  const s = state; if (!s) return;
  ctx.clearRect(0, 0, VW, VH); ctx.save();
  if (s.shake > 0) ctx.translate(rnd(-1, 1) * s.shake * 16, rnd(-1, 1) * s.shake * 12);

  const sky = ctx.createLinearGradient(0, 0, 0, VH);
  sky.addColorStop(0, '#a9e6e8'); sky.addColorStop(0.55, '#e6f7e2'); sky.addColorStop(1, '#fdf2c8');
  ctx.fillStyle = sky; ctx.fillRect(-30, -30, VW + 60, VH + 60);
  ctx.fillStyle = 'rgba(255,236,170,0.4)'; ctx.beginPath(); ctx.arc(VW - 150, 120, 86, 0, TAU); ctx.fill();
  ctx.fillStyle = '#ffe9a3'; ctx.beginPath(); ctx.arc(VW - 150, 120, 50, 0, TAU); ctx.fill();
  for (let i = 0; i < 5; i++) drawCloud(((i * 290 + s.t * 9) % (VW + 260)) - 130, 108 + (i % 3) * 56, 0.7 + (i % 2) * 0.35);

  drawHills(s.camX); drawCanopy(s.camX);
  const grab = s.mode === 'fly' ? findGrab(s) : null;

  ctx.save(); ctx.translate(-s.camX, 0);
  drawTemple(s); drawLeaves(s);
  drawVines(s, grab ? grab.a : null); drawTrail(s);
  drawMonkey(s, grab); drawPops(s);
  ctx.restore();

  const mist = ctx.createLinearGradient(0, VH - 96, 0, VH);
  mist.addColorStop(0, 'rgba(255,255,255,0)'); mist.addColorStop(1, 'rgba(255,255,255,0.82)');
  ctx.fillStyle = mist; ctx.fillRect(0, VH - 96, VW, 96);
  for (const p of s.wisps) {
    ctx.globalAlpha = clamp(p.t, 0, 1) * 0.8;
    emoji('🍃', p.x - s.camX, p.y, p.size, p.rot + s.t * 2 * Math.sign(p.vx));
  }
  ctx.globalAlpha = 1; drawHud(s);
  ctx.restore();
}

initGameFrame({
  title: 'Vine Swing',
  emoji: '🌿',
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
