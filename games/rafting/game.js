'use strict';

/* Rapids Raft — steer down the river, dodge rocks and logs, and ride the current. */

const RW = 960, RH = 560;
const RAFT_Y = 410;            // the raft floats in the lower third of the river
const MAX_LIVES = 3; const TAU = Math.PI * 2;
const BEST_KEY = 'best-rafting';
const EMOJI_FONT = '"Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';
const UI_FONT = '"Baloo 2", "Comic Sans MS", "Segoe UI", sans-serif';

const DIFFS = {
  easy: {
    startSpeed: 150, maxSpeed: 330, ramp: 1.6, startInterval: 0.95, minInterval: 0.58,
    pull: 240, pullRange: 240, logDrift: 44, bankAmp: 0, accel: 3000, maxVx: 500,
    extraChance: 0.10, heartEvery: [13, 20]
  },
  medium: {
    startSpeed: 185, maxSpeed: 440, ramp: 3.0, startInterval: 0.80, minInterval: 0.44,
    pull: 440, pullRange: 300, logDrift: 88, bankAmp: 0, accel: 3400, maxVx: 580,
    extraChance: 0.24, heartEvery: [15, 23]
  },
  hard: {
    startSpeed: 220, maxSpeed: 560, ramp: 4.6, startInterval: 0.66, minInterval: 0.34,
    pull: 760, pullRange: 360, logDrift: 164, bankAmp: 124, accel: 3800, maxVx: 660,
    extraChance: 0.40, heartEvery: [15, 23]
  }
};

const canvas = $('#canvas'); const ctx = canvas.getContext('2d');
canvas.width = RW; canvas.height = RH;

let state = null; let rafId = 0;
let lastT = 0; let best = readBest();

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

// ---------------------------------------------------------------- river + state
// Green banks: straight on easy/medium, gently curving inward on hard.
function bankAt(s, y) {
  const amp = s.cfg.bankAmp; if (!amp) return { l: 30, r: RW - 30 };
  return {
    l: 22 + amp * (0.55 + 0.45 * Math.sin(y * 0.011 + s.t * 0.55)),
    r: RW - 22 - amp * (0.55 + 0.45 * Math.sin(y * 0.012 + s.t * 0.6 + 2.4))
  };
}
function spawnRange(s, type) {
  const m = s.cfg.bankAmp ? 208 : 116; return type === 'log' ? [m + 84, RW - m - 84] : [m, RW - m];
}

function makeState(diff) {
  const cfg = DIFFS[diff];
  return {
    diff, cfg, t: 0, speed: cfg.startSpeed,
    dist: 0, cratePts: 0, crates: 0, lives: MAX_LIVES,
    invuln: 0, shake: 0, over: false, newBest: false,
    raft: { x: RW / 2, vx: 0, tilt: 0, bob: 0 },
    keys: { left: false, right: false }, drag: null,
    items: [], pops: [], spray: [],
    spawnTimer: 0.9, heartTimer: rnd(8, 12), nextMile: 100,
    toast: { text: 'Steer with ← → or drag!', t: 2.4 }
  };
}

// No setTimeout/setInterval is used anywhere: the rAF loop is the only scheduled work.
function newRun(diff) {
  cancelAnimationFrame(rafId); rafId = 0; if (typeof hideModal === 'function') hideModal();
  state = makeState(diff); lastT = 0;
  updateHud(state); draw();
  rafId = requestAnimationFrame(frame);
}
function init(diff) { if (!DIFFS[diff]) diff = 'easy'; newRun(diff); }

function frame(now) {
  if (!state) return; if (!lastT) lastT = now;
  let dt = (now - lastT) / 1000; lastT = now;
  if (!(dt > 0)) dt = 0; if (dt > 0.05) dt = 0.05;
  if (!state.over) update(dt); draw();
  if (state && !state.over) rafId = requestAnimationFrame(frame);
  else rafId = 0;
}

function currentScore(s) { return Math.floor(s.dist / 10) + s.cratePts; }

