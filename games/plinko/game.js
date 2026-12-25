'use strict';

// ---------- Plinko Drop — tuning ----------
const W = 760, H = 780, GRAV = 1500, DROP_Y = 66, DROPPER_Y = 38, START_VY = 70;
const ZIGZAG = 0.08, AIM_BIAS = 0.15, TARGET_BONUS = 25, BEST_KEY = 'best-plinko', STEP_LEFT = 38;
const EMOJI_FONT = '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
const UI_FONT = '"Baloo 2", "Comic Sans MS", "Segoe UI", sans-serif';
// Row r has r + 2 pegs; N rows give N + 1 slots. Values are symmetric, centre last.
const DIFFS = {
  easy:   { key: 'easy',   rows: 8,  chips: 10, target: 150, values: [5, 10, 15, 20, 50, 20, 15, 10, 5] },
  medium: { key: 'medium', rows: 10, chips: 9,  target: 200, values: [5, 10, 15, 20, 30, 100, 30, 20, 15, 10, 5] },
  hard:   { key: 'hard',   rows: 12, chips: 8,  target: 300, values: [5, 10, 15, 20, 30, 40, 200, 40, 30, 20, 15, 10, 5] }
};

const canvas = $('#canvas');
let ctx = null;
let state = null;
let rafId = null;
let best = readBest();

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function readBest() {
  try {
    const n = parseInt(localStorage.getItem(BEST_KEY), 10);
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch (err) { return null; }
}
function saveBest(v) {
  try { localStorage.setItem(BEST_KEY, String(v)); } catch (err) { /* storage unavailable */ }
}
function setText(id, value) {
  const el = document.getElementById(id);
  if (el) el.textContent = String(value);
}
function plural(n, word) { return n + ' ' + word + (n === 1 ? '' : 's'); }
function updateStats() {
  if (!state) return;
  setText('chips', state.chipsLeft);
  setText('score', state.score);
  setText('target', state.targetCleared ? state.cfg.target + ' ✅' : state.cfg.target);
  setText('best', best === null ? '—' : best);
}

// ---------- Board layout ----------
function makeLayout(cfg) {
  const N = cfg.rows, s = Math.min(60, 640 / (N + 1)), sx = W / 2;
  const trayW = (N + 1) * s, x0 = sx - trayW / 2;
  const slotH = 48, slotBottom = H - 14, slotTop = slotBottom - slotH;
  const topY = 126, lastRowY = slotTop - 26, rowGap = (lastRowY - topY) / (N - 1);
  return {
    N, s, sx, trayW, x0, slotH, slotTop, slotBottom, topY, rowGap, lastRowY,
    slotLeft: (g) => x0 + g * s,
    slotCenter: (g) => x0 + (g + 0.5) * s,
    rowY: (r) => topY + r * rowGap,
    // Gap g of row r (0..r) sits between pegs g and g+1; gapX(N-1, g) is slot g's centre.
    gapX: (r, g) => sx + (g - r / 2) * s,
    pegX: (r, p) => sx + (p - (r + 1) / 2) * s,
    dropMin: x0 + 26, dropMax: x0 + trayW - 26
  };
}

// ---------- Setup & loop ----------
function stopLoop() {
  // The only pending callback is our requestAnimationFrame; cancel it and drop the id.
  if (rafId !== null && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId);
  rafId = null;
}
function startLoop() {
  if (typeof requestAnimationFrame === 'function') rafId = requestAnimationFrame(frame);
}

function init(diff) {
  stopLoop();                                   // cancel any pending frame from the previous game
  const key = DIFFS[diff] ? diff : 'easy';
  const cfg = DIFFS[key], lay = makeLayout(cfg);
  best = readBest();
  state = {
    diff: key, cfg, lay, phase: 'ready', over: false,
    chipsLeft: cfg.chips, score: 0, targetCleared: false,
    dropperX: lay.sx, chip: null, settleT: 0, lastSlot: -1,
    flash: cfg.values.map(() => 0), pegPing: [],
    particles: [], pops: [], trail: [], banner: null, time: 0, last: 0
  };
  for (let r = 0; r < lay.N; r++) state.pegPing.push(new Array(r + 2).fill(0));
  if (typeof hideModal === 'function') hideModal();
  if (canvas) { canvas.width = W; canvas.height = H; }
  if (canvas && canvas.getContext) {
    try { ctx = canvas.getContext('2d'); } catch (err) { ctx = null; }
  }
  updateStats();
  render(state);
  startLoop();
}

function frame(now) {
  rafId = null;
  const s = state;
  if (!s) return;
  const t = typeof now === 'number' ? now : 0;
  if (!s.last) s.last = t;
  let dt = (t - s.last) / 1000;
  s.last = t;
  if (!(dt > 0)) dt = 0;
  if (dt > 0.05) dt = 0.05;
  update(s, dt);
  render(s);
  if (state === s && !s.over) rafId = requestAnimationFrame(frame);
}

// ---------- Chip simulation ----------
function decideDir(s, chip) {
  let pR;
  if (chip.row === 0) {
    // Where the dropper sits gives the first bounce a gentle nudge.
    pR = 0.5 + AIM_BIAS * clamp((s.dropperX - s.lay.sx) / ((s.lay.N / 2) * s.lay.s), -1, 1);
  } else {
    // Prefer the opposite side from the last bounce, so a chip never streaks all one way.
    pR = 0.5 + (chip.lastDir === 'L' ? ZIGZAG : chip.lastDir === 'R' ? -ZIGZAG : 0);
  }
  return Math.random() < pR ? 'R' : 'L';
}

function dropChip(s) {
  if (!s || s.over || s.phase !== 'ready' || s.chipsLeft <= 0) return;
  const lay = s.lay;
  s.chipsLeft--;
  s.phase = 'falling';
  s.banner = null;
  s.chip = {
    x: s.dropperX, y: DROP_Y, vy: START_VY, row: 0, g: 0, lastDir: null,
    segFromX: s.dropperX, segToX: lay.gapX(0, 0), segY0: DROP_Y, segY1: lay.rowY(0), trailT: 0
  };
  updateStats();
}

function stepChip(s, dt) {
  const chip = s.chip, lay = s.lay;
  if (!chip) { s.phase = 'ready'; return; }
  chip.vy += GRAV * dt;
  chip.y += chip.vy * dt;
  const span = Math.max(1, chip.segY1 - chip.segY0);
  const p = clamp((chip.y - chip.segY0) / span, 0, 1);
  const e = p * p * (3 - 2 * p);                // ease sideways: falls under gravity, slides to the next gap
  chip.x = chip.segFromX + (chip.segToX - chip.segFromX) * e;
  chip.trailT -= dt;
  if (chip.trailT <= 0) { s.trail.push({ x: chip.x, y: chip.y, life: 0.3 }); chip.trailT = 0.03; }
  if (p >= 1) reachRow(s, chip);
}

function reachRow(s, chip) {
  const lay = s.lay;
  chip.y = chip.segY1; chip.x = chip.segToX;
  if (chip.row >= lay.N) { landChip(s, chip); return; }
  const r = chip.row, dir = decideDir(s, chip);
  chip.g += dir === 'R' ? 1 : 0;
  chip.lastDir = dir;
  chip.row++;
  s.pegPing[r][chip.g] = 0.28;                 // the peg that just sent the chip on its way
  chip.segFromX = chip.x; chip.segY0 = chip.y; chip.vy = Math.max(110, chip.vy * 0.55);
  if (chip.row >= lay.N) { chip.segToX = lay.slotCenter(chip.g); chip.segY1 = lay.slotTop + 12; }
  else { chip.segToX = lay.gapX(chip.row, chip.g); chip.segY1 = lay.rowY(chip.row); }
}

function landChip(s, chip) {
  const lay = s.lay, slot = chip.g, value = s.cfg.values[slot];
  s.phase = 'settle'; s.settleT = 0.75; s.lastSlot = slot; s.flash[slot] = 0.75;
  s.score += value;
  burst(s, lay.slotCenter(slot), lay.slotTop + 10, value);
  s.pops.push({
    x: lay.slotCenter(slot), y: lay.slotTop - 10, text: '+' + value, life: 1.15,
    size: value >= 100 ? 36 : 28, color: value >= 100 ? '#c2255c' : '#0b6e99'
  });
  let cleared = false;
  if (!s.targetCleared && s.score >= s.cfg.target) {
    s.targetCleared = true; cleared = true; s.score += TARGET_BONUS;
    s.banner = { text: 'TARGET CLEARED! +' + TARGET_BONUS, t: 2.6 };
  }
  if (value >= 50 || cleared) { if (typeof burstConfetti === 'function') burstConfetti(); }
  updateStats();
}

function burst(s, x, y, value) {
  const big = value >= 100, mid = value >= 40;
  const colors = big ? ['#ffd84d', '#ff7e67', '#fff3d6', '#ffffff', '#f6c453']
    : mid ? ['#ffd84d', '#fff3d6', '#4caf9b', '#ffffff']
    : ['#9be7ff', '#ffffff', '#d8f3ec', '#cfe8ff'];
  const n = big ? 30 : mid ? 18 : 11;
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.5, sp = 120 + Math.random() * 280, life = 0.55 + Math.random() * 0.5;
    s.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, g: 640, life, life0: life, size: 3 + Math.random() * 4, color: pick(colors), text: '' });
  }
  if (value >= 200) {
    for (let i = 0; i < 8; i++) {
      const a = Math.random() * Math.PI * 2, sp = 60 + Math.random() * 170, life = 0.7 + Math.random() * 0.5;
      s.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 80, g: 90, life, life0: life, size: 19 + Math.random() * 9, color: '#ffd84d', text: i % 2 ? '⭐' : '✨' });
    }
  }
}

