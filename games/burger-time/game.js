/* Burger Time — Kids Game Land */
'use strict';

let state = null;
let keysBound = false;
let padsBound = false;

const W = 720, H = 540;
const FLOORS = [110, 200, 290, 380, 460];
const BOTTOM = 4;
const FLOOR_LEFT = 58, FLOOR_RIGHT = 662;
const LADDERS = [
  { x: 205, a: 0, b: 1 }, { x: 430, a: 0, b: 1 },
  { x: 130, a: 1, b: 2 }, { x: 480, a: 1, b: 2 },
  { x: 300, a: 2, b: 3 }, { x: 570, a: 2, b: 3 },
  { x: 180, a: 3, b: 4 }, { x: 430, a: 3, b: 4 }
];
const INGREDIENTS = [
  { emoji: '🍞', name: 'bun' },
  { emoji: '🥩', name: 'patty' },
  { emoji: '🥬', name: 'lettuce' },
  { emoji: '🍅', name: 'tomato' },
  { emoji: '🍔', name: 'top bun' }
];
const BEST_KEY = 'best-burger-time';
const DIFFS = {
  easy:   { chefSpeed: 86,  chefs: 1, lives: 3 },
  medium: { chefSpeed: 112, chefs: 2, lives: 3 },
  hard:   { chefSpeed: 142, chefs: 3, lives: 3 }
};
const PLAYER_SPEED = 196;
const FALL_MS = 0.30;

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function readBest() { const v = parseInt(localStorage.getItem(BEST_KEY), 10); return isNaN(v) ? 0 : v; }
function saveBest(v) { if (v > readBest()) localStorage.setItem(BEST_KEY, String(v)); }
function setMessage(text) { const el = $('#message'); if (el) el.textContent = text; }
function updateStats() {
  const sc = $('#score'); if (sc) sc.textContent = state.score;
  const lv = $('#lives'); if (lv) lv.textContent = state.lives;
  const le = $('#level'); if (le) le.textContent = state.level;
  const be = $('#best'); if (be) be.textContent = state.best || '—';
}
function floorY(floor) { return FLOORS[floor]; }
function randomX() { return FLOOR_LEFT + 40 + Math.random() * (FLOOR_RIGHT - FLOOR_LEFT - 80); }
function makeIngredients() {
  const slots = [3, 3, 2, 1, 2];
  return INGREDIENTS.map((ing, i) => ({
    emoji: ing.emoji,
    name: ing.name,
    floor: slots[i],
    x: FLOOR_LEFT + 70 + i * 108 + Math.random() * 24,
    falling: false,
    fallT: 0,
    fromFloor: slots[i],
    toFloor: slots[i]
  }));
}
function makeChefs() {
  const list = [];
  for (let i = 0; i < Math.min(3, state.cfg.chefs + Math.max(0, state.level - 1)); i++) {
    list.push({
      floor: 2 + (i % 2),
      x: FLOOR_LEFT + 90 + i * 190,
      dir: i % 2 === 0 ? 1 : -1,
      speed: state.cfg.chefSpeed + (state.level - 1) * 12,
      stun: 0,
      bob: Math.random() * 6
    });
  }
  return list;
}
function resetPositions() {
  state.player.x = (FLOOR_LEFT + FLOOR_RIGHT) / 2;
  state.player.floor = 0;
  state.player.climb = null;
  state.player.invuln = 1.6;
  state.chefs = makeChefs();
}
function ladderNear(floor, x) {
  return LADDERS.find(l => Math.abs(l.x - x) < 26 && (l.a === floor || l.b === floor));
}
function canClimb(dir) {
  const p = state.player;
  if (p.climb) return;
  const t = ladderNear(p.floor, p.x);
  if (!t) return;
  const target = dir < 0 ? Math.min(t.a, t.b) : Math.max(t.a, t.b);
  if (target === p.floor) return;
  p.climb = { from: p.floor, to: target, t: 0, fromY: floorY(p.floor), toY: floorY(target) };
  p.floor = target;
}
function hitPlayer() {
  if (state.player.invuln > 0 || state.status !== 'playing') return;
  state.lives--;
  state.player.invuln = 2;
  updateStats();
  addParticles(state.player.x, floorY(state.player.floor) - 26, 24, '#ff7e67');
  setMessage('💥 A chef caught you! Lives: ' + state.lives);
  if (state.lives <= 0) { gameOver(); return; }
}
function gameOver() {
  state.status = 'over';
  saveBest(Math.max(readBest(), state.score));
  state.best = readBest();
  updateStats();
  setTimeout(() => {
    if (state.status !== 'over') return;
    showModal('💥 Chefs Got You!', 'You scored ' + state.score + ' on level ' + state.level + '. Best: ' + state.best + '.', 'Try Again', () => init(state.diff));
  }, 520);
}
function levelClear() {
  state.status = 'levelclear';
  state.score += 100 * state.level;
  saveBest(Math.max(readBest(), state.score));
  state.best = readBest();
  updateStats();
  flash('BURGER DONE!');
  burstConfetti(36);
  setMessage('🍔 Burger complete! Level ' + (state.level + 1) + '…');
  setTimeout(() => {
    if (state.status !== 'levelclear') return;
    state.level++;
    state.status = 'playing';
    state.ingredients = makeIngredients();
    state.chefs = makeChefs();
    state.player.floor = 0;
    state.player.x = (FLOOR_LEFT + FLOOR_RIGHT) / 2;
    state.player.climb = null;
    updateStats();
    setMessage('Stack the next burger! Walk across the ingredients.');
  }, 1200);
}
function triggerIngredient(ing) {
  ing.falling = true;
  ing.fallT = 0;
  ing.fromFloor = ing.floor;
  ing.toFloor = Math.min(BOTTOM, ing.floor + 1);
  addParticles(ing.x, floorY(ing.fromFloor) - 10, 8, '#ffd166');
}
function landIngredient(ing) {
  ing.falling = false;
  ing.floor = ing.toFloor;
  if (ing.floor >= BOTTOM) {
    ing.plated = true;
    state.plate.push({ emoji: ing.emoji });
    state.score += 50;
    addParticles(ing.x, floorY(BOTTOM) - 30, 14, '#7cf6d8');
    flash('+50');
    setMessage('🍔 ' + ing.name + ' added to the burger!');
    updateStats();
    if (state.plate.length >= INGREDIENTS.length) { levelClear(); return; }
    return;
  }
  setMessage('⬇️ ' + ing.name + ' dropped a level — keep walking!');
}
function squashChef(chef) {
  chef.stun = 2.2;
  state.score += 150;
  updateStats();
  addParticles(chef.x, floorY(chef.floor) - 24, 18, '#ffd166');
  flash('+150 SQUASH!');
  setMessage('👨‍🍳 Chef squashed! +150');
  chef.floor = 0;
  chef.x = randomX();
}
function addParticles(x, y, count, color) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2, sp = 40 + Math.random() * 120;
    state.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40, life: 0.55 + Math.random() * 0.5, max: 1, color });
  }
}
function flash(text) { state.flash = text; state.flashT = 1.1; }
function updatePlayer(dt) {
  const p = state.player;
  if (p.invuln > 0) p.invuln -= dt;
  if (p.climb) {
    p.climb.t += dt / 0.22;
    if (p.climb.t >= 1) p.climb = null;
    return;
  }
  let dx = 0;
  if (state.keys.left) dx -= 1;
  if (state.keys.right) dx += 1;
  p.x = clamp(p.x + dx * PLAYER_SPEED * dt, FLOOR_LEFT + 18, FLOOR_RIGHT - 18);
  if (state.keys.up) canClimb(-1);
  if (state.keys.down) canClimb(1);
}
function updateChefs(dt) {
  const p = state.player;
  state.chefs.forEach(chef => {
    if (chef.stun > 0) { chef.stun -= dt; return; }
    const speed = chef.speed;
    if (chef.floor === p.floor) {
      const dir = p.x > chef.x ? 1 : -1;
      chef.x += dir * speed * dt;
      chef.dir = dir;
      if (Math.abs(chef.x - p.x) < 24) hitPlayer();
    } else {
      const options = LADDERS.filter(l => l.a === chef.floor || l.b === chef.floor);
      let climbLadder = options.find(l => (l.a === chef.floor && l.b === p.floor) || (l.b === chef.floor && l.a === p.floor));
      if (!climbLadder && options.length) {
        climbLadder = options.sort((l1, l2) => {
          const o1 = l1.a === chef.floor ? l1.b : l1.a;
          const o2 = l2.a === chef.floor ? l2.b : l2.a;
          return Math.abs(o1 - p.floor) - Math.abs(o2 - p.floor);
        })[0];
      }
      if (climbLadder) {
        const nextFloor = climbLadder.a === chef.floor ? climbLadder.b : climbLadder.a;
        const dir = climbLadder.x > chef.x ? 1 : -1;
        chef.x += dir * speed * 0.85 * dt;
        chef.dir = dir;
        if (Math.abs(chef.x - climbLadder.x) < 8) {
          chef.floor = nextFloor;
          chef.x = climbLadder.x;
        }
      } else {
        chef.x += chef.dir * speed * 0.55 * dt;
        if (chef.x < FLOOR_LEFT + 30) { chef.x = FLOOR_LEFT + 30; chef.dir = 1; }
        if (chef.x > FLOOR_RIGHT - 30) { chef.x = FLOOR_RIGHT - 30; chef.dir = -1; }
      }
    }
    chef.x = clamp(chef.x, FLOOR_LEFT + 20, FLOOR_RIGHT - 20);
  });
}
function updateIngredients(dt) {
  const p = state.player;
  state.ingredients.forEach(ing => {
    if (ing.falling) {
      ing.fallT += dt / FALL_MS;
      if (ing.fallT >= 1) {
        landIngredient(ing);
        // squashed chef check
        if (ing.floor === BOTTOM) return;
        state.chefs.forEach(chef => {
          if (chef.stun <= 0 && chef.floor === ing.floor && Math.abs(chef.x - ing.x) < 24) squashChef(chef);
        });
      }
      return;
    }
    if (p.floor === ing.floor && p.climb === null && Math.abs(p.x - ing.x) < 24) triggerIngredient(ing);
  });
  // ingredients that have already reached the plate are removed from scene
  state.ingredients = state.ingredients.filter(ing => !(ing.plated));
}
function updateParticles(dt) {
  for (let i = state.particles.length - 1; i >= 0; i--) {
    const pt = state.particles[i];
    pt.x += pt.vx * dt; pt.y += pt.vy * dt;
    pt.vy += 220 * dt; pt.vx *= 0.98;
    pt.life -= dt;
    if (pt.life <= 0) state.particles.splice(i, 1);
  }
}
function drawWall(ctx) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#ffe9c9');
  g.addColorStop(1, '#ffd9a8');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(255,255,255,0.42)';
  for (let y = 14; y < H; y += 26) for (let x = 14 + ((y / 26) % 2) * 13; x < W; x += 26) {
    ctx.fillRect(x, y, 2, 2);
  }
  for (let i = 0; i < 7; i++) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.fillRect(16 + i * 100, 0, 1, H);
    ctx.fillRect(0, 16 + i * 78, W, 1);
  }
}
function drawFloors(ctx) {
  FLOORS.forEach((y, i) => {
    ctx.fillStyle = '#b98a55';
    ctx.fillRect(FLOOR_LEFT, y, FLOOR_RIGHT - FLOOR_LEFT, 11);
    ctx.fillStyle = '#8f6535';
    ctx.fillRect(FLOOR_LEFT, y + 7, FLOOR_RIGHT - FLOOR_LEFT, 4);
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    for (let x = FLOOR_LEFT + 12; x < FLOOR_RIGHT - 10; x += 28) ctx.fillRect(x, y + 2, 12, 2);
    if (i === BOTTOM) {
      ctx.fillStyle = '#fff4dc';
      ctx.fillRect(FLOOR_LEFT + 18, y - 8, FLOOR_RIGHT - FLOOR_LEFT - 36, 10);
    }
  });
}
function drawLadders(ctx) {
  LADDERS.forEach(l => {
    const y1 = FLOORS[l.a], y2 = FLOORS[l.b];
    ctx.strokeStyle = '#8f6535';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(l.x - 10, y1 + 8); ctx.lineTo(l.x - 10, y2);
    ctx.moveTo(l.x + 10, y1 + 8); ctx.lineTo(l.x + 10, y2);
    ctx.stroke();
    ctx.strokeStyle = '#c89a66';
    ctx.lineWidth = 3;
    for (let y = y1 + 16; y < y2 - 4; y += 13) {
      ctx.beginPath(); ctx.moveTo(l.x - 10, y); ctx.lineTo(l.x + 10, y); ctx.stroke();
    }
  });
}
function drawIngredient(ctx, ing) {
  let y;
  if (ing.falling) {
    const t = clamp(ing.fallT, 0, 1);
    const fromY = FLOORS[ing.fromFloor] - 16;
    const toY = FLOORS[ing.toFloor] - 16;
    y = fromY + (toY - fromY) * (t * t);
  } else {
    y = FLOORS[ing.floor] - 16;
  }
  ctx.fillStyle = 'rgba(80,40,10,0.18)';
  ctx.beginPath();
  ctx.ellipse(ing.x + 2, y + 17, 17, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff8e8';
  ctx.beginPath();
  ctx.arc(ing.x, y, 19, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#e0b979';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.font = '26px "Apple Color Emoji", "Segoe UI Emoji", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(ing.emoji, ing.x, y + 1);
}
function drawChef(ctx, chef) {
  const y = FLOORS[chef.floor] - 26;
  ctx.save();
  if (chef.stun > 0) { ctx.globalAlpha = 0.55 + Math.sin(chef.stun * 18) * 0.2; ctx.rotate(Math.sin(chef.stun * 22) * 0.25); }
  // body
  ctx.fillStyle = chef.stun > 0 ? '#9bd8c8' : '#f7f2ea';
  ctx.beginPath();
  ctx.ellipse(chef.x, y + 8, 15, 17, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#8f6535';
  ctx.lineWidth = 2;
  ctx.stroke();
  // apron
  ctx.fillStyle = '#ff7e67';
  ctx.fillRect(chef.x - 8, y + 6, 16, 12);
  // head
  ctx.fillStyle = '#fbd7b3';
  ctx.beginPath();
  ctx.arc(chef.x, y - 10, 12, 0, Math.PI * 2);
  ctx.fill();
  // hat
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(chef.x - 11, y - 30, 22, 11);
  ctx.beginPath();
  ctx.arc(chef.x, y - 26, 13, Math.PI, Math.PI * 2);
  ctx.fill();
  // eyes + angry brows
  ctx.fillStyle = '#3d2b1f';
  ctx.beginPath(); ctx.arc(chef.x - 4, y - 10, 1.8, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(chef.x + 4, y - 10, 1.8, 0, Math.PI * 2); ctx.fill();
  if (chef.stun <= 0) {
    ctx.strokeStyle = '#8f6535';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(chef.x - 8, y - 16); ctx.lineTo(chef.x - 2, y - 13); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(chef.x + 8, y - 16); ctx.lineTo(chef.x + 2, y - 13); ctx.stroke();
  }
  ctx.restore();
}
function drawPlayer(ctx) {
  const p = state.player;
  let y = FLOORS[p.floor] - 26;
  if (p.climb) {
    const t = clamp(p.climb.t, 0, 1);
    y = p.climb.fromY + (p.climb.toY - p.climb.fromY) * t - 26;
  }
  if (p.invuln > 0 && Math.floor(p.invuln * 12) % 2 === 0) return;
  ctx.save();
  // body
  ctx.fillStyle = '#4caf9b';
  ctx.beginPath();
  ctx.ellipse(p.x, y + 8, 14, 16, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#1f6357';
  ctx.lineWidth = 2;
  ctx.stroke();
  // apron
  ctx.fillStyle = '#fff4dc';
  ctx.fillRect(p.x - 8, y + 5, 16, 12);
  // head
  ctx.fillStyle = '#fbd7b3';
  ctx.beginPath();
  ctx.arc(p.x, y - 10, 11, 0, Math.PI * 2);
  ctx.fill();
  // chef hat
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(p.x - 10, y - 28, 20, 10);
  ctx.beginPath();
  ctx.arc(p.x, y - 24, 12, Math.PI, Math.PI * 2);
  ctx.fill();
  // eyes + smile
  ctx.fillStyle = '#3d2b1f';
  ctx.beginPath(); ctx.arc(p.x - 4, y - 10, 1.9, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(p.x + 4, y - 10, 1.9, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#3d2b1f';
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(p.x, y - 6, 4, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
  ctx.restore();
}
function drawPlate(ctx) {
  const cx = (FLOOR_LEFT + FLOOR_RIGHT) / 2;
  const py = FLOORS[BOTTOM] - 4;
  ctx.fillStyle = '#fdf6e7';
  ctx.beginPath();
  ctx.ellipse(cx, py, 84, 12, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#d9c7a5';
  ctx.lineWidth = 3;
  ctx.stroke();
  state.plate.forEach((item, i) => {
    ctx.font = '32px "Segoe UI Emoji", "Apple Color Emoji", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(item.emoji, cx, py - 12 - i * 20);
  });
  ctx.font = '700 15px "Baloo 2", sans-serif';
  ctx.fillStyle = '#8f6535';
  ctx.fillText(state.plate.length + ' / ' + INGREDIENTS.length, cx, py + 26);
}
function drawParticles(ctx) {
  state.particles.forEach(pt => {
    ctx.globalAlpha = clamp(pt.life / pt.max, 0, 1);
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 3, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.globalAlpha = 1;
}
function drawFlash(ctx) {
  if (state.flashT <= 0 || !state.flash) return;
  ctx.globalAlpha = clamp(state.flashT, 0, 1);
  ctx.font = '800 40px "Baloo 2", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#b45309';
  ctx.shadowColor = '#ffd166';
  ctx.shadowBlur = 16;
  ctx.fillText(state.flash, W / 2, 72);
  ctx.shadowBlur = 0;
  ctx.globalAlpha = 1;
}
function draw() {
  const ctx = state.ctx;
  ctx.clearRect(0, 0, W, H);
  drawWall(ctx);
  drawFloors(ctx);
  drawLadders(ctx);
  drawPlate(ctx);
  state.ingredients.forEach(ing => drawIngredient(ctx, ing));
  state.chefs.forEach(chef => drawChef(ctx, chef));
  drawPlayer(ctx);
  drawParticles(ctx);
  drawFlash(ctx);
}
function update(dt) {
  if (state.status === 'playing') {
    updatePlayer(dt);
    updateChefs(dt);
    updateIngredients(dt);
    if (state.flashT > 0) state.flashT -= dt;
  } else if (state.status === 'levelclear') {
    if (state.flashT > 0) state.flashT -= dt;
  }
  updateParticles(dt);
}
function loop(now) {
  if (!state || !state.running) return;
  const dt = Math.min((now - state.last) / 1000, 0.05);
  state.last = now;
  update(dt);
  draw();
  state.raf = requestAnimationFrame(loop);
}
function onKeyDown(e) {
  const k = e.key;
  let handled = true;
  if (k === 'ArrowLeft' || k === 'a' || k === 'A') state.keys.left = true;
  else if (k === 'ArrowRight' || k === 'd' || k === 'D') state.keys.right = true;
  else if (k === 'ArrowUp' || k === 'w' || k === 'W') state.keys.up = true;
  else if (k === 'ArrowDown' || k === 's' || k === 'S') state.keys.down = true;
  else handled = false;
  if (handled && e.preventDefault) e.preventDefault();
}
function onKeyUp(e) {
  const k = e.key;
  if (k === 'ArrowLeft' || k === 'a' || k === 'A') state.keys.left = false;
  else if (k === 'ArrowRight' || k === 'd' || k === 'D') state.keys.right = false;
  else if (k === 'ArrowUp' || k === 'w' || k === 'W') state.keys.up = false;
  else if (k === 'ArrowDown' || k === 's' || k === 'S') state.keys.down = false;
}
function bindPads() {
  if (padsBound) return;
  padsBound = true;
  const map = [['pad-left', 'left'], ['pad-right', 'right'], ['pad-up', 'up'], ['pad-down', 'down']];
  map.forEach(([id, key]) => {
    const el = $('#' + id);
    if (!el) return;
    el.addEventListener('pointerdown', ev => { if (ev.preventDefault) ev.preventDefault(); state.keys[key] = true; });
    el.addEventListener('pointerup', () => { state.keys[key] = false; });
    el.addEventListener('pointerleave', () => { state.keys[key] = false; });
    el.addEventListener('pointercancel', () => { state.keys[key] = false; });
  });
}
function init(diff) {
  if (state && state.raf) cancelAnimationFrame(state.raf);
  const cfg = DIFFS[diff] || DIFFS.medium;
  const canvas = $('#canvas');
  state = {
    diff: diff || 'medium',
    cfg,
    status: 'playing',
    ctx: canvas.getContext('2d'),
    score: 0,
    lives: cfg.lives,
    level: 1,
    best: readBest(),
    plate: [],
    ingredients: [],
    chefs: [],
    particles: [],
    flash: '',
    flashT: 0,
    keys: { left: false, right: false, up: false, down: false },
    player: { x: (FLOOR_LEFT + FLOOR_RIGHT) / 2, floor: 0, climb: null, invuln: 0 },
    last: 0,
    running: true,
    raf: 0
  };
  state.ingredients = makeIngredients();
  state.chefs = makeChefs();
  updateStats();
  setMessage('Walk across the ingredients to drop them toward the plate!');
  bindPads();
  if (!keysBound) {
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    keysBound = true;
  }
  state.last = performance.now ? performance.now() : 0;
  state.raf = requestAnimationFrame(loop);
}

function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

// Visible confirmation that a difficulty change took effect (QA R3-05).
function qaToast(text) {
  var el = document.getElementById('qa-toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'qa-toast';
    el.setAttribute('role', 'status');
    el.style.cssText = 'position:fixed;left:50%;bottom:18px;transform:translateX(-50%);background:#111827;color:#fff;padding:8px 14px;border-radius:10px;font:600 14px system-ui,sans-serif;z-index:9999;box-shadow:0 4px 14px rgba(0,0,0,.35);pointer-events:none;opacity:0;transition:opacity .18s';
    document.body.appendChild(el);
  }
  el.textContent = text;
  el.style.opacity = '1';
  clearTimeout(el._qaT);
  el._qaT = setTimeout(function () { el.style.opacity = '0'; }, 1800);
}

initGameFrame({
  title: 'Burger Time',
  emoji: '🍔',
  difficulties: [
    { value: 'easy', label: 'Easy · 1 chef' },
    { value: 'medium', label: 'Medium · 2 chefs' },
    { value: 'hard', label: 'Hard · 3 chefs' }
  ],
  defaultDifficulty: 'easy',
  onDifficulty: function (d) {
    init(d);
    const chefs = d === 'easy' ? 1 : d === 'medium' ? 2 : 3;
    qaToast('🍔 Difficulty: ' + cap(d) + ' · ' + chefs + (chefs === 1 ? ' chef' : ' chefs'));
  },
  onRestart: () => init(state ? state.diff : 'medium')
});

init('easy');
