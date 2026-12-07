'use strict';

/* ============================================================
   SkiFree — carve down the mountain, dodge trees, outrun the yeti
   ============================================================ */

const W = 720;
const H = 540;
const BEST_KEY = 'best-ski-free';
const PLAYER_Y = 430;
const PLAYER_X_MIN = 78;
const PLAYER_X_MAX = W - 78;

const DIFFS = {
  easy:   { speed: 172, boost: 15, obstacleEvery: 0.58, gateEvery: 5.2, yetiEvery: 900,  yetiSpeed: 0.92, label: 'Easy' },
  medium: { speed: 212, boost: 20, obstacleEvery: 0.44, gateEvery: 4.4, yetiEvery: 650,  yetiSpeed: 1.0,  label: 'Medium' },
  hard:   { speed: 262, boost: 26, obstacleEvery: 0.32, gateEvery: 3.6, yetiEvery: 450,  yetiSpeed: 1.08, label: 'Hard' }
};

const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');

let state = null;
let hudEls = {};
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

/* ---------- helpers ---------- */

function rand(a, b) { return a + Math.random() * (b - a); }

function makeFlakes() {
  const list = [];
  for (let i = 0; i < 46; i++) {
    list.push({ x: Math.random() * W, y: Math.random() * H, r: 1 + Math.random() * 2.4, s: 24 + Math.random() * 46 });
  }
  return list;
}

function makeTree(x, y, scale) {
  return { type: 'tree', x, y, w: 26 * scale, h: 52 * scale, scale, seed: Math.random() * 6.28 };
}

function makeRock(x, y) {
  const scale = 0.8 + Math.random() * 0.5;
  return { type: 'rock', x, y, w: 30 * scale, h: 22 * scale, scale };
}

function makeSnowman(x, y) {
  return { type: 'snowman', x, y, w: 30, h: 46 };
}

function makeGate() {
  const cx = rand(150, W - 150);
  const gap = rand(112, 156);
  return { type: 'gate', x: cx, y: -40, gap, passed: false };
}

function makeYeti() {
  return { active: true, x: rand(120, W - 120), y: H + 70, t: 0, bob: 0, caught: false };
}

/* ---------- lifecycle ---------- */

function init(diff) {
  const cfg = DIFFS[diff] || DIFFS.medium;
  state = {
    diff: Object.keys(DIFFS).includes(diff) ? diff : 'medium',
    cfg,
    status: 'playing',
    speed: cfg.speed,
    distance: 0,
    scroll: 0,
    gates: 0,
    lives: 3,
    best: readBest(),
    x: W / 2,
    lean: 0,
    crashT: 0,
    invuln: 0,
    objects: [],
    flakes: makeFlakes(),
    spawnTimer: 0.6,
    gateTimer: 2.2,
    nextLevelAt: 250,
    nextYetiAt: cfg.yetiEvery,
    yeti: null,
    mountainT: 0,
    keys: { left: false, right: false },
    message: 'Steer with ← →',
    messageT: 2.6,
    flashText: '',
    flashT: 0,
    time: 0
  };
  updateStats();
  bindInput();
  setTimeout(runLoop, 40);
}

function updateStats() {
  if (!state) return;
  if (!hudEls.distance) {
    hudEls.distance = byId('distance');
    hudEls.gates = byId('gates');
    hudEls.lives = byId('lives');
    hudEls.best = byId('best');
    if (!hudEls.distance) return;
  }
  hudEls.distance.textContent = state.distance + ' m';
  hudEls.gates.textContent = String(state.gates);
  hudEls.lives.textContent = '❤️'.repeat(Math.max(0, state.lives)) || '💔';
  hudEls.best.textContent = Math.max(state.best, state.distance) + ' m';
  const msg = byId('message');
  if (msg) msg.textContent = state.messageT > 0 ? state.message : 'Steer with ← → and pass between the blue gates!';
}

/* ---------- spawning ---------- */

function spawnObject() {
  const roll = Math.random();
  const x = rand(90, W - 90);
  const y = -70;
  if (roll < 0.42) state.objects.push(makeTree(x, y, 0.85 + Math.random() * 0.6));
  else if (roll < 0.68) state.objects.push(makeRock(x, y));
  else state.objects.push(makeSnowman(x, y));
}

