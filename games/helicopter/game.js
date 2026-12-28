'use strict';

/* Copter Cave — hold to lift the helicopter through a scrolling cave. */

const VIEW_W = 720;
const VIEW_H = 480;
const BEST_KEY = 'best-helicopter';
const HELI_X = 150;
const HELI_R = 12;

const DIFFS = {
  easy: { gravity: 520, lift: 1000, speed: 150, gap: 168, minGap: 120, coinGap: [280, 460] },
  medium: { gravity: 600, lift: 1160, speed: 185, gap: 146, minGap: 102, coinGap: [300, 470] },
  hard: { gravity: 680, lift: 1320, speed: 215, gap: 126, minGap: 92, coinGap: [320, 500] }
};

let state = null;
let els = null;
let ctx = null;
let rafId = 0;
let lastTime = 0;
let liftHeld = false;

// Hold-to-lift made visible: the button and the hint line both report the
// current state, so a quick tap and a sustained hold are distinguishable (QA R4-10).
let liftStartAt = 0;
function setLift(on) {
  liftHeld = !!on;
  if (on) liftStartAt = Date.now();
  if (els && els.lift) {
    els.lift.classList.toggle('held', !!on);
    els.lift.textContent = on ? '🚀 Lifting… (let go to fall)' : '🚀 Hold to Lift';
  }
  if (els && els.hint) {
    const heldFor = Date.now() - liftStartAt;
    els.hint.textContent = on
      ? 'LIFTING — keep holding to climb.'
      : heldFor < 150
        ? 'TAP — a quick press is not enough: press and KEEP holding to climb.'
        : 'RELEASED — falling. Hold to climb again.';
  }
}

function init(diff) {
  const cfg = DIFFS[diff] || DIFFS.medium;
  cancelAnimationFrame(rafId);

  state = {
    diff: diff in DIFFS ? diff : 'medium',
    cfg: cfg,
    time: 0,
    distance: 0,
    speed: cfg.speed,
    hearts: 3,
    best: Number(localStorage.getItem(BEST_KEY)) || 0,
    status: 'playing',
    paused: false,
    invuln: 1.2,
    shake: 0,
    flash: 0,
    heli: { y: VIEW_H * 0.5, vy: 0, rotor: 0, tilt: 0 },
    started: false,
    coins: [],
    nextCoin: 420,
    particles: [],
    stars: makeStars(),
    frame: 0,
    lastDistance: 0
  };

  const startBounds = caveBounds(HELI_X);
  state.heli.y = (startBounds.top + startBounds.bottom) / 2;

  buildStage();
  updateStats();
  setMessage('Hold to lift — fly through the cave!');
  initGameFrame({
    title: '🚁 Copter Cave',
    difficulty: [
      { value: 'easy', label: 'Easy', default: true },
      { value: 'medium', label: 'Medium' },
      { value: 'hard', label: 'Hard' }
    ],
    onRestart: function () { init(state.diff); },
    onDifficulty: function (d) { init(d); }
  });

  lastTime = 0;
  rafId = requestAnimationFrame(loop);
}

function makeStars() {
  const stars = [];
  for (let i = 0; i < 46; i++) {
    stars.push({
      x: Math.random() * VIEW_W,
      y: Math.random() * VIEW_H,
      r: Math.random() * 1.6 + 0.5,
      a: Math.random() * 0.5 + 0.25,
      speed: Math.random() * 8 + 3
    });
  }
  return stars;
}

function buildStage() {
  const stage = document.querySelector('.helicopter-stage');
  const canvas = document.getElementById('canvas');
  if (!stage || !canvas) return;

  els = {
    stage: stage,
    canvas: canvas,
    message: document.getElementById('message'),
    distance: document.getElementById('distance'),
    hearts: document.getElementById('hearts'),
    best: document.getElementById('best'),
    lift: document.getElementById('lift-btn'),
    hint: document.getElementById('lift-hint')
  };

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = VIEW_W * dpr;
  canvas.height = VIEW_H * dpr;
  canvas.style.aspectRatio = VIEW_W + ' / ' + VIEW_H;
  ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  if (els.lift) {
    const down = function (e) {
      e.preventDefault();
      setLift(true);
    };
    const up = function (e) {
      e.preventDefault();
      setLift(false);
    };
    els.lift.addEventListener('pointerdown', down);
    els.lift.addEventListener('pointerup', up);
    els.lift.addEventListener('pointercancel', up);
    els.lift.addEventListener('pointerleave', up);
  }

  canvas.addEventListener('pointerdown', function (e) {
    e.preventDefault();
    setLift(true);
  });
  canvas.addEventListener('pointerup', function () { setLift(false); });
  canvas.addEventListener('pointercancel', function () { setLift(false); });
  canvas.addEventListener('pointerleave', function () { setLift(false); });

  window.removeEventListener('keydown', onKeyDown);
  window.removeEventListener('keyup', onKeyUp);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
}

