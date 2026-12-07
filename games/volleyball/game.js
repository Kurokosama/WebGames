'use strict';

/*
 * Volleyball — beach rally against a rival.
 * Move under the ball and jump to bump it over the net. First to 7 wins the set.
 */

var W = 680, H = 480;
var BEST_KEY = 'best-volleyball';
var GROUND = 404;
var NET_X = 340, NET_TOP = 296, NET_HALF = 9;
var BALL_R = 13;
var WIN_SCORE = 7;

var DIFFS = {
  easy:   { cpuSpeed: 118, cpuJump: 320, react: 0.42, label: 'Easy' },
  medium: { cpuSpeed: 168, cpuJump: 360, react: 0.24, label: 'Medium' },
  hard:   { cpuSpeed: 214, cpuJump: 400, react: 0.1,  label: 'Hard' }
};

var state = null;
var keysBound = false;
var padsBound = false;
var rafId = 0;
var lastTime = 0;
var flashT = 0;
var flashText = '';
var flashColor = '#ffd166';

/* ---------- helpers ---------- */
function byId(id) { return document.getElementById(id); }
function rnd(a, b) { return a + Math.floor(Math.random() * (b - a + 1)); }

function readBest() {
  try {
    var v = parseInt(localStorage.getItem(BEST_KEY), 10);
    return isNaN(v) ? 0 : v;
  } catch (e) { return 0; }
}

function saveBest(value) {
  try {
    if (value > readBest()) localStorage.setItem(BEST_KEY, String(value));
  } catch (e) { /* ignore */ }
}

function updateStats() {
  var sc = byId('score'); if (sc) sc.textContent = String(state.points.player);
  var cp = byId('cpu'); if (cp) cp.textContent = String(state.points.cpu);
  var be = byId('best'); if (be) be.textContent = String(Math.max(state.bestRally, readBest()));
}

function setMessage(text) {
  var el = byId('message');
  if (el) el.textContent = text;
}

function flash(text, color) {
  flashText = text;
  flashColor = color || '#ffd166';
  flashT = 1.1;
}

function makePlayer(side) {
  return {
    side: side,
    x: side === 'left' ? 220 : 460,
    y: 0,
    vy: 0,
    jumpOffset: 0,
    onGround: true,
    hitCool: 0,
    face: side === 'left' ? 1 : -1
  };
}

/* ---------- match setup ---------- */
function init(diff) {
  if (rafId) cancelAnimationFrame(rafId);
  clearTimeout(state && state.resetTimer);
  var cfg = DIFFS[diff] || DIFFS.medium;
  state = {
    diff: diff in DIFFS ? diff : 'medium',
    cfg: cfg,
    points: { player: 0, cpu: 0 },
    bestRally: readBest(),
    rally: 0,
    hits: 0,
    phase: 'serve',
    timer: 0.9,
    server: 'player',
    player: makePlayer('left'),
    cpu: makePlayer('right'),
    ball: { x: 220, y: 220, vx: 0, vy: 0, spin: 0 },
    particles: [],
    clouds: [],
    keys: { left: false, right: false, jump: false },
    time: 0,
    status: 'playing',
    cpuReact: cfg.react
  };
  for (var i = 0; i < 4; i++) {
    state.clouds.push({ x: rnd(0, W), y: rnd(30, 120), scale: 0.7 + Math.random() * 0.6, speed: 5 + Math.random() * 5 });
  }
  bindKeys();
  bindPads();
  updateStats();
  setMessage('Move under the ball, jump to bump it over the net! First to 7 points wins.');
  flash('READY?', '#7cf6d8');
  lastTime = 0;
  rafId = requestAnimationFrame(loop);
}

function serve(server) {
  state.phase = 'serve';
  state.timer = 0.85;
  state.server = server;
  var side = server === 'player' ? 1 : -1;
  state.ball.x = server === 'player' ? 210 : 470;
  state.ball.y = 200;
  state.ball.vx = side * 70;
  state.ball.vy = 0;
  state.rally = 0;
  state.hits = 0;
  state.player.x = 220;
  state.cpu.x = 460;
  state.player.jumpOffset = 0;
  state.cpu.jumpOffset = 0;
  state.player.vy = 0;
  state.cpu.vy = 0;
  state.player.onGround = true;
  state.cpu.onGround = true;
}

