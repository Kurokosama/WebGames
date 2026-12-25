'use strict';

/* ============================================================
   Deep Sea Dive — dive for shells, watch your air, then surface!
   Hold ↓ to dive, ← → to steer, collect enough shells, then hold ↑
   to ascend before your air runs out. Jellies & eels cost a heart.
   ============================================================ */

let state = null;

const BEST_KEY = 'best-deep-sea-dive';
const W = 900, H = 600, DEPTH = 3600, WORLD_H = DEPTH + 110, SKY = 60;
const SURFACE_Y = 34, BOTTOM_Y = DEPTH - 26, PX_PER_M = 20, CAM_LEAD = 0.42;
const PI2 = Math.PI * 2;
const EMOJI = '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
const FONT = '"Baloo 2", "Trebuchet MS", sans-serif';
const ZONE_NAMES = ['Sunlight Zone', 'Twilight Zone', 'Midnight Zone', 'The Abyss'];
const ZONE_WEIGHTS = [0.32, 0.28, 0.23, 0.17];
const SHELL_PTS = [10, 20, 30, 50], STAR_PTS = [15, 30, 45, 75];
const STAR_AIR = 5, INVULN = 1.8, SHELL_RADIUS = 40, AIR_PENALTY = 2;
const WATER = [[0, [122, 208, 232]], [0.27, [58, 166, 206]], [0.52, [30, 108, 168]], [0.76, [19, 60, 118]], [1, [8, 24, 64]]];
const KELP = [['🪸', 120], ['🌿', 250], ['🌱', 410], ['🪸', 560], ['🌿', 700], ['🌱', 820]];

// Difficulty = how fast air drains, how many jellies & eels drift around, and how many shells you must bring up.
const DIFFS = {
  easy:   { goal: 8,  hearts: 3, drainBase: 1.5, drainDepth: 1.5, stingAir: 14, jellies: 3, eels: 1, starChance: 0.18, dive: 250, ascend: 265 },
  medium: { goal: 10, hearts: 3, drainBase: 1.8, drainDepth: 2.1, stingAir: 16, jellies: 5, eels: 2, starChance: 0.16, dive: 260, ascend: 275 },
  hard:   { goal: 12, hearts: 3, drainBase: 2.1, drainDepth: 2.7, stingAir: 18, jellies: 7, eels: 3, starChance: 0.14, dive: 270, ascend: 285 }
};

let generation = 0, rafId = 0, hudKey = '';
const canvas = $('#canvas');
const ctx = canvas.getContext('2d');
canvas.width = W; canvas.height = H;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const zoneAt = (y) => (y < 900 ? 0 : y < 1800 ? 1 : y < 2700 ? 2 : 3);
const camFor = (y) => clamp(y - H * CAM_LEAD, -SKY, WORLD_H - H);
const depthM = (y) => Math.max(0, Math.round((y - SURFACE_Y) / PX_PER_M)); // meters below the surface
const depthBonusOf = (y) => Math.round(Math.max(0, y - SURFACE_Y) / 40);
const readBest = () => { try { const n = parseInt(localStorage.getItem(BEST_KEY), 10); return Number.isFinite(n) && n > 0 ? n : 0; } catch (err) { return 0; } };
const saveBest = (n) => { try { localStorage.setItem(BEST_KEY, String(n)); } catch (err) { /* storage may be off */ } };

// ---------- ONE tracked timer helper for the whole game ----------
// clearTimers() bumps the generation and cancels the pending frame, so a callback
// queued by an old run can never touch the new state after restart / difficulty switch.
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
function frame(now) {
  const s = state;
  const stamp = typeof now === 'number' && Number.isFinite(now) ? now : 0;
  const dt = s.last === null ? 0 : clamp((stamp - s.last) / 1000, 0, 0.05);
  s.last = stamp;
  step(dt);
  if (state === s && !s.over) { draw(); schedule(); }
}

