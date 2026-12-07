'use strict';

/* ============================================================
   Bubble Bobble — trap the monsters in bubbles, then pop them!
   ============================================================ */

const W = 640;
const H = 520;
const BEST_KEY = 'best-bubble-bobble';

const WALL_L = 34;
const WALL_R = W - 34;
const FLOOR = 476;
const PLAYER_W = 34;
const PLAYER_H = 38;
const PLATFORMS = [
  { x: 60, y: 392, w: 190 },
  { x: 390, y: 392, w: 190 },
  { x: 220, y: 306, w: 200 },
  { x: 60, y: 220, w: 190 },
  { x: 390, y: 220, w: 190 },
  { x: 220, y: 134, w: 200 }
];

const MONSTER_COLORS = ['#ff8a6b', '#7cf6d8', '#ffd166', '#c79bff', '#f47ba1', '#8fd694'];

const DIFFS = {
  easy:   { speed: 54, count: 2, cool: 0.55, escape: 8.5, label: 'Easy' },
  medium: { speed: 72, count: 3, cool: 0.45, escape: 7,   label: 'Medium' },
  hard:   { speed: 92, count: 4, cool: 0.36, escape: 6,   label: 'Hard' }
};

const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');

let state = null;
let hudEls = { score: null, level: null, lives: null, best: null };
let bound = false;
let rafId = 0;
let lastT = 0;

function byId(id) { return document.getElementById(id); }

function readBest() {
  const raw = localStorage.getItem(BEST_KEY);
  return raw === null ? 0 : Number(raw) || 0;
}

function saveBest() {
  if (state.best > readBest()) localStorage.setItem(BEST_KEY, String(state.best));
}

function setMessage(text) {
  state.message = text || '';
  state.messageT = 2.6;
}

/* ---------- sprites ---------- */

function makeStars() {
  const s = [];
  for (let i = 0; i < 44; i++) {
    s.push({ x: Math.random() * W, y: Math.random() * H, r: 1 + Math.random() * 2, p: Math.random() * 6.28 });
  }
  return s;
}

function makeMonster(x, y, idx, speed) {
  return {
    x, y, vx: speed * (Math.random() < 0.5 ? -1 : 1),
    vy: 0, dir: 1, speed, alive: true, trapped: false,
    color: MONSTER_COLORS[idx % MONSTER_COLORS.length],
    bob: Math.random() * 6.28,
    r: 20
  };
}

function spawnMonsters() {
  const cfg = state.cfg;
  const count = cfg.count + Math.min(2, state.level - 1);
  const spots = [
    [120, 392 - 20], [470, 392 - 20], [300, 306 - 20],
    [120, 220 - 20], [470, 220 - 20], [300, 134 - 20]
  ];
  state.monsters = [];
  for (let i = 0; i < count; i++) {
    const spot = spots[(i + state.level) % spots.length];
    const mon = makeMonster(spot[0], spot[1], i + state.level, cfg.speed + (state.level - 1) * 9);
    mon.plat = platformAt(spot[1] + 22, spot[0]) || { x: WALL_L, w: W - WALL_L * 2 };
    state.monsters.push(mon);
  }
}

function platformAt(feetY, x) {
  for (const p of PLATFORMS) {
    if (Math.abs(p.y - feetY) < 3 && (x === undefined || (x >= p.x - 4 && x <= p.x + p.w + 4))) return p;
  }
  if (Math.abs(feetY - FLOOR) < 3) return { x: WALL_L, w: W - WALL_L * 2 };
  return null;
}

/* ---------- player ---------- */

function resetPlayer() {
  state.player.x = 90;
  state.player.y = FLOOR - PLAYER_H;
  state.player.vy = 0;
  state.player.grounded = true;
  state.invuln = 1.4;
}

function updatePlayer(dt) {
  const p = state.player;
  const k = state.keys;
  const speed = 220;

  if (k.left) p.x -= speed * dt;
  if (k.right) p.x += speed * dt;
  p.dir = k.left ? -1 : (k.right ? 1 : p.dir);
  p.x = Math.max(WALL_L + PLAYER_W / 2, Math.min(WALL_R - PLAYER_W / 2, p.x));

  if (k.jump && p.grounded) {
    p.vy = -470;
    p.grounded = false;
  }

  const prevBottom = p.y + PLAYER_H;
  p.vy += 1200 * dt;
  p.y += p.vy * dt;

  // one-way platforms
  if (p.vy > 0) {
    let landed = null;
    for (const plat of PLATFORMS) {
      if (p.x + PLAYER_W / 2 > plat.x && p.x - PLAYER_W / 2 < plat.x + plat.w &&
          prevBottom <= plat.y + 2 && p.y + PLAYER_H >= plat.y) {
        landed = plat.y;
        break;
      }
    }
    if (landed === null && p.y + PLAYER_H >= FLOOR) landed = FLOOR;
    if (landed !== null) {
      p.y = landed - PLAYER_H;
      p.vy = 0;
      p.grounded = true;
    }
  }

  if (p.y < 20) {
    p.y = 20;
    p.vy = Math.max(0, p.vy);
  }
}

