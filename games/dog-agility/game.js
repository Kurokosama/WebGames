'use strict';

let state = null;

/* ================================================================
   Dog Agility — a side-view pet course. Jump hurdles (SPACE / ↑ /
   click), duck under branches (↓) and tap ↑ ↓ ↑ in turn through
   weave gates. Bones are treats = points; finishing fast earns a
   time bonus. Bumps slow the pup down and cost one of 3 hearts.
   ================================================================ */
const BEST_KEY = 'best-dog-agility'; const W = 900, H = 500, GROUND_Y = 392, DOG_X = 188; const FONT = '"Baloo 2", "Trebuchet MS", "Segoe UI", sans-serif';
// types: H = hurdle (jump), B = branch (duck), W = weave gate (alternate taps).
const DIFFS = {
  easy:   { length: 4200, speed: 168, weaveSeq: 2, types: 'HBWHBWHBH', jumpV: 620, gravity: 1700 },
  medium: { length: 4500, speed: 196, weaveSeq: 3, types: 'HWBHWHBWHBH', jumpV: 620, gravity: 1700 },
  hard:   { length: 4800, speed: 224, weaveSeq: 4, types: 'HWBHWBHWBHWHB', jumpV: 620, gravity: 1700 }
}; const SPARK_COLORS = ['#fff4cf', '#ffd166', '#8be0c4', '#ffb3c7', '#a7e3ff']; let canvasEl = null, ctx = null, rafId = 0, generation = 0;