// ---------------------------------------------------------------- spawning
function spawnOne(s, type, y) {
  const range = spawnRange(s, type);
  const e = {
    type, x: rnd(range[0], range[1]), y, age: 0, wob: rnd(0, TAU), dead: false,
    pulling: false, vx: 0, r: 20, hw: 50, hh: 13
  };
  if (type === 'log') e.vx = (Math.random() < 0.5 ? -1 : 1) * s.cfg.logDrift; s.items.push(e);
  return e;
}

function spawnWave(s) {
  const r = Math.random(); const type = r < 0.46 ? 'rock' : r < 0.72 ? 'log' : r < 0.86 ? 'whirl' : 'crate';
  const first = spawnOne(s, type, -44);
  if (Math.random() < s.cfg.extraChance) {
    const r2 = Math.random(); const t2 = r2 < 0.55 ? 'rock' : r2 < 0.82 ? 'log' : 'whirl';
    const second = spawnOne(s, t2, -124);
    if (Math.abs(second.x - first.x) < 140) {
      const range = spawnRange(s, t2); second.x = clamp(first.x + 208, range[0], range[1]);
      if (Math.abs(second.x - first.x) < 128) second.x = clamp(first.x - 208, range[0], range[1]);
    }
  }
}

// ---------------------------------------------------------------- update
function stepRaft(s, dt) {
  const r = s.raft, cfg = s.cfg; let dir = 0;
  if (s.keys.left) dir -= 1; if (s.keys.right) dir += 1;
  if (s.drag) {
    const want = clamp((s.drag.target - r.x) * 11, -cfg.maxVx * 1.25, cfg.maxVx * 1.25);
    r.vx += (want - r.vx) * Math.min(1, dt * 14);
  } else if (dir) {
    r.vx = clamp(r.vx + dir * cfg.accel * dt, -cfg.maxVx, cfg.maxVx);
  } else {
    r.vx *= Math.exp(-dt * 9);
  }
  for (const e of s.items) {
    e.pulling = false; if (e.type !== 'whirl' || e.dead) continue;
    const dx = e.x - r.x, dy = e.y - RAFT_Y; const d = Math.hypot(dx, dy);
    if (d < cfg.pullRange && d > 1) {
      r.vx += (dx / d) * cfg.pull * (1 - d / cfg.pullRange) * dt; e.pulling = true;
    }
  }
  r.vx = clamp(r.vx, -cfg.maxVx * 1.6, cfg.maxVx * 1.6); r.x += r.vx * dt;
  const b = bankAt(s, RAFT_Y), half = 20;
  if (r.x < b.l + half) { r.x = b.l + half; if (r.vx < 0) r.vx = 0; }
  if (r.x > b.r - half) { r.x = b.r - half; if (r.vx > 0) r.vx = 0; }
  if (s.drag) s.drag.target = clamp(s.drag.target, b.l + half, b.r - half);
  const tilt = clamp(r.vx / cfg.maxVx, -1, 1) * 0.28; r.tilt += (tilt - r.tilt) * Math.min(1, dt * 10);
  r.bob = Math.sin(s.t * 5) * 2.5;
  if (Math.random() < dt * 26) {
    s.spray.push({
      x: r.x + rnd(-16, 16), y: RAFT_Y + 22, vx: rnd(-40, 40) - r.vx * 0.15,
      vy: rnd(20, 90), t: rnd(0.25, 0.5), r: rnd(2, 4.5)
    });
  }
}

function endRun(s) {
  if (s.over) return; s.over = true; s.invuln = 0;
  const score = currentScore(s); const distM = Math.floor(s.dist / 10);
  if (score > best) { best = score; s.newBest = true; saveBest(best); }
  if (s.newBest) burstConfetti(); const title = s.newBest ? '🏆 New Best!' : '🏁 Nice paddling!';
  const text = `You traveled ${distM} m, gathered ${s.crates} crate${s.crates === 1 ? '' : 's'} and scored ${score} points! ` +
    (s.newBest ? 'That is a brand-new best — amazing paddling!' : `Your best is ${best}. Keep riding the current!`);
  showModal(title, text, 'Paddle Again', () => init(s.diff));
}

