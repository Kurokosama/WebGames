'use strict';

/*
 * Punch-Out!! — a cartoon boxing match for Kids Game Land.
 * Arrow keys / A-D to dodge, ↓/S to block, SPACE/J to punch.
 */

const W = 720;
const H = 500;
const FLOOR = 436;
const PLAYER_BASE_X = 232;
const CPU_BASE_X = 496;
const BEST_KEY = 'best-punch-out';

const DIFFS = {
  easy:   { playerHP: 120, cpuHP: 80,  windup: [0.85, 1.15], gap: [0.95, 1.6], dmg: 8,  speed: 0.55, label: 'Easy' },
  medium: { playerHP: 100, cpuHP: 100, windup: [0.62, 0.9],  gap: [0.75, 1.35], dmg: 12, speed: 0.75, label: 'Medium' },
  hard:   { playerHP: 100, cpuHP: 120, windup: [0.44, 0.66], gap: [0.5, 1.0],  dmg: 16, speed: 1,    label: 'Hard' }
};

const ATTACKS = ['left hook', 'right hook', 'uppercut'];

let state = null;
let canvas = null;
let ctx = null;
let rafId = null;
let lastTime = 0;
let betweenTimer = null;

function rand(a, b) { return a + Math.random() * (b - a); }

function init(diff) {
  if (rafId) cancelAnimationFrame(rafId);
  if (betweenTimer) clearTimeout(betweenTimer);
  const cfg = DIFFS[diff] || DIFFS.medium;

  state = {
    diff: diff in DIFFS ? diff : 'medium',
    cfg: cfg,
    status: 'fight',          // fight | between | won | lost
    time: 0,
    score: 0,
    best: Number(localStorage.getItem(BEST_KEY)) || 0,
    round: 1,
    playerHP: cfg.playerHP,
    playerMaxHP: cfg.playerHP,
    cpuHP: cfg.cpuHP,
    cpuMaxHP: cfg.cpuHP,
    stars: 0,
    shake: 0,
    flash: 0,
    particles: [],
    floats: [],
    player: {
      x: PLAYER_BASE_X,
      offset: 0,
      dodgeDir: 0,
      dodgeTimer: 0,
      blocking: false,
      punchTimer: 0,
      punchCooldown: 0,
      stun: 0,
      flash: 0,
      blink: 0
    },
    cpu: {
      phase: 'idle',
      timer: 1.8,
      windupTime: 0.55,
      attackKind: 0,
      flash: 0,
      stun: 0,
      bob: 0,
      punchGlow: 0
    }
  };

  // Difficulty tweaks: taller fights for later rounds.
  if (state.diff === 'hard') state.playerHP = state.playerMaxHP = 110;

  setMessage('Dodge the wind-up, then punch when he is open!');
  updateStats();
  loop(0);
}

function loop(ts) {
  rafId = requestAnimationFrame(loop);
  const dt = Math.min(0.05, (ts - lastTime) / 1000 || 0);
  lastTime = ts;
  if (!state || state.status === 'won' || state.status === 'lost') { draw(); return; }
  update(dt);
  draw();
}

function setMessage(text) {
  const el = document.getElementById('message');
  if (el) el.textContent = text;
}

function updateStats() {
  if (!state) return;
  const score = document.getElementById('score');
  const round = document.getElementById('round');
  const best = document.getElementById('best');
  if (score) score.textContent = state.score;
  if (round) round.textContent = state.round;
  if (best) best.textContent = state.best > 0 ? state.best : '—';
}

function recordBest() {
  if (state.score > state.best) {
    state.best = state.score;
    localStorage.setItem(BEST_KEY, String(state.best));
  }
  updateStats();
}

