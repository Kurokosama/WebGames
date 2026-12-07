/* Snowball Fight — drag to throw at rival kids, duck their snowballs. */
(function () {
  'use strict';

  var W = 900;
  var H = 560;
  var BEST_KEY = 'best-snowball-fight';

  var DIFFS = {
    easy: { time: 55, popMin: 1.35, popMax: 2.5, throwEvery: 3.7, lives: 3, mult: 1.0 },
    medium: { time: 50, popMin: 1.15, popMax: 2.2, throwEvery: 3.1, lives: 3, mult: 1.15 },
    hard: { time: 45, popMin: 0.95, popMax: 1.9, throwEvery: 2.6, lives: 3, mult: 1.3 }
  };

  var OPP_X = [160, 450, 740];
  var OPP_X_HARD = [130, 350, 570, 790];
  var FORT_Y = 366;
  var OPP_Y = 330;
  var PX = 450;
  var PY = 496;
  var HIT_R = 42;

  var state = {
    cfg: DIFFS.easy,
    diff: 'easy',
    phase: 'ready',
    timeLeft: DIFFS.easy.time,
    lives: 3,
    score: 0,
    hits: 0,
    dodges: 0,
    streak: 0,
    best: 0,
    worldT: 0,
    opponents: [],
    snowballs: [],
    incoming: null,
    throwCd: 0,
    player: { x: PX, duck: 0, duckHeld: false, duckStart: -10 },
    drag: { active: false, x: 0, y: 0 },
    flakes: [],
    puffs: [],
    floats: [],
    msg: '',
    msgTimer: 0,
    shake: 0,
    result: null,
    modal: null
  };

  var canvas = null;
  var ctx = null;

  function rand(a, b) { return a + Math.random() * (b - a); }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function el(id) { return document.getElementById(id); }
  function dist(ax, ay, bx, by) { var dx = ax - bx, dy = ay - by; return Math.sqrt(dx * dx + dy * dy); }

  function setText(id, value) {
    var node = el(id);
    if (node) node.textContent = String(value);
  }

  function setHint(text) {
    var h = el('hint');
    if (h) h.textContent = text;
  }

  function showModal(show, title, text) {
    if (show) state.modal = { title: title, text: text, shown: true };
    var m = el('modal');
    if (!m) return;
    var t = el('modal-title');
    var p = el('modal-text');
    if (title && t) t.textContent = title;
    if (text && p) p.textContent = text;
    if (show) m.classList.remove('hidden');
    else m.classList.add('hidden');
  }

  function syncStats() {
    setText('stat-time', Math.max(0, Math.ceil(state.timeLeft)));
    setText('stat-score', state.score);
    setText('stat-hits', state.hits);
    setText('stat-best', state.best);
  }

  function say(text, ms) {
    state.msg = text;
    state.msgTimer = ms || 1.5;
  }

  function floatText(text, x, y, color) {
    state.floats.push({ text: text, x: x, y: y, life: 0.95, max: 0.95, color: color || '#ffffff' });
  }

  function puff(x, y, color, count) {
    for (var i = 0; i < (count || 10); i++) {
      state.puffs.push({
        x: x, y: y,
        vx: rand(-150, 150),
        vy: rand(-190, -40),
        r: rand(2, 5.5),
        life: rand(0.35, 0.7),
        max: 0.7,
        color: color || '#ffffff'
      });
    }
  }

  function makeFlakes() {
    state.flakes = [];
    for (var i = 0; i < 40; i++) {
      state.flakes.push({ x: rand(0, W), y: rand(0, H), r: rand(1, 3.2), v: rand(18, 46), sway: rand(0, 6) });
    }
  }

  function makeOpponents() {
    var xs = state.diff === 'hard' ? OPP_X_HARD : OPP_X;
    state.opponents = [];
    for (var i = 0; i < xs.length; i++) {
      state.opponents.push({
        x: xs[i],
        up: true,
        t: rand(state.cfg.popMin, state.cfg.popMax),
        hat: ['#e0455f', '#f2a03d', '#4d9de0', '#9b6fd6'][i % 4],
        scarf: ['#ffd166', '#7bdff2', '#f78c6b', '#c7f9cc'][i % 4],
        throwT: state.cfg.throwEvery + rand(0, 0.8)
      });
    }
  }

  function newGame(diffKey) {
    var key = DIFFS[diffKey] ? diffKey : (DIFFS[state.diff] ? state.diff : 'easy');
    state.diff = key;
    state.cfg = DIFFS[key];
    state.phase = 'playing';
    state.timeLeft = state.cfg.time;
    state.lives = state.cfg.lives;
    state.score = 0;
    state.hits = 0;
    state.dodges = 0;
    state.streak = 0;
    state.worldT = 0;
    state.snowballs = [];
    state.incoming = null;
    state.throwCd = 0;
    state.player = { x: PX, duck: 0, duckHeld: false, duckStart: -10 };
    state.drag = { active: false, x: 0, y: 0 };
    state.puffs = [];
    state.floats = [];
    state.msg = '';
    state.msgTimer = 0;
    state.shake = 0;
    state.result = null;
    state.modal = null;
    setDucking(false);
    makeFlakes();
    makeOpponents();
    showModal(false);
    syncStats();
    setHint('Drag from your kid to aim, release to throw — hold Duck when a snowball flies at you!');
  }

  function setDucking(on) {
    state.player.duckHeld = !!on;
    if (on) state.player.duckStart = state.worldT;
    var btn = el('snow-duck');
    if (btn) {
      if (on) btn.classList.add('active');
      else btn.classList.remove('active');
    }
  }

  function ducking() {
    return state.player.duck > 0.45;
  }

  function hitChance(progress) {
    return progress >= 0.72;
  }

  function hurtBall(ball) {
    if (ducking()) {
      state.dodges += 1;
      var perfect = state.worldT - state.player.duckStart <= 0.55;
      var gain = 40 + (perfect ? 30 : 0);
      state.score += gain;
      puff(state.player.x, PY - 40, '#dff4ff', 14);
      floatText((perfect ? 'PERFECT DODGE +' : '🛡️ Dodged +') + gain, state.player.x, PY - 90, '#bfe9ff');
      say(perfect ? '💫 Perfect dodge!' : '🛡️ Dodged it!', 1.2);
      syncStats();
    } else {
      state.lives -= 1;
      state.streak = 0;
      state.shake = 0.4;
      puff(state.player.x, PY - 46, '#ffffff', 18);
      say('❄️ Splat! −1 ❤️', 1.4);
      syncStats();
      if (state.lives <= 0) finish(false);
    }
    var fromX = ball ? ball.sx : PX;
    state.incoming = null;
    return fromX;
  }

  function finish(won) {
    if (state.phase === 'over') return;
    state.phase = 'over';
    state.player.duckHeld = false;
    var raw = state.score + (won ? Math.round(state.timeLeft * 5) : 0);
    var finalScore = Math.round(raw * state.cfg.mult);
    if (finalScore > state.best) {
      state.best = finalScore;
      try { localStorage.setItem(BEST_KEY, String(state.best)); } catch (e) {}
    }
    var title = '❄️ Nice Throw!';
    if (finalScore >= 1600) title = '🏆 Snowball Champion!';
    else if (finalScore >= 900) title = '✨ Snowball Star!';
    var text = 'You scored ' + finalScore + ' points with ' + state.hits + ' hits, ' + state.dodges +
      ' dodges and a best streak of ' + state.streak + '. Best: ' + state.best + '.';
    state.result = { score: finalScore, hits: state.hits, dodges: state.dodges, won: !!won };
    showModal(true, title, text);
    syncStats();
  }

  function update(dt) {
    if (state.phase !== 'playing') return;
    if (dt > 0.05) dt = 0.05;
    state.worldT += dt;
    state.timeLeft -= dt;
    state.throwCd = Math.max(0, state.throwCd - dt);
    state.shake = Math.max(0, state.shake - dt);
    state.msgTimer = Math.max(0, state.msgTimer - dt);

    // player duck animation
    var target = state.player.duckHeld ? 1 : 0;
    state.player.duck += (target - state.player.duck) * Math.min(1, dt * 14);

    // opponents pop up/down
    for (var i = 0; i < state.opponents.length; i++) {
      var opp = state.opponents[i];
      opp.t -= dt;
      if (opp.t <= 0) {
        opp.up = !opp.up;
        opp.t = opp.up ? rand(state.cfg.popMin, state.cfg.popMax) * 0.6 : rand(state.cfg.popMin, state.cfg.popMax);
      }
      opp.throwT -= dt;
    }

    // rivals throw at the player
    if (!state.incoming) {
      var throwers = [];
      for (var j = 0; j < state.opponents.length; j++) {
        if (state.opponents[j].up && state.opponents[j].throwT <= 0) throwers.push(state.opponents[j]);
      }
      if (throwers.length) {
        var thrower = throwers[Math.floor(Math.random() * throwers.length)];
        thrower.throwT = state.cfg.throwEvery + rand(0, 1.0);
        state.incoming = {
          sx: thrower.x, sy: OPP_Y - 16,
          tx: PX, ty: PY - 50,
          t: 0, dur: state.diff === 'hard' ? 0.85 : 1.0,
          ball: true
        };
        say('⚠️ Incoming snowball — DUCK!', 1.0);
      }
    }

    // incoming flight
    if (state.incoming) {
      var inc = state.incoming;
      inc.t += dt;
      var progress = clamp(inc.t / inc.dur, 0, 1);
      if (progress >= 1) {
        hurtBall(inc);
      }
    }

    // thrown snowballs
    for (var b = state.snowballs.length - 1; b >= 0; b--) {
      var ball = state.snowballs[b];
      ball.vy += 560 * dt;
      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;
      ball.life -= dt;
      var hit = false;
      for (var o = 0; o < state.opponents.length; o++) {
        var targetOpp = state.opponents[o];
        if (!targetOpp.up) continue;
        if (dist(ball.x, ball.y, targetOpp.x, OPP_Y - 6) < HIT_R) {
          hit = true;
          state.hits += 1;
          state.streak += 1;
          var gain = 120 + Math.min(100, (state.streak - 1) * 25);
          state.score += gain;
          targetOpp.up = false;
          targetOpp.t = rand(state.cfg.popMin, state.cfg.popMax);
          puff(targetOpp.x, OPP_Y - 4, '#ffffff', 16);
          floatText('+' + gain + (state.streak > 1 ? ' · streak ' + state.streak : ''), targetOpp.x, OPP_Y - 70, '#fdf6c8');
          say(state.streak >= 3 ? '🔥 ' + state.streak + ' in a row!' : '💥 Snowball hit!', 1.0);
          syncStats();
          break;
        }
      }
      if (hit || ball.life <= 0 || ball.y > H + 60 || ball.x < -60 || ball.x > W + 60) {
        state.snowballs.splice(b, 1);
      }
    }

    // snowflakes
    for (var f = 0; f < state.flakes.length; f++) {
      var flake = state.flakes[f];
      flake.y += flake.v * dt;
      flake.x += Math.sin(state.worldT * 1.4 + flake.sway) * 8 * dt;
      if (flake.y > H + 6) { flake.y = -6; flake.x = rand(0, W); }
    }

    // puffs + floats
    for (var p = state.puffs.length - 1; p >= 0; p--) {
      var pf = state.puffs[p];
      pf.x += pf.vx * dt;
      pf.y += pf.vy * dt;
      pf.vy += 200 * dt;
      pf.life -= dt;
      if (pf.life <= 0) state.puffs.splice(p, 1);
    }
    for (var f2 = state.floats.length - 1; f2 >= 0; f2--) {
      state.floats[f2].y -= 50 * dt;
      state.floats[f2].life -= dt;
      if (state.floats[f2].life <= 0) state.floats.splice(f2, 1);
    }

    syncStats();

    if (state.timeLeft <= 0) {
      state.timeLeft = 0;
      finish(state.lives > 0);
    }
  }

  // ================= actions =================
  function startDrag(x, y) {
    state.drag.active = true;
    state.drag.x = x;
    state.drag.y = y;
  }

  function moveDrag(x, y) {
    if (!state.drag.active) return;
    state.drag.x = x;
    state.drag.y = y;
  }

  function cancelDrag() {
    state.drag.active = false;
  }

  function throwDirection(dx, dy) {
    var len = Math.sqrt(dx * dx + dy * dy);
    if (len < 24) return null;
    var speed = 500 + Math.min(320, len * 1.05);
    return { vx: (dx / len) * speed, vy: (dy / len) * speed, power: clamp(len / 320, 0, 1) };
  }

  function endDrag() {
    if (!state.drag.active) return false;
    var dx = state.drag.x - PX;
    var dy = state.drag.y - (PY - 40);
    state.drag.active = false;
    return throwBall(dx, dy);
  }

  function throwBall(dx, dy) {
    if (state.phase !== 'playing') return false;
    if (state.throwCd > 0) return false;
    var shot = throwDirection(dx, dy);
    if (!shot) return false;
    state.throwCd = 0.28;
    state.snowballs.push({
      x: PX + dx / (Math.abs(dx) + Math.abs(dy) + 1) * 18,
      y: PY - 42,
      vx: shot.vx,
      vy: shot.vy,
      life: 2.2
    });
    say('❄️ Throw!', 0.5);
    return true;
  }

  // ================= drawing =================
  function drawPine(x, baseY, s) {
    ctx.fillStyle = '#2c4a63';
    ctx.beginPath();
    for (var i = 0; i < 3; i++) {
      var w = (46 - i * 12) * s;
      var y = baseY - i * 34 * s;
      ctx.moveTo(x - w, y);
      ctx.lineTo(x, y - 46 * s);
      ctx.lineTo(x + w, y);
      ctx.closePath();
    }
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    for (var t = 0; t < 3; t++) {
      ctx.beginPath();
      ctx.arc(x - 16 * s + t * 16 * s, baseY - (12 + t * 30) * s, 5 * s, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawOpponent(opp) {
    if (!opp.up) {
      // little hat peeking
      ctx.fillStyle = opp.hat;
      ctx.beginPath();
      ctx.ellipse(opp.x, FORT_Y - 6, 16, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    var y = OPP_Y;
    // body / coat behind the fort
    ctx.fillStyle = '#3b6ea5';
    ctx.beginPath();
    ctx.roundRect(opp.x - 20, y + 10, 40, 42, 12);
    ctx.fill();
    // scarf
    ctx.fillStyle = opp.scarf;
    ctx.beginPath();
    ctx.roundRect(opp.x - 15, y + 14, 30, 9, 4);
    ctx.fill();
    // head
    ctx.fillStyle = '#f6c9a6';
    ctx.beginPath();
    ctx.arc(opp.x, y - 4, 17, 0, Math.PI * 2);
    ctx.fill();
    // beanie
    ctx.fillStyle = opp.hat;
    ctx.beginPath();
    ctx.arc(opp.x, y - 10, 18, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(opp.x - 19, y - 12, 38, 7);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(opp.x + 2, y - 26, 5, 0, Math.PI * 2);
    ctx.fill();
    // face
    ctx.fillStyle = '#2a2a35';
    ctx.beginPath();
    ctx.arc(opp.x - 6, y - 4, 2.2, 0, Math.PI * 2);
    ctx.arc(opp.x + 6, y - 4, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#b25a4a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(opp.x, y + 1, 5, 0.2, Math.PI - 0.2);
    ctx.stroke();
    // raised arm with snowball
    ctx.strokeStyle = '#3b6ea5';
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(opp.x + 14, y + 20);
    ctx.lineTo(opp.x + 32, y - 6 + Math.sin(state.worldT * 6 + opp.x) * 4);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(opp.x + 34, y - 10 + Math.sin(state.worldT * 6 + opp.x) * 4, 7, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawPlayer() {
    var px = state.player.x;
    var py = PY + state.player.duck * 30;
    var squash = state.player.duck * 0.12;
    // shadow
    ctx.fillStyle = 'rgba(58, 84, 122, 0.25)';
    ctx.beginPath();
    ctx.ellipse(px, H - 26, 54, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    // body coat (back view)
    ctx.fillStyle = '#d0473f';
    ctx.beginPath();
    ctx.ellipse(px, py + 26, 40 - squash * 40, 40 + squash * 12, 0, 0, Math.PI * 2);
    ctx.fill();
    // arms raised
    ctx.strokeStyle = '#b93c35';
    ctx.lineWidth = 13;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(px - 28, py + 8);
    ctx.lineTo(px - 46, py - 18 + state.player.duck * 14);
    ctx.moveTo(px + 28, py + 8);
    ctx.lineTo(px + 46, py - 18 + state.player.duck * 14);
    ctx.stroke();
    // mittens
    ctx.fillStyle = '#ffd7d2';
    ctx.beginPath();
    ctx.arc(px - 48, py - 20 + state.player.duck * 14, 9, 0, Math.PI * 2);
    ctx.arc(px + 48, py - 20 + state.player.duck * 14, 9, 0, Math.PI * 2);
    ctx.fill();
    // snowball in hand when idle
    if (state.throwCd <= 0.05 && state.phase === 'playing') {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(px + 50, py - 26 + state.player.duck * 14, 8, 0, Math.PI * 2);
      ctx.fill();
    }
    // head + hat
    ctx.fillStyle = '#f6c9a6';
    ctx.beginPath();
    ctx.arc(px, py - 22, 24 - squash * 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3f7fbf';
    ctx.beginPath();
    ctx.arc(px, py - 25, 25 - squash * 10, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(px - 26, py - 27, 52, 9);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(px, py - 48 + state.player.duck * 10, 8, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawAim() {
    if (!state.drag.active) return;
    var dx = state.drag.x - PX;
    var dy = state.drag.y - (PY - 40);
    var shot = throwDirection(dx, dy);
    if (!shot) return;
    var sx = PX, sy = PY - 42;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
    var vx = shot.vx, vy = shot.vy, x = sx, y = sy;
    for (var i = 0; i < 28; i++) {
      vy += 560 * 0.045;
      x += vx * 0.045;
      y += vy * 0.045;
      if (y > H) break;
      ctx.beginPath();
      ctx.arc(x, y, Math.max(1.6, 4 - i * 0.09), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(state.drag.x, state.drag.y, 16 + shot.power * 10, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.font = '700 14px "Nunito", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('POWER ' + Math.round(shot.power * 100) + '%', state.drag.x, state.drag.y - 32);
  }

  function draw() {
    if (!ctx) return;
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    if (state.shake > 0) ctx.translate(rand(-4, 4) * state.shake * 4, rand(-4, 4) * state.shake * 4);

    // dusk sky
    var sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#1f2c4d');
    sky.addColorStop(0.5, '#46608f');
    sky.addColorStop(1, '#c8dcf2');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    // moon + stars
    ctx.fillStyle = 'rgba(240, 248, 255, 0.85)';
    ctx.beginPath();
    ctx.arc(744, 84, 36, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(31, 44, 77, 0.18)';
    ctx.beginPath();
    ctx.arc(732, 74, 9, 0, Math.PI * 2);
    ctx.arc(756, 96, 6, 0, Math.PI * 2);
    ctx.fill();
    for (var st = 0; st < 26; st++) {
      var sx = (st * 137.5) % W;
      var sy = 20 + ((st * 71) % 190);
      var tw = 0.4 + Math.abs(Math.sin(state.worldT * 2 + st)) * 0.6;
      ctx.fillStyle = 'rgba(255, 255, 255, ' + tw.toFixed(2) + ')';
      ctx.beginPath();
      ctx.arc(sx, sy, 1.6, 0, Math.PI * 2);
      ctx.fill();
    }

    // distant snow hills
    ctx.fillStyle = '#b9cfe7';
    ctx.beginPath();
    ctx.ellipse(200, 428, 320, 110, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#a6c1de';
    ctx.beginPath();
    ctx.ellipse(700, 438, 360, 120, 0, 0, Math.PI * 2);
    ctx.fill();

    // pines
    drawPine(70, 380, 1.0);
    drawPine(840, 384, 0.85);
    drawPine(120, 350, 0.6);

    // snow ground
    ctx.fillStyle = '#eef6ff';
    ctx.beginPath();
    ctx.moveTo(0, 404);
    for (var gx = 0; gx <= W; gx += 60) {
      ctx.quadraticCurveTo(gx + 30, 392, gx + 60, 404);
    }
    ctx.lineTo(W, H);
    ctx.lineTo(0, H);
    ctx.closePath();
    ctx.fill();

    // forts
    var fortXs = state.opponents.length ? state.opponents.map(function (o) { return o.x; }) : OPP_X;
    for (var fi = 0; fi < fortXs.length; fi++) {
      var fx = fortXs[fi];
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(fx, FORT_Y + 12, 84, 42, 0, Math.PI, 0);
      ctx.lineTo(fx + 84, FORT_Y + 40);
      ctx.lineTo(fx - 84, FORT_Y + 40);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#d8e8f7';
      ctx.beginPath();
      ctx.ellipse(fx, FORT_Y + 20, 84, 24, 0, 0, Math.PI);
      ctx.fill();
      // snowball pile
      ctx.fillStyle = '#f4faff';
      ctx.beginPath();
      ctx.arc(fx - 46, FORT_Y + 26, 10, 0, Math.PI * 2);
      ctx.arc(fx - 30, FORT_Y + 32, 8, 0, Math.PI * 2);
      ctx.fill();
    }

    // opponents behind forts
    for (var oi = 0; oi < state.opponents.length; oi++) drawOpponent(state.opponents[oi]);

    // player
    drawPlayer();

    // thrown snowballs
    for (var bi = 0; bi < state.snowballs.length; bi++) {
      var ball = state.snowballs[bi];
      ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.beginPath();
      ctx.arc(ball.x - ball.vx * 0.03, ball.y - ball.vy * 0.03, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(ball.x, ball.y, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(173, 204, 232, 0.8)';
      ctx.beginPath();
      ctx.arc(ball.x + 3, ball.y + 3, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    // incoming snowball
    if (state.incoming) {
      var inc = state.incoming;
      var progress = clamp(inc.t / inc.dur, 0, 1);
      var ix = inc.sx + (inc.tx - inc.sx) * progress;
      var iy = inc.sy + (inc.ty - inc.sy) * progress - Math.sin(progress * Math.PI) * 70;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.beginPath();
      ctx.arc(ix - 12, iy + 16, 8, 0, Math.PI * 2);
      ctx.arc(ix - 22, iy + 32, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(ix, iy, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(160, 196, 230, 0.85)';
      ctx.beginPath();
      ctx.arc(ix + 4, iy + 4, 4, 0, Math.PI * 2);
      ctx.fill();
      if (progress > 0.55) {
        ctx.globalAlpha = 0.55 + Math.sin(state.worldT * 20) * 0.45;
        ctx.fillStyle = '#ff5b5b';
        ctx.font = '900 30px "Nunito", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('DUCK!', state.player.x, PY - 120);
        ctx.globalAlpha = 1;
      }
    }

    // aim preview
    if (state.drag.active) drawAim();

    // snowflakes
    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    for (var f = 0; f < state.flakes.length; f++) {
      var flake = state.flakes[f];
      ctx.beginPath();
      ctx.arc(flake.x, flake.y, flake.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // puffs
    for (var p = 0; p < state.puffs.length; p++) {
      var pf = state.puffs[p];
      ctx.globalAlpha = Math.max(0, pf.life / pf.max);
      ctx.fillStyle = pf.color;
      ctx.beginPath();
      ctx.arc(pf.x, pf.y, pf.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // floats
    for (var f3 = 0; f3 < state.floats.length; f3++) {
      var ft = state.floats[f3];
      ctx.globalAlpha = Math.max(0, ft.life / ft.max);
      ctx.fillStyle = ft.color;
      ctx.font = '800 21px "Nunito", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(ft.text, ft.x, ft.y);
    }
    ctx.globalAlpha = 1;

    // hearts
    for (var h = 0; h < 3; h++) {
      ctx.globalAlpha = h < state.lives ? 1 : 0.25;
      ctx.font = '26px "Segoe UI Emoji", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('❤️', 18 + h * 34, 42);
    }
    ctx.globalAlpha = 1;

    // timer bar
    var barW = 210, barX = W - barW - 24, barY = 24;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
    ctx.beginPath();
    ctx.roundRect(barX, barY, barW, 18, 9);
    ctx.fill();
    var frac = state.cfg.time ? clamp(state.timeLeft / state.cfg.time, 0, 1) : 0;
    ctx.fillStyle = frac > 0.3 ? '#6ed4a3' : '#ff6b6b';
    ctx.beginPath();
    ctx.roundRect(barX, barY, Math.max(8, barW * frac), 18, 9);
    ctx.fill();
    ctx.fillStyle = 'rgba(14, 30, 52, 0.55)';
    ctx.beginPath();
    ctx.roundRect(barX + barW - 128, barY + 24, 128, 22, 11);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 13px "Nunito", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('SNOW  ' + Math.max(0, Math.ceil(state.timeLeft)) + 's', barX + barW - 8, barY + 40);

    // streak pill
    if (state.streak > 1) {
      ctx.fillStyle = 'rgba(255, 200, 90, 0.92)';
      ctx.beginPath();
      ctx.roundRect(24, 58, 128, 32, 16);
      ctx.fill();
      ctx.fillStyle = '#5b3b00';
      ctx.font = '800 15px "Nunito", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('🔥 Streak ' + state.streak, 88, 80);
    }

    // message pill
    if (state.msgTimer > 0) {
      ctx.globalAlpha = clamp(state.msgTimer * 2, 0, 1);
      ctx.fillStyle = 'rgba(16, 34, 56, 0.86)';
      ctx.beginPath();
      ctx.roundRect(280, 16, 340, 42, 21);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 17px "Nunito", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(state.msg, 450, 43);
      ctx.globalAlpha = 1;
    }

    if (state.phase === 'ready') {
      ctx.fillStyle = 'rgba(16, 30, 52, 0.5)';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 30px "Nunito", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Drag to throw — hold Duck to dodge!', W / 2, H / 2 - 8);
      ctx.font = '600 18px "Nunito", sans-serif';
      ctx.fillText('Hit the rival kids while they peek over their forts!', W / 2, H / 2 + 30);
    }
    ctx.restore();
  }

  // ================= boot =================
  function boot() {
    var cvs = el('game-canvas');
    if (cvs && cvs.getContext) {
      canvas = cvs;
      ctx = cvs.getContext('2d');
    }
    state.best = 0;
    try {
      var saved = localStorage.getItem(BEST_KEY);
      if (saved) state.best = Number(saved) || 0;
    } catch (e) {}

    if (canvas) {
      canvas.addEventListener('pointerdown', function (e) {
        e.preventDefault();
        var rect = canvas.getBoundingClientRect();
        var x = (e.clientX - rect.left) * (W / rect.width);
        var y = (e.clientY - rect.top) * (H / rect.height);
        startDrag(x, y);
      });
      canvas.addEventListener('pointermove', function (e) {
        if (!state.drag.active) return;
        var rect = canvas.getBoundingClientRect();
        moveDrag((e.clientX - rect.left) * (W / rect.width), (e.clientY - rect.top) * (H / rect.height));
      });
      canvas.addEventListener('pointerup', function () { endDrag(); });
      canvas.addEventListener('pointercancel', function () { cancelDrag(); });
    }

    var duckBtn = el('snow-duck');
    if (duckBtn) {
      duckBtn.addEventListener('pointerdown', function (e) { e.preventDefault(); setDucking(true); });
      duckBtn.addEventListener('pointerup', function () { setDucking(false); });
      duckBtn.addEventListener('pointercancel', function () { setDucking(false); });
      duckBtn.addEventListener('pointerleave', function () { setDucking(false); });
    }
    window.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
        e.preventDefault();
        setDucking(true);
      }
    });
    window.addEventListener('keyup', function (e) {
      if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
        e.preventDefault();
        setDucking(false);
      }
    });

    if (typeof window.initGameFrame === 'function') {
      window.initGameFrame({
        title: '❄️ Snowball Fight',
        emoji: '❄️',
        difficulties: [
          { key: 'easy', label: 'Easy', emoji: '🙂' },
          { key: 'medium', label: 'Medium', emoji: '😀' },
          { key: 'hard', label: 'Hard', emoji: '😤' }
        ],
        defaultDifficulty: 'easy',
        onDifficulty: function (key) { newGame(key); },
        onRestart: function () { newGame(state.diff); }
      });
    }

    newGame('easy');

    var lastNow = 0;
    function loop(now) {
      if (!lastNow) lastNow = now;
      var dt = Math.min(0.05, (now - lastNow) / 1000);
      lastNow = now;
      update(dt);
      draw();
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(loop);
    }
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(loop);
  }

  window.__snow = {
    state: state,
    init: newGame,
    newGame: newGame,
    update: update,
    draw: draw,
    startDrag: startDrag,
    moveDrag: moveDrag,
    endDrag: endDrag,
    cancelDrag: cancelDrag,
    throwBall: throwBall,
    setDucking: setDucking,
    finish: finish,
    hurtBall: hurtBall,
    cfg: DIFFS,
    W: W,
    H: H,
    PX: PX,
    PY: PY,
    OPP_Y: OPP_Y
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