function hitObstacle(s, e) {
  if (s.over || s.invuln > 0) return; e.dead = true;
  s.lives -= 1; s.invuln = 1.5; s.shake = 0.4; s.raft.vx *= 0.4;
  s.pops.push({ x: s.raft.x, y: RAFT_Y - 28, text: '💦', t: 0.6, color: '#1f6b8f' });
  for (let i = 0; i < 9; i++) {
    s.spray.push({
      x: s.raft.x + rnd(-14, 14), y: RAFT_Y - 8, vx: rnd(-150, 150),
      vy: rnd(-230, -60), t: rnd(0.3, 0.6), r: rnd(2, 5)
    });
  }
  updateHud(s);
  if (s.lives <= 0) { endRun(s); return; }
  s.toast = { text: 'Splash! Shake it off 💪', t: 1.4 };
  // reset the danger, not the run: clear hazards right around the raft
  for (const o of s.items) {
    if (!o.dead && o.type !== 'crate' && o.type !== 'heart' && Math.abs(o.y - RAFT_Y) < 165) o.dead = true;
  }
}

function checkHits(s) {
  const r = s.raft;
  for (const e of s.items) {
    if (e.dead) continue; const dx = e.x - r.x, dy = e.y - RAFT_Y;
    if (e.type === 'crate') {
      if (Math.hypot(dx, dy) < 36) {
        e.dead = true; s.crates += 1; s.cratePts += 10;
        s.pops.push({ x: e.x, y: e.y - 10, text: '+10 🧺', t: 0.9, color: '#8a5b12' });
      }
    } else if (e.type === 'heart') {
      if (Math.hypot(dx, dy) < 38) {
        e.dead = true;
        if (s.lives < MAX_LIVES) {
          s.lives += 1; s.pops.push({ x: e.x, y: e.y - 10, text: '+1 ❤️', t: 0.9, color: '#c2452f' });
        } else {
          s.cratePts += 5; s.pops.push({ x: e.x, y: e.y - 10, text: '+5 bonus', t: 0.9, color: '#c2452f' });
        }
        updateHud(s);
      }
    } else if (s.invuln <= 0 && e.type === 'rock') {
      if (Math.hypot(dx, dy) < e.r + 15) hitObstacle(s, e);
    } else if (s.invuln <= 0 && e.type === 'log') {
      if (Math.abs(dx) < e.hw + 12 && Math.abs(dy) < e.hh + 11) hitObstacle(s, e);
    }
  }
}

function update(dt) {
  const s = state; s.t += dt;
  s.speed = Math.min(s.cfg.maxSpeed, s.cfg.startSpeed + s.cfg.ramp * s.t); s.dist += s.speed * dt;
  if (s.invuln > 0) s.invuln = Math.max(0, s.invuln - dt); if (s.shake > 0) s.shake = Math.max(0, s.shake - dt);
  if (s.toast) { s.toast.t -= dt; if (s.toast.t <= 0) s.toast = null; }

  stepRaft(s, dt);

  s.spawnTimer -= dt;
  while (s.spawnTimer <= 0) {
    spawnWave(s); const p = (s.speed - s.cfg.startSpeed) / ((s.cfg.maxSpeed - s.cfg.startSpeed) || 1);
    s.spawnTimer += (s.cfg.startInterval + (s.cfg.minInterval - s.cfg.startInterval) * p) * rnd(0.85, 1.15);
  }
  s.heartTimer -= dt;
  if (s.heartTimer <= 0) {
    spawnOne(s, 'heart', -36); s.heartTimer = rnd(s.cfg.heartEvery[0], s.cfg.heartEvery[1]);
  }

  for (let i = s.items.length - 1; i >= 0; i--) {
    const e = s.items[i];
    if (e.dead) { s.items.splice(i, 1); continue; }
    e.y += s.speed * dt; e.age += dt;
    if (e.type === 'log') {
      e.x += e.vx * dt; const b = bankAt(s, e.y), pad = e.hw - 4;
      if (e.x < b.l + pad) { e.x = b.l + pad; e.vx = Math.abs(e.vx); }
      else if (e.x > b.r - pad) { e.x = b.r - pad; e.vx = -Math.abs(e.vx); }
    } else if (e.type === 'crate' || e.type === 'heart') {
      e.x += Math.sin(e.age * 2.2 + e.wob) * 10 * dt;
    }
    if (e.y > RH + 80) s.items.splice(i, 1);
  }

  checkHits(s);
  if (s.over) { updateHud(s); return; }

  for (let i = s.pops.length - 1; i >= 0; i--) {
    const p = s.pops[i]; p.t -= dt; p.y -= 50 * dt;
    if (p.t <= 0) s.pops.splice(i, 1);
  }
  for (let i = s.spray.length - 1; i >= 0; i--) {
    const p = s.spray[i]; p.t -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 300 * dt;
    if (p.t <= 0) s.spray.splice(i, 1);
  }

  const score = currentScore(s);
  if (score > best) { best = score; s.newBest = true; saveBest(best); }
  const meters = Math.floor(s.dist / 10);
  while (meters >= s.nextMile) {
    s.toast = { text: s.nextMile + ' m! Great paddling! 🌊', t: 1.3 }; s.nextMile += 100;
  }
  updateHud(s);
}