/* ---------- bubbles ---------- */

function shootBubble() {
  if (state.shootCd > 0 || state.status !== 'playing') return;
  const p = state.player;
  state.shootCd = state.cfg.cool;
  state.bubbles.push({
    x: p.x + p.dir * 20, y: p.y + 12,
    vx: p.dir * 270, vy: -30,
    r: 15, age: 0, state: 'flying', escapeAt: state.cfg.escape
  });
}

function updateBubbles(dt) {
  for (const b of state.bubbles) {
    b.age += dt;
    if (b.state === 'flying') {
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.x < WALL_L + b.r || b.x > WALL_R - b.r) {
        b.x = Math.max(WALL_L + b.r, Math.min(WALL_R - b.r, b.x));
        b.vx *= -0.7;
      }
      for (const mon of state.monsters) {
        if (!mon.alive || mon.trapped) continue;
        if (Math.abs(mon.x - b.x) < mon.r + b.r && Math.abs(mon.y - b.y) < mon.r + b.r) {
          mon.trapped = true;
          b.state = 'trapped';
          b.vx = 0;
          b.vy = -72;
          b.x = mon.x;
          b.y = mon.y - 6;
          b.monster = mon;
          break;
        }
      }
      if (b.age > 1.6) b.state = 'float';
    } else if (b.state === 'trapped') {
      b.y += b.vy * dt;
      b.x += Math.sin(b.age * 3) * 26 * dt;
      if (b.y < 40) { b.y = 40; b.vy = 0; b.x += b.vx = Math.sin(b.age * 2) * 40 * dt * 0; }
      if (b.age > b.escapeAt) {
        b.state = 'burst';
        if (b.monster) {
          b.monster.trapped = false;
          b.monster.x = Math.max(WALL_L + 20, Math.min(WALL_R - 20, b.x));
          b.monster.y = b.y;
          b.monster.vy = 240;
          b.monster.falling = true;
        }
      }
    } else {
      b.y += b.vy * dt;
      b.x += b.vx * dt;
      if (b.y < 18 || b.age > 2.4) b.dead = true;
    }
  }
  state.bubbles = state.bubbles.filter(b => !b.dead);
}

function popBubble(b) {
  b.dead = true;
  const mon = b.monster;
  if (mon) {
    mon.alive = false;
    mon.trapped = false;
    addBurst(mon.x, mon.y, mon.color, 16);
    state.score += 200;
    setMessage('+200 pop!');
  } else {
    addBurst(b.x, b.y, '#bfe9ff', 7);
  }
}

function updateTrappedBubbleContacts() {
  const p = state.player;
  for (const b of state.bubbles) {
    if (b.dead || b.state !== 'trapped') continue;
    if (Math.abs(b.x - p.x) < 26 && Math.abs(b.y - p.y + 2) < 34) popBubble(b);
  }
}

/* ---------- monsters ---------- */

function updateMonsters(dt) {
  for (const mon of state.monsters) {
    if (!mon.alive || mon.trapped) continue;

    if (mon.falling) {
      // monster fell out of a burst bubble — drop to the platform below
      mon.vy += 1100 * dt;
      mon.y += mon.vy * dt;
      let land = null;
      for (const plat of PLATFORMS) {
        if (mon.x > plat.x && mon.x < plat.x + plat.w &&
            mon.y + mon.r >= plat.y && mon.y + mon.r - mon.vy * dt <= plat.y + 10) {
          land = plat;
          break;
        }
      }
      if (land) {
        mon.y = land.y - mon.r;
        mon.vy = 0;
        mon.falling = false;
        mon.plat = land;
      } else if (mon.y + mon.r >= FLOOR) {
        mon.y = FLOOR - mon.r;
        mon.vy = 0;
        mon.falling = false;
        mon.plat = { x: WALL_L, w: W - WALL_L * 2 };
      }
    } else {
      const plat = mon.plat || { x: WALL_L, w: W - WALL_L * 2 };
      mon.x += mon.vx * dt;
      if (mon.x < plat.x + mon.r) {
        mon.x = plat.x + mon.r;
        mon.vx = Math.abs(mon.vx);
        mon.dir = 1;
      }
      if (mon.x > plat.x + plat.w - mon.r) {
        mon.x = plat.x + plat.w - mon.r;
        mon.vx = -Math.abs(mon.vx);
        mon.dir = -1;
      }
    }
    mon.bob += dt * 5;

    // player contact
    if (state.invuln <= 0 && state.status === 'playing') {
      const p = state.player;
      if (Math.abs(mon.x - p.x) < mon.r + PLAYER_W / 2 - 4 && Math.abs(mon.y - p.y) < mon.r + PLAYER_H / 2 - 4) {
        hurtPlayer();
      }
    }
  }
}