function levelUp() {
  state.speed = state.cfg.speed + Math.floor(state.distance / 250) * state.cfg.boost;
  state.nextLevelAt += 250;
  state.flashText = 'FASTER!';
  state.flashT = 1.1;
  // clean nearby obstacles so a new stretch feels fair
  state.objects = state.objects.filter(o => o.type !== 'tree' || o.y < PLAYER_Y - 140);
}

/* ---------- crash ---------- */

function crash(reason) {
  if (state.crashT > 0 || state.invuln > 0 || state.status !== 'playing') return;
  state.lives--;
  state.crashT = 1.0;
  state.invuln = 1.6;
  state.flashText = reason || 'CRASH!';
  state.flashT = 1.2;
  addBurst(state.x, PLAYER_Y, '#ffffff', 20);
  addBurst(state.x, PLAYER_Y, '#ff8a6b', 8);
  if (state.lives <= 0) {
    state.status = 'over';
    state.best = Math.max(state.best, state.distance);
    saveBest();
    state.flashText = 'WIPEOUT!';
    setTimeout(() => {
      showModal('💥 Wipeout!',
        'You made it ' + state.distance + ' m down the mountain, through ' + state.gates + ' gates. Best: ' + state.best + ' m.',
        'Ski Again', () => init(state.diff));
    }, 650);
  } else {
    state.message = 'Crash! ' + state.lives + ' lives left.';
    state.messageT = 2.2;
  }
}

/* ---------- effects ---------- */

function addBurst(x, y, color, n) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = 40 + Math.random() * 190;
    state.particles = state.particles || [];
    state.particles.push({
      x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60,
      r: 1.5 + Math.random() * 3.5, color, life: 0.5 + Math.random() * 0.5, maxLife: 1
    });
  }
}

