'use strict';

let state = null;

const BEST_KEY = 'best-pin-the-tail';
const ROUNDS = 5;
const BOARD = { x: 0.15, y: 0.15, size: 0.70 };
const TAIL_MIN = 0.058;
const TAIL_MAX = 0.942;

const DIFFS = {
  easy:   { tolerance: 0.66, bull: 0.080, sway: 0,     rot: 0, period: 7 },
  medium: { tolerance: 0.56, bull: 0.060, sway: 0.012, rot: 0, period: 6 },
  hard:   { tolerance: 0.48, bull: 0.050, sway: 0.026, rot: 7, period: 5 }
};

// zone = where the missing tail belongs on each (hidden) party picture.
const PICTURES = [
  { key: 'fish', name: 'Fish', tail: 'fish tail', main: '🐠',
    zone: { x0: 0.64, x1: 0.84, y0: 0.44, y1: 0.72 },
    deco: [['🫧', 82, 16, 1.5], ['🫧', 90, 30, 1.0], ['🫧', 74, 8, 0.9], ['🪸', 12, 84, 1.6], ['🌿', 86, 88, 1.4], ['✨', 14, 16, 1.2]] },
  { key: 'whale', name: 'Whale', tail: 'whale tail', main: '🐳',
    zone: { x0: 0.66, x1: 0.85, y0: 0.36, y1: 0.62 },
    deco: [['💦', 22, 16, 1.5], ['🐟', 15, 76, 1.1], ['🐚', 86, 86, 1.2], ['✨', 84, 12, 1.1]] },
  { key: 'dragon', name: 'Dragon', tail: 'dragon tail', main: '🐉',
    zone: { x0: 0.62, x1: 0.84, y0: 0.58, y1: 0.82 },
    deco: [['⭐', 14, 16, 1.2], ['✨', 82, 12, 1.3], ['🔥', 12, 76, 1.4], ['☁️', 85, 40, 1.2]] }
];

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
  } catch (err) {
    return null;
  }
}

function saveBest(n) {
  try { localStorage.setItem(BEST_KEY, String(n)); } catch (err) { /* storage unavailable */ }
}

function setFeedback(text) {
  const el = $('#feedback');
  if (el) el.textContent = text;
}

function updateHud() {
  $('#stat-round').textContent = Math.min(state.round + 1, ROUNDS) + ' / ' + ROUNDS;
  $('#stat-last').textContent = state.lastPoints === null ? '—' : '+' + state.lastPoints;
  $('#stat-total').textContent = String(state.total);
  $('#stat-best').textContent = state.best === null ? '—' : String(state.best);
}

function buildPicture(pic) {
  const root = $('#picture');
  root.innerHTML = '';
  root.className = 'picture p-' + pic.key;
  pic.deco.forEach((d) => {
    const span = document.createElement('span');
    span.className = 'deco';
    span.textContent = d[0];
    span.style.left = d[1] + '%';
    span.style.top = d[2] + '%';
    span.style.fontSize = d[3] + 'em';
    root.appendChild(span);
  });
  const main = document.createElement('span');
  main.className = 'pic-main';
  main.textContent = pic.main;
  root.appendChild(main);
}

function paintTail() {
  const tail = $('#tail');
  tail.style.left = (state.tail.x * 100).toFixed(2) + '%';
  tail.style.top = (state.tail.y * 100).toFixed(2) + '%';
}

// Park the tail somewhere on the table frame, never on the picture itself.
function placeTailOffBoard() {
  const side = randInt(0, 3);
  const lo = 0.058;
  const hi = BOARD.x - 0.053; // keeps the whole tail off the picture
  if (side === 0) state.tail = { x: rand(lo, hi), y: rand(0.16, 0.84) };
  else if (side === 1) state.tail = { x: rand(1 - hi, 1 - lo), y: rand(0.16, 0.84) };
  else if (side === 2) state.tail = { x: rand(0.16, 0.84), y: rand(lo, hi) };
  else state.tail = { x: rand(0.16, 0.84), y: rand(1 - hi, 1 - lo) };
  paintTail();
}

function applyDrift() {
  const d = state.drift;
  const r = $('#stage').getBoundingClientRect();
  const size = r.width || 0;
  $('#board').style.transform = 'translate(' + (d.dx * size).toFixed(2) + 'px, ' +
    (d.dy * size).toFixed(2) + 'px) rotate(' + d.rot.toFixed(2) + 'deg)';
}

function scheduleFrame() {
  if (!state || state.phase !== 'aim') return;
  if (state.cfg.sway === 0 && state.cfg.rot === 0) return;
  nextFrame(frame);
}