function onKeyDown(e) {
  if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
    e.preventDefault();
    setLift(true);
  }
}

function onKeyUp(e) {
  if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
    e.preventDefault();
    setLift(false);
  }
}

function loop(timestamp) {
  if (!state) return;
  if (!lastTime) lastTime = timestamp;
  const dt = Math.min(0.045, (timestamp - lastTime) / 1000);
  lastTime = timestamp;
  update(dt);
  draw();
  rafId = requestAnimationFrame(loop);
}

function caveCenter(worldX) {
  return VIEW_H * 0.5 +
    46 * Math.sin(worldX * 0.004) +
    22 * Math.sin(worldX * 0.009 + 1.7) +
    8 * Math.sin(worldX * 0.019 + 0.6);
}

function caveHalfGap(worldX) {
  const shrink = Math.min(38, state.distance * 0.006);
  const base = Math.max(state.cfg.minGap, state.cfg.gap - shrink) * 0.5;
  const ripple = 1 + 0.1 * Math.sin(worldX * 0.021 + 0.6);
  return base * ripple;
}

function caveBounds(worldX) {
  const center = caveCenter(worldX);
  const half = caveHalfGap(worldX);
  return {
    top: Math.max(26, center - half),
    bottom: Math.min(VIEW_H - 22, center + half)
  };
}

function update(dt) {
  if (!state || state.status !== 'playing') return;

  state.time += dt;
  state.heli.rotor += dt * 26;

  // The copter hovers until the player takes control for the first time.
  if (!state.started) {
    spawnCoins(state.distance);
    if (liftHeld) {
      state.started = true;
      state.invuln = 0.7;
      setMessage('Airborne — steady… steady…');
    }
    updateStats();
    return;
  }
  state.frame += 1;
  state.invuln = Math.max(0, state.invuln - dt);
  state.shake = Math.max(0, state.shake - dt * 2.4);
  state.flash = Math.max(0, state.flash - dt * 2.2);

  state.speed = state.cfg.speed + Math.min(120, state.distance * 0.045);
  state.distance += state.speed * dt;
  const worldX = state.distance + HELI_X;

  const heli = state.heli;
  heli.vy += (state.cfg.gravity - (liftHeld ? state.cfg.lift : 0)) * dt;
  heli.vy = Math.max(-260, Math.min(260, heli.vy));
  heli.y += heli.vy * dt;
  heli.y = Math.max(18, Math.min(VIEW_H - 16, heli.y));

  // While invulnerable, nudge the copter back inside the cave so the grace
  // period never strands it inside solid rock when it expires.
  if (state.invuln > 0) {
    const graceBounds = caveBounds(state.distance + HELI_X);
    const minY = graceBounds.top + HELI_R + 2;
    const maxY = graceBounds.bottom - HELI_R - 2;
    if (minY <= maxY) {
      heli.y = Math.max(minY, Math.min(maxY, heli.y));
      if (heli.y <= minY && heli.vy < 0) heli.vy = 0;
      if (heli.y >= maxY && heli.vy > 0) heli.vy = 0;
    }
  }
  heli.tilt += ((heli.vy * 0.0006) - heli.tilt) * Math.min(1, dt * 6);

  if (heli.y < 22 || heli.y > VIEW_H - 18) {
    crash('The ceiling!');
    return;
  }

  const bounds = caveBounds(worldX);
  if (heli.y - HELI_R < bounds.top || heli.y + HELI_R > bounds.bottom) {
    crash('Rock wall!');
    return;
  }

  spawnCoins(worldX);
  updateCoins(worldX);
  updateParticles(dt);
  updateStats();
}

