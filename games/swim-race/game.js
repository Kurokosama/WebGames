'use strict';

/* Swim Race — alternate ← / → on the beat to power your swimmer down a 50 m pool. */

const BEST_KEY = 'best-swim-race';
const W = 860, H = 520, DIST = 50;         // canvas size and meters to the far wall
const POOL = { x: 16, y: 12, w: 828, h: 496 };
const LANE_H = POOL.h / 4;
const X0 = POOL.x + 98;                    // screen x at 0 m
const X1 = POOL.x + POOL.w - 62;           // screen x at 50 m

const DIFFS = {
  easy: { bpm: 100, impulse: 0.80, drag: 1.00, perfectWin: 0.14, goodWin: 0.30, goodPower: 0.9,
    ai: [1.02, 0.95, 0.88], strokeCost: 1.5, regen: 2.0, missDrain: 7, offDrain: 4, tireFactor: 0.55 },
  medium: { bpm: 120, impulse: 0.78, drag: 1.05, perfectWin: 0.115, goodWin: 0.24, goodPower: 0.9,
    ai: [1.34, 1.25, 1.16], strokeCost: 1.9, regen: 2.3, missDrain: 9, offDrain: 5, tireFactor: 0.55 },
  hard: { bpm: 138, impulse: 0.80, drag: 1.02, perfectWin: 0.095, goodWin: 0.20, goodPower: 0.9,
    ai: [1.62, 1.52, 1.42], strokeCost: 2.0, regen: 2.6, missDrain: 11, offDrain: 6, tireFactor: 0.55 }
};

let state = null;   // everything that belongs to one race lives here
let gen = 0;        // bumped whenever timers are cleared; stale callbacks see a mismatch
let rafId = 0;
let timeouts = [];

// ---------- Tracked timers (the only setTimeout / rAF entry points) ----------
function later(fn, ms) {
  const g = gen;
  const id = setTimeout(() => {
    const at = timeouts.indexOf(id);
    if (at >= 0) timeouts.splice(at, 1);
    if (g === gen) fn();
  }, ms);
  timeouts.push(id);
  return id;
}

function requestFrame(fn) {
  if (typeof requestAnimationFrame === 'function') return requestAnimationFrame(fn);
  return setTimeout(() => fn(Date.now()), 16);
}

function clearTimers() {
  gen++;
  for (const id of timeouts) clearTimeout(id);
  timeouts = [];
  if (rafId) {
    if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId);
    else clearTimeout(rafId);
    rafId = 0;
  }
}