/* ---------- game events ---------- */
function hitBall(player) {
  if (player.hitCool > 0) return;
  var ball = state.ball;
  var dx = ball.x - player.x;
  var dir = player.side === 'left' ? 1 : -1;
  var power = 470 + Math.min(120, state.hits * 25);
  ball.vx = dx * 7.5 + dir * 150;
  ball.vy = -power;
  ball.spin = dx * 0.5;
  player.hitCool = 0.18;
  state.hits += 1;
  state.rally = Math.max(state.rally, state.hits);
  addBurst(ball.x, ball.y, '#fff2c4', 8);
  setMessage(player.side === 'left' ? 'Bump! ' + state.hits + (state.hits === 1 ? ' touch' : ' touches') + ' this rally.' : 'The rival returns it…');
}

function point(side) {
  if (state.phase === 'over') return;
  state.points[side] += 1;
  updateStats();
  flash(side === 'player' ? 'POINT!' : 'RIVAL POINT', side === 'player' ? '#7cf6d8' : '#ff9f9f');
  addBurst(state.ball.x, Math.min(H - 20, state.ball.y), side === 'player' ? '#7cf6d8' : '#ff9f9f', 16);
  if (state.rally > state.bestRally) {
    state.bestRally = state.rally;
    saveBest(state.bestRally);
    setMessage('New best rally: ' + state.bestRally + ' touches!');
  }
  state.phase = 'point';
  state.timer = 1.1;
  clearTimeout(state.resetTimer);
  state.resetTimer = setTimeout(function () {
    if (state.points.player >= WIN_SCORE || state.points.cpu >= WIN_SCORE) {
      finishSet();
    } else {
      serve(side);
    }
  }, 1100);
}

function finishSet() {
  if (state.phase === 'over') return;
  state.phase = 'over';
  state.status = 'over';
  saveBest(state.bestRally);
  var playerWon = state.points.player >= WIN_SCORE;
  flash(playerWon ? 'SET WON!' : 'RIVAL WINS', playerWon ? '#ffd166' : '#ff9f9f');
  if (playerWon) burstConfetti(30);
  showModal(playerWon ? '🏐 Set Won!' : '🏐 Set Lost', 'You ' + state.points.player + ' — ' + state.points.cpu + ' rival. Best rally: ' + state.bestRally + ' touches. ' + (playerWon ? 'Nice serving!' : 'Rematch time!'), 'Play Again', function () {
    init(state.diff);
  });
}

/* ---------- particles ---------- */
function addBurst(x, y, color, count) {
  for (var i = 0; i < count; i++) {
    var angle = Math.random() * Math.PI * 2;
    var speed = 40 + Math.random() * 150;
    state.particles.push({
      x: x, y: y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 40,
      life: 0.3 + Math.random() * 0.4,
      max: 0.7,
      color: color,
      size: 2 + Math.random() * 3
    });
  }
}

function updateParticles(dt) {
  state.particles.forEach(function (pt) {
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.vy += 320 * dt;
    pt.life -= dt;
  });
  state.particles = state.particles.filter(function (pt) { return pt.life > 0; });
}

/* ---------- physics ---------- */
function sideOf(x) {
  return x < NET_X ? 'left' : 'right';
}

function updatePlayer(player, dt, input) {
  var speed = player.side === 'left' ? 330 : state.cfg.cpuSpeed;
  var dir = 0;
  if (input < 0) dir = -1;
  else if (input > 0) dir = 1;
  player.x += dir * speed * dt;
  var minX = player.side === 'left' ? 40 : NET_X + 64;
  var maxX = player.side === 'left' ? NET_X - 64 : W - 40;
  player.x = Math.max(minX, Math.min(maxX, player.x));

  if (player.jumpOffset > 0 || player.vy > 0) {
    player.jumpOffset += player.vy * dt;
    player.vy -= 900 * dt;
    if (player.jumpOffset <= 0) {
      player.jumpOffset = 0;
      player.vy = 0;
      player.onGround = true;
    } else {
      player.onGround = false;
    }
  }
  if (player.hitCool > 0) player.hitCool -= dt;
}

