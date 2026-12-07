(function () {
  'use strict';

  var W = 900, H = 560;
  var FLOOR = 468;
  var PLAYER_X = 450;
  var BODY_H = 254;
  var BAR_TOP = 80;
  var ROUNDS = 5;
  var BEST_KEY = 'best-limbo';
  var DIFFS = {
    easy:   { finals: [290, 310, 330, 348, 364], dur: [2.9, 3.0, 3.1, 3.2, 3.3], drain: 24, regen: 26, mult: 1.0 },
    medium: { finals: [300, 320, 338, 356, 372], dur: [2.5, 2.6, 2.7, 2.8, 2.9], drain: 27, regen: 25, mult: 1.15 },
    hard:   { finals: [310, 330, 348, 364, 378], dur: [2.2, 2.3, 2.4, 2.5, 2.6], drain: 30, regen: 24, mult: 1.3 }
  };

  var state = {
    cfg: DIFFS.easy,
    phase: 'ready',
    round: 0,
    score: 0,
    stamina: 100,
    lean: 0,
    best: 0
  };
  var currentKey = 'easy';
  var canvas = null, ctx = null;

  function el(id) { return document.getElementById(id); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function loadBest() { try { return parseInt(localStorage.getItem(BEST_KEY) || '0', 10) || 0; } catch (e) { return 0; } }
  function saveBest() { try { localStorage.setItem(BEST_KEY, String(state.best)); } catch (e) { /* ignore */ } }

  function syncStats() {
    var r = el('stat-round'), s = el('stat-score'), st = el('stat-stam'), b = el('stat-best');
    if (r) r.textContent = Math.min(state.round + 1, ROUNDS) + '/' + ROUNDS;
    if (s) s.textContent = state.score;
    if (st) st.textContent = Math.round(state.stamina);
    if (b) b.textContent = state.best;
  }

  function headTop() { return FLOOR - BODY_H * Math.cos(state.lean * 1.25); }
  function angle() { return state.lean * 1.25; }

  function newGame(diffKey) {
    currentKey = DIFFS[diffKey] ? diffKey : 'easy';
    state.cfg = DIFFS[currentKey];
    state.phase = 'ready';
    state.round = 0;
    state.score = 0;
    state.stamina = 100;
    state.lean = 0;
    state.barY = BAR_TOP;
    state.barPhase = null;
    state.barTimer = 0;
    state.holdRequest = false;
    state.msg = 'Press and hold when you are ready!';
    state.msgColor = '#ffd6f0';
    state.floats = [];
    state.sparkles = [];
    state.shake = 0;
    state.modal = null;
    state.result = null;
    state.best = loadBest();
    hideModal();
    var hint = el('hint');
    if (hint) hint.style.opacity = '1';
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
    if (b) b.textContent = 'Dance Again';
    m.classList.remove('hidden');
  }

  function startRound() {
    state.phase = 'descend';
    state.barY = BAR_TOP;
    state.barTimer = 0;
    state.msg = 'Lean back — the bar is coming!';
    state.msgColor = '#ffd6f0';
  }

  function holdStart() {
    if (state.phase === 'over') return false;
    state.holdRequest = true;
    if (state.phase === 'ready') startRound();
    return true;
  }
  function holdEnd() {
    state.holdRequest = false;
    return true;
  }

  function burst(x, y, n, color) {
    for (var i = 0; i < n; i++) {
      var a = Math.random() * Math.PI * 2, sp = 50 + Math.random() * 180;
      state.sparkles.push({
        x: x, y: y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 80,
        life: 0.6 + Math.random() * 0.6,
        max: 1.2,
        color: color || '#ffe066',
        size: 2 + Math.random() * 3
      });
    }
  }

  function crash() {
    state.phase = 'over';
    state.shake = 18;
    state.result = { won: false, score: Math.round(state.score * state.cfg.mult), round: state.round };
    var score = state.result.score;
    if (score > state.best) { state.best = score; saveBest(); }
    state.modal = { title: '😵 Out! The bar caught you.', text: 'You cleared ' + state.round + ' of ' + ROUNDS + ' rounds for ' + score + ' points. Tip: lean later, hold deep!' };
    burst(PLAYER_X, headTop(), 26, '#ffb3b3');
    if (typeof window.showModal === 'function') {
      window.showModal(state.modal.title, state.modal.text, 'Dance Again', function () { newGame(currentKey); });
    } else {
      showLocalModal();
    }
    var hint = el('hint');
    if (hint) hint.style.opacity = '0.55';
    syncStats();
  }

  function clearRound() {
    var gain = 120 + Math.round(state.stamina * 1.2) + state.round * 40;
    state.score += gain;
    var c = { x: PLAYER_X, y: headTop() };
    state.floats.push({ x: c.x, y: c.y - 40, text: '+' + gain, color: '#ffe066', life: 1.3, max: 1.3 });
    burst(c.x, c.y - 10, 14, '#ffe066');
    state.round++;
    if (state.round >= ROUNDS) {
      finish(true);
      return;
    }
    state.phase = 'rest';
    state.barTimer = 0;
    state.msg = 'Nice! Catch your breath…';
    state.msgColor = '#b7f7c9';
    state.lean = Math.min(state.lean, 0.15);
    syncStats();
  }

  function finish(won) {
    state.phase = 'over';
    if (won) {
      var bonus = Math.round(state.stamina * 3);
      state.score += bonus;
    }
    state.result = { won: won, score: Math.round(state.score * state.cfg.mult), round: state.round };
    var score = state.result.score;
    if (score > state.best) { state.best = score; saveBest(); }
    if (won) {
      if (score >= 1500) {
        state.modal = { title: '🏆 Limbo Champion!', text: 'Five rounds, zero wobbles — ' + score + ' points. The bar never stood a chance!' };
      } else if (score >= 900) {
        state.modal = { title: '✨ Limbo Star!', text: 'Beautiful balance! ' + score + ' points across all five rounds.' };
      } else {
        state.modal = { title: '🎉 You Made It!', text: 'All five rounds cleared for ' + score + ' points — lean deeper next time for more bonus!' };
      }
      burst(PLAYER_X, 220, 40, '#ffe066');
      for (var i = 0; i < 40; i++) {
        state.sparkles.push({
          x: Math.random() * W, y: -20 - Math.random() * 120,
          vx: (Math.random() - 0.5) * 90, vy: 90 + Math.random() * 120,
          life: 1.6 + Math.random() * 1.2, max: 2.8,
          color: ['#ffe066', '#ff9ad5', '#9ad9ff', '#b7f7c9'][i % 4],
          size: 3 + Math.random() * 4
        });
      }
    } else {
      state.modal = { title: '😵 Out!', text: 'The bar caught you after ' + state.round + ' rounds — ' + score + ' points.' };
    }
    if (typeof window.showModal === 'function') {
      window.showModal(state.modal.title, state.modal.text, 'Dance Again', function () { newGame(currentKey); });
    } else {
      showLocalModal();
    }
    var hint = el('hint');
    if (hint) hint.style.opacity = '0.55';
    syncStats();
  }

  function update(dt) {
    dt = Math.min(0.05, dt || 0);
    var cfg = state.cfg;
    if (state.phase === 'descend' || state.phase === 'holdBar' || state.phase === 'rest') {
      var idx = Math.min(state.round, ROUNDS - 1);
      var finalY = cfg.finals[idx];
      if (state.phase === 'descend') {
        var dur = cfg.dur[idx];
        var speed = (finalY - BAR_TOP) / (dur * 0.72);
        state.barY += speed * dt;
        if (state.barY >= finalY) { state.barY = finalY; state.phase = 'holdBar'; state.barTimer = 0.5; state.msg = 'Hold it…'; }
      } else if (state.phase === 'holdBar') {
        state.barTimer -= dt;
        if (state.barTimer <= 0) clearRound();
      } else if (state.phase === 'rest') {
        state.barTimer += dt;
        state.barY = Math.max(BAR_TOP, state.barY - 720 * dt);
        if (state.barTimer >= 1.25) { state.phase = 'descend'; state.barY = BAR_TOP; state.msg = 'Here comes the bar!'; state.msgColor = '#ffd6f0'; }
      }
    }

    // lean + stamina
    if (state.phase === 'descend' || state.phase === 'holdBar') {
      var want = state.holdRequest ? 1 : 0;
      if (want > 0 && state.stamina <= 0) want = 0.16;
      var rate = want > state.lean ? 2.4 : 3.4;
      var step = rate * dt;
      if (want > state.lean) state.lean = Math.min(want, state.lean + step);
      else state.lean = Math.max(want, state.lean - step);

      if (state.holdRequest && state.lean > 0.18) state.stamina -= (cfg.drain * 0.35 + cfg.drain * 0.65 * state.lean) * dt;
      else state.stamina += cfg.regen * dt;
      state.stamina = clamp(state.stamina, 0, 100);

      if (headTop() <= state.barY + 6) { crash(); }
    } else if (state.phase === 'ready' || state.phase === 'rest') {
      state.stamina = clamp(state.stamina + cfg.regen * 0.7 * dt, 0, 100);
      state.lean = Math.max(0, state.lean - 2.2 * dt);
    }

    for (var i = state.floats.length - 1; i >= 0; i--) {
      var f = state.floats[i]; f.life -= dt; f.y -= 34 * dt;
      if (f.life <= 0) state.floats.splice(i, 1);
    }
    for (var j = state.sparkles.length - 1; j >= 0; j--) {
      var s = state.sparkles[j];
      s.life -= dt; s.x += s.vx * dt; s.y += s.vy * dt; s.vy += 60 * dt;
      if (s.life <= 0) state.sparkles.splice(j, 1);
    }
    state.shake *= Math.pow(0.001, dt);
    if (state.shake < 0.4) state.shake = 0;
    syncStats();
  }

  // ---------- drawing ----------
  function drawStage() {
    var g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#2b1c40');
    g.addColorStop(0.62, '#3a2357');
    g.addColorStop(1, '#241736');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // spotlights
    ctx.save();
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = '#ffd9f2';
    ctx.beginPath(); ctx.moveTo(220, 0); ctx.lineTo(120, FLOOR); ctx.lineTo(360, FLOOR); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#d9ecff';
    ctx.beginPath(); ctx.moveTo(700, 0); ctx.lineTo(560, FLOOR); ctx.lineTo(800, FLOOR); ctx.closePath(); ctx.fill();
    ctx.restore();

    // audience silhouettes
    ctx.fillStyle = 'rgba(15, 8, 24, 0.85)';
    for (var i = 0; i < 9; i++) {
      var ax = 60 + i * 100 + (i % 2) * 18, ay = FLOOR + 34 + (i % 3) * 12;
      ctx.beginPath(); ctx.arc(ax, ay - 16, 20, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(ax, ay + 22, 30, 22, 0, 0, Math.PI * 2); ctx.fill();
    }

    // floor
    var fg = ctx.createLinearGradient(0, FLOOR, 0, H);
    fg.addColorStop(0, '#5a3d7d');
    fg.addColorStop(1, '#392350');
    ctx.fillStyle = fg;
    ctx.fillRect(0, FLOOR, W, H - FLOOR);
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 2;
    for (var k = 0; k < 8; k++) {
      ctx.beginPath();
      ctx.moveTo(-40 + k * 140, FLOOR);
      ctx.lineTo(-160 + k * 200, H);
      ctx.stroke();
    }
  }

  function drawBar() {
    var y = state.barY;
    ctx.save();
    // bamboo bar
    ctx.strokeStyle = '#c9a227';
    ctx.lineWidth = 14;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(150, y); ctx.lineTo(750, y); ctx.stroke();
    ctx.strokeStyle = '#8fbf5a';
    ctx.lineWidth = 10;
    ctx.beginPath(); ctx.moveTo(150, y - 1); ctx.lineTo(750, y - 1); ctx.stroke();
    // joints
    ctx.strokeStyle = 'rgba(120, 84, 24, 0.65)';
    ctx.lineWidth = 2;
    for (var x = 200; x < 750; x += 90) {
      ctx.beginPath(); ctx.moveTo(x, y - 8); ctx.lineTo(x, y + 8); ctx.stroke();
    }
    // stands at ends
    ctx.fillStyle = '#3d2b18';
    ctx.fillRect(138, y - 4, 12, FLOOR - y + 4);
    ctx.fillRect(750, y - 4, 12, FLOOR - y + 4);
    ctx.restore();
  }

  function drawDancer() {
    var a = angle();
    ctx.save();
    ctx.translate(PLAYER_X, FLOOR);
    ctx.rotate(a);
    // legs
    ctx.strokeStyle = '#f0c9a4';
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-8, 0); ctx.lineTo(-14, -62); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(8, 0); ctx.lineTo(16, -62); ctx.stroke();
    // shoes
    ctx.fillStyle = '#e26bb0';
    ctx.beginPath(); ctx.ellipse(-18, -64, 12, 8, -0.2, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(20, -64, 12, 8, 0.2, 0, Math.PI * 2); ctx.fill();
    // dress
    ctx.fillStyle = '#e26bb0';
    ctx.beginPath();
    ctx.moveTo(-34, -70);
    ctx.quadraticCurveTo(0, -120, 34, -70);
    ctx.lineTo(20, -176);
    ctx.quadraticCurveTo(0, -196, -20, -176);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath(); ctx.ellipse(0, -120, 20, 8, 0, 0, Math.PI * 2); ctx.fill();
    // arms raised
    ctx.strokeStyle = '#f0c9a4';
    ctx.lineWidth = 8;
    ctx.beginPath(); ctx.moveTo(-24, -150); ctx.quadraticCurveTo(-58, -190, -46, -216); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(24, -150); ctx.quadraticCurveTo(58, -190, 46, -216); ctx.stroke();
    // neck + head
    ctx.strokeStyle = '#f0c9a4';
    ctx.lineWidth = 9;
    ctx.beginPath(); ctx.moveTo(0, -186); ctx.lineTo(0, -202); ctx.stroke();
    ctx.fillStyle = '#f7d4b2';
    ctx.beginPath(); ctx.arc(0, -226, 24, 0, Math.PI * 2); ctx.fill();
    // hair
    ctx.fillStyle = '#5a3720';
    ctx.beginPath(); ctx.arc(0, -232, 24, Math.PI * 0.92, Math.PI * 2.08); ctx.fill();
    ctx.beginPath(); ctx.arc(-18, -214, 8, 0, Math.PI * 2); ctx.fill();
    // face
    ctx.fillStyle = '#3a2415';
    ctx.beginPath(); ctx.arc(-8, -228, 2.6, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(8, -228, 2.6, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#c2674f';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, -220, 7, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
    ctx.restore();

    // head marker for clarity while leaning
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 6]);
    ctx.beginPath(); ctx.moveTo(PLAYER_X - 290, headTop()); ctx.lineTo(PLAYER_X + 290, headTop()); ctx.stroke();
    ctx.restore();
  }

  function drawStamina() {
    var x = 40, y = H - 54, w = 240, h = 18;
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    if (ctx.roundRect) { ctx.beginPath(); ctx.roundRect(x, y, w, h, 9); ctx.fill(); } else ctx.fillRect(x, y, w, h);
    var frac = state.stamina / 100;
    var grad = ctx.createLinearGradient(x, 0, x + w, 0);
    grad.addColorStop(0, '#ff9ad5');
    grad.addColorStop(1, frac < 0.35 ? '#ff6b6b' : '#6ee7a8');
    ctx.fillStyle = grad;
    if (ctx.roundRect) { ctx.beginPath(); ctx.roundRect(x, y, Math.max(8, w * frac), h, 9); ctx.fill(); } else ctx.fillRect(x, y, Math.max(8, w * frac), h);
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.font = '700 13px ui-rounded, "Trebuchet MS", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('STAMINA', x, y - 8);
    ctx.restore();
  }

  function drawHud() {
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    if (ctx.roundRect) { ctx.beginPath(); ctx.roundRect(W - 258, 18, 234, 44, 22); ctx.fill(); } else ctx.fillRect(W - 258, 18, 234, 44);
    ctx.fillStyle = '#3a2357';
    ctx.font = '700 16px ui-rounded, "Trebuchet MS", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('ROUND', W - 240, 46);
    ctx.font = '800 20px ui-rounded, "Trebuchet MS", sans-serif';
    ctx.fillText(Math.min(state.round + 1, ROUNDS) + '/' + ROUNDS, W - 178, 47);
    ctx.font = '700 16px ui-rounded, "Trebuchet MS", sans-serif';
    ctx.fillText('SCORE', W - 116, 46);
    ctx.fillText(String(state.score), W - 58, 47);
    ctx.restore();
  }

  function drawPill() {
    if (!state.msg) return;
    ctx.save();
    ctx.font = '600 17px ui-rounded, "Trebuchet MS", sans-serif';
    var wd = Math.min(W - 60, ctx.measureText(state.msg).width + 52);
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    if (ctx.roundRect) { ctx.beginPath(); ctx.roundRect(W / 2 - wd / 2, 18, wd, 40, 20); ctx.fill(); }
    ctx.fillStyle = '#3a2357';
    ctx.textAlign = 'center';
    ctx.fillText(state.msg, W / 2, 45);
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
    for (var j = 0; j < state.sparkles.length; j++) {
      var s = state.sparkles[j];
      ctx.globalAlpha = clamp(s.life / s.max, 0, 1);
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  function draw() {
    if (!ctx) return;
    ctx.save();
    if (state.shake) ctx.translate((Math.random() - 0.5) * state.shake * 0.6, (Math.random() - 0.5) * state.shake * 0.6);
    drawStage();
    drawBar();
    drawDancer();
    drawStamina();
    drawHud();
    drawPill();
    drawFloats();
    ctx.restore();
  }

  function bind() {
    canvas = el('game-canvas');
    if (canvas) {
      ctx = canvas.getContext('2d');
      canvas.addEventListener('pointerdown', function (e) { e.preventDefault(); holdStart(); });
      window.addEventListener('pointerup', function () { holdEnd(); });
    }
    var btn = el('lean-btn');
    if (btn) {
      btn.addEventListener('pointerdown', function (e) { e.preventDefault(); holdStart(); });
      btn.addEventListener('pointerup', function (e) { e.preventDefault(); holdEnd(); });
      btn.addEventListener('pointerleave', function () { holdEnd(); });
      btn.addEventListener('pointercancel', function () { holdEnd(); });
      btn.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    }
    window.addEventListener('keydown', function (e) {
      if (e.code === 'Space' || e.key === 'ArrowUp') { e.preventDefault(); holdStart(); }
    });
    window.addEventListener('keyup', function (e) {
      if (e.code === 'Space' || e.key === 'ArrowUp') { e.preventDefault(); holdEnd(); }
    });
  }

  function loop() {
    update(1 / 60);
    draw();
    requestAnimationFrame(loop);
  }

  function boot() {
    if (typeof window.initGameFrame === 'function') {
      window.initGameFrame({
        title: 'Limbo',
        emoji: '🩰',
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

  window.__limbo = {
    state: state,
    init: newGame,
    newGame: newGame,
    update: update,
    draw: draw,
    holdStart: holdStart,
    holdEnd: holdEnd,
    headTop: headTop,
    finish: finish,
    crash: crash,
    clearRound: clearRound,
    cfg: DIFFS,
    W: W,
    H: H,
    ROUNDS: ROUNDS,
    FLOOR: FLOOR,
    BODY_H: BODY_H,
    BAR_TOP: BAR_TOP
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