function spawnCoins(worldX) {
  while (state.nextCoin < state.distance + VIEW_W + 300) {
    const x = state.nextCoin;
    const bounds = caveBounds(x + 180);
    state.coins.push({
      x: x,
      y: (bounds.top + bounds.bottom) / 2 + (Math.random() - 0.5) * 30,
      taken: false,
      spin: Math.random() * Math.PI * 2
    });
    const gap = state.cfg.coinGap;
    state.nextCoin += gap[0] + Math.random() * (gap[1] - gap[0]);
  }

  while (state.coins.length && state.coins[0].x < state.distance - 200) state.coins.shift();
}

function updateCoins(worldX) {
  for (let i = 0; i < state.coins.length; i++) {
    const coin = state.coins[i];
    coin.spin += 0.08;
    if (coin.taken) continue;
    if (Math.abs(coin.x - worldX) < 26 && Math.abs(coin.y - state.heli.y) < 28) {
      coin.taken = true;
      state.distance += 5;
      addBurst(coin.x - state.distance, coin.y, '#ffe066', 10);
      setMessage('+5 m — shiny coin!');
    }
  }
}

function crash(reason) {
  if (state.status !== 'playing' || state.invuln > 0) return;
  state.hearts -= 1;
  state.shake = 1;
  state.flash = 0.55;
  addBurst(HELI_X, state.heli.y, '#ff8a8a', 18);
  state.invuln = 1.8;

  if (state.hearts <= 0) {
    gameOver(reason);
    return;
  }

  setMessage(reason + ' Two more? Keep going!');
  state.heli.y = caveCenter(state.distance + HELI_X);
  state.heli.vy = 0;
  updateStats();
}

function gameOver(reason) {
  state.status = 'over';
  cancelAnimationFrame(rafId);
  const metres = Math.floor(state.distance / 10);
  if (metres > state.best) {
    state.best = metres;
    localStorage.setItem(BEST_KEY, String(state.best));
  }
  updateStats();
  setMessage('Crash! You flew ' + metres + ' m.');
  showModal('💥 Copter Down!', reason + ' You flew ' + metres + ' metres. Best ' + state.best + ' m. Try again!', 'Play Again', function () {
    init(state.diff);
  });
}

function addBurst(x, y, color, count) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = Math.random() * 130 + 30;
    state.particles.push({
      x: x,
      y: y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life: 0.5 + Math.random() * 0.4,
      maxLife: 0.9,
      color: color,
      size: 2 + Math.random() * 3
    });
  }
}

function updateParticles(dt) {
  for (let i = state.particles.length - 1; i >= 0; i--) {
    const p = state.particles[i];
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 180 * dt;
    if (p.life <= 0) state.particles.splice(i, 1);
  }
}

function updateStats() {
  if (!els) return;
  const metres = Math.floor(state.distance / 10);
  if (els.distance) els.distance.textContent = metres + ' m';
  if (els.hearts) els.hearts.textContent = String(Math.max(0, state.hearts));
  if (els.best) els.best.textContent = state.best > 0 ? state.best + ' m' : '—';
}

function setMessage(text) {
  if (els && els.message) els.message.textContent = text;
}

function draw() {
  if (!ctx || !state) return;
  const shakeX = state.shake > 0 ? (Math.random() - 0.5) * state.shake * 10 : 0;
  const shakeY = state.shake > 0 ? (Math.random() - 0.5) * state.shake * 10 : 0;

  ctx.save();
  ctx.translate(shakeX, shakeY);

  drawBackground();
  drawCave();
  drawCoins();
  drawHeli();
  drawParticles();

  if (state.flash > 0) {
    ctx.fillStyle = 'rgba(255, 120, 120, ' + (state.flash * 0.4) + ')';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }

  ctx.restore();
}