function updateBall(dt) {
  var ball = state.ball;
  ball.vy += 880 * dt;
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  ball.spin += ball.vx * dt * 0.01;

  if (ball.x < BALL_R + 8) { ball.x = BALL_R + 8; ball.vx = Math.abs(ball.vx) * 0.55; }
  if (ball.x > W - BALL_R - 8) { ball.x = W - BALL_R - 8; ball.vx = -Math.abs(ball.vx) * 0.55; }

  /* net collision — only when the ball is below the tape */
  if (ball.y > NET_TOP && Math.abs(ball.x - NET_X) < NET_HALF + BALL_R) {
    if (ball.x < NET_X) { ball.x = NET_X - NET_HALF - BALL_R; ball.vx = -Math.abs(ball.vx) * 0.72; }
    else { ball.x = NET_X + NET_HALF + BALL_R; ball.vx = Math.abs(ball.vx) * 0.72; }
    ball.vy *= 0.5;
    addBurst(ball.x, ball.y, '#ffffff', 6);
  }

  /* sand */
  if (ball.y > GROUND - BALL_R) {
    ball.y = GROUND - BALL_R;
    if (Math.abs(ball.vy) < 90) {
      ball.vy = 0;
      ball.vx *= 0.6;
      state.phase = 'dead';
      point(sideOf(ball.x) === 'left' ? 'cpu' : 'player');
    } else {
      ball.vy = -Math.abs(ball.vy) * 0.62;
      ball.vx *= 0.88;
      addBurst(ball.x, GROUND, '#e8d8a8', 8);
    }
  }
}

function cpuBrain(dt) {
  var cpu = state.cpu;
  var ball = state.ball;
  if (state.phase === 'dead' || state.phase === 'point' || state.phase === 'over') return;
  var target = ball.x;
  if (ball.vx > 0) target = ball.x + ball.vx * 0.35;
  target = Math.max(NET_X + 64, Math.min(W - 50, target));
  var input = 0;
  if (Math.abs(cpu.x - target) > 14) input = cpu.x < target ? 1 : -1;
  updatePlayer(cpu, dt, input);
  if (cpu.hitCool > 0) return;
  if (sideOf(ball.x) === 'right' && ball.vy > 0 && ball.y > 300 && Math.abs(ball.x - cpu.x) < 120) {
    if (cpu.onGround && Math.abs(ball.x - cpu.x) < 78 && Math.random() < state.cfg.react + 0.45) {
      cpu.vy = state.cfg.cpuJump;
      cpu.onGround = false;
      cpu.jumpOffset = 0.01;
    }
  }
}

function tryHit(player) {
  if (state.phase === 'dead' || state.phase === 'point' || state.phase === 'over') return;
  if (player.hitCool > 0) return;
  var ball = state.ball;
  var py = GROUND - player.jumpOffset - 26;
  var dist = Math.hypot(ball.x - player.x, ball.y - py);
  if (dist < 46 + BALL_R) hitBall(player);
}

/* ---------- update ---------- */
function update(dt) {
  if (state.status === 'over') { updateParticles(dt); flashT = Math.max(0, flashT - dt); return; }
  state.time += dt;
  if (flashT > 0) flashT -= dt;

  state.clouds.forEach(function (cloud) {
    cloud.x -= cloud.speed * dt;
    if (cloud.x < -120) { cloud.x = W + 60; cloud.y = rnd(30, 120); }
  });

  var input = (state.keys.left ? -1 : 0) + (state.keys.right ? 1 : 0);
  updatePlayer(state.player, dt, input);

  if (state.phase === 'point' || state.phase === 'dead') {
    state.timer -= dt;
    updateBall(dt);
    tryHit(state.player);
    tryHit(state.cpu);
    updateParticles(dt);
    return;
  }

  if (state.phase === 'serve') {
    state.timer -= dt;
    updatePlayer(state.cpu, dt, 0);
    if (state.timer <= 0) {
      state.phase = 'rally';
      state.ball.vx = (state.server === 'player' ? 1 : -1) * 120;
      state.ball.vy = 0;
      setMessage('Rally! First to 7 points.');
    }
    updateParticles(dt);
    return;
  }

  cpuBrain(dt);
  updateBall(dt);
  tryHit(state.player);
  tryHit(state.cpu);
  updateParticles(dt);
}

