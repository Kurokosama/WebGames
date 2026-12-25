'use strict';

let state = null;

/* Flag Capture — top-down arena: dash past the robot guards, grab the flag and race home. */

const BEST_KEY = 'best-capture-the-flag';
const W = 760;
const H = 520;
const MID = W / 2;
const PLAYER_R = 22;
const GUARD_R = 22;
const TAG_DIST = 42;     // center distance below this = tagged
const PICK_DIST = 40;    // reach the flag
const HOME = { x: 86, y: H / 2, r: 66 };
const ENEMY = { x: W - 86, y: H / 2, r: 66 };
const FLAG_HOME = { x: ENEMY.x - 56, y: ENEMY.y };
const EMOJI_FONT = '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
const UI_FONT = '"Baloo 2", "Segoe UI", sans-serif';

// Speeds are pixels per 60 fps frame. Guards patrol their lane and switch to a
// simple pursuit when the runner is on the guards' side and inside "detect";
// they go back to patrolling once the runner leaves their side (or breaks away).
const DIFFS = {
  easy:   { time: 120, guards: 2, player: 3.6, patrol: 1.0,  chase: 1.8,  detect: 150 },
  medium: { time: 90,  guards: 2, player: 3.8, patrol: 1.3,  chase: 2.5,  detect: 150 },
  hard:   { time: 75,  guards: 3, player: 4.0, patrol: 1.55, chase: 2.9,  detect: 160 }
};

// Patrol lanes around the enemy castle: top, bottom, then the castle guard (Hard only).
const POSTS = [
  { a: { x: 560, y: 118 }, b: { x: 720, y: 118 } },
  { a: { x: 560, y: 402 }, b: { x: 720, y: 402 } },
  { a: { x: 705, y: 180 }, b: { x: 705, y: 340 } }
];

const canvas = $('#canvas');
const ctx = canvas.getContext('2d');
canvas.width = W;
canvas.height = H;

// ---- tracked timers: the only requestAnimationFrame entry point ----
const clock = { gen: 0, raf: null };

function clearTimers() {
  clock.gen++;
  if (clock.raf !== null) cancelAnimationFrame(clock.raf);
  clock.raf = null;
}
function stopFrame() {
  if (clock.raf !== null) cancelAnimationFrame(clock.raf);
  clock.raf = null;
}
function nextFrame(fn) {
  const gen = clock.gen;
  if (clock.raf !== null) cancelAnimationFrame(clock.raf);
  const id = requestAnimationFrame((now) => {
    if (clock.raf !== id) return;
    clock.raf = null;
    if (gen === clock.gen && state) fn(now);
  });
  clock.raf = id;
}

// ---- small helpers ----
const keys = { up: false, down: false, left: false, right: false };
function clearKeys() { keys.up = false; keys.down = false; keys.left = false; keys.right = false; }
function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function dist(ax, ay, bx, by) { return Math.hypot(ax - bx, ay - by); }
function readBest() {
  try {
    const n = parseInt(localStorage.getItem(BEST_KEY), 10);
    return Number.isFinite(n) && n >= 0 ? n : null;
  } catch (err) { return null; }
}
function saveBest(n) {
  try { localStorage.setItem(BEST_KEY, String(n)); } catch (err) { /* storage unavailable */ }
}
function setMessage(text) { $('#message').textContent = text; }
function fmtTime(sec) {
  const t = Math.max(0, Math.ceil(sec));
  const r = t % 60;
  return Math.floor(t / 60) + ':' + (r < 10 ? '0' : '') + r;
}

// ---- arena setup ----
function makeGuards(cfg) {
  const list = [];
  for (let i = 0; i < cfg.guards; i++) {
    const p = POSTS[i];
    list.push({ x: p.a.x, y: p.a.y, a: p.a, b: p.b, tx: p.b.x, ty: p.b.y, mode: 'patrol' });
  }
  return list;
}
function resetGuards() {
  for (const g of state.guards) { g.x = g.a.x; g.y = g.a.y; g.tx = g.b.x; g.ty = g.b.y; g.mode = 'patrol'; }
}
function addFloat(text, x, y, color) { state.floats.push({ text, x, y, color, life: 1300 }); }
function updateFloats(dtMs) {
  const list = state.floats;
  for (let i = list.length - 1; i >= 0; i--) {
    const fl = list[i];
    fl.life -= dtMs; fl.y -= 0.028 * dtMs;
    if (fl.life <= 0) list.splice(i, 1);
  }
}

