/* ============================================================
   Tug of War — tap alternating buttons to pull the rope
   ============================================================ */
(function () {
  'use strict';

  var W = 900, H = 560;
  var GROUND = 436;
  var BEST_KEY = 'best-tug-of-war';
  var CUPS = 0; // unused, kept for clarity

  var DIFFS = {
    easy:   { time: 26, ai: 0.055, surge: 1.7, regen: 0.42, key: 'easy' },
    medium: { time: 23, ai: 0.075, surge: 1.9, regen: 0.37, key: 'medium' },
    hard:   { time: 20, ai: 0.095, surge: 2.1, regen: 0.33, key: 'hard' }
  };

  var PLAYER_COLOR = '#3d7ff0';
  var PLAYER_DARK = '#2a58b0';
  var RIVAL_COLOR = '#f2674f';
  var RIVAL_DARK = '#b8402c';

  var state = {
    cfg: DIFFS.easy,
    phase: 'start'
  };

  var canvas = null, ctx = null;
  var time = 0;

  // ---------- helpers ----------
  function el(id) { return document.getElementById(id); }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function loadBest() {
    try { return parseInt(localStorage.getItem(BEST_KEY) || '0', 10) || 0; } catch (e) { return 0; }
  }
  function saveBest() {
    try { localStorage.setItem(BEST_KEY, String(state.best)); } catch (e) { /* ignore */ }
  }
  function syncStats() {
    var t = el('stat-time'); if (t) t.textContent = Math.max(0, state.timeLeft).toFixed(1);
    var l = el('stat-lead'); if (l) l.textContent = (state.tug >= 0 ? '+' : '') + Math.round(state.tug * 100) + '%';
    var b = el('stat-best'); if (b) b.textContent = state.best;
  }

  // ---------- game lifecycle ----------
  function newGame(diffKey) {
    var cfg = DIFFS[diffKey] || DIFFS.easy;
    state.cfg = cfg;
    state.phase = 'pull';
    state.timeLeft = cfg.time;
    state.tug = 0;
    state.stamina = 1;
    state.lastKey = null;
    state.streak = 0;
    state.taps = 0;
    state.surgeActive = 0;
    state.nextSurge = rand(3.2, 5.6);
    state.heaveWarned = false;
    state.msg = 'Tap ⬅️ and ➡️ alternately to pull!';
    state.msgColor = '#2a58b0';
    state.floats = [];
    state.dust = [];
    state.shake = 0;
    state.pulse = 0;
    state.result = null;
    state.modal = null;
    state.best = loadBest();
    syncStats();
    hideModal();
  }

  function tap(key) {
    if (state.phase !== 'pull') return { type: 'idle' };
    if (state.stamina < 0.105) {
      state.msg = '😮‍💨 Out of breath — wait a moment!';
      state.msgColor = '#c05a2a';
      state.stamina = 0;
      return { type: 'tired' };
    }
    var alternate = key !== state.lastKey && (key === 'left' || key === 'right');
    var multiplier = alternate ? 1.45 : 1.0;
    if (state.surgeActive > 0) multiplier *= 1.8;
    var gain = 0.034 * multiplier;
    state.tug = clamp(state.tug + gain, -1, 1);
    state.stamina = Math.max(0, state.stamina - 0.10);
    state.lastKey = key;
    state.streak = alternate ? state.streak + 1 : 1;
    state.taps += 1;
    state.pulse = 1;
    state.shake = Math.max(state.shake, 0.12);
    state.floats.push({
      x: 300 + rand(-40, 40), y: GROUND - 120, life: 1,
      text: '+' + Math.round(gain * 100), color: state.surgeActive > 0 ? '#d8265c' : (alternate ? '#2a58b0' : '#8a6a3a')
    });
    for (var i = 0; i < 3; i++) {
      state.dust.push({ x: 150 + rand(-10, 20), y: GROUND + rand(-4, 10), vx: -rand(20, 70), vy: -rand(10, 50), life: 0.5 });
    }
    if (state.streak === 3 || state.streak === 6 || state.streak === 10) {
      state.msg = '🔥 COMBO ×' + state.streak + ' — keep switching sides!';
      state.msgColor = '#d8265c';
    }
    if (state.tug >= 1) { finish(true); return { type: 'pull', gained: gain, champion: true }; }
    syncStats();
    return { type: 'pull', gained: gain, alternate: alternate };
  }

  function finish(won) {
    if (state.phase === 'over') return;
    state.phase = 'over';
    state.tug = clamp(state.tug, -1, 1);
    var base = won ? 520 + Math.round(state.tug * 140) + Math.round(Math.max(0, state.timeLeft) * 9)
                   : Math.max(0, 220 + Math.round(state.tug * 160) + Math.round(Math.max(0, state.timeLeft) * 4));
    state.result = { won: won, score: base };
    if (base > state.best) { state.best = base; saveBest(); }
    state.msg = won ? '🏆 You pulled them over the line!' : '😅 The rival team pulled you over!';
    state.msgColor = won ? '#1f7a3a' : '#b8402c';
    state.modal = won
      ? { title: '🏆 Tug-of-War Champion!', text: 'You dragged the rival team across the line with ' + state.taps + ' pulls and ' + Math.round(state.tug * 100) + '% lead! Score: ' + base + '.' }
      : { title: '💪 So Close!', text: 'The rivals edged you out at ' + Math.round(state.tug * 100) + '%. Keep switching sides and time your strokes — score: ' + base + '.' };
    if (typeof window.showModal === 'function') {
      window.showModal(state.modal.title, state.modal.text, 'Pull Again', function () { newGame(currentDiffKey()); });
    } else {
      showLocalModal();
    }
    syncStats();
  }

  function currentDiffKey() {
    var keys = Object.keys(DIFFS);
    for (var i = 0; i < keys.length; i++) if (DIFFS[keys[i]] === state.cfg) return keys[i];
    return 'easy';
  }

  // ---------- update ----------
  function update(dt) {
    time += dt;
    state.pulse = Math.max(0, state.pulse - dt * 3);
    state.shake = Math.max(0, state.shake - dt);
    for (var i = state.floats.length - 1; i >= 0; i--) {
      var f = state.floats[i];
      f.life -= dt * 1.4;
      f.y -= dt * 46;
      if (f.life <= 0) state.floats.splice(i, 1);
    }
    for (var j = state.dust.length - 1; j >= 0; j--) {
      var d = state.dust[j];
      d.x += d.vx * dt; d.y += d.vy * dt; d.vy += 120 * dt; d.life -= dt;
      if (d.life <= 0) state.dust.splice(j, 1);
    }
    if (state.phase !== 'pull') return;

    state.timeLeft -= dt;
    state.stamina = Math.min(1, state.stamina + state.cfg.regen * dt);

    if (state.surgeActive > 0) {
      state.surgeActive -= dt;
      if (state.surgeActive <= 0) {
        state.msg = 'Phew — the surge is over. Steady pulls!';
        state.msgColor = '#2a58b0';
      }
    } else {
      state.nextSurge -= dt;
      if (state.nextSurge <= 0) {
        state.surgeActive = 1.25;
        state.nextSurge = rand(4.2, 7.2);
        state.msg = '💥 HEAVE! Tap fast — double pulls!';
        state.msgColor = '#d8265c';
        state.shake = 0.3;
      }
    }

    var ai = state.cfg.ai * (state.surgeActive > 0 ? state.cfg.surge : 1);
    state.tug = clamp(state.tug - ai * dt, -1, 1);

    if (state.tug <= -1) { finish(false); return; }
    if (state.timeLeft <= 0) { finish(state.tug > 0); return; }
    syncStats();
  }

  // ---------- drawing ----------
  function drawSky() {
    var g = ctx.createLinearGradient(0, 0, 0, GROUND);
    g.addColorStop(0, '#bfe3ff');
    g.addColorStop(1, '#eaf7ff');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, GROUND);
    ctx.fillStyle = 'rgba(255, 230, 150, 0.9)';
    ctx.beginPath(); ctx.arc(116, 92, 46, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255, 240, 190, 0.5)';
    ctx.beginPath(); ctx.arc(116, 92, 66, 0, Math.PI * 2); ctx.fill();
    var clouds = [[300, 110, 1.0], [560, 76, 0.78], [760, 150, 0.62]];
    for (var i = 0; i < clouds.length; i++) {
      var c = clouds[i];
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath();
      ctx.arc(c[0], c[1], 28 * c[2], 0, Math.PI * 2);
      ctx.arc(c[0] + 30 * c[2], c[1] - 10 * c[2], 22 * c[2], 0, Math.PI * 2);
      ctx.arc(c[0] + 58 * c[2], c[1] + 2 * c[2], 24 * c[2], 0, Math.PI * 2);
      ctx.fill();
    }
    // distant hills
    ctx.fillStyle = '#a8dd8a';
    ctx.beginPath();
    ctx.moveTo(0, GROUND);
    ctx.quadraticCurveTo(150, GROUND - 150, 340, GROUND);
    ctx.quadraticCurveTo(470, GROUND - 110, 620, GROUND);
    ctx.quadraticCurveTo(760, GROUND - 160, 900, GROUND - 40);
    ctx.lineTo(900, GROUND); ctx.closePath(); ctx.fill();
  }

  function drawField() {
    var g = ctx.createLinearGradient(0, GROUND, 0, H);
    g.addColorStop(0, '#93d16d');
    g.addColorStop(1, '#5fa843');
    ctx.fillStyle = g;
    ctx.fillRect(0, GROUND, W, H - GROUND);
    ctx.fillStyle = '#d9bd92';
    ctx.fillRect(0, GROUND + 16, W, 52);
    ctx.fillStyle = 'rgba(150, 110, 60, 0.28)';
    for (var i = 0; i < 40; i++) {
      var x = (i * 97 + 31) % W;
      var y = GROUND + 24 + ((i * 53) % 38);
      ctx.fillRect(x, y, 3, 2);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 4;
    ctx.setLineDash([14, 14]);
    ctx.beginPath(); ctx.moveTo(450, GROUND + 30); ctx.lineTo(450, H); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.font = '700 15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('PULL LINE', 450, H - 12);
  }

  function drawRope() {
    var flagX = 450 + state.tug * 240;
    var leftEnd = flagX - 235, rightEnd = flagX + 235;
    var y = GROUND - 34;
    // rope shadow
    ctx.strokeStyle = 'rgba(80, 50, 20, 0.22)';
    ctx.lineWidth = 12;
    ctx.beginPath(); ctx.moveTo(leftEnd, y + 24); ctx.lineTo(rightEnd, y + 24); ctx.stroke();
    // rope body
    ctx.strokeStyle = '#b07a3c';
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(leftEnd, y); ctx.lineTo(rightEnd, y); ctx.stroke();
    ctx.strokeStyle = '#8a5a28';
    ctx.lineWidth = 9;
    ctx.setLineDash([5, 13]);
    ctx.beginPath(); ctx.moveTo(leftEnd, y); ctx.lineTo(rightEnd, y); ctx.stroke();
    ctx.setLineDash([]);
    // center flag
    ctx.fillStyle = '#6b4a24';
    ctx.fillRect(flagX - 3, y - 52, 6, 52);
    ctx.fillStyle = state.tug >= 0 ? PLAYER_COLOR : RIVAL_COLOR;
    ctx.beginPath();
    ctx.moveTo(flagX + 3, y - 52);
    ctx.lineTo(flagX + 46, y - 40);
    ctx.lineTo(flagX + 3, y - 28);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = '800 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('★', flagX + 22, y - 36);
  }

  function drawTeam(side, endX, color, dark) {
    // side -1 = left team faces right, side 1 = right team faces left
    var dir = side < 0 ? 1 : -1;
    var lean = side < 0 ? -(0.18 + state.tug * 0.10) : (0.18 - state.tug * 0.10);
    var sink = side < 0 ? -state.tug * 8 : state.tug * 8;
    for (var i = 0; i < 5; i++) {
      var bob = Math.sin(time * 5.4 + i * 1.3 + side) * 2.4;
      var x = endX + dir * (52 + i * 56);
      var y = GROUND + 2 + bob + sink * (0.4 + i * 0.1);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(lean * (0.8 + i * 0.08));
      // legs
      ctx.strokeStyle = '#5c4a36';
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-8, -34); ctx.lineTo(-12, 0); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(8, -34); ctx.lineTo(14, 0); ctx.stroke();
      // body
      ctx.fillStyle = i % 2 === 0 ? color : dark;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(-15, -78, 30, 48, 12);
      else ctx.rect(-15, -78, 30, 48);
      ctx.fill();
      // head
      ctx.fillStyle = i % 2 === 0 ? '#f2c9a0' : '#e0ac82';
      ctx.beginPath(); ctx.arc(0, -94, 15, 0, Math.PI * 2); ctx.fill();
      // hair
      ctx.fillStyle = i % 2 === 0 ? '#4a3423' : '#69452b';
      ctx.beginPath(); ctx.arc(0, -99, 14, Math.PI, 0); ctx.fill();
      // arms pulling the rope
      ctx.strokeStyle = '#f2c9a0';
      ctx.lineWidth = 7;
      ctx.beginPath(); ctx.moveTo(-4, -66); ctx.lineTo(dir * 34, -58); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(6, -62); ctx.lineTo(dir * 34, -50); ctx.stroke();
      ctx.restore();
    }
  }

  function drawHud() {
    if (!ctx.roundRect) return;
    ctx.fillStyle = 'rgba(255,255,255,0.86)';
    ctx.strokeStyle = 'rgba(90, 60, 20, 0.16)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(W - 236, 18, 216, 76, 18); ctx.fill(); ctx.stroke();
    ctx.textAlign = 'left';
    ctx.fillStyle = '#8a6a3a';
    ctx.font = '700 13px system-ui, sans-serif';
    var lead = (state.tug >= 0 ? '+' : '') + Math.round(state.tug * 100) + '%';
    ctx.fillText('TIME', W - 216, 42);
    ctx.fillText('LEAD', W - 136, 42);
    ctx.fillText('BEST', W - 56, 42);
    ctx.fillStyle = '#3c2a12';
    ctx.font = '800 22px system-ui, sans-serif';
    ctx.fillText(Math.max(0, state.timeLeft).toFixed(1) + 's', W - 216, 70);
    ctx.fillStyle = state.tug >= 0 ? PLAYER_DARK : RIVAL_DARK;
    ctx.fillText(lead, W - 136, 70);
    ctx.fillStyle = '#6b4a24';
    ctx.fillText(String(state.best), W - 56, 70);
  }

  function drawMessage() {
    if (!ctx.roundRect) return;
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.strokeStyle = 'rgba(90, 60, 20, 0.18)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(276, 20, 348, 44, 22); ctx.fill(); ctx.stroke();
    ctx.fillStyle = state.msgColor;
    ctx.font = '700 15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(state.msg, 450, 48);
  }

  function drawStamina() {
    var x = 28, y = H - 78, w = 262, h = 22;
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.strokeStyle = 'rgba(90, 60, 20, 0.18)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x - 6, y - 26, w + 12, h + 34, 14);
    else ctx.rect(x - 6, y - 26, w + 12, h + 34);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#8a6a3a';
    ctx.font = '800 13px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('STAMINA', x, y - 8);
    ctx.fillStyle = '#f0e4cf';
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, 10); else ctx.rect(x, y, w, h);
    ctx.fill();
    var frac = state.stamina;
    var color = frac > 0.55 ? '#57bf5b' : frac > 0.25 ? '#f2b43a' : '#f2674f';
    if (frac < 0.16) color = (Math.floor(time * 6) % 2 === 0) ? '#f2674f' : '#ffb0a0';
    ctx.fillStyle = color;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, Math.max(10, w * frac), h, 10); else ctx.rect(x, y, Math.max(10, w * frac), h);
    ctx.fill();
  }

  function drawCombo() {
    if (state.streak < 3 || state.phase !== 'pull') return;
    var scale = 1 + state.pulse * 0.12;
    ctx.save();
    ctx.translate(450, GROUND - 110);
    ctx.scale(scale, scale);
    ctx.fillStyle = 'rgba(216, 38, 92, 0.92)';
    ctx.font = '900 26px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('🔥 COMBO ×' + state.streak, 0, 0);
    ctx.restore();
  }

  function drawSurge() {
    if (state.surgeActive <= 0 || state.phase !== 'pull') return;
    var a = 0.55 + 0.45 * Math.abs(Math.sin(time * 10));
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillStyle = '#d8265c';
    ctx.font = '900 34px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('💥 HEAVE! PULL!', 450, GROUND - 166);
    ctx.restore();
  }

  function drawFloats() {
    for (var i = 0; i < state.floats.length; i++) {
      var f = state.floats[i];
      ctx.save();
      ctx.globalAlpha = Math.max(0, f.life);
      ctx.fillStyle = f.color;
      ctx.font = '800 22px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(f.text, f.x, f.y);
      ctx.restore();
    }
  }

  function drawDust() {
    for (var i = 0; i < state.dust.length; i++) {
      var d = state.dust[i];
      ctx.save();
      ctx.globalAlpha = Math.max(0, d.life * 1.6);
      ctx.fillStyle = 'rgba(190, 158, 110, 0.9)';
      ctx.beginPath(); ctx.arc(d.x, d.y, 4 + (1 - d.life) * 5, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  }

  function draw() {
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (state.shake > 0) {
      ctx.translate(rand(-3, 3) * state.shake * 3, rand(-2, 2) * state.shake * 3);
    }
    drawSky();
    drawField();
    var flagX = 450 + state.tug * 240;
    drawTeam(-1, flagX - 235, PLAYER_COLOR, PLAYER_DARK);
    drawTeam(1, flagX + 235, RIVAL_COLOR, RIVAL_DARK);
    drawRope();
    drawDust();
    drawCombo();
    drawSurge();
    drawFloats();
    drawStamina();
    drawHud();
    drawMessage();
  }

  // ---------- modal fallback ----------
  function showLocalModal() {
    var modal = el('modal');
    if (!modal) return;
    var t = el('modal-title'), p = el('modal-text'), b = el('modal-btn');
    if (t) t.textContent = state.modal.title;
    if (p) p.textContent = state.modal.text;
    if (b) b.textContent = 'Pull Again';
    modal.classList.remove('hidden');
  }
  function hideModal() {
    var modal = el('modal');
    if (modal) modal.classList.add('hidden');
  }

  // ---------- input ----------
  function pressKey(kind, ev) {
    if (ev && ev.type === 'keydown' && ev.repeat) return;
    tap(kind);
    if (ev && ev.preventDefault) ev.preventDefault();
  }

  function setupInput() {
    var left = el('pull-left'), right = el('pull-right');
    function bind(btn, kind) {
      if (!btn) return;
      var handler = function (e) {
        if (e && e.preventDefault) e.preventDefault();
        btn.classList.add('pressed');
        setTimeout(function () { btn.classList.remove('pressed'); }, 90);
        tap(kind);
      };
      if (window.PointerEvent) btn.addEventListener('pointerdown', handler);
      else btn.addEventListener('mousedown', handler);
      btn.addEventListener('touchstart', function (e) { e.preventDefault(); handler(e); }, { passive: false });
    }
    bind(left, 'left');
    bind(right, 'right');
    var modalBtn = el('modal-btn');
    if (modalBtn) modalBtn.addEventListener('click', function () { newGame(currentDiffKey()); });
    window.addEventListener('keydown', function (e) {
      if (e.code === 'ArrowLeft' || e.key === 'a' || e.key === 'A') pressKey('left', e);
      else if (e.code === 'ArrowRight' || e.key === 'd' || e.key === 'D') pressKey('right', e);
      else if (e.code === 'Space' || e.key === ' ') pressKey('space', e);
    });
  }

  // ---------- boot ----------
  if (typeof window.initGameFrame === 'function') {
    window.initGameFrame({
      title: 'Tug of War',
      emoji: '🪢',
      difficulties: [
        { key: 'easy', value: 'easy', label: 'Easy' },
        { key: 'medium', value: 'medium', label: 'Medium' },
        { key: 'hard', value: 'hard', label: 'Hard' }
      ],
      defaultDifficulty: 'easy',
      onDifficulty: function (key) { newGame(key); },
      onRestart: function () { newGame(currentDiffKey()); }
    });
  }

  var cvs = el('game-canvas');
  if (cvs && cvs.getContext) {
    canvas = cvs;
    ctx = cvs.getContext('2d');
  }
  setupInput();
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

  window.__tug = {
    state: state,
    init: newGame,
    newGame: newGame,
    update: update,
    draw: draw,
    tap: tap,
    finish: finish,
    cfg: DIFFS,
    W: W,
    H: H,
    GROUND: GROUND
  };
})();
