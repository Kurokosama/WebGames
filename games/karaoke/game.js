/* Karaoke — four-lane note rhythm game on a neon concert stage. */
(function () {
  'use strict';

  var W = 900;
  var H = 560;
  var BEST_KEY = 'best-karaoke';
  var HIT_Y = 448;
  var LANE_COUNT = 4;
  var LANE_W = 108;
  var LANE_GAP = 8;
  var LANE_X0 = (W - (LANE_COUNT * LANE_W + (LANE_COUNT - 1) * LANE_GAP)) / 2;

  var LANES = ['↑', '←', '↓', '→'];
  var LANE_COLORS = ['#ff8fd6', '#7cc6ff', '#8fe39f', '#ffd96e'];

  var DIFFS = {
    easy: { notes: 36, gap: 0.62, speed: 380, mult: 1.0 },
    medium: { notes: 44, gap: 0.50, speed: 450, mult: 1.15 },
    hard: { notes: 52, gap: 0.42, speed: 530, mult: 1.3 }
  };

  var state = {
    cfg: DIFFS.easy,
    diff: 'easy',
    phase: 'play',
    songTime: 0,
    notes: [],
    songLength: 0,
    score: 0,
    combo: 0,
    maxCombo: 0,
    energy: 100,
    judged: 0,
    perfects: 0,
    best: 0,
    msg: '',
    msgColor: '#ffffff',
    msgTimer: 0,
    shake: 0,
    glow: 0,
    crowdT: 0,
    sparkles: [],
    modal: null,
    result: null
  };

  var canvas = null;
  var ctx = null;

  function el(id) { return document.getElementById(id); }
  function pick(a) { return a[Math.floor(Math.random() * a.length)]; }

  function loadBest() {
    try {
      var v = parseInt(localStorage.getItem(BEST_KEY) || '0', 10);
      return isNaN(v) ? 0 : v;
    } catch (e) { return 0; }
  }

  function saveBest(score) {
    var best = loadBest();
    if (score > best) {
      best = Math.round(score);
      try { localStorage.setItem(BEST_KEY, String(best)); } catch (e) {}
    }
    return Math.round(best);
  }

  function showLocalModal(title, text, btnText, onPlayAgain) {
    state.modal = { title: title, text: text, btn: btnText };
    if (typeof window.showModal === 'function') {
      window.showModal(title, text, btnText, onPlayAgain);
      return;
    }
    var t = el('modal-title'), m = el('modal-text'), b = el('modal-btn'), box = el('modal');
    if (t) t.textContent = title;
    if (m) m.textContent = text;
    if (b) { b.textContent = btnText; b.onclick = onPlayAgain; }
    if (box) box.classList.remove('hidden');
  }

  function hideModal() {
    if (typeof window.hideModal === 'function') { window.hideModal(); }
    var box = el('modal');
    if (box) box.classList.add('hidden');
  }

  function makeChart() {
    var notes = [];
    var t = 2.0;
    var lastLane = -1;
    var sameRun = 0;
    for (var i = 0; i < state.cfg.notes; i++) {
      var lane = Math.floor(Math.random() * LANE_COUNT);
      if (lane === lastLane) {
        sameRun += 1;
        if (sameRun >= 2) {
          lane = (lane + 1 + Math.floor(Math.random() * 3)) % LANE_COUNT;
          sameRun = 0;
        }
      } else {
        sameRun = 0;
      }
      lastLane = lane;
      notes.push({ lane: lane, time: t, hit: false, missed: false, jitter: (Math.random() - 0.5) * 0.03 });
      t += state.cfg.gap;
      if (i % 9 === 8) t += 0.25;
    }
    state.notes = notes;
    state.songLength = notes.length ? notes[notes.length - 1].time : 0;
  }

  function newGame(diffKey) {
    diffKey = DIFFS[diffKey] ? diffKey : 'easy';
    state.diff = diffKey;
    state.cfg = DIFFS[diffKey];
    state.phase = 'play';
    state.songTime = 0;
    state.score = 0;
    state.combo = 0;
    state.maxCombo = 0;
    state.energy = 100;
    state.judged = 0;
    state.perfects = 0;
    state.best = loadBest();
    state.msg = 'Sing along — hit the notes!';
    state.msgColor = '#ffe4ff';
    state.msgTimer = 1.6;
    state.shake = 0;
    state.glow = 0;
    state.crowdT = 0;
    state.sparkles = [];
    state.modal = null;
    state.result = null;
    hideModal();
    makeChart();
    syncStats();
    syncLanes();
  }

  function laneCenter(lane) {
    return LANE_X0 + lane * (LANE_W + LANE_GAP) + LANE_W / 2;
  }

  function judgeOffset(diff) {
    var d = Math.abs(diff);
    if (d <= 0.055) return { name: 'PERFECT', pts: 120, energy: 3 };
    if (d <= 0.115) return { name: 'GREAT', pts: 80, energy: 2 };
    if (d <= 0.18) return { name: 'GOOD', pts: 40, energy: 1 };
    return null;
  }

  function addPoints(base) {
    var bonus = Math.round(base * (1 + Math.floor(state.combo / 10) * 0.2));
    state.score += bonus;
    return bonus;
  }

  function hit(lane) {
    if (state.phase !== 'play') return false;
    lane = Number(lane);
    if (isNaN(lane) || lane < 0 || lane >= LANE_COUNT) return false;
    var best = null;
    var bestDiff = 999;
    for (var i = 0; i < state.notes.length; i++) {
      var n = state.notes[i];
      if (n.hit || n.missed || n.lane !== lane) continue;
      var diff = state.songTime - n.time;
      if (Math.abs(diff) < Math.abs(bestDiff)) { bestDiff = diff; best = n; }
    }
    if (!best || Math.abs(bestDiff) > 0.18) {
      // stray press: small crowd penalty
      state.combo = 0;
      state.energy = Math.max(0, state.energy - 2);
      state.msg = 'Miss!';
      state.msgColor = '#ffb3b3';
      state.msgTimer = 0.5;
      state.shake = 0.4;
      syncStats();
      return false;
    }
    var judged = judgeOffset(bestDiff);
    if (!judged) return false;
    best.hit = true;
    state.judged += 1;
    state.combo += 1;
    state.maxCombo = Math.max(state.maxCombo, state.combo);
    if (judged.name === 'PERFECT') {
      state.perfects += 1;
      state.glow = 1;
      for (var s = 0; s < 8; s++) {
        state.sparkles.push({
          x: laneCenter(lane) + (Math.random() - 0.5) * 80,
          y: HIT_Y - 6,
          vx: (Math.random() - 0.5) * 220,
          vy: -90 - Math.random() * 160,
          t: 0.7, color: LANE_COLORS[lane]
        });
      }
    }
    var gained = addPoints(judged.pts);
    state.energy = Math.min(100, state.energy + judged.energy);
    state.msg = judged.name + '  +' + gained;
    state.msgColor = LANE_COLORS[lane];
    state.msgTimer = 0.7;
    syncStats();
    return true;
  }

  function lanePassed(n) {
    n.missed = true;
    state.combo = 0;
    state.energy = Math.max(0, state.energy - 6);
    state.shake = 0.5;
    state.msg = 'Missed a note!';
    state.msgColor = '#ffb3b3';
    state.msgTimer = 0.6;
    syncStats();
  }

  function finish(won) {
    if (state.phase === 'over') return;
    state.phase = 'over';
    var score = Math.round(state.score * state.cfg.mult);
    var perfects = state.perfects;
    var maxCombo = state.maxCombo;
    state.result = { score: score, perfects: perfects, maxCombo: maxCombo, won: won !== false };
    state.best = saveBest(score);
    var title;
    if (!state.result.won) title = '😵 The Crowd Walked Out!';
    else if (score >= 4000) title = '🏆 Karaoke Legend!';
    else if (score >= 2200) title = '🌟 Stage Star!';
    else title = '🎶 Keep Singing!';
    var text = 'You scored ' + score + ' points with ' + perfects + ' perfect notes and a ' + maxCombo + ' combo. Best: ' + state.best + '.';
    showLocalModal(title, text, 'Play Again', function () { newGame(state.diff); });
    syncStats();
  }

  function update(dt) {
    if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 2.2);
    if (state.msgTimer > 0) state.msgTimer -= dt;
    if (state.glow > 0) state.glow = Math.max(0, state.glow - dt * 2.5);
    state.crowdT += dt;
    for (var i = state.sparkles.length - 1; i >= 0; i--) {
      var s = state.sparkles[i];
      s.t -= dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      if (s.t <= 0) state.sparkles.splice(i, 1);
    }
    if (state.phase !== 'play') return;

    state.songTime += dt;

    for (var j = 0; j < state.notes.length; j++) {
      var n = state.notes[j];
      if (!n.hit && !n.missed && state.songTime - n.time > 0.18) lanePassed(n);
    }

    if (state.energy <= 0) { finish(false); return; }
    if (state.songTime > state.songLength + 1.2) {
      var left = 0;
      for (var k = 0; k < state.notes.length; k++) if (!state.notes[k].hit && !state.notes[k].missed) left++;
      if (left === 0) finish(true);
    }
  }

  /* ---------- drawing ---------- */
  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawBackdrop() {
    var g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#24103f');
    g.addColorStop(0.55, '#3a1660');
    g.addColorStop(1, '#140a26');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // spotlights
    for (var i = 0; i < 5; i++) {
      var x = 90 + i * 180 + Math.sin(state.crowdT * 0.8 + i) * 30;
      ctx.save();
      ctx.globalAlpha = 0.10;
      ctx.fillStyle = ['#ff8fd6', '#7cc6ff', '#8fe39f', '#ffd96e', '#c18bff'][i];
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 60, 0);
      ctx.lineTo(W / 2 + 240, 420);
      ctx.lineTo(W / 2 - 240, 420);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // speakers
    drawSpeaker(30, 120, 130, 250);
    drawSpeaker(W - 160, 120, 130, 250);

    // singer silhouette
    var scx = 450;
    var scy = 330 + Math.sin(state.crowdT * 2.2) * 6;
    ctx.fillStyle = 'rgba(10,6,20,0.55)';
    ctx.beginPath();
    ctx.arc(scx, scy - 70, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(scx - 26, scy - 40);
    ctx.quadraticCurveTo(scx, scy - 56, scx + 26, scy - 40);
    ctx.lineTo(scx + 44, scy + 64);
    ctx.lineTo(scx - 44, scy + 64);
    ctx.closePath();
    ctx.fill();
    // mic
    ctx.strokeStyle = 'rgba(230,220,255,0.6)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(scx + 34, scy - 20);
    ctx.lineTo(scx + 52, scy - 54);
    ctx.stroke();
    ctx.fillStyle = 'rgba(230,220,255,0.8)';
    ctx.beginPath();
    ctx.arc(scx + 54, scy - 58, 7, 0, Math.PI * 2);
    ctx.fill();

    // crowd
    ctx.fillStyle = '#0d0718';
    ctx.fillRect(0, 492, W, H - 492);
    for (var c = 0; c < 26; c++) {
      var cx = 24 + c * 34;
      var bob = Math.sin(state.crowdT * 4 + c) * 8;
      ctx.fillStyle = 'rgba(0,0,0,0.75)';
      ctx.beginPath();
      ctx.arc(cx, 512 + bob, 15, 0, Math.PI * 2);
      ctx.fill();
      if (c % 3 === 0) {
        ctx.fillStyle = Math.sin(state.crowdT * 5 + c) > 0 ? '#ff8fd6' : '#7cc6ff';
        ctx.fillRect(cx + 16, 494 + bob, 4, 14);
      }
    }
  }

  function drawSpeaker(x, y, w, h) {
    ctx.fillStyle = '#1a0f2c';
    roundRect(x, y, w, h, 14);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 2;
    roundRect(x, y, w, h, 14);
    ctx.stroke();
    var pulse = 0.5 + Math.sin(state.crowdT * 6) * 0.12 + state.glow * 0.25;
    for (var i = 0; i < 2; i++) {
      ctx.fillStyle = 'rgba(120,90,220,' + (0.35 + pulse * 0.2) + ')';
      ctx.beginPath();
      ctx.arc(x + w / 2, y + 55 + i * 108, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(20,10,40,0.9)';
      ctx.beginPath();
      ctx.arc(x + w / 2, y + 55 + i * 108, 12, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawLanes() {
    for (var i = 0; i < LANE_COUNT; i++) {
      var lx = LANE_X0 + i * (LANE_W + LANE_GAP);
      ctx.fillStyle = 'rgba(255,255,255,0.045)';
      ctx.fillRect(lx, 84, LANE_W, HIT_Y - 84);
      ctx.strokeStyle = 'rgba(255,255,255,0.10)';
      ctx.lineWidth = 2;
      ctx.strokeRect(lx + 1, 84, LANE_W - 2, HIT_Y - 84);
    }
    // hit line
    ctx.save();
    ctx.shadowColor = '#ff8fd6';
    ctx.shadowBlur = 18 + state.glow * 18;
    ctx.strokeStyle = 'rgba(255,180,235,' + (0.75 + state.glow * 0.2) + ')';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(LANE_X0 - 10, HIT_Y);
    ctx.lineTo(LANE_X0 + LANE_COUNT * (LANE_W + LANE_GAP) - LANE_GAP + 10, HIT_Y);
    ctx.stroke();
    ctx.restore();

    // lane labels
    ctx.font = '800 20px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (var j = 0; j < LANE_COUNT; j++) {
      ctx.fillStyle = LANE_COLORS[j];
      ctx.fillText(LANES[j], laneCenter(j), HIT_Y + 28);
    }
  }

  function drawNotes() {
    var speed = state.cfg.speed;
    for (var i = 0; i < state.notes.length; i++) {
      var n = state.notes[i];
      if (n.hit || n.missed) continue;
      var y = HIT_Y - (n.time - state.songTime) * speed;
      if (y < 70 || y > HIT_Y + 40) continue;
      var cx = laneCenter(n.lane);
      ctx.save();
      ctx.shadowColor = LANE_COLORS[n.lane];
      ctx.shadowBlur = 14;
      ctx.fillStyle = LANE_COLORS[n.lane];
      roundRect(cx - 34, y - 13, 68, 26, 13);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = 'rgba(20,8,34,0.85)';
      ctx.font = '800 17px "Trebuchet MS", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(LANES[n.lane], cx, y + 1);
      ctx.restore();
    }
  }

  function drawHud() {
    ctx.save();
    ctx.font = '800 19px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffe9ff';
    ctx.fillText('SCORE ' + Math.round(state.score), 24, 30);
    ctx.fillStyle = '#ffd66e';
    ctx.fillText('COMBO ' + state.combo, 24, 58);

    // song progress
    var prog = Math.min(1, state.songTime / Math.max(1, state.songLength));
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    roundRect(300, 20, 300, 10, 5);
    ctx.fill();
    ctx.fillStyle = '#c18bff';
    roundRect(300, 20, Math.max(4, 300 * prog), 10, 5);
    ctx.fill();

    // crowd meter
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffe9ff';
    ctx.fillText('CROWD', W - 210, 30);
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    roundRect(W - 200, 18, 170, 16, 8);
    ctx.fill();
    var efrac = state.energy / 100;
    ctx.fillStyle = efrac > 0.5 ? '#8fe39f' : efrac > 0.25 ? '#ffd66e' : '#ff8f8f';
    roundRect(W - 200, 18, Math.max(6, 170 * efrac), 16, 8);
    ctx.fill();

    // feedback message
    if (state.msgTimer > 0 && state.msg) {
      ctx.textAlign = 'center';
      ctx.font = '800 24px "Trebuchet MS", sans-serif';
      var tw = ctx.measureText(state.msg).width;
      ctx.fillStyle = 'rgba(10,5,20,0.65)';
      roundRect(450 - tw / 2 - 24, 368, tw + 48, 44, 22);
      ctx.fill();
      ctx.fillStyle = state.msgColor;
      ctx.fillText(state.msg, 450, 397);
    }
    ctx.restore();
  }

  function draw() {
    if (!ctx) return;
    ctx.save();
    var sx = (Math.random() - 0.5) * state.shake * 10;
    ctx.translate(sx, 0);
    drawBackdrop();
    drawLanes();
    drawNotes();
    drawHud();
    for (var i = 0; i < state.sparkles.length; i++) {
      var s = state.sparkles[i];
      ctx.globalAlpha = Math.max(0, s.t / 0.7);
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.arc(s.x, s.y, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  function syncStats() {
    var s = el('stat-score');
    if (s) s.textContent = String(Math.round(state.score));
    var c = el('stat-combo');
    if (c) c.textContent = String(state.combo);
    var e = el('stat-energy');
    if (e) e.textContent = String(Math.round(state.energy));
    var b = el('stat-best');
    if (b) b.textContent = String(state.best);
  }

  function syncLanes() {
    var btns = document.querySelectorAll ? document.querySelectorAll('.k-btn') : [];
    for (var i = 0; i < btns.length; i++) {
      btns[i].disabled = state.phase !== 'play';
    }
  }

  /* ---------- boot ---------- */
  if (typeof window.initGameFrame === 'function') {
    window.initGameFrame({
      title: 'Karaoke',
      emoji: '🎤',
      difficulties: [
        { key: 'easy', value: 'easy', label: 'Easy' },
        { key: 'medium', value: 'medium', label: 'Medium' },
        { key: 'hard', value: 'hard', label: 'Hard' }
      ],
      defaultDifficulty: 'easy',
      onDifficulty: function (key) { newGame(key); },
      onRestart: function () { newGame(state.diff); }
    });
  }

  var cvs = el('game-canvas');
  if (cvs && cvs.getContext) {
    canvas = cvs;
    ctx = cvs.getContext('2d');
  }

  var laneKeys = { ArrowUp: 0, ArrowLeft: 1, ArrowDown: 2, ArrowRight: 3 };
  var btns = document.querySelectorAll ? document.querySelectorAll('.k-btn') : [];
  for (var bi = 0; bi < btns.length; bi++) {
    (function (btn) {
      var lane = Number(btn.getAttribute('data-lane'));
      btn.addEventListener('pointerdown', function (e) { e.preventDefault(); hit(lane); });
      btn.addEventListener('click', function (e) { e.preventDefault(); });
    })(btns[bi]);
  }
  window.addEventListener('keydown', function (e) {
    if (laneKeys[e.key] !== undefined) {
      e.preventDefault();
      hit(laneKeys[e.key]);
    }
  });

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

  window.__kara = {
    state: state,
    init: newGame,
    newGame: newGame,
    update: update,
    draw: draw,
    hit: hit,
    judgeOffset: judgeOffset,
    finish: finish,
    cfg: DIFFS,
    W: W,
    H: H,
    HIT_Y: HIT_Y,
    LANES: LANES,
    laneCenter: laneCenter
  };
})();
