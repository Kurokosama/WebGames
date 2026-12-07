'use strict';

/* ============================================================
   Soccer Rush — top-down striker arcade
   ============================================================ */

const W = 900;
const H = 560;
const BEST_KEY = 'best-soccer';

// Pitch geometry
const FIELD = { x1: 62, x2: 838, y1: 98, y2: 536 };
const GOAL_L = 348;
const GOAL_R = 552;
const GOAL_Y = FIELD.y1;
const NET_Y = 50;
const KEEP_Y = 128;

const PLAYER_SPEED = 258;
const DEF_R = 14;
const PLAYER_R = 15;
const BALL_R = 9;
const KEEPER_BODY_R = 16;

const DIFFS = {
  easy: {
    time: 70, defenders: 1, defSpeed: 116, keeperReach: 30, keeperSpeed: 150, jitter: 0.1,
    label: 'Easy · 70s'
  },
  medium: {
    time: 60, defenders: 2, defSpeed: 156, keeperReach: 38, keeperSpeed: 215, jitter: 0.18,
    label: 'Medium · 60s'
  },
  hard: {
    time: 50, defenders: 3, defSpeed: 196, keeperReach: 46, keeperSpeed: 280, jitter: 0.26,
    label: 'Hard · 50s'
  }
};

let state = null;
let canvasCtx = null;
let uiBound = false;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const len = (x, y) => Math.hypot(x, y);

function formDefenders(cfg) {
  const layout = [
    [450, 268],
    [338, 236],
    [562, 214]
  ];
  return layout.slice(0, cfg.defenders).map(([x, y], i) => ({
    x, y, r: DEF_R, phase: Math.random() * Math.PI * 2, seed: i + 1
  }));
}

function kickoff() {
  state.player.x = 450;
  state.player.y = 470;
  state.player.vx = 0;
  state.player.vy = 0;
  state.ball.x = 450;
  state.ball.y = 446;
  state.ball.vx = 0;
  state.ball.vy = 0;
  state.ball.carried = true;
  state.ball.shot = false;
  state.keeper.x = 450;
  state.keeper.dive = 0;
  state.defenders = formDefenders(state.cfg);
  state.trail = [];
  state.celebrate = 0;
  state.cooldown = 0.4;
  state.recapture = 0;
  state.tackle = 1.6;
}

function init(diff) {
  if (state) {
    if (state.raf) cancelAnimationFrame(state.raf);
    if (state.popTimer) clearTimeout(state.popTimer);
    if (state.goalTimer) clearTimeout(state.goalTimer);
  }
  const key = DIFFS[diff] ? diff : 'easy';
  const cfg = DIFFS[key];
  state = {
    difficulty: key,
    cfg,
    timeLeft: cfg.time,
    goals: 0,
    best: Number(localStorage.getItem(BEST_KEY) || 0),
    status: 'playing',
    player: { x: 450, y: 470, vx: 0, vy: 0, r: PLAYER_R },
    ball: { x: 450, y: 446, vx: 0, vy: 0, shot: false, carried: true },
    defenders: [],
    keeper: { x: 450, y: KEEP_Y, dive: 0, lastSave: 0 },
    keys: Object.create(null),
    pointer: { down: false, x: 450, y: 300, id: null },
    trail: [],
    particles: [],
    msg: '',
    msgTimer: 0,
    celebrate: 0,
    cooldown: 0.4,
    recapture: 0,
    tackle: 0,
    shake: 0,
    raf: 0,
    popTimer: 0,
    goalTimer: 0,
    last: 0,
    kickoffFlash: 0
  };
  state.ctx = canvasCtx;
  kickoff();
  updateHud();
  if (state.best > 0) $('#best').textContent = state.best;
  showRulesHint();
  state.raf = requestAnimationFrame(loop);
}

function showRulesHint() {
  $('#time').classList.remove('low');
}

