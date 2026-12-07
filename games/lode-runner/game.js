'use strict';

/*
 * Lode Runner — grid platformer.
 * Climb ladders, run across bricks and rope bridges, grab every bar of gold,
 * and dig holes beside you to trap the guards for a few seconds.
 */

var COLS = 21, ROWS = 15, CELL = 30, FX = 5, FY = 18;
var EMPTY = 0, BRICK = 1, LADDER = 2, ROPE = 3, HOLE = 4;
var PLATFORMS = [3, 6, 9, 12];
var BEST_KEY = 'best-lode-runner';
var GOLD_VALUE = 100;
var STEP_MS = 120;

var DIFFS = {
  easy:   { enemyMs: 620, enemies: 1, golds: 7,  label: 'Easy' },
  medium: { enemyMs: 500, enemies: 2, golds: 9,  label: 'Medium' },
  hard:   { enemyMs: 390, enemies: 3, golds: 11, label: 'Hard' }
};

var state = null;
var keysBound = false;
var padsBound = false;
var rafId = 0;
var lastTime = 0;
var flashT = 0;
var flashText = '';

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

function setMessage(text) {
  var el = byId('message');
  if (el) el.textContent = text;
}

function updateStats() {
  var sc = byId('score'); if (sc) sc.textContent = String(state.score);
  var lv = byId('level'); if (lv) lv.textContent = String(state.level);
  var li = byId('lives'); if (li) li.textContent = String(state.lives);
  var be = byId('best'); if (be) be.textContent = String(Math.max(state.score, readBest()));
}

function cell(r, c) {
  if (r < 0 || r >= ROWS || c < 0 || c >= COLS) return BRICK;
  return state.grid[r][c];
}

function supported(r, c) {
  var below = cell(r + 1, c);
  if (below === BRICK || below === LADDER || below === ROPE) return true;
  var here = cell(r, c);
  return here === LADDER || here === ROPE;
}

/* ---------- level generation ---------- */
function buildLevel(level) {
  var cfg = state.cfg;
  var grid = [];
  var r, c;
  for (r = 0; r < ROWS; r++) {
    grid.push([]);
    for (c = 0; c < COLS; c++) grid[r].push(EMPTY);
  }

  for (c = 0; c < COLS; c++) { grid[0][c] = BRICK; grid[ROWS - 1][c] = BRICK; }
  for (r = 1; r < ROWS - 1; r++) { grid[r][0] = BRICK; grid[r][COLS - 1] = BRICK; }
  PLATFORMS.forEach(function (p) {
    for (c = 1; c < COLS - 1; c++) grid[p][c] = BRICK;
  });

  /* ladders between consecutive platforms, plus a rope bridge */
  for (var i = 0; i < PLATFORMS.length - 1; i++) {
    var top = PLATFORMS[i], bottom = PLATFORMS[i + 1];
    var xs = [];
    var tries = 0;
    while (xs.length < 2 && tries++ < 300) {
      var x = rnd(2, COLS - 3);
      var ok = true;
      for (var k = 0; k < xs.length; k++) {
        if (Math.abs(xs[k] - x) < 4) ok = false;
      }
      if (ok) xs.push(x);
    }
    xs.forEach(function (lx) {
      for (var y = top - 1; y <= bottom - 1; y++) grid[y][lx] = LADDER;
    });
    if (i === 1 && xs.length === 2) {
      var a = Math.min(xs[0], xs[1]), b = Math.max(xs[0], xs[1]);
      var ry = top + 1;
      for (var rx = a + 1; rx < b; rx++) {
        if (grid[ry][rx] === EMPTY) grid[ry][rx] = ROPE;
      }
    }
  }

  /* player start on the bottom platform */
  var start = null;
  for (var attempt = 0; attempt < 300 && !start; attempt++) {
    var sx = rnd(2, COLS - 3);
    var sr = PLATFORMS[PLATFORMS.length - 1] - 1;
    if (grid[PLATFORMS[PLATFORMS.length - 1]][sx] === BRICK && grid[sr][sx] === EMPTY) {
      start = { r: sr, c: sx };
    }
  }
  if (!start) start = { r: 11, c: 10 };

  /* gold on platform body rows */
  var goldsWanted = cfg.golds + Math.min(8, (level - 1) * 2);
  var spots = [];
  PLATFORMS.forEach(function (p) {
    var body = p - 1;
    for (var cx = 2; cx < COLS - 2; cx++) {
      if (grid[p][cx] === BRICK && grid[body][cx] === EMPTY) {
        if (cx !== start.c || body !== start.r) spots.push({ r: body, c: cx });
      }
    }
  });
  var golds = [];
  while (golds.length < goldsWanted && spots.length) {
    var index = rnd(0, spots.length - 1);
    golds.push({ r: spots[index].r, c: spots[index].c, taken: false });
    spots.splice(index, 1);
  }

  /* guards spawn near the top platform */
  var guards = [];
  var topRow = PLATFORMS[0] - 1;
  for (var gi = 0; gi < cfg.enemies + Math.floor((level - 1) / 4); gi++) {
    var spot = null;
    for (var t = 0; t < 300 && !spot; t++) {
      var gx = rnd(2, COLS - 3);
      var occupied = golds.some(function (gold) { return gold.r === topRow && gold.c === gx; });
      if (grid[PLATFORMS[0]][gx] === BRICK && grid[topRow][gx] === EMPTY && !occupied) {
        spot = { r: topRow, c: gx };
      }
    }
    if (!spot) spot = { r: topRow, c: rnd(4, COLS - 5) };
    guards.push({ r: spot.r, c: spot.c, trap: 0, spawn: { r: spot.r, c: spot.c } });
  }

  state.grid = grid;
  state.golds = golds;
  state.player = { r: start.r, c: start.c, spawn: { r: start.r, c: start.c }, stun: 0, stuck: 0, invuln: 0 };
  state.guards = guards;
  state.holes = [];
  state.score = state.score || 0;
  state.status = 'playing';
  state.playerStepAcc = 0;
  state.guardAcc = 0;
  updateStats();
  setMessage('Grab all ' + golds.length + ' gold bars!');
}

