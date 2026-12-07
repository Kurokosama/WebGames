'use strict';

// Popeye — climb the docks, catch Olive's hearts, dodge Bluto and punch out after spinach.

var W = 640;
var H = 540;
var FLOORS = [470, 345, 220];
var LADDERS = [
  { x: 170, from: 0, to: 1 },
  { x: 470, from: 0, to: 1 },
  { x: 280, from: 1, to: 2 },
  { x: 520, from: 1, to: 2 }
];
var OLIVE = { x: 320, y: 158 };
var BEST_KEY = 'best-popeye';

var DIFFS = {
  easy: { blutoSpeed: 72, toss: 2.0, hearts: 5, tossSpeed: 46 },
  medium: { blutoSpeed: 104, toss: 1.55, hearts: 6, tossSpeed: 58 },
  hard: { blutoSpeed: 138, toss: 1.2, hearts: 7, tossSpeed: 72 }
};

var state = null;
var rafId = 0;
var lastT = 0;
var canvas = null;
var ctx = null;

function init(diff) {
  stopLoop();
  var cfg = Object.assign({}, DIFFS[diff]);
  state = {
    diff: diff,
    cfg: cfg,
    score: 0,
    level: 1,
    lives: 3,
    hearts: 0,
    heartsNeeded: cfg.hearts,
    power: 0,
    invuln: 0,
    grace: 2.4,
    status: 'playing',
    time: 0,
    tossTimer: 0.9,
    spinachTimer: 12,
    message: '',
    messageT: 0,
    player: { x: 300, y: FLOORS[0] - 50, floor: 0, mode: 'walk', ladder: -1, dir: 1, anim: 0 },
    bluto: { x: 90, floor: 0, y: FLOORS[0] - 58, mode: 'walk', ladder: -1, dir: 1, stun: 0, anim: 0 },
    heartsArr: [],
    spinach: null,
    particles: [],
    floats: [],
    keys: { left: false, right: false, up: false, down: false }
  };
  updateStats();
  setMessage('Catch ' + state.heartsNeeded + ' hearts! 💗', 2.2);
  lastT = 0;
  rafId = requestAnimationFrame(loop);
}

function stopLoop() {
  if (rafId) cancelAnimationFrame(rafId);
  rafId = 0;
}

function loop(t) {
  if (!state || state.status !== 'playing') { rafId = 0; return; }
  if (!lastT) lastT = t;
  var dt = Math.min(0.05, (t - lastT) / 1000);
  lastT = t;
  update(dt);
  draw();
  rafId = requestAnimationFrame(loop);
}

function floorOfY(y) {
  for (var i = 0; i < FLOORS.length; i++) if (y <= FLOORS[i]) return i;
  return FLOORS.length - 1;
}

function ladderAt(x, floor, dir) {
  for (var i = 0; i < LADDERS.length; i++) {
    var l = LADDERS[i];
    if (Math.abs(x - l.x) > 26) continue;
    if (dir > 0 && l.from === floor) return { i: i, target: l.to };
    if (dir < 0 && l.to === floor) return { i: i, target: l.from };
  }
  return null;
}