// ---------- world setup ----------
function makeHazard(kind, avoidY) {
  const jelly = kind === 'jelly';
  const lo = jelly ? 300 : 420, hi = jelly ? DEPTH - 160 : DEPTH - 300;
  let y = lo + Math.random() * (hi - lo), guard = 0;
  while (Math.abs(y - avoidY) < 380 && guard++ < 16) y = lo + Math.random() * (hi - lo);
  return jelly
    ? { kind, x: 70 + Math.random() * (W - 140), y, baseY: y, phase: Math.random() * PI2, amp: 24 + Math.random() * 34, vx: (Math.random() < 0.5 ? -1 : 1) * (12 + Math.random() * 22), dir: 1, speed: 0, r: 26 }
    : { kind, x: 150 + Math.random() * (W - 300), y, baseY: y, phase: Math.random() * PI2, amp: 8 + Math.random() * 10, vx: 0, dir: Math.random() < 0.5 ? -1 : 1, speed: 70 + Math.random() * 50, r: 30 };
}
function relocate(h, avoidY) {
  const jelly = h.kind === 'jelly', lo = jelly ? 300 : 420, hi = jelly ? DEPTH - 160 : DEPTH - 300;
  let y = lo + Math.random() * (hi - lo), guard = 0;
  while (Math.abs(y - avoidY) < 420 && guard++ < 16) y = lo + Math.random() * (hi - lo);
  h.baseY = y; h.y = y;
  h.x = (jelly ? 90 : 150) + Math.random() * (W - (jelly ? 180 : 300));
}
function spawnCollectible(avoidY, minDist) {
  const s = state;
  for (let tries = 0; tries < 30; tries++) {
    let roll = Math.random(), z = 0;
    while (z < 3 && roll > ZONE_WEIGHTS[z]) { roll -= ZONE_WEIGHTS[z]; z++; }
    const lo = z === 0 ? 300 : z * 900, hi = z === 3 ? DEPTH - 90 : (z + 1) * 900 - 30;
    const x = 70 + Math.random() * (W - 140), y = lo + Math.random() * (hi - lo);
    const free = Math.abs(y - avoidY) >= minDist
      && s.collectibles.every((c) => Math.hypot(c.x - x, c.y - y) > 95)
      && s.hazards.every((h) => Math.hypot(h.x - x, h.baseY - y) > 85);
    if (free) { s.collectibles.push({ x, y, star: Math.random() < s.cfg.starChance, phase: Math.random() * PI2 }); return true; }
  }
  return false;
}

function init(diff) {
  clearTimers();
  const key = DIFFS[diff] ? diff : 'easy', cfg = DIFFS[key];
  hideModal();
  state = {
    diff: key, cfg, t: 0, last: null, over: false, won: false, lostTo: '',
    diver: { x: W / 2, y: SURFACE_Y, vx: 0, vy: 0 }, camY: -SKY,
    air: 100, lives: cfg.hearts, catches: [], deepest: SURFACE_Y, hits: 0, airOuts: 0,
    invuln: 0, zone: 0, collectibles: [], hazards: [], particles: [], floats: [], toast: null,
    goalToast: false, hint: true, best: readBest(),
    input: { up: false, down: false, left: false, right: false }
  };
  for (let i = 0; i < cfg.jellies; i++) state.hazards.push(makeHazard('jelly', SURFACE_Y));
  for (let i = 0; i < cfg.eels; i++) state.hazards.push(makeHazard('eel', SURFACE_Y));
  for (let i = 0; i < 26; i++) state.particles.push({ x: Math.random() * W, y: Math.random() * WORLD_H, r: 1.5 + Math.random() * 3, sp: 10 + Math.random() * 26, a: 0.1 + Math.random() * 0.2 });
  for (let i = 0; i < 10; i++) spawnCollectible(SURFACE_Y, 300);
  hudKey = '';
  syncHud();
  draw();
  schedule();
}

// ---------- rules ----------
function collect(c) {
  const s = state, z = zoneAt(c.y), pts = c.star ? STAR_PTS[z] : SHELL_PTS[z];
  s.catches.push({ pts, star: c.star, zone: z });
  if (c.star) s.air = Math.min(100, s.air + STAR_AIR);
  s.floats.push({ x: c.x, y: c.y, text: c.star ? '⭐ +' + pts + ' & air' : '🐚 +' + pts, t: 1.15, color: c.star ? '#ffe27a' : '#c8f7e8' });
  if (s.catches.length === s.cfg.goal) {
    s.goalToast = true;
    s.toast = { text: '🐚 All ' + s.cfg.goal + ' shells found — surface now! ↑', t: 3.2 };
  }
  syncHud();
}