// ---- simulation ----
function movePlayer(f) {
  const s = state, p = s.player, speed = s.cfg.player;
  const dx = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
  const dy = (keys.down ? 1 : 0) - (keys.up ? 1 : 0);
  if (dx || dy) {
    const len = Math.hypot(dx, dy);
    p.x += (dx / len) * speed * f;
    p.y += (dy / len) * speed * f;
  } else if (s.touch) {
    // Touch / mouse steering: walk toward the finger on the field.
    const tx = s.touch.x - p.x, ty = s.touch.y - p.y, d = Math.hypot(tx, ty);
    if (d > 4) {
      const step = Math.min(d, speed * f);
      p.x += (tx / d) * step;
      p.y += (ty / d) * step;
    }
  }
  p.x = clamp(p.x, PLAYER_R + 4, W - PLAYER_R - 4);
  p.y = clamp(p.y, PLAYER_R + 4, H - PLAYER_R - 4);
}
function moveToward(g, tx, ty, step) {
  const dx = tx - g.x, dy = ty - g.y, d = Math.hypot(dx, dy);
  if (d <= step) { g.x = tx; g.y = ty; return true; }
  g.x += (dx / d) * step;
  g.y += (dy / d) * step;
  return false;
}
function moveGuards(f) {
  const s = state, p = s.player, cfg = s.cfg;
  const inTerritory = p.x > MID + 6;
  for (const g of s.guards) {
    const d = dist(g.x, g.y, p.x, p.y);
    if (g.mode === 'chase') {
      // Back to patrol once the runner slips onto the safe side or breaks away.
      if (!inTerritory || d > cfg.detect * 1.55) g.mode = 'patrol';
    } else if (inTerritory && d <= cfg.detect) {
      g.mode = 'chase';
    }
    if (g.mode === 'chase') {
      moveToward(g, p.x, p.y, cfg.chase * f);
    } else {
      const wasB = g.tx === g.b.x && g.ty === g.b.y;
      if (moveToward(g, g.tx, g.ty, cfg.patrol * f)) {
        const next = wasB ? g.a : g.b;
        g.tx = next.x; g.ty = next.y;
      }
    }
    g.x = clamp(g.x, GUARD_R + 2, W - GUARD_R - 2);
    g.y = clamp(g.y, GUARD_R + 30, H - GUARD_R - 12);
  }
}

