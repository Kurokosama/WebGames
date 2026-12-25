'use strict';

/* Bottle Flip — charge a power meter, let go, and watch the bottle arc through
   the air while it spins. It only stays on the table when it comes down nearly
   upright, gently sideways, and on the landing zone. One rAF loop, no timers,
   so init() can restart or change difficulty at any moment. */

const BEST_KEY = 'best-bottle-flip';
const W = 720;
const H = 470;
const G = 1500;             // gravity (px/s^2)
const DRAG = 0.9;           // horizontal air drag (1/s)
const TABLE_Y = 352, TABLE_L = 28, TABLE_R = 692;
const BOTTLE_HH = 44;       // distance from the bottle's middle to its base
const START_X = 140, FLIPS_PER_GAME = 10;
const MAX_LAND_VX = 140;    // sideways speed limit for a clean landing
const VY0 = 465, VY_GROW = 360;        // launch speed = VY0 + VY_GROW * power (px/s up)
const OMEGA0 = 5.0, OMEGA_GROW = 8.5;  // spin = OMEGA0 + OMEGA_GROW * power (rad/s)
const VX0 = 30, VX_GROW = 150;         // sideways launch speed, same idea
const MAT_CENTER = 235, MAT_SWING = 40, MAT_HALF = 50, MAT_OMEGA = 1.9; // Hard's sliding pad

const DIFFS = {
  easy:   { tol: 24 * Math.PI / 180, chargeTime: 3.0, windMin: 0,  windMax: 0,   mat: false },
  medium: { tol: 20 * Math.PI / 180, chargeTime: 2.3, windMin: 25, windMax: 55,  mat: false },
  hard:   { tol: 15 * Math.PI / 180, chargeTime: 1.9, windMin: 60, windMax: 115, mat: true }
};

const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');
canvas.width = W;
canvas.height = H;

let state = null;

// ---------- small helpers ----------
function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