function nextLevel() {
  state.level += 1;
  buildLevel(state.level);
  flash('LEVEL ' + state.level, '#7cf6d8');
}

/* ---------- player actions ---------- */
function movePlayer(dr, dc) {
  var p = state.player;
  if (p.stun > 0 || p.stuck > 0) return false;
  var nr = p.r + dr, nc = p.c + dc;
  if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) return false;
  var target = cell(nr, nc);
  if (target === BRICK || target === HOLE) return false;
  if (dr < 0) {
    if (cell(p.r, p.c) !== LADDER) return false;
    if (target !== LADDER) return false;
  }
  p.r = nr;
  p.c = nc;
  return true;
}

function dig(dir) {
  var p = state.player;
  if (state.status !== 'playing' || p.stun > 0 || p.stuck > 0) return;
  if (!supported(p.r, p.c)) return;
  var r = p.r + 1, c = p.c + dir;
  if (cell(r, c) !== BRICK || c < 1 || c >= COLS - 1) return;
  var occupied = state.holes.some(function (h) { return h.r === r && h.c === c; });
  if (occupied) return;
  state.grid[r][c] = HOLE;
  state.holes.push({ r: r, c: c, t: 4.5 });
  state.guards.forEach(function (guard) {
    if (guard.r === p.r && guard.c === c) {
      guard.trap = 2.5;
      guard.holeR = r;
      guard.holeC = c;
    }
  });
  addBurst(p.c * CELL + FX + CELL / 2, (r) * CELL + FY + CELL / 2, '#b07a48', 8);
  setMessage('A hole! Guards will fall right in — they climb out in a moment.');
  flash('DIG!', '#ffd166');
}

function collectGold() {
  var p = state.player;
  var picked = 0;
  state.golds.forEach(function (gold) {
    if (!gold.taken && gold.r === p.r && gold.c === p.c) {
      gold.taken = true;
      picked++;
    }
  });
  if (!picked) return;
  state.score += picked * GOLD_VALUE;
  updateStats();
  saveBest(state.score);
  addBurst(p.c * CELL + FX + CELL / 2, p.r * CELL + FY + CELL / 2, '#ffd166', 12);
  setMessage('Gold! +' + (picked * GOLD_VALUE) + ' points.');
  var remaining = state.golds.filter(function (gold) { return !gold.taken; }).length;
  if (remaining === 0) levelClear();
}

