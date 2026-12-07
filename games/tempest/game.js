'use strict';

/* Tempest — neon rim shooter. Ride the outer rim of a vector tunnel,
   blast the flippers climbing out of the center and clear every wave. */

const W = 640;
const H = 560;
const CX = W / 2;
const CY = H / 2 + 12;
const R = 218;
const SEG = 16;
const STEP = (Math.PI * 2) / SEG;
const BEST_KEY = 'best-tempest';

const DIFFS = {
  easy:   { enemySpeed: 34, count: 6,  laneSpeed: 2.9, cooldown: 0.24, spikeEvery: 0 },
  medium: { enemySpeed: 52, count: 8,  laneSpeed: 2.6, cooldown: 0.20, spikeEvery: 2 },
  hard:   { enemySpeed: 74, count: 10, laneSpeed: 2.2, cooldown: 0.17, spikeEvery: 1 }
};

let state = null;
let raf = 0;
let last = 0;
let inputBound = false;
let ctx = null;

function byId(id) { return document.getElementById(id); }
function readBest() {
  const value = Number(localStorage.getItem(BEST_KEY));
  return Number.isFinite(value) ? value : 0;
}
function saveBest(score) {
  if (score > readBest()) localStorage.setItem(BEST_KEY, String(score));
}
function angleOf(pos) { return -Math.PI / 2 + pos * STEP; }
function laneAngle(lane) { return angleOf(lane); }
function angleDiff(a, b) {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return Math.abs(d);
}
function wrapPos(p) { return ((p % SEG) + SEG) % SEG; }
function laneOf(pos) { return Math.round(wrapPos(pos)) % SEG; }

function updateStats() {
  if (!state) return;
  byId('score').textContent = String(state.score);
  byId('wave').textContent = String(state.wave);
  byId('lives').textContent = String(state.lives);
  byId('best').textContent = String(Math.max(state.best, state.score));
}
function setMessage(text) {
  const el = byId('message');
  if (el) el.textContent = text;
}
function flash(text, time) {
  state.flashText = text;
  state.flashT = time || 1.3;
}
function addBurst(x, y, color, n) {
  for (let i = 0; i < (n || 8); i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 40 + Math.random() * 180;
    state.particles.push({
      x: x, y: y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life: 0.45 + Math.random() * 0.35,
      max: 0.8,
      color: color || '#7cf6d8'
    });
  }
}

function makeSpikes(n, lanes) {
  const spikes = [];
  for (let i = 0; i < n; i++) {
    let lane = Math.floor(Math.random() * SEG);
    let guard = 0;
    while (lanes.includes(lane) && guard++ < 20) lane = Math.floor(Math.random() * SEG);
    lanes.push(lane);
    spikes.push({ lane: lane, angle: laneAngle(lane), hp: 1, alive: true });
  }
  return spikes;
}

function startWave() {
  const cfg = state.cfg;
  const count = cfg.count + (state.wave - 1) * 2;
  state.enemies = [];
  state.bullets = [];
  state.lanes = [];
  for (let i = 0; i < count; i++) {
    const lane = Math.floor(Math.random() * SEG);
    const type = i % 4 === 3 ? 'spike' : 'flipper';
    state.enemies.push({
      lane: lane,
      x: 0, // radius from center
      speed: cfg.enemySpeed * (0.82 + Math.random() * 0.4) * (type === 'spike' ? 0.72 : 1),
      type: type,
      hp: type === 'spike' ? 2 : 1,
      angle: laneAngle(lane),
      phase: Math.random() * Math.PI * 2
    });
  }
  state.spikes = makeSpikes(cfg.spikeEvery ? (state.wave % 2 === 1 ? cfg.spikeEvery + 1 : cfg.spikeEvery) : 0, state.lanes);
  state.waveClearT = 0;
  flash('WAVE ' + state.wave, 1.5);
}

function resetPlayer() {
  state.player.pos = wrapPos(state.player.pos);
  state.invuln = 1.6;
}

function loseLife() {
  if (state.invuln > 0 || state.status !== 'playing') return;
  state.lives--;
  addBurst(playerPoint().x, playerPoint().y, '#ff7e67', 16);
  updateStats();
  if (state.lives <= 0) {
    state.status = 'over';
    saveBest(state.score);
    updateStats();
    setMessage('Game over — wave ' + state.wave);
    setTimeout(() => {
      showModal('🌀 Tempest Over', 'You scored ' + state.score + ' points and reached wave ' + state.wave + '. Best: ' + readBest() + '.', 'Try Again', () => init(state.diff));
    }, 640);
  } else {
    resetPlayer();
    flash('OUCH!', 0.9);
  }
}