function updateHud() {
  const t = Math.max(0, state.timeLeft);
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  $('#time').textContent = m + ':' + String(s).padStart(2, '0');
  $('#time').classList.toggle('low', state.timeLeft <= 10 && state.status === 'playing');
  $('#goals').textContent = state.goals;
  $('#best').textContent = state.best || '—';
}

function shoot(aimX) {
  if (!state || state.status !== 'playing') return;
  const { ball, cfg } = state;
  if (!ball.carried || state.cooldown > 0) return;

  let targetX;
  if (typeof aimX === 'number' && isFinite(aimX)) {
    targetX = clamp(aimX, GOAL_L + 14, GOAL_R - 14);
  } else {
    // Auto aim: shoot away from the keeper.
    targetX = state.keeper.x < 450 ? GOAL_R - 26 : GOAL_L + 26;
  }
  targetX += (Math.random() * 2 - 1) * 26 * cfg.jitter;

  const dx = targetX - ball.x;
  const dy = GOAL_Y + 10 - ball.y;
  const d = Math.max(1, len(dx, dy));
  const speed = 830;
  ball.vx = (dx / d) * speed;
  ball.vy = (dy / d) * speed;
  ball.carried = false;
  ball.shot = true;
  state.cooldown = 0.4;
  state.recapture = 0.25;
  kickDust(ball.x, ball.y);
}

function goalScored() {
  state.status = 'celebrate';
  state.goals += 1;
  state.celebrate = 1.6;
  state.shake = 0.45;
  updateHud();
  burstConfetti();
  for (let i = 0; i < 46; i++) {
    state.particles.push({
      x: (GOAL_L + GOAL_R) / 2 + (Math.random() - 0.5) * 180,
      y: GOAL_Y + (Math.random() - 0.5) * 40,
      vx: (Math.random() - 0.5) * 320,
      vy: -Math.random() * 260 - 40,
      g: 420,
      life: 0.8 + Math.random() * 0.7,
      max: 1.5,
      color: pickConfettiColor(),
      size: 3 + Math.random() * 4,
      spin: Math.random() * 8
    });
  }
  const pop = $('#goal-pop');
  pop.classList.remove('show');
  void pop.offsetWidth;
  pop.classList.add('show');
  const stage = $('.soccer-stage');
  stage.classList.remove('shake');
  void stage.offsetWidth;
  stage.classList.add('shake');
  state.goalTimer = setTimeout(() => {
    stage.classList.remove('shake');
    kickoff();
    state.status = 'playing';
    state.last = 0;
  }, 1500);
}

function missedShot() {
  state.ball.shot = false;
  state.ball.y = GOAL_Y + 16;
  state.ball.vy = Math.abs(state.ball.vy) * 0.45 + 120;
  state.ball.vx *= 0.6;
  state.msg = pick(['WIDE!', 'OFF TARGET!', 'JUST WIDE!']);
  state.msgTimer = 0.9;
  state.recapture = 0.5;
}

function savedShot() {
  const k = state.keeper;
  k.dive = 1;
  k.lastSave = performance.now();
  state.ball.shot = false;
  state.ball.vy = Math.abs(state.ball.vy) * 0.55 + 120;
  state.ball.vx = (state.ball.x - k.x) * 4 + (Math.random() - 0.5) * 140;
  state.msg = pick(['SAVED!', 'GREAT SAVE!', 'KEEPER!']);
  state.msgTimer = 1;
  state.shake = 0.24;
  state.recapture = 0.35;
  for (let i = 0; i < 12; i++) {
    state.particles.push({
      x: k.x, y: k.y - 6, vx: (Math.random() - 0.5) * 160, vy: -Math.random() * 120,
      g: 300, life: 0.5, max: 0.5, color: '#d7f7e6', size: 2 + Math.random() * 3, spin: 0
    });
  }
}

function pickConfettiColor() {
  const colors = ['#ffd166', '#06d6a0', '#4cc9f0', '#ff7e67', '#f47ba1', '#ffffff'];
  return colors[Math.floor(Math.random() * colors.length)];
}