function update(s, dt) {
  s.time += dt;
  if (s.banner) { s.banner.t -= dt; if (s.banner.t <= 0) s.banner = null; }
  for (let i = 0; i < s.flash.length; i++) if (s.flash[i] > 0) s.flash[i] = Math.max(0, s.flash[i] - dt);
  for (const row of s.pegPing) for (let i = 0; i < row.length; i++) if (row[i] > 0) row[i] = Math.max(0, row[i] - dt);
  for (const p of s.particles) { p.life -= dt; p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; }
  s.particles = s.particles.filter((p) => p.life > 0);
  for (const p of s.pops) { p.life -= dt; p.y -= 34 * dt; }
  s.pops = s.pops.filter((p) => p.life > 0);
  for (const tr of s.trail) tr.life -= dt;
  s.trail = s.trail.filter((tr) => tr.life > 0);

  if (s.phase === 'falling') stepChip(s, dt);
  else if (s.phase === 'settle') {
    s.settleT -= dt;
    if (s.settleT <= 0) {
      s.chip = null;
      if (s.chipsLeft <= 0) endGame(s); else s.phase = 'ready';
    }
  }
}

function endGame(s) {
  if (s.phase === 'over') return;
  s.phase = 'over'; s.over = true;
  const record = best === null || s.score > best;
  if (record) { best = s.score; saveBest(best); }
  updateStats();
  if (typeof burstConfetti === 'function') burstConfetti();
  const bestLine = record ? 'That is a brand-new best score! 🌟' : `Your best score is ${best}. 🌟`;
  const cleared = s.targetCleared;
  const title = cleared ? '🎊 Target Cleared!' : '🎊 Great Dropping!';
  const text = cleared
    ? `You scored ${plural(s.score, 'point')} and cleared the ${s.cfg.target}-point target (that includes a +${TARGET_BONUS} bonus)! ${bestLine}`
    : `You scored ${plural(s.score, 'point')} — just ${s.cfg.target - s.score} away from the ${s.cfg.target}-point target. You've got this! ${bestLine}`;
  showModal(title, text, 'Play Again', () => init(s.diff));
}