function updateHud(s) {
  if (!s) return;
  put($('#hearts'), '❤️'.repeat(Math.max(0, s.lives)) + '🤍'.repeat(Math.max(0, MAX_LIVES - s.lives)));
  put($('#score'), String(currentScore(s))); put($('#distance'), String(Math.floor(s.dist / 10)));
  put($('#speed'), String(Math.round(s.speed / 10))); put($('#best'), String(best));
}

// ---------------------------------------------------------------- input
function pointerX(e) {
  const r = canvas.getBoundingClientRect(); return (e.clientX - r.left) * (RW / (r.width || 1));
}
canvas.addEventListener('pointerdown', (e) => {
  if (!state || state.over) return; if (e.button !== undefined && e.button !== 0) return;
  e.preventDefault(); const p = pointerX(e);
  state.drag = { id: e.pointerId, off: p - state.raft.x, target: state.raft.x };
  try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* older browsers */ }
});
canvas.addEventListener('pointermove', (e) => {
  const s = state; if (s && s.drag && s.drag.id === e.pointerId) s.drag.target = pointerX(e) - s.drag.off;
});
function endDrag(e) {
  if (state && state.drag && (e === undefined || e.pointerId === state.drag.id)) state.drag = null;
}
window.addEventListener('pointerup', endDrag); window.addEventListener('pointercancel', endDrag);
window.addEventListener('keydown', (e) => {
  const k = (e.key || '').toLowerCase(); if (!state || state.over) return;
  if (k === 'arrowleft' || k === 'a') { state.keys.left = true; e.preventDefault(); }
  else if (k === 'arrowright' || k === 'd') { state.keys.right = true; e.preventDefault(); }
});
window.addEventListener('keyup', (e) => {
  const k = (e.key || '').toLowerCase(); if (!state) return;
  if (k === 'arrowleft' || k === 'a') state.keys.left = false;
  else if (k === 'arrowright' || k === 'd') state.keys.right = false;
});
window.addEventListener('blur', () => {
  if (!state) return; state.keys.left = false; state.keys.right = false; state.drag = null;
});