function kickDust(x, y) {
  for (let i = 0; i < 7; i++) {
    state.particles.push({
      x, y, vx: (Math.random() - 0.5) * 130, vy: (Math.random() - 0.5) * 130,
      g: 120, life: 0.35, max: 0.35, color: 'rgba(220,255,230,.55)', size: 2 + Math.random() * 3, spin: 0
    });
  }
}

function endGame() {
  state.status = 'over';
  if (state.raf) cancelAnimationFrame(state.raf);
  state.raf = 0;
  const newBest = state.goals > state.best;
  if (newBest) {
    state.best = state.goals;
    localStorage.setItem(BEST_KEY, String(state.best));
  }
  updateHud();
  let title = '🧤 No Goals This Time';
  if (state.goals >= 6) title = '🏆 Golden Boot!';
  else if (state.goals >= 3) title = '🌟 Nice Striking!';
  else if (state.goals >= 1) title = '⚽ Good Effort!';
  const secs = Math.round(state.cfg.time);
  const text = 'You scored ' + state.goals + ' goal' + (state.goals === 1 ? '' : 's') +
    ' in ' + secs + ' seconds.' + (newBest && state.goals > 0 ? ' A new best score!' : '');
  showModal(title, text, 'Play Again', () => init(state.difficulty));
}

function collisionResponse() {
  const p = state.player;
  const b = state.ball;
  // Ball vs side / bottom walls
  if (!b.carried) {
    if (b.x < FIELD.x1 + BALL_R) { b.x = FIELD.x1 + BALL_R; b.vx = Math.abs(b.vx) * 0.6; }
    if (b.x > FIELD.x2 - BALL_R) { b.x = FIELD.x2 - BALL_R; b.vx = -Math.abs(b.vx) * 0.6; }
    if (b.y > FIELD.y2 - BALL_R) { b.y = FIELD.y2 - BALL_R; b.vy = -Math.abs(b.vy) * 0.6; }
  }

  // Tackling defenders
  if (b.carried && state.tackle <= 0) {
    for (const d of state.defenders) {
      if (len(d.x - p.x, d.y - p.y) < d.r + PLAYER_R + 4) {
        b.carried = false;
        b.shot = false;
        const a = Math.atan2(p.y - d.y, p.x - d.x) + (Math.random() - 0.5) * 0.9;
        b.vx = Math.cos(a) * 290;
        b.vy = Math.sin(a) * 290;
        state.tackle = 1.1;
        state.recapture = 0.45;
        state.msg = 'TACKLED!';
        state.msgTimer = 0.9;
        state.shake = 0.2;
        kickDust(b.x, b.y);
        break;
      }
    }
  }
}

function updatePlayer(dt) {
  const p = state.player;
  const keys = state.keys;
  let ax = 0;
  let ay = 0;
  if (keys.arrowleft || keys.a) ax -= 1;
  if (keys.arrowright || keys.d) ax += 1;
  if (keys.arrowup || keys.w) ay -= 1;
  if (keys.arrowdown || keys.s) ay += 1;

  if (state.pointer.down) {
    const dx = state.pointer.x - p.x;
    const dy = state.pointer.y - p.y;
    const d = len(dx, dy);
    if (d > 10) {
      ax += dx / d;
      ay += dy / d;
    }
  }

  const m = len(ax, ay);
  let tx = 0;
  let ty = 0;
  if (m > 0.01) {
    tx = (ax / m) * PLAYER_SPEED;
    ty = (ay / m) * PLAYER_SPEED;
  }
  const smooth = Math.min(1, dt * 14);
  p.vx += (tx - p.vx) * smooth;
  p.vy += (ty - p.vy) * smooth;
  p.x = clamp(p.x + p.vx * dt, FIELD.x1 + PLAYER_R, FIELD.x2 - PLAYER_R);
  p.y = clamp(p.y + p.vy * dt, FIELD.y1 + PLAYER_R + 30, FIELD.y2 - PLAYER_R);

  // Facing + carried ball placement
  const b = state.ball;
  if (b.carried) {
    const speed = len(p.vx, p.vy);
    let fx = 0;
    let fy = -1;
    if (speed > 26) {
      fx = p.vx / speed;
      fy = p.vy / speed;
    }
    b.x = clamp(p.x + fx * 24, FIELD.x1 + BALL_R, FIELD.x2 - BALL_R);
    b.y = clamp(p.y + fy * 24, FIELD.y1 + BALL_R + 30, FIELD.y2 - BALL_R);
    b.vx = 0;
    b.vy = 0;
  }
}