function checkTag() {
  const s = state, p = s.player;
  if (s.invulnUntil > s.elapsed) return;
  for (const g of s.guards) {
    if (dist(g.x, g.y, p.x, p.y) < TAG_DIST) { tagPlayer(); return; }
  }
}
function tagPlayer() {
  const s = state;
  const hadFlag = s.carrying;
  s.tags++;
  s.carrying = false;
  s.flagHome = true; // the flag zooms back to the enemy castle
  s.player.x = HOME.x; s.player.y = HOME.y;
  s.invulnUntil = s.elapsed + 1.6;
  s.flash = 0.4;
  resetGuards();
  addFloat('Tagged!', HOME.x, HOME.y - 62, '#c2452f');
  addFloat(hadFlag ? 'Flag returned home' : 'Back to base', HOME.x, HOME.y - 38, '#33505e');
  setMessage(hadFlag
    ? '🤖 Tagged! The 🚩 flag zoomed back to the castle and you are safe at your base. Next time grab it and run straight home — no lingering!'
    : '🤖 Tagged! No worries — you zoomed safely back to your base. Dodge around the guards once you cross onto their side!');
}
function checkFlag() {
  const s = state, p = s.player;
  if (!s.carrying) {
    if (s.flagHome && dist(p.x, p.y, FLAG_HOME.x, FLAG_HOME.y) < PICK_DIST) {
      s.carrying = true;
      s.flagHome = false;
      addFloat('Got the flag!', FLAG_HOME.x, FLAG_HOME.y - 48, '#2f6b9a');
      setMessage('🚩 Got the flag! Race straight back to your blue 🏠 base before a guard tags you!');
    }
  } else if (dist(p.x, p.y, HOME.x, HOME.y) < 58) {
    captureFlag();
  }
}
function captureFlag() {
  const s = state;
  const secs = Math.max(0, Math.ceil(s.timeLeft));
  const pts = 100 + secs * 2;
  s.captures++;
  s.score += pts;
  s.carrying = false;
  s.flagHome = true;
  s.invulnUntil = s.elapsed + 1.0;
  addFloat('Captured! +' + pts, HOME.x + 26, HOME.y - 66, '#1f8a5b');
  addFloat('100 + 2×' + secs + 's left', HOME.x + 26, HOME.y - 42, '#33505e');
  setMessage('🎉 Capture #' + s.captures + '! +' + pts + ' points (100 + 2 for each of the ' + secs + ' seconds left). Go again!');
}
function finishMatch() {
  const s = state;
  if (!s || s.over) return;
  s.over = true;
  s.timeLeft = 0;
  s.carrying = false;
  s.flagHome = true;
  stopFrame();
  const record = s.score > (s.best === null ? 0 : s.best);
  if (record) { s.best = s.score; saveBest(s.score); }
  updateHud();
  draw();
  if (s.captures === 0) {
    showModal('⏰ Time’s Up!', 'Nice running! No flag this time — on the guards’ side, stay near the middle of the field, grab the 🚩 and run straight home. You can do it!', 'Play Again', () => init(s.diff));
    return;
  }
  burstConfetti();
  let text = 'You captured ' + s.captures + ' flag' + (s.captures === 1 ? '' : 's') + ' for ' + s.score + ' points! ';
  text += record ? 'That is a new best score — amazing!' : 'Your best is ' + s.best + ' points. Can you beat it next time?';
  showModal('🎉 Time’s Up!', text, 'Play Again', () => init(s.diff));
}
function loop(ts) {
  const s = state;
  if (!s || s.over) return;
  const now = typeof ts === 'number' && isFinite(ts) ? ts : (s.lastTs === null ? 0 : s.lastTs + 16.667);
  const dtMs = s.lastTs === null ? 16.667 : clamp(now - s.lastTs, 0, 60);
  s.lastTs = now;
  s.elapsed += dtMs / 1000;
  s.timeLeft = Math.max(0, s.cfg.time - s.elapsed);
  movePlayer(dtMs / 16.667);
  moveGuards(dtMs / 16.667);
  checkTag();
  checkFlag();
  updateFloats(dtMs);
  if (s.flash > 0) s.flash = Math.max(0, s.flash - dtMs / 1000);
  updateHud();
  if (s.elapsed >= s.cfg.time) { finishMatch(); return; }
  draw();
  nextFrame(loop);
}

// ---- HUD ----
function updateHud() {
  const s = state;
  if (!s) return;
  const hud = { time: fmtTime(s.timeLeft), caps: String(s.captures), score: String(s.score), best: s.best === null ? '—' : String(s.best) };
  const ids = { time: 'stat-time', caps: 'stat-captures', score: 'stat-score', best: 'stat-best' };
  for (const k of Object.keys(hud)) {
    if (s.hud[k] !== hud[k]) { s.hud[k] = hud[k]; $('#' + ids[k]).textContent = hud[k]; }
  }
}