function update(dt) {
  var p = state.player;
  var b = state.bluto;
  var cfg = state.cfg;

  state.time += dt;
  state.invuln = Math.max(0, state.invuln - dt);
  state.power = Math.max(0, state.power - dt);
  state.messageT = Math.max(0, state.messageT - dt);
  state.grace = Math.max(0, state.grace - dt);

  updatePlayer(dt, p);

  // Bluto AI: chase Popeye across floors.
  if (b.stun > 0) {
    b.stun -= dt;
    if (b.stun <= 0) {
      b.floor = 0; b.x = 80; b.mode = 'walk'; b.y = FLOORS[0] - 58;
    }
  } else if (b.mode === 'walk') {
    if (state.grace > 0) {
      b.x += b.dir * cfg.blutoSpeed * 0.4 * dt;
      if (b.x < 50) b.dir = 1;
      if (b.x > W - 50) b.dir = -1;
      b.y = FLOORS[b.floor] - 58;
      b.anim += dt * (b.dir * 4);
    } else {
    var wantFloor = p.floor;
    if (wantFloor !== b.floor) {
      var ladder = null;
      for (var i = 0; i < LADDERS.length; i++) {
        var l = LADDERS[i];
        if (l.from === b.floor || l.to === b.floor) { ladder = l; break; }
      }
      if (ladder) {
        var targetX = ladder.x;
        b.dir = targetX > b.x ? 1 : -1;
        b.x += b.dir * cfg.blutoSpeed * dt;
        if (Math.abs(b.x - targetX) < 6) {
          var climbDir = wantFloor > b.floor ? 1 : -1;
          var found = ladderAt(b.x, b.floor, climbDir);
          if (found) { b.mode = 'climb'; b.ladder = found.i; b.y = FLOORS[b.floor] - 58; b.dir = climbDir; }
        }
      }
    } else {
      b.dir = p.x > b.x ? 1 : -1;
      b.x += b.dir * cfg.blutoSpeed * dt;
    }
    b.x = Math.max(30, Math.min(W - 30, b.x));
    b.y = FLOORS[b.floor] - 58;
    b.anim += dt * (b.dir * 6);
    }
  } else if (b.mode === 'climb') {
    var lad = LADDERS[b.ladder];
    var goal = lad.from === b.floor ? lad.to : lad.from;
    var targetY = FLOORS[goal] - 58;
    var step = 150 * dt;
    if (b.y < targetY) b.y = Math.min(targetY, b.y + step);
    else b.y = Math.max(targetY, b.y - step);
    if (Math.abs(b.y - targetY) < 1) {
      b.floor = goal;
      b.mode = 'walk';
      b.y = targetY;
    }
  }

  // Heart toss from Olive.
  if (state.tossTimer > 0) state.tossTimer -= dt;
  if (state.tossTimer <= 0 && state.heartsArr.length < 6) {
    state.tossTimer = cfg.toss;
    state.heartsArr.push({
      x: OLIVE.x + 6, y: OLIVE.y + 14,
      vx: (Math.random() - 0.5) * cfg.tossSpeed,
      vy: -120 - Math.random() * 60,
      spin: Math.random() * 6.28,
      bounces: 0
    });
  }

  // Spinach.
  if (state.spinachTimer > 0) state.spinachTimer -= dt;
  if (state.spinachTimer <= 0 && !state.spinach) {
    state.spinachTimer = 15;
    state.spinach = { x: 80 + Math.random() * (W - 160), floor: Math.floor(Math.random() * 2), y: 0, t: 0 };
    state.spinach.y = FLOORS[state.spinach.floor] - 24;
  }

  // Hearts physics + collection.
  var pcx = p.x;
  var pcy = p.y - 22;
  for (var h = state.heartsArr.length - 1; h >= 0; h--) {
    var heart = state.heartsArr[h];
    heart.vy += 380 * dt;
    heart.x += heart.vx * dt;
    heart.y += heart.vy * dt;
    heart.spin += dt * 3;
    if (heart.x < 12 || heart.x > W - 12) heart.vx *= -1;
    if (heart.y > FLOORS[0] + 18) {
      state.heartsArr.splice(h, 1);
      setMessage('Missed a heart 💔', 1.2);
      continue;
    }
    if (Math.hypot(heart.x - pcx, heart.y - pcy) < 36) {
      state.heartsArr.splice(h, 1);
      state.hearts += 1;
      state.score += 50;
      floatText(heart.x, heart.y, '+50 ❤️', '#ff8fa3');
      updateStats();
      if (state.hearts >= state.heartsNeeded) levelClear();
    }
  }

  // Spinach pickup.
  if (state.spinach && p.floor === state.spinach.floor &&
      Math.abs(p.x - state.spinach.x) < 34 && Math.abs((p.y - 22) - (state.spinach.y - 2)) < 50) {
    state.spinach = null;
    state.power = 5;
    state.score += 25;
    setMessage('Spinach power! 💪 Punch Bluto!', 2.4);
    floatText(p.x, p.y - 30, 'SPINACH!', '#9be15d');
    updateStats();
  }

  // Bluto contact.
  if (b.stun <= 0 && state.invuln <= 0 && Math.abs(b.floor - p.floor) === 0 &&
      b.mode === 'walk' && p.mode === 'walk' &&
      Math.abs(b.x - p.x) < 40 && Math.abs((b.y - 26) - (p.y - 22)) < 52) {
    if (state.power > 0) {
      b.stun = 2.6;
      state.score += 100;
      floatText(b.x, b.y - 40, 'POW! +100', '#ffd166');
      setMessage('You knocked out Bluto! 🥊', 1.8);
      addBurst(b.x, b.y - 30, '#ffd166', 14);
      updateStats();
    } else {
      state.lives -= 1;
      state.invuln = 2;
      addBurst(p.x, p.y - 24, '#ff6b6b', 16);
      setMessage('Ouch! Bluto got you 💥', 1.6);
      updateStats();
      if (state.lives <= 0) {
        gameOver();
        return;
      }
    }
  }

  updateParticles(dt);
}