function sting(h) {
  const s = state, d = s.diver;
  s.lives--; s.hits++;
  s.air = Math.max(1, s.air - s.cfg.stingAir);
  s.invuln = INVULN;
  s.floats.push({ x: d.x, y: d.y - 34, text: 'Ouch! -' + s.cfg.stingAir + '% air', t: 1.3, color: '#ffc2b5' });
  s.toast = { text: '💔 A ' + (h.kind === 'jelly' ? 'jellyfish' : 'eel') + ' bumped you! Air -' + s.cfg.stingAir + '%', t: 2.2 };
  // Reset the danger, not the game: drift nearby hazards far away.
  for (const o of s.hazards) if (Math.hypot(o.x - d.x, o.y - d.y) < 320) relocate(o, d.y);
  syncHud();
  if (s.lives <= 0) endGame(false, 'sting');
}

function airOut() {
  const s = state, d = s.diver;
  s.lives--; s.airOuts++;
  if (s.lives <= 0) return endGame(false, 'air');
  // Penalty: two finds are dropped, then a rescue bubble carries the octopus up with fresh air.
  const lost = s.catches.splice(-AIR_PENALTY).length;
  s.goalToast = false;
  s.air = 100; s.invuln = INVULN;
  d.x = W / 2; d.y = SURFACE_Y; d.vx = 0; d.vy = 0;
  s.camY = camFor(SURFACE_Y);
  s.floats.length = 0;
  s.toast = { text: '💨 Out of air! Lifted to the surface' + (lost ? ' — lost ' + lost + ' shell' + (lost > 1 ? 's' : '') : ''), t: 3 };
  syncHud();
}

function win() { endGame(true, 'surface'); }

function endGame(won, reason) {
  const s = state;
  if (s.over) return;
  s.over = true; s.won = won; s.lostTo = reason || '';
  clearTimers();
  const found = s.catches.length, goal = s.cfg.goal;
  const treasure = s.catches.reduce((sum, c) => sum + c.pts, 0);
  const bonus = won ? depthBonusOf(s.deepest) : 0;
  const score = treasure + bonus, deepestM = depthM(s.deepest);
  const record = score > s.best;
  if (record) { s.best = score; saveBest(score); }
  syncHud();
  draw();
  if (won) {
    burstConfetti();
    showModal('🏆 Back on the Boat!', 'You surfaced with ' + found + ' treasures and ' + Math.ceil(s.air) + '% air left! Score: ' + score + ' (' + treasure + ' for treasures + ' + bonus + ' depth bonus for reaching ' + deepestM + ' m).' + (record ? ' That is a new best score!' : ' Your best is ' + s.best + '.'), 'Dive Again', () => init(s.diff));
  } else {
    const why = reason === 'air' ? 'You ran out of air ' + deepestM + ' m down.' : 'Those sea creatures were ticklish today!';
    showModal('💙 Out of Hearts', why + ' You found ' + found + ' of ' + goal + ' shells and scored ' + score + ' points. The octopus is fine — take a breath and try again!', 'Try Again', () => init(s.diff));
  }
}