function frame() {
  if (!state || state.phase !== 'aim') return;
  const c = state.cfg;
  const seconds = (Date.now() - state.roundStart) / 1000;
  const ang = seconds * Math.PI * 2 / c.period + state.driftPhase;
  state.drift = {
    dx: Math.sin(ang) * c.sway,
    dy: Math.cos(ang * 0.7) * c.sway * 0.55,
    rot: Math.sin(ang) * c.rot
  };
  applyDrift();
  nextFrame(frame);
}

function beginRound() {
  state.phase = 'aim';
  state.drag = null;
  state.drift = { dx: 0, dy: 0, rot: 0 };
  state.frozen = { dx: 0, dy: 0, rot: 0 };
  state.roundStart = Date.now();
  state.driftPhase = Math.random() * Math.PI * 2;

  const pic = pick(PICTURES);
  state.picture = pic;
  state.target = {
    x: rand(pic.zone.x0, pic.zone.x1),
    y: rand(pic.zone.y0, pic.zone.y1)
  };
  buildPicture(pic);
  const marker = $('#target-marker');
  marker.style.left = (state.target.x * 100).toFixed(2) + '%';
  marker.style.top = (state.target.y * 100).toFixed(2) + '%';

  $('#stage').classList.remove('revealed', 'over-board');
  $('#board').classList.remove('revealed');
  $('#board').style.transform = 'translate(0px, 0px) rotate(0deg)';
  $('#tail').classList.remove('pinned', 'dragging', 'wobble');
  placeTailOffBoard();

  const next = $('#next-btn');
  next.classList.add('off');
  next.textContent = state.round === ROUNDS - 1 ? 'See my score →' : 'Next tail →';
  setFeedback('🙈 No peeking! Drag the 🎯 tail onto the picture, then let go.');
  updateHud();
  scheduleFrame();
}

function init(diff) {
  clearTimers();
  const key = DIFFS[diff] ? diff : 'easy';
  state = {
    diff: key,
    cfg: DIFFS[key],
    round: 0,
    total: 0,
    lastPoints: null,
    best: readBest(),
    phase: 'aim',
    picture: null,
    target: { x: 0.7, y: 0.55 },
    tail: { x: 0.08, y: 0.5 },
    drag: null,
    drift: { dx: 0, dy: 0, rot: 0 },
    frozen: { dx: 0, dy: 0, rot: 0 },
    driftPhase: 0,
    roundStart: Date.now(),
    autoNext: null
  };
  $('#modal').classList.add('hidden');
  const sel = $('.difficulty-select');
  if (sel) sel.value = key;
  beginRound();
}

function onBoard() {
  const lo = BOARD.x;
  const hi = BOARD.x + BOARD.size;
  return state.tail.x >= lo && state.tail.x <= hi && state.tail.y >= lo && state.tail.y <= hi;
}

// Where the hidden target spot is right now, in stage units (0..1).
function targetStagePos() {
  const d = state.frozen;
  const th = d.rot * Math.PI / 180;
  const u = (state.target.x - 0.5) * BOARD.size;
  const v = (state.target.y - 0.5) * BOARD.size;
  return {
    x: 0.5 + d.dx + u * Math.cos(th) - v * Math.sin(th),
    y: 0.5 + d.dy + u * Math.sin(th) + v * Math.cos(th)
  };
}

function pinMessage(dist, pts) {
  if (pts >= 100) return '🎯 Bullseye! +100 — right on the spot!';
  if (pts === 0) return 'Good try! The glowing ring shows where the tail belongs. +0';
  if (dist <= state.cfg.tolerance * 0.3) return 'So close! +' + pts + ' points!';
  if (dist <= state.cfg.tolerance * 0.6) return 'Nice pin! +' + pts + ' points!';
  return 'Good try! +' + pts + ' points!';
}

function pinTail() {
  if (!state || state.phase !== 'aim') return;
  cancelLater(state.autoNext);
  state.autoNext = null;
  state.drag = null;
  state.frozen = { dx: state.drift.dx, dy: state.drift.dy, rot: state.drift.rot };
  state.phase = 'reveal';
  stopFrame();

  const tp = targetStagePos();
  const dist = Math.hypot(state.tail.x - tp.x, state.tail.y - tp.y) / BOARD.size;
  const c = state.cfg;
  let pts = 0;
  if (dist <= c.bull) pts = 100;
  else if (dist < c.tolerance) {
    pts = Math.max(1, Math.round(100 * (1 - (dist - c.bull) / (c.tolerance - c.bull))));
  }
  const msg = pinMessage(dist, pts);
  state.lastPoints = pts;
  state.total += pts;

  $('#stage').classList.add('revealed');
  $('#stage').classList.remove('over-board');
  $('#board').classList.add('revealed');
  $('#tail').classList.add('pinned');
  const next = $('#next-btn');
  next.classList.remove('off');
  next.textContent = state.round === ROUNDS - 1 ? 'See my score →' : 'Next tail →';
  setFeedback(msg + ' Target: ' + state.picture.tail + '.');
  updateHud();
  state.autoNext = later(advanceRound, 2300);
}