function updatePlayer(dt, p) {
  var speed = 215;
  var keys = state.keys;

  if (p.mode === 'climb') {
    var lad = LADDERS[p.ladder];
    var goal = lad.from === p.floor ? lad.to : lad.from;
    var targetY = FLOORS[goal] - 50;
    var vy = (keys.up ? -1 : 0) + (keys.down ? 1 : 0);
    if (vy !== 0) {
      p.y += vy * speed * 0.85 * dt;
      p.anim += dt * 8;
    }
    p.x = lad.x;
    if (p.y <= targetY) {
      p.y = targetY; p.floor = lad.to; p.mode = 'walk'; p.ladder = -1;
    } else if (p.y >= FLOORS[p.floor] - 50) {
      p.y = FLOORS[p.floor] - 50; p.mode = 'walk'; p.ladder = -1;
    }
    return;
  }

  var dx = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
  if (dx !== 0) {
    p.dir = dx;
    p.x += dx * speed * dt;
    p.anim += dt * 9;
  } else {
    p.anim *= 0.8;
  }
  p.x = Math.max(26, Math.min(W - 26, p.x));
  p.y = FLOORS[p.floor] - 50;

  if (keys.up) {
    var up = ladderAt(p.x, p.floor, 1);
    if (up) { p.mode = 'climb'; p.ladder = up.i; p.anim = 0; setMessage('', 0); }
  } else if (keys.down) {
    var down = ladderAt(p.x, p.floor, -1);
    if (down) { p.mode = 'climb'; p.ladder = down.i; }
  }
}

function levelClear() {
  state.hearts = 0;
  state.level += 1;
  state.score += 150 + state.level * 25;
  state.heartsNeeded = Math.min(10, state.cfg.hearts + state.level - 1);
  state.cfg.toss = Math.max(0.75, state.cfg.toss * 0.93);
  state.cfg.blutoSpeed = Math.min(210, state.cfg.blutoSpeed * 1.07);
  addBurst(W / 2, 120, '#ffd166', 22);
  setMessage('Level ' + state.level + '! Catch ' + state.heartsNeeded + ' hearts! 💗', 2.4);
  updateStats();
}

function gameOver() {
  state.status = 'over';
  stopLoop();
  var best = Number(localStorage.getItem(BEST_KEY) || 0);
  if (state.score > best) {
    best = state.score;
    localStorage.setItem(BEST_KEY, String(best));
  }
  updateStats();
  burstConfetti();
  showModal('💪 Game Over', 'Score ' + state.score + ' · Level ' + state.level + ' · Best ' + best, function () {
    init(state.diff);
  });
}

function setMessage(text, seconds) {
  state.message = text;
  state.messageT = seconds || 1.6;
  var el = document.getElementById('message');
  if (el) el.textContent = text;
}

function floatText(x, y, text, color) {
  state.floats.push({ x: x, y: y, text: text, color: color, t: 1.1 });
}

function addBurst(x, y, color, count) {
  for (var i = 0; i < count; i++) {
    var a = Math.random() * 6.28;
    var sp = 40 + Math.random() * 150;
    state.particles.push({
      x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40,
      life: 0.5 + Math.random() * 0.5, max: 1, color: color, size: 2 + Math.random() * 3
    });
  }
}