function playerPoint(pos) {
  const p = wrapPos(pos === undefined ? state.player.pos : pos);
  const a = angleOf(p);
  return { x: CX + Math.cos(a) * (R - 16), y: CY + Math.sin(a) * (R - 16), a: a };
}

function fire() {
  if (!state || state.status !== 'playing' || state.cooldown > 0) return;
  state.cooldown = state.cfg.cooldown;
  const a = angleOf(state.player.pos);
  state.bullets.push({ angle: a, r: R - 20 });
}

function hitEnemy(enemy) {
  enemy.hp--;
  if (enemy.hp > 0) return;
  enemy.dead = true;
  const a = enemy.angle;
  const r = enemy.x;
  addBurst(CX + Math.cos(a) * r, CY + Math.sin(a) * r, enemy.type === 'spike' ? '#ff7e67' : '#ffd166', 12);
  state.score += enemy.type === 'spike' ? 150 : 100;
  updateStats();
}

function updatePlayer(dt) {
  const p = state.player;
  let dir = 0;
  if (state.keys.left) dir -= 1;
  if (state.keys.right) dir += 1;
  p.pos = wrapPos(p.pos + dir * state.cfg.laneSpeed * dt);
  p.lean += ((dir) - p.lean) * Math.min(1, dt * 12);
}

function update(dt) {
  if (state.status !== 'playing') return;
  state.time += dt;
  if (state.invuln > 0) state.invuln -= dt;
  if (state.flashT > 0) state.flashT -= dt;
  if (state.cooldown > 0) state.cooldown -= dt;
  if (state.keys.fire) fire();

  updatePlayer(dt);

  // bullets travel inward and check lane hits
  const playerAngle = angleOf(state.player.pos);
  for (let i = state.bullets.length - 1; i >= 0; i--) {
    const b = state.bullets[i];
    b.r -= 520 * dt;
    if (b.r < 8) { state.bullets.splice(i, 1); continue; }
    for (const e of state.enemies) {
      if (e.dead) continue;
      if (angleDiff(e.angle, b.angle) < STEP * 0.42 && Math.abs(e.x - b.r) < 22) {
        hitEnemy(e);
        state.bullets.splice(i, 1);
        break;
      }
    }
    for (const s of state.spikes) {
      if (!s.alive) continue;
      if (angleDiff(s.angle, b.angle) < STEP * 0.38 && b.r > R - 26) {
        s.alive = false;
        addBurst(CX + Math.cos(s.angle) * (R - 12), CY + Math.sin(s.angle) * (R - 12), '#ff7e67', 10);
        state.score += 150;
        updateStats();
        state.bullets.splice(i, 1);
        break;
      }
    }
  }

  // enemies climb toward the rim
  const rim = R - 12;
  for (const e of state.enemies) {
    if (e.dead) continue;
    e.x += e.speed * dt * (1 + state.wave * 0.06);
    e.angle = laneAngle(e.lane);
    if (e.x >= rim) {
      e.dead = true;
      if (angleDiff(playerAngle, e.angle) < STEP * 0.55) {
        loseLife();
      } else {
        addBurst(CX + Math.cos(e.angle) * rim, CY + Math.sin(e.angle) * rim, '#ff8a6b', 8);
        state.score = Math.max(0, state.score - 25);
        updateStats();
      }
    }
  }

  // spikes sit on the rim: contact hurts, destroyed by shots
  for (const s of state.spikes) {
    if (!s.alive) continue;
    if (state.invuln <= 0 && angleDiff(playerAngle, s.angle) < STEP * 0.5) {
      s.alive = false;
      loseLife();
    }
  }

  state.enemies = state.enemies.filter(e => !e.dead);
  state.spikes = state.spikes.filter(s => s.alive);

  for (let i = state.particles.length - 1; i >= 0; i--) {
    const p = state.particles[i];
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= 0.98;
    p.vy *= 0.98;
    if (p.life <= 0) state.particles.splice(i, 1);
  }

  if (state.enemies.length === 0 && state.spikes.length === 0 && !state.waveClearT) {
    state.waveClearT = 1.2;
    state.score += 250 * state.wave;
    state.best = Math.max(state.best, state.score);
    updateStats();
    flash('WAVE CLEAR!', 1.4);
    burstConfetti(24);
  }
  if (state.waveClearT > 0) {
    state.waveClearT -= dt;
    if (state.waveClearT <= 0) {
      state.waveClearT = 0;
      state.wave++;
      state.player.pos = 0;
      startWave();
      updateStats();
    }
  }
}