function update(dt) {
  state.time += dt;
  state.shake = Math.max(0, state.shake - dt * 2.4);
  state.flash = Math.max(0, state.flash - dt * 2.2);
  state.player.flash = Math.max(0, state.player.flash - dt * 2.8);
  state.player.blink += dt;

  // Player dodge / block / punch timers.
  const p = state.player;
  if (p.dodgeTimer > 0) {
    p.dodgeTimer -= dt;
    p.offset += (p.dodgeDir * 74 - p.offset) * Math.min(1, dt * 14);
    if (p.dodgeTimer <= 0) p.offset = 0;
  } else {
    p.offset += (0 - p.offset) * Math.min(1, dt * 10);
  }
  if (p.punchTimer > 0) p.punchTimer -= dt;
  if (p.punchCooldown > 0) p.punchCooldown -= dt;
  if (p.stun > 0) p.stun -= dt;

  const c = state.cpu;
  c.flash = Math.max(0, c.flash - dt * 3);
  c.stun = Math.max(0, c.stun - dt);
  c.bob += dt * 2.2;
  c.punchGlow = Math.max(0, c.punchGlow - dt * 3);

  if (state.status === 'between') { updateParticles(dt); return; }

  // CPU brain.
  if (c.stun > 0) {
    // stunned: recover a beat
  } else if (c.phase === 'idle') {
    c.timer -= dt;
    if (c.timer <= 0) {
      c.phase = 'windup';
      c.attackKind = Math.floor(rand(0, ATTACKS.length));
      const range = state.cfg.windup;
      c.windupTime = rand(range[0], range[1]);
      c.timer = c.windupTime;
      if (c.attackKind === 2) c.timer += 0.12;
      setMessage('He is winding up — dodge!');
    }
  } else if (c.phase === 'windup') {
    c.timer -= dt;
    if (c.timer <= 0) {
      c.phase = 'attack';
      c.timer = 0.16;
      c.punchGlow = 1;
      resolveCpuPunch();
    }
  } else if (c.phase === 'attack') {
    c.timer -= dt;
    if (c.timer <= 0) {
      c.phase = 'recover';
      c.timer = 0.42 / state.cfg.speed;
    }
  } else if (c.phase === 'recover') {
    c.timer -= dt;
    if (c.timer <= 0) {
      c.phase = 'idle';
      c.timer = rand(state.cfg.gap[0], state.cfg.gap[1]) / state.cfg.speed;
    }
  }

  updateParticles(dt);
  if (state.playerHP <= 0) lose();
}

function resolveCpuPunch() {
  const p = state.player;
  const dodged = p.dodgeTimer > 0;
  const blocked = p.blocking;
  if (dodged) {
    state.stars = Math.min(3, state.stars + 1);
    state.score += 15;
    addFloat(CPU_BASE_X + 84, FLOOR - 168, 'MISS!', '#8ef0c8');
    addBurst(CPU_BASE_X + 60, FLOOR - 150, '#8ef0c8', 10);
    setMessage(state.stars >= 3 ? '⭐ Star punch ready — hit him hard!' : 'Nice dodge!');
    recordBest();
    return;
  }
  let damage = state.cfg.dmg;
  if (blocked) {
    damage = Math.max(2, Math.round(damage * 0.25));
    addFloat(PLAYER_BASE_X, FLOOR - 190, 'BLOCK', '#9ad7ff');
    state.shake = Math.max(state.shake, 0.25);
  } else {
    p.flash = 1;
    p.stun = 0.3;
    state.shake = 0.9;
    state.flash = 0.4;
    addBurst(PLAYER_BASE_X, FLOOR - 140, '#ff8a8a', 16);
    addFloat(PLAYER_BASE_X, FLOOR - 190, '-' + damage, '#ffb3b3');
  }
  state.playerHP = Math.max(0, state.playerHP - damage);
  setMessage(blocked ? 'Blocked — keep your guard up!' : 'Ouch! Watch his gloves!');
}

function dodge(dir) {
  if (!state || state.status !== 'fight') return;
  const p = state.player;
  if (p.stun > 0) return;
  p.dodgeDir = dir;
  p.dodgeTimer = 0.34;
  p.blocking = false;
}

function setBlock(on) {
  if (!state || state.status !== 'fight') return;
  if (on) {
    state.player.blocking = true;
    state.player.dodgeTimer = 0;
    state.player.dodgeDir = 0;
    setMessage('Guard up!');
  } else {
    state.player.blocking = false;
  }
}