function updateParticles(dt) {
  for (var i = state.particles.length - 1; i >= 0; i--) {
    var p = state.particles[i];
    p.life -= dt;
    p.vy += 260 * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.life <= 0) state.particles.splice(i, 1);
  }
  for (var f = state.floats.length - 1; f >= 0; f--) {
    var fl = state.floats[f];
    fl.t -= dt;
    fl.y -= 38 * dt;
    if (fl.t <= 0) state.floats.splice(f, 1);
  }
}

function updateStats() {
  setText('score', state.score);
  setText('hearts', state.hearts + ' / ' + state.heartsNeeded);
  setText('lives', state.lives);
  var best = localStorage.getItem(BEST_KEY);
  setText('best', best === null ? '—' : best);
}

function setText(id, value) {
  var el = document.getElementById(id);
  if (el) el.textContent = String(value);
}

/* ---------------- drawing ---------------- */

function setupCanvas() {
  canvas = document.getElementById('canvas');
  if (!canvas) return;
  ctx = canvas.getContext('2d');
  var dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function draw() {
  if (!ctx) return;
  ctx.clearRect(0, 0, W, H);
  drawBackground();
  drawDocks();
  drawOlive();
  drawSpinach();
  drawHearts();
  drawBluto();
  drawPlayer();
  drawParticles();
  if (state.messageT > 0 && state.message) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = '700 20px "Baloo 2", sans-serif';
    ctx.fillStyle = 'rgba(9, 14, 26, 0.62)';
    var tw = ctx.measureText(state.message).width;
    ctx.beginPath();
    ctx.roundRect(W / 2 - tw / 2 - 16, 22, tw + 32, 38, 14);
    ctx.fill();
    ctx.fillStyle = '#ffe9a6';
    ctx.fillText(state.message, W / 2, 48);
    ctx.restore();
  }
}

function drawBackground() {
  var sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#0a1730');
  sky.addColorStop(0.55, '#13294a');
  sky.addColorStop(1, '#1b3a5c');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  // Moon and stars.
  ctx.save();
  ctx.fillStyle = 'rgba(255, 244, 200, 0.9)';
  ctx.beginPath();
  ctx.arc(552, 62, 26, 0, 6.28);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  for (var s = 0; s < 34; s++) {
    var sx = (s * 97) % W;
    var sy = ((s * 53) % 220) + 12;
    ctx.globalAlpha = 0.25 + ((s * 7) % 10) / 18;
    ctx.fillRect(sx, sy, 2, 2);
  }
  ctx.restore();

  // Sea silhouette behind the docks.
  ctx.fillStyle = '#0d2038';
  ctx.beginPath();
  ctx.moveTo(0, 300);
  for (var x = 0; x <= W; x += 40) {
    ctx.lineTo(x, 300 + Math.sin(x * 0.04) * 8);
  }
  ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.closePath();
  ctx.fill();
}

function drawDocks() {
  for (var f = 0; f < FLOORS.length; f++) {
    var y = FLOORS[f];
    // Planks.
    var g = ctx.createLinearGradient(0, y - 14, 0, y + 16);
    g.addColorStop(0, '#8a5a34');
    g.addColorStop(1, '#5a3719');
    ctx.fillStyle = g;
    ctx.fillRect(0, y - 12, W, 16);
    ctx.fillStyle = 'rgba(255, 220, 160, 0.16)';
    for (var px = 8; px < W; px += 32) ctx.fillRect(px, y - 12, 2, 16);
    // Posts.
    ctx.fillStyle = '#4a2e14';
    for (var q = 20; q < W; q += 96) {
      ctx.fillRect(q, y - 6, 10, f === 0 ? 64 : 40);
    }
    if (f === 0) {
      ctx.fillStyle = '#173350';
      ctx.fillRect(0, y + 12, W, H - y - 12);
      ctx.fillStyle = 'rgba(110, 190, 230, 0.25)';
      for (var wv = 0; wv < W; wv += 26) {
        ctx.fillRect(wv + Math.sin(wv) * 4, y + 24 + (wv % 3) * 6, 14, 2);
      }
    }
  }
  // Ladders.
  for (var i = 0; i < LADDERS.length; i++) {
    var l = LADDERS[i];
    var topY = FLOORS[l.to] - 12;
    var botY = FLOORS[l.from];
    ctx.fillStyle = '#c08a4a';
    ctx.fillRect(l.x - 15, topY, 4, botY - topY);
    ctx.fillRect(l.x + 11, topY, 4, botY - topY);
    ctx.fillStyle = '#a8743a';
    for (var ry = topY + 12; ry < botY - 6; ry += 16) {
      ctx.fillRect(l.x - 15, ry, 30, 4);
    }
  }
}