function drawBackground() {
  const grad = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  grad.addColorStop(0, '#0d1830');
  grad.addColorStop(0.55, '#142544');
  grad.addColorStop(1, '#0a1220');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  const glow = ctx.createRadialGradient(VIEW_W * 0.62, VIEW_H * 0.4, 20, VIEW_W * 0.62, VIEW_H * 0.4, 340);
  glow.addColorStop(0, 'rgba(80, 150, 220, 0.18)');
  glow.addColorStop(1, 'rgba(80, 150, 220, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  for (let i = 0; i < state.stars.length; i++) {
    const star = state.stars[i];
    const x = ((star.x - state.distance * 0.08) % VIEW_W + VIEW_W) % VIEW_W;
    ctx.globalAlpha = star.a;
    ctx.fillStyle = '#cfe6ff';
    ctx.beginPath();
    ctx.arc(x, star.y, star.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawCave() {
  const step = 8;
  const tops = [];
  const bottoms = [];
  for (let sx = 0; sx <= VIEW_W + step; sx += step) {
    const worldX = state.distance + sx;
    const bounds = caveBounds(worldX);
    tops.push({ x: sx, y: bounds.top });
    bottoms.push({ x: sx, y: bounds.bottom });
  }

  // Ceiling rock.
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, tops[0].y);
  for (let i = 1; i < tops.length; i++) ctx.lineTo(tops[i].x, tops[i].y);
  ctx.lineTo(VIEW_W, 0);
  ctx.closePath();
  const topGrad = ctx.createLinearGradient(0, 0, 0, 220);
  topGrad.addColorStop(0, '#05090f');
  topGrad.addColorStop(0.7, '#101c30');
  topGrad.addColorStop(1, '#17263c');
  ctx.fillStyle = topGrad;
  ctx.fill();

  // Floor rock.
  ctx.beginPath();
  ctx.moveTo(0, VIEW_H);
  ctx.lineTo(0, bottoms[0].y);
  for (let i = 1; i < bottoms.length; i++) ctx.lineTo(bottoms[i].x, bottoms[i].y);
  ctx.lineTo(VIEW_W, VIEW_H);
  ctx.closePath();
  const bottomGrad = ctx.createLinearGradient(0, VIEW_H, 0, VIEW_H - 220);
  bottomGrad.addColorStop(0, '#04080e');
  bottomGrad.addColorStop(0.55, '#0e1a2b');
  bottomGrad.addColorStop(1, '#152338');
  ctx.fillStyle = bottomGrad;
  ctx.fill();

  // Glowing edge lines.
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(124, 196, 255, 0.4)';
  ctx.shadowColor = 'rgba(124, 196, 255, 0.55)';
  ctx.shadowBlur = 12;
  ctx.beginPath();
  ctx.moveTo(tops[0].x, tops[0].y);
  for (let i = 1; i < tops.length; i++) ctx.lineTo(tops[i].x, tops[i].y);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(bottoms[0].x, bottoms[0].y);
  for (let i = 1; i < bottoms.length; i++) ctx.lineTo(bottoms[i].x, bottoms[i].y);
  ctx.stroke();
  ctx.shadowBlur = 0;

  // Decorative rock teeth on the edges.
  ctx.fillStyle = 'rgba(32, 54, 84, 0.9)';
  for (let sx = 0; sx < VIEW_W; sx += 46) {
    const worldX = state.distance + sx;
    const bounds = caveBounds(worldX);
    if ((Math.floor(worldX / 46)) % 3 === 0) {
      ctx.beginPath();
      ctx.moveTo(sx - 8, bounds.top);
      ctx.lineTo(sx + 8, bounds.top);
      ctx.lineTo(sx, bounds.top + 16);
      ctx.closePath();
      ctx.fill();
    }
    if ((Math.floor(worldX / 46)) % 4 === 1) {
      ctx.beginPath();
      ctx.moveTo(sx - 9, bounds.bottom);
      ctx.lineTo(sx + 9, bounds.bottom);
      ctx.lineTo(sx, bounds.bottom - 15);
      ctx.closePath();
      ctx.fill();
    }
  }
}

function drawCoins() {
  for (let i = 0; i < state.coins.length; i++) {
    const coin = state.coins[i];
    if (coin.taken) continue;
    const x = coin.x - state.distance;
    if (x < -40 || x > VIEW_W + 40) continue;
    const wobble = Math.sin(state.time * 3.2 + i * 1.7) * 0.5 + 0.6;
    ctx.save();
    ctx.translate(x, coin.y);
    ctx.scale(wobble, 1);
    ctx.shadowColor = 'rgba(255, 224, 102, 0.9)';
    ctx.shadowBlur = 14;
    ctx.fillStyle = '#ffd75e';
    ctx.beginPath();
    ctx.arc(0, 0, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#c9931e';
    ctx.beginPath();
    ctx.arc(0, 0, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffe89a';
    ctx.font = '800 10px "Baloo 2", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('★', 0, 0.5);
    ctx.restore();
  }
}

function drawHeli() {
  const heli = state.heli;
  const x = HELI_X;
  const y = heli.y;
  const blink = state.invuln > 0 && Math.floor(state.time * 12) % 2 === 0 ? 0.45 : 1;

  // Exhaust puffs.
  if (state.status === 'playing') {
    if (Math.random() < 0.5) {
      state.particles.push({
        x: x - 34,
        y: y + 8,
        vx: -60 - Math.random() * 50,
        vy: (Math.random() - 0.5) * 30,
        life: 0.35,
        maxLife: 0.35,
        color: 'rgba(180, 210, 240, 0.5)',
        size: 2 + Math.random() * 3
      });
    }
  }

  ctx.save();
  ctx.globalAlpha = blink;
  ctx.translate(x, y + Math.sin(state.time * 3) * 2);
  ctx.rotate(heli.tilt);

  // Skids.
  ctx.strokeStyle = '#9fb4c8';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-24, 15);
  ctx.lineTo(24, 15);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-18, 9);
  ctx.lineTo(-18, 15);
  ctx.moveTo(16, 9);
  ctx.lineTo(16, 15);
  ctx.stroke();

  // Tail boom.
  ctx.fillStyle = '#2f8fb8';
  ctx.beginPath();
  ctx.moveTo(10, -2);
  ctx.lineTo(52, -6);
  ctx.lineTo(52, 2);
  ctx.lineTo(12, 7);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#1f6f92';
  ctx.beginPath();
  ctx.moveTo(52, -6);
  ctx.lineTo(60, -12);
  ctx.lineTo(60, 6);
  ctx.lineTo(52, 2);
  ctx.closePath();
  ctx.fill();

  // Body.
  const bodyGrad = ctx.createLinearGradient(0, -20, 0, 18);
  bodyGrad.addColorStop(0, '#8fe3ff');
  bodyGrad.addColorStop(0.5, '#3aa8d8');
  bodyGrad.addColorStop(1, '#1f6f92');
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.ellipse(0, 2, 30, 17, 0, 0, Math.PI * 2);
  ctx.fill();

  // Cockpit window.
  ctx.fillStyle = 'rgba(220, 246, 255, 0.9)';
  ctx.beginPath();
  ctx.ellipse(10, -3, 12, 9, -0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
  ctx.beginPath();
  ctx.ellipse(14, -6, 5, 3, -0.2, 0, Math.PI * 2);
  ctx.fill();

  // Nose light.
  ctx.fillStyle = '#ffd75e';
  ctx.beginPath();
  ctx.arc(-29, 5, 3, 0, Math.PI * 2);
  ctx.fill();

  // Rotor mast + spinning blades.
  ctx.strokeStyle = '#25404f';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, -14);
  ctx.lineTo(0, -22);
  ctx.stroke();
  const spin = Math.abs(Math.cos(state.time * 34));
  ctx.strokeStyle = 'rgba(220, 240, 255, 0.85)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-40 * (0.35 + spin), -22);
  ctx.lineTo(40 * (0.35 + spin), -22);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(160, 200, 230, 0.4)';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(0, -22, 6, 0, Math.PI * 2);
  ctx.stroke();

  // Tail rotor.
  const tailSpin = Math.abs(Math.cos(state.time * 40));
  ctx.strokeStyle = 'rgba(220, 240, 255, 0.8)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(58, -14 * tailSpin);
  ctx.lineTo(58, 14 * tailSpin);
  ctx.stroke();

  ctx.restore();
}

function drawParticles() {
  for (let i = 0; i < state.particles.length; i++) {
    const p = state.particles[i];
    const alpha = Math.max(0, p.life / p.maxLife);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

init('easy');