function updateBall(dt) {
  const b = state.ball;
  if (b.carried) return;

  b.x += b.vx * dt;
  b.y += b.vy * dt;

  const drag = b.shot ? 0 : Math.exp(-2.6 * dt);
  if (!b.shot) {
    b.vx *= drag;
    b.vy *= drag;
  }

  if (b.shot) {
    state.trail.push({ x: b.x, y: b.y, life: 0.24 });
    if (b.vy < 0 && b.y - BALL_R <= GOAL_Y) {
      if (b.x > GOAL_L + 10 && b.x < GOAL_R - 10) {
        goalScored();
        return;
      }
      missedShot();
    }
    // Keeper save check
    const k = state.keeper;
    if (b.vy < 0 && b.y < KEEP_Y + 34 && Math.abs(b.x - k.x) < state.cfg.keeperReach + BALL_R) {
      savedShot();
      return;
    }
  }

  // Pick the ball back up
  state.recapture = Math.max(0, state.recapture - dt);
  if (!b.shot && state.recapture <= 0 && state.cooldown <= 0) {
    const d = len(b.x - state.player.x, b.y - state.player.y);
    if (d < PLAYER_R + BALL_R + 8) {
      b.carried = true;
      b.shot = false;
      b.vx = 0;
      b.vy = 0;
    }
  }
}

function updateKeeper(dt) {
  const k = state.keeper;
  const b = state.ball;
  if (k.dive > 0) k.dive = Math.max(0, k.dive - dt * 2.2);

  let target = clamp(b.x, GOAL_L + 26, GOAL_R - 26);
  if (b.shot && b.vy < 0) {
    const crossX = b.x + (b.vx * (KEEP_Y - b.y)) / b.vy;
    target = clamp(crossX, GOAL_L + 16, GOAL_R - 16);
  }
  const speed = k.dive > 0 ? state.cfg.keeperSpeed * 1.2 : state.cfg.keeperSpeed;
  const dx = target - k.x;
  const maxStep = speed * dt;
  k.x = clamp(k.x + clamp(dx, -maxStep, maxStep), GOAL_L + 20, GOAL_R - 20);

  // Gentle idle sway
  if (!b.shot && Math.abs(dx) < 3) k.x += Math.sin(performance.now() / 700) * 8 * dt;
  k.x = clamp(k.x, GOAL_L + 20, GOAL_R - 20);
}

