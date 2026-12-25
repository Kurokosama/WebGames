'use strict';

let state = null;

const BEST_KEY = 'best-ring-toss';
const W = 720, H = 720;
const LAUNCH = { x: 360, y: 630 };
const ARENA = { x0: 64, x1: 656, y0: 136, y1: 560 };
const RING_R = 30;      // middle of the ring stroke
const RING_W = 11;
const RINGER_R = 15;    // landing this close to a peg centre rings the peg
const BOUNCE_R = 44;    // ...this close instead bumps the rim ("Boing!")
const MAX_PULL = 520;
const ROW_NAME = ['back', 'middle', 'front'];
const SWAY_BY_ROW = [0.55, 0.72, 0.9];

// rowY = depth of the three peg rows, far (×3) to near (×1).
const DIFFS = {
  easy:   { rings: 8, target: 30, rowY: [238, 350, 460], sway: 0,  swaySpeed: 0 },
  medium: { rings: 7, target: 35, rowY: [210, 342, 470], sway: 0,  swaySpeed: 0 },
  hard:   { rings: 6, target: 40, rowY: [172, 326, 478], sway: 22, swaySpeed: 1.25 }
};
const ROW_X = [[262, 360, 458], [212, 360, 508], [166, 360, 554]];

const canvas = $('#game-canvas');
const ctx = canvas.getContext('2d');
const DPR = Math.min(2, window.devicePixelRatio || 1);
canvas.width = W * DPR;
canvas.height = H * DPR;
ctx.scale(DPR, DPR);

// ---- tracked timers: every timeout / animation frame goes through here ----
const clock = { gen: 0, timeouts: new Set(), raf: 0 };

function clearTimers() {
  clock.gen++;
  clock.timeouts.forEach((id) => clearTimeout(id));
  clock.timeouts.clear();
  if (clock.raf) cancelAnimationFrame(clock.raf);
  clock.raf = 0;
}
function later(fn, ms) {
  const gen = clock.gen;
  const id = setTimeout(() => {
    if (!clock.timeouts.has(id)) return;
    clock.timeouts.delete(id);
    if (gen !== clock.gen || !state) return;
    fn();
  }, ms);
  clock.timeouts.add(id);
  return id;
}
function cancelLater(id) {
  if (id === null || id === undefined) return;
  clearTimeout(id);
  clock.timeouts.delete(id);
}
function stopFrame() {
  if (clock.raf) cancelAnimationFrame(clock.raf);
  clock.raf = 0;
}

function nextFrame(fn) {
  const gen = clock.gen;
  if (clock.raf) cancelAnimationFrame(clock.raf);
  const id = requestAnimationFrame(() => {
    if (clock.raf !== id) return;
    clock.raf = 0;
    if (gen !== clock.gen || !state) return;
    fn();
  });
  clock.raf = id;
}
function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function rand(lo, hi) { return lo + Math.random() * (hi - lo); }

function readBest() {
  try {
    const n = parseInt(localStorage.getItem(BEST_KEY), 10);
    return Number.isFinite(n) && n >= 0 ? n : null;
  } catch (err) { return null; }
}
function saveBest(n) {
  try { localStorage.setItem(BEST_KEY, String(n)); } catch (err) { /* storage unavailable */ }
}
function setFeedback(text) {
  const el = $('#feedback');
  if (el) el.textContent = text;
}
function updateHud() {
  const inPlay = state.phase === 'flight' || state.phase === 'result' ? 1 : 0;
  $('#stat-rings').textContent = String(Math.max(0, state.ringsTotal - state.used - inPlay));
  $('#stat-score').textContent = String(state.score);
  $('#stat-target').textContent = String(state.cfg.target);
  $('#stat-best').textContent = state.best === null ? '—' : String(state.best);
}
function pegX(peg, t) {
  const c = state.cfg;
  if (!c.sway) return peg.baseX;
  return peg.baseX + Math.sin(t * c.swaySpeed + state.wobble + peg.phase) * c.sway * SWAY_BY_ROW[peg.row];
}