// ---------------------------------------------------------------- drawing
function drawWater(s) {
  const g = ctx.createLinearGradient(0, 0, 0, RH);
  g.addColorStop(0, '#8fe0ee'); g.addColorStop(0.45, '#57c3dd'); g.addColorStop(1, '#2f9fc4');
  ctx.fillStyle = g; ctx.fillRect(-20, -20, RW + 40, RH + 40); ctx.lineCap = 'round';
  const off = s.dist % 84;
  for (let i = 0; i < 16; i++) {
    const col = (i * 97 + 24) % RW; const baseY = ((i * 131 + off) % (RH + 84)) - 84;
    const len = 18 + (i % 4) * 12; ctx.strokeStyle = 'rgba(255,255,255,0.22)'; ctx.lineWidth = 3 + (i % 2);
    ctx.beginPath(); ctx.moveTo(col, baseY); ctx.quadraticCurveTo(col + 8, baseY + len / 2, col, baseY + len); ctx.stroke();
  }
  for (let i = 0; i < 6; i++) {
    const y = ((i * 127 + off * 0.6) % (RH + 120)) - 60; const x = 70 + ((i * 173) % (RW - 140));
    ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.ellipse(x, y, 46, 16, 0, 0, TAU); ctx.stroke();
  }
}

function drawItems(s) {
  for (const e of s.items) {
    if (e.y < -80 || e.y > RH + 80) continue;
    if (e.type === 'rock') {
      ctx.fillStyle = 'rgba(15,70,100,0.22)';
      ctx.beginPath(); ctx.ellipse(e.x, e.y + 16, 25, 9, 0, 0, TAU); ctx.fill();
      emoji('🪨', e.x, e.y, 50, Math.sin(e.wob) * 0.15);
      ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.arc(e.x, e.y + 6, 25, 0.25, Math.PI - 0.25); ctx.stroke();
    } else if (e.type === 'log') {
      ctx.save(); ctx.translate(e.x, e.y); ctx.fillStyle = 'rgba(15,70,100,0.2)';
      ctx.beginPath(); ctx.ellipse(0, 15, e.hw + 6, 8, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#b07a45'; rrect(-e.hw, -15, e.hw * 2, 30, 15); ctx.fill();
      ctx.strokeStyle = '#7a4f2a'; ctx.lineWidth = 4; rrect(-e.hw, -15, e.hw * 2, 30, 15); ctx.stroke();
      ctx.fillStyle = '#d8a56c'; ctx.beginPath(); ctx.ellipse(-e.hw + 13, 0, 6, 9, 0, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.ellipse(e.hw - 13, 0, 6, 9, 0, 0, TAU); ctx.fill(); emoji('🪵', 0, 0, 28, 0.25);
      ctx.restore();
    } else if (e.type === 'whirl') {
      ctx.fillStyle = 'rgba(10,60,95,' + (e.pulling ? 0.3 : 0.18) + ')';
      ctx.beginPath(); ctx.arc(e.x, e.y, 42, 0, TAU); ctx.fill();
      if (e.pulling) {
        ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 3;
        ctx.setLineDash([10, 12]); ctx.lineDashOffset = -s.t * 40;
        ctx.beginPath(); ctx.arc(e.x, e.y, s.cfg.pullRange * 0.7, 0, TAU); ctx.stroke(); ctx.restore();
      }
      emoji('🌀', e.x, e.y, 64, s.t * 2.2);
    } else if (e.type === 'crate') {
      const b = Math.sin(e.age * 4 + e.wob) * 3; ctx.fillStyle = 'rgba(255,246,200,0.28)';
      ctx.beginPath(); ctx.arc(e.x, e.y + b, 27, 0, TAU); ctx.fill();
      emoji('🧺', e.x, e.y + b, 42, Math.sin(e.age * 2 + e.wob) * 0.12);
    } else if (e.type === 'heart') {
      const pu = 1 + Math.sin(e.age * 6) * 0.08; ctx.fillStyle = 'rgba(255,255,255,0.38)';
      ctx.beginPath(); ctx.arc(e.x, e.y, 26 * pu, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(e.x, e.y, 26 * pu, 0, TAU); ctx.stroke(); emoji('❤️', e.x, e.y, 32 * pu, 0);
    }
  }
}

function drawRaft(s) {
  const r = s.raft; ctx.fillStyle = 'rgba(255,255,255,0.30)';
  ctx.beginPath(); ctx.ellipse(r.x, RAFT_Y + 24, 32, 9, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.beginPath(); ctx.ellipse(r.x - 8, RAFT_Y + 38, 20, 6, 0, 0, TAU); ctx.fill(); ctx.save();
  ctx.translate(r.x, RAFT_Y + r.bob); ctx.rotate(r.tilt);
  ctx.globalAlpha = s.invuln > 0 ? (Math.sin(s.t * 26) > 0 ? 0.35 : 1) : 1;   // blink while invulnerable
  emoji('🛶', 0, 0, 66, 0); ctx.globalAlpha = 1;
  ctx.restore();
  if (s.invuln > 0) {
    ctx.strokeStyle = 'rgba(255,255,255,' + (0.4 + 0.25 * Math.sin(s.t * 18)).toFixed(2) + ')'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(r.x, RAFT_Y, 37, 0, TAU); ctx.stroke();
  }
}

function drawBanks(s) {
  const edges = [];
  for (let i = 0; i <= 32; i++) {
    const y = (i / 32) * RH, b = bankAt(s, y); edges.push({ y, l: b.l, r: b.r });
  }
  ctx.fillStyle = '#3f9b62'; ctx.beginPath(); ctx.moveTo(-10, -10);
  for (const p of edges) ctx.lineTo(p.l, p.y);
  ctx.lineTo(edges[32].l, RH + 10); ctx.lineTo(-10, RH + 10); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(RW + 10, -10); for (const p of edges) ctx.lineTo(p.r, p.y);
  ctx.lineTo(RW + 10, RH + 10); ctx.closePath(); ctx.fill();

  ctx.strokeStyle = 'rgba(255,255,255,0.16)'; ctx.lineWidth = 12; ctx.lineJoin = 'round';
  ctx.beginPath(); edges.forEach((p, i) => i ? ctx.lineTo(p.l - 16, p.y) : ctx.moveTo(p.l - 16, p.y)); ctx.stroke();
  ctx.beginPath(); edges.forEach((p, i) => i ? ctx.lineTo(p.r + 16, p.y) : ctx.moveTo(p.r + 16, p.y)); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 5;
  ctx.beginPath(); edges.forEach((p, i) => i ? ctx.lineTo(p.l, p.y) : ctx.moveTo(p.l, p.y)); ctx.stroke();
  ctx.beginPath(); edges.forEach((p, i) => i ? ctx.lineTo(p.r, p.y) : ctx.moveTo(p.r, p.y)); ctx.stroke();

  for (let i = 0; i < 6; i++) {
    const y = 44 + i * 92, b = bankAt(s, y);
    emoji(i % 2 ? '🌿' : '🍃', Math.max(11, b.l - 15), y, 20, i % 2 ? 0.3 : -0.35);
    emoji(i % 2 ? '🍃' : '🌿', Math.min(RW - 11, b.r + 15), y + 46, 20, i % 2 ? -0.3 : 0.35);
  }
}

function drawSpray(s) {
  for (const p of s.spray) {
    ctx.globalAlpha = clamp(p.t * 2, 0, 1) * 0.8; ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, TAU); ctx.fill();
  }
  ctx.globalAlpha = 1;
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
  pill('🏁 ' + Math.floor(s.dist / 10) + ' m', RW / 2, 28, 'rgba(255,255,255,0.86)', '#1f6b8f', 17);
  if (s.toast) {
    ctx.globalAlpha = clamp(s.toast.t * 2.5, 0, 1);
    pill(s.toast.text, RW / 2, 84, 'rgba(31,74,100,0.84)', '#ffffff', 18); ctx.globalAlpha = 1;
  }
}

function draw() {
  const s = state; if (!s) return;
  ctx.clearRect(0, 0, RW, RH); ctx.save();
  if (s.shake > 0) ctx.translate(rnd(-1, 1) * s.shake * 14, rnd(-1, 1) * s.shake * 10); drawWater(s);
  drawItems(s); drawRaft(s);
  drawBanks(s); drawSpray(s);
  drawPops(s); drawHud(s);
  ctx.restore();
}

initGameFrame({
  title: 'Rapids Raft',
  emoji: '🛶',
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