// ---- drawing ----
function drawEmoji(ch, x, y, size) {
  ctx.font = size + 'px ' + EMOJI_FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff'; // opaque, so emoji never inherit alpha from a previous fill
  ctx.fillText(ch, x, y);
}
function drawText(text, x, y, color, size) {
  ctx.font = '800 ' + size + 'px ' + UI_FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = color; ctx.fillText(text, x, y);
}
function disc(x, y, r, color, alpha) {
  ctx.globalAlpha = alpha === undefined ? 1 : alpha; ctx.fillStyle = color;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1;
}
function ring(x, y, r, color, lw) {
  ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
}
function drawBase(b, color, label, emoji) {
  disc(b.x, b.y, b.r, color, 0.22); ring(b.x, b.y, b.r, color, 4);
  drawEmoji(emoji, b.x, b.y + 2, 46);
  ctx.fillStyle = '#33505e'; ctx.fillRect(b.x - 52, b.y + b.r + 6, 104, 20);
  drawText(label, b.x, b.y + b.r + 16, '#ffffff', 12);
}
function draw() {
  const s = state;
  if (!s) return;
  ctx.globalAlpha = 1;
  // mowed grass
  ctx.fillStyle = '#b9e6a1'; ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < W; i += 80) {
    ctx.fillStyle = (i / 80) % 2 === 0 ? '#b2e098' : '#c0e9a9';
    ctx.fillRect(i, 0, 80, H);
  }
  // halfway line + side labels
  ctx.fillStyle = '#8fbf8f';
  for (let y = 30; y < H - 14; y += 30) ctx.fillRect(MID - 3, y, 6, 16);
  drawText('YOUR SIDE', MID * 0.5, 22, '#4f7a5c', 15);
  drawText('GUARDS’ SIDE', MID * 1.5, 22, '#a3604b', 15);
  // faint patrol lanes
  ctx.globalAlpha = 0.4; ctx.fillStyle = '#ffffff';
  for (const g of s.guards) {
    if (g.a.y === g.b.y) ctx.fillRect(Math.min(g.a.x, g.b.x), g.a.y - 3, Math.abs(g.a.x - g.b.x), 6);
    else ctx.fillRect(g.a.x - 3, Math.min(g.a.y, g.b.y), 6, Math.abs(g.a.y - g.b.y));
  }
  ctx.globalAlpha = 1;
  drawBase(HOME, '#4a90c4', 'YOUR BASE', '🏠');
  drawBase(ENEMY, '#ff7e67', 'ENEMY BASE', '🏰');
  // little blue home flag (decorative — only the red flag can be captured)
  ctx.fillStyle = '#ffffff'; ctx.fillRect(HOME.x + 34, HOME.y - 30, 4, 34);
  ctx.fillStyle = '#4a90c4';
  ctx.beginPath();
  ctx.moveTo(HOME.x + 38, HOME.y - 30); ctx.lineTo(HOME.x + 60, HOME.y - 22); ctx.lineTo(HOME.x + 38, HOME.y - 14);
  ctx.closePath(); ctx.fill();
  // the enemy flag while it waits at its castle
  if (s.flagHome) {
    disc(FLAG_HOME.x, FLAG_HOME.y - 8, 28, '#ffffff', 0.45);
    drawEmoji('🚩', FLAG_HOME.x, FLAG_HOME.y - 8, 42);
  }
  // guards: violet = patrol, coral + "!" = chase
  for (const g of s.guards) {
    const chasing = g.mode === 'chase';
    disc(g.x, g.y + 2, GUARD_R + 2, chasing ? '#f06a55' : '#8f72d6', 0.94);
    ring(g.x, g.y + 2, GUARD_R + 2, '#ffffff', 3);
    drawEmoji('🤖', g.x, g.y + 2, 30);
    if (chasing) drawText('!', g.x, g.y - 36, '#c2452f', 24);
  }
  // runner (faded while briefly safe after a tag or capture)
  const p = s.player, safe = s.invulnUntil > s.elapsed;
  disc(p.x, p.y + 2, PLAYER_R + 2, '#2f8fc4', safe ? 0.55 : 1);
  ring(p.x, p.y + 2, PLAYER_R + 2, safe ? '#f6c453' : '#ffffff', 4);
  drawEmoji('🏃', p.x, p.y + 2, 32);
  if (s.carrying) drawEmoji('🚩', p.x + 4, p.y - 30, 30);
  // “tagged!” screen flash
  if (s.flash > 0) {
    ctx.globalAlpha = Math.min(0.38, s.flash); ctx.fillStyle = '#ff7e67'; ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 1;
  }
  // floating feedback words
  for (const fl of s.floats) {
    ctx.globalAlpha = clamp(fl.life / 320, 0, 1);
    drawText(fl.text, fl.x, fl.y, fl.color, 20);
  }
  ctx.globalAlpha = 1;
  // time bar along the bottom edge
  const frac = clamp(s.timeLeft / s.cfg.time, 0, 1);
  ctx.fillStyle = '#e4efdd'; ctx.fillRect(0, H - 9, W, 9);
  ctx.fillStyle = frac > 0.25 ? '#f6c453' : '#ff7e67'; ctx.fillRect(0, H - 9, W * frac, 9);
}