function levelClear() {
  state.status = 'cleared';
  state.score += 200 * state.level;
  updateStats();
  saveBest(state.score);
  burstConfetti(24);
  flash('LEVEL CLEAR!', '#ffd166');
  setMessage('Level clear! +' + (200 * state.level) + ' bonus.');
  clearTimeout(state.nextTimer);
  state.nextTimer = setTimeout(function () {
    if (state.status !== 'cleared') return;
    nextLevel();
  }, 1500);
}

function loseLife() {
  var p = state.player;
  if (p.invuln > 0 || state.status !== 'playing') return;
  state.lives -= 1;
  updateStats();
  flash('OUCH!', '#ff7e67');
  if (state.lives <= 0) {
    gameOver();
    return;
  }
  state.score = Math.max(0, state.score - 50);
  updateStats();
  resetActors();
  p.invuln = 1.8;
  setMessage('A guard caught you! Pick yourself up — you lose one life.');
}

function resetActors() {
  var p = state.player;
  p.r = p.spawn.r;
  p.c = p.spawn.c;
  p.stun = 0;
  p.stuck = 0;
  state.holes.forEach(function (h) { state.grid[h.r][h.c] = BRICK; });
  state.holes = [];
  state.guards.forEach(function (guard) {
    guard.r = guard.spawn.r;
    guard.c = guard.spawn.c;
    guard.trap = 0;
  });
}

function gameOver() {
  state.status = 'over';
  saveBest(state.score);
  flash('GAME OVER', '#ff7e67');
  setMessage('The guards win this round — try again!');
  setTimeout(function () {
    showModal('⛏️ Cave In!', 'You scored ' + state.score + ' points on level ' + state.level + '.', 'Try Again', function () {
      init(state.diff);
    });
  }, 650);
}

/* ---------- guards ---------- */
function walkable(r, c) {
  if (r < 0 || r >= ROWS || c < 0 || c >= COLS) return false;
  var t = cell(r, c);
  return t !== BRICK && t !== HOLE;
}

function guardNeighbors(r, c) {
  var out = [];
  if (cell(r, c) === LADDER && cell(r - 1, c) === LADDER) out.push([r - 1, c]);
  var below = cell(r + 1, c);
  if (below === EMPTY || below === LADDER || below === ROPE) out.push([r + 1, c]);
  [-1, 1].forEach(function (dc) {
    var nc = c + dc;
    if (!walkable(r, nc)) return;
    var support = cell(r + 1, nc);
    if (support === BRICK || support === LADDER || support === ROPE || cell(r, nc) === LADDER || cell(r, nc) === ROPE) {
      out.push([r, nc]);
    }
  });
  return out;
}

function firstGuardStep(guard) {
  var start = [guard.r, guard.c];
  var target = [state.player.r, state.player.c];
  if (start[0] === target[0] && start[1] === target[1]) return null;
  var queue = [start];
  var seen = {};
  var parent = {};
  seen[start.join(',')] = true;
  while (queue.length) {
    var cur = queue.shift();
    if (cur[0] === target[0] && cur[1] === target[1]) {
      var path = [cur];
      var node = cur;
      var key = parent[node.join(',')];
      while (key) {
        path.unshift(key);
        node = key;
        key = parent[node.join(',')];
      }
      return path.length > 1 ? path[1] : null;
    }
    guardNeighbors(cur[0], cur[1]).forEach(function (nb) {
      var k = nb.join(',');
      if (!seen[k]) {
        seen[k] = true;
        parent[k] = cur;
        queue.push(nb);
      }
    });
  }
  return null;
}

function guardsStep() {
  if (state.status !== 'playing') return;
  state.guards.forEach(function (guard) {
    if (guard.trap > 0) return;
    var step = firstGuardStep(guard);
    if (!step) return;
    guard.r = step[0];
    guard.c = step[1];
    if (guard.r === state.player.r && guard.c === state.player.c) loseLife();
  });
}

/* ---------- update ---------- */
function playerStep() {
  var p = state.player;
  if (state.status !== 'playing') return;
  if (p.stun > 0 || p.stuck > 0) return;
  if (cell(p.r, p.c) === HOLE) {
    p.stuck = 1.1;
    setMessage('You slipped into the pit! Climbing out…');
    return;
  }
  var below = cell(p.r + 1, p.c);
  if (!supported(p.r, p.c) || below === HOLE) {
    if (below !== BRICK) { p.r += 1; collectGold(); return; }
  }
  if (state.keys.up && movePlayer(-1, 0)) { collectGold(); return; }
  if (state.keys.down && movePlayer(1, 0)) { collectGold(); return; }
  if (state.keys.left && movePlayer(0, -1)) { collectGold(); return; }
  if (state.keys.right && movePlayer(0, 1)) { collectGold(); return; }
}