function playerPunch() {
  if (!state || state.status !== 'fight') return;
  const p = state.player;
  if (p.stun > 0 || p.punchCooldown > 0) return;
  p.punchTimer = 0.2;
  p.punchCooldown = 0.28;
  p.blocking = false;

  const c = state.cpu;
  let damage = 6;
  let starPunch = false;
  if (state.stars >= 3) {
    damage = 20;
    state.stars = 0;
    starPunch = true;
    addFloat(CPU_BASE_X, FLOOR - 210, 'STAR PUNCH!', '#ffe066');
    state.flash = 0.35;
    state.shake = 1.1;
  } else if (c.phase === 'recover') {
    damage = 12;
  } else if (c.phase === 'windup') {
    damage = 4;
  }
  // Punching straight into a live attack is a bad idea.
  if (c.phase === 'attack') {
    damage = 2;
    state.playerHP = Math.max(0, state.playerHP - 4);
    state.player.flash = 1;
    addFloat(PLAYER_BASE_X, FLOOR - 200, '-4', '#ffb3b3');
  }

  state.cpuHP = Math.max(0, state.cpuHP - damage);
  c.flash = 1;
  c.stun = starPunch ? 0.55 : 0.16;
  state.score += starPunch ? 60 : 10;
  addBurst(CPU_BASE_X - 6, FLOOR - 150, starPunch ? '#ffe066' : '#ffe9b0', starPunch ? 22 : 9);
  addFloat(CPU_BASE_X, FLOOR - 196, '+' + damage, '#fff3c4');
  recordBest();

  if (state.cpuHP <= 0) knockOut();
}

function knockOut() {
  const c = state.cpu;
  c.phase = 'idle';
  c.timer = 999;
  state.score += 100;
  recordBest();
  if (state.round >= 3) {
    state.status = 'won';
    burstConfetti();
    showModal('🥊 K.O.! You Are the Champ!', 'Score ' + state.score + ' · Best ' + state.best + '. Three fights, three knock-outs — legend!');
    setMessage('You beat all three fighters!');
    updateStats();
    return;
  }
  state.status = 'between';
  state.round += 1;
  const nextHP = Math.min(160, state.cpuMaxHP + 15);
  setMessage('K.O.! Round ' + (state.round - 1) + ' won — next fighter steps in…');
  betweenTimer = setTimeout(function () {
    state.playerHP = Math.min(state.playerMaxHP, state.playerHP + 24);
    state.cpuMaxHP = nextHP;
    state.cpuHP = nextHP;
    state.cfg = Object.assign({}, state.cfg, {
      windup: [Math.max(0.34, state.cfg.windup[0] - 0.12), Math.max(0.5, state.cfg.windup[1] - 0.12)],
      gap: [Math.max(0.4, state.cfg.gap[0] - 0.1), Math.max(0.6, state.cfg.gap[1] - 0.1)]
    });
    state.cpu = {
      phase: 'idle', timer: 1.1, windupTime: 0.5, attackKind: 0, flash: 0,
      stun: 0, bob: 0, punchGlow: 0
    };
    state.status = 'fight';
    setMessage('Round ' + state.round + ' — fight!');
    updateStats();
  }, 1500);
}

function lose() {
  if (state.status !== 'fight') return;
  state.status = 'lost';
  recordBest();
  showModal('💥 Knocked Out', 'You scored ' + state.score + ' and reached round ' + state.round + '. Best ' + state.best + '. Jump back in!');
  setMessage('Down goes the challenger…');
  updateStats();
}

function addFloat(x, y, text, color) {
  state.floats.push({ x: x, y: y, text: text, color: color, life: 1.1, max: 1.1 });
}

function addBurst(x, y, color, count) {
  for (let i = 0; i < count; i++) {
    const a = rand(0, Math.PI * 2);
    const s = rand(40, 190);
    state.particles.push({ x: x, y: y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 40, life: rand(0.4, 0.8), max: 0.8, color: color, size: rand(2, 5) });
  }
}

function updateParticles(dt) {
  state.particles = state.particles.filter(function (pt) {
    pt.life -= dt;
    pt.vy += 240 * dt;
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    return pt.life > 0;
  });
  state.floats = state.floats.filter(function (f) {
    f.life -= dt;
    f.y -= 34 * dt;
    return f.life > 0;
  });
}