// ---- input ----
const KEY_DIRS = [['ArrowUp', 'w', 'up'], ['ArrowDown', 's', 'down'], ['ArrowLeft', 'a', 'left'], ['ArrowRight', 'd', 'right']];

function dirFor(k) {
  const low = k.length === 1 ? k.toLowerCase() : k;
  for (const [arrow, letter, dir] of KEY_DIRS) if (low === arrow || low === letter) return dir;
  return '';
}
document.addEventListener('keydown', (e) => {
  if (e.repeat) return; // holding a key never triggers anything extra
  const tag = e.target && e.target.tagName ? String(e.target.tagName).toUpperCase() : '';
  if (tag === 'SELECT' || tag === 'INPUT' || tag === 'TEXTAREA') return;
  const dir = dirFor(e.key);
  if (!dir) return;
  keys[dir] = true;
  if (e.preventDefault) e.preventDefault();
});

document.addEventListener('keyup', (e) => {
  const dir = dirFor(e.key);
  if (dir) keys[dir] = false;
});

function pointerPos(e) {
  const r = canvas.getBoundingClientRect();
  if (!r || !r.width || !r.height) return null;
  return { x: clamp((e.clientX - r.left) * (W / r.width), 0, W), y: clamp((e.clientY - r.top) * (H / r.height), 0, H) };
}

function pid(e) { return e.pointerId === undefined ? 0 : e.pointerId; }

function onPointerDown(e) {
  if (!state || state.over) return;
  const pos = pointerPos(e);
  if (!pos) return;
  state.touch = { id: pid(e), x: pos.x, y: pos.y };
  try { if (canvas.setPointerCapture && e.pointerId !== undefined) canvas.setPointerCapture(e.pointerId); } catch (err) { /* optional */ }
  if (e.preventDefault) e.preventDefault();
}
function onPointerMove(e) {
  if (!state || !state.touch || state.touch.id !== pid(e)) return;
  const pos = pointerPos(e);
  if (!pos) return;
  state.touch.x = pos.x; state.touch.y = pos.y;
  if (e.preventDefault) e.preventDefault();
}
function onPointerEnd(e) {
  if (state && state.touch && state.touch.id === pid(e)) state.touch = null;
}
canvas.addEventListener('pointerdown', onPointerDown);
canvas.addEventListener('pointermove', onPointerMove);
canvas.addEventListener('pointerup', onPointerEnd);
canvas.addEventListener('pointercancel', onPointerEnd);
if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('blur', clearKeys);

// ---- boot ----
function init(diff) {
  clearTimers();
  const key = DIFFS[diff] ? diff : 'easy';
  const cfg = DIFFS[key];
  state = {
    diff: key, cfg, player: { x: HOME.x, y: HOME.y }, guards: makeGuards(cfg),
    carrying: false, flagHome: true, captures: 0, score: 0, tags: 0,
    elapsed: 0, timeLeft: cfg.time, lastTs: null, invulnUntil: 0, flash: 0,
    floats: [], touch: null, best: readBest(), over: false,
    hud: { time: '', caps: '', score: '', best: '' }
  };
  clearKeys();
  $('#modal').classList.add('hidden');
  const sel = $('.difficulty-select');
  if (sel) sel.value = key;
  setMessage('Grab the 🚩 flag at the enemy castle, then race home! Guards only chase you once you are on their side of the field.');
  updateHud();
  draw();
  nextFrame(loop);
}

if (typeof window !== 'undefined') {
  window.__flagCapture = {
    getState: () => state,
    init, DIFFS, POSTS, BEST_KEY, W, H, HOME, ENEMY, FLAG_HOME, TAG_DIST, PICK_DIST, keys, clearKeys
  };
}

initGameFrame({
  title: 'Flag Capture',
  emoji: '🚩',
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
