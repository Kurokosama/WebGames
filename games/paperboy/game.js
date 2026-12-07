'use strict';

/*
 * Paperboy — side-scrolling delivery run.
 * Pedal down the street, throw papers at every house, and dodge bins and potholes.
 */

var W = 700, H = 500;
var BEST_KEY = 'best-paperboy';
var PLAYER_X = 160;
var ROAD_TOP = 352, ROAD_BOTTOM = 462;
var BIKE_Y = 412;
var PAPER_GRAVITY = 460;
var THROW_COOLDOWN = 0.34;

var DIFFS = {
  easy:   { speed: 82,  hazardEvery: 520, required: 5, label: 'Easy · 5 houses' },
  medium: { speed: 102, hazardEvery: 430, required: 6, label: 'Medium · 6 houses' },
  hard:   { speed: 124, hazardEvery: 340, required: 7, label: 'Hard · 7 houses' }
};

var HOUSE_COLORS = ['#f4a261', '#e9c46a', '#8ecae6', '#b7e4c7', '#f6bd60', '#d5a6bd', '#ffb4a2', '#a3c4f3'];
var ROUTE_HOUSES = 8;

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
  var sc = byId('score'); if (sc) sc.textContent = String(state.score);
  var de = byId('delivered'); if (de) de.textContent = state.delivered + '/' + state.homes.length;
  var li = byId('lives'); if (li) li.textContent = String(state.lives);
  var be = byId('best'); if (be) be.textContent = String(Math.max(state.score, readBest()));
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

/* ---------- route setup ---------- */
function buildRoute(level) {
  var cfg = state.cfg;
  state.homes = [];
  state.obstacles = [];
  state.papers = [];
  state.particles = [];
  state.clouds = [];
  state.scroll = 0;
  state.delivered = 0;
  state.streak = 0;
  state.invuln = 0;
  state.crashT = 0;
  state.boosting = false;
  state.braking = false;
  state.throwTimer = 0;
  state.throws = 0;
  state.speedPenalty = 0;
  state.status = 'playing';
  state.routeDoneAt = 0;

  var count = ROUTE_HOUSES;
  for (var i = 0; i < count; i++) {
    state.homes.push({
      worldX: 520 + i * 360 + rnd(-30, 30),
      w: 132,
      color: HOUSE_COLORS[i % HOUSE_COLORS.length],
      delivered: false,
      missed: false,
      windowLit: rnd(0, 1) === 1
    });
  }
  state.routeEnd = state.homes[state.homes.length - 1].worldX + 620;

  for (var c = 0; c < 4; c++) {
    state.clouds.push({ x: rnd(0, W), y: rnd(30, 150), scale: 0.6 + Math.random() * 0.7, speed: 6 + Math.random() * 8 });
  }

  for (var h = 0; h < 4; h++) {
    state.obstacles.push(makeObstacle(state.scroll + W + 240 + h * cfg.hazardEvery * 0.8));
  }
  updateStats();
  setMessage('Deliver to the houses with papers — press Space or 📰 to throw!');
  flash('ROUTE ' + state.level, '#7cf6d8');
}

function makeObstacle(worldX) {
  var types = ['bin', 'cone', 'pothole'];
  var type = types[rnd(0, types.length - 1)];
  var y = type === 'pothole' ? rnd(392, 440) : rnd(378, 446);
  return { worldX: worldX, y: y, type: type, hit: false };
}

/* ---------- throwing ---------- */
function throwPaper() {
  if (state.status !== 'playing' || state.throwTimer > 0 || state.crashT > 0) return;
  state.throwTimer = THROW_COOLDOWN;
  state.throws += 1;
  state.papers.push({
    x: PLAYER_X + 34,
    y: BIKE_Y - 46,
    vx: 320 + speedNow(),
    vy: -205,
    spin: rnd(-6, 6),
    angle: 0,
    dead: false
  });
  addBurst(PLAYER_X + 40, BIKE_Y - 42, '#fff6e0', 4);
  setMessage('Paper away! Aim at the door or mailbox.');
}