/* ---------- drawing ---------- */
function drawSky(ctx) {
  var g = ctx.createLinearGradient(0, 0, 0, GROUND);
  g.addColorStop(0, '#bfe9fb');
  g.addColorStop(0.55, '#e2f4fd');
  g.addColorStop(1, '#f8f1dd');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, GROUND);

  ctx.fillStyle = '#ffe08a';
  ctx.beginPath();
  ctx.arc(96, 78, 28, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(126, 200, 240, 0.6)';
  ctx.fillRect(0, 250, W, 30);

  state.clouds.forEach(function (cloud) {
    ctx.save();
    ctx.translate(cloud.x, cloud.y);
    ctx.scale(cloud.scale, cloud.scale);
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    ctx.arc(0, 0, 20, 0, Math.PI * 2);
    ctx.arc(24, 4, 15, 0, Math.PI * 2);
    ctx.arc(-22, 5, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });
}

function drawCourt(ctx) {
  var g = ctx.createLinearGradient(0, GROUND, 0, H);
  g.addColorStop(0, '#f4e3b2');
  g.addColorStop(1, '#e2c887');
  ctx.fillStyle = g;
  ctx.fillRect(0, GROUND, W, H - GROUND);
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  for (var x = 12; x < W; x += 46) {
    ctx.fillRect(x, GROUND + 14 + ((x * 7) % 24), 3, 3);
    ctx.fillRect(x + 22, GROUND + 34 + ((x * 3) % 22), 2, 2);
  }
  ctx.strokeStyle = 'rgba(120,94,44,0.35)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, GROUND + 26);
  ctx.lineTo(W, GROUND + 26);
  ctx.stroke();
}

function drawNet(ctx) {
  ctx.fillStyle = '#8a6b4a';
  ctx.fillRect(NET_X - 3, NET_TOP, 6, GROUND - NET_TOP + 8);
  ctx.fillStyle = '#c7a870';
  ctx.fillRect(NET_X - 7, NET_TOP - 6, 14, 8);
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 1.6;
  for (var y = NET_TOP + 4; y < GROUND; y += 8) {
    ctx.beginPath();
    ctx.moveTo(NET_X - NET_HALF, y);
    ctx.lineTo(NET_X + NET_HALF, y);
    ctx.stroke();
  }
  for (var x = NET_X - NET_HALF; x <= NET_X + NET_HALF; x += 6) {
    ctx.beginPath();
    ctx.moveTo(x, NET_TOP);
    ctx.lineTo(x, GROUND);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(NET_X - NET_HALF - 4, NET_TOP);
  ctx.lineTo(NET_X + NET_HALF + 4, NET_TOP);
  ctx.stroke();
}

function drawPlayer(ctx, player) {
  var color = player.side === 'left' ? '#2e8f86' : '#e05d4f';
  var x = player.x;
  var groundY = GROUND - player.jumpOffset;
  var y = groundY;
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.2)';
  ctx.beginPath();
  ctx.ellipse(x, GROUND + 2, 24, 6, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#3b2f23';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(x - 6, y - 26);
  ctx.lineTo(x - 10, y);
  ctx.moveTo(x + 6, y - 26);
  ctx.lineTo(x + 10, y);
  ctx.stroke();

  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(x - 13, y - 62, 26, 38, 10);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillRect(x - 13, y - 46, 26, 5);

  ctx.fillStyle = '#f5c9a0';
  ctx.beginPath();
  ctx.arc(x, y - 74, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = player.side === 'left' ? '#ffcf4d' : '#402a70';
  ctx.beginPath();
  ctx.arc(x, y - 77, 11, Math.PI, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(x - 9, y - 77, 18, 3);

  ctx.strokeStyle = '#f5c9a0';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(x - 10, y - 58);
  ctx.lineTo(x - 23, y - 48);
  ctx.moveTo(x + 10, y - 58);
  ctx.lineTo(x + 23, y - 48);
  ctx.stroke();
  ctx.restore();
}

function drawBall(ctx) {
  var ball = state.ball;
  ctx.save();
  ctx.translate(ball.x, ball.y);
  ctx.rotate(ball.spin);
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.beginPath();
  ctx.ellipse(0, 20, 10, 3, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fffdf5';
  ctx.beginPath();
  ctx.arc(0, 0, BALL_R, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#4a90c4';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(0, 0, BALL_R - 1, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = '#ffd166';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(0, 0, BALL_R * 0.72, Math.PI * 0.15, Math.PI * 0.95);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, BALL_R * 0.72, Math.PI * 1.15, Math.PI * 1.95);
  ctx.stroke();
  ctx.restore();
}

function draw(ctx) {
  drawSky(ctx);
  drawCourt(ctx);
  drawNet(ctx);
  drawPlayer(ctx, state.player);
  drawPlayer(ctx, state.cpu);
  drawBall(ctx);

  state.particles.forEach(function (pt) {
    ctx.globalAlpha = Math.max(0, pt.life / pt.max);
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.globalAlpha = 1;

  ctx.fillStyle = 'rgba(255,255,255,0.82)';
  ctx.beginPath();
  ctx.roundRect(W / 2 - 116, 12, 232, state.phase === 'rally' ? 56 : 34, 14);
  ctx.fill();
  ctx.fillStyle = '#33505e';
  ctx.font = '800 15px "Baloo 2", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('YOU  ' + state.points.player + ' — ' + state.points.cpu + '  RIVAL', W / 2, 34);
  if (state.phase === 'rally') {
    ctx.fillStyle = '#2e8f86';
    ctx.font = '800 13px "Baloo 2", sans-serif';
    ctx.fillText('RALLY · ' + state.hits + ' touches', W / 2, 56);
  }

  if (flashT > 0) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, flashT * 1.7);
    ctx.font = '800 40px "Baloo 2", "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = flashColor;
    ctx.shadowBlur = 16;
    ctx.fillStyle = '#fff8e6';
    ctx.fillText(flashText, W / 2, 170);
    ctx.restore();
  }
}

/* ---------- loop ---------- */
function loop(timestamp) {
  rafId = requestAnimationFrame(loop);
  if (!lastTime) lastTime = timestamp;
  var dt = Math.min(0.05, (timestamp - lastTime) / 1000);
  lastTime = timestamp;
  if (!state) return;
  var canvas = byId('canvas');
  if (!canvas) return;
  update(dt);
  draw(canvas.getContext('2d'));
}

/* ---------- input ---------- */
function jump() {
  if (state.player.onGround) {
    state.player.onGround = false;
    state.player.vy = 375;
    state.player.jumpOffset = 0.01;
  }
}

function bindKeys() {
  if (keysBound) return;
  keysBound = true;
  window.addEventListener('keydown', function (event) {
    var k = event.key;
    if (k === 'ArrowLeft' || k === 'a' || k === 'A') { state.keys.left = true; event.preventDefault(); }
    else if (k === 'ArrowRight' || k === 'd' || k === 'D') { state.keys.right = true; event.preventDefault(); }
    else if (k === ' ' || k === 'Spacebar' || k === 'ArrowUp' || k === 'w' || k === 'W') { jump(); event.preventDefault(); }
  });
  window.addEventListener('keyup', function (event) {
    var k = event.key;
    if (k === 'ArrowLeft' || k === 'a' || k === 'A') state.keys.left = false;
    if (k === 'ArrowRight' || k === 'd' || k === 'D') state.keys.right = false;
  });
}

function bindPad(id, action) {
  var el = byId(id);
  if (!el) return;
  el.addEventListener('pointerdown', function (event) {
    event.preventDefault();
    action(true);
  });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (type) {
    el.addEventListener(type, function () { action(false); });
  });
}

function bindPads() {
  if (padsBound) return;
  padsBound = true;
  bindPad('pad-left', function (active) { state.keys.left = active; });
  bindPad('pad-right', function (active) { state.keys.right = active; });
  var jumpBtn = byId('pad-jump');
  if (jumpBtn) jumpBtn.addEventListener('pointerdown', function (event) { event.preventDefault(); jump(); });
}

initGameFrame({
  title: 'Volleyball',
  emoji: '🏐',
  difficulties: [
    { value: 'easy', label: 'Easy' },
    { value: 'medium', label: 'Medium' },
    { value: 'hard', label: 'Hard' }
  ],
  defaultDifficulty: 'medium',
  onDifficulty: function (value) { init(value); },
  onRestart: function () { init(state ? state.diff : 'medium'); }
});

init('medium');