function update(dt) {
  var p = state.player;
  if (p.invuln > 0) p.invuln -= dt;
  if (p.stuck > 0) p.stuck -= dt;
  if (p.stun > 0) p.stun -= dt;
  flashT = Math.max(0, flashT - dt);

  state.holes.slice().forEach(function (h) {
    h.t -= dt;
    if (h.t <= 0) {
      state.grid[h.r][h.c] = BRICK;
      state.holes.splice(state.holes.indexOf(h), 1);
      state.guards.forEach(function (guard) {
        if (guard.trap > 0 && guard.holeR === h.r && guard.holeC === h.c) {
          guard.trap = 0;
          guard.r = guard.spawn.r;
          guard.c = guard.spawn.c;
        }
      });
    }
  });

  state.guards.forEach(function (guard) {
    if (guard.trap > 0) {
      guard.trap -= dt;
      if (guard.trap <= 0) {
        guard.r = guard.spawn.r;
        guard.c = guard.spawn.c;
      }
    }
  });

  if (state.status === 'playing') {
    state.playerStepAcc += dt;
    while (state.playerStepAcc >= STEP_MS / 1000) {
      state.playerStepAcc -= STEP_MS / 1000;
      playerStep();
      if (state.status !== 'playing') break;
    }
    state.guardAcc += dt;
    while (state.guardAcc >= state.cfg.enemyMs / 1000) {
      state.guardAcc -= state.cfg.enemyMs / 1000;
      guardsStep();
      if (state.status !== 'playing') break;
    }
  }
  updateParticles(dt);
}

/* ---------- particles / flash ---------- */
function addBurst(x, y, color, count) {
  for (var i = 0; i < count; i++) {
    var angle = Math.random() * Math.PI * 2;
    var speed = 30 + Math.random() * 110;
    state.particles.push({
      x: x, y: y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 40,
      life: 0.35 + Math.random() * 0.4,
      max: 0.75,
      color: color,
      size: 2 + Math.random() * 3
    });
  }
}

function updateParticles(dt) {
  state.particles.forEach(function (pt) {
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.vy += 220 * dt;
    pt.life -= dt;
  });
  state.particles = state.particles.filter(function (pt) { return pt.life > 0; });
}

function flash(text, color) {
  flashText = text;
  flashT = 1.1;
  state.flashColor = color;
}

/* ---------- drawing ---------- */
function drawBackdrop(ctx) {
  var g = ctx.createLinearGradient(0, 0, 0, 480);
  g.addColorStop(0, '#0d1420');
  g.addColorStop(0.6, '#182233');
  g.addColorStop(1, '#0b1018');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 640, 480);
  state.stars.forEach(function (star) {
    ctx.globalAlpha = 0.2 + 0.35 * (0.5 + 0.5 * Math.sin(state.time * 2 + star.p));
    ctx.fillStyle = '#9fb8d8';
    ctx.fillRect(star.x, star.y, 2, 2);
  });
  ctx.globalAlpha = 1;
}

function drawBrick(ctx, x, y) {
  ctx.fillStyle = '#8a5a35';
  ctx.fillRect(x, y, CELL, CELL);
  ctx.fillStyle = '#a06a3f';
  ctx.fillRect(x + 2, y + 2, CELL - 4, 8);
  ctx.fillStyle = '#6b4023';
  ctx.fillRect(x + 2, y + CELL - 7, CELL - 4, 5);
  ctx.fillStyle = 'rgba(60,32,14,0.55)';
  ctx.fillRect(x + 13, y + 4, 2, CELL - 8);
  ctx.fillRect(x + 4, y + 15, CELL - 8, 2);
}

function drawLadder(ctx, x, y) {
  ctx.fillStyle = '#d9a13b';
  ctx.fillRect(x + 5, y, 4, CELL);
  ctx.fillRect(x + CELL - 9, y, 4, CELL);
  ctx.fillStyle = '#f0c86a';
  ctx.fillRect(x + 5, y + 5, CELL - 9, 3);
  ctx.fillRect(x + 5, y + 15, CELL - 9, 3);
  ctx.fillRect(x + 5, y + 25, CELL - 9, 3);
}