// ---------------------------------------------------------------------------
// Drawing
// ---------------------------------------------------------------------------

const CROWD = [];
(function buildCrowd() {
  for (let r = 0; r < 5; r++) {
    for (let i = 0; i < 26; i++) {
      CROWD.push({
        x: 70 + i * 24 + (r % 2) * 12,
        y: 74 + r * 17,
        c: ['#3b2a63', '#4a356f', '#2b1d4a', '#5c4380'][ (i + r) % 4]
      });
    }
  }
})();

function draw() {
  if (!ctx || !state) return;
  const sx = state.shake > 0 ? rand(-1, 1) * state.shake * 10 : 0;
  const sy = state.shake > 0 ? rand(-1, 1) * state.shake * 7 : 0;
  ctx.save();
  ctx.clearRect(0, 0, W, H);
  ctx.translate(sx, sy);

  // Arena backdrop.
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#1b1030');
  bg.addColorStop(0.6, '#22143a');
  bg.addColorStop(1, '#100a20');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const spot = ctx.createRadialGradient(W / 2, 210, 40, W / 2, 230, 330);
  spot.addColorStop(0, 'rgba(255, 226, 150, 0.28)');
  spot.addColorStop(1, 'rgba(255, 226, 150, 0)');
  ctx.fillStyle = spot;
  ctx.fillRect(0, 0, W, H);

  // Crowd.
  for (let i = 0; i < CROWD.length; i++) {
    const c = CROWD[i];
    ctx.fillStyle = c.c;
    ctx.beginPath();
    ctx.arc(c.x, c.y + Math.sin(state.time * 2 + i) * 1.4, 5.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Ring ropes + posts.
  ctx.fillStyle = '#0c0716';
  ctx.fillRect(0, 226, W, 10);
  const ropeY = [250, 292, 334];
  for (let i = 0; i < ropeY.length; i++) {
    ctx.strokeStyle = ['#ff7e67', '#f6c453', '#9b7edb'][i];
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(22, ropeY[i]);
    ctx.lineTo(W - 22, ropeY[i]);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(22, ropeY[i] - 2);
    ctx.lineTo(W - 22, ropeY[i] - 2);
    ctx.stroke();
  }
  ctx.fillStyle = '#2a1d44';
  ctx.fillRect(10, 232, 18, 180);
  ctx.fillRect(W - 28, 232, 18, 180);
  ctx.fillStyle = '#3d2b5e';
  ctx.beginPath();
  ctx.arc(19, 232, 13, 0, Math.PI * 2);
  ctx.arc(W - 19, 232, 13, 0, Math.PI * 2);
  ctx.fill();

  // Ring floor.
  const floorGrad = ctx.createLinearGradient(0, FLOOR - 30, 0, H);
  floorGrad.addColorStop(0, '#6b4c86');
  floorGrad.addColorStop(1, '#3a2752');
  ctx.fillStyle = floorGrad;
  ctx.beginPath();
  ctx.moveTo(46, FLOOR - 20);
  ctx.lineTo(W - 46, FLOOR - 20);
  ctx.lineTo(W - 4, H);
  ctx.lineTo(4, H);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 2;
  for (let i = 1; i < 5; i++) {
    ctx.beginPath();
    ctx.moveTo(46 + i * (W - 92) / 5, FLOOR - 20);
    ctx.lineTo(4 + i * (W - 8) / 5, H);
    ctx.stroke();
  }

  // Boxers.
  drawCpu();
  drawPlayer();

  // Star meter just above the player's head.
  const starY = FLOOR - 252;
  for (let i = 0; i < 3; i++) {
    const filled = i < state.stars;
    ctx.font = (filled ? '800 26px' : '26px') + ' "Baloo 2", sans-serif';
    ctx.fillStyle = filled ? '#ffe066' : 'rgba(255,255,255,0.22)';
    if (filled) {
      ctx.shadowColor = 'rgba(255, 224, 102, 0.8)';
      ctx.shadowBlur = 12;
    }
    ctx.fillText('★', PLAYER_BASE_X - 34 + i * 26, starY);
    ctx.shadowBlur = 0;
  }
  if (state.stars >= 3) {
    ctx.font = '800 13px "Baloo 2", sans-serif';
    ctx.fillStyle = '#ffe066';
    ctx.textAlign = 'center';
    ctx.fillText('STAR PUNCH READY', PLAYER_BASE_X, starY - 26);
    ctx.textAlign = 'left';
  }

  // HP bars.
  drawHPBar(28, 26, 236, 'YOU', state.playerHP / state.playerMaxHP, ['#6ee7b7', '#2fbf8f']);
  drawHPBar(W - 264, 26, 236, 'DYNAMITE', state.cpuHP / Math.max(1, state.cpuMaxHP), ['#ff9e7e', '#e85f4a']);
  ctx.font = '800 22px "Baloo 2", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffe9b0';
  ctx.fillText('ROUND ' + state.round, W / 2, 44);
  ctx.textAlign = 'left';
  ctx.font = '700 14px "Baloo 2", sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.fillText('Score ' + state.score, W / 2 - 44, 66);

  // Particles + floats.
  for (let i = 0; i < state.particles.length; i++) {
    const pt = state.particles[i];
    ctx.globalAlpha = Math.max(0, pt.life / pt.max);
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.font = '800 24px "Baloo 2", sans-serif';
  ctx.textAlign = 'center';
  for (let i = 0; i < state.floats.length; i++) {
    const f = state.floats[i];
    ctx.globalAlpha = Math.max(0, f.life / f.max);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;
  ctx.textAlign = 'left';

  // Hit flash.
  if (state.flash > 0) {
    ctx.fillStyle = 'rgba(255, 120, 120, ' + (state.flash * 0.4) + ')';
    ctx.fillRect(0, 0, W, H);
  }
  ctx.restore();
}

function drawHPBar(x, y, w, label, ratio, colors) {
  ratio = Math.max(0, Math.min(1, ratio));
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(x, y, w, 18, 9) : ctx.rect(x, y, w, 18);
  ctx.fill();
  const grad = ctx.createLinearGradient(x, 0, x + w, 0);
  grad.addColorStop(0, colors[0]);
  grad.addColorStop(1, colors[1]);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(x + 2, y + 2, Math.max(0, (w - 4) * ratio), 14, 7) : ctx.rect(x + 2, y + 2, Math.max(0, (w - 4) * ratio), 14);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.3)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(x, y, w, 18, 9) : ctx.rect(x, y, w, 18);
  ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.font = '800 12px "Baloo 2", sans-serif';
  ctx.fillText(label, x + 2, y - 5);
}

function drawPlayer() {
  const p = state.player;
  const punching = p.punchTimer > 0;
  const x = PLAYER_BASE_X + p.offset + (punching ? 30 : 0);
  const bob = Math.sin(state.time * 6) * 2;
  const blink = p.blink % 3.2 < 0.12;
  const stunned = p.stun > 0;

  ctx.save();
  ctx.globalAlpha = stunned && Math.floor(state.time * 20) % 2 === 0 ? 0.72 : 1;

  drawBoxer({
    x: x,
    y: FLOOR + bob,
    facing: 1,
    skin: '#f3c39b',
    shirt: '#3aa6a0',
    shorts: '#ff7e67',
    glove: '#ff5757',
    gloveX: punching ? x + 118 : x + 40,
    gloveY: punching ? FLOOR - 150 : (p.blocking ? FLOOR - 168 : FLOOR - 144),
    gloveR: punching ? 27 : 23,
    hurt: p.flash > 0,
    block: p.blocking,
    blink: blink,
    band: '#2f8f89'
  });
  ctx.restore();
}

function drawCpu() {
  const c = state.cpu;
  const bob = Math.sin(state.time * 5 + 1) * 2.4;
  const windup = c.phase === 'windup';
  const attacking = c.phase === 'attack';
  const stunned = c.stun > 0;
  const hurt = c.flash > 0;
  const x = CPU_BASE_X + (attacking ? -46 : 0) + (windup ? -6 : 0);

  let gloveX = x - 40;
  let gloveY = FLOOR - 142;
  if (windup) {
    gloveX = x - 8;
    gloveY = FLOOR - 168 + Math.sin(state.time * 22) * 2;
  }
  if (attacking) {
    gloveX = x - 154;
    gloveY = FLOOR - 138;
  }

  ctx.save();
  ctx.globalAlpha = stunned && Math.floor(state.time * 16) % 2 === 0 ? 0.7 : 1;
  if (windup) {
    ctx.shadowColor = 'rgba(255, 80, 80, 0.65)';
    ctx.shadowBlur = 24;
  }
  drawBoxer({
    x: x,
    y: FLOOR + bob,
    facing: -1,
    skin: '#d9a06d',
    shirt: '#7a4bd4',
    shorts: '#2b1d4a',
    glove: '#e84a4a',
    gloveX: gloveX,
    gloveY: gloveY,
    gloveR: attacking ? 30 : 25,
    hurt: hurt,
    blink: false,
    champ: true,
    band: '#3b2a63'
  });
  ctx.restore();
}

function drawBoxer(b) {
  const x = b.x;
  const y = b.y;
  const skin = b.hurt ? '#ffb3b3' : b.skin;

  // Legs (shorts + thick skin legs + socks).
  ctx.fillStyle = b.shorts;
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(x - 24, y - 76, 20, 34, 8) : ctx.rect(x - 24, y - 76, 20, 34);
  ctx.roundRect ? ctx.roundRect(x + 4, y - 76, 20, 34, 8) : ctx.rect(x + 4, y - 76, 20, 34);
  ctx.fill();
  ctx.fillStyle = skin;
  ctx.strokeStyle = skin;
  ctx.lineWidth = 15;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - 14, y - 48);
  ctx.lineTo(x - 14, y - 18);
  ctx.moveTo(x + 14, y - 48);
  ctx.lineTo(x + 14, y - 18);
  ctx.stroke();
  ctx.fillStyle = '#f7f2e8';
  ctx.fillRect(x - 23, y - 24, 18, 9);
  ctx.fillRect(x + 5, y - 24, 18, 9);
  ctx.lineCap = 'butt';
  // Boots.
  ctx.fillStyle = '#f6f2ff';
  ctx.beginPath();
  ctx.ellipse(x - 16, y - 4, 16, 8, 0, 0, Math.PI * 2);
  ctx.ellipse(x + 16, y - 4, 16, 8, 0, 0, Math.PI * 2);
  ctx.fill();

  // Shorts.
  ctx.fillStyle = b.shorts;
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(x - 30, y - 106, 60, 36, 10) : ctx.rect(x - 30, y - 106, 60, 36);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.fillRect(x - 30, y - 88, 60, 4);

  // Torso.
  ctx.fillStyle = skin;
  ctx.beginPath();
  ctx.ellipse(x, y - 138, 40, 52, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.07)';
  ctx.beginPath();
  ctx.ellipse(x + (b.facing > 0 ? 12 : -12), y - 138, 26, 52, 0, 0, Math.PI * 2);
  ctx.fill();

  // Shoulders + arms reaching to the gloves.
  const shade = b.hurt ? '#e08a8a' : (b.skin === '#d9a06d' ? '#b07d4a' : '#cf9a66');
  const shoulderX = x + (b.facing > 0 ? 30 : -30);
  ctx.strokeStyle = shade;
  ctx.lineWidth = 17;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(shoulderX, y - 162);
  ctx.lineTo(b.gloveX, b.gloveY);
  ctx.stroke();
  ctx.fillStyle = skin;
  ctx.beginPath();
  ctx.arc(shoulderX, y - 162, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineCap = 'butt';
  if (b.champ) {
    ctx.strokeStyle = 'rgba(0,0,0,0.12)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x, y - 150, 26, 0.2, Math.PI - 0.2);
    ctx.stroke();
  }

  // Head.
  ctx.fillStyle = skin;
  ctx.beginPath();
  ctx.arc(x, y - 210, 28, 0, Math.PI * 2);
  ctx.fill();
  // Hair.
  ctx.fillStyle = b.champ ? '#30203f' : '#3b2a26';
  ctx.beginPath();
  ctx.arc(x, y - 222, 29, Math.PI * 1.05, Math.PI * 1.95);
  ctx.fill();
  // Headband.
  if (b.band) {
    ctx.fillStyle = b.band;
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(x - 25, y - 224, 50, 8, 4) : ctx.rect(x - 25, y - 224, 50, 8);
    ctx.fill();
  }
  // Face.
  if (!b.blink) {
    ctx.fillStyle = '#2b1d2f';
    ctx.beginPath();
    ctx.arc(x - 10, y - 212, 3.4, 0, Math.PI * 2);
    ctx.arc(x + 10, y - 212, 3.4, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.strokeStyle = '#2b1d2f';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(x - 13, y - 212); ctx.lineTo(x - 6, y - 212);
    ctx.moveTo(x + 6, y - 212); ctx.lineTo(x + 13, y - 212);
    ctx.stroke();
  }
  ctx.strokeStyle = '#8a4a3a';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(x, y - 200, 8, 0.15, Math.PI - 0.15);
  ctx.stroke();

  // Champ's gold star on the shorts.
  if (b.champ) {
    ctx.fillStyle = '#ffe066';
    ctx.font = '800 16px "Baloo 2", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('★', x, y - 88);
    ctx.textAlign = 'left';
  }

  // Glove.
  ctx.fillStyle = b.glove;
  ctx.beginPath();
  ctx.arc(b.gloveX, b.gloveY, b.gloveR, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.18)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(b.gloveX, b.gloveY, b.gloveR, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.beginPath();
  ctx.arc(b.gloveX - b.gloveR * 0.3, b.gloveY - b.gloveR * 0.3, b.gloveR * 0.3, 0, Math.PI * 2);
  ctx.fill();
}

// ---------------------------------------------------------------------------
// Input + setup
// ---------------------------------------------------------------------------

function bindPads() {
  function hold(id, on, off) {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('pointerdown', function (e) { e.preventDefault(); on(); });
    el.addEventListener('pointerup', function (e) { e.preventDefault(); off && off(); });
    el.addEventListener('pointercancel', function () { off && off(); });
    el.addEventListener('pointerleave', function () { off && off(); });
  }
  hold('pad-left', function () { dodge(-1); });
  hold('pad-right', function () { dodge(1); });
  hold('pad-block', function () { setBlock(true); }, function () { setBlock(false); });
  const punch = document.getElementById('pad-punch');
  if (punch) punch.addEventListener('pointerdown', function (e) { e.preventDefault(); playerPunch(); });

  document.addEventListener('keydown', function (e) {
    if (['ArrowLeft', 'ArrowRight', 'ArrowDown', ' ', 'Spacebar'].indexOf(e.key) >= 0) e.preventDefault();
    if (e.repeat) return;
    const k = e.key;
    if (k === 'ArrowLeft' || k === 'a' || k === 'A') dodge(-1);
    else if (k === 'ArrowRight' || k === 'd' || k === 'D') dodge(1);
    else if (k === 'ArrowDown' || k === 's' || k === 'S') setBlock(true);
    else if (k === ' ' || k === 'Spacebar' || k === 'j' || k === 'J') playerPunch();
  });
  document.addEventListener('keyup', function (e) {
    if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') setBlock(false);
  });
}

function setupCanvas() {
  canvas = document.getElementById('canvas');
  if (!canvas) return;
  ctx = canvas.getContext('2d');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  canvas.style.width = '100%';
  canvas.style.height = 'auto';
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

initGameFrame({
  title: 'Punch-Out!!',
  emoji: '🥊',
  difficulties: [
    { value: 'easy', label: 'Easy' },
    { value: 'medium', label: 'Medium' },
    { value: 'hard', label: 'Hard' }
  ],
  onDifficulty: function (d) { init(d); },
  onRestart: function () { init(state ? state.diff : 'medium'); }
});

setupCanvas();
bindPads();
init('medium');

// Expose a couple of helpers for the test harness.
window.__punchOut = {
  state: function () { return state; },
  dodge: dodge,
  setBlock: setBlock,
  punch: playerPunch,
  active: function () { return document.activeElement; }
};