function hurtPlayer() {
  state.lives--;
  state.invuln = 1.8;
  state.flashText = 'OUCH!';
  state.flashT = 0.9;
  addBurst(state.player.x, state.player.y, '#ff7e67', 14);
  if (state.lives <= 0) {
    gameOver();
  } else {
    resetPlayer();
    setMessage('Careful! ' + state.lives + ' lives left.');
  }
}

function gameOver() {
  state.status = 'over';
  state.best = Math.max(state.best, state.score);
  saveBest();
  setTimeout(() => {
    showModal('💥 Game Over!',
      'You reached level ' + state.level + ' with ' + state.score + ' points. Best: ' + state.best + '.',
      'Try Again', () => init(state.diff));
  }, 480);
}

function levelClear() {
  state.score += 100 * state.level;
  state.level++;
  state.flashText = 'LEVEL ' + state.level + '!';
  state.flashT = 1.4;
  burstConfetti(28);
  spawnMonsters();
  state.bubbles = [];
  resetPlayer();
  state.message = 'Level clear! +' + (100 * (state.level - 1)) + ' points';
  state.messageT = 2.4;
}

/* ---------- effects ---------- */

function addBurst(x, y, color, n) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = 40 + Math.random() * 170;
    state.particles.push({
      x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40,
      r: 2 + Math.random() * 4, color, life: 0.5 + Math.random() * 0.4, maxLife: 0.9
    });
  }
}

