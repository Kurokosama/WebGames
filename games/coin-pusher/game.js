'use strict';

/* Coin Pusher — side-view arcade. Coins rest on the shelf; an oscillating
   pusher wall shoves them toward the prize slot on the right while the gap
   on the left is a hungry gutter. Everything is driven by one rAF loop and
   there are no timers, so init() is safe to call at any time. */

const BEST_KEY = 'best-coin-pusher';
const W = 720;
const H = 470;
const SHELF_Y = 340;
const SHELF_RIGHT = 642;
const R = 10;              // coin radius
const WALL_HALF = 5;       // half thickness of the pusher wall
const PUSHER_CENTER = 200;
const GRAVITY = 1600;
const SEED_COINS = 12;

// amp/omega grow with the score (capped) so the pusher gets livelier as you win.
const DIFFS = {
  easy:   { supply: 30, target: 15, amp: 50, ampGrow: 2.5, ampCap: 12, omega: 1.55, omegaGrow: 0.055, omegaCap: 12 },
  medium: { supply: 26, target: 12, amp: 56, ampGrow: 2.7, ampCap: 12, omega: 1.90, omegaGrow: 0.065, omegaCap: 12 },
  hard:   { supply: 22, target: 10, amp: 62, ampGrow: 2.9, ampCap: 12, omega: 2.25, omegaGrow: 0.075, omegaCap: 12 }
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
function saveBest(n) {
  try { localStorage.setItem(BEST_KEY, String(n)); } catch (err) { /* storage unavailable */ }
}
function setText(id, text) {
  const el = document.getElementById(id);
  if (el) el.textContent = String(text);
}
function ampAt(st) { return st.cfg.amp + Math.min(st.score, st.cfg.ampCap) * st.cfg.ampGrow; }
function omegaAt(st) { return st.cfg.omega + Math.min(st.score, st.cfg.omegaCap) * st.cfg.omegaGrow; }

// ---------- setup ----------
function seedCoins(st) {
  const n = SEED_COINS;
  const x0 = st.safeMin + 14;
  const x1 = st.shelfRight - 46;
  const slack = Math.max(0, (x1 - x0) - (n - 1) * 2 * R);
  const weights = [];
  let total = 0;
  for (let i = 0; i < n - 1; i++) {
    const w = 0.2 + Math.random();
    weights.push(w);
    total += w;
  }
  let x = x0;
  for (let i = 0; i < n; i++) {
    st.coins.push({ x, y: SHELF_Y - R, vx: 0, vy: 0, rot: 0, spin: 0, mode: 'rest' });
    if (i < n - 1) x += 2 * R + slack * (weights[i] / total);
  }
}

function init(diff) {
  if (state) stopLoop(state);
  const key = DIFFS[diff] ? diff : 'easy';
  const cfg = DIFFS[key];
  const ampMax = cfg.amp + cfg.ampGrow * cfg.ampCap;
  const shelfLeft = PUSHER_CENTER - cfg.amp - R - WALL_HALF + 2;
  const safeMin = PUSHER_CENTER + ampMax + R + WALL_HALF + 4;
  state = {
    diff: key, cfg, shelfLeft, shelfRight: SHELF_RIGHT, safeMin,
    supply: cfg.supply, target: cfg.target, score: 0, best: loadBest(),
    phase: -Math.PI / 2, pusherX: PUSHER_CENTER - cfg.amp,
    coins: [], pops: [], time: 0, dryTime: 0,
    over: false, won: false, raf: null, last: null
  };
  seedCoins(state);
  if (typeof hideModal === 'function') hideModal();
  updateHud(state);
  draw(state);
  startLoop(state);
}

// ---------- loop ----------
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

// ---------- physics ----------
function toGutter(c) {
  if (c.mode !== 'rest') return;
  c.mode = 'gutter';
  c.vx = -58 - Math.random() * 26;
  c.vy = -60 - Math.random() * 30;
  c.spin = -(5 + Math.random() * 4);
}

function toPrize(st, c) {
  c.mode = 'prize';
  c.vx = 34 + Math.random() * 34;
  c.vy = -70 - Math.random() * 40;
  c.spin = 5 + Math.random() * 5;
  st.score++;
  st.dryTime = 0;
  addPop(st, st.shelfRight + 22 + (Math.random() - 0.5) * 16, SHELF_Y - 64 - Math.random() * 16, '+1', '#d98a12');
  updateHud(st);
  if (st.score % 5 === 0 && typeof burstConfetti === 'function') {
    try { burstConfetti(); } catch (err) { /* decoration only */ }
  }
}

function step(st, dt) {
  st.time += dt;
  for (const pop of st.pops) pop.t += dt;
  st.pops = st.pops.filter((pop) => pop.t < pop.life);
  if (st.over) return;

  st.phase += omegaAt(st) * dt;
  st.pusherX = PUSHER_CENTER + ampAt(st) * Math.sin(st.phase);
  const p = st.pusherX;

  // Coins resting on the shelf, left to right.
  let rest = st.coins.filter((c) => c.mode === 'rest');
  rest.sort((a, b) => a.x - b.x);

  // 1) Pusher wall: coins in front of it get shoved right; coins it catches
  //    from the left are swept over the left edge into the gutter.
  for (const c of rest) {
    if (c.x + R > p - WALL_HALF && c.x - R < p + WALL_HALF) {
      if (c.x < p) toGutter(c);
      else c.x = p + R + WALL_HALF;
    }
  }
  rest = rest.filter((c) => c.mode === 'rest');

  // 2) Coins never overlap: the later coin slides along. A few passes settle the pile.
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < rest.length - 1; i++) {
      if (rest[i + 1].x - rest[i].x < 2 * R) rest[i + 1].x = rest[i].x + 2 * R;
    }
  }

  // 3) Edges: right = prize slot, left = gutter.
  for (const c of rest) {
    if (c.x > st.shelfRight) toPrize(st, c);
    else if (c.x < st.shelfLeft) toGutter(c);
  }

  // 4) Coins on the move (dropping in from above, or tumbling out of play).
  for (const c of st.coins) {
    if (c.mode === 'fall') {
      c.vy += GRAVITY * dt;
      c.y += c.vy * dt;
      c.rot += 2.5 * dt;
      if (c.y >= SHELF_Y - R) {
        c.y = SHELF_Y - R;
        c.vy = 0;
        c.rot = 0;
        c.mode = 'rest';
      }
    } else if (c.mode === 'prize' || c.mode === 'gutter') {
      c.vy += 1350 * dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.rot += c.spin * dt;
    }
  }
  st.coins = st.coins.filter((c) => c.mode === 'rest' || c.mode === 'fall' || c.y < H + 60);

  if (st.score >= st.target) { finish(st, true); return; }

  // Out of coins? Give the pusher one full sweep to finish any coins still on the shelf.
  const falling = st.coins.some((c) => c.mode === 'fall');
  if (st.supply <= 0 && !falling) {
    st.dryTime += dt;
    if (st.dryTime > (2 * Math.PI) / omegaAt(st) + 0.3) finish(st, false);
  } else {
    st.dryTime = 0;
  }
}