function updateDefenders(dt) {
  const b = state.ball;
  const p = state.player;
  const bx = b.carried ? p.x : b.x;
  const by = b.carried ? p.y : b.y;
  // Defenders hold a goal-side position ~46px in front of the ball, and press
  // only when the striker gets close enough to challenge.
  const gdx = 450 - bx;
  const gdy = GOAL_Y + 14 - by;
  const gd = Math.max(1, len(gdx, gdy));
  state.defenders.forEach((d, i) => {
    const spread = (i - (state.defenders.length - 1) / 2) * 62;
    const close = len(d.x - bx, d.y - by) < 58;
    const holdX = bx + (gdx / gd) * 46 + spread * 0.42;
    const holdY = by + (gdy / gd) * 46;
    const tx = close ? bx + spread * 0.2 : holdX + Math.sin(performance.now() / 1100 + d.phase) * 12;
    const ty = close ? by : holdY + Math.sin(performance.now() / 850 + d.phase) * 16;
    const dx = tx - d.x;
    const dy = ty - d.y;
    const dist = Math.max(1, len(dx, dy));
    const speed = close ? state.cfg.defSpeed : state.cfg.defSpeed * 0.82;
    d.x += (dx / dist) * speed * dt;
    d.y += (dy / dist) * speed * dt;
    d.x = clamp(d.x, FIELD.x1 + DEF_R, FIELD.x2 - DEF_R);
    d.y = clamp(d.y, FIELD.y1 + DEF_R + 20, FIELD.y2 - DEF_R);
  });

  // Keep defenders from stacking
  for (let i = 0; i < state.defenders.length; i++) {
    for (let j = i + 1; j < state.defenders.length; j++) {
      const a = state.defenders[i];
      const c = state.defenders[j];
      const dx = c.x - a.x;
      const dy = c.y - a.y;
      const dist = len(dx, dy);
      if (dist > 0 && dist < 46) {
        const push = (46 - dist) * 0.5;
        a.x -= (dx / dist) * push;
        a.y -= (dy / dist) * push;
        c.x += (dx / dist) * push;
        c.y += (dy / dist) * push;
      }
    }
  }
}

function updateParticles(dt) {
  for (let i = state.particles.length - 1; i >= 0; i--) {
    const pt = state.particles[i];
    pt.life -= dt;
    if (pt.life <= 0) {
      state.particles.splice(i, 1);
      continue;
    }
    pt.vy += pt.g * dt;
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.spin += dt * 6;
  }
  for (let i = state.trail.length - 1; i >= 0; i--) {
    state.trail[i].life -= dt;
    if (state.trail[i].life <= 0) state.trail.splice(i, 1);
  }
}

function update(dt) {
  if (state.status === 'over') return;
  state.cooldown = Math.max(0, state.cooldown - dt);
  state.tackle = Math.max(0, state.tackle - dt);
  state.msgTimer = Math.max(0, state.msgTimer - dt);
  state.shake = Math.max(0, state.shake - dt);
  updateParticles(dt);

  if (state.status === 'celebrate') {
    state.celebrate = Math.max(0, state.celebrate - dt);
    return;
  }

  state.timeLeft -= dt;
  updatePlayer(dt);
  updateBall(dt);
  updateDefenders(dt);
  updateKeeper(dt);
  collisionResponse();
  updateHud();

  if (state.timeLeft <= 0) {
    state.timeLeft = 0;
    endGame();
  }
}

function loop(ts) {
  if (!state || state.status === 'over') return;
  if (!state.last) state.last = ts;
  const dt = Math.min(0.05, Math.max(0, (ts - state.last) / 1000));
  state.last = ts;
  update(dt);
  draw();
  state.raf = requestAnimationFrame(loop);
}

/* ============================================================
   Rendering
   ============================================================ */

function drawStadium() {
  const ctx = state.ctx;
  // Night sky / stand backdrop
  const sky = ctx.createLinearGradient(0, 0, 0, NET_Y);
  sky.addColorStop(0, '#0a1024');
  sky.addColorStop(1, '#16234a');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, NET_Y);

  // Crowd speckles
  const clock = performance.now() / 1000;
  for (let i = 0; i < 190; i++) {
    const x = (i * 61.7) % W;
    const y = 6 + ((i * 37.3) % 38);
    const hue = (i * 53) % 360;
    const tw = 0.45 + 0.35 * Math.sin(clock * 1.8 + i);
    ctx.fillStyle = 'hsla(' + hue + ', 68%, 66%, ' + tw.toFixed(2) + ')';
    ctx.fillRect(x, y, 3.4, 3.4);
  }
  ctx.fillStyle = 'rgba(6, 10, 22, .55)';
  ctx.fillRect(0, NET_Y - 8, W, 8);

  // Floodlight glows
  for (const lx of [90, W - 90]) {
    const g = ctx.createRadialGradient(lx, 20, 4, lx, 20, 220);
    g.addColorStop(0, 'rgba(255, 246, 200, .30)');
    g.addColorStop(0.4, 'rgba(220, 235, 255, .10)');
    g.addColorStop(1, 'rgba(220, 235, 255, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(lx - 220, 0, 440, 320);
  }
}