function drawOlive() {
  // Lit window on the upper dock house.
  ctx.fillStyle = '#243b57';
  ctx.fillRect(268, 110, 104, 84);
  ctx.fillStyle = '#ffe9a0';
  ctx.globalAlpha = 0.22;
  ctx.fillRect(268, 110, 104, 84);
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#ffd166';
  ctx.fillRect(274, 116, 92, 78);
  ctx.fillStyle = '#fff4c2';
  ctx.fillRect(280, 122, 80, 66);
  // Olive Oyl.
  ctx.save();
  ctx.translate(320, 158);
  ctx.fillStyle = 'rgba(255, 200, 120, 0.55)';
  ctx.beginPath(); ctx.ellipse(0, 42, 34, 12, 0, 0, 6.28); ctx.fill();
  ctx.fillStyle = '#f5e0c0'; // skin
  ctx.beginPath(); ctx.arc(0, 0, 13, 0, 6.28); ctx.fill();
  ctx.fillStyle = '#2a1c1c'; // hair
  ctx.beginPath(); ctx.arc(0, -4, 14, Math.PI * 0.95, Math.PI * 2.05); ctx.fill();
  ctx.fillStyle = '#d64545'; // dress
  ctx.beginPath();
  ctx.moveTo(-12, 10); ctx.lineTo(12, 10); ctx.lineTo(17, 34); ctx.lineTo(-17, 34); ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#2a1c1c';
  ctx.fillRect(-4, 39, 3, 12); ctx.fillRect(2, 39, 3, 12);
  ctx.fillStyle = '#f5e0c0';
  ctx.fillRect(-19, 12, 4, 14); ctx.fillRect(15, 12, 4, 14);
  ctx.restore();
  // Window frame.
  ctx.strokeStyle = '#8a5a34';
  ctx.lineWidth = 5;
  ctx.strokeRect(268, 110, 104, 84);
  ctx.beginPath(); ctx.moveTo(320, 110); ctx.lineTo(320, 194); ctx.stroke();
}

function drawHearts() {
  for (var i = 0; i < state.heartsArr.length; i++) {
    var h = state.heartsArr[i];
    drawHeart(h.x, h.y, 10 + Math.sin(h.spin) * 1.5, '#ff5d73');
  }
}

function drawHeart(x, y, size, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, size * 0.35);
  ctx.bezierCurveTo(-size, -size * 0.45, -size * 0.5, -size, 0, -size * 0.35);
  ctx.bezierCurveTo(size * 0.5, -size, size, -size * 0.45, 0, size * 0.35);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.beginPath(); ctx.arc(-size * 0.3, -size * 0.35, size * 0.18, 0, 6.28); ctx.fill();
  ctx.restore();
}

function drawSpinach() {
  var s = state.spinach;
  if (!s) return;
  ctx.save();
  ctx.translate(s.x, s.y + Math.sin(state.time * 3) * 3);
  ctx.fillStyle = '#2f7d4f';
  ctx.beginPath(); ctx.roundRect(-13, -17, 26, 30, 5); ctx.fill();
  ctx.fillStyle = '#9be15d';
  ctx.fillRect(-13, -6, 26, 12);
  ctx.fillStyle = '#f7f0d0';
  ctx.font = '700 9px "Baloo 2", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('SPIN', 0, 2);
  ctx.fillStyle = '#3a8f5c';
  ctx.beginPath(); ctx.arc(0, -18, 6, Math.PI, 0); ctx.fill();
  ctx.restore();
}