function loadBest() {
  try {
    const n = parseInt(localStorage.getItem(BEST_KEY), 10);
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch (err) { return 0; }
}
function saveBest(n) { try { localStorage.setItem(BEST_KEY, String(n)); } catch (err) { /* storage unavailable */ } }
function setText(id, text) { const el = document.getElementById(id); if (el) el.textContent = String(text); }
function normAngle(a) {
  a = (a + Math.PI) % (Math.PI * 2);
  return (a < 0 ? a + Math.PI * 2 : a) - Math.PI;
}
// Where the bottle is pointing when it arrives back at table height.
function landingAngle(p) {
  const vy = VY0 + VY_GROW * p;
  return normAngle((OMEGA0 + OMEGA_GROW * p) * (2 * vy / G));
}
// The power ranges whose landing angle is within the tolerance: the golden zones.
function sweetRanges(cfg) {
  const out = [];
  const n = 500;
  let start = null;
  for (let i = 0; i <= n; i++) {
    const ok = Math.abs(landingAngle(i / n)) <= cfg.tol;
    if (ok && start === null) start = i;
    if (!ok && start !== null) { out.push([start / n, (i - 1) / n]); start = null; }
  }
  if (start !== null) out.push([start / n, 1]);
  return out;
}

function rollWind(st) {
  const cfg = st.cfg;
  if (cfg.windMax <= 0) { st.wind = 0; st.windWord = 'calm'; return; }
  const mag = cfg.windMin + Math.random() * (cfg.windMax - cfg.windMin);
  st.wind = (Math.random() < 0.5 ? -1 : 1) * mag;
  st.windWord = mag < 35 ? 'light' : mag < 70 ? 'breezy' : 'strong';
}

// ---------- lifecycle ----------
function init(diff) {
  if (state) stopLoop(state);
  const key = DIFFS[diff] ? diff : 'easy';
  const cfg = DIFFS[key];
  const best = loadBest();
  state = {
    diff: key, cfg, sweet: sweetRanges(cfg), phase: 'ready', time: 0, flips: 0, score: 0, streak: 0, bestStreak: 0,
    best, bestAtStart: best, power: 0, chargeDir: 1, x: START_X, y: TABLE_Y - BOTTLE_HH, rot: 0,
    t: 0, flight: null, anim: 0, fail: '', landAng: 0, startRot: 0, fallRot: 0, rollVx: 0, wind: 0, windWord: 'calm',
    matPhase: Math.random() * Math.PI * 2, matX: MAT_CENTER, pops: [], toasts: [],
    clouds: [{ x: 60, y: 146, s: 48 }, { x: 250, y: 104, s: 34 }, { x: 420, y: 180, s: 40 },
      { x: 590, y: 128, s: 46 }, { x: 690, y: 210, s: 28 }],
    over: false, raf: null, last: null
  };
  state.matX = MAT_CENTER + MAT_SWING * Math.sin(state.matPhase);
  rollWind(state);
  if (typeof hideModal === 'function') hideModal();
  updateHud(state);
  draw(state);
  startLoop(state);
}

function startLoop(st) {
  if (typeof requestAnimationFrame !== 'function') return;
  st.last = null;
  const tick = (now) => {
    if (state !== st || st.over) return;
    let dt = st.last === null ? 0 : (now - st.last) / 1000;
    st.last = now;
    dt = clamp(dt, 0, 0.033);
    step(st, dt);
    draw(st);
    if (!st.over && state === st) st.raf = requestAnimationFrame(tick);
    else st.raf = null;
  };
  st.raf = requestAnimationFrame(tick);
}

function stopLoop(st) {
  if (!st) return;
  if (st.raf != null && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(st.raf);
  st.raf = null;
}

function updateHud(st) {
  setText('flip', Math.min(st.flips + 1, FLIPS_PER_GAME) + '/' + FLIPS_PER_GAME);
  setText('score', st.score);
  setText('streak', st.streak);
  setText('best', st.best > 0 ? st.best : '—');
}

// ---------- player actions ----------
function addPop(st, x, y, text, color, life, size) { st.pops.push({ x, y, text, color, t: 0, life: life || 1.0, size: size || 22 }); }
function addToast(st, text, color, life) { st.toasts.push({ text, color: color || '#3f6f8f', t: 0, life: life || 1.3 }); }

function startCharge() {
  const st = state;
  if (!st || st.over || st.phase !== 'ready') return;
  st.phase = 'charging'; st.power = 0; st.chargeDir = 1;
}

function cancelCharge() {
  const st = state;
  if (!st || st.phase !== 'charging') return;
  st.phase = 'ready'; st.power = 0; st.chargeDir = 1;
}

function releaseCharge() {
  const st = state;
  if (!st || st.over || st.phase !== 'charging') return;
  if (st.power < 0.05) {
    st.phase = 'ready'; st.power = 0; st.chargeDir = 1;
    addToast(st, 'Hold a little longer to charge!', '#5b7a86', 1.2);
    return;
  }
  throwBottle(st);
}

function throwBottle(st) {
  const p = clamp(st.power, 0.05, 1);
  const vy0 = VY0 + VY_GROW * p;
  st.flight = {
    p, vy0, omega: OMEGA0 + OMEGA_GROW * p, vx0: VX0 + VX_GROW * p,
    ft: 2 * vy0 / G, x0: START_X, y0: TABLE_Y - BOTTLE_HH, wind: st.wind
  };
  st.phase = 'flying'; st.t = 0; st.rot = 0; st.x = START_X; st.y = TABLE_Y - BOTTLE_HH;
  st.power = 0; st.chargeDir = 1;
}

function inLandingZone(st, x) {
  if (st.cfg.mat) return x >= st.matX - MAT_HALF && x <= st.matX + MAT_HALF;
  return x >= TABLE_L + 20 && x <= TABLE_R - 20;
}

// ---------- physics ----------
function step(st, dt) {
  st.time += dt;
  for (const pop of st.pops) pop.t += dt;
  st.pops = st.pops.filter((pop) => pop.t < pop.life);
  for (const t of st.toasts) t.t += dt;
  st.toasts = st.toasts.filter((t) => t.t < t.life);
  if (st.over) return;

  // The sliding pad keeps moving while the bottle can still be thrown or is in the air.
  if (st.phase === 'ready' || st.phase === 'charging' || st.phase === 'flying') {
    st.matPhase += MAT_OMEGA * dt;
    st.matX = MAT_CENTER + MAT_SWING * Math.sin(st.matPhase);
  }

  if (st.phase === 'charging') {
    st.power += st.chargeDir * dt / st.cfg.chargeTime;
    if (st.power >= 1) { st.power = 1; st.chargeDir = -1; }
    else if (st.power <= 0) { st.power = 0; st.chargeDir = 1; }
  } else if (st.phase === 'flying') {
    st.t += dt;
    const f = st.flight;
    const t = Math.min(st.t, f.ft);
    const vt = f.wind / DRAG;
    st.x = f.x0 + vt * t + (f.vx0 - vt) * (1 - Math.exp(-DRAG * t)) / DRAG;
    st.y = f.y0 - f.vy0 * t + 0.5 * G * t * t;
    st.rot = f.omega * t;
    if (st.t >= f.ft) resolveLanding(st);
  } else if (st.phase === 'landed') {
    st.anim += dt;
    const t = st.anim;
    st.rot = st.landAng * Math.max(0, 1 - t / 0.16);
    const hop = Math.max(0, 1 - t / 0.62);
    st.y = TABLE_Y - BOTTLE_HH - Math.abs(Math.sin(t * Math.PI / 0.31)) * 34 * hop;
    if (st.anim >= 0.95) endRound(st);
  } else if (st.phase === 'topple') {
    st.anim += dt;
    const t = st.anim;
    const u = Math.min(1, t / 0.34);
    const ease = 1 - Math.pow(1 - u, 3);
    st.rot = st.startRot + (st.fallRot - st.startRot) * ease;
    const slide = Math.max(0, 1 - t / 0.9);
    st.x = clamp(st.x + st.rollVx * dt * 0.3 * slide, TABLE_L + 26, TABLE_R - 26);
    if (st.anim >= 1.05) endRound(st);
  }
}

function resolveLanding(st) {
  const f = st.flight, cfg = st.cfg, t = f.ft, vt = f.wind / DRAG;
  const x = f.x0 + vt * t + (f.vx0 - vt) * (1 - Math.exp(-DRAG * t)) / DRAG;
  const vx = vt + (f.vx0 - vt) * Math.exp(-DRAG * t);
  const ang = normAngle(f.omega * t);
  let reason = '';
  if (Math.abs(ang) > cfg.tol) reason = 'angle';
  else if (Math.abs(vx) > MAX_LAND_VX) reason = 'speed';
  else if (!inLandingZone(st, x)) reason = 'zone';
  if (!reason) { landSuccess(st, x, ang); return; }

  const dir = reason === 'angle' && Math.abs(ang) < 0.7 ? (Math.sign(ang) || 1) : (Math.sign(vx) || 1);
  st.phase = 'topple'; st.anim = 0; st.fail = reason; st.startRot = ang;
  st.fallRot = dir * Math.PI / 2; st.rollVx = vx; st.x = x; st.y = TABLE_Y - BOTTLE_HH;
  st.rot = ang; st.streak = 0;
  const deg = Math.round(Math.abs(ang) * 180 / Math.PI);
  const tolDeg = Math.round(cfg.tol * 180 / Math.PI);
  const msg = reason === 'angle' ? 'Tilted ' + deg + '° — land within ' + tolDeg + '° of upright!'
    : reason === 'speed' ? 'Too much sideways speed — land gently!'
    : 'Missed the sliding pad! Watch it slide and time your release.';
  addToast(st, msg, '#c2452f', 1.7);
  addPop(st, clamp(x, 90, W - 90), TABLE_Y - 132, 'Oops!', '#e0604a', 1.0, 32);
  updateHud(st);
}

function landSuccess(st, x, ang) {
  st.phase = 'landed'; st.anim = 0; st.x = x; st.y = TABLE_Y - BOTTLE_HH; st.rot = ang; st.landAng = ang;
  const dist = Math.max(0, x - START_X);
  const bonus = Math.min(2, Math.floor(dist / 40) * 0.5);
  const pts = Math.round(10 * (1 + bonus));
  st.streak += 1;
  st.bestStreak = Math.max(st.bestStreak, st.streak);
  const extra = st.streak % 3 === 0 ? 10 : 0;
  st.score += pts + extra;
  if (st.score > st.best) st.best = st.score;

  const px = clamp(x, 96, W - 96);
  addPop(st, px, TABLE_Y - 152, '+' + pts, '#1f8f79', 1.15, 36);
  if (bonus > 0) addPop(st, px, TABLE_Y - 114, 'Distance bonus ×' + bonus + '!', '#d98a12', 1.15, 18);
  if (extra > 0) {
    addPop(st, px, TABLE_Y - 88, '🔥 Streak! +' + extra, '#ff7e67', 1.3, 22);
    addToast(st, '🔥 ' + st.streak + ' uprights in a row — streak bonus +' + extra + '!', '#d9603c', 1.7);
    if (typeof burstConfetti === 'function') {
      try { burstConfetti(); } catch (err) { /* decoration only */ }
    }
  } else if (bonus >= 1) {
    addToast(st, 'Super landing! +' + pts + ' points', '#2f8d79', 1.2);
  }
  updateHud(st);
}

function endRound(st) {
  if (st.over) return;
  st.flips++;
  if (st.flips >= FLIPS_PER_GAME) { finishGame(st); return; }
  st.phase = 'ready'; st.power = 0; st.chargeDir = 1; st.anim = 0; st.fail = ''; st.flight = null;
  st.x = START_X; st.y = TABLE_Y - BOTTLE_HH; st.rot = 0;
  rollWind(st);
  updateHud(st);
  addToast(st, 'Flip ' + (st.flips + 1) + ' of ' + FLIPS_PER_GAME +
    (st.wind === 0 ? ' — hold to charge!' : ' — check the wind!'), '#4a7f9e', 1.5);
}

function finishGame(st) {
  if (st.over) return;
  st.over = true;
  stopLoop(st);
  const record = st.score > st.bestAtStart;
  if (record) { st.best = st.score; saveBest(st.best); }
  updateHud(st);
  draw(st);

  let title, text;
  if (st.score === 0) {
    title = '🍾 Nice Try!';
    text = 'Those bottles were wild! Hold to charge, release when the bar is in a golden zone, and keep the bottle upright to score.';
  } else if (record) {
    title = '🏆 New Best Score!';
    text = 'You scored ' + st.score + ' points in 10 flips — a brand-new best! Your longest upright streak was ' + st.bestStreak + '.';
  } else {
    title = '🎉 Flip Finish!';
    text = 'You scored ' + st.score + ' points in 10 flips, with a longest upright streak of ' + st.bestStreak + '. Your best is ' + st.best + '.';
  }
  if ((record || st.bestStreak >= 3) && typeof burstConfetti === 'function') {
    try { burstConfetti(); } catch (err) { /* decoration only */ }
  }
  if (typeof showModal === 'function') showModal(title, text, 'Play Again', () => init(st.diff));
}

// ---------- input ----------
canvas.addEventListener('pointerdown', (e) => {
  if ((typeof e.button === 'number' && e.button !== 0) || !state || state.over || state.phase !== 'ready') return;
  e.preventDefault();
  startCharge();
});
window.addEventListener('pointerup', () => releaseCharge());
window.addEventListener('pointercancel', () => cancelCharge());
window.addEventListener('blur', () => cancelCharge());
document.addEventListener('keydown', (e) => {
  if (e.key !== ' ' && e.code !== 'Space') return;
  const st = state;
  if (!st || st.over) return;
  if (st.phase === 'ready' || st.phase === 'charging') e.preventDefault();
  if (!e.repeat && st.phase === 'ready') startCharge();
});
document.addEventListener('keyup', (e) => {
  if (e.key !== ' ' && e.code !== 'Space') return;
  if (state && !state.over && state.phase === 'charging') { e.preventDefault(); releaseCharge(); }
});

// ---------- drawing ----------
function fillRound(x, y, w, h, r, color) {
  if (w <= 0 || h <= 0) return;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
}
function label(str, x, y, size, color, align) {
  ctx.fillStyle = color;
  ctx.font = '800 ' + size + 'px "Baloo 2", "Segoe UI Emoji", "Apple Color Emoji", sans-serif';
  ctx.textAlign = align || 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

function drawSky(st) {
  ctx.fillStyle = '#e8f5ff'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#fff0c2'; ctx.beginPath(); ctx.arc(646, 112, 54, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#d8edf8';
  ctx.beginPath(); ctx.ellipse(80, 470, 330, 130, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(650, 480, 330, 140, 0, 0, Math.PI * 2); ctx.fill();
  // clouds and wind puffs drift with the wind
  const span = W + 180;
  for (const cl of st.clouds) {
    const cx = ((((cl.x + st.time * (6 + st.wind * 0.08)) % span) + span) % span) - 90;
    label('☁️', cx, cl.y, cl.s, '#ffffff');
  }
  if (st.cfg.windMax > 0) {
    const dir = st.wind >= 0 ? 1 : -1;
    const speed = 70 + Math.abs(st.wind) * 0.9;
    ctx.save(); ctx.globalAlpha = 0.7;
    for (let i = 0; i < 3; i++) {
      const raw = (((st.time * speed + i * 270) % (W + 160)) + (W + 160)) % (W + 160) - 80;
      label('💨', dir > 0 ? raw : W - raw, 126 + i * 48, 24 + i * 5, '#8fb8cf');
    }
    ctx.restore();
  }
}

function drawTable(st) {
  fillRound(92, TABLE_Y + 30, 26, 58, 8, '#b97a42');
  fillRound(602, TABLE_Y + 30, 26, 58, 8, '#b97a42');
  fillRound(TABLE_L, TABLE_Y, TABLE_R - TABLE_L, 32, 10, '#e3a45c');
  fillRound(TABLE_L, TABLE_Y, TABLE_R - TABLE_L, 10, 6, '#f7c784');
  ctx.fillStyle = 'rgba(160, 96, 40, 0.22)';
  ctx.beginPath(); ctx.ellipse(360, TABLE_Y + 22, 150, 3, 0, 0, Math.PI * 2); ctx.fill();

  if (st.cfg.mat) {
    // Hard: a sliding pad on little rails is the only safe place to land.
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    for (let x = TABLE_L + 24; x < TABLE_R - 20; x += 34) ctx.fillRect(x, TABLE_Y + 6, 12, 3);
    const lx = st.matX - MAT_HALF;
    fillRound(lx, TABLE_Y, MAT_HALF * 2, 14, 7, '#63cdb5');
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    for (let x = lx + 12; x < lx + MAT_HALF * 2 - 10; x += 22) ctx.fillRect(x, TABLE_Y + 5, 10, 4);
    label('LANDING PAD', st.matX, TABLE_Y + 7, 10, '#ffffff');
  } else {
    fillRound(TABLE_L + 14, TABLE_Y, TABLE_R - TABLE_L - 28, 12, 6, '#7fd6c0');
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    for (let x = TABLE_L + 30; x < TABLE_R - 24; x += 30) ctx.fillRect(x, TABLE_Y + 4, 14, 4);
    label('WHOLE TABLE IS THE LANDING ZONE', 396, TABLE_Y + 25, 11, '#8a5a1f');
  }
  label('START', START_X, TABLE_Y + 25, 11, '#8a5a1f');
}

function drawBottle(st) {
  ctx.save();
  ctx.translate(st.x, st.y);
  ctx.rotate(st.rot);
  if (st.phase === 'landed') {
    const sq = 1 - 0.13 * Math.exp(-st.anim * 9) * Math.cos(st.anim * 26);
    ctx.scale(1 / Math.sqrt(sq), sq);
  }
  ctx.fillStyle = '#c6ecff'; ctx.strokeStyle = '#5aa8d6'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.roundRect(-18, -10, 36, 54, 12); ctx.fill(); ctx.stroke();    // body
  ctx.beginPath(); ctx.roundRect(-8, -36, 16, 30, 4); ctx.fill(); ctx.stroke();      // neck
  ctx.fillStyle = '#ff7e67'; ctx.beginPath(); ctx.roundRect(-11, -45, 22, 12, 4); ctx.fill(); // cap
  ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.beginPath(); ctx.roundRect(-13, 0, 4, 28, 2); ctx.fill();
  ctx.fillStyle = '#fffaf0'; ctx.beginPath(); ctx.roundRect(-14, 5, 28, 25, 7); ctx.fill();   // label
  ctx.fillStyle = '#4caf9b'; ctx.beginPath(); ctx.roundRect(-14, 11, 28, 5, 2); ctx.fill();
  ctx.fillStyle = '#33505e';
  ctx.beginPath(); ctx.arc(-6, 22, 2.2, 0, Math.PI * 2); ctx.arc(6, 22, 2.2, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#33505e'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(0, 24, 4.5, 0.12 * Math.PI, 0.88 * Math.PI); ctx.stroke(); // smile
  ctx.restore();
}

function drawMeter(st) {
  fillRound(14, 8, 338, 66, 18, 'rgba(255,255,255,0.9)');
  label('POWER — hold & release', 28, 25, 13, '#52778a', 'left');
  label(Math.round(st.power * 100) + '%', 338, 25, 13, '#e0604a', 'right');
  const bx = 28, by = 38, bw = 310, bh = 20;
  fillRound(bx, by, bw, bh, 10, '#e4eef4');
  for (const r of st.sweet) fillRound(bx + r[0] * bw, by, Math.max(5, (r[1] - r[0]) * bw), bh, 5, '#f6c453');
  if (st.power > 0) {
    ctx.save(); ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 10); ctx.clip();
    ctx.fillStyle = 'rgba(76,175,155,0.55)'; ctx.fillRect(bx, by, st.power * bw, bh);
    ctx.restore();
  }
  const kx = bx + st.power * bw;
  ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(kx, by + bh / 2, 11, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#ff7e67'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(kx, by + bh / 2, 11, 0, Math.PI * 2); ctx.stroke();
}

function drawWindPill(st) {
  fillRound(438, 12, 266, 50, 24, 'rgba(255,255,255,0.9)');
  let txt = '☁️ NO WIND — CALM AIR';
  if (st.cfg.windMax > 0) txt = st.wind === 0 ? '💨 CALM AIR' : '💨 ' + st.windWord.toUpperCase() + ' WIND ' + (st.wind > 0 ? '→' : '←');
  label(txt, 571, 37, 15, '#3f6f8f');
}

function draw(st) {
  drawSky(st); drawTable(st); drawBottle(st); drawMeter(st); drawWindPill(st);
  for (const pop of st.pops) {
    const u = pop.t / pop.life;
    ctx.save(); ctx.globalAlpha = clamp(1 - u * u, 0, 1);
    label(pop.text, pop.x, pop.y - 34 * u, pop.size, pop.color);
    ctx.restore();
  }
  for (const t of st.toasts) {
    const u = t.t / t.life;
    ctx.save(); ctx.globalAlpha = clamp(1.8 * (1 - u), 0, 1);
    fillRound(W / 2 - 270, H - 46, 540, 34, 17, 'rgba(255,255,255,0.92)');
    label(t.text, W / 2, H - 29, 16, t.color);
    ctx.restore();
  }
}

initGameFrame({
  title: 'Bottle Flip',
  emoji: '🍾',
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
