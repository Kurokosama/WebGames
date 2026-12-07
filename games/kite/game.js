/* Kite Flying — hold to climb against gusty wind, collect stars and thread rings. */
(function () {
  'use strict';

  var W = 900;
  var H = 560;
  var BEST_KEY = 'best-kite';
  var GROUND = H - 46;

  var DIFFS = {
    easy: { time: 55, lift: 980, gravity: 540, gust: 0.50, speed: 72, spawn: 1.15, mult: 1.0 },
    medium: { time: 50, lift: 1080, gravity: 600, gust: 0.68, speed: 86, spawn: 1.00, mult: 1.15 },
    hard: { time: 45, lift: 1180, gravity: 660, gust: 0.85, speed: 100, spawn: 0.86, mult: 1.3 }
  };

  var state = {
    cfg: DIFFS.easy,
    diff: 'easy',
    phase: 'ready',
    timeLeft: DIFFS.easy.time,
    lives: 3,
    score: 0,
    best: 0,
    altitude: 0,
    distance: 0,
    kx: 260,
    ky: 240,
    vy: 0,
    tilt: 0,
    invuln: 0,
    worldT: 0,
    spawnT: 0,
    holding: false,
    stars: [],
    gates: [],
    crows: [],
    puffs: [],
    floats: [],
    clouds: [],
    msg: '',
    msgTimer: 0,
    shake: 0,
    result: null,
    modal: null
  };

  var canvas = null;
  var ctx = null;
  var lastSyncedScore = -1;

  function rand(a, b) { return a + Math.random() * (b - a); }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function el(id) { return document.getElementById(id); }

  function makeClouds() {
    state.clouds = [];
    for (var i = 0; i < 9; i++) {
      state.clouds.push({
        x: rand(0, W + 200),
        y: rand(40, 250),
        s: rand(0.55, 1.25),
        v: rand(6, 16)
      });
    }
  }

  function resetBalloonDecor() {
    state.stars = [];
    state.gates = [];
    state.crows = [];
    state.puffs = [];
    state.floats = [];
    state.msg = '';
    state.msgTimer = 0;
    state.shake = 0;
  }

  function newGame(diffKey) {
    var key = DIFFS[diffKey] ? diffKey : (DIFFS[state.diff] ? state.diff : 'easy');
    state.diff = key;
    state.cfg = DIFFS[key];
    state.phase = 'playing';
    state.timeLeft = state.cfg.time;
    state.lives = 3;
    state.score = 0;
    state.altitude = 0;
    state.distance = 0;
    state.kx = 260;
    state.ky = 250;
    state.vy = -40;
    state.tilt = 0;
    state.invuln = 0;
    state.worldT = 0;
    state.spawnT = 0;
    state.holding = false;
    state.result = null;
    state.modal = null;
    resetBalloonDecor();
    makeClouds();
    showModal(false);
    syncStats(true);
    setHint('Hold to pull the string and climb — let go to glide down!');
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

  function syncStats(force) {
    if (!force && state.score === lastSyncedScore) {
      // still keep time / height fresh on the cheap
      setText('stat-time', Math.ceil(state.timeLeft));
      setText('stat-distance', state.altitude);
      return;
    }
    lastSyncedScore = state.score;
    setText('stat-time', Math.max(0, Math.ceil(state.timeLeft)));
    setText('stat-score', state.score);
    setText('stat-distance', state.altitude);
    setText('stat-best', state.best);
  }

  function setText(id, value) {
    var node = el(id);
    if (node) node.textContent = String(value);
  }

  function floatText(text, x, y, color) {
    state.floats.push({ text: text, x: x, y: y, life: 0.9, max: 0.9, color: color || '#fff6c4' });
  }

  function say(text, ms) {
    state.msg = text;
    state.msgTimer = ms || 1.6;
  }

  function spawnStar() {
    state.stars.push({ x: W + 50, y: rand(100, 340), r: 17, spin: rand(0, Math.PI * 2), got: false });
  }

  function spawnGate() {
    state.gates.push({ x: W + 70, y: rand(120, 320), r: 46, got: false });
  }

  function spawnCrow() {
    state.crows.push({
      x: W + 50,
      y: rand(95, 350),
      flap: rand(0, Math.PI * 2),
      wob: rand(0, Math.PI * 2),
      vx: -(state.cfg.speed * 1.3 + rand(0, 26))
    });
  }

  function setHolding(on) {
    state.holding = !!on;
    var btn = el('kite-hold');
    if (btn) {
      if (on) btn.classList.add('active');
      else btn.classList.remove('active');
    }
  }

  function hurt() {
    if (state.invuln > 0) return;
    state.lives -= 1;
    state.invuln = 1.5;
    state.vy += 150;
    state.shake = 0.35;
    if (state.lives <= 0) {
      say('💔 The kite tumbled!', 1.4);
      finish(false);
    } else {
      say('🐦 A crow clipped your kite! −1 ❤️', 1.6);
    }
  }

  function finish(won) {
    if (state.phase === 'over') return;
    state.phase = 'over';
    state.holding = false;
    var raw = state.score + state.altitude * 2 + (won ? Math.round(state.timeLeft * 6) : 0);
    var finalScore = Math.round(raw * state.cfg.mult);
    if (finalScore > state.best) {
      state.best = finalScore;
      try { localStorage.setItem(BEST_KEY, String(state.best)); } catch (e) {}
    }
    var title = '🪁 Nice Flight!';
    if (finalScore >= 1500) title = '🏆 Sky Kite Master!';
    else if (finalScore >= 850) title = '✨ Kite Pilot!';
    var text = 'You scored ' + finalScore + ' points flying ' + Math.round(state.distance) + 'm and reaching ' + state.altitude +
      'm of height. Best: ' + state.best + '.';
    state.result = { score: finalScore, altitude: state.altitude, distance: Math.round(state.distance), won: !!won };
    showModal(true, title, text);
    syncStats(true);
  }

  function update(dt) {
    if (state.phase !== 'playing') return;
    if (dt > 0.05) dt = 0.05;

    state.worldT += dt;
    state.timeLeft -= dt;
    state.invuln = Math.max(0, state.invuln - dt);
    state.msgTimer = Math.max(0, state.msgTimer - dt);
    state.shake = Math.max(0, state.shake - dt);

    // ---- flight physics ----
    var gust = Math.sin(state.worldT * 1.35) * Math.sin(state.worldT * 0.47 + 1.1) * state.cfg.gust * 620;
    if (state.holding) state.vy -= (state.cfg.lift + Math.abs(gust) * 0.35) * dt;
    else state.vy += state.cfg.gravity * dt;
    state.vy += gust * dt * 0.55;
    state.vy *= 0.986;
    state.vy = clamp(state.vy, -640, 520);
    state.ky += state.vy * dt;
    if (state.ky < 78) { state.ky = 78; state.vy = Math.max(0, state.vy * 0.4); }
    if (state.ky > 392) { state.ky = 392; state.vy = Math.min(0, state.vy * 0.4); }

    state.kx = 260 + Math.sin(state.worldT * 0.9) * 24 + (state.holding ? 10 : 0);
    state.tilt = clamp(state.vy / 700, -0.5, 0.5) * 0.8 + Math.sin(state.worldT * 1.7) * 0.06;
    state.altitude = Math.max(0, Math.round((392 - state.ky) / 8));
    state.distance += state.cfg.speed * dt * 0.35;

    // ---- spawns ----
    state.spawnT += dt;
    var interval = state.cfg.spawn;
    if (state.spawnT >= interval) {
      state.spawnT = 0;
      var roll = Math.random();
      if (roll < 0.62) spawnStar();
      else if (roll < 0.84) spawnGate();
      else spawnCrow();
      if (state.cfg.spawn < 1.0 && Math.random() < 0.25) spawnStar();
    }
    if (state.crows.length < 1 + (state.diff === 'hard' ? 1 : 0) && Math.random() < 0.004) spawnCrow();

    // ---- clouds drift ----
    for (var c = 0; c < state.clouds.length; c++) {
      var cloud = state.clouds[c];
      cloud.x -= (cloud.v + state.cfg.speed * 0.10) * dt;
      if (cloud.x < -220) {
        cloud.x = W + 120;
        cloud.y = rand(40, 250);
        cloud.s = rand(0.55, 1.25);
      }
    }

    // ---- stars ----
    for (var s = state.stars.length - 1; s >= 0; s--) {
      var star = state.stars[s];
      star.x -= state.cfg.speed * dt;
      star.spin += dt * 2.2;
      if (!star.got) {
        var sdx = star.x - state.kx, sdy = star.y - state.ky;
        if (Math.sqrt(sdx * sdx + sdy * sdy) < star.r + 30) {
          star.got = true;
          state.score += 40;
          puff(star.x, star.y, '#ffe066');
          floatText('+40', star.x, star.y - 8, '#fff2a8');
          syncStats();
        }
      }
      if (star.x < -80) state.stars.splice(s, 1);
    }

    // ---- gates ----
    for (var g = state.gates.length - 1; g >= 0; g--) {
      var gate = state.gates[g];
      gate.x -= state.cfg.speed * dt;
      if (state.kx > gate.x - 5 && state.kx < gate.x + 26) {
        var gdist = Math.abs(gate.y - state.ky);
        if (gdist < 36) {
          if (!gate.got) {
            gate.got = true;
            state.score += 100;
            puff(gate.x, gate.y, '#9cf6c6');
            floatText('+100 ring!', gate.x, gate.y - 20, '#c8ffe2');
            say('💚 Nice ring!', 1.0);
            syncStats();
          }
        } else if (gdist < gate.r + 24) {
          say('💨 Missed the ring — steer through the middle!', 1.1);
        }
      }
      if (gate.x < -100) state.gates.splice(g, 1);
    }

    // ---- crows ----
    for (var k = state.crows.length - 1; k >= 0; k--) {
      var crow = state.crows[k];
      crow.x += crow.vx * dt;
      crow.wob += dt * 3.4;
      crow.flap += dt * 13;
      if (Math.abs(crow.x - state.kx) < 52 && Math.abs(crow.y - state.ky) < 40) {
        state.crows.splice(k, 1);
        puff(crow.x, crow.y, '#5a5a6e');
        hurt();
        syncStats(true);
        continue;
      }
      if (crow.x < -80) state.crows.splice(k, 1);
    }

    // ---- puffs & floats ----
    for (var p = state.puffs.length - 1; p >= 0; p--) {
      var puffObj = state.puffs[p];
      puffObj.x += puffObj.vx * dt;
      puffObj.y += puffObj.vy * dt;
      puffObj.vy += 120 * dt;
      puffObj.life -= dt;
      if (puffObj.life <= 0) state.puffs.splice(p, 1);
    }
    for (var f = state.floats.length - 1; f >= 0; f--) {
      state.floats[f].y -= 46 * dt;
      state.floats[f].life -= dt;
      if (state.floats[f].life <= 0) state.floats.splice(f, 1);
    }

    syncStats();

    if (state.timeLeft <= 0) {
      state.timeLeft = 0;
      finish(state.lives > 0);
    }
  }

  function puff(x, y, color) {
    for (var i = 0; i < 8; i++) {
      state.puffs.push({
        x: x, y: y,
        vx: rand(-110, 110),
        vy: rand(-160, -20),
        r: rand(2, 5),
        life: rand(0.4, 0.75),
        max: 0.75,
        color: color
      });
    }
  }

  // ================= drawing =================
  function drawCloud(cx, cy, s) {
    ctx.save();
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx, cy, 26 * s, 0, Math.PI * 2);
    ctx.arc(cx + 30 * s, cy - 12 * s, 22 * s, 0, Math.PI * 2);
    ctx.arc(cx + 58 * s, cy + 2 * s, 24 * s, 0, Math.PI * 2);
    ctx.arc(cx + 26 * s, cy + 12 * s, 20 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function starPath(x, y, r, rot) {
    ctx.beginPath();
    for (var i = 0; i < 10; i++) {
      var ang = rot + (Math.PI / 5) * i - Math.PI / 2;
      var radius = i % 2 === 0 ? r : r * 0.45;
      var px = x + Math.cos(ang) * radius;
      var py = y + Math.sin(ang) * radius;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  function drawKite(x, y, tilt) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tilt * 0.55);

    // tail
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, 34);
    for (var t = 1; t <= 8; t++) {
      ctx.lineTo(t * 6 - 10 + Math.sin(t * 0.9 + state.worldT * 4) * 10, 34 + t * 13);
    }
    ctx.stroke();
    for (var b = 1; b <= 4; b++) {
      var bx = b * 11 - 12 + Math.sin(b * 1.3 + state.worldT * 4) * 10;
      var by = 34 + b * 24;
      ctx.fillStyle = b % 2 ? '#ff8fb1' : '#7fd0ff';
      ctx.beginPath();
      ctx.moveTo(bx - 7, by - 5);
      ctx.lineTo(bx, by);
      ctx.lineTo(bx + 7, by - 5);
      ctx.lineTo(bx, by + 7);
      ctx.closePath();
      ctx.fill();
    }

    // shadow / glow
    ctx.shadowColor = 'rgba(255, 150, 90, 0.55)';
    ctx.shadowBlur = 22;

    // diamond body
    ctx.beginPath();
    ctx.moveTo(0, -44);
    ctx.lineTo(34, 4);
    ctx.lineTo(0, 52);
    ctx.lineTo(-34, 4);
    ctx.closePath();
    var grad = ctx.createLinearGradient(-34, -44, 34, 52);
    grad.addColorStop(0, '#ff6f61');
    grad.addColorStop(1, '#ffb26b');
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.shadowBlur = 0;

    // cross strut
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, -44);
    ctx.lineTo(0, 52);
    ctx.moveTo(-34, 4);
    ctx.lineTo(34, 4);
    ctx.stroke();

    // face
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.beginPath();
    ctx.arc(-10, -6, 4.5, 0, Math.PI * 2);
    ctx.arc(10, -6, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#8c2f27';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(0, 4, 9, 0.2, Math.PI - 0.2);
    ctx.stroke();
    ctx.restore();
  }

  function drawCrow(x, y, flap) {
    var wing = Math.sin(flap) * 13;
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = '#2f2f3d';
    ctx.beginPath();
    ctx.ellipse(0, 0, 17, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    // wings
    ctx.beginPath();
    ctx.moveTo(-4, -2);
    ctx.quadraticCurveTo(-26, -10 - wing, -34, 2 - wing * 0.5);
    ctx.quadraticCurveTo(-20, 2, -4, 4);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(4, -2);
    ctx.quadraticCurveTo(20, -12 + wing, 30, 0 + wing * 0.6);
    ctx.quadraticCurveTo(16, 4, 4, 4);
    ctx.fill();
    // head + beak
    ctx.beginPath();
    ctx.arc(-14, -8, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f2a33c';
    ctx.beginPath();
    ctx.moveTo(-21, -8);
    ctx.lineTo(-32, -5);
    ctx.lineTo(-21, -3);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(-16, -10, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function draw() {
    if (!ctx) return;
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    if (state.shake > 0) {
      ctx.translate(rand(-4, 4) * state.shake * 3, rand(-4, 4) * state.shake * 3);
    }

    // sky
    var sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#4fb2e6');
    sky.addColorStop(0.55, '#a8ddf5');
    sky.addColorStop(1, '#e7f8df');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    // sun
    ctx.fillStyle = 'rgba(255, 236, 150, 0.55)';
    ctx.beginPath();
    ctx.arc(768, 86, 58, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffe98a';
    ctx.beginPath();
    ctx.arc(768, 86, 34, 0, Math.PI * 2);
    ctx.fill();

    // clouds (parallax)
    for (var c = 0; c < state.clouds.length; c++) drawCloud(state.clouds[c].x, state.clouds[c].y, state.clouds[c].s);

    // distant hills
    ctx.fillStyle = '#bfe7b5';
    ctx.beginPath();
    ctx.ellipse(160, 470, 260, 110, 0, 0, Math.PI * 2);
    ctx.ellipse(680, 480, 300, 120, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#a5dc98';
    ctx.beginPath();
    ctx.ellipse(430, 500, 340, 105, 0, 0, Math.PI * 2);
    ctx.fill();

    // meadow
    ctx.fillStyle = '#8fd17f';
    ctx.fillRect(0, GROUND, W, H - GROUND);
    ctx.fillStyle = '#7cc46d';
    ctx.beginPath();
    for (var mx = 0; mx <= W; mx += 26) {
      ctx.arc(mx + 13, GROUND, 13, Math.PI, Math.PI * 2);
    }
    ctx.fill();

    // trees
    for (var t = 0; t < 5; t++) {
      var tx = 60 + t * 190 + Math.sin(t * 2.1) * 20;
      ctx.fillStyle = '#6fc45e';
      ctx.beginPath();
      ctx.arc(tx, GROUND - 26, 20, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#5daf4f';
      ctx.beginPath();
      ctx.arc(tx - 9, GROUND - 14, 13, 0, Math.PI * 2);
      ctx.fill();
    }

    // wind streaks
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 2;
    for (var w = 0; w < 7; w++) {
      var wx = ((state.worldT * 120 + w * 150) % (W + 200)) - 100;
      var wy = 110 + w * 42 + Math.sin(state.worldT * 1.6 + w) * 8;
      ctx.beginPath();
      ctx.moveTo(wx, wy);
      ctx.lineTo(wx + 42, wy - 5);
      ctx.stroke();
    }

    // gates
    for (var g = 0; g < state.gates.length; g++) {
      var gate = state.gates[g];
      var pulse = 1 + Math.sin(state.worldT * 5) * 0.04;
      ctx.save();
      ctx.translate(gate.x, gate.y);
      ctx.scale(pulse, pulse);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.arc(0, 0, gate.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = gate.got ? 'rgba(150, 255, 200, 0.55)' : '#57dfa3';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(0, 0, gate.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(120, 255, 190, 0.10)';
      ctx.beginPath();
      ctx.arc(0, 0, gate.r - 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // stars
    for (var s = 0; s < state.stars.length; s++) {
      var star = state.stars[s];
      ctx.save();
      ctx.shadowColor = 'rgba(255, 214, 90, 0.85)';
      ctx.shadowBlur = 16;
      ctx.fillStyle = '#ffd94f';
      starPath(star.x, star.y, star.r, star.spin);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
      starPath(star.x, star.y, star.r * 0.45, star.spin);
      ctx.fill();
      ctx.restore();
    }

    // crows
    for (var k = 0; k < state.crows.length; k++) drawCrow(state.crows[k].x, state.crows[k].y, state.crows[k].flap);

    // anchor hand + string
    var ax = 84, ay = GROUND + 6;
    ctx.fillStyle = '#f0b98d';
    ctx.beginPath();
    ctx.arc(ax, ay, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(90, 74, 60, 0.55)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(ax, ay - 10);
    ctx.quadraticCurveTo((ax + state.kx) / 2, (ay + state.ky) / 2 + 70, state.kx, state.ky + 40);
    ctx.stroke();

    // kite (flicker while invulnerable)
    var blink = state.invuln > 0 && Math.floor(state.invuln * 12) % 2 === 0;
    if (!blink) drawKite(state.kx, state.ky, state.tilt);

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
    for (var f = 0; f < state.floats.length; f++) {
      var fl = state.floats[f];
      ctx.globalAlpha = Math.max(0, fl.life / fl.max);
      ctx.fillStyle = fl.color;
      ctx.font = '800 22px "Nunito", "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(fl.text, fl.x, fl.y);
    }
    ctx.globalAlpha = 1;

    // HUD hearts
    for (var h = 0; h < 3; h++) {
      ctx.globalAlpha = h < state.lives ? 1 : 0.28;
      ctx.font = '26px "Segoe UI Emoji", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('❤️', 18 + h * 34, 42);
    }
    ctx.globalAlpha = 1;

    // timer bar
    var barW = 210, barX = W - barW - 24, barY = 24;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.beginPath();
    ctx.roundRect(barX, barY, barW, 18, 9);
    ctx.fill();
    var frac = state.cfg.time ? clamp(state.timeLeft / state.cfg.time, 0, 1) : 0;
    ctx.fillStyle = frac > 0.3 ? '#3ec48a' : '#ff6b6b';
    ctx.beginPath();
    ctx.roundRect(barX, barY, Math.max(8, barW * frac), 18, 9);
    ctx.fill();
    ctx.fillStyle = 'rgba(12, 40, 30, 0.5)';
    ctx.beginPath();
    ctx.roundRect(barX + barW - 128, barY + 24, 128, 22, 11);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 13px "Nunito", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('WIND  ' + Math.max(0, Math.ceil(state.timeLeft)) + 's', barX + barW - 8, barY + 40);

    // height marker on the left
    ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
    ctx.beginPath();
    ctx.roundRect(20, 300, 10, 96, 5);
    ctx.fill();
    var altFrac = clamp(state.altitude / 40, 0, 1);
    ctx.fillStyle = '#2f8f68';
    ctx.beginPath();
    ctx.roundRect(20, 300 + 96 * (1 - altFrac), 10, 96 * altFrac, 5);
    ctx.fill();
    ctx.fillStyle = '#1d4d3a';
    ctx.font = '700 12px "Nunito", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('HEIGHT', 25, 292);

    // message pill
    if (state.msgTimer > 0) {
      ctx.globalAlpha = clamp(state.msgTimer * 2, 0, 1);
      ctx.fillStyle = 'rgba(30, 60, 48, 0.86)';
      ctx.beginPath();
      ctx.roundRect(280, 16, 340, 42, 21);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 17px "Nunito", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(state.msg, 450, 43);
      ctx.globalAlpha = 1;
    }

    // ready state: instruction pill
    if (state.phase === 'ready') {
      ctx.fillStyle = 'rgba(20, 60, 90, 0.55)';
      ctx.beginPath();
      ctx.roundRect(0, 0, W, H, 0);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 30px "Nunito", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Hold to climb, let go to glide!', W / 2, H / 2 - 8);
      ctx.font = '600 18px "Nunito", sans-serif';
      ctx.fillText('Catch ⭐ stars and fly through 💚 rings — dodge the crows!', W / 2, H / 2 + 30);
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

    var btn = el('kite-hold');
    if (btn) {
      btn.addEventListener('pointerdown', function (e) { e.preventDefault(); setHolding(true); });
      btn.addEventListener('pointerup', function () { setHolding(false); });
      btn.addEventListener('pointercancel', function () { setHolding(false); });
      btn.addEventListener('pointerleave', function () { setHolding(false); });
    }
    if (canvas) {
      canvas.addEventListener('pointerdown', function (e) { e.preventDefault(); setHolding(true); });
      canvas.addEventListener('pointerup', function () { setHolding(false); });
      canvas.addEventListener('pointercancel', function () { setHolding(false); });
    }
    window.addEventListener('keydown', function (e) {
      if (e.code === 'Space' || e.key === ' ') {
        e.preventDefault();
        setHolding(true);
      }
    });
    window.addEventListener('keyup', function (e) {
      if (e.code === 'Space' || e.key === ' ') {
        e.preventDefault();
        setHolding(false);
      }
    });

    if (typeof window.initGameFrame === 'function') {
      window.initGameFrame({
        title: '🪁 Kite Flying',
        emoji: '🪁',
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

  window.__kite = {
    state: state,
    init: newGame,
    newGame: newGame,
    update: update,
    draw: draw,
    setHolding: setHolding,
    finish: finish,
    spawnStar: spawnStar,
    spawnGate: spawnGate,
    spawnCrow: spawnCrow,
    hurt: hurt,
    cfg: DIFFS,
    W: W,
    H: H,
    GROUND: GROUND
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