function drawBluto() {
  var b = state.bluto;
  if (b.stun > 0) return;
  var wobble = Math.sin(state.time * 8) * 2;
  ctx.save();
  ctx.translate(b.x, b.y);
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath(); ctx.ellipse(0, 4, 30, 8, 0, 0, 6.28); ctx.fill();
  // Legs.
  ctx.fillStyle = '#26364f';
  ctx.fillRect(-18, -22, 14, 24);
  ctx.fillRect(4, -22, 14, 24);
  // Body.
  ctx.fillStyle = '#3d5372';
  ctx.beginPath(); ctx.roundRect(-24, -50, 48, 32, 10); ctx.fill();
  // Arms.
  ctx.fillStyle = '#3d5372';
  ctx.fillRect(-30, -46 + wobble, 10, 22);
  ctx.fillRect(20, -46 - wobble, 10, 22);
  // Head.
  ctx.fillStyle = '#d9a273';
  ctx.beginPath(); ctx.arc(0, -58, 17, 0, 6.28); ctx.fill();
  // Beard + hair.
  ctx.fillStyle = '#1f1a17';
  ctx.beginPath(); ctx.arc(0, -52, 16, 0.1, Math.PI - 0.1); ctx.fill();
  ctx.fillRect(-17, -66, 34, 6);
  // Sailor cap.
  ctx.fillStyle = '#f5f5f5';
  ctx.beginPath(); ctx.arc(0, -72, 13, Math.PI, 0); ctx.fill();
  ctx.fillStyle = '#20242c';
  ctx.fillRect(-13, -73, 26, 4);
  // Eyes.
  ctx.fillStyle = '#1b1b1b';
  ctx.beginPath(); ctx.arc(-6, -60, 2.4, 0, 6.28); ctx.fill();
  ctx.beginPath(); ctx.arc(6, -60, 2.4, 0, 6.28); ctx.fill();
  ctx.restore();
}

function drawPlayer() {
  var p = state.player;
  if (state.invuln > 0 && Math.floor(state.time * 10) % 2 === 0) return;
  var bob = p.mode === 'walk' && (state.keys.left || state.keys.right) ? Math.sin(p.anim) * 2 : 0;
  ctx.save();
  ctx.translate(p.x, p.y + bob);
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath(); ctx.ellipse(0, 4, 24, 7, 0, 0, 6.28); ctx.fill();
  // Legs.
  ctx.fillStyle = '#26364f';
  var legSwing = p.mode === 'walk' ? Math.sin(p.anim) * 5 : 0;
  ctx.fillRect(-14 + legSwing, -20, 11, 22);
  ctx.fillRect(3 - legSwing, -20, 11, 22);
  // Body (sailor shirt).
  ctx.fillStyle = '#f7f4ea';
  ctx.beginPath(); ctx.roundRect(-20, -48, 40, 30, 9); ctx.fill();
  ctx.fillStyle = '#3d6ea8';
  ctx.fillRect(-20, -44, 40, 5);
  ctx.fillStyle = '#3d6ea8';
  ctx.beginPath(); ctx.moveTo(0, -48); ctx.lineTo(-8, -34); ctx.lineTo(8, -34); ctx.closePath(); ctx.fill();
  // Arms.
  ctx.fillStyle = '#f7f4ea';
  var armSwing = p.mode === 'walk' ? Math.cos(p.anim) * 6 : 0;
  if (state.power > 0) {
    ctx.fillStyle = '#ffd166';
    ctx.fillRect(-3, -64, 16, 10 + armSwing);
    ctx.fillStyle = '#f7f4ea';
    ctx.fillRect(-3, -56, 14, 10);
    ctx.fillStyle = '#d9a273';
    ctx.beginPath(); ctx.arc(6, -60, 6, 0, 6.28); ctx.fill();
  } else {
    ctx.fillRect(-27, -46 - armSwing, 9, 20);
    ctx.fillRect(18, -46 + armSwing, 9, 20);
    ctx.fillStyle = '#d9a273';
    ctx.beginPath(); ctx.arc(-23, -27 - armSwing, 5, 0, 6.28); ctx.fill();
    ctx.beginPath(); ctx.arc(22, -27 + armSwing, 5, 0, 6.28); ctx.fill();
  }
  // Head.
  ctx.fillStyle = '#d9a273';
  ctx.beginPath(); ctx.arc(0, -56, 13, 0, 6.28); ctx.fill();
  // Sailor hat.
  ctx.fillStyle = '#f7f4ea';
  ctx.beginPath(); ctx.arc(0, -65, 12, Math.PI, 0); ctx.fill();
  ctx.fillStyle = '#20242c';
  ctx.fillRect(-12, -66, 24, 4);
  // Chin, eye, pipe.
  ctx.fillStyle = '#b9825a';
  ctx.beginPath(); ctx.arc(0, -46, 10, 0.25, Math.PI - 0.25); ctx.fill();
  ctx.fillStyle = '#1b1b1b';
  ctx.beginPath(); ctx.arc(-5, -59, 2.2, 0, 6.28); ctx.fill();
  ctx.beginPath(); ctx.arc(5, -59, 2.2, 0, 6.28); ctx.fill();
  ctx.fillStyle = '#20242c';
  ctx.fillRect(8, -57, 12, 3);
  ctx.fillRect(18, -57, 3, 8);
  if (state.power > 0) {
    ctx.fillStyle = 'rgba(255, 209, 102, 0.22)';
    ctx.beginPath(); ctx.arc(0, -32, 40, 0, 6.28); ctx.fill();
  }
  ctx.restore();
}