function updateParticles(dt) {
  if (!state.particles) return;
  for (const p of state.particles) {
    p.life -= dt;
    p.vy += 260 * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
  state.particles = state.particles.filter(p => p.life > 0);
}

/* ---------- update ---------- */

function update(dt) {
  if (dt > 0.05) dt = 0.05;
  state.time += dt;
  state.mountainT += dt;
  state.hudT = (state.hudT || 0) + dt;
  if (state.hudT > 0.25) { state.hudT = 0; updateStats(); }
  if (state.messageT > 0) state.messageT -= dt;
  if (state.flashT > 0) state.flashT -= dt;
  if (state.invuln > 0) state.invuln -= dt;

  // snowflakes racing up as we ski down
  for (const f of state.flakes) {
    f.y += state.speed * 0.55 * dt;
    f.x -= 26 * dt;
    if (f.y > H + 4) { f.y = -4; f.x = Math.random() * W; }
    if (f.x < -4) f.x = W + 4;
  }

  if (state.status !== 'playing') {
    updateParticles(dt);
    return;
  }

  if (state.crashT > 0) {
    state.crashT -= dt;
    updateParticles(dt);
    return;
  }

  // steering
  const k = state.keys;
  const target = k.left ? -1 : (k.right ? 1 : 0);
  state.lean += ((target - state.lean) * Math.min(1, dt * 10));
  state.x += target * 300 * dt;
  state.x = Math.max(PLAYER_X_MIN, Math.min(PLAYER_X_MAX, state.x));

  // speed & distance
  state.scroll += state.speed * dt;
  const newDistance = Math.floor(state.scroll / 10);
  if (newDistance !== state.distance) {
    state.distance = newDistance;
    if (state.distance >= state.nextLevelAt) levelUp();
  }
  if (state.distance >= state.nextYetiAt && !state.yeti) {
    state.yeti = makeYeti();
    state.nextYetiAt += state.cfg.yetiEvery;
    state.message = 'AVALANCHE! A yeti is chasing you!';
    state.messageT = 2.4;
    state.flashText = 'YETI!';
    state.flashT = 1.6;
    burstConfetti(10);
  }

  // spawn obstacles
  state.spawnTimer -= dt;
  if (state.spawnTimer <= 0) {
    state.spawnTimer = state.cfg.obstacleEvery * (0.75 + Math.random() * 0.6);
    spawnObject();
  }

  // gates
  state.gateTimer -= dt;
  if (state.gateTimer <= 0) {
    state.gateTimer = state.cfg.gateEvery * (0.85 + Math.random() * 0.4);
    state.objects.push(makeGate());
  }

  // scenery flows downhill toward the skier
  const dy = state.speed * dt;
  for (const o of state.objects) {
    o.y += dy;
    if (o.type === 'gate' && !o.passed && o.y > PLAYER_Y - 10 && o.y < PLAYER_Y + 60) {
      o.passed = true;
      if (Math.abs(state.x - o.x) < o.gap / 2 - 8) {
        state.gates++;
        state.flashText = 'GATE +1';
        state.flashT = 0.9;
        addBurst(o.x, PLAYER_Y, '#7cf6d8', 10);
      }
    }
    if (o.type !== 'gate' && o.y > PLAYER_Y - 18 && o.y < PLAYER_Y + 18) {
      const hw = (o.w || 26) / 2 + 12;
      if (Math.abs(state.x - o.x) < hw) {
        crash(o.type === 'tree' ? 'TREE!' : (o.type === 'rock' ? 'ROCK!' : 'SNOWMAN!'));
      }
    }
  }
  state.objects = state.objects.filter(o => o.y < H + 120);

  // yeti chase
  if (state.yeti && state.yeti.active) {
    const yeti = state.yeti;
    yeti.t += dt;
    yeti.bob += dt * 8;
    yeti.y -= state.speed * state.cfg.yetiSpeed * dt;
    yeti.x += (state.x - yeti.x) * Math.min(1, dt * 0.9);
    if (yeti.y < PLAYER_Y + 70) {
      if (Math.abs(yeti.x - state.x) < 42 && state.invuln <= 0) {
        state.yeti.active = false;
        state.yeti.caught = true;
        crash('YETI!');
      }
    }
    if (yeti.t > 14 || yeti.y < -120) state.yeti.active = false;
  }

  updateParticles(dt);
}

/* ---------- drawing ---------- */

function drawSky() {
  const g = ctx.createLinearGradient(0, 0, 0, H * 0.5);
  g.addColorStop(0, '#cfeaff');
  g.addColorStop(1, '#eaf7ff');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H * 0.5);

  // distant peaks
  ctx.fillStyle = '#bcd9ea';
  ctx.beginPath();
  ctx.moveTo(-20, 250);
  ctx.lineTo(150, 90);
  ctx.lineTo(320, 250);
  ctx.lineTo(470, 70);
  ctx.lineTo(660, 250);
  ctx.lineTo(W + 20, 250);
  ctx.lineTo(W + 20, H * 0.5);
  ctx.lineTo(-20, H * 0.5);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(112, 133); ctx.lineTo(150, 90); ctx.lineTo(188, 133);
  ctx.lineTo(160, 120); ctx.lineTo(140, 128);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(430, 113); ctx.lineTo(470, 70); ctx.lineTo(510, 113);
  ctx.lineTo(480, 100); ctx.lineTo(460, 108);
  ctx.closePath();
  ctx.fill();

  // snow slope
  const snow = ctx.createLinearGradient(0, H * 0.5, 0, H);
  snow.addColorStop(0, '#f6fdff');
  snow.addColorStop(1, '#dceefb');
  ctx.fillStyle = snow;
  ctx.fillRect(0, H * 0.5, W, H * 0.5);

  // slope ridges scrolling downward
  ctx.strokeStyle = 'rgba(160, 199, 224, .35)';
  ctx.lineWidth = 2;
  const off = (state.mountainT * 60) % 90;
  for (let i = -1; i < 8; i++) {
    const y = H * 0.5 + i * 90 + off;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.quadraticCurveTo(W / 2, y - 26, W, y + 10);
    ctx.stroke();
  }
}