function finish(st, won) {
  if (st.over || state !== st) return;
  st.over = true;
  st.won = won;
  stopLoop(st);
  const record = st.score > st.best;
  if (record) {
    st.best = st.score;
    saveBest(st.best);
  }
  updateHud(st);
  draw(st);
  if (won && typeof burstConfetti === 'function') {
    try { burstConfetti(); } catch (err) { /* decoration only */ }
  }
  let title;
  let text;
  if (won) {
    title = '🏆 Target Smashed!';
    text = `You pushed ${st.score} coins into the prize slot! ` +
      (record ? 'That is a brand-new best score!' : `Your best is ${st.best}.`);
  } else {
    title = '🥇 Good Try!';
    text = `You pushed ${st.score} of ${st.target} coins. So close! Try dropping coins to the right of the pusher so every coin gets a big, gentle shove.`;
  }
  if (typeof showModal === 'function') showModal(title, text, 'Play Again', () => init(st.diff));
}

// ---------- player actions ----------
function addPop(st, x, y, text, color, life, size) {
  st.pops.push({ x, y, text, color: color || '#d98a12', t: 0, life: life || 0.9, size: size || 22 });
}

function dropCoin(x) {
  const st = state;
  if (!st || st.over || st.supply <= 0) return;
  st.supply--;
  st.coins.push({ x: clamp(x, st.shelfLeft + R, st.shelfRight - R), y: 24, vx: 0, vy: 30, rot: 0, spin: 0, mode: 'fall' });
  updateHud(st);
}