function drawParticles() {
  for (var i = 0; i < state.particles.length; i++) {
    var p = state.particles[i];
    ctx.globalAlpha = Math.max(0, p.life);
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x, p.y, p.size, p.size);
  }
  ctx.globalAlpha = 1;
  ctx.textAlign = 'center';
  ctx.font = '800 15px "Baloo 2", sans-serif';
  for (var f = 0; f < state.floats.length; f++) {
    var fl = state.floats[f];
    ctx.globalAlpha = Math.max(0, fl.t);
    ctx.fillStyle = fl.color;
    ctx.fillText(fl.text, fl.x, fl.y);
  }
  ctx.globalAlpha = 1;
}

/* ---------------- input ---------------- */

function setKey(key, down) {
  if (!state) return;
  state.keys[key] = down;
}

function addPad(btn, key) {
  if (!btn) return;
  var press = function (e) { e.preventDefault(); setKey(key, true); };
  var release = function () { setKey(key, false); };
  btn.addEventListener('pointerdown', press);
  btn.addEventListener('pointerup', release);
  btn.addEventListener('pointerleave', release);
  btn.addEventListener('pointercancel', release);
}

function onKeyDown(e) {
  var k = e.key;
  if (k === 'ArrowLeft' || k === 'a' || k === 'A') setKey('left', true);
  if (k === 'ArrowRight' || k === 'd' || k === 'D') setKey('right', true);
  if (k === 'ArrowUp' || k === 'w' || k === 'W') setKey('up', true);
  if (k === 'ArrowDown' || k === 's' || k === 'S') setKey('down', true);
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' '].indexOf(k) >= 0) e.preventDefault();
}

function onKeyUp(e) {
  var k = e.key;
  if (k === 'ArrowLeft' || k === 'a' || k === 'A') setKey('left', false);
  if (k === 'ArrowRight' || k === 'd' || k === 'D') setKey('right', false);
  if (k === 'ArrowUp' || k === 'w' || k === 'W') setKey('up', false);
  if (k === 'ArrowDown' || k === 's' || k === 'S') setKey('down', false);
}

if (document.getElementById('game-title')) {
  initGameFrame({
    title: 'Popeye',
    emoji: '💪',
    difficulties: ['Easy', 'Medium', 'Hard'],
    onRestart: function () { init(state ? state.diff : 'medium'); }
  });
  setupCanvas();
  addPad(document.getElementById('pad-left'), 'left');
  addPad(document.getElementById('pad-right'), 'right');
  addPad(document.getElementById('pad-up'), 'up');
  addPad(document.getElementById('pad-down'), 'down');
  document.addEventListener('keydown', onKeyDown);
  document.addEventListener('keyup', onKeyUp);
  init('medium');
}
