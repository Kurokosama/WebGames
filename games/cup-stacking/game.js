/* ============================================================
   Cup Stacking — stop the marker in the zone to stack the pyramid
   ============================================================ */
(function () {
  'use strict';

  var W = 900, H = 560;
  var TABLE_Y = 404;
  var BEST_KEY = 'best-cup-stacking';
  var TOTAL_CUPS = 15;

  var DIFFS = {
    easy:   { time: 38, speed: 1.45, zone: 0.26, key: 'easy' },
    medium: { time: 34, speed: 1.70, zone: 0.22, key: 'medium' },
    hard:   { time: 30, speed: 1.95, zone: 0.19, key: 'hard' }
  };

  var CUP_COLORS = ['#7bc4ff', '#ff9fb2', '#ffd166', '#8fe3c0', '#c9b6ff'];
  var CUP_DARK = ['#4a9fe0', '#e0778e', '#e0ad42', '#63c6a1', '#a68fe0'];

  var state = {
    cfg: DIFFS.easy,
    phase: 'start'
  };

  var ctx = null;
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
    var c = el('stat-cups'); if (c) c.textContent = String(state.cups);
    var b = el('stat-best'); if (b) b.textContent = state.best;
  }
  function zoneHalf() { return Math.max(0.034, state.cfg.zone / 2 - state.cups * 0.0034); }
  function markerSpeed() { return state.cfg.speed + state.cups * 0.05; }
  function markerPos() { return (Math.sin(state.markerT) + 1) / 2; }

  // ---------- lifecycle ----------
  function newGame(diffKey) {
    var cfg = DIFFS[diffKey] || DIFFS.easy;
    state.cfg = cfg;
    state.phase = 'pull';
    state.timeLeft = cfg.time;
    state.cups = 0;
    state.perfects = 0;
    state.streak = 0;
    state.score = 0;
    state.markerT = rand(0, Math.PI * 2);
    state.msg = 'Stop the marker in the green zone to stack!';
    state.msgColor = '#2b7a68';
    state.floats = [];
    state.sparkles = [];
    state.shake = 0;
    state.pulse = 0;
    state.slotFlash = 0;
    state.result = null;
    state.modal = null;
    state.best = loadBest();
    state.won = false;
    syncStats();
    hideModal();
  }

  function tap() {
    if (state.phase !== 'pull') return { type: 'idle' };
    var pos = markerPos();
    var delta = Math.abs(pos - 0.5);
    var half = zoneHalf();
    if (delta <= half) {
      var perfect = delta <= 0.022;
      state.cups += 1;
      state.streak += 1;
      state.perfects += perfect ? 1 : 0;
      state.score += 100 + (perfect ? 50 : 0);
      state.slotFlash = 1;
      state.pulse = 1;
      state.shake = Math.max(state.shake, perfect ? 0.16 : 0.08);
      var n = state.cups;
      state.msg = perfect
        ? '🌟 PERFECT STACK! Cup ' + n + ' of ' + TOTAL_CUPS + ' — +150'
        : '🥤 Cup ' + n + ' of ' + TOTAL_CUPS + ' stacked — +100';
      state.msgColor = perfect ? '#d8265c' : '#2b7a68';
      state.floats.push({ x: 450 + rand(-30, 30), y: TABLE_Y - 210, life: 1, text: perfect ? 'PERFECT +150' : '+100', color: perfect ? '#d8265c' : '#2b7a68' });
      for (var i = 0; i < 7; i++) {
        state.sparkles.push({ x: 450 + rand(-60, 60), y: TABLE_Y - 40 - rand(0, 160), vx: rand(-50, 50), vy: -rand(30, 110), life: 0.6 });
      }
      state.markerT = rand(0, Math.PI * 2);
      if (state.cups >= TOTAL_CUPS) {
        finish(true);
        return { type: 'stack', perfect: perfect, cups: state.cups, champion: true };
      }
      syncStats();
      return { type: 'stack', perfect: perfect, cups: state.cups };
    }
    state.timeLeft = Math.max(0, state.timeLeft - 1.0);
    state.cups = Math.max(0, state.cups - 1);
    state.streak = 0;
    state.shake = 0.5;
    state.msg = '😖 Oops — the cup wobbled! −1s';
    state.msgColor = '#c05a2a';
    state.markerT = rand(0, Math.PI * 2);
    syncStats();
    return { type: 'miss' };
  }

  function finish(won) {
    if (state.phase === 'over') return;
    state.phase = 'over';
    state.won = won;
    var finalScore = state.score;
    if (won) finalScore += Math.round(Math.max(0, state.timeLeft) * 12);
    state.result = { won: won, score: finalScore, cups: state.cups, perfects: state.perfects };
    if (finalScore > state.best) { state.best = finalScore; saveBest(); }
    state.msg = won ? '🏆 Pyramid complete!' : '⏰ Time is up!';
    state.msgColor = won ? '#1f7a3a' : '#b8402c';
    state.modal = won
      ? { title: '🏆 Cup Stacking Champion!', text: 'You stacked all ' + TOTAL_CUPS + ' cups with ' + state.perfects + ' perfect stacks and ' + Math.max(0, state.timeLeft).toFixed(1) + 's to spare! Score: ' + finalScore + '.' }
      : { title: '⏰ Time is up!', text: 'You stacked ' + state.cups + ' cups and scored ' + finalScore + '. Watch the marker speed up and aim for the green centre — try again!' };
    if (typeof window.showModal === 'function') {
      window.showModal(state.modal.title, state.modal.text, 'Stack Again', function () { newGame(currentDiffKey()); });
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
    state.slotFlash = Math.max(0, state.slotFlash - dt * 2);
    for (var i = state.floats.length - 1; i >= 0; i--) {
      var f = state.floats[i];
      f.life -= dt * 1.3;
      f.y -= dt * 48;
      if (f.life <= 0) state.floats.splice(i, 1);
    }
    for (var j = state.sparkles.length - 1; j >= 0; j--) {
      var s = state.sparkles[j];
      s.x += s.vx * dt; s.y += s.vy * dt; s.vy += 90 * dt; s.life -= dt;
      if (s.life <= 0) state.sparkles.splice(j, 1);
    }
    if (state.phase !== 'pull') return;
    state.timeLeft -= dt;
    state.markerT += markerSpeed() * dt;
    if (state.markerT > Math.PI * 200) state.markerT -= Math.PI * 200;
    if (state.timeLeft <= 0) { state.timeLeft = 0; finish(false); return; }
    syncStats();
  }

  // ---------- drawing ----------
  function drawKitchen() {
    var g = ctx.createLinearGradient(0, 0, 0, TABLE_Y);
    g.addColorStop(0, '#eaf7ff');
    g.addColorStop(1, '#d4ecff');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, TABLE_Y);
    // window
    ctx.fillStyle = '#bfe3ff';
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 10;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(62, 64, 190, 150, 14); else ctx.rect(62, 64, 190, 150);
    ctx.fill(); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(157, 64); ctx.lineTo(157, 214); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(62, 140); ctx.lineTo(252, 140); ctx.stroke();
    // sun through window
    ctx.fillStyle = 'rgba(255, 226, 130, 0.9)';
    ctx.beginPath(); ctx.arc(120, 104, 24, 0, Math.PI * 2); ctx.fill();
    // wall shelf
    ctx.fillStyle = '#d9b98e';
    ctx.fillRect(560, 150, 260, 12);
    ctx.fillStyle = '#c7a373';
    ctx.fillRect(590, 118, 26, 32);
    ctx.fillRect(632, 126, 22, 24);
    ctx.fillRect(700, 112, 30, 38);
    ctx.fillStyle = '#9f7a4d';
    for (var i = 0; i < 6; i++) ctx.fillRect(568 + i * 42, 186, 30, 28);
    // table
    var tg = ctx.createLinearGradient(0, TABLE_Y, 0, H);
    tg.addColorStop(0, '#d9a86a');
    tg.addColorStop(0.25, '#c78f50');
    tg.addColorStop(1, '#a9713b');
    ctx.fillStyle = tg;
    ctx.fillRect(0, TABLE_Y, W, H - TABLE_Y);
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fillRect(0, TABLE_Y, W, 6);
    ctx.strokeStyle = 'rgba(120, 75, 30, 0.25)';
    ctx.lineWidth = 2;
    for (var k = 0; k < 5; k++) {
      ctx.beginPath();
      ctx.moveTo(0, TABLE_Y + 60 + k * 24);
      ctx.quadraticCurveTo(W / 2, TABLE_Y + 50 + k * 24, W, TABLE_Y + 60 + k * 24);
      ctx.stroke();
    }
  }

  function cupAt(row, col) {
    // row 0 = bottom (5 cups), row 4 = top (1 cup)
    var cols = 5 - row;
    var cupW = 62, cupH = 62;
    var spacing = 64;
    var rowWidth = cols * spacing;
    var x = 450 - rowWidth / 2 + col * spacing + spacing / 2;
    var y = TABLE_Y - row * 46;
    return { x: x, y: y, w: cupW, h: cupH, row: row, col: col };
  }

  function cupIndex(row, col) {
    var idx = 0;
    for (var r = 0; r < row; r++) idx += 5 - r;
    return idx + col;
  }

  function drawCup(x, y, w, h, color, dark, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha === undefined ? 1 : alpha;
    ctx.beginPath();
    ctx.moveTo(x - w / 2, y);
    ctx.lineTo(x + w / 2, y);
    ctx.lineTo(x + w * 0.34, y - h);
    ctx.lineTo(x - w * 0.34, y - h);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = dark;
    ctx.lineWidth = 3;
    ctx.stroke();
    // rim
    ctx.beginPath();
    ctx.ellipse(x, y - h, w * 0.34, 7, 0, 0, Math.PI * 2);
    ctx.fillStyle = dark;
    ctx.fill();
    // highlight stripe
    ctx.beginPath();
    ctx.moveTo(x - w * 0.22, y - h * 0.8);
    ctx.lineTo(x - w * 0.3, y - h * 0.18);
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.restore();
  }

  function drawPyramid() {
    var shake = state.shake > 0 ? rand(-2, 2) * state.shake * 4 : 0;
    ctx.save();
    ctx.translate(shake, 0);
    for (var row = 0; row < 5; row++) {
      var cols = 5 - row;
      for (var col = 0; col < cols; col++) {
        var idx = cupIndex(row, col);
        var c = cupAt(row, col);
        var filled = idx < state.cups;
        var justPlaced = filled && idx === state.cups - 1 && state.slotFlash > 0;
        if (filled) {
          var pal = CUP_COLORS[idx % CUP_COLORS.length];
          var dark = CUP_DARK[idx % CUP_DARK.length];
          var scaleUp = justPlaced ? 1 + state.slotFlash * 0.12 : 1;
          ctx.save();
          ctx.translate(c.x, c.y);
          ctx.scale(scaleUp, scaleUp);
          drawCup(0, 0, c.w, c.h, pal, dark, 1);
          ctx.restore();
        } else {
          ctx.save();
          ctx.globalAlpha = 0.35;
          ctx.setLineDash([6, 6]);
          ctx.strokeStyle = '#b7a48c';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(c.x - c.w / 2, c.y);
          ctx.lineTo(c.x + c.w / 2, c.y);
          ctx.lineTo(c.x + c.w * 0.34, c.y - c.h);
          ctx.lineTo(c.x - c.w * 0.34, c.y - c.h);
          ctx.closePath();
          ctx.stroke();
          ctx.restore();
        }
      }
    }
    ctx.restore();
    // base shadow
    ctx.fillStyle = 'rgba(90, 55, 20, 0.18)';
    ctx.beginPath();
    ctx.ellipse(450, TABLE_Y + 12, 210, 16, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawTrack() {
    var x0 = 170, x1 = 730, y = 494, h = 26;
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.strokeStyle = 'rgba(120, 80, 35, 0.25)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x0, y, x1 - x0, h, 14); else ctx.rect(x0, y, x1 - x0, h);
    ctx.fill(); ctx.stroke();
    // ticks
    ctx.strokeStyle = 'rgba(120, 80, 35, 0.28)';
    ctx.lineWidth = 2;
    for (var i = 1; i < 10; i++) {
      var tx = x0 + (x1 - x0) * (i / 10);
      ctx.beginPath(); ctx.moveTo(tx, y + 4); ctx.lineTo(tx, y + 12); ctx.stroke();
    }
    // target zone
    var half = zoneHalf();
    var zx1 = 450 - half * (x1 - x0);
    var zx2 = 450 + half * (x1 - x0);
    ctx.fillStyle = 'rgba(64, 190, 130, 0.55)';
    ctx.strokeStyle = '#2b9a6d';
    ctx.lineWidth = 3;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(zx1, y + 2, Math.max(8, zx2 - zx1), h - 4, 8); else ctx.rect(zx1, y + 2, Math.max(8, zx2 - zx1), h - 4);
    ctx.fill(); ctx.stroke();
    // center perfect line
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 4]);
    ctx.beginPath(); ctx.moveTo(450, y + 2); ctx.lineTo(450, y + h - 2); ctx.stroke();
    ctx.setLineDash([]);
    // marker
    var pos = markerPos();
    var mx = x0 + pos * (x1 - x0);
    ctx.fillStyle = '#e84c74';
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(mx, y - 4);
    ctx.lineTo(mx - 12, y - 24);
    ctx.lineTo(mx + 12, y - 24);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#e84c74';
    ctx.fillRect(mx - 2.5, y - 4, 5, h + 8);
    ctx.fillStyle = '#7a5327';
    ctx.font = '800 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('STACK ZONE', 450, y + h + 24);
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(120, 80, 35, 0.75)';
    ctx.font = '700 12px system-ui, sans-serif';
    ctx.fillText('SPEED ' + markerSpeed().toFixed(1) + 'x', x0, y - 34);
  }

  function drawHud() {
    if (!ctx.roundRect) return;
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.strokeStyle = 'rgba(35, 91, 130, 0.16)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(W - 236, 18, 216, 76, 18); ctx.fill(); ctx.stroke();
    ctx.textAlign = 'left';
    ctx.fillStyle = '#56778c';
    ctx.font = '700 13px system-ui, sans-serif';
    ctx.fillText('TIME', W - 216, 42);
    ctx.fillText('CUPS', W - 142, 42);
    ctx.fillText('BEST', W - 56, 42);
    ctx.fillStyle = '#22475c';
    ctx.font = '800 22px system-ui, sans-serif';
    ctx.fillText(Math.max(0, state.timeLeft).toFixed(1) + 's', W - 216, 70);
    ctx.fillStyle = state.cups >= 10 ? '#1f7a3a' : '#2b7a68';
    ctx.fillText(state.cups + '/' + TOTAL_CUPS, W - 142, 70);
    ctx.fillStyle = '#386182';
    ctx.fillText(String(state.best), W - 56, 70);
  }

  function drawMessage() {
    if (!ctx.roundRect) return;
    ctx.fillStyle = 'rgba(255,255,255,0.86)';
    ctx.strokeStyle = 'rgba(35, 91, 130, 0.18)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(246, 20, 408, 44, 22); ctx.fill(); ctx.stroke();
    ctx.fillStyle = state.msgColor;
    ctx.font = '700 15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(state.msg, 450, 48);
  }

  function drawCombo() {
    if (state.streak < 3 || state.phase !== 'pull') return;
    var scale = 1 + state.pulse * 0.12;
    ctx.save();
    ctx.translate(450, 118);
    ctx.scale(scale, scale);
    ctx.fillStyle = 'rgba(232, 76, 116, 0.92)';
    ctx.font = '900 24px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('🔥 PERFECT STREAK ×' + state.streak, 0, 0);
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

  function drawSparkles() {
    for (var i = 0; i < state.sparkles.length; i++) {
      var s = state.sparkles[i];
      ctx.save();
      ctx.globalAlpha = Math.max(0, s.life * 1.7);
      ctx.fillStyle = '#ffd166';
      ctx.beginPath(); ctx.arc(s.x, s.y, 3 + (1 - s.life) * 4, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  }

  function draw() {
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);
    drawKitchen();
    drawPyramid();
    drawTrack();
    drawSparkles();
    drawCombo();
    drawFloats();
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
    if (b) b.textContent = 'Stack Again';
    modal.classList.remove('hidden');
  }
  function hideModal() {
    var modal = el('modal');
    if (modal) modal.classList.add('hidden');
  }

  // ---------- input ----------
  function setupInput() {
    var btn = el('stack-btn');
    if (btn) {
      var handler = function (e) {
        if (e && e.preventDefault) e.preventDefault();
        btn.classList.add('pressed');
        setTimeout(function () { btn.classList.remove('pressed'); }, 90);
        tap();
      };
      if (window.PointerEvent) btn.addEventListener('pointerdown', handler);
      else btn.addEventListener('mousedown', handler);
      btn.addEventListener('touchstart', function (e) { e.preventDefault(); handler(e); }, { passive: false });
    }
    var modalBtn = el('modal-btn');
    if (modalBtn) modalBtn.addEventListener('click', function () { newGame(currentDiffKey()); });
    window.addEventListener('keydown', function (e) {
      if (e.code === 'Space' || e.key === ' ') {
        if (e.repeat) return;
        e.preventDefault();
        tap();
      }
    });
  }

  // ---------- boot ----------
  if (typeof window.initGameFrame === 'function') {
    window.initGameFrame({
      title: 'Cup Stacking',
      emoji: '🥤',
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

  window.__cup = {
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
    TOTAL_CUPS: TOTAL_CUPS
  };
})();