function drawRope(ctx, x, y) {
  ctx.strokeStyle = '#c7a15d';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x, y + CELL / 2);
  ctx.lineTo(x + CELL, y + CELL / 2);
  ctx.stroke();
  ctx.fillStyle = '#8d6b35';
  ctx.fillRect(x + 3, y + CELL / 2 - 4, 3, 8);
  ctx.fillRect(x + CELL - 6, y + CELL / 2 - 4, 3, 8);
}

function drawHole(ctx, x, y) {
  ctx.fillStyle = '#120c07';
  ctx.beginPath();
  ctx.roundRect(x + 2, y + 3, CELL - 4, CELL - 5, 6);
  ctx.fill();
  ctx.strokeStyle = '#5d3b21';
  ctx.lineWidth = 3;
  ctx.stroke();
}

function drawGold(ctx, x, y, phase) {
  var pulse = 0.6 + 0.4 * Math.sin(state.time * 5 + phase);
  ctx.save();
  ctx.shadowColor = '#ffd166';
  ctx.shadowBlur = 12 * pulse;
  ctx.fillStyle = '#ffd166';
  ctx.beginPath();
  ctx.roundRect(x + 5, y + 13, CELL - 10, 9, 4);
  ctx.fill();
  ctx.fillStyle = '#ffe9a8';
  ctx.fillRect(x + 8, y + 15, CELL - 16, 3);
  ctx.restore();
}