function speedNow() {
  var lift = 0;
  if (state.boosting) lift += 55;
  if (state.braking) lift -= 48;
  return Math.max(40, state.cfg.speed + lift - state.speedPenalty);
}

function landPaper(paper) {
  paper.dead = true;
}

function checkThrowHits(paper) {
  if (paper.dead) return;
  state.homes.forEach(function (home) {
    if (home.delivered) return;
    var x = home.worldX - state.scroll;
    if (paper.x > x + 10 && paper.x < x + home.w + 24 && paper.y > 250 && paper.y < 352) {
      home.delivered = true;
      state.delivered += 1;
      state.streak += 1;
      var points = 100 + Math.min(5, state.streak - 1) * 20;
      var mailbox = Math.abs(paper.x - (x + home.w - 6)) < 34;
      if (mailbox) points += 20;
      state.score += points;
      saveBest(state.score);
      updateStats();
      addBurst(paper.x, paper.y, mailbox ? '#ffd166' : '#fff6e0', mailbox ? 14 : 9);
      flash(mailbox ? 'MAILBOX! +' + points : '+' + points, mailbox ? '#ffd166' : '#7cf6d8');
      setMessage(mailbox ? 'Right in the mailbox! +' + points + ' points.' : 'Delivered! +' + points + ' points.');
      landPaper(paper);
    }
  });
}

/* ---------- damage ---------- */
function crash(obstacle) {
  if (state.invuln > 0 || state.status !== 'playing') return;
  obstacle.hit = true;
  state.lives -= 1;
  state.crashT = 1.1;
  state.speedPenalty = 30;
  state.streak = 0;
  updateStats();
  flash('CRASH!', '#ff7e67');
  addBurst(PLAYER_X + 8, BIKE_Y - 6, '#ffd6a5', 16);
  setMessage(state.lives > 0 ? 'Ouch! Steer around the bins and potholes.' : 'That was the last wheel — route over!');
  if (state.lives <= 0) {
    finishRoute(false);
  } else {
    state.invuln = 1.9;
  }
}

function finishRoute(success) {
  if (state.status !== 'playing') return;
  state.status = 'over';
  saveBest(state.score);
  updateStats();
  var bonus = success ? 150 + state.delivered * 40 : 0;
  state.score += bonus;
  saveBest(state.score);
  updateStats();
  flash(success ? 'ROUTE COMPLETE!' : 'ROUTE OVER', success ? '#ffd166' : '#ff7e67');
  clearTimeout(state.modalTimer);
  state.modalTimer = setTimeout(function () {
    if (success) {
      burstConfetti(30);
      showModal('📰 Route Complete!', 'You delivered ' + state.delivered + ' of ' + state.homes.length + ' houses and scored ' + state.score + ' points!', 'Next Route', function () {
        state.level += 1;
        buildRoute(state.level);
      });
    } else {
      showModal('🗑️ Route Over!', 'You delivered ' + state.delivered + ' of ' + state.homes.length + ' houses. Best: ' + readBest() + ' points.', 'Try Again', function () {
        init(state.diff);
      });
    }
  }, 700);
}