function drawGoal() {
  const ctx = state.ctx;
  // Net box
  ctx.fillStyle = '#0d1930';
  ctx.fillRect(GOAL_L - 16, NET_Y, GOAL_R - GOAL_L + 32, GOAL_Y - NET_Y);
  ctx.strokeStyle = 'rgba(200, 225, 255, .18)';
  ctx.lineWidth = 1;
  for (let x = GOAL_L - 8; x <= GOAL_R + 8; x += 14) {
    ctx.beginPath();
    ctx.moveTo(x, NET_Y);
    ctx.lineTo(x, GOAL_Y);
    ctx.stroke();
  }
  for (let y = NET_Y + 12; y < GOAL_Y; y += 12) {
    ctx.beginPath();
    ctx.moveTo(GOAL_L - 16, y);
    ctx.lineTo(GOAL_R + 16, y);
    ctx.stroke();
  }
  // Posts + crossbar
  ctx.fillStyle = '#f4f8ff';
  ctx.fillRect(GOAL_L - 10, NET_Y, 10, GOAL_Y - NET_Y + 4);
  ctx.fillRect(GOAL_R, NET_Y, 10, GOAL_Y - NET_Y + 4);
  ctx.fillRect(GOAL_L - 10, NET_Y, GOAL_R - GOAL_L + 20, 9);
  ctx.fillStyle = 'rgba(120, 170, 255, .18)';
  ctx.fillRect(GOAL_L, NET_Y + 9, GOAL_R - GOAL_L, 3);
}