function updateHud(st) {
  setText('coins-left', st.supply);
  setText('pushed', st.score + '/' + st.target);
  setText('best', st.best > 0 ? st.best : '—');
}

function canvasPoint(e) {
  const rect = canvas.getBoundingClientRect();
  const rw = rect.width || W;
  const rh = rect.height || H;
  return { x: (e.clientX - rect.left) * (W / rw), y: (e.clientY - rect.top) * (H / rh) };
}

if (canvas && typeof canvas.addEventListener === 'function') {
  canvas.addEventListener('pointerdown', (e) => {
    const st = state;
    if (!st || st.over) return;
    if (typeof e.button === 'number' && e.button !== 0) return;
    const pt = canvasPoint(e);
    if (pt.y < SHELF_Y - 6) {
      e.preventDefault();
      dropCoin(pt.x);
    } else {
      addPop(st, clamp(pt.x, 90, W - 90), clamp(pt.y - 14, 30, H - 30), 'Tap above the shelf!', '#497286', 0.9, 15);
    }
  });
}

if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
  document.addEventListener('keydown', (e) => {
    if (e.key !== ' ' && e.code !== 'Space') return;
    const st = state;
    if (!st || st.over) return;
    e.preventDefault();
    if (!e.repeat) dropCoin(st.safeMin + 60);
  });
}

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
function drawCoin(c) {
  ctx.save();
  ctx.translate(c.x, c.y);
  ctx.rotate(c.rot);
  ctx.fillStyle = '#c98a12';
  ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffd65a';
  ctx.beginPath(); ctx.arc(0, 0, R - 1.3, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#efb22c';
  ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.arc(0, 0, R - 4, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#fff6c2';
  ctx.beginPath(); ctx.arc(-3.2, -3.4, 2.1, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#b97a0e';
  ctx.font = '800 10px "Baloo 2", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('★', 0, 0.6);
  ctx.restore();
}

function draw(st) {
  const cfg = st.cfg;
  const ampMax = cfg.amp + cfg.ampGrow * cfg.ampCap;

  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#e7f4ff';
  ctx.fillRect(0, 0, W, H);

  // sunny sky decorations (flat shapes only)
  ctx.fillStyle = '#fff1c8';
  ctx.beginPath(); ctx.arc(658, 78, 46, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  for (const c of [[92, 86, 34], [130, 76, 26], [58, 78, 22], [420, 98, 26], [452, 90, 20], [560, 126, 18], [330, 76, 18]]) {
    ctx.beginPath(); ctx.arc(c[0], c[1], c[2], 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = '#d9ecf7';
  ctx.fillRect(0, H - 48, W, 48);
  ctx.fillStyle = '#c8e3f1';
  ctx.fillRect(0, H - 48, W, 6);

  // the part of the shelf the pusher can swipe: risky for dropping coins
  const edgeOfReach = PUSHER_CENTER + ampMax + R + WALL_HALF + 2;
  ctx.fillStyle = 'rgba(255,126,103,0.15)';
  ctx.beginPath(); ctx.roundRect(st.shelfLeft, 224, edgeOfReach - st.shelfLeft, SHELF_Y - 224, 14); ctx.fill();
  label('⚠ pusher zone', (st.shelfLeft + edgeOfReach) / 2, 240, 12, '#c2452f');

  // rail above the shelf
  const railL = PUSHER_CENTER - ampMax - 18;
  const railR = PUSHER_CENTER + ampMax + 18;
  fillRound(railL, 112, railR - railL, 11, 5, '#b6d2e2');
  fillRound(railL - 5, 104, 11, 27, 5, '#8bafc4');
  fillRound(railR - 6, 104, 11, 27, 5, '#8bafc4');

  // gutter on the left
  const gutterW = st.shelfLeft - 0;
  fillRound(8, SHELF_Y - 2, gutterW - 10, 88, 16, '#2e4556');
  fillRound(16, SHELF_Y + 6, gutterW - 26, 60, 12, '#213441');
  label('🕳️', (gutterW + 6) / 2, SHELF_Y + 32, 26, '#ffffff');
  label('GUTTER', (gutterW + 6) / 2, SHELF_Y + 70, 11, '#dcefff');

  // shelf
  const shelfW = st.shelfRight - st.shelfLeft + 16;
  fillRound(st.shelfLeft - 8, SHELF_Y, shelfW, 66, 14, '#3c9988');
  fillRound(st.shelfLeft - 8, SHELF_Y, shelfW, 12, 8, '#8fe0cf');
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  for (let x = st.shelfLeft + 16; x < st.shelfRight - 6; x += 46) {
    ctx.beginPath(); ctx.arc(x, SHELF_Y + 42, 4, 0, Math.PI * 2); ctx.fill();
  }

  // prize chute on the right
  fillRound(st.shelfRight - 2, SHELF_Y - 10, W - st.shelfRight - 4, 98, 16, '#ffcf5c');
  fillRound(st.shelfRight + 4, SHELF_Y - 12, 54, 26, 12, '#4a3413');
  label('PRIZE', st.shelfRight + 31, SHELF_Y + 26, 15, '#a86708');
  label('🎁', st.shelfRight + 33, SHELF_Y + 60, 34, '#ffffff');

  // pusher wall (drawn over the shelf so its face is never hidden)
  const p = st.pusherX;
  fillRound(p - 7, 164, 14, SHELF_Y - 164, 6, '#ff8d77');
  fillRound(p - 3, 170, 3, SHELF_Y - 178, 2, 'rgba(255,255,255,0.45)');
  ctx.save();
  ctx.fillStyle = '#ff7e67';
  ctx.beginPath(); ctx.roundRect(p - 13, 110, 26, 62, 13); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(p - 5, 132, 4.4, 0, Math.PI * 2); ctx.arc(p + 6, 132, 4.4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#33505e';
  ctx.beginPath(); ctx.arc(p - 3.6, 132.5, 2.2, 0, Math.PI * 2); ctx.arc(p + 7.4, 132.5, 2.2, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#8a3b2c';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(p + 0.5, 144, 5, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
  ctx.restore();

  // coins
  for (const c of st.coins) drawCoin(c);

  // floating score pops
  for (const pop of st.pops) {
    const u = pop.t / pop.life;
    ctx.save();
    ctx.globalAlpha = clamp(1 - u * u, 0, 1);
    label(pop.text, pop.x, pop.y - 30 * u, pop.size, pop.color);
    ctx.restore();
  }

  // hint pill
  let hint = '';
  if (!st.over) {
    if (st.supply <= 0) hint = 'Last coins are rolling…';
    else if (st.score === 0) hint = 'Tap above the shelf to drop a coin!';
    else hint = 'Drop coins to the right of the pusher!';
  }
  if (hint) {
    fillRound(W / 2 - 208, 20, 416, 36, 18, 'rgba(255,255,255,0.9)');
    label(hint, W / 2, 38, 17, '#3f6374');
  }
}

initGameFrame({
  title: 'Coin Pusher',
  emoji: '🥇',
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