// Drag vector (from the ring) -> landing point, power and arc height.
function landingFrom(aim) {
  const dx = aim.x - LAUNCH.x, dy = aim.y - LAUNCH.y;
  const raw = Math.hypot(dx, dy);
  if (raw < 1) return null;
  const len = Math.min(raw, MAX_PULL);
  const power = Math.min(1, raw / MAX_PULL);
  return {
    x: clamp(LAUNCH.x + dx / raw * len, ARENA.x0, ARENA.x1),
    y: clamp(LAUNCH.y + dy / raw * len, ARENA.y0, ARENA.y1),
    power: power, arc: 70 + 190 * power, raw: raw
  };
}
function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}
function text(str, x, y, size, color, align) {
  ctx.font = '800 ' + size + 'px "Baloo 2", "Comic Sans MS", "Segoe UI", sans-serif';
  ctx.textAlign = align || 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}
function drawRing(x, y, r, spin, hot) {
  const k = r / RING_R;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(51,80,94,.16)';
  ctx.lineWidth = RING_W * k;
  ctx.beginPath(); ctx.arc(x + 3, y + 5, r, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = hot ? '#ff7e67' : '#f0a536';
  ctx.lineWidth = RING_W * k;
  ctx.beginPath(); ctx.arc(x, y, r, spin + 0.35, spin + Math.PI * 2 - 0.2); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,.8)';
  ctx.lineWidth = 3 * k;
  ctx.beginPath(); ctx.arc(x, y, r - 2, spin + 0.75, spin + 1.9); ctx.stroke();
  ctx.restore();
}
function draw() {
  if (!state) return;
  const c = state.cfg;
  const t = (Date.now() - state.t0) / 1000;

  // warm booth backdrop with a striped tent canopy and scalloped edge
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#ffe9c4'); bg.addColorStop(1, '#ffcfa8');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 12; i++) {
    ctx.fillStyle = i % 2 ? '#ff9c86' : '#fff6e4';
    ctx.beginPath();
    ctx.moveTo(i * 60, 0); ctx.lineTo(i * 60 + 60, 0);
    ctx.lineTo(i * 60 + 44, 48); ctx.lineTo(i * 60 + 16, 48);
    ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.arc(i * 60 + 30, 48, 22, 0, Math.PI); ctx.fill();
  }

  // booth mat + three depth lanes: back (×3) -> front (×1)
  ctx.fillStyle = 'rgba(51,80,94,.12)'; rr(32, 126, W - 60, H - 142, 36); ctx.fill();
  ctx.fillStyle = '#fff5e2'; rr(26, 116, W - 52, H - 138, 36); ctx.fill();
  const tints = ['rgba(246,196,83,.36)', 'rgba(255,156,134,.22)', 'rgba(76,175,155,.24)'];
  const edges = ['rgba(196,140,20,.6)', 'rgba(214,110,74,.5)', 'rgba(46,140,122,.55)'];
  const names = ['BACK', 'MIDDLE', 'FRONT'];
  for (let r = 0; r < 3; r++) {
    const y = c.rowY[r];
    ctx.fillStyle = tints[r]; rr(54, y - 42, W - 108, 84, 30); ctx.fill();
    ctx.strokeStyle = edges[r]; ctx.lineWidth = 3; ctx.setLineDash([10, 10]);
    rr(54, y - 42, W - 108, 84, 30); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = r === 0 ? '#f6c453' : r === 1 ? '#ff9c86' : '#4caf9b';
    rr(66, y - 23, 50, 46, 15); ctx.fill();
    text('×' + (3 - r), 91, y + 1, 24, r === 0 ? '#6b4a05' : '#ffffff');
    text(names[r], W - 70, y + 2, 16, 'rgba(51,80,94,.55)', 'right');
  }

  // dotted aim arc + ghost ring showing exactly where the toss will land
  if (state.phase === 'aim' && state.aim) {
    const land = landingFrom(state.aim);
    if (land) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255,126,103,.92)'; ctx.lineWidth = 5;
      ctx.lineCap = 'round'; ctx.setLineDash([2, 15]);
      ctx.beginPath();
      for (let i = 0; i <= 26; i++) {
        const q = i / 26;
        const gx = LAUNCH.x + (land.x - LAUNCH.x) * q;
        const gy = LAUNCH.y + (land.y - LAUNCH.y) * q - land.arc * 4 * q * (1 - q);
        if (i === 0) ctx.moveTo(gx, gy); else ctx.lineTo(gx, gy);
      }
      ctx.stroke();
      ctx.setLineDash([8, 8]); ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(land.x, land.y, RING_R, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(255,126,103,.95)';
      ctx.beginPath(); ctx.arc(land.x, land.y, 5, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  }

  // bottles on pegs (hard mode sways them side to side)
  for (let i = 0; i < state.pegs.length; i++) {
    const p = state.pegs[i];
    const px = pegX(p, t);
    ctx.fillStyle = 'rgba(51,80,94,.16)';
    ctx.beginPath(); ctx.ellipse(px, p.y + 27, 23, 8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.save();
    ctx.translate(px, p.y);
    if (c.sway) ctx.rotate(Math.sin(t * c.swaySpeed + state.wobble + p.phase) * 0.09);
    ctx.font = '46px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🍾', 0, 0);
    ctx.restore();
  }

  // launcher pad + ring (in hand, in flight, or at rest)
  ctx.fillStyle = 'rgba(51,80,94,.18)';
  ctx.beginPath(); ctx.ellipse(LAUNCH.x, LAUNCH.y + 36, 104, 25, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#2e8b7a';
  ctx.beginPath(); ctx.ellipse(LAUNCH.x, LAUNCH.y + 30, 96, 21, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.28)';
  ctx.beginPath(); ctx.ellipse(LAUNCH.x, LAUNCH.y + 26, 68, 10, 0, 0, Math.PI * 2); ctx.fill();
  if (state.phase === 'aim') {
    drawRing(LAUNCH.x, LAUNCH.y + Math.sin(t * 2.2) * 2, RING_R, Math.sin(t * 1.6) * 0.4, state.aiming);
  } else if (state.phase === 'flight' || state.phase === 'result') {
    drawRing(state.ring.x, state.ring.y, state.ring.r, state.ring.spin, false);
  }

  // marquee, or the result pill during a result beat
  if (state.result) {
    const res = state.result;
    ctx.fillStyle = res.kind === 'ring' ? '#2e8b7a' : res.kind === 'bounce' ? '#e8774f' : '#5b7a86';
    rr(W / 2 - 215, 66, 430, 52, 26); ctx.fill();
    text(res.txt, W / 2, 93, 24, '#ffffff');
  } else {
    text('🎪  RING TOSS  🎪', W / 2, 92, 30, '#33505e');
  }
  if (state.phase === 'aim') {
    const land = state.aim ? landingFrom(state.aim) : null;
    text(land ? 'Power ' + Math.round(land.power * 100) + '% — let go to toss!' : 'Drag from the ring toward a peg!',
      W / 2, H - 16, 20, 'rgba(51,80,94,.74)');
  }
}
function scheduleFrame() {
  if (!state || state.phase === 'over') return;
  nextFrame(frame);
}
function frame() {
  if (!state || state.phase === 'over') return;
  if (state.phase === 'flight') advanceFlight(Date.now());
  draw();
  if (state.phase === 'flight' || state.cfg.sway > 0) scheduleFrame();
}
function advanceFlight(now) {
  const f = state.flight;
  if (!f) return;
  const k = clamp((now - f.t0) / f.dur, 0, 1);
  if (k >= 1) { resolveLanding(); return; }
  state.ring.x = f.x0 + (f.x1 - f.x0) * k;
  state.ring.y = f.y0 + (f.y1 - f.y0) * k - f.arc * 4 * k * (1 - k);
  state.ring.spin = f.spin0 + k * f.spinTotal;
  state.ring.r = RING_R * (1 + 0.16 * Math.sin(Math.PI * k));
}
function launch(aim) {
  if (!state || state.phase !== 'aim' || !aim) return false;
  const land = landingFrom(aim);
  if (!land || land.raw < 36) return false;
  state.flight = {
    x0: LAUNCH.x, y0: LAUNCH.y, x1: land.x, y1: land.y,
    t0: Date.now(), dur: 480 + 220 * land.power, arc: land.arc,
    spin0: 0, spinTotal: 2.6 + 2.4 * land.power
  };
  state.aiming = false;
  state.aim = null;
  state.result = null;
  state.phase = 'flight';
  state.ring = { x: LAUNCH.x, y: LAUNCH.y, r: RING_R, spin: 0 };
  updateHud();
  scheduleFrame();
  draw();
  return true;
}
function resolveLanding() {
  const f = state.flight;
  if (!f) return;
  const lx = f.x1, ly = f.y1;
  const t = (Date.now() - state.t0) / 1000;
  let ringPeg = null, ringD = Infinity;
  let bumpPeg = null, bumpD = Infinity, bumpX = 0;
  for (let i = 0; i < state.pegs.length; i++) {
    const p = state.pegs[i];
    const px = pegX(p, t);
    const d = Math.hypot(lx - px, ly - p.y);
    if (d <= RINGER_R && d < ringD) { ringD = d; ringPeg = p; }
    else if (d <= BOUNCE_R && d < bumpD) { bumpD = d; bumpPeg = p; bumpX = px; }
  }
  state.flight = null;
  state.phase = 'result';
  state.ring = { x: lx, y: ly, r: RING_R, spin: f.spin0 + f.spinTotal };
  if (ringPeg) {
    const pts = 10 * ringPeg.mult;
    state.score += pts;
    state.ringers++;
    state.result = { kind: 'ring', points: pts, peg: ringPeg, txt: 'Ringed it! +' + pts };
    setFeedback(pts + ' points! ' + ROW_NAME[ringPeg.row] + ' row ×' + ringPeg.mult + ' — great ring!');
  } else if (bumpPeg) {
    const dx = lx - bumpX, dy = ly - bumpPeg.y;
    const dd = Math.max(1, Math.hypot(dx, dy));
    state.ring.x = clamp(lx + dx / dd * 50, 36, W - 36);
    state.ring.y = clamp(ly + dy / dd * 50 - 12, 40, H - 70);
    state.result = { kind: 'bounce', points: 0, peg: bumpPeg, txt: 'Boing! Rim hit a bottle' };
    setFeedback('Boing! The ring bumped a bottle rim — so close. Next ring!');
  } else {
    state.result = { kind: 'miss', points: 0, txt: 'So close! That one missed' };
    setFeedback('So close! That ring missed the bottles. Next ring!');
  }
  updateHud();
  state.nextTimer = later(nextRing, 1000);
}
function nextRing() {
  if (!state || state.phase !== 'result') return;
  cancelLater(state.nextTimer);
  state.nextTimer = null;
  state.used++;
  state.result = null;
  state.ring = { x: LAUNCH.x, y: LAUNCH.y, r: RING_R, spin: 0 };
  if (state.used >= state.ringsTotal) { finish(); return; }
  state.phase = 'aim';
  state.aiming = false;
  state.aim = null;
  setFeedback('Ring ' + (state.used + 1) + ' of ' + state.ringsTotal + ' — drag from the ring toward a peg!');
  updateHud();
  draw();
}
function finish() {
  state.phase = 'over';
  stopFrame();
  const win = state.score >= state.cfg.target;
  const record = state.best === null || state.score > state.best;
  if (record) {
    state.best = state.score;
    saveBest(state.score);
  }
  updateHud();
  draw();
  const bestLine = record ? ' That is a new best score!' :
    (state.best === null ? '' : ' Your best score is ' + state.best + '.');
  if (win) {
    burstConfetti();
    showModal('🏆 You Won!', 'You scored ' + state.score + ' points and beat the ' +
      state.cfg.target + '-point goal!' + bestLine, 'Play Again', () => init(state.diff));
  } else {
    showModal('🎪 Great Tossing!', 'You scored ' + state.score + ' points and ringed ' +
      state.ringers + ' bottle' + (state.ringers === 1 ? '' : 's') + '. The goal is ' +
      state.cfg.target + ' — try again, you have got this!' + bestLine,
      'Play Again', () => init(state.diff));
  }
}
function init(diff) {
  clearTimers();
  const key = DIFFS[diff] ? diff : 'easy';
  const cfg = DIFFS[key];
  const pegs = [];
  for (let r = 0; r < 3; r++) {
    for (let col = 0; col < 3; col++) {
      pegs.push({
        row: r, col: col, baseX: ROW_X[r][col], y: cfg.rowY[r], mult: 3 - r,
        phase: r * 1.1 + col * 1.9
      });
    }
  }
  state = {
    diff: key, cfg: cfg, phase: 'aim', used: 0, ringsTotal: cfg.rings,
    score: 0, ringers: 0, best: readBest(), pegs: pegs,
    wobble: Math.random() * Math.PI * 2, t0: Date.now(),
    aiming: false, aim: null, downAt: null, flight: null,
    ring: { x: LAUNCH.x, y: LAUNCH.y, r: RING_R, spin: 0 },
    result: null, nextTimer: null
  };
  $('#modal').classList.add('hidden');
  const sel = $('.difficulty-select');
  if (sel) sel.value = key;
  setFeedback('Drag from the ring toward a peg — let go to toss!');
  updateHud();
  draw();
  if (cfg.sway > 0) scheduleFrame();
}

// ---- input: drag from the ring to aim, release to toss ----
function rawPoint(e) {
  const r = canvas.getBoundingClientRect();
  const w = r.width || W, h = r.height || H;
  return { x: (e.clientX - r.left) * W / w, y: (e.clientY - r.top) * H / h };
}
function clampAim(p) {
  return { x: clamp(p.x, ARENA.x0, ARENA.x1), y: clamp(p.y, ARENA.y0, ARENA.y1) };
}
function onDown(e) {
  if (!state || state.phase !== 'aim') return;
  e.preventDefault();
  state.aiming = true;
  state.aim = null;
  state.downAt = rawPoint(e);
}
function onMove(e) {
  if (!state || !state.aiming || state.phase !== 'aim') return;
  const p = rawPoint(e);
  if (!state.aim && Math.hypot(p.x - state.downAt.x, p.y - state.downAt.y) < 5) return;
  state.aim = clampAim(p);
  draw();
}
function onUp() {
  if (!state || !state.aiming) return;
  state.aiming = false;
  if (state.phase !== 'aim') { state.aim = null; return; }
  const aim = state.aim;
  state.aim = null;
  if (!aim) {
    setFeedback('Drag from the ring toward a peg, then let go to toss!');
    draw();
    return;
  }
  if (!launch(aim)) {
    setFeedback('Drag a little farther to power up your toss!');
    draw();
  }
}
function onKey(e) {
  if (!state || state.phase !== 'aim') return;
  const tag = e.target && e.target.tagName ? e.target.tagName : '';
  if (tag === 'SELECT' || tag === 'INPUT' || tag === 'TEXTAREA') return;
  const base = state.aim || { x: 360, y: 330 };
  let used = true;
  if (e.key === 'ArrowLeft') state.aim = clampAim({ x: base.x - 20, y: base.y });
  else if (e.key === 'ArrowRight') state.aim = clampAim({ x: base.x + 20, y: base.y });
  else if (e.key === 'ArrowUp') state.aim = clampAim({ x: base.x, y: base.y - 20 });
  else if (e.key === 'ArrowDown') state.aim = clampAim({ x: base.x, y: base.y + 20 });
  else if (e.key === 'Enter' || e.key === ' ') {
    if (state.aim) launch(state.aim); else draw();
  } else used = false;
  if (!used) return;
  e.preventDefault();
  if (state.phase === 'aim') draw();
}
function bindEvents() {
  canvas.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);
  window.addEventListener('keydown', onKey);
}

bindEvents();

initGameFrame({
  title: 'Ring Toss',
  emoji: '💍',
  difficulties: [
    { value: 'easy', label: 'Easy' },
    { value: 'medium', label: 'Medium' },
    { value: 'hard', label: 'Hard' }
  ],
  defaultDifficulty: 'easy',
  onDifficulty: (d) => init(d),
  onRestart: () => init(state.diff)
});

init('easy');