function advanceRound() {
  if (!state || state.phase !== 'reveal') return;
  cancelLater(state.autoNext);
  state.autoNext = null;
  if (state.round >= ROUNDS - 1) { finishGame(); return; }
  state.round++;
  beginRound();
}

function finishGame() {
  cancelLater(state.autoNext);
  state.autoNext = null;
  state.phase = 'over';
  stopFrame();
  const total = state.total;
  const record = state.best === null || total > state.best;
  if (record) {
    state.best = total;
    saveBest(total);
  }
  updateHud();
  const title = total >= 400 ? '🏆 Party Star!' : total >= 250 ? '🎉 Great Pinning!' : '🎊 Nice Pinning!';
  let text = 'You scored ' + total + ' out of 500 points. ' +
    (record ? 'That is a new best score!' : 'Your best score is ' + state.best + '.');
  if (total < 250) text += ' Every pin makes you sharper — give it another go!';
  burstConfetti();
  showModal(title, text, 'Play Again', () => init(state.diff));
}

function nudge() {
  const tail = $('#tail');
  tail.classList.remove('wobble');
  void tail.offsetWidth;
  tail.classList.add('wobble');
  setFeedback('Almost! Let go with the tail on top of the picture to pin it.');
}

// ---- input ----
function onDown(e) {
  if (!state || state.phase !== 'aim') return;
  e.preventDefault();
  const r = $('#stage').getBoundingClientRect();
  if (!r.width || !r.height) return;
  const px = (e.clientX - r.left) / r.width;
  const py = (e.clientY - r.top) / r.height;
  state.drag = {
    id: e.pointerId === undefined ? 0 : e.pointerId,
    offX: state.tail.x - px,
    offY: state.tail.y - py
  };
  const tail = $('#tail');
  tail.classList.add('dragging');
  if (tail.setPointerCapture && e.pointerId !== undefined) {
    try { tail.setPointerCapture(e.pointerId); } catch (err) { /* pointer capture is optional */ }
  }
}

function onMove(e) {
  if (!state || !state.drag || state.phase !== 'aim') return;
  const id = e.pointerId === undefined ? 0 : e.pointerId;
  if (state.drag.id !== id) return;
  const r = $('#stage').getBoundingClientRect();
  if (!r.width || !r.height) return;
  const px = (e.clientX - r.left) / r.width;
  const py = (e.clientY - r.top) / r.height;
  state.tail.x = clamp(px + state.drag.offX, TAIL_MIN, TAIL_MAX);
  state.tail.y = clamp(py + state.drag.offY, TAIL_MIN, TAIL_MAX);
  paintTail();
  $('#stage').classList.toggle('over-board', onBoard());
}

function onUp(e) {
  if (!state || !state.drag) return;
  const id = e.pointerId === undefined ? 0 : e.pointerId;
  if (state.drag.id !== id) return;
  state.drag = null;
  $('#tail').classList.remove('dragging');
  if (state.phase !== 'aim') return;
  if (onBoard()) pinTail();
  else nudge();
}

function onKey(e) {
  if (!state || state.phase !== 'aim') return;
  const tag = e.target && e.target.tagName ? e.target.tagName : '';
  if (tag === 'SELECT' || tag === 'INPUT' || tag === 'TEXTAREA') return;
  const step = 0.03;
  let moved = true;
  if (e.key === 'ArrowLeft') state.tail.x = clamp(state.tail.x - step, TAIL_MIN, TAIL_MAX);
  else if (e.key === 'ArrowRight') state.tail.x = clamp(state.tail.x + step, TAIL_MIN, TAIL_MAX);
  else if (e.key === 'ArrowUp') state.tail.y = clamp(state.tail.y - step, TAIL_MIN, TAIL_MAX);
  else if (e.key === 'ArrowDown') state.tail.y = clamp(state.tail.y + step, TAIL_MIN, TAIL_MAX);
  else if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    if (onBoard()) pinTail();
    else nudge();
    return;
  } else moved = false;
  if (!moved) return;
  e.preventDefault();
  paintTail();
  $('#stage').classList.toggle('over-board', onBoard());
}

function bindEvents() {
  $('#tail').addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);
  window.addEventListener('keydown', onKey);
  $('#next-btn').addEventListener('click', advanceRound);
}

bindEvents();

initGameFrame({
  title: 'Pin the Tail',
  emoji: '🎏',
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