function drawPitch() {
  const ctx = state.ctx;
  const top = GOAL_Y;
  const height = FIELD.y2 - top;

  const grass = ctx.createLinearGradient(0, top, 0, H);
  grass.addColorStop(0, '#2f8b4e');
  grass.addColorStop(0.82, '#1e6a3b');
  grass.addColorStop(1, '#175733');
  ctx.fillStyle = grass;
  ctx.fillRect(0, top, W, H - top);

  const stripes = 9;
  for (let i = 0; i < stripes; i += 2) {
    ctx.fillStyle = 'rgba(255, 255, 255, .045)';
    ctx.fillRect(FIELD.x1, top + (height / stripes) * i, FIELD.x2 - FIELD.x1, height / stripes);
  }

  // Boundary
  ctx.strokeStyle = 'rgba(255, 255, 255, .78)';
  ctx.lineWidth = 3;
  ctx.strokeRect(FIELD.x1, top, FIELD.x2 - FIELD.x1, FIELD.y2 - top);

  // Penalty box + arc + spot
  const boxW = 300;
  const boxH = 132;
  ctx.strokeRect(450 - boxW / 2, top, boxW, boxH);
  ctx.fillStyle = 'rgba(255, 255, 255, .82)';
  ctx.beginPath();
  ctx.arc(450, top + 92, 3.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, .55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(450, top + 92, 58, Math.PI * 0.08, Math.PI * 0.92);
  ctx.stroke();

  // Centre circle hint at the bottom of the crop
  ctx.strokeStyle = 'rgba(255, 255, 255, .28)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(450, FIELD.y2, 96, Math.PI, Math.PI * 2);
  ctx.stroke();
}

function shadow(x, y, r) {
  const ctx = state.ctx;
  ctx.fillStyle = 'rgba(0, 0, 0, .26)';
  ctx.beginPath();
  ctx.ellipse(x, y + r * 0.78, r * 1.05, r * 0.52, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawKeeper() {
  const ctx = state.ctx;
  const k = state.keeper;
  const dive = k.dive;
  const stretch = 1 + dive * 0.5;
  shadow(k.x, k.y, KEEPER_BODY_R);
  ctx.save();
  ctx.translate(k.x, k.y);
  ctx.scale(stretch, 2 - stretch);
  // Body
  ctx.fillStyle = '#ffd23f';
  ctx.beginPath();
  ctx.arc(0, 0, KEEPER_BODY_R, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#8a5a00';
  ctx.lineWidth = 2.4;
  ctx.stroke();
  // Head
  ctx.fillStyle = '#ffe9b0';
  ctx.beginPath();
  ctx.arc(0, -KEEPER_BODY_R + 4, 7.5, 0, Math.PI * 2);
  ctx.fill();
  // Gloves
  ctx.fillStyle = '#fff7e6';
  ctx.beginPath();
  ctx.arc(-KEEPER_BODY_R + 3, -2, 5.2, 0, Math.PI * 2);
  ctx.arc(KEEPER_BODY_R - 3, -2, 5.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawDefenders() {
  const ctx = state.ctx;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const d of state.defenders) {
    shadow(d.x, d.y, d.r);
    ctx.fillStyle = '#e94f4f';
    ctx.beginPath();
    ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#8f1f1f';
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255, 255, 255, .9)';
    ctx.font = '700 11px "Baloo 2", sans-serif';
    ctx.fillText(String(d.seed), d.x, d.y + 0.5);
  }
}

function drawPlayer() {
  const ctx = state.ctx;
  const p = state.player;
  shadow(p.x, p.y, p.r);
  ctx.fillStyle = '#4d9dff';
  ctx.beginPath();
  ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#124a99';
  ctx.lineWidth = 2.6;
  ctx.stroke();
  // Jersey shine + white captain band
  ctx.strokeStyle = 'rgba(255, 255, 255, .85)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(p.x, p.y, p.r - 3.6, -0.7, 0.7);
  ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.font = '700 12px "Baloo 2", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('9', p.x, p.y + 0.5);
}

function drawBall() {
  const ctx = state.ctx;
  const b = state.ball;
  // Trail
  for (const t of state.trail) {
    ctx.fillStyle = 'rgba(255, 255, 255, ' + Math.max(0, t.life * 2.6).toFixed(2) + ')';
    ctx.beginPath();
    ctx.arc(t.x, t.y, BALL_R * (0.4 + t.life), 0, Math.PI * 2);
    ctx.fill();
  }
  shadow(b.x, b.y, BALL_R);
  const g = ctx.createRadialGradient(b.x - 3, b.y - 4, 1, b.x, b.y, BALL_R);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(1, '#d7dde6');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(b.x, b.y, BALL_R, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#9aa4b2';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  // Pentagon markings
  ctx.fillStyle = '#2b3442';
  ctx.beginPath();
  ctx.arc(b.x, b.y, 2.6, 0, Math.PI * 2);
  ctx.fill();
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + b.x * 0.02 + b.y * 0.02;
    ctx.beginPath();
    ctx.arc(b.x + Math.cos(a) * 5.4, b.y + Math.sin(a) * 5.4, 1.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawParticles() {
  const ctx = state.ctx;
  for (const pt of state.particles) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, pt.life / pt.max);
    ctx.translate(pt.x, pt.y);
    ctx.rotate(pt.spin);
    ctx.fillStyle = pt.color;
    ctx.fillRect(-pt.size / 2, -pt.size / 2, pt.size, pt.size);
    ctx.restore();
  }
}

function drawAim() {
  const b = state.ball;
  if (!b.carried || state.status !== 'playing' || state.cooldown > 0) return;
  const ctx = state.ctx;
  ctx.save();
  ctx.setLineDash([7, 8]);
  ctx.strokeStyle = 'rgba(255, 255, 255, .28)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(b.x, b.y);
  ctx.lineTo(b.x, GOAL_Y + 12);
  ctx.stroke();
  ctx.restore();
}

function drawMessage() {
  if (state.msgTimer <= 0) return;
  const ctx = state.ctx;
  const a = Math.min(1, state.msgTimer * 2);
  ctx.save();
  ctx.globalAlpha = a;
  ctx.font = '800 30px "Baloo 2", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(10, 20, 16, .55)';
  const w = ctx.measureText(state.msg).width + 44;
  ctx.beginPath();
  const my = 196;
  const rx = 450 - w / 2;
  if (ctx.roundRect) {
    ctx.roundRect(rx, my - 26, w, 52, 16);
  } else {
    ctx.rect(rx, my - 26, w, 52);
  }
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.fillText(state.msg, 450, my + 1);
  ctx.restore();
}

function drawCountdown() {
  if (state.status !== 'playing') return;
  const ctx = state.ctx;
  if (state.timeLeft > 6) return;
  const a = 0.55 + 0.45 * Math.sin(performance.now() / 130);
  ctx.save();
  ctx.globalAlpha = Math.max(0, a);
  ctx.font = '800 72px "Baloo 2", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fff3b0';
  ctx.strokeStyle = 'rgba(20, 40, 30, .55)';
  ctx.lineWidth = 8;
  ctx.strokeText(Math.ceil(state.timeLeft), 450, 300);
  ctx.fillText(Math.ceil(state.timeLeft), 450, 300);
  ctx.restore();
}

function draw() {
  if (!state || !state.ctx) return;
  const ctx = state.ctx;
  ctx.clearRect(0, 0, W, H);
  drawStadium();
  drawGoal();
  drawPitch();
  drawAim();
  drawDefenders();
  drawKeeper();
  drawPlayer();
  drawBall();
  drawParticles();
  drawMessage();
  drawCountdown();
}

/* ============================================================
   Input + bootstrap
   ============================================================ */

function wireEvents() {
  if (uiBound) return;
  uiBound = true;

  window.addEventListener('keydown', (e) => {
    if (!state) return;
    const key = e.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(e.key === ' ' ? ' ' : e.key.toLowerCase())) {
      e.preventDefault();
    }
    state.keys[e.key.toLowerCase()] = true;
    if (e.key === ' ') shoot();
  });
  window.addEventListener('keyup', (e) => {
    if (!state) return;
    state.keys[e.key.toLowerCase()] = false;
  });

  const canvas = $('#canvas');
  canvas.addEventListener('pointerdown', (e) => {
    if (!state || state.status !== 'playing') return;
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * W;
    const y = ((e.clientY - rect.top) / rect.height) * H;
    if (state.ball.carried && y < 176 && x > 300 && x < 600) {
      shoot(x);
      return;
    }
    state.pointer.down = true;
    state.pointer.id = e.pointerId;
    state.pointer.x = x;
    state.pointer.y = y;
    canvas.setPointerCapture && canvas.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!state || !state.pointer.down) return;
    const rect = canvas.getBoundingClientRect();
    state.pointer.x = ((e.clientX - rect.left) / rect.width) * W;
    state.pointer.y = ((e.clientY - rect.top) / rect.height) * H;
  });
  const stopPointer = () => {
    if (!state) return;
    state.pointer.down = false;
    state.pointer.id = null;
  };
  canvas.addEventListener('pointerup', stopPointer);
  canvas.addEventListener('pointercancel', stopPointer);
  canvas.addEventListener('pointerleave', stopPointer);

  $('#shoot-btn').addEventListener('click', () => shoot());
}

function setupCanvas() {
  const canvas = $('#canvas');
  if (canvas.width !== W) canvas.width = W;
  if (canvas.height !== H) canvas.height = H;
  canvasCtx = canvas.getContext('2d');
  if (state) state.ctx = canvasCtx;
}

window.addEventListener('resize', () => { if (state && state.ctx) draw(); });

initGameFrame({
  title: 'Soccer Rush',
  emoji: '⚽',
  difficulties: [
    { value: 'easy', label: 'Easy · 70s' },
    { value: 'medium', label: 'Medium · 60s' },
    { value: 'hard', label: 'Hard · 50s' }
  ],
  onDifficulty: (d) => init(d),
  onRestart: () => init(state ? state.difficulty : 'easy')
});

wireEvents();
setupCanvas();
init('easy');