/* ---------- update ---------- */
function update(dt) {
  if (state.status !== 'playing') {
    updateParticles(dt);
    flashT = Math.max(0, flashT - dt);
    return;
  }
  if (state.throwTimer > 0) state.throwTimer -= dt;
  if (state.invuln > 0) state.invuln -= dt;
  if (state.crashT > 0) state.crashT -= dt;
  if (flashT > 0) flashT -= dt;
  if (state.speedPenalty > 0) state.speedPenalty = Math.max(0, state.speedPenalty - dt * 14);

  var speed = speedNow();
  state.scroll += speed * dt;

  state.homes.forEach(function (home) {
    if (!home.delivered && !home.missed && home.worldX - state.scroll < PLAYER_X - 190) {
      home.missed = true;
      state.streak = 0;
      flash('MISSED!', '#ff9f9f');
      setMessage('Missed that house — keep pedalling and aim for the next one!');
    }
  });

  state.obstacles.forEach(function (obstacle) {
    if (obstacle.hit) return;
    var sx = obstacle.worldX - state.scroll;
    if (sx < PLAYER_X - 30) return;
    if (Math.abs(sx - (PLAYER_X + 6)) < 24 && Math.abs(obstacle.y - BIKE_Y) < 30) {
      crash(obstacle);
    }
  });

  state.papers.forEach(function (paper) {
    paper.vy += PAPER_GRAVITY * dt;
    paper.x += paper.vx * dt;
    paper.y += paper.vy * dt;
    paper.angle += paper.spin * dt;
    checkThrowHits(paper);
    if (paper.dead || paper.y > H + 20 || paper.x > W + 40) landPaper(paper);
    else if (paper.y > 352 && paper.x > 0) landPaper(paper);
  });
  state.papers = state.papers.filter(function (paper) { return !paper.dead; });

  if (state.scroll > state.routeEnd && state.status === 'playing') {
    var success = state.delivered >= state.cfg.required;
    finishRoute(success);
  }

  state.clouds.forEach(function (cloud) {
    cloud.x -= cloud.speed * dt;
    if (cloud.x < -120) { cloud.x = W + 60; cloud.y = rnd(30, 150); }
  });
  updateParticles(dt);
  updateStats();
}

/* ---------- particles ---------- */
function addBurst(x, y, color, count) {
  for (var i = 0; i < count; i++) {
    var angle = Math.random() * Math.PI * 2;
    var speed = 40 + Math.random() * 140;
    state.particles.push({
      x: x, y: y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 60,
      life: 0.3 + Math.random() * 0.5,
      max: 0.8,
      color: color,
      size: 2 + Math.random() * 3
    });
  }
}

function updateParticles(dt) {
  state.particles.forEach(function (pt) {
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.vy += 300 * dt;
    pt.life -= dt;
  });
  state.particles = state.particles.filter(function (pt) { return pt.life > 0; });
}