function updateParticles(dt) {
  for (const p of state.particles) {
    p.life -= dt;
    p.vy += 420 * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
  state.particles = state.particles.filter(p => p.life > 0);
}

/* ---------- update / draw ---------- */

function update(dt) {
  if (dt > 0.05) dt = 0.05;
  state.time += dt;
  state.hudT = (state.hudT || 0) + dt;
  if (state.hudT > 0.25) { state.hudT = 0; updateStats(); }
  if (state.invuln > 0) state.invuln -= dt;
  if (state.shootCd > 0) state.shootCd -= dt;
  if (state.messageT > 0) state.messageT -= dt;
  if (state.flashT > 0) state.flashT -= dt;
  updateParticles(dt);

  if (state.status !== 'playing') return;

  updatePlayer(dt);
  updateMonsters(dt);
  updateBubbles(dt);
  updateTrappedBubbleContacts();

  const alive = state.monsters.filter(m => m.alive).length;
  if (alive === 0) levelClear();
}

function roundRect(c, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  c.beginPath();
  c.moveTo(x + rad, y);
  c.arcTo(x + w, y, x + w, y + h, rad);
  c.arcTo(x + w, y + h, x, y + h, rad);
  c.arcTo(x, y + h, x, y, rad);
  c.arcTo(x, y, x + w, y, rad);
  c.closePath();
}

function drawBackground(t) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#0b1b3a');
  g.addColorStop(0.55, '#123c63');
  g.addColorStop(1, '#0a2b47');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // floating decorative bubbles
  for (let i = 0; i < 8; i++) {
    const x = 60 + ((i * 97 + 33) % (W - 120));
    const y = 90 + ((i * 59 + t * 12) % (H - 160));
    ctx.globalAlpha = 0.10;
    ctx.strokeStyle = '#bfe9ff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, 12 + (i % 3) * 8, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // platforms
  for (const p of PLATFORMS) {
    ctx.fillStyle = '#1d5c8c';
    roundRect(ctx, p.x, p.y, p.w, 16, 8);
    ctx.fill();
    ctx.fillStyle = '#2e7cb5';
    roundRect(ctx, p.x, p.y, p.w, 8, 6);
    ctx.fill();
    ctx.fillStyle = 'rgba(191,233,255,.35)';
    for (let i = 10; i < p.w - 8; i += 26) ctx.fillRect(p.x + i, p.y + 3, 9, 2);
  }
  // floor
  ctx.fillStyle = '#1d5c8c';
  ctx.fillRect(0, FLOOR, W, H - FLOOR);
  ctx.fillStyle = '#2e7cb5';
  ctx.fillRect(0, FLOOR, W, 6);

  // walls
  ctx.fillStyle = 'rgba(120,200,255,.16)';
  ctx.fillRect(0, 0, WALL_L, H);
  ctx.fillRect(WALL_R, 0, W - WALL_R, H);
}

function drawMonster(mon) {
  ctx.save();
  ctx.translate(mon.x, mon.y + Math.sin(mon.bob) * 2);
  ctx.fillStyle = mon.color;
  ctx.beginPath();
  ctx.ellipse(0, 0, mon.r, mon.r * 0.86, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(-6, -4, 6, 0, Math.PI * 2);
  ctx.arc(8, -4, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#1d2b3a';
  ctx.beginPath();
  ctx.arc(-6 + mon.dir * 2, -4, 2.6, 0, Math.PI * 2);
  ctx.arc(8 + mon.dir * 2, -4, 2.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,.25)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(1, 8, 5, 0.15, Math.PI - 0.15);
  ctx.stroke();
  ctx.restore();
}

function drawPlayer() {
  const p = state.player;
  ctx.save();
  ctx.translate(p.x, p.y + PLAYER_H / 2);
  if (state.invuln > 0 && Math.floor(state.time * 12) % 2 === 0) ctx.globalAlpha = 0.45;
  ctx.fillStyle = '#8fd694';
  ctx.beginPath();
  ctx.ellipse(0, 0, PLAYER_W / 2, PLAYER_H / 2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#2e7c4a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(0, 0, PLAYER_W / 2, PLAYER_H / 2, 0, 0, Math.PI * 2);
  ctx.stroke();
  // cheeks / face
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(-6 + p.dir * 2, -5, 6, 0, Math.PI * 2);
  ctx.arc(7 + p.dir * 2, -5, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#123';
  ctx.beginPath();
  ctx.arc(-6 + p.dir * 4, -5, 2.6, 0, Math.PI * 2);
  ctx.arc(7 + p.dir * 4, -5, 2.6, 0, Math.PI * 2);
  ctx.fill();
  // little horns
  ctx.fillStyle = '#e0f3a8';
  ctx.beginPath();
  ctx.moveTo(-12, -17); ctx.lineTo(-6, -25); ctx.lineTo(-2, -16); ctx.closePath();
  ctx.moveTo(12, -17); ctx.lineTo(6, -25); ctx.lineTo(2, -16); ctx.closePath();
  ctx.fill();
  // mouth
  ctx.strokeStyle = '#2e7c4a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(1, 6, 6, 0.1, Math.PI - 0.1);
  ctx.stroke();
  ctx.restore();
}

function drawBubble(b) {
  ctx.save();
  ctx.globalAlpha = 0.85;
  const g = ctx.createRadialGradient(b.x - 5, b.y - 6, 2, b.x, b.y, b.r);
  g.addColorStop(0, 'rgba(255,255,255,.85)');
  g.addColorStop(0.5, 'rgba(160,225,255,.32)');
  g.addColorStop(1, 'rgba(120,200,255,.10)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = b.state === 'trapped' ? '#ffd166' : '#bfe9ff';
  ctx.lineWidth = b.state === 'trapped' ? 2.5 : 1.6;
  ctx.beginPath();
  ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
  ctx.stroke();
  if (b.monster && b.state === 'trapped') {
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = b.monster.color;
    ctx.beginPath();
    ctx.arc(b.x, b.y + 2, b.r * 0.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#123';
    ctx.beginPath();
    ctx.arc(b.x - 4, b.y, 2, 0, Math.PI * 2);
    ctx.arc(b.x + 4, b.y, 2, 0, Math.PI * 2);
    ctx.fill();
  }
  // shine
  ctx.globalAlpha = 0.6;
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.ellipse(b.x - b.r * 0.35, b.y - b.r * 0.4, b.r * 0.24, b.r * 0.14, -0.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawParticles() {
  for (const p of state.particles) {
    const a = Math.max(0, p.life / p.maxLife);
    ctx.globalAlpha = a;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawFlash() {
  if (state.flashT <= 0) return;
  const a = Math.min(1, state.flashT * 2.2);
  ctx.save();
  ctx.globalAlpha = a;
  ctx.textAlign = 'center';
  ctx.font = '800 42px "Baloo 2", cursive';
  ctx.lineWidth = 7;
  ctx.strokeStyle = 'rgba(6,18,36,.75)';
  ctx.fillStyle = '#ffd166';
  ctx.strokeText(state.flashText, W / 2, 100);
  ctx.fillText(state.flashText, W / 2, 100);
  ctx.restore();
}

function draw() {
  drawBackground(state.time);
  for (const mon of state.monsters) if (mon.alive && !mon.trapped) drawMonster(mon);
  drawPlayer();
  for (const b of state.bubbles) drawBubble(b);
  drawParticles();
  drawFlash();

  if (state.status === 'over') {
    ctx.fillStyle = 'rgba(6,18,36,.55)';
    ctx.fillRect(0, 0, W, H);
  }
}

function loop(now) {
  if (!state) return;
  if (!lastT) lastT = now;
  const dt = (now - lastT) / 1000;
  lastT = now;
  update(dt);
  draw();
  rafId = requestAnimationFrame(loop);
}

/* ---------- input ---------- */

function bindInput() {
  if (bound) return;
  bound = true;

  window.addEventListener('keydown', (e) => {
    if (!state) return;
    const k = e.key;
    if (k === 'ArrowLeft' || k === 'a' || k === 'A') state.keys.left = true;
    else if (k === 'ArrowRight' || k === 'd' || k === 'D') state.keys.right = true;
    else if (k === ' ' || k === 'ArrowUp' || k === 'w' || k === 'W') {
      state.keys.jump = true;
      if (k === ' ' && state.status === 'playing') e.preventDefault();
    } else if (k === 'f' || k === 'F') shootBubble();
  });

  window.addEventListener('keyup', (e) => {
    if (!state) return;
    const k = e.key;
    if (k === 'ArrowLeft' || k === 'a' || k === 'A') state.keys.left = false;
    else if (k === 'ArrowRight' || k === 'd' || k === 'D') state.keys.right = false;
    if (k === ' ' || k === 'ArrowUp' || k === 'w' || k === 'W') state.keys.jump = false;
  });

  const hold = (id, key) => {
    const el = byId(id);
    if (!el) return;
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      state.keys[key] = true;
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(ev => {
      el.addEventListener(ev, () => { state.keys[key] = false; });
    });
  };

  hold('pad-left', 'left');
  hold('pad-right', 'right');
  hold('pad-jump', 'jump');

  const shoot = byId('pad-shoot');
  if (shoot) shoot.addEventListener('pointerdown', (e) => { e.preventDefault(); shootBubble(); });
}

/* ---------- lifecycle ---------- */

function init(diff) {
  const cfg = DIFFS[diff] || DIFFS.medium;
  state = {
    diff: Object.keys(DIFFS).includes(diff) ? diff : 'medium',
    cfg,
    status: 'playing',
    score: 0,
    level: 1,
    lives: 3,
    best: readBest(),
    message: 'Pop them all!',
    messageT: 2.4,
    flashText: '',
    flashT: 0,
    time: 0,
    shootCd: 0,
    invuln: 1.4,
    player: { x: 90, y: FLOOR - PLAYER_H, vy: 0, grounded: true, dir: 1 },
    bubbles: [],
    monsters: [],
    particles: [],
    keys: { left: false, right: false, jump: false }
  };
  spawnMonsters();
  updateStats();
  hudEls.score = hudEls.score || byId('score');
  hudEls.level = hudEls.level || byId('level');
  hudEls.lives = hudEls.lives || byId('lives');
  hudEls.best = hudEls.best || byId('best');
  updateStats();
  bindInput();
  setTimeout(() => runLoop(), 30);
}

function updateStats() {
  if (!state) return;
  if (!hudEls.score) return;
  hudEls.score.textContent = String(state.score);
  hudEls.level.textContent = String(state.level);
  hudEls.lives.textContent = '❤️'.repeat(Math.max(0, state.lives)) || '💔';
  hudEls.best.textContent = state.best > 0 || state.score > 0 ? String(Math.max(state.best, state.score)) : '—';
  const msg = byId('message');
  if (msg) msg.textContent = state.messageT > 0 ? state.message : 'Trap the monsters in bubbles, then pop them!';
}

function runLoop() {
  if (rafId) cancelAnimationFrame(rafId);
  lastT = 0;
  rafId = requestAnimationFrame(loop);
}

/* ---------- start ---------- */

initGameFrame({
  title: 'Bubble Bobble',
  emoji: '🫧',
  difficulties: [
    { value: 'easy', label: 'Easy' },
    { value: 'medium', label: 'Medium' },
    { value: 'hard', label: 'Hard' }
  ],
  defaultDifficulty: 'medium',
  onDifficulty: (value) => init(value),
  onRestart: () => init(state ? state.diff : 'medium')
});

init('medium');