function step(dt) {
  const s = state, cfg = s.cfg, d = s.diver, inp = s.input;
  s.t += dt;
  if (s.invuln > 0) s.invuln = Math.max(0, s.invuln - dt);
  // ↓ dives, ↑ ascends, ← → steer sideways (keyboard or held buttons)
  const side = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
  const vert = (inp.down ? 1 : 0) - (inp.up ? 1 : 0);
  d.vx = side;
  d.x = clamp(d.x + side * 250 * dt, 34, W - 34);
  d.y = clamp(d.y + vert * (vert > 0 ? cfg.dive : cfg.ascend) * dt, SURFACE_Y, BOTTOM_Y);
  const under = d.y > SURFACE_Y + 1;
  if (under) s.hint = false;
  // At the surface: enough shells = win; otherwise catch your breath (air does not drain there).
  if (d.y <= SURFACE_Y + 0.5 && vert <= 0 && s.catches.length >= cfg.goal) { win(); return; }
  if (under) {
    s.air -= (cfg.drainBase + cfg.drainDepth * (d.y / DEPTH)) * dt;
    if (d.y > s.deepest) s.deepest = d.y;
    if (s.air <= 0) { s.air = 0; airOut(); return; }
  }
  const z = zoneAt(d.y);
  if (z !== s.zone) { s.zone = z; if (!s.goalToast) s.toast = { text: '🌊 ' + ZONE_NAMES[z], t: 1.8 }; }
  // Collect shells & stars.
  for (let i = s.collectibles.length - 1; i >= 0; i--) {
    const c = s.collectibles[i];
    if (Math.abs(c.x - d.x) < SHELL_RADIUS + 4 && Math.abs(c.y - d.y) < SHELL_RADIUS + 6) {
      s.collectibles.splice(i, 1);
      collect(c);
      spawnCollectible(d.y, 420);
    }
  }
  // Drift the jellies & eels, then check for gentle bumps.
  for (const h of s.hazards) {
    if (h.kind === 'jelly') {
      h.x += h.vx * dt;
      if (h.x < 64) { h.x = 64; h.vx = Math.abs(h.vx); }
      if (h.x > W - 64) { h.x = W - 64; h.vx = -Math.abs(h.vx); }
    } else {
      h.x += h.dir * h.speed * dt;
      if (h.x < 120) { h.x = 120; h.dir = 1; }
      if (h.x > W - 120) { h.x = W - 120; h.dir = -1; }
    }
    h.y = h.baseY + Math.sin(s.t * (h.kind === 'jelly' ? 1.25 : 2.4) + h.phase) * h.amp;
    if (s.invuln <= 0 && !s.over && Math.hypot(h.x - d.x, h.y - d.y) < h.r + 20) { sting(h); if (s.over) return; }
  }
  // Bubbles, pop-ups, toast & smooth camera follow.
  for (const p of s.particles) { p.y -= p.sp * dt; if (p.y < -4) { p.y = WORLD_H; p.x = Math.random() * W; } }
  for (let i = s.floats.length - 1; i >= 0; i--) { const f = s.floats[i]; f.t -= dt; f.y -= 34 * dt; if (f.t <= 0) s.floats.splice(i, 1); }
  if (s.toast) { s.toast.t -= dt; if (s.toast.t <= 0) s.toast = null; }
  s.camY += (camFor(d.y) - s.camY) * Math.min(1, dt * 6);
  syncHud();
}

// ---------- HUD ----------
function syncHud() {
  const s = state, found = s.catches.length, goal = s.cfg.goal, air = Math.max(0, Math.ceil(s.air));
  const total = s.catches.reduce((sum, c) => sum + c.pts, 0) + (s.won ? depthBonusOf(s.deepest) : 0);
  const key = [found, goal, air, s.lives, depthM(s.diver.y), total, s.best, s.won].join('|');
  if (key === hudKey) return;
  hudKey = key;
  $('#shells').textContent = found >= goal ? goal + ' / ' + goal + ' ✓' : found + ' / ' + goal;
  $('#air').textContent = air + '%';
  const fill = $('#air-fill');
  fill.style.width = air + '%';
  fill.classList.toggle('low', air <= 25);
  $('#lives').textContent = '❤️'.repeat(Math.max(0, s.lives)) + '🤍'.repeat(Math.max(0, s.cfg.hearts - s.lives));
  $('#depth').textContent = depthM(s.diver.y) + ' m';
  $('#score').textContent = String(total);
  $('#best').textContent = s.best > 0 ? String(s.best) : '—';
}

// ---------- drawing (canvas 2D primitives + emoji only) ----------
function waterColor(depthPx) {
  const t = clamp(depthPx / DEPTH, 0, 1);
  let i = 1;
  while (i < WATER.length - 1 && t > WATER[i][0]) i++;
  const a = WATER[i - 1], b = WATER[i], k = (t - a[0]) / (b[0] - a[0]);
  const mix = (j) => Math.round(a[1][j] + (b[1][j] - a[1][j]) * k);
  return 'rgb(' + mix(0) + ',' + mix(1) + ',' + mix(2) + ')';
}

