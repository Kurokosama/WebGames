(function () {
  'use strict';

  var W = 900, H = 560;
  var COURT = { x: 110, y: 76, w: 680, h: 408 };
  var SQ_W = COURT.w / 2, SQ_H = COURT.h / 2;
  var Player = 0;
  // square index: 0 player (bottom-left), 1 top-left, 2 top-right, 3 bottom-right
  var SQUARES = [
    { name: 'YOUR SQUARE', fill: '#4d9ef2', edge: '#2f7fd0', tag: 'YOU' },
    { name: 'RIVAL', fill: '#f2695c', edge: '#cf4438', tag: 'RIVAL' },
    { name: 'RIVAL', fill: '#f7c948', edge: '#d8a41c', tag: 'RIVAL' },
    { name: 'RIVAL', fill: '#5cc98a', edge: '#37a163', tag: 'RIVAL' }
  ];
  var BEST_KEY = 'best-four-square';
  var DIFFS = {
    easy:   { window: 0.88, dur: 0.66, minDur: 0.40, aiDelay: 0.58, ramp: 0.010, windowShrink: 0.000 },
    medium: { window: 0.72, dur: 0.56, minDur: 0.33, aiDelay: 0.36, ramp: 0.013, windowShrink: 0.004 },
    hard:   { window: 0.58, dur: 0.48, minDur: 0.28, aiDelay: 0.22, ramp: 0.016, windowShrink: 0.008 }
  };

  var state = {
    cfg: DIFFS.easy,
    phase: 'play',
    lives: 3,
    score: 0,
    rally: 0,
    best: 0
  };
  var currentKey = 'easy';
  var canvas = null, ctx = null;

  function el(id) { return document.getElementById(id); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function loadBest() { try { return parseInt(localStorage.getItem(BEST_KEY) || '0', 10) || 0; } catch (e) { return 0; } }
  function saveBest() { try { localStorage.setItem(BEST_KEY, String(state.best)); } catch (e) { /* ignore */ } }

  function squareRect(i) {
    var col = i === Player ? 0 : i === 1 ? 0 : i === 2 ? 1 : 1;
    var row = i === Player ? 1 : i === 1 ? 0 : i === 2 ? 0 : 1;
    return { x: COURT.x + col * SQ_W, y: COURT.y + row * SQ_H, w: SQ_W, h: SQ_H, cx: COURT.x + col * SQ_W + SQ_W / 2, cy: COURT.y + row * SQ_H + SQ_H / 2 };
  }

  function syncStats() {
    var r = el('stat-rally'), s = el('stat-score'), l = el('stat-lives'), b = el('stat-best');
    if (r) r.textContent = state.rally;
    if (s) s.textContent = state.score;
    if (l) l.textContent = state.lives;
    if (b) b.textContent = state.best;
  }

  function addFloat(x, y, text, color) {
    state.floats.push({ x: x, y: y, text: text, color: color || '#ffffff', life: 1.1, max: 1.1 });
  }
  function burst(x, y, n, color) {
    for (var i = 0; i < n; i++) {
      var a = Math.random() * Math.PI * 2, sp = 40 + Math.random() * 160;
      state.sparkles.push({ x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 50, life: 0.5 + Math.random() * 0.5, max: 1, color: color, size: 2 + Math.random() * 3 });
    }
  }

  function newGame(diffKey) {
    currentKey = DIFFS[diffKey] ? diffKey : 'easy';
    var cfg = DIFFS[currentKey];
    state.cfg = cfg;
    state.phase = 'play';
    state.lives = 3;
    state.score = 0;
    state.rally = 0;
    state.msg = 'Tap when the ball lands in YOUR blue square!';
    state.msgColor = '#ffffff';
    state.ball = null;
    state.bounce = null;
    state.floats = [];
    state.sparkles = [];
    state.shake = 0;
    state.modal = null;
    state.result = null;
    state.best = loadBest();
    hideModal();
    var hint = el('hint');
    if (hint) hint.style.opacity = '1';
    serveBall(Player === 0 ? 1 : 0);
    syncStats();
  }

  function hideModal() {
    var m = el('modal');
    if (m) m.classList.add('hidden');
  }
  function showLocalModal() {
    var m = el('modal');
    if (!m) return;
    var t = el('modal-title'), p = el('modal-text'), b = el('modal-btn');
    if (t) t.textContent = state.modal.title;
    if (p) p.textContent = state.modal.text;
    if (b) b.textContent = 'Play Again';
    m.classList.remove('hidden');
  }

  function serveBall(fromSq) {
    var to = pickTarget(fromSq);
    state.ball = {
      from: fromSq,
      to: to,
      t: 0,
      dur: Math.max(state.cfg.minDur, state.cfg.dur - state.rally * state.cfg.ramp),
      arc: 0.36
    };
    state.phase = 'serve';
    state.bounce = null;
  }

  function pickTarget(fromSq) {
    var choices = [0, 1, 2, 3].filter(function (i) { return i !== fromSq; });
    return choices[Math.floor(Math.random() * choices.length)];
  }

  function landBall() {
    var ball = state.ball;
    var sq = ball.to;
    var windowLen = Math.max(0.30, state.cfg.window - state.cfg.windowShrink * state.rally);
    var c = squareRect(sq);
    state.phase = 'bounce';
    state.bounce = { sq: sq, timer: windowLen, window: windowLen, t: 0 };
    state.ball.t = ball.dur;
    if (sq === Player) {
      state.msg = 'Your ball — tap now!';
      state.msgColor = '#ffffff';
      addFloat(c.cx, c.cy - 40, 'TAP!', '#ffffff');
    } else {
      state.msg = 'Rival is returning it…';
      state.msgColor = '#ffffff';
    }
    syncStats();
  }

  function returnBall() {
    if (state.phase !== 'bounce' || !state.bounce) return false;
    if (state.bounce.sq === Player) {
      var b = state.bounce;
      var frac = clamp(b.t / b.window, 0, 1);
      var bonus = Math.round((1 - frac) * 40);
      state.rally++;
      state.score += 10 + bonus;
      state.ball = null;
      state.bounce = null;
      state.phase = 'serve';
      var c = squareRect(Player);
      addFloat(c.cx, c.cy - 44, '+' + (10 + bonus), '#ffffff');
      burst(c.cx, c.cy, 8, '#bfe0ff');
      serveBall(Player);
      syncStats();
      return true;
    }
    // AI returns after a short delay; taps while a rival has the ball are ignored.
    state.msg = 'Wait for the rival to return it…';
    return false;
  }

  function aiReturn() {
    var b = state.bounce;
    b.timer -= 0;
    state.ball = null;
    state.bounce = null;
    state.phase = 'serve';
    serveBall(b.sq);
  }

  function missBall() {
    var c = squareRect(Player);
    state.lives--;
    state.shake = 16;
    state.msg = 'Out! The ball bounced in your square.';
    state.msgColor = '#ffd1a1';
    addFloat(c.cx, c.cy - 60, 'OUT!', '#ffb3b3');
    burst(c.cx, c.cy, 18, '#ffb3b3');
    state.rally = 0;
    state.ball = null;
    state.bounce = null;
    syncStats();
    if (state.lives <= 0) {
      finish();
    } else {
      state.phase = 'serve';
      serveBall(Player);
    }
  }

  function finish() {
    state.phase = 'over';
    state.result = { score: state.score, rally: state.rally };
    if (state.score > state.best) { state.best = state.score; saveBest(); }
    if (state.score >= 320) {
      state.modal = { title: '🏆 Four Square King!', text: 'The court is yours — ' + state.score + ' points across ' + state.rally + ' rallies!' };
    } else if (state.score >= 140) {
      state.modal = { title: '✨ Court Master!', text: 'Great rallies! ' + state.score + ' points scored.' };
    } else {
      state.modal = { title: '🎯 Keep Tapping!', text: 'You scored ' + state.score + ' points. Watch the ball and tap fast!' };
    }
    if (typeof window.showModal === 'function') {
      window.showModal(state.modal.title, state.modal.text, 'Play Again', function () { newGame(currentKey); });
    } else {
      showLocalModal();
    }
    var hint = el('hint');
    if (hint) hint.style.opacity = '0.55';
    syncStats();
  }

  function update(dt) {
    dt = Math.min(0.05, dt || 0);
    if (state.phase === 'serve' && state.ball) {
      state.ball.t += dt;
      if (state.ball.t >= state.ball.dur) landBall();
    } else if (state.phase === 'bounce' && state.bounce) {
      var b = state.bounce;
      if (b.sq === Player) {
        b.t += dt;
        b.timer -= dt;
        if (b.timer <= 0) missBall();
      } else {
        state.bounce.timer -= dt;
        if (state.bounce.timer <= 0) aiReturn();
      }
    }
    for (var i = state.floats.length - 1; i >= 0; i--) {
      var f = state.floats[i]; f.life -= dt; f.y -= 32 * dt;
      if (f.life <= 0) state.floats.splice(i, 1);
    }
    for (var j = state.sparkles.length - 1; j >= 0; j--) {
      var s = state.sparkles[j];
      s.life -= dt; s.x += s.vx * dt; s.y += s.vy * dt; s.vy += 260 * dt;
      if (s.life <= 0) state.sparkles.splice(j, 1);
    }
    state.shake *= Math.pow(0.001, dt);
    if (state.shake < 0.4) state.shake = 0;
    syncStats();
  }

  // ---------- drawing ----------
  function drawCourt() {
    var g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#eaf6ff');
    g.addColorStop(1, '#d2ecdc');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // shadow beneath court
    ctx.fillStyle = 'rgba(50, 90, 130, 0.14)';
    if (ctx.roundRect) { ctx.beginPath(); ctx.roundRect(COURT.x + 6, COURT.y + 10, COURT.w, COURT.h, 26); ctx.fill(); }

    for (var i = 0; i < 4; i++) {
      var r = squareRect(i);
      var sq = SQUARES[i];
      ctx.fillStyle = sq.fill;
      ctx.globalAlpha = 0.92;
      if (ctx.roundRect) { ctx.beginPath(); ctx.roundRect(r.x + 6, r.y + 6, r.w - 12, r.h - 12, 18); ctx.fill(); }
      else ctx.fillRect(r.x + 6, r.y + 6, r.w - 12, r.h - 12);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 3;
      if (ctx.roundRect) { ctx.beginPath(); ctx.roundRect(r.x + 6, r.y + 6, r.w - 12, r.h - 12, 18); ctx.stroke(); }
      ctx.fillStyle = 'rgba(255,255,255,0.82)';
      ctx.font = '700 30px ui-rounded, "Trebuchet MS", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(sq.tag, r.cx, r.y + r.h - 26);
      if (i === Player) {
        ctx.font = '600 15px ui-rounded, "Trebuchet MS", sans-serif';
        ctx.fillText('tap here', r.cx, r.y + 32);
      }
    }
  }

  function drawBall() {
    if (!state.ball) return;
    var b = state.ball;
    var a = squareRect(b.from), c = squareRect(b.to);
    var t = clamp(b.t / b.dur, 0, 1);
    var e = t * t * (3 - 2 * t);
    var x = a.cx + (c.cx - a.cx) * e;
    var y = a.cy + (c.cy - a.cy) * e;
    var lift = Math.sin(t * Math.PI) * b.arc * (SQ_H * 0.9);
    y -= lift;
    // shadow
    ctx.fillStyle = 'rgba(20, 60, 100, 0.18)';
    ctx.beginPath();
    ctx.ellipse(x, a.cy + (c.cy - a.cy) * e + 10, 20, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    // ball
    var grad = ctx.createRadialGradient(x - 6, y - 8, 2, x, y, 18);
    grad.addColorStop(0, '#fffdf2');
    grad.addColorStop(0.35, '#ffe066');
    grad.addColorStop(1, '#f0a52a');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, 17, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(180, 110, 20, 0.55)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  function drawBounceRing() {
    if (state.phase !== 'bounce' || !state.bounce || state.bounce.sq !== Player || !state.ball) return;
    var b = state.bounce;
    var c = squareRect(Player);
    var frac = clamp(b.timer / b.window, 0, 1);
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,' + (0.35 + 0.6 * frac) + ')';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(c.cx, c.cy, 26 + 54 * (1 - frac), 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 240, 180, 0.9)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(c.cx, c.cy, 26, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  function drawHud() {
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    if (ctx.roundRect) { ctx.beginPath(); ctx.roundRect(W - 250, 18, 226, 44, 22); ctx.fill(); } else ctx.fillRect(W - 250, 18, 226, 44);
    ctx.fillStyle = '#20415e';
    ctx.font = '700 16px ui-rounded, "Trebuchet MS", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('RALLY', W - 232, 46);
    ctx.font = '800 20px ui-rounded, "Trebuchet MS", sans-serif';
    ctx.fillText(String(state.rally), W - 160, 47);
    ctx.font = '700 16px ui-rounded, "Trebuchet MS", sans-serif';
    ctx.fillText('LIVES', W - 120, 46);
    ctx.fillStyle = state.lives <= 1 ? '#d63b2f' : '#20415e';
    ctx.fillText('❤️'.repeat(Math.max(0, state.lives)), W - 66, 46);
    ctx.restore();
  }

  function drawPill() {
    if (!state.msg) return;
    ctx.save();
    var text = state.msg;
    ctx.font = '600 17px ui-rounded, "Trebuchet MS", sans-serif';
    var wd = Math.min(W - 60, ctx.measureText(text).width + 52);
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    if (ctx.roundRect) { ctx.beginPath(); ctx.roundRect(W / 2 - wd / 2, 18, wd, 40, 20); ctx.fill(); }
    ctx.fillStyle = state.msgColor === '#ffffff' ? '#20415e' : state.msgColor;
    ctx.textAlign = 'center';
    ctx.fillText(text, W / 2, 45);
    ctx.restore();
  }

  function drawFloats() {
    ctx.save();
    ctx.textAlign = 'center';
    for (var i = 0; i < state.floats.length; i++) {
      var f = state.floats[i];
      ctx.globalAlpha = clamp(f.life / f.max, 0, 1);
      ctx.fillStyle = f.color;
      ctx.font = '800 22px ui-rounded, "Trebuchet MS", sans-serif';
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;
    for (var j = 0; j < state.sparkles.length; j++) {
      var s = state.sparkles[j];
      ctx.globalAlpha = clamp(s.life / s.max, 0, 1);
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function draw() {
    if (!ctx) return;
    ctx.save();
    if (state.shake) ctx.translate(rand(-state.shake, state.shake) * 0.4, rand(-state.shake, state.shake) * 0.4);
    drawCourt();
    drawBounceRing();
    drawBall();
    drawHud();
    drawPill();
    drawFloats();
    ctx.restore();
  }

  // ---------- input ----------
  function tap() {
    if (state.phase !== 'bounce' || !state.bounce) return false;
    return returnBall();
  }

  function onPointerDown(e) {
    if (e) e.preventDefault();
    tap();
  }

  function bind() {
    canvas = el('game-canvas');
    if (canvas) {
      ctx = canvas.getContext('2d');
      canvas.addEventListener('pointerdown', onPointerDown);
    }
    var btn = el('tap-btn');
    if (btn) btn.addEventListener('pointerdown', function (e) { e.preventDefault(); tap(); });
    window.addEventListener('keydown', function (e) {
      if (e.code === 'Space' || e.code === 'ArrowUp' || e.key === 'Enter') { e.preventDefault(); tap(); }
    });
  }

  function loop() {
    update(1 / 60);
    draw();
    requestAnimationFrame(loop);
  }

  // ---------- boot ----------
  function boot() {
    if (typeof window.initGameFrame === 'function') {
      window.initGameFrame({
        title: 'Four Square',
        emoji: '🟦',
        difficulties: [
          { key: 'easy', value: 'easy', label: 'Easy' },
          { key: 'medium', value: 'medium', label: 'Medium' },
          { key: 'hard', value: 'hard', label: 'Hard' }
        ],
        defaultDifficulty: 'easy',
        onDifficulty: function (key) { newGame(key); },
        onRestart: function () { newGame(currentKey); }
      });
    }
    bind();
    newGame('easy');
    requestAnimationFrame(loop);
  }

  window.__fs = {
    state: state,
    init: newGame,
    newGame: newGame,
    update: update,
    draw: draw,
    tap: tap,
    returnBall: returnBall,
    missBall: missBall,
    finish: finish,
    serveBall: serveBall,
    landBall: landBall,
    squareRect: squareRect,
    cfg: DIFFS,
    W: W,
    H: H,
    COURT: COURT
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