// ---------- Input ----------
function setDropper(s, x) { s.dropperX = clamp(x, s.lay.dropMin, s.lay.dropMax); }
function pointerX(e) {
  if (!canvas || !canvas.getBoundingClientRect) return W / 2;
  const r = canvas.getBoundingClientRect();
  return (e.clientX - r.left) * (r.width ? W / r.width : 1);
}
function onPointerMove(e) {
  if (state && !state.over && state.phase === 'ready') setDropper(state, pointerX(e));
}
function onPointerDown(e) {
  const s = state;
  if (!s || s.over || (e && e.button > 0)) return;
  if (e && e.preventDefault) e.preventDefault();
  setDropper(s, pointerX(e));
  dropChip(s);
}
function onKey(e) {
  const s = state;
  if (!s || s.over) return;
  const tag = e.target && e.target.tagName ? e.target.tagName : '';
  if (tag === 'SELECT' || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'BUTTON' || tag === 'A') return;
  const k = e.key;
  if (k === 'ArrowLeft' || k === 'a' || k === 'A') { if (e.preventDefault) e.preventDefault(); setDropper(s, s.dropperX - STEP_LEFT); }
  else if (k === 'ArrowRight' || k === 'd' || k === 'D') { if (e.preventDefault) e.preventDefault(); setDropper(s, s.dropperX + STEP_LEFT); }
  else if (k === ' ' || k === 'Spacebar') { if (e.preventDefault) e.preventDefault(); dropChip(s); }
}
if (canvas && canvas.addEventListener) {
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerdown', onPointerDown);
}
if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('keydown', onKey);