// ---------- Helpers ----------
function readBest() {
  try {
    const n = parseFloat(localStorage.getItem(BEST_KEY));
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch (err) { return null; }
}

function ordinal(n) { return ['1st', '2nd', '3rd', '4th'][n - 1] || (n + 'th'); }
function setText(el, text) { if (el && el.textContent !== text) el.textContent = text; }
function laneCenter(i) { return POOL.y + LANE_H * (i + 0.5); }
function meterX(m) { return X0 + (X1 - X0) * Math.min(1, Math.max(0, m / DIST)); }

function rivalMult(profile, p) {
  if (profile === 'Sprinter') return 1.10 - 0.2 * p;
  if (profile === 'Kicker') return 0.90 + 0.2 * p;
  return 1;
}

function makeRival(lane, name, color, base, profile, phase) {
  return { lane, name, color, base, profile, phase, isPlayer: false,
    dist: 0, speed: 0, stamina: 100, finished: false, finishTime: 0 };
}

// ---------- Setup ----------
function init(diff) {
  clearTimers();
  const key = DIFFS[diff] ? diff : 'easy';
  const cfg = DIFFS[key];
  const canvas = $('#canvas');
  canvas.width = W; canvas.height = H;
  let ctx = null;
  try { ctx = canvas.getContext('2d'); } catch (err) { ctx = null; }

  const racers = [
    makeRival(0, 'Riley', '#ff7e67', cfg.ai[0], 'Steady', 0.4),
    makeRival(1, 'Mika', '#9b7edb', cfg.ai[1], 'Sprinter', 2.1),
    makeRival(3, 'Jo', '#2f9c82', cfg.ai[2], 'Kicker', 4.0)
  ];
  const player = {
    lane: 2, name: 'You', color: '#f6c453', isPlayer: true, base: 0, profile: null, phase: 0,
    dist: 0, speed: 0, stamina: 100, nextSide: 'L', lastBeat: -1, lastStroke: -9,
    stall: 0, finished: false, finishTime: 0
  };
  racers.splice(2, 0, player);
  state = {
    diff: key, cfg, ctx, phase: 'countdown', count: 3, time: 0, b0: 0.9,
    racers, player, order: [], result: null, newBest: false,
    best: readBest(), tries: 0, strokes: 0, perfects: 0, misses: 0
  };

  if (typeof hideModal === 'function') hideModal();
  setFeedback('Get ready to swim!', '');
  $('#tempo-label').textContent = cfg.bpm + ' BPM';
  $('#stamina-num').textContent = '100';
  $('#stamina-fill').style.width = '100%';
  $('#stamina-fill').classList.remove('low');
  $('#beat-orb').style.transform = 'scale(0.55)';
  $('#beat-orb').style.opacity = '0.35';
  paintButtons();
  renderHud();
  draw();
  countTick(3);
}

function countTick(n) {
  const s = state;
  if (!s || (s.phase !== 'countdown' && s.phase !== 'go')) return;
  s.count = n;
  if (n <= 0) s.phase = 'go';
  draw(); renderHud();
  if (n > 0) later(() => countTick(n - 1), 650);
  else later(beginRace, 450);
}

function beginRace() {
  const s = state;
  if (!s || s.phase !== 'go') return;
  s.phase = 'race'; s.time = 0; s.b0 = 0.9;
  setFeedback('Alternate ← then → on the beat!', '');
  startLoop(); draw(); renderHud();
}

function startLoop() {
  const g = gen;
  let last = 0;
  const frame = (ts) => {
    if (g !== gen) return;
    const s = state;
    if (!s || s.phase !== 'race') return;
    const now = typeof ts === 'number' ? ts : Date.now();
    if (!last) last = now;
    let dt = (now - last) / 1000;
    last = now;
    if (!(dt > 0)) dt = 0;
    if (dt > 0.05) dt = 0.05;
    step(dt); draw(); renderHud();
    if (g === gen && state && state.phase === 'race') rafId = requestFrame(frame);
  };
  rafId = requestFrame(frame);
}

// ---------- Simulation ----------
function step(dt) {
  const s = state;
  if (!s || s.phase !== 'race' || !(dt > 0)) return;
  s.time += dt;
  const p = s.player;

  // Stamina refills between splashes (a short pause after every press).
  if (s.time - p.lastStroke > 0.2) p.stamina = Math.min(100, p.stamina + s.cfg.regen * dt);
  if (p.stall > 0) p.stall = Math.max(0, p.stall - dt);
  const drag = s.cfg.drag + (p.stall > 0 ? 3.2 : 0);
  p.speed *= Math.exp(-drag * dt);
  if (p.speed < 0.001) p.speed = 0;
  if (!p.finished) {
    p.dist += p.speed * dt;
    if (p.dist >= DIST) {
      p.dist = DIST; p.finished = true; p.finishTime = s.time; s.order.push('You');
    }
  }

  for (const r of s.racers) {
    if (r.isPlayer || r.finished) continue;
    const prog = Math.min(1, Math.max(0, r.dist / DIST));
    const noise = 1 + 0.02 * Math.sin(s.time * 1.7 + r.phase);
    r.dist += r.base * rivalMult(r.profile, prog) * noise * dt;
    if (r.dist >= DIST) {
      r.dist = DIST; r.finished = true; r.finishTime = s.time; s.order.push(r.name);
    }
  }
  if (p.finished || s.racers.every((r) => r.isPlayer || r.finished)) finishRace();
}

function stroke(side) {
  const s = state;
  if (!s || s.phase !== 'race') return;
  const p = s.player, cfg = s.cfg;
  if (p.finished) return;
  const T = 60 / cfg.bpm;
  s.tries++;

  // Same side twice: stall, lose stamina, keep the expected side unchanged.
  if (side !== p.nextSide) {
    p.speed *= 0.45; p.stall = 0.28;
    p.stamina = Math.max(0, p.stamina - cfg.missDrain);
    p.lastStroke = s.time; s.misses++;
    setFeedback('Same side! Alternate ← then →', 'bad');
    paintButtons(); renderHud();
    return;
  }

  const n = Math.round((s.time - s.b0) / T);
  const err = Math.abs(s.time - (s.b0 + n * T));
  let quality = 'off', power = 0.15, cost = cfg.offDrain;
  if (n >= 0 && n !== p.lastBeat && err <= cfg.goodWin) {
    p.lastBeat = n;                      // one scored stroke per beat
    if (err <= cfg.perfectWin) { quality = 'perfect'; power = 1; cost = cfg.strokeCost; }
    else { quality = 'good'; power = cfg.goodPower; cost = cfg.strokeCost; }
  }

  const tired = p.stamina <= 0.5;
  if (tired) power *= cfg.tireFactor;
  p.stamina = Math.max(0, p.stamina - cost);
  p.speed = Math.min(3.2, p.speed + cfg.impulse * power);
  p.stall = 0;
  p.nextSide = side === 'L' ? 'R' : 'L';
  p.lastStroke = s.time;
  s.strokes++;
  if (quality === 'perfect') s.perfects++;

  if (tired && quality !== 'off') setFeedback('Tired! Ease off a moment to let stamina refill.', 'bad');
  else if (quality === 'perfect') setFeedback('Perfect stroke! ⭐', 'perfect');
  else if (quality === 'good') setFeedback('Nice stroke!', 'good');
  else setFeedback('Off beat — tap when the dot fills the ring!', 'bad');
  paintButtons();
  renderHud();
}

function finishRace() {
  const s = state;
  if (!s || s.phase !== 'race') return;
  s.phase = 'over';
  const p = s.player;
  let place = 4;
  if (p.finished) {
    const at = s.order.indexOf('You');
    if (at >= 0) place = at + 1;
  }
  const raw = p.finished ? p.finishTime : s.time;
  const time = Math.round(raw * 100) / 100;     // one shared rounding for best, modal and HUD
  s.result = { place, time, finished: p.finished };
  let record = false;
  if (place === 1) {
    const prev = s.best;
    record = prev === null || time < prev;
    if (record) {
      s.best = time;
      try { localStorage.setItem(BEST_KEY, time.toFixed(2)); } catch (err) { /* storage unavailable */ }
    }
  }
  s.newBest = record;
  draw(); renderHud(); paintButtons();

  const secs = time.toFixed(1);
  const titles = ['🏆 You Win!', '🥈 So close!', '🥉 Nice swim!', '💙 Great effort!'];
  let text;
  if (place === 1) {
    text = (record ? 'New best time! ' : '') + 'You touched the wall 1st in ' + secs + 's! Your rhythm was fantastic.';
    if (typeof burstConfetti === 'function') burstConfetti();
  } else if (p.finished) {
    text = 'You finished ' + ordinal(place) + ' of 4 in ' + secs + 's. Keep alternating ← and → right on the beat — you will catch them next time!';
  } else {
    text = 'The other swimmers reached the wall first this time. Alternate ← and → on the beat to keep your speed up — you will get them next time!';
  }
  showModal(titles[place - 1] || titles[3], text, 'Play Again', () => init(s.diff));
}

// ---------- DOM HUD ----------
function setFeedback(text, kind) {
  const el = $('#feedback');
  if (!el) return;
  el.textContent = text;
  el.className = 'feedback' + (kind ? ' ' + kind : '');
}

function paintButtons() {
  const s = state;
  if (!s || !s.player) return;
  const on = s.phase !== 'over';
  $('#btn-left').classList.toggle('next', on && s.player.nextSide === 'L');
  $('#btn-right').classList.toggle('next', on && s.player.nextSide === 'R');
}

function renderHud() {
  const s = state;
  if (!s) return;
  const p = s.player;
  const T = 60 / s.cfg.bpm;
  const running = s.phase === 'race' || s.phase === 'over';
  let place = 1;
  if (s.result) place = s.result.place;
  else for (const r of s.racers) if (!r.isPlayer && r.dist > p.dist) place++;

  setText($('#stat-place'), running ? ordinal(place) : '—');
  const shown = s.result ? s.result.time : s.time;
  setText($('#stat-time'), running ? shown.toFixed(1) + 's' : '0.0s');
  setText($('#stat-best'), s.best === null ? '—' : s.best.toFixed(1) + 's');

  const stamina = Math.max(0, Math.min(100, p.stamina));
  setText($('#stamina-num'), String(Math.round(stamina)));
  const fill = $('#stamina-fill');
  fill.style.width = stamina.toFixed(1) + '%';
  fill.classList.toggle('low', stamina < 20);
  const bar = $('#stamina-bar');
  if (bar) bar.setAttribute('aria-valuenow', String(Math.round(stamina)));

  let frac = 0;
  if (s.time >= s.b0) frac = ((s.time - s.b0) / T) % 1;
  const orb = $('#beat-orb');
  orb.style.transform = 'scale(' + (0.55 + 0.45 * frac).toFixed(3) + ')';
  orb.style.opacity = (0.35 + 0.65 * frac).toFixed(2);
}

// ---------- Canvas ----------
function dot(c, x, y, r, fill) {
  c.fillStyle = fill;
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
}

function label(c, text, x, y, font, fill) {
  c.font = font;
  c.fillStyle = fill;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(text, x, y);
}

function draw() {
  const s = state;
  if (!s || !s.ctx) return;
  const c = s.ctx;
  c.clearRect(0, 0, W, H);
  c.fillStyle = '#e8f7ff';
  c.fillRect(0, 0, W, H);
  const water = c.createLinearGradient(0, POOL.y, 0, POOL.y + POOL.h);
  water.addColorStop(0, '#a9e4fb');
  water.addColorStop(0.55, '#79cdf2');
  water.addColorStop(1, '#5ab9e8');
  c.fillStyle = water;
  c.beginPath();
  c.roundRect(POOL.x, POOL.y, POOL.w, POOL.h, 26);
  c.fill();
  c.save();
  c.beginPath();
  c.roundRect(POOL.x, POOL.y, POOL.w, POOL.h, 26);
  c.clip();
  drawWater(s, c);
  drawWall(s, c);
  c.restore();
  drawLaneMarks(s, c);
  drawSwimmers(s, c);
  if (s.phase === 'countdown' || s.phase === 'go') drawCountdown(s, c);
}

function drawWater(s, c) {
  c.fillStyle = 'rgba(246, 196, 83, 0.15)';                    // the player's lane
  c.fillRect(POOL.x, POOL.y + LANE_H * 2, POOL.w, LANE_H);
  c.strokeStyle = 'rgba(255, 255, 255, 0.30)';                  // gentle shimmer lines
  c.lineWidth = 3;
  c.lineCap = 'round';
  for (let i = 0; i < 4; i++) {
    c.beginPath();
    for (let x = POOL.x + 100; x <= POOL.x + POOL.w - 60; x += 26) {
      const y = laneCenter(i) - 36 + Math.sin(x * 0.03 + s.time * 1.4 + i * 1.9) * 6;
      if (x === POOL.x + 100) c.moveTo(x, y); else c.lineTo(x, y);
    }
    c.stroke();
  }
  for (let i = 1; i < 4; i++) {                                 // lane ropes
    const y = POOL.y + LANE_H * i;
    for (let x = POOL.x + 28, k = 0; x < POOL.x + POOL.w - 46; x += 23, k++) {
      dot(c, x, y, 5.5, k % 2 === 0 ? '#ff8f78' : '#fff8e8');
    }
  }
  c.strokeStyle = 'rgba(255, 255, 255, 0.6)';                   // start line
  c.lineWidth = 3;
  c.setLineDash([9, 9]);
  c.beginPath();
  c.moveTo(X0 - 36, POOL.y + 10);
  c.lineTo(X0 - 36, POOL.y + POOL.h - 10);
  c.stroke();
  c.setLineDash([]);
}

function drawWall(s, c) {
  const wx = POOL.x + POOL.w - 42;                              // checkered finish wall
  const rowH = POOL.h / 26;
  for (let r = 0; r < 26; r++) {
    for (let col = 0; col < 2; col++) {
      c.fillStyle = (r + col) % 2 === 0 ? '#ffffff' : '#33505e';
      c.fillRect(wx + col * 21, POOL.y + r * rowH, 21, rowH + 0.5);
    }
  }
  c.fillStyle = 'rgba(255, 255, 255, 0.85)';                    // 10 m distance ticks
  for (let m = 10; m <= 40; m += 10) c.fillRect(meterX(m) - 1, POOL.y, 2, 12);
}

function drawLaneMarks(s, c) {
  for (let i = 0; i < s.racers.length; i++) {
    const cy = laneCenter(i);
    dot(c, POOL.x + 26, cy, 16, s.racers[i].color);
    label(c, String(i + 1), POOL.x + 26, cy + 1, '800 18px "Baloo 2", "Segoe UI", sans-serif', '#ffffff');
    label(c, s.racers[i].name, POOL.x + 26, cy + 27, '700 13px "Baloo 2", "Segoe UI", sans-serif', '#21495b');
  }
}

function drawSwimmers(s, c) {
  for (let i = 0; i < s.racers.length; i++) {
    const r = s.racers[i];
    const x = meterX(r.dist);
    const y = laneCenter(i) + 3;
    const speed = r.isPlayer ? r.speed : (r.finished ? 0 : r.base);
    if (speed > 0.3 && s.phase === 'race') {                    // bubble wake
      for (let k = 0; k < 3; k++) {
        const bx = x - 34 - k * 15 - ((s.time * 60 + k * 9 + i * 7) % 14);
        const by = y + Math.sin(s.time * 4.5 + k * 1.9 + i) * 10;
        c.fillStyle = 'rgba(255, 255, 255, ' + (0.55 - k * 0.14).toFixed(2) + ')';
        c.beginPath();
        c.arc(bx, by, 4.5 - k, 0, Math.PI * 2);
        c.fill();
      }
    }
    if (r.isPlayer) {                                           // gold halo under "You"
      c.strokeStyle = 'rgba(246, 196, 83, 0.95)';
      c.lineWidth = 4;
      c.beginPath();
      c.ellipse(x, y + 17, 32, 13, 0, 0, Math.PI * 2);
      c.stroke();
    }
    c.save();
    c.translate(x, y);
    c.scale(-1, 1);                                             // swim toward the wall
    c.font = '44px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#1b4a5c';
    c.fillText('🏊', 0, 0);
    c.restore();
  }
}

function drawCountdown(s, c) {
  c.fillStyle = 'rgba(255, 255, 255, 0.58)';
  c.beginPath();
  c.roundRect(POOL.x, POOL.y, POOL.w, POOL.h, 26);
  c.fill();
  label(c, s.count > 0 ? String(s.count) : 'GO!', W / 2, POOL.y + POOL.h / 2 - 22,
    '800 132px "Baloo 2", "Segoe UI", sans-serif', '#33505e');
  label(c, s.count > 0 ? 'Get ready to swim!' : 'Alternate ← then → on the beat!', W / 2,
    POOL.y + POOL.h / 2 + 74, '700 26px "Baloo 2", "Segoe UI", sans-serif', '#33505e');
}

// ---------- Events (bound once; everything reads the current `state`) ----------
function bindEvents() {
  const left = $('#btn-left');
  const right = $('#btn-right');
  left.addEventListener('pointerdown', (e) => { e.preventDefault(); stroke('L'); });
  right.addEventListener('pointerdown', (e) => { e.preventDefault(); stroke('R'); });
  const keyActivate = (side) => (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    if (!e.repeat) stroke(side);
  };
  left.addEventListener('keydown', keyActivate('L'));
  right.addEventListener('keydown', keyActivate('R'));
  document.addEventListener('keydown', (e) => {
    let side = null;
    if (e.key === 'ArrowLeft') side = 'L';
    else if (e.key === 'ArrowRight') side = 'R';
    if (!side) return;
    const tag = e.target && e.target.tagName ? String(e.target.tagName) : '';
    if (/INPUT|TEXTAREA|SELECT/.test(tag)) return;
    e.preventDefault();
    if (!e.repeat) stroke(side);
  });
}

// Small bridge for automated play-testing.
window.__swimRace = {
  getState: () => state,
  stroke, step, draw, renderHud, LANE_H, POOL,
  begin: () => {
    const s = state;
    if (s && (s.phase === 'countdown' || s.phase === 'go')) { s.phase = 'go'; beginRace(); }
  },
  DIFFS, DIST, BEST_KEY, W, H
};

bindEvents();

initGameFrame({
  title: 'Swim Race',
  emoji: '🏊',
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