/* ---------------- timers: one tracked rAF loop ---------------- */
function stopLoop() { if (rafId) cancelAnimationFrame(rafId); rafId = 0; }
function clearTimers() { stopLoop(); }
function startLoop() {
  stopLoop(); if (!state || !ctx) return; const gen = state.gen; let last = 0; const step = (ts) => {
    if (!state || state.gen !== gen) return; const now = typeof ts === 'number' && Number.isFinite(ts) ? ts : last + 16; const dt = last ? Math.min(0.05, Math.max(0, (now - last) / 1000)) : 0.016;
    last = now; update(dt); draw(); const live = state && state.gen === gen && (state.phase === 'play' || state.phase === 'finish'); rafId = live ? requestAnimationFrame(step) : 0;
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
function setText(id, value) {
  const el = document.getElementById(id), s = String(value); if (el && el.textContent !== s) el.textContent = s;
}
function syncHud() {
  const S = state; if (!S) return; setText('hearts', '❤️'.repeat(S.hearts) + '🤍'.repeat(Math.max(0, S.maxHearts - S.hearts))); setText('treats', S.treats); setText('weaves', S.weaves);
  setText('time', S.t.toFixed(1) + 's'); setText('best', S.best);
}
function clearHeld() {
  ['btn-duck', 'btn-jump'].forEach((id) => { const el = document.getElementById(id); if (el) el.classList.remove('held'); });
}

/* ---------------- course ---------------- */
function buildCourse(c) {
  const obstacles = [], bones = [], n = c.types.length; const first = 640, last = c.length - 220, gap = (last - first) / (n - 1); for (let i = 0; i < n; i++) {
    const ch = c.types[i], x = first + gap * i; const type = ch === 'H' ? 'hurdle' : ch === 'B' ? 'branch' : 'weave'; const ob = { type, x, done: false, cleared: false, half: 0, seq: 0, taps: [] };
    if (type === 'weave') { ob.seq = c.weaveSeq; ob.half = 52 + 34 * ob.seq; }
    obstacles.push(ob); if (type === 'hurdle') bones.push({ x, h: 108, taken: false });
    else if (type === 'branch') bones.push({ x, h: 24, taken: false });
    else bones.push({ x: x - ob.half - 70, h: 24, taken: false }); if (i > 0 && c.types[i - 1] !== 'W') bones.push({ x: x - gap / 2, h: 24, taken: false });
  }
  bones.push({ x: 280, h: 24, taken: false }, { x: 460, h: 24, taken: false }); bones.sort((a, b) => a.x - b.x); return { obstacles, bones };
}

/* ---------------- lifecycle ---------------- */
function init(diff, autoStart) {
  clearTimers(); generation += 1; const gen = generation; const key = DIFFS[diff] ? diff : 'easy', c = DIFFS[key]; const course = buildCourse(c); const trees = [], clouds = [];
  for (let i = 0; i < 10; i++) trees.push({ x: 140 + i * 320 + (i % 3) * 70, s: 0.8 + (i % 3) * 0.16 });
  for (let i = 0; i < 6; i++) clouds.push({ x: Math.random() * (W + 200) - 100, y: 34 + Math.random() * 96, s: 0.6 + Math.random() * 0.7, v: 5 + Math.random() * 9 }); state = {
    gen, diff: key, cfg: c, phase: 'ready',
    t: 0, dist: 0, speedNow: c.speed, y: 0, vy: 0, onGround: true, duckHold: false, duckTimer: 0, duckK: 0,
    hearts: 3, maxHearts: 3, treats: 0, weaves: 0, score: 0, best: readBest(),
    slowT: 0, invuln: 0, shake: 0, flash: 0, finishT: 0, runPhase: 0, weaveHint: 0, finishTime: 0,
    obstacles: course.obstacles, bones: course.bones, particles: [], popups: [], banner: null, trees, clouds
  }; setupCanvas(); hideModal(); clearHeld(); syncHud(); draw(); if (autoStart) {
    beginRun(gen);
  } else {
    showModal('🐕 Dog Agility', 'Your pup runs on its own. Tap SPACE, ↑ or the big Jump button to hop hurdles. Tap ↓ (or Duck) to dip under leafy branches. At a weave gate, tap ↑ and ↓ in turn. Grab bones, keep three hearts, and finish the course for a time bonus!', 'Start Running', () => beginRun(gen));
  }
}
function beginRun(gen) {
  if (!state || state.gen !== gen || state.phase !== 'ready') return; const S = state; S.phase = 'play'; S.t = 0; S.banner = { text: 'Go, pup, go! Jump with ↑ or SPACE.', t: 2.2 };
  hideModal(); draw(); startLoop();
}
function addPop(worldX, y, text, color) { state.popups.push({ x: worldX, y, text, color, life: 1.0, vy: -48 }); }
function sparkle(worldX, y, n) {
  const S = state; for (let i = 0; i < n; i++) {
    S.particles.push({
      x: worldX + (Math.random() - 0.5) * 24, y: y + (Math.random() - 0.5) * 18,
      vx: -70 + Math.random() * 150, vy: -190 + Math.random() * 150,
      life: 0.55 + Math.random() * 0.4, w: 5 + Math.random() * 5, h: 4 + Math.random() * 4,
      rot: Math.random() * 6, vr: -9 + Math.random() * 18, color: SPARK_COLORS[i % SPARK_COLORS.length]
    });
  }
}
function hitObstacle(ob) {
  const S = state; if (!S || S.phase !== 'play') return; ob.done = true; S.hearts = Math.max(0, S.hearts - 1); S.slowT = 1.5; S.shake = 0.4; S.flash = 1; S.invuln = 1.6;
  S.duckTimer = 0; S.duckHold = false; S.y = 0; S.vy = 0; S.onGround = true; addPop(S.dist + 20, 250, 'Oof! Slow down', '#ffe1d6'); sparkle(S.dist + 30, 320, 8); clearHeld(); syncHud();
  if (S.hearts <= 0) loseRun();
}
function loseRun() {
  const S = state; S.phase = 'over'; stopLoop(); const score = S.treats * 10 + S.weaves * 30; S.score = score; if (score > S.best) { S.best = score; saveBest(S.best); }
  syncHud(); draw();
  showModal('🐕 Great Effort!', 'You made it ' + Math.round(S.dist / S.cfg.length * 100) + '% of the way around the course, collecting ' + S.treats + ' treats and finishing ' + S.weaves + ' weave gates for ' + score + ' points. Best: ' + S.best + '. Every pup gets better with another run!', 'Try Again', () => init(S.diff, true));
}
function finishRun() {
  const S = state; S.phase = 'finish'; S.finishT = 0; S.finishTime = S.t; S.dist = S.cfg.length; S.duckHold = false; S.duckTimer = 0; S.y = 0; S.vy = 0; S.onGround = true; S.slowT = 0;
  for (let i = 0; i < 30; i++) S.particles.push({
    x: S.dist - 120 + Math.random() * 240, y: 220 + Math.random() * 90,
    vx: -150 + Math.random() * 180, vy: -330 + Math.random() * 240,
    life: 1.2 + Math.random() * 0.5, w: 6 + Math.random() * 6, h: 4 + Math.random() * 5,
    rot: Math.random() * 6, vr: -9 + Math.random() * 18, color: SPARK_COLORS[i % SPARK_COLORS.length]
  }); syncHud();
}
function openFinishModal() {
  const S = state; if (!S || S.phase !== 'finish') return; S.phase = 'modal'; stopLoop(); const par = S.cfg.length / S.cfg.speed;
  const timeBonus = Math.max(0, Math.round((par + 6 - S.finishTime) * 20)); const heartBonus = S.hearts * 20; const score = S.treats * 10 + S.weaves * 30 + timeBonus + heartBonus; S.score = score;
  if (score > S.best) { S.best = score; saveBest(S.best); }
  syncHud(); draw(); burstConfetti();
  showModal('🏁 Course Complete!', 'Time: ' + S.finishTime.toFixed(1) + 's · Treats: ' + S.treats + ' · Weaves: ' + S.weaves + ' · Hearts left: ' + S.hearts + '. Score: ' + score + ' (treats × 10 + weaves × 30 + time bonus ' + timeBonus + ' + heart bonus ' + heartBonus + '). Best: ' + S.best + '!', 'Run Again', () => init(S.diff, true));
}

/* ---------------- actions ---------------- */
function weaveTap(dir) {
  const S = state; if (!S || S.phase !== 'play') return false; let hit = false;
  for (let i = 0; i < S.obstacles.length; i++) {
    const ob = S.obstacles[i]; if (ob.done || ob.type !== 'weave') continue; const ahead = ob.x - S.dist; if (ahead > ob.half + 60) break; if (ahead < -ob.half) continue;
    hit = true; const want = ob.taps.length % 2 === 0 ? 1 : -1; if (dir !== want) { S.weaveHint = 0.3; break; }
    ob.taps.push(dir); sparkle(S.dist + 40, 300, 3); if (ob.taps.length >= ob.seq) {
      ob.done = true; S.weaves += 1; addPop(ob.x, 250, 'Weave! +30', '#fff4cf'); sparkle(ob.x, 280, 10); syncHud();
    }
    break;
  }
  return hit;
}
function pressJump() {
  const S = state; if (!S || S.phase !== 'play') return;
  // A tap inside a weave gate is a small weaving bob, not a full hurdle jump (keeps the pips visible).
  const woven = weaveTap(1); if (S.onGround) { S.vy = woven ? 260 : S.cfg.jumpV; S.onGround = false; S.y = Math.max(S.y, 0.01); }
}
function pressDuck() {
  const S = state; if (!S || S.phase !== 'play') return;
  const woven = weaveTap(-1); S.duckTimer = woven ? 0.3 : 0.9;
}

/* ---------------- simulation ---------------- */
function update(dt) {
  const S = state; if (!S) return; updateFx(dt); if (S.phase === 'finish') {
    S.finishT += dt; if (S.finishT >= 0.9) openFinishModal(); return;
  }
  if (S.phase !== 'play') return; const c = S.cfg; S.t += dt; S.shake = Math.max(0, S.shake - dt); S.flash = Math.max(0, S.flash - dt * 2.5); S.invuln = Math.max(0, S.invuln - dt);
  S.slowT = Math.max(0, S.slowT - dt); S.duckTimer = Math.max(0, S.duckTimer - dt); S.weaveHint = Math.max(0, S.weaveHint - dt); S.speedNow = c.speed * (S.slowT > 0 ? 0.52 : 1);
  S.dist += S.speedNow * dt; S.runPhase += S.speedNow * dt * 0.045; const ducking = S.duckHold || S.duckTimer > 0; S.duckK += ((ducking ? 1 : 0) - S.duckK) * Math.min(1, dt * 16);

  // jump arc
  if (!S.onGround) {
    S.vy -= c.gravity * dt; S.y += S.vy * dt; if (S.y <= 0) { S.y = 0; S.vy = 0; S.onGround = true; }
  }

  // obstacles: the dog clears a hurdle / branch if it is high / ducking at any
  // moment while the obstacle passes through its body (a forgiving window).
  for (let i = 0; i < S.obstacles.length; i++) {
    const ob = S.obstacles[i]; if (ob.done) continue; const dx = ob.x - S.dist; if (dx > 420) break; if (dx < -420) continue; if (ob.type === 'weave') {
      if (dx < -ob.half) {
        ob.done = true; if (ob.taps.length < ob.seq && S.invuln <= 0) hitObstacle(ob);
      }
    } else {
      if (!ob.cleared && dx <= 56 && dx >= -62) {
        if (ob.type === 'hurdle' && S.y > 50) { ob.cleared = true; addPop(S.dist + 42, 292, 'Clear!', '#fff4cf'); sparkle(S.dist + 30, 300, 4); }
        else if (ob.type === 'branch' && ducking) { ob.cleared = true; addPop(S.dist + 42, 292, 'Duck!', '#fff4cf'); sparkle(S.dist + 30, 300, 4); }
      }
      if (dx < -62) {
        ob.done = true; if (!ob.cleared && S.invuln <= 0) hitObstacle(ob);
      }
    }
    if (S.phase !== 'play') return;
  }

  // bones: ground bones are collected on the run; high bones need a jump
  for (let i = 0; i < S.bones.length; i++) {
    const b = S.bones[i]; if (b.taken) continue; const dx = b.x - S.dist; if (dx > 120) break; if (dx < -40) continue; const reachable = b.h <= 40 || (b.h >= S.y + 16 && b.h <= S.y + 92);
    if (dx <= 58 && dx >= -30 && reachable) {
      b.taken = true; S.treats += 1; addPop(b.x, 268, '+10', '#fff4cf'); sparkle(b.x, b.h < 60 ? 340 : 280, 5);
    }
  }

  if (S.dist >= c.length) { finishRun(); return; }
  syncHud();
}

function updateFx(dt) {
  const S = state; if (S.banner) { S.banner.t -= dt; if (S.banner.t <= 0) S.banner = null; }
  for (let i = 0; i < S.clouds.length; i++) {
    const c = S.clouds[i]; c.x += c.v * dt; if (c.x > W + 160) c.x = -160;
  }
  for (let i = S.particles.length - 1; i >= 0; i--) {
    const p = S.particles[i]; p.vy += 430 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt; p.life -= dt; if (p.life <= 0) S.particles.splice(i, 1);
  }
  for (let i = S.popups.length - 1; i >= 0; i--) {
    const p = S.popups[i]; p.y += p.vy * dt; p.life -= dt; if (p.life <= 0) S.popups.splice(i, 1);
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
  ctx.lineWidth = Math.max(5, size / 5.5); ctx.strokeStyle = outline; ctx.strokeText(str, x, y); ctx.fillStyle = color; ctx.fillText(str, x, y);
}
function wrap(v, m) { return ((v % m) + m) % m; }
function weaveString(n) {
  let s = ''; for (let k = 0; k < n; k++) s += (k % 2 ? '↓' : '↑') + (k < n - 1 ? ' ' : ''); return s;
}
function pillWidth(text, size) {
  let w = 40; for (const ch of text) {
    const cp = ch.codePointAt(0); w += cp > 0x2500 ? size * 1.05 : size * 0.58;
  }
  return Math.min(860, w);
}
function nextObstacle(S) {
  for (let i = 0; i < S.obstacles.length; i++) if (!S.obstacles[i].done) return S.obstacles[i]; return null;
}

/* ---------------- scene ---------------- */
function drawSky(S) {
  const g = ctx; const sky = g.createLinearGradient(0, 0, 0, GROUND_Y); sky.addColorStop(0, '#8fd4ff'); sky.addColorStop(0.55, '#cdeeff'); sky.addColorStop(1, '#f4f9df');
  g.fillStyle = sky; g.fillRect(0, 0, W, GROUND_Y + 30); const sunG = g.createRadialGradient(792, 68, 8, 792, 68, 110);
  sunG.addColorStop(0, 'rgba(255, 240, 160, 0.95)'); sunG.addColorStop(0.35, 'rgba(255, 229, 130, 0.4)'); sunG.addColorStop(1, 'rgba(255, 229, 130, 0)');
  g.fillStyle = sunG; g.fillRect(680, -42, 230, 220); circle(792, 68, 38, '#ffe58a'); circle(792, 68, 29, '#fff3b8'); for (let i = 0; i < S.clouds.length; i++) {
    const c = S.clouds[i]; g.save(); g.translate(c.x, c.y); g.scale(c.s, c.s); g.fillStyle = 'rgba(255, 255, 255, 0.92)'; g.beginPath();
    g.arc(-34, 4, 24, 0, Math.PI * 2); g.arc(0, -12, 32, 0, Math.PI * 2); g.arc(36, 2, 24, 0, Math.PI * 2); g.arc(0, 14, 32, 0, Math.PI * 2); g.fill(); g.restore();
  }
}
function drawHills(S) {
  const g = ctx; for (let layer = 0; layer < 2; layer++) {
    const par = layer ? 0.32 : 0.16, base = layer ? 356 : 330, amp = layer ? 26 : 42, off = S.dist * par; g.beginPath(); g.moveTo(0, GROUND_Y + 20); for (let x = 0; x <= W; x += 30) {
      const y = base - Math.sin((x + off) * (layer ? 0.008 : 0.0055)) * amp - Math.sin((x + off) * 0.0021 + layer) * amp * 0.45; g.lineTo(x, y);
    }
    g.lineTo(W, GROUND_Y + 20); g.closePath(); g.fillStyle = layer ? '#9ed88e' : '#c2e7b3'; g.fill();
  }
}
function drawTrees(S) {
  const g = ctx; for (let i = 0; i < S.trees.length; i++) {
    const tr = S.trees[i], x = wrap(tr.x - S.dist * 0.58, 1080) - 80; if (x < -100 || x > W + 100) continue; const s = tr.s; fillRR(x - 8 * s, GROUND_Y - 70 * s, 16 * s, 76 * s, 6 * s, '#8a5a3c');
    circle(x - 26 * s, GROUND_Y - 88 * s, 34 * s, '#5cab5a'); circle(x + 24 * s, GROUND_Y - 82 * s, 32 * s, '#6dbb63'); circle(x, GROUND_Y - 118 * s, 38 * s, '#4e9e53');
    circle(x - 14 * s, GROUND_Y - 128 * s, 12 * s, 'rgba(255,255,255,0.14)');
  }
}
function drawFence(S) {
  const g = ctx; const off = wrap(S.dist * 0.8, 52); g.fillStyle = 'rgba(255, 255, 255, 0.88)'; for (let x = -52 - off; x < W + 52; x += 52) {
    g.beginPath(); g.moveTo(x + 8, GROUND_Y); g.lineTo(x + 8, 348); g.lineTo(x + 17, 332); g.lineTo(x + 26, 348); g.lineTo(x + 26, GROUND_Y); g.closePath(); g.fill();
  }
  g.fillRect(0, 356, W, 6); g.fillRect(0, 374, W, 6); g.fillStyle = 'rgba(160, 190, 190, 0.35)'; g.fillRect(0, 362, W, 2);
}
function drawGround(S) {
  const g = ctx; const gr = g.createLinearGradient(0, GROUND_Y, 0, H); gr.addColorStop(0, '#86cf6f'); gr.addColorStop(0.25, '#6dbb60'); gr.addColorStop(1, '#3f8f4c');
  g.fillStyle = gr; g.fillRect(0, GROUND_Y, W, H - GROUND_Y); g.fillStyle = '#a7e08a'; g.fillRect(0, GROUND_Y, W, 5); g.fillStyle = 'rgba(30, 80, 46, 0.18)'; g.fillRect(0, GROUND_Y + 5, W, 4);
  g.lineCap = 'round'; g.lineWidth = 3; for (let i = 0; i < 34; i++) {
    const x = wrap(i * 131 + 37 - S.dist, W + 80) - 40; const y = 418 + (i % 5) * 15; g.strokeStyle = 'rgba(35, 104, 54, 0.45)';
    g.beginPath(); g.moveTo(x, y); g.lineTo(x - 5, y - 10); g.moveTo(x, y); g.lineTo(x + 1, y - 13); g.moveTo(x, y); g.lineTo(x + 6, y - 9); g.stroke();
    if (i % 4 === 0) { circle(x + 34, y + 10, 4.5, i % 8 === 0 ? '#fff4cf' : '#ffb3c7'); circle(x + 34, y + 10, 2, '#f6c453'); }
  }
  g.fillStyle = 'rgba(255, 255, 255, 0.17)'; for (let i = 0; i < 14; i++) {
    const x = wrap(i * 96 - S.dist, W + 96) - 48; fillRR(x, GROUND_Y + 62, 40, 6, 3, 'rgba(255, 255, 255, 0.17)');
  }
}
function drawBones(S) {
  const g = ctx; for (let i = 0; i < S.bones.length; i++) {
    const b = S.bones[i]; if (b.taken) continue; const sx = DOG_X + b.x - S.dist; if (sx < -30 || sx > W + 30) continue; const wob = Math.sin(S.t * 4 + i * 1.3) * 2.5;
    const y = GROUND_Y - b.h + wob, s = b.h > 60 ? 1.15 : 1.0; g.save(); g.translate(sx, y); g.rotate(-0.3); if (b.h > 60) circle(0, 0, 22, 'rgba(255, 246, 190, 0.28)');
    circle(-11 * s, -5 * s, 5.5 * s, '#fff6dc'); circle(-11 * s, 5 * s, 5.5 * s, '#fff6dc'); circle(11 * s, -5 * s, 5.5 * s, '#fff6dc'); circle(11 * s, 5 * s, 5.5 * s, '#fff6dc');
    fillRR(-12 * s, -5.5 * s, 24 * s, 11 * s, 4 * s, '#fff6dc'); g.fillStyle = 'rgba(197, 139, 61, 0.5)'; g.fillRect(-5 * s, -1.5 * s, 10 * s, 3 * s); g.restore();
  }
}
function drawObstacle(ob, S) {
  const g = ctx; const sx = DOG_X + ob.x - S.dist; const gy = GROUND_Y; const reach = ob.type === 'weave' ? ob.half + 130 : 130; if (sx < -reach || sx > W + reach) return;
  g.save(); g.translate(sx, 0); if (ob.type === 'hurdle') {
    ellipseAt(0, gy + 4, 52, 7, 'rgba(20, 60, 30, 0.2)'); fillRR(-40, gy - 60, 10, 60, 4, '#8d5a3a'); fillRR(30, gy - 60, 10, 60, 4, '#8d5a3a'); g.save(); rrect(-44, gy - 56, 88, 22, 9); g.clip();
    for (let k = 0; k < 6; k++) { g.fillStyle = k % 2 ? '#fff6e5' : '#e9655a'; g.fillRect(-44 + k * 15, gy - 56, 15, 22); }
    g.restore(); rrect(-44, gy - 56, 88, 22, 9); g.strokeStyle = '#7a3b2e'; g.lineWidth = 3; g.stroke(); if (ob.cleared) outlined('✓', 0, gy - 88, 36, '#2fae72', '#ffffff');
    fillRR(-44, gy - 128, 88, 30, 15, 'rgba(20, 40, 58, 0.82)'); label('JUMP', 0, gy - 112, 20, '#fff4cf');
  } else if (ob.type === 'branch') {
    ellipseAt(0, gy + 4, 64, 8, 'rgba(20, 60, 30, 0.2)'); g.strokeStyle = '#8a5a3c'; g.lineWidth = 14; g.lineCap = 'round';
    g.beginPath(); g.moveTo(70, 92); g.quadraticCurveTo(36, 214, -4, 282); g.stroke(); g.strokeStyle = '#a9704a'; g.lineWidth = 6;
    g.beginPath(); g.moveTo(70, 92); g.quadraticCurveTo(36, 214, -4, 282); g.stroke(); circle(-42, 292, 24, '#3f9a58'); circle(-4, 302, 26, '#4ead63'); circle(32, 294, 24, '#3f9a58');
    circle(60, 276, 22, '#5bbd6d'); circle(-66, 276, 20, '#5bbd6d'); circle(8, 292, 20, '#6fd07c'); circle(-28, 286, 8, 'rgba(255,255,255,0.18)'); circle(26, 286, 7, 'rgba(255,255,255,0.16)');
    if (ob.cleared) outlined('✓', 0, 240, 36, '#2fae72', '#ffffff'); fillRR(-44, 196, 88, 30, 15, 'rgba(20, 40, 58, 0.82)'); label('DUCK', 0, 212, 20, '#fff4cf');
  } else {
    fillRR(-ob.half, gy + 2, ob.half * 2, 16, 8, 'rgba(255, 214, 102, 0.5)'); g.strokeStyle = 'rgba(255, 246, 200, 0.85)'; g.lineWidth = 2; g.setLineDash([10, 8]);
    g.beginPath(); g.moveTo(-ob.half, gy + 10); g.lineTo(ob.half, gy + 10); g.stroke(); g.setLineDash([]); for (let side = -1; side <= 1; side += 2) {
      const px = side * ob.half; fillRR(px - 6, gy - 134, 12, 134, 5, '#f6f1e2'); for (let k = 0; k < 4; k++) fillRR(px - 6, gy - 128 + k * 31, 12, 14, 4, '#e9655a');
      circle(px, gy - 138, 7, '#f6c453');
    }
    // bunting between the poles
    g.strokeStyle = 'rgba(60, 80, 70, 0.6)'; g.lineWidth = 2; g.beginPath(); g.moveTo(-ob.half, gy - 134); g.quadraticCurveTo(0, gy - 112, ob.half, gy - 134); g.stroke(); for (let k = 1; k < 8; k++) {
      const t = k / 8, m = 1 - t; const bx = m * m * -ob.half + t * t * ob.half, by = m * m * (gy - 134) + 2 * m * t * (gy - 112) + t * t * (gy - 134); g.fillStyle = SPARK_COLORS[k % 4];
      g.beginPath(); g.moveTo(bx - 7, by); g.lineTo(bx + 7, by); g.lineTo(bx, by + 15); g.closePath(); g.fill();
    }
    // WEAVE sign + tap pips
    const pw = 138; fillRR(-pw / 2, gy - 244, pw, 34, 17, 'rgba(20, 40, 58, 0.84)'); label('WEAVE', 0, gy - 226, 24, '#fff4cf');
    const inZone = ob.x - S.dist <= ob.half + 60 && ob.x - S.dist >= -ob.half; for (let k = 0; k < ob.seq; k++) {
      const px = (k - (ob.seq - 1) / 2) * 38; const doneK = k < ob.taps.length, active = k === ob.taps.length && inZone;
      if (active) circle(px, gy - 184, 19 + Math.sin(S.t * 12) * 2, 'rgba(255, 209, 102, 0.35)'); circle(px, gy - 184, 15, doneK ? '#3fbf82' : (active ? '#ffd166' : 'rgba(20, 48, 66, 0.6)'));
      label(k % 2 ? '↓' : '↑', px, gy - 183, 23, doneK ? '#ffffff' : (active ? '#3a2a05' : 'rgba(255,255,255,0.8)'));
    }
    if (ob.cleared) outlined('✓', 0, gy - 280, 36, '#2fae72', '#ffffff');
  }
  g.restore();
}
function drawDog(S) {
  const g = ctx, d = S.duckK, air = !S.onGround; const hop = S.phase === 'finish' ? Math.abs(Math.sin(S.finishT * 9)) * 22 : 0; const feetY = GROUND_Y - S.y - hop, x = DOG_X, run = S.runPhase;
  ellipseAt(x, GROUND_Y + 6, 46 * (1 - Math.min(0.6, S.y / 260)), 8, 'rgba(20, 60, 30, 0.2)'); g.save(); g.globalAlpha = (S.invuln > 0 && Math.floor(S.t * 16) % 2 === 0) ? 0.5 : 1;
  g.translate(x, feetY + (air || hop ? 0 : -Math.abs(Math.sin(run)) * 2)); const bodyY = -46 + 20 * d, headX = 44 + 10 * d, headY = -70 + 36 * d;
  // tail
  const wag = Math.sin(S.t * 13) * 0.45; g.strokeStyle = '#d9984c'; g.lineWidth = 9; g.lineCap = 'round'; g.beginPath(); g.moveTo(-42, bodyY - 2);
  g.quadraticCurveTo(-60 - wag * 14, bodyY - 18 + 14 * d, -64 - wag * 18, bodyY - 42 + 30 * d); g.stroke();
  // four legs (tucked in the air, swinging on the ground)
  const pivotY = -30 + 10 * d, legLen = air ? 15 : 27 - 13 * d; const legs = [[-30, 0, 0], [-16, Math.PI, 0], [20, Math.PI * 0.5, 1], [34, Math.PI * 1.6, 1]]; for (let i = 0; i < legs.length; i++) {
    const front = legs[i][2], ang = air ? (front ? -0.85 : 0.85) : Math.sin(run + legs[i][1]) * 0.5; g.save(); g.translate(legs[i][0], pivotY); g.rotate(ang);
    fillRR(-5.5, 0, 11, legLen, 5, i < 2 ? '#d9984c' : '#e2a056'); circle(0, legLen - 1, 6.5, '#f8d9a5'); g.restore();
  }
  // body, belly, chest, collar
  ellipseAt(-4, bodyY, 41, 22, '#e2a056'); ellipseAt(4, bodyY + 9, 27, 11, '#f8d9a5'); circle(30, bodyY - 6, 19, '#e2a056'); g.strokeStyle = '#e2513f'; g.lineWidth = 6;
  g.beginPath(); g.moveTo(28, bodyY - 16); g.lineTo(42, bodyY - 2); g.stroke(); circle(37, bodyY + 6, 5, '#ffd166');
  // head, snout, nose, smile, eye, ear
  circle(headX, headY, 19, '#e8a95d'); ellipseAt(headX + 15, headY + 6, 15, 10, '#f8d9a5'); circle(headX + 28, headY + 3, 4.5, '#3a2a25'); g.strokeStyle = '#8a5a3c'; g.lineWidth = 2;
  g.beginPath(); g.arc(headX + 18, headY + 10, 6, 0.1 * Math.PI, 0.9 * Math.PI); g.stroke(); circle(headX + 6, headY - 5, 3, '#3a2a25'); circle(headX + 7, headY - 6, 1.1, '#ffffff');
  g.save(); g.translate(headX - 11, headY - 12); g.rotate(air ? -0.5 : 0.25 + d * 0.5); ellipseAt(-3, 12, 8.5, 16, '#b9773a'); g.restore(); g.restore(); if (S.invuln > 0 && S.phase === 'play') {
    g.strokeStyle = 'rgba(80, 190, 240, ' + (0.35 + 0.3 * Math.sin(S.t * 12)).toFixed(2) + ')'; g.lineWidth = 3; g.beginPath(); g.ellipse(x, feetY - 44, 78, 70, 0, 0, Math.PI * 2); g.stroke();
  }
}
function drawParticles(S) {
  const g = ctx; for (let i = 0; i < S.particles.length; i++) {
    const p = S.particles[i], sx = DOG_X + p.x - S.dist; if (sx < -40 || sx > W + 40) continue; g.save(); g.translate(sx, p.y); g.rotate(p.rot); g.globalAlpha = Math.min(1, p.life * 2);
    g.fillStyle = p.color; g.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); g.restore();
  }
  g.globalAlpha = 1; for (let i = 0; i < S.popups.length; i++) {
    const p = S.popups[i], sx = DOG_X + p.x - S.dist; g.globalAlpha = Math.max(0, Math.min(1, p.life * 1.6));
    outlined(p.text, Math.max(90, Math.min(W - 90, sx)), p.y, 28, p.color, 'rgba(20, 48, 60, 0.9)');
  }
  g.globalAlpha = 1;
}
function drawOverlay(S) {
  const g = ctx, c = S.cfg;
  // top progress bar
  fillRR(250, 14, 400, 20, 10, 'rgba(20, 45, 60, 0.25)'); const frac = Math.max(0.02, Math.min(1, S.dist / c.length)); fillRR(250, 14, 400 * frac, 20, 10, '#4caf9b'); const px = 250 + 400 * frac;
  circle(px, 24, 12, '#ffffff'); circle(px, 24, 6, '#e9655a'); label('START', 240, 25, 18, '#1c4254', 'right'); label('FINISH', 660, 25, 18, '#1c4254', 'left');

  // banner (start of run / outcome banners)
  if (S.banner && S.banner.t > 0) {
    const w = pillWidth(S.banner.text, 26); g.globalAlpha = Math.min(1, S.banner.t * 2); fillRR(450 - w / 2, 40, w, 44, 22, 'rgba(20, 40, 58, 0.8)'); label(S.banner.text, 450, 63, 26, '#fff4cf');
    g.globalAlpha = 1;
  }

  if (S.phase === 'play') {
    const ob = nextObstacle(S); if (ob) {
      const dx = ob.x - S.dist; if (dx < 560) {
        let text = ''; if (ob.type === 'hurdle') text = 'HURDLE ahead — JUMP!';
        else if (ob.type === 'branch') text = 'BRANCH ahead — DUCK!';
        else text = 'WEAVE gate — tap ' + weaveString(ob.seq); const w = pillWidth(text, 24); fillRR(450 - w / 2, 94, w, 42, 21, 'rgba(20, 45, 65, 0.84)'); label(text, 450, 116, 24, '#fff4cf');
      }
      const win = c.speed * 0.55 + 56; if (ob.type === 'hurdle' && dx <= win && dx > -70) {
        outlined('JUMP!', 250, 176, 52, '#fff4cf', '#1f4e6b');
      } else if (ob.type === 'branch' && dx <= win && dx > -70) {
        outlined('DUCK!', 250, 176, 52, '#fff4cf', '#1f4e6b');
      }
    }
    if (S.weaveHint > 0) outlined('Tap the arrow shown!', 450, 170, 32, '#ffe1a8', '#5c2f38');
  } else if (S.phase === 'finish') {
    outlined('🏁 Course Complete!', 450, 186, 54, '#fff4cf', '#1f4e6b');
  } else if (S.phase === 'over') {
    outlined('Good try, pup!', 450, 186, 50, '#fff4cf', '#1f4e6b');
  }

  // hit flash vignette
  if (S.flash > 0) {
    const a = Math.min(0.4, S.flash * 0.4); const gl = g.createLinearGradient(0, 0, 110, 0); gl.addColorStop(0, 'rgba(230, 70, 70, ' + a.toFixed(3) + ')'); gl.addColorStop(1, 'rgba(230, 70, 70, 0)');
    g.fillStyle = gl; g.fillRect(0, 0, 110, H); const gr2 = g.createLinearGradient(W, 0, W - 110, 0);
    gr2.addColorStop(0, 'rgba(230, 70, 70, ' + a.toFixed(3) + ')'); gr2.addColorStop(1, 'rgba(230, 70, 70, 0)'); g.fillStyle = gr2; g.fillRect(W - 110, 0, 110, H);
  }
}

function draw() {
  const S = state; if (!S || !ctx) return; const g = ctx; g.save(); if (S.shake > 0) g.translate((Math.random() - 0.5) * 10 * S.shake * 2.5, (Math.random() - 0.5) * 8 * S.shake * 2.5);
  drawSky(S); drawHills(S); drawTrees(S); drawFence(S); drawGround(S); const vis = [];
  for (let i = 0; i < S.obstacles.length; i++) { const ob = S.obstacles[i]; if (ob.x - S.dist > -600 && ob.x - S.dist < 700) vis.push(ob); }
  for (let i = 0; i < vis.length; i++) drawObstacle(vis[i], S); drawBones(S); drawDog(S); drawParticles(S); g.restore(); drawOverlay(S);
}

/* ---------------- input ---------------- */
function actionKey(e) {
  const code = e.code || '', key = (e.key || '').toLowerCase(); if (code === 'Space' || code === 'ArrowUp' || code === 'KeyW' || key === ' ' || key === 'arrowup' || key === 'w') return 'up';
  if (code === 'ArrowDown' || code === 'KeyS' || key === 'arrowdown' || key === 's') return 'down'; return null;
}
document.addEventListener('keydown', (e) => {
  const a = actionKey(e); if (!a || !state || state.phase !== 'play') return; if (e.preventDefault) e.preventDefault(); if (a === 'up') { if (!e.repeat) pressJump(); }
  else { state.duckHold = true; if (!e.repeat) pressDuck(); }
}); document.addEventListener('keyup', (e) => {
  if (actionKey(e) === 'down' && state) state.duckHold = false;
}); window.addEventListener('blur', () => {
  if (state) state.duckHold = false; clearHeld();
});

function bindPress(id, onDown, onUp) {
  const el = document.getElementById(id); if (!el) return;
  el.addEventListener('pointerdown', (e) => { if (e && e.preventDefault) e.preventDefault(); el.classList.add('held'); if (onDown) onDown(); });
  const up = () => { el.classList.remove('held'); if (onUp) onUp(); }; el.addEventListener('pointerup', up); el.addEventListener('pointerleave', up); el.addEventListener('pointercancel', up);
}
bindPress('btn-jump', pressJump, null); bindPress('btn-duck', () => { if (state && state.phase === 'play') { state.duckHold = true; pressDuck(); } }, () => { if (state) state.duckHold = false; });
const tapCanvas = document.getElementById('canvas'); if (tapCanvas) tapCanvas.addEventListener('pointerdown', (e) => { if (e && e.preventDefault) e.preventDefault(); pressJump(); });

initGameFrame({
  title: 'Dog Agility',
  emoji: '🐕',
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