/* ---------- drawing ---------- */
function drawSky(ctx) {
  var g = ctx.createLinearGradient(0, 0, 0, ROAD_TOP);
  g.addColorStop(0, '#a8dcf5');
  g.addColorStop(0.65, '#d3ecfa');
  g.addColorStop(1, '#f4f9ec');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, ROAD_TOP);

  ctx.save();
  ctx.globalAlpha = 0.9;
  ctx.fillStyle = '#ffe08a';
  ctx.beginPath();
  ctx.arc(96, 74, 30, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#ffd166';
  ctx.lineWidth = 4;
  for (var i = 0; i < 8; i++) {
    var a = (i / 8) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(96 + Math.cos(a) * 40, 74 + Math.sin(a) * 40);
    ctx.lineTo(96 + Math.cos(a) * 50, 74 + Math.sin(a) * 50);
    ctx.stroke();
  }
  ctx.restore();

  state.clouds.forEach(function (cloud) {
    ctx.save();
    ctx.translate(cloud.x, cloud.y);
    ctx.scale(cloud.scale, cloud.scale);
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.arc(26, 4, 17, 0, Math.PI * 2);
    ctx.arc(-24, 6, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });
}

function drawHouse(ctx, home) {
  var x = home.worldX - state.scroll;
  if (x > W + 200 || x < -200) return;
  var baseY = 338;
  var bodyH = 92;
  var topY = baseY - bodyH;

  ctx.fillStyle = '#cfe8c3';
  ctx.fillRect(x - 26, baseY, home.w + 52, 40);

  ctx.fillStyle = home.color;
  ctx.fillRect(x, topY, home.w, bodyH);

  ctx.fillStyle = '#c9855a';
  ctx.beginPath();
  ctx.moveTo(x - 18, topY);
  ctx.lineTo(x + home.w / 2, topY - 46);
  ctx.lineTo(x + home.w + 18, topY);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  ctx.fillRect(x, topY, home.w, 6);

  /* door */
  ctx.fillStyle = '#7a4a2b';
  var doorW = 26, doorH = 44;
  ctx.beginPath();
  ctx.roundRect(x + home.w / 2 - doorW / 2, baseY - doorH, doorW, doorH, [10, 10, 0, 0]);
  ctx.fill();
  ctx.fillStyle = '#ffd166';
  ctx.beginPath();
  ctx.arc(x + home.w / 2 + 7, baseY - 22, 2.6, 0, Math.PI * 2);
  ctx.fill();

  /* windows */
  var wx = x + 18, wy = topY + 18;
  [0, 1].forEach(function (index) {
    ctx.fillStyle = home.windowLit && index === 0 ? '#ffe9a8' : '#bfe3f5';
    ctx.fillRect(wx + index * 60, wy, 26, 22);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.strokeRect(wx + index * 60, wy, 26, 22);
    ctx.beginPath();
    ctx.moveTo(wx + index * 60 + 13, wy);
    ctx.lineTo(wx + index * 60 + 13, wy + 22);
    ctx.moveTo(wx + index * 60, wy + 11);
    ctx.lineTo(wx + index * 60 + 26, wy + 11);
    ctx.stroke();
  });

  /* mailbox */
  var mbx = x + home.w - 6;
  ctx.fillStyle = '#8b6b4a';
  ctx.fillRect(mbx - 2, baseY - 32, 5, 32);
  ctx.fillStyle = '#4a90c4';
  ctx.beginPath();
  ctx.roundRect(mbx - 13, baseY - 48, 28, 16, 6);
  ctx.fill();
  ctx.fillStyle = '#ffd166';
  ctx.fillRect(mbx + 9, baseY - 44, 7, 8);
  ctx.fillStyle = '#fff';
  ctx.font = '800 9px "Baloo 2", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('MAIL', mbx, baseY - 14);

  if (home.delivered) {
    ctx.save();
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = '#7cf6d8';
    ctx.beginPath();
    ctx.arc(x + home.w - 6, topY - 58, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0d3a30';
    ctx.font = '800 14px "Baloo 2", sans-serif';
    ctx.fillText('✓', x + home.w - 6, topY - 53);
    ctx.restore();
  } else if (home.missed) {
    ctx.save();
    ctx.strokeStyle = 'rgba(220,80,80,0.8)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x + 24, topY + 12);
    ctx.lineTo(x + 38, topY + 26);
    ctx.moveTo(x + 38, topY + 12);
    ctx.lineTo(x + 24, topY + 26);
    ctx.stroke();
    ctx.restore();
  }
}

function drawLawn(ctx) {
  ctx.fillStyle = '#cfe8c3';
  ctx.fillRect(0, 338, W, 14);
  ctx.fillStyle = '#b9d9ad';
  ctx.fillRect(0, 338, W, 5);
}

function drawRoad(ctx) {
  ctx.fillStyle = '#e8e4dc';
  ctx.fillRect(0, 344, W, 16);
  ctx.fillStyle = '#b9b4aa';
  ctx.fillRect(0, 358, W, 4);

  var g = ctx.createLinearGradient(0, ROAD_TOP, 0, ROAD_BOTTOM);
  g.addColorStop(0, '#6f6d69');
  g.addColorStop(1, '#565450');
  ctx.fillStyle = g;
  ctx.fillRect(0, 362, W, ROAD_BOTTOM - 362);

  ctx.fillStyle = '#f4f0dc';
  var offset = state.scroll % 60;
  for (var x = -offset - 60; x < W + 60; x += 60) {
    ctx.fillRect(x, 402, 30, 6);
  }

  /* grass strip below the road */
  var grass = ctx.createLinearGradient(0, ROAD_BOTTOM, 0, H);
  grass.addColorStop(0, '#9ecf92');
  grass.addColorStop(1, '#79ad6e');
  ctx.fillStyle = grass;
  ctx.fillRect(0, ROAD_BOTTOM, W, H - ROAD_BOTTOM);
  ctx.fillStyle = 'rgba(255,255,255,0.25)';
  for (var blade = -20; blade < W + 20; blade += 42) {
    var bx = blade - (state.scroll * 0.4) % 42;
    ctx.fillRect(bx, ROAD_BOTTOM + 8, 3, 10);
    ctx.fillRect(bx + 8, ROAD_BOTTOM + 14, 3, 8);
  }
}

function drawObstacle(ctx, obstacle) {
  if (obstacle.hit) return;
  var x = obstacle.worldX - state.scroll;
  if (x < -60 || x > W + 60) return;
  ctx.save();
  ctx.translate(x, obstacle.y);
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath();
  ctx.ellipse(0, 16, 20, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  if (obstacle.type === 'bin') {
    ctx.fillStyle = '#7d8a8f';
    ctx.beginPath();
    ctx.roundRect(-14, -16, 28, 30, 5);
    ctx.fill();
    ctx.fillStyle = '#93a1a6';
    ctx.beginPath();
    ctx.roundRect(-17, -22, 34, 9, 4);
    ctx.fill();
    ctx.strokeStyle = '#5c6a70';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-10, -8); ctx.lineTo(10, -8);
    ctx.moveTo(-10, 2); ctx.lineTo(10, 2);
    ctx.stroke();
  } else if (obstacle.type === 'cone') {
    ctx.fillStyle = '#ff7e67';
    ctx.beginPath();
    ctx.moveTo(0, -26);
    ctx.lineTo(15, 12);
    ctx.lineTo(-15, 12);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fff6e0';
    ctx.fillRect(-11, -6, 22, 6);
    ctx.fillStyle = '#d45c45';
    ctx.fillRect(-19, 10, 38, 7);
  } else {
    ctx.fillStyle = '#2f2c29';
    ctx.beginPath();
    ctx.ellipse(0, 0, 22, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#7a726a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 0, 22, 10, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawBike(ctx) {
  if (state.invuln > 0 && Math.floor(state.time * 14) % 2 === 0) return;
  var wobble = state.crashT > 0 ? Math.sin(state.time * 30) * 6 : Math.sin(state.time * 8) * 1.2;
  ctx.save();
  ctx.translate(PLAYER_X + wobble, BIKE_Y);

  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath();
  ctx.ellipse(0, 40, 38, 7, 0, 0, Math.PI * 2);
  ctx.fill();

  var wheelSpin = state.scroll * 0.05;
  [ -20, 22 ].forEach(function (wx) {
    ctx.save();
    ctx.translate(wx, 22);
    ctx.strokeStyle = '#2c2c2c';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(0, 0, 15, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#c8c8c8';
    ctx.lineWidth = 2;
    for (var s = 0; s < 4; s++) {
      var a = wheelSpin + (s / 4) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * 13, Math.sin(a) * 13);
      ctx.stroke();
    }
    ctx.fillStyle = '#8d8d8d';
    ctx.beginPath();
    ctx.arc(0, 0, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });

  ctx.strokeStyle = '#4a90c4';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(-20, 22);
  ctx.lineTo(-6, -4);
  ctx.lineTo(14, -4);
  ctx.lineTo(22, 22);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-6, -4);
  ctx.lineTo(10, 22);
  ctx.stroke();
  ctx.fillStyle = '#2e6f9e';
  ctx.fillRect(-6, -12, 16, 6);

  /* rider */
  ctx.save();
  ctx.translate(2, -22);
  ctx.fillStyle = '#f4a261';
  ctx.beginPath();
  ctx.roundRect(-9, -6, 18, 18, 7);
  ctx.fill();
  ctx.fillStyle = '#f5c9a0';
  ctx.beginPath();
  ctx.arc(2, -16, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffd166';
  ctx.beginPath();
  ctx.arc(2, -19, 9, Math.PI, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(-7, -19, 18, 3);
  ctx.fillStyle = '#2b4162';
  ctx.beginPath();
  ctx.roundRect(-7, 10, 6, 16, 3);
  ctx.fill();
  ctx.beginPath();
  ctx.roundRect(8, 10, 6, 16, 3);
  ctx.fill();
  /* paper bag */
  ctx.fillStyle = '#f6efe0';
  ctx.beginPath();
  ctx.roundRect(-19, -4, 14, 16, 4);
  ctx.fill();
  ctx.strokeStyle = '#c9b892';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-19, 3); ctx.lineTo(-5, 3);
  ctx.stroke();
  ctx.restore();
  ctx.restore();
}

function drawPaper(ctx, paper) {
  ctx.save();
  ctx.translate(paper.x, paper.y);
  ctx.rotate(paper.angle);
  ctx.fillStyle = '#fffaf0';
  ctx.fillRect(-8, -5, 16, 10);
  ctx.fillStyle = '#d9d2c2';
  ctx.fillRect(-6, -2, 12, 1.6);
  ctx.fillRect(-6, 1, 8, 1.6);
  ctx.restore();
}

function draw(ctx) {
  drawSky(ctx);
  state.homes.forEach(function (home) { drawHouse(ctx, home); });
  drawLawn(ctx);
  drawRoad(ctx);
  state.obstacles.forEach(function (obstacle) { drawObstacle(ctx, obstacle); });
  state.papers.forEach(function (paper) { drawPaper(ctx, paper); });
  drawBike(ctx);

  if (state.boosting) {
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 3;
    for (var i = 0; i < 4; i++) {
      var y = 396 + i * 12;
      ctx.beginPath();
      ctx.moveTo(PLAYER_X - 46 - i * 6, y);
      ctx.lineTo(PLAYER_X - 18 - i * 2, y);
      ctx.stroke();
    }
  }

  state.particles.forEach(function (pt) {
    ctx.globalAlpha = Math.max(0, pt.life / pt.max);
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.globalAlpha = 1;

  if (flashT > 0) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, flashT * 1.7);
    ctx.font = '800 36px "Baloo 2", "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = flashColor;
    ctx.shadowBlur = 16;
    ctx.fillStyle = '#fff8e6';
    ctx.fillText(flashText, W / 2, 180);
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
  state.time += dt;
  var canvas = byId('canvas');
  if (!canvas) return;
  var ctx = canvas.getContext('2d');
  update(dt);
  draw(ctx);
}

/* ---------- input ---------- */
function bindKeys() {
  if (keysBound) return;
  keysBound = true;
  window.addEventListener('keydown', function (event) {
    var k = event.key;
    if (k === ' ' || k === 'Spacebar') {
      event.preventDefault();
      throwPaper();
    } else if (k === 'ArrowUp' || k === 'w' || k === 'W') {
      state.boosting = true;
      event.preventDefault();
    } else if (k === 'ArrowDown' || k === 's' || k === 'S') {
      state.braking = true;
      event.preventDefault();
    }
  });
  window.addEventListener('keyup', function (event) {
    var k = event.key;
    if (k === 'ArrowUp' || k === 'w' || k === 'W') state.boosting = false;
    if (k === 'ArrowDown' || k === 's' || k === 'S') state.braking = false;
  });
}

function bindPad(id, onDown, onUp) {
  var el = byId(id);
  if (!el) return;
  el.addEventListener('pointerdown', function (event) {
    event.preventDefault();
    onDown();
  });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (type) {
    el.addEventListener(type, function () { if (onUp) onUp(); });
  });
}

function bindPads() {
  if (padsBound) return;
  padsBound = true;
  bindPad('pad-boost', function () { state.boosting = true; }, function () { state.boosting = false; });
  bindPad('pad-brake', function () { state.braking = true; }, function () { state.braking = false; });
  bindPad('pad-throw', function () { throwPaper(); });
}

/* ---------- init ---------- */
function init(diff) {
  if (rafId) cancelAnimationFrame(rafId);
  clearTimeout(state && state.modalTimer);
  var cfg = DIFFS[diff] || DIFFS.medium;
  state = {
    diff: diff in DIFFS ? diff : 'medium',
    cfg: cfg,
    level: 1,
    lives: 3,
    score: 0,
    delivered: 0,
    streak: 0,
    homes: [],
    obstacles: [],
    papers: [],
    particles: [],
    clouds: [],
    keys: {},
    status: 'playing',
    time: 0,
    scroll: 0,
    routeEnd: 0,
    invuln: 0,
    crashT: 0,
    boosting: false,
    braking: false,
    throwTimer: 0,
    throws: 0,
    speedPenalty: 0
  };
  buildRoute(1);
  bindKeys();
  bindPads();
  updateStats();
  lastTime = 0;
  rafId = requestAnimationFrame(loop);
}

initGameFrame({
  title: 'Paperboy',
  emoji: '📰',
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