function drawFlakes() {
  for (const f of state.flakes) {
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawTree(o) {
  ctx.save();
  ctx.translate(o.x, o.y);
  // trunk
  ctx.fillStyle = '#8a5a3b';
  ctx.fillRect(-4 * o.scale, 4, 8 * o.scale, 14 * o.scale);
  // snowy fir
  ctx.fillStyle = '#2f6b4f';
  for (let layer = 0; layer < 3; layer++) {
    const w = (34 - layer * 8) * o.scale;
    const yTop = -o.h * 0.5 + layer * o.h * 0.26;
    ctx.beginPath();
    ctx.moveTo(0, yTop);
    ctx.lineTo(w, yTop + o.h * 0.34);
    ctx.lineTo(-w, yTop + o.h * 0.34);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = '#ffffff';
  for (let layer = 0; layer < 3; layer++) {
    const w = (20 - layer * 4) * o.scale;
    const yTop = -o.h * 0.5 + layer * o.h * 0.26 + o.h * 0.03;
    ctx.beginPath();
    ctx.moveTo(0, yTop);
    ctx.lineTo(w, yTop + o.h * 0.16);
    ctx.lineTo(-w, yTop + o.h * 0.16);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawRock(o) {
  ctx.save();
  ctx.translate(o.x, o.y);
  ctx.fillStyle = '#8d99a6';
  ctx.beginPath();
  ctx.ellipse(0, 0, o.w / 2, o.h / 2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#b6c2cc';
  ctx.beginPath();
  ctx.ellipse(-4, -4, o.w / 4, o.h / 4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawSnowman(o) {
  ctx.save();
  ctx.translate(o.x, o.y);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(0, 10, 16, 0, Math.PI * 2);
  ctx.arc(0, -8, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#b9d4e6';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 10, 16, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#33505e';
  ctx.beginPath();
  ctx.arc(-4, -10, 2, 0, Math.PI * 2);
  ctx.arc(4, -10, 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ff8a6b';
  ctx.beginPath();
  ctx.moveTo(0, -6); ctx.lineTo(8, -3); ctx.lineTo(0, 0); ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawGate(o) {
  ctx.save();
  ctx.translate(o.x, o.y);
  const flag = 26;
  ctx.strokeStyle = '#2f7fa8';
  ctx.lineWidth = 4;
  [-o.gap / 2, o.gap / 2].forEach((dx) => {
    ctx.beginPath();
    ctx.moveTo(dx, -16);
    ctx.lineTo(dx, 22);
    ctx.stroke();
    ctx.fillStyle = '#2f9fd0';
    ctx.beginPath();
    ctx.moveTo(dx, -16);
    ctx.lineTo(dx + (dx < 0 ? flag : -flag), -6);
    ctx.lineTo(dx, 2);
    ctx.closePath();
    ctx.fill();
  });
  ctx.restore();
}

function drawPlayer() {
  if (state.status === 'over') return;
  const x = state.x;
  const y = PLAYER_Y;
  ctx.save();
  ctx.translate(x, y);
  if (state.invuln > 0 && Math.floor(state.time * 12) % 2 === 0) ctx.globalAlpha = 0.5;

  if (state.crashT > 0) {
    ctx.rotate(state.crashT * 9);
    ctx.globalAlpha = Math.max(0.25, state.crashT);
  } else {
    ctx.rotate(state.lean * 0.35);
  }

  // skis
  ctx.strokeStyle = '#33505e';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-12, 16); ctx.lineTo(-2, 4);
  ctx.moveTo(12, 16); ctx.lineTo(2, 4);
  ctx.stroke();
  // body
  ctx.fillStyle = '#ff7e67';
  ctx.beginPath();
  ctx.ellipse(0, -2, 10, 15, 0, 0, Math.PI * 2);
  ctx.fill();
  // head
  ctx.fillStyle = '#ffd9b3';
  ctx.beginPath();
  ctx.arc(0, -22, 8, 0, Math.PI * 2);
  ctx.fill();
  // hat
  ctx.fillStyle = '#2f7fa8';
  ctx.fillRect(-8, -30, 16, 5);
  ctx.beginPath();
  ctx.arc(0, -30, 5, 0, Math.PI * 2);
  ctx.fill();
  // goggles
  ctx.fillStyle = '#33505e';
  ctx.fillRect(-6, -24, 12, 4);
  ctx.restore();

  // ski tracks
  ctx.strokeStyle = 'rgba(160, 199, 224, .55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x - 10, y + 14); ctx.lineTo(x - 14, H + 10);
  ctx.moveTo(x + 10, y + 14); ctx.lineTo(x + 14, H + 10);
  ctx.stroke();
}

function drawParticles() {
  if (!state.particles) return;
  for (const p of state.particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawYeti() {
  const y = state.yeti;
  if (!y || !y.active) return;
  ctx.save();
  ctx.translate(y.x, y.y + Math.sin(y.bob) * 6);
  ctx.fillStyle = 'rgba(13, 43, 71, .16)';
  ctx.beginPath();
  ctx.ellipse(0, 46, 34, 12, 0, 0, Math.PI * 2);
  ctx.fill();
  // fur
  ctx.fillStyle = '#f4fbff';
  ctx.beginPath();
  ctx.ellipse(0, 8, 30, 42, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#b9d4e6';
  ctx.lineWidth = 2;
  ctx.stroke();
  // face
  ctx.fillStyle = '#9fd8f7';
  ctx.beginPath();
  ctx.ellipse(0, 0, 18, 22, 0, 0, Math.PI * 2);
  ctx.fill();
  // eyes
  ctx.fillStyle = '#123';
  ctx.beginPath();
  ctx.arc(-7, -6, 3, 0, Math.PI * 2);
  ctx.arc(7, -6, 3, 0, Math.PI * 2);
  ctx.fill();
  // mouth
  ctx.strokeStyle = '#123';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(0, 6, 7, 0.15, Math.PI - 0.15);
  ctx.stroke();
  // horns
  ctx.fillStyle = '#ffd166';
  ctx.beginPath();
  ctx.moveTo(-16, -20); ctx.lineTo(-22, -34); ctx.lineTo(-8, -22); ctx.closePath();
  ctx.moveTo(16, -20); ctx.lineTo(22, -34); ctx.lineTo(8, -22); ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawFlash() {
  if (state.flashT <= 0) return;
  ctx.save();
  ctx.globalAlpha = Math.min(1, state.flashT * 2);
  ctx.textAlign = 'center';
  ctx.font = '800 44px "Baloo 2", cursive';
  ctx.lineWidth = 8;
  ctx.strokeStyle = 'rgba(47, 127, 168, .55)';
  ctx.fillStyle = state.flashText === 'YETI!' ? '#ff7e67' : '#2f7fa8';
  ctx.strokeText(state.flashText, W / 2, 190);
  ctx.fillText(state.flashText, W / 2, 190);
  ctx.restore();
}

function drawHud() {
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,.72)';
  ctx.beginPath();
  ctx.moveTo(20, 20);
  ctx.lineTo(190, 20);
  ctx.quadraticCurveTo(204, 20, 204, 34);
  ctx.lineTo(204, 52);
  ctx.quadraticCurveTo(204, 66, 190, 66);
  ctx.lineTo(20, 66);
  ctx.quadraticCurveTo(6, 66, 6, 52);
  ctx.lineTo(6, 34);
  ctx.quadraticCurveTo(6, 20, 20, 20);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#33505e';
  ctx.font = '700 15px "Baloo 2", cursive';
  ctx.fillText('DISTANCE', 18, 38);
  ctx.fillText('GATES', 112, 38);
  ctx.font = '800 18px "Baloo 2", cursive';
  ctx.fillStyle = '#2f7fa8';
  ctx.fillText(state.distance + ' m', 18, 58);
  ctx.fillStyle = '#3d8c40';
  ctx.fillText(String(state.gates), 112, 58);

  // speed strip on the right
  const speedPct = Math.min(1, (state.speed - 150) / 260);
  ctx.fillStyle = 'rgba(255,255,255,.7)';
  ctx.fillRect(W - 160, 24, 140, 12);
  ctx.fillStyle = speedPct > 0.7 ? '#ff7e67' : '#2f9fd0';
  ctx.fillRect(W - 160, 24, 12 + speedPct * 128, 12);
  ctx.fillStyle = '#33505e';
  ctx.font = '700 13px "Baloo 2", cursive';
  ctx.fillText('SPEED', W - 160, 52);
  ctx.restore();
}

function draw() {
  drawSky();
  for (const o of state.objects) {
    if (o.type === 'tree') drawTree(o);
    else if (o.type === 'rock') drawRock(o);
    else if (o.type === 'snowman') drawSnowman(o);
  }
  for (const o of state.objects) if (o.type === 'gate') drawGate(o);
  drawYeti();
  drawPlayer();
  drawParticles();
  drawFlakes();
  drawHud();
  drawFlash();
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

function runLoop() {
  if (rafId) cancelAnimationFrame(rafId);
  lastT = 0;
  rafId = requestAnimationFrame(loop);
}

/* ---------- input ---------- */

let inputBound = false;

function bindInput() {
  if (inputBound) return;
  inputBound = true;
  window.addEventListener('keydown', (e) => {
    if (!state) return;
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') state.keys.left = true;
    if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') state.keys.right = true;
  });
  window.addEventListener('keyup', (e) => {
    if (!state) return;
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') state.keys.left = false;
    if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') state.keys.right = false;
  });
  const hold = (id, key) => {
    const el = byId(id);
    if (!el) return;
    el.addEventListener('pointerdown', (e) => { e.preventDefault(); state.keys[key] = true; });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(ev => el.addEventListener(ev, () => { state.keys[key] = false; }));
  };
  hold('pad-left', 'left');
  hold('pad-right', 'right');
}

/* ---------- start ---------- */

initGameFrame({
  title: 'SkiFree',
  emoji: '⛷️',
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