/* ---------- drawing ---------- */

function polyPath(radius, sides) {
  ctx.beginPath();
  for (let i = 0; i < sides; i++) {
    const a = -Math.PI / 2 + i * STEP;
    const x = CX + Math.cos(a) * radius;
    const y = CY + Math.sin(a) * radius;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function drawTunnel() {
  const glow = '#26d7ff';
  const rings = [R, R * 0.72, R * 0.46, R * 0.22];
  const alphas = [0.95, 0.6, 0.38, 0.22];
  rings.forEach((radius, index) => {
    ctx.save();
    ctx.strokeStyle = glow;
    ctx.globalAlpha = alphas[index];
    ctx.lineWidth = index === 0 ? 4 : 2;
    ctx.shadowColor = glow;
    ctx.shadowBlur = index === 0 ? 22 : 10;
    polyPath(radius, SEG);
    ctx.stroke();
    ctx.restore();
  });

  // lanes
  ctx.save();
  ctx.strokeStyle = 'rgba(80, 230, 255, 0.16)';
  ctx.lineWidth = 1.5;
  for (let i = 0; i < SEG; i++) {
    const a = -Math.PI / 2 + i * STEP;
    ctx.beginPath();
    ctx.moveTo(CX + Math.cos(a) * 24, CY + Math.sin(a) * 24);
    ctx.lineTo(CX + Math.cos(a) * R, CY + Math.sin(a) * R);
    ctx.stroke();
  }
  ctx.restore();

  // center star
  ctx.save();
  ctx.fillStyle = 'rgba(190, 255, 255, 0.9)';
  ctx.shadowColor = '#7cf6d8';
  ctx.shadowBlur = 26;
  ctx.beginPath();
  ctx.arc(CX, CY, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawEnemies() {
  for (const e of state.enemies) {
    const x = CX + Math.cos(e.angle) * e.x;
    const y = CY + Math.sin(e.angle) * e.x;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(e.angle + Math.PI / 2);
    if (e.type === 'spike') {
      ctx.fillStyle = '#ff7e67';
      ctx.shadowColor = '#ff7e67';
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.moveTo(0, -12);
      ctx.lineTo(9, 0);
      ctx.lineTo(0, 12);
      ctx.lineTo(-9, 0);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.fillStyle = '#ffd166';
      ctx.shadowColor = '#ffb703';
      ctx.shadowBlur = 18;
      const wob = Math.sin(state.time * 8 + e.phase) * 3;
      ctx.beginPath();
      ctx.moveTo(-12, -8 + wob);
      ctx.lineTo(12, -8 + wob);
      ctx.lineTo(8, 8 - wob);
      ctx.lineTo(-8, 8 - wob);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#7c4a00';
      ctx.beginPath();
      ctx.arc(-4, 0, 2, 0, Math.PI * 2);
      ctx.arc(4, 0, 2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  for (const s of state.spikes) {
    const a = s.angle;
    ctx.save();
    ctx.strokeStyle = '#ff8a6b';
    ctx.lineWidth = 3;
    ctx.shadowColor = '#ff7e67';
    ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.moveTo(CX + Math.cos(a - 0.05) * R, CY + Math.sin(a - 0.05) * R);
    ctx.lineTo(CX + Math.cos(a) * (R + 14), CY + Math.sin(a) * (R + 14));
    ctx.lineTo(CX + Math.cos(a + 0.05) * R, CY + Math.sin(a + 0.05) * R);
    ctx.stroke();
    ctx.restore();
  }
}

function drawBullets() {
  ctx.save();
  ctx.fillStyle = '#eaffff';
  ctx.shadowColor = '#7cf6d8';
  ctx.shadowBlur = 12;
  for (const b of state.bullets) {
    ctx.beginPath();
    ctx.arc(CX + Math.cos(b.angle) * b.r, CY + Math.sin(b.angle) * b.r, 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawPlayer() {
  const p = playerPoint();
  const invulnBlink = state.invuln > 0 && Math.floor(state.time * 14) % 2 === 0;
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.a + Math.PI / 2);
  if (!invulnBlink) {
    ctx.fillStyle = '#7cf6d8';
    ctx.shadowColor = '#7cf6d8';
    ctx.shadowBlur = 20;
    ctx.beginPath();
    ctx.moveTo(0, -16);
    ctx.lineTo(13, 12);
    ctx.lineTo(0, 6);
    ctx.lineTo(-13, 12);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#05233a';
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(5, 8);
    ctx.lineTo(-5, 8);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawParticles() {
  for (const p of state.particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.max);
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
  }
  ctx.globalAlpha = 1;
}

function draw() {
  const bg = ctx.createRadialGradient(CX, CY, 20, CX, CY, R * 1.5);
  bg.addColorStop(0, '#1a1140');
  bg.addColorStop(0.45, '#0d0b2c');
  bg.addColorStop(1, '#05040f');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // tunnel stars
  ctx.save();
  for (let i = 0; i < 46; i++) {
    const a = (i * 2.399) % (Math.PI * 2);
    const r = 30 + ((i * 61) % 180) + (state.time * 20 % 20);
    ctx.globalAlpha = 0.25 + Math.sin(i + state.time * 2) * 0.2;
    ctx.fillStyle = '#9fe8ff';
    ctx.fillRect(CX + Math.cos(a) * r, CY + Math.sin(a) * r, 2, 2);
  }
  ctx.restore();

  drawTunnel();
  drawEnemies();
  drawBullets();
  drawParticles();
  drawPlayer();

  // scanlines
  ctx.save();
  ctx.globalAlpha = 0.06;
  ctx.fillStyle = '#ffffff';
  for (let y = 0; y < H; y += 4) ctx.fillRect(0, y, W, 1);
  ctx.restore();

  if (state.flashT > 0) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, state.flashT);
    ctx.fillStyle = '#eaffff';
    ctx.font = '800 40px "Baloo 2", sans-serif';
    ctx.textAlign = 'center';
    ctx.shadowColor = '#7cf6d8';
    ctx.shadowBlur = 24;
    ctx.fillText(state.flashText, CX, 96);
    ctx.restore();
  }
}

function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
  last = now;
  update(dt);
  draw();
  raf = requestAnimationFrame(loop);
}

/* ---------- input ---------- */

function bindInput() {
  if (inputBound) return;
  inputBound = true;
  window.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') state.keys.left = true;
    if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') state.keys.right = true;
    if (e.key === ' ' || e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') { e.preventDefault(); state.keys.fire = true; }
  });
  window.addEventListener('keyup', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') state.keys.left = false;
    if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') state.keys.right = false;
    if (e.key === ' ' || e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') state.keys.fire = false;
  });
  const hold = (id, key) => {
    const el = byId(id);
    if (!el) return;
    ['pointerdown', 'touchstart'].forEach(ev => el.addEventListener(ev, (e) => { e.preventDefault(); state.keys[key] = true; }));
    ['pointerup', 'pointercancel', 'pointerleave', 'touchend'].forEach(ev => el.addEventListener(ev, () => { state.keys[key] = false; }));
  };
  hold('pad-left', 'left');
  hold('pad-right', 'right');
  hold('pad-fire', 'fire');
}

function init(diff) {
  cancelAnimationFrame(raf);
  const key = Object.keys(DIFFS).includes(diff) ? diff : 'medium';
  state = {
    diff: key,
    cfg: DIFFS[key],
    status: 'playing',
    wave: 1,
    score: 0,
    lives: 3,
    best: readBest(),
    player: { pos: 0, lean: 0 },
    bullets: [],
    enemies: [],
    spikes: [],
    particles: [],
    lanes: [],
    keys: { left: false, right: false, fire: false },
    cooldown: 0,
    invuln: 0,
    time: 0,
    flashText: '',
    flashT: 0,
    waveClearT: 0
  };
  ctx = byId('canvas').getContext('2d');
  startWave();
  updateStats();
  setMessage('Spin around the rim, aim down a lane and blast the flippers!');
  bindInput();
  last = performance.now();
  raf = requestAnimationFrame(loop);
}

initGameFrame({
  title: 'Tempest',
  emoji: '🌀',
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