// ---------- Drawing ----------
function rrect(x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function label(text, x, y, size, color, outline) {
  ctx.font = '800 ' + size + 'px ' + UI_FONT;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(4, size * 0.2); ctx.strokeStyle = outline || 'rgba(255,255,255,0.94)';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color; ctx.fillText(text, x, y);
  ctx.textBaseline = 'alphabetic';
}
function slotStyle(v) {
  if (v >= 200) return { bg: '#ffc93c', fg: '#7a3b00' };
  if (v >= 100) return { bg: '#ff7e67', fg: '#ffffff' };
  if (v >= 40) return { bg: '#f6c453', fg: '#6b4300' };
  if (v >= 15) return { bg: '#4caf9b', fg: '#ffffff' };
  return { bg: '#5b9bd5', fg: '#ffffff' };
}

function drawSlots(s) {
  const lay = s.lay;
  for (let g = 0; g <= lay.N; g++) {
    const v = s.cfg.values[g], st = slotStyle(v), x = lay.slotLeft(g) + 2, w = lay.s - 4;
    const y = lay.slotTop, h = lay.slotH, flash = s.flash[g] || 0, cx = lay.slotCenter(g);
    if (flash > 0) {
      ctx.fillStyle = 'rgba(255, 214, 77, ' + (flash * 0.75).toFixed(2) + ')';
      rrect(x - 4, y - 7, w + 8, h + 14, 16); ctx.fill();
    }
    ctx.fillStyle = st.bg; rrect(x, y, w, h, 12); ctx.fill();
    if (flash > 0) {
      ctx.fillStyle = 'rgba(255, 255, 255, ' + (flash * 0.6).toFixed(2) + ')';
      rrect(x, y, w, h, 12); ctx.fill();
    }
    ctx.fillStyle = st.fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (v >= 200) {
      ctx.font = '15px ' + EMOJI_FONT; ctx.fillText('🌟', cx, y + 12);
      ctx.font = '800 17px ' + UI_FONT; ctx.fillText('200', cx, y + 34);
    } else {
      ctx.font = '800 ' + Math.round(lay.s * 0.42) + 'px ' + UI_FONT; ctx.fillText(String(v), cx, y + h / 2 + 1);
    }
  }
  ctx.textBaseline = 'alphabetic';
}

function drawPegs(s) {
  const lay = s.lay;
  for (let r = 0; r < lay.N; r++) {
    const y = lay.rowY(r);
    for (let p = 0; p <= r + 1; p++) {
      const x = lay.pegX(r, p), ping = s.pegPing[r][p] || 0;
      ctx.fillStyle = 'rgba(51, 80, 94, 0.13)'; ctx.beginPath(); ctx.arc(x + 1.5, y + 2.5, 6.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = ping > 0 ? '#ffd84d' : '#ffffff'; ctx.beginPath(); ctx.arc(x, y, ping > 0 ? 7.5 : 6, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = ping > 0 ? '#f0a020' : '#8fc4d8'; ctx.lineWidth = 2; ctx.stroke();
    }
  }
}

function drawChip(x, y, r) {
  ctx.fillStyle = 'rgba(122, 59, 0, 0.18)'; ctx.beginPath(); ctx.arc(x + 1.5, y + 2.5, r, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ff7e67'; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3; ctx.stroke();
  ctx.fillStyle = '#fff3d6'; ctx.beginPath(); ctx.arc(x, y, r * 0.38, 0, Math.PI * 2); ctx.fill();
}

function render(s) {
  if (!ctx) return;
  const lay = s.lay, t = s.time, chipR = Math.min(12, lay.s * 0.24);
  // Backdrop
  ctx.fillStyle = '#fff7e8'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(246, 196, 83, 0.16)'; ctx.beginPath(); ctx.arc(70, 120, 150, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(76, 175, 155, 0.12)'; ctx.beginPath(); ctx.arc(W - 50, H - 140, 170, 0, Math.PI * 2); ctx.fill();
  // Board panel
  ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
  rrect(lay.x0 - 28, lay.topY - 34, lay.trayW + 56, lay.slotBottom - lay.topY + 44, 30); ctx.fill();
  // Dropper rail and drop guide
  ctx.strokeStyle = 'rgba(51, 80, 94, 0.14)'; ctx.lineWidth = 8; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(lay.dropMin - 6, DROPPER_Y + 24); ctx.lineTo(lay.dropMax + 6, DROPPER_Y + 24); ctx.stroke();
  ctx.strokeStyle = 'rgba(255, 126, 103, 0.55)'; ctx.lineWidth = 3; ctx.setLineDash([5, 9]);
  ctx.beginPath(); ctx.moveTo(s.dropperX, DROPPER_Y + 28); ctx.lineTo(s.dropperX, lay.rowY(0) - 18); ctx.stroke();
  ctx.setLineDash([]);

  drawSlots(s);
  drawPegs(s);

  // Trail left by the falling chip
  ctx.fillStyle = '#ffb3a5';
  for (const tr of s.trail) {
    ctx.globalAlpha = Math.max(0, tr.life / 0.3) * 0.7;
    ctx.beginPath(); ctx.arc(tr.x, tr.y, 4, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // Particles (confetti bits and stars)
  for (const p of s.particles) {
    ctx.globalAlpha = Math.max(0, Math.min(1, p.life / (p.life0 || 0.8)));
    if (p.text) {
      ctx.font = p.size + 'px ' + EMOJI_FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(p.text, p.x, p.y); ctx.textBaseline = 'alphabetic';
    } else {
      ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
  // Falling or landed chip
  if (s.chip) {
    const bob = s.phase === 'settle' ? Math.sin(t * 18) * 1.5 : 0;
    drawChip(s.chip.x, s.chip.y + bob, chipR);
  }
  // Dropper
  ctx.font = '42px ' + EMOJI_FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('🎯', s.dropperX, DROPPER_Y + (s.phase === 'ready' ? Math.sin(t * 3) * 3 : 0));
  ctx.textBaseline = 'alphabetic';

  // Floating score pops, banner and hint
  for (const p of s.pops) {
    ctx.globalAlpha = Math.max(0, Math.min(1, p.life / 0.55));
    label(p.text, p.x, p.y, p.size, p.color, 'rgba(255,255,255,0.95)');
    ctx.globalAlpha = 1;
  }
  if (s.banner) {
    ctx.globalAlpha = Math.max(0, Math.min(1, s.banner.t * 1.6));
    label(s.banner.text, W / 2, 340, 40, '#d6335c', 'rgba(255,255,255,0.97)');
    ctx.globalAlpha = 1;
  }
  if (s.phase === 'ready' && !s.over) {
    label('Click or press Space to drop!', W / 2, 100, 21, '#5b7a86', 'rgba(255,255,255,0.95)');
  }
}

initGameFrame({
  title: 'Plinko Drop',
  emoji: '🎊',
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