function drawPlayer(ctx) {
  var p = state.player;
  if (p.invuln > 0 && Math.floor(state.time * 12) % 2 === 0) return;
  var x = p.c * CELL + FX, y = p.r * CELL + FY;
  var bob = Math.sin(state.time * 10) * 1.5;
  ctx.save();
  ctx.translate(x + CELL / 2, y + CELL / 2 + bob);
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(0, 13, 11, 4, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#2e8f86';
  ctx.beginPath(); ctx.roundRect(-9, -4, 18, 15, 5); ctx.fill();
  ctx.fillStyle = '#f5c9a0';
  ctx.beginPath(); ctx.arc(0, -11, 7, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffcf4d';
  ctx.beginPath(); ctx.arc(0, -13, 8, Math.PI, Math.PI * 2); ctx.fill();
  ctx.fillRect(-8, -13, 16, 2);
  ctx.fillStyle = '#fff1b8';
  ctx.beginPath(); ctx.arc(0, -16, 2.5, 0, Math.PI * 2); ctx.fill();
  ctx.shadowColor = '#fff1b8'; ctx.shadowBlur = 8;
  ctx.fillStyle = 'rgba(255,241,184,0.55)';
  ctx.beginPath(); ctx.arc(-6, -16, 2, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawGuard(ctx, guard) {
  var sunk = guard.trap > 0;
  var x = guard.c * CELL + FX, y = guard.r * CELL + FY + (sunk ? 12 : 0);
  if (guard.trap <= 0 && Math.floor(state.time * 3) % 2 === 0) y += 1;
  ctx.save();
  ctx.translate(x + CELL / 2, y + CELL / 2);
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(0, 13, 11, 4, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = sunk ? '#7a3040' : '#cf4d57';
  ctx.beginPath(); ctx.roundRect(-9, -6, 18, 17, 6); ctx.fill();
  ctx.fillStyle = '#f5c9a0';
  ctx.beginPath(); ctx.arc(0, -12, 7.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#402020';
  ctx.beginPath(); ctx.arc(-3, -12, 1.8, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(3, -12, 1.8, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = '800 9px "Baloo 2", sans-serif';
  ctx.textAlign = 'center';
  if (sunk) ctx.fillText('!', 0, 4);
  ctx.restore();
}

function draw(ctx) {
  drawBackdrop(ctx);
  state.grid.forEach(function (row, r) {
    row.forEach(function (t, c) {
      var x = c * CELL + FX, y = r * CELL + FY;
      if (t === BRICK) drawBrick(ctx, x, y);
      else if (t === LADDER) drawLadder(ctx, x, y);
      else if (t === ROPE) drawRope(ctx, x, y);
      else if (t === HOLE) drawHole(ctx, x, y);
    });
  });
  state.golds.forEach(function (gold, i) {
    if (gold.taken) return;
    drawGold(ctx, gold.c * CELL + FX, gold.r * CELL + FY, i);
  });
  state.guards.forEach(function (guard) { drawGuard(ctx, guard); });
  drawPlayer(ctx);

  state.particles.forEach(function (pt) {
    ctx.globalAlpha = Math.max(0, pt.life / pt.max);
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.globalAlpha = 1;

  /* subtle frame */
  ctx.strokeStyle = 'rgba(217,161,59,0.35)';
  ctx.lineWidth = 4;
  ctx.strokeRect(FX - 3, FY - 3, COLS * CELL + 6, ROWS * CELL + 6);

  if (flashT > 0) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, flashT * 1.6);
    ctx.font = '800 40px "Baloo 2", "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = state.flashColor || '#ffd166';
    ctx.shadowBlur = 18;
    ctx.fillStyle = '#fff8e6';
    ctx.fillText(flashText, 320, 220);
    ctx.restore();
  }
}

/* ---------- loop ---------- */
function loop(timestamp) {
  rafId = requestAnimationFrame(loop);
  if (!lastTime) lastTime = timestamp;
  var dt = Math.min(0.05, (timestamp - lastTime) / 1000);
  lastTime = timestamp;
  state.time += dt;
  if (!state) return;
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
    if (k === 'ArrowUp' || k === 'w' || k === 'W') { state.keys.up = true; event.preventDefault(); }
    else if (k === 'ArrowDown' || k === 's' || k === 'S') { state.keys.down = true; event.preventDefault(); }
    else if (k === 'ArrowLeft' || k === 'a' || k === 'A') { state.keys.left = true; event.preventDefault(); }
    else if (k === 'ArrowRight' || k === 'd' || k === 'D') { state.keys.right = true; event.preventDefault(); }
    else if (k === 'z' || k === 'Z') { dig(-1); event.preventDefault(); }
    else if (k === 'x' || k === 'X') { dig(1); event.preventDefault(); }
  });
  window.addEventListener('keyup', function (event) {
    var k = event.key;
    if (k === 'ArrowUp' || k === 'w' || k === 'W') state.keys.up = false;
    if (k === 'ArrowDown' || k === 's' || k === 'S') state.keys.down = false;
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
  el.addEventListener('pointerup', function () { action(false); });
  el.addEventListener('pointercancel', function () { action(false); });
  el.addEventListener('pointerleave', function () { action(false); });
}

function bindPads() {
  if (padsBound) return;
  padsBound = true;
  bindPad('pad-up', function (active) { state.keys.up = active; });
  bindPad('pad-down', function (active) { state.keys.down = active; });
  bindPad('pad-left', function (active) { state.keys.left = active; });
  bindPad('pad-right', function (active) { state.keys.right = active; });
  var dl = byId('dig-left'), dr = byId('dig-right');
  if (dl) dl.addEventListener('pointerdown', function (event) { event.preventDefault(); dig(-1); });
  if (dr) dr.addEventListener('pointerdown', function (event) { event.preventDefault(); dig(1); });
}

/* ---------- init ---------- */
function init(diff) {
  if (rafId) cancelAnimationFrame(rafId);
  clearTimeout(state && state.nextTimer);
  var cfg = DIFFS[diff] || DIFFS.medium;
  state = {
    diff: diff in DIFFS ? diff : 'medium',
    cfg: cfg,
    level: 1,
    lives: 3,
    score: 0,
    grid: [],
    golds: [],
    player: null,
    guards: [],
    holes: [],
    particles: [],
    stars: [],
    keys: { up: false, down: false, left: false, right: false },
    status: 'playing',
    time: 0,
    playerStepAcc: 0,
    guardAcc: 0,
    flashColor: '#ffd166'
  };
  for (var i = 0; i < 26; i++) {
    state.stars.push({ x: Math.random() * 640, y: Math.random() * 480, p: Math.random() * 6 });
  }
  buildLevel(1);
  bindKeys();
  bindPads();
  updateStats();
  lastTime = 0;
  flash('LEVEL 1', '#7cf6d8');
  rafId = requestAnimationFrame(loop);
}

initGameFrame({
  title: 'Lode Runner',
  emoji: '⛏️',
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