function draw() {
  const s = state; if (!s) return;
  const cam = s.camY, d = s.diver, t = s.t, sy = -cam;
  // on narrow screens the canvas is scaled down, so grow the in-canvas captions to keep them readable
  const tk = canvas.clientWidth ? clamp(520 / canvas.clientWidth, 1, 1.45) : 1;
  // sky above the waterline, then water in soft depth bands
  ctx.fillStyle = '#e8f7ff';
  ctx.fillRect(0, 0, W, H);
  const top = Math.max(0, sy), bands = 14, bh = (H - top) / bands;
  for (let i = 0; i < bands; i++) {
    ctx.fillStyle = waterColor(cam + top + (i + 0.5) * bh);
    ctx.fillRect(0, top + i * bh, W, bh + 1);
  }
  if (sy > -10) {
    ctx.fillStyle = '#ffe9a3';
    ctx.beginPath(); ctx.arc(772, sy - 26, 22, 0, PI2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.78)';
    ctx.beginPath(); ctx.ellipse(150, sy - 28, 46, 13, 0, 0, PI2); ctx.ellipse(196, sy - 34, 32, 15, 0, 0, PI2); ctx.fill();
  }
  // sun rays near the surface
  if (cam < 200) {
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    for (let i = 0; i < 4; i++) {
      const x = 80 + i * 220 + Math.sin(t * 0.5 + i * 1.7) * 24, len = 460;
      ctx.beginPath(); ctx.moveTo(x, sy); ctx.lineTo(x + 58, sy); ctx.lineTo(x + 204 + Math.sin(t * 0.3 + i) * 20, sy + len); ctx.lineTo(x + 64, sy + len); ctx.closePath(); ctx.fill();
    }
  }
  // foamy waterline
  if (sy > -18) {
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.beginPath(); ctx.moveTo(0, sy);
    for (let x = 0; x <= W; x += 30) ctx.lineTo(x, sy + Math.sin(x * 0.022 + t * 2.2) * 4);
    ctx.lineTo(W, sy + 13); ctx.lineTo(0, sy + 13); ctx.closePath(); ctx.fill();
  }
  // drifting bubbles
  for (const p of s.particles) {
    const py = p.y - cam; if (py < -8 || py > H + 8) continue;
    ctx.fillStyle = 'rgba(255,255,255,' + p.a.toFixed(2) + ')';
    ctx.beginPath(); ctx.arc(p.x, py, p.r, 0, PI2); ctx.fill();
  }
  // sandy seabed with coral & kelp
  const seabed = DEPTH - 40 - cam;
  if (seabed < H) {
    ctx.fillStyle = '#e7d49c';
    ctx.beginPath(); ctx.moveTo(0, H); ctx.lineTo(0, seabed + 8);
    for (let x = 0; x <= W; x += 45) ctx.lineTo(x, seabed + 8 + Math.sin(x * 0.013 + 1) * 12);
    ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#cdb678';
    for (let i = 0; i < 7; i++) { ctx.beginPath(); ctx.ellipse(80 + i * 125, seabed + 34 + (i % 2) * 14, 20, 6, 0, 0, PI2); ctx.fill(); }
    // opaque fillStyle: canvas emoji take their alpha from the fill color
    ctx.fillStyle = '#ffffff'; ctx.font = '40px ' + EMOJI; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const [e, x] of KELP) ctx.fillText(e, x, seabed - 6);
  }
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  // glowing shells & stars
  for (const c of s.collectibles) {
    const y = c.y - cam; if (y < -50 || y > H + 50) continue;
    const bob = Math.sin(t * 2.1 + c.phase) * 5, glow = 30 + Math.sin(t * 3 + c.phase) * 2.5;
    ctx.fillStyle = c.star ? 'rgba(255,236,150,0.2)' : 'rgba(190,245,255,0.18)';
    ctx.beginPath(); ctx.arc(c.x, y + bob, glow, 0, PI2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = (c.star ? 32 : 36) + 'px ' + EMOJI;
    ctx.fillText(c.star ? '⭐' : '🐚', c.x, y + bob);
  }
  // jellies & eels
  for (const h of s.hazards) {
    const y = h.y - cam; if (y < -80 || y > H + 80) continue;
    if (h.kind === 'jelly') {
      ctx.fillStyle = 'rgba(255,170,220,0.2)';
      ctx.beginPath(); ctx.arc(h.x, y, 33, 0, PI2); ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = '38px ' + EMOJI;
      ctx.fillText('🎐', h.x, y);
    } else {
      const dir = h.dir || 1;
      ctx.strokeStyle = '#8ce8c9'; ctx.lineWidth = 11; ctx.lineCap = 'round';
      ctx.beginPath();
      for (let i = 0; i <= 7; i++) {
        const bx = h.x - dir * i * 13, by = y + Math.sin(t * 5 + i * 0.9 + h.phase) * (3 + i * 1.5);
        if (i === 0) ctx.moveTo(bx, by); else ctx.lineTo(bx, by);
      }
      ctx.stroke();
      ctx.fillStyle = 'rgba(150,255,220,0.16)';
      ctx.beginPath(); ctx.arc(h.x, y, 34, 0, PI2); ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = '34px ' + EMOJI;
      ctx.save(); ctx.translate(h.x, y); if (dir < 0) ctx.scale(-1, 1); ctx.fillText('🐍', 0, 0); ctx.restore();
    }
  }
  // the octopus diver (blinks while invulnerable, inside a soft bubble ring)
  const dy = d.y - cam, blink = s.invuln > 0 && Math.floor(t * 12) % 2 === 0;
  ctx.save(); ctx.globalAlpha = blink ? 0.42 : 1; ctx.fillStyle = '#ffffff';
  ctx.translate(d.x, dy + Math.sin(t * 3) * 3);
  ctx.rotate(clamp(d.vx, -1, 1) * 0.16);
  ctx.font = '46px ' + EMOJI;
  ctx.fillText('🐙', 0, 0);
  ctx.restore();
  if (s.invuln > 0) {
    ctx.strokeStyle = 'rgba(160,240,255,' + (0.45 + 0.25 * Math.sin(t * 10)).toFixed(2) + ')';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(d.x, dy, 35, 0, PI2); ctx.stroke();
  }
  // floating score pop-ups
  ctx.font = '800 ' + Math.round(22 * tk) + 'px ' + FONT;
  for (const f of s.floats) {
    ctx.globalAlpha = clamp(f.t / 0.5, 0, 1); ctx.fillStyle = f.color;
    ctx.fillText(f.text, clamp(f.x, 140, W - 140), f.y - cam);
  }
  ctx.globalAlpha = 1;
  // toast pill
  if (s.toast) {
    ctx.globalAlpha = clamp(s.toast.t / 0.35, 0, 1);
    const ty = 24 + 26 * tk, w = Math.min(W - 30, (s.toast.text.length * 12 + 64) * tk);
    ctx.font = '800 ' + Math.round(24 * tk) + 'px ' + FONT;
    ctx.fillStyle = 'rgba(7, 32, 60, 0.62)';
    ctx.beginPath(); ctx.ellipse(W / 2, ty, w / 2, 26 * tk, 0, 0, PI2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillText(s.toast.text, W / 2, ty + 1);
    ctx.globalAlpha = 1;
  }
  // gentle first-dive hint
  if (s.hint && !s.over) {
    const hy = H - 20 - 26 * tk;
    ctx.fillStyle = 'rgba(7, 32, 60, 0.55)';
    ctx.beginPath(); ctx.ellipse(W / 2, hy, 268 * tk, 26 * tk, 0, 0, PI2); ctx.fill();
    ctx.font = '800 ' + Math.round(22 * tk) + 'px ' + FONT;
    ctx.fillStyle = '#ffffff';
    ctx.fillText('Hold ▼ Dive or press ↓ to go underwater!', W / 2, hy + 1);
  }
}

// ---------- input: keyboard + hold buttons ----------
function setInput(key, value) { if (state && !state.over) state.input[key] = value; }
function releaseAll() {
  if (state) { state.input.up = false; state.input.down = false; state.input.left = false; state.input.right = false; }
  ['#btn-left', '#btn-right', '#btn-down', '#btn-up'].forEach((sel) => { const el = $(sel); if (el && el.classList) el.classList.remove('held'); });
}
function bindHold(el, key) {
  if (!el) return;
  const down = (e) => {
    if (e && e.preventDefault) e.preventDefault();
    el.classList.add('held');
    if (el.setPointerCapture && e && e.pointerId !== undefined) { try { el.setPointerCapture(e.pointerId); } catch (err) { /* not supported */ } }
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
bindHold($('#btn-left'), 'left'); bindHold($('#btn-right'), 'right'); bindHold($('#btn-down'), 'down'); bindHold($('#btn-up'), 'up');

const KEYMAP = { ArrowDown: 'down', s: 'down', S: 'down', ArrowUp: 'up', w: 'up', W: 'up', ArrowLeft: 'left', a: 'left', A: 'left', ArrowRight: 'right', d: 'right', D: 'right' };
document.addEventListener('keydown', (e) => {
  if (!state) return;
  const tag = e.target && e.target.tagName ? String(e.target.tagName).toUpperCase() : '';
  if (tag === 'SELECT' || tag === 'INPUT' || tag === 'TEXTAREA') return;
  const k = KEYMAP[e.key]; if (!k) return;
  e.preventDefault();
  setInput(k, true);
});
document.addEventListener('keyup', (e) => { const k = KEYMAP[e.key]; if (k) setInput(k, false); });
window.addEventListener('blur', releaseAll);
document.addEventListener('visibilitychange', () => { if (document.hidden) releaseAll(); if (state) state.last = null; });

initGameFrame({
  title: 'Deep Sea Dive',
  emoji: '🐙',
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
