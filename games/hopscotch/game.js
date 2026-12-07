/* ============================================================
   Hopscotch — time your press as the chalk ring closes
   ============================================================ */
(function () {
  'use strict';

  var W = 900, H = 560;
  var BEST_KEY = 'best-hopscotch';
  var HOPS = 10;
  var FLASH = 0.55;
  var FLASH_MISS = 0.7;

  var DIFFS = {
    easy:   { window: 1.05, band: 0.155, mult: 1.0 },
    medium: { window: 0.85, band: 0.125, mult: 1.15 },
    hard:   { window: 0.68, band: 0.100, mult: 1.3 }
  };

  function buildTiles() {
    var tiles = [];
    for (var i = 0; i < HOPS; i++) {
      tiles.push({
        x: 116 + i * 74,
        y: 402 - i * 30 + (i % 2 ? -18 : 0),
        w: 62,
        h: 48
      });
    }
    return tiles;
  }
  var TILES = buildTiles();

  var state = {
    cfg: DIFFS.easy,
    phase: 'start',
    best: 0
  };

  var canvas = null, ctx = null;
  var currentKey = 'easy';

  // ---------- helpers ----------
  function el(id) { return document.getElementById(id); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function loadBest() {
    try { return parseInt(localStorage.getItem(BEST_KEY) || '0', 10) || 0; } catch (e) { return 0; }
  }
  function saveBest() {
    try { localStorage.setItem(BEST_KEY, String(state.best)); } catch (e) { /* ignore */ }
  }
  function tileCenter(i) {
    var t = TILES[i];
    return { x: t.x + t.w / 2, y: t.y + t.h / 2 };
  }
  function currentDiffKey() { return currentKey; }

  function syncStats() {
    var hops = el('stat-hops');
    var combo = el('stat-combo');
    var best = el('stat-best');
    if (hops) hops.textContent = Math.min(state.tileIdx, HOPS) + '/' + HOPS;
    if (combo) combo.textContent = state.combo;
    if (best) best.textContent = state.best;
  }

  // ---------- game lifecycle ----------
  function newGame(diffKey) {
    currentKey = DIFFS[diffKey] ? diffKey : 'easy';
    var cfg = DIFFS[currentKey];
    state.cfg = cfg;
    state.phase = 'intro';
    state.tileIdx = 0;
    state.ringT = 0;
    state.score = 0;
    state.combo = 0;
    state.perfects = 0;
    state.misses = 0;
    state.msg = 'Tap Hop! when you are ready to start!';
    state.msgColor = '#ffffff';
    state.flashType = null;
    state.flashTimer = 0;
    state.shake = 0;
    state.pulse = 0;
    state.result = null;
    state.modal = null;
    state.floats = [];
    state.sparkles = [];
    var c = tileCenter(0);
    state.charPos = { x: c.x, y: c.y };
    state.hopFrom = { x: c.x, y: c.y };
    state.hopTo = { x: c.x, y: c.y };
    state.best = loadBest();
    hideModal();
    syncStats();
  }

  function ringScale() {
    return 1.75 - 1.35 * clamp(state.ringT, 0, 1);
  }

  function addFloat(x, y, text, color) {
    state.floats.push({ x: x, y: y, text: text, color: color || '#ffffff', life: 1.1, max: 1.1 });
  }
  function burst(x, y, n, color) {
    for (var i = 0; i < n; i++) {
      var a = Math.random() * Math.PI * 2;
      var sp = 40 + Math.random() * 150;
      state.sparkles.push({
        x: x, y: y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 40,
        life: 0.7 + Math.random() * 0.4,
        max: 1.1,
        color: color || '#ffe066',
        size: 2 + Math.random() * 3
      });
    }
  }

  function press() {
    if (state.phase === 'intro') {
      state.phase = 'hop';
      state.ringT = 0;
      state.msg = 'Press when the ring closes on the tile!';
      state.msgColor = '#ffffff';
      return true;
    }
    if (state.phase !== 'hop') return false;
    var cfg = state.cfg;
    var scale = ringScale();
    var delta = Math.abs(scale - 1);
    if (delta <= cfg.band) {
      var perfect = delta <= cfg.band * 0.28;
      state.combo++;
      var base = perfect ? 200 : 100;
      var bonus = Math.min(10, state.combo) * 10;
      state.score += base + bonus;
      if (perfect) state.perfects++;
      var from = tileCenter(state.tileIdx);
      state.tileIdx++;
      state.msg = perfect ? 'PERFECT HOP! +' + (base + bonus) : 'Clean hop! +' + (base + bonus);
      state.msgColor = perfect ? '#ffe066' : '#ffffff';
      addFloat(from.x, from.y - 46, '+' + (base + bonus), perfect ? '#ffe066' : '#ffffff');
      if (perfect) burst(from.x, from.y, 16, '#ffe066');
      else burst(from.x, from.y, 6, '#d9f1ff');
      if (state.tileIdx >= HOPS) {
        finish(true, perfect);
        return true;
      }
      state.hopFrom = { x: from.x, y: from.y };
      state.hopTo = tileCenter(state.tileIdx);
      state.flashType = 'success';
      state.flashTimer = FLASH;
      state.phase = 'flash';
      syncStats();
      return true;
    }
    wobble(false);
    return false;
  }

  function wobble(late) {
    var c = tileCenter(state.tileIdx);
    state.combo = 0;
    state.misses++;
    state.shake = 14;
    state.msg = late ? 'Too late — wobble!' : 'Too early — wobble!';
    state.msgColor = '#ffb3b3';
    addFloat(c.x, c.y - 44, 'wobble!', '#ffb3b3');
    state.flashType = 'miss';
    state.flashTimer = FLASH_MISS;
    state.phase = 'flash';
    syncStats();
    if (state.misses >= 3) finish(false, false);
  }

  function finish(won, perfect) {
    state.phase = 'over';
    state.result = { won: won, score: Math.round(state.score * state.cfg.mult), perfects: state.perfects };
    var score = state.result.score;
    if (won) {
      if (score >= 2200 - 0) {
        state.modal = { title: '🏆 Hopscotch Hero!', text: 'Flawless timing — ' + score + ' points. You rule the playground! (+' + state.perfects + ' perfect hops)' };
      } else if (score >= 1300) {
        state.modal = { title: '✨ Nimble Hopper!', text: 'Great hopping! ' + score + ' points with ' + state.perfects + ' perfect hops.' };
      } else {
        state.modal = { title: '🎯 Keep Hopping!', text: 'You made it across the board — ' + score + ' points. Try for more perfect hops!' };
      }
      if (score > state.best) {
        state.best = score;
        saveBest();
      }
    } else {
      state.modal = { title: '😵 Three wobbles!', text: 'You wobbled three times and stepped off the chalk. ' + state.result.score + ' points — try again!' };
    }
    if (state.modal) {
      if (typeof window.showModal === 'function') {
        window.showModal(state.modal.title, state.modal.text, 'Hop Again', function () { newGame(currentDiffKey()); });
      } else {
        showLocalModal();
      }
    }
    hideHint();
    syncStats();
  }

  function hideHint() {
    var hint = el('hint');
    if (hint) hint.style.opacity = '0.55';
  }

  // ---------- modal fallback ----------
  function showLocalModal() {
    var modal = el('modal');
    if (!modal) return;
    var t = el('modal-title'), p = el('modal-text'), b = el('modal-btn');
    if (t) t.textContent = state.modal.title;
    if (p) p.textContent = state.modal.text;
    if (b) b.textContent = 'Hop Again';
    modal.classList.remove('hidden');
  }
  function hideModal() {
    var modal = el('modal');
    if (modal) modal.classList.add('hidden');
  }

  // ---------- update ----------
  function update(dt) {
    dt = Math.min(0.05, dt || 0);
    if (state.phase === 'hop') {
      state.ringT += dt / state.cfg.window;
      if (state.ringT >= 1) {
        state.ringT = 1;
        wobble(true);
      }
    } else if (state.phase === 'flash') {
      state.flashTimer -= dt;
      if (state.flashTimer <= 0 && state.phase === 'flash') {
        state.phase = 'hop';
        state.ringT = 0;
        state.flashType = null;
        var c = tileCenter(state.tileIdx);
        state.charPos = { x: c.x, y: c.y };
      }
    }
    if (state.phase === 'over') {
      /* nothing */
    }
    // char animation
    if (state.phase === 'flash' && state.flashType === 'success') {
      var p = clamp(1 - state.flashTimer / FLASH, 0, 1);
      var e = p * p * (3 - 2 * p);
      state.charPos = {
        x: lerp(state.hopFrom.x, state.hopTo.x, e),
        y: lerp(state.hopFrom.y, state.hopTo.y, e) - Math.sin(e * Math.PI) * 74
      };
    }
    if (state.phase === 'hop' || state.phase === 'flash' && state.flashType === 'miss') {
      var cc = tileCenter(state.tileIdx);
      state.charPos = { x: cc.x, y: cc.y };
    }
    // effects
    for (var i = state.floats.length - 1; i >= 0; i--) {
      var f = state.floats[i];
      f.life -= dt;
      f.y -= 34 * dt;
      if (f.life <= 0) state.floats.splice(i, 1);
    }
    for (var j = state.sparkles.length - 1; j >= 0; j--) {
      var s = state.sparkles[j];
      s.life -= dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vy += 260 * dt;
      if (s.life <= 0) state.sparkles.splice(j, 1);
    }
    state.shake *= Math.pow(0.001, dt);
    if (state.shake < 0.4) state.shake = 0;
    if (state.pulse > 0) state.pulse = Math.max(0, state.pulse - dt * 2);
    syncStats();
  }

  // ---------- drawing ----------
  function drawPlayground() {
    var g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#9fb2c6');
    g.addColorStop(0.55, '#aabbcc');
    g.addColorStop(1, '#98aabc');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // subtle asphalt speckles
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    for (var i = 0; i < 90; i++) {
      var x = (i * 331 + 37) % W;
      var y = (i * 197 + 61) % H;
      ctx.fillRect(x, y, 2, 2);
    }
    // chalk doodles in the corners
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.30)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(70, 74, 26, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(820, 60); ctx.lineTo(846, 104); ctx.lineTo(792, 104); ctx.closePath();
    ctx.stroke();
    // faint hopscotch court arcs
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(450, 300, 380, 190, -0.04, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  function drawTrail() {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 3;
    ctx.setLineDash([8, 9]);
    ctx.beginPath();
    for (var i = 0; i < TILES.length; i++) {
      var c = tileCenter(i);
      if (i === 0) ctx.moveTo(c.x, c.y);
      else ctx.lineTo(c.x, c.y);
    }
    ctx.stroke();
    ctx.restore();
  }

  function roundedRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function drawTiles() {
    var pastel = ['rgba(255,214,231,0.62)', 'rgba(199,233,255,0.62)', 'rgba(214,255,206,0.62)', 'rgba(255,246,199,0.62)'];
    for (var i = 0; i < TILES.length; i++) {
      var t = TILES[i];
      var active = ((state.phase === 'hop' || state.phase === 'intro') && i === state.tileIdx) || (state.phase === 'flash' && i === state.tileIdx);
      var done = i < state.tileIdx;
      ctx.save();
      if (active) {
        ctx.shadowColor = 'rgba(255,224,102,0.85)';
        ctx.shadowBlur = 18;
      }
      ctx.fillStyle = pastel[i % pastel.length];
      roundedRect(t.x, t.y, t.w, t.h, 9);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.lineWidth = active ? 4 : 3;
      ctx.strokeStyle = active ? 'rgba(255,255,255,0.98)' : 'rgba(255,255,255,0.88)';
      ctx.stroke();
      if (done) {
        ctx.fillStyle = 'rgba(120,220,140,0.55)';
        ctx.font = '700 20px "Trebuchet MS", "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('✓', t.x + t.w / 2 + 14, t.y + 16);
      }
      ctx.fillStyle = active ? '#ffffff' : 'rgba(255,255,255,0.96)';
      ctx.font = '800 26px "Trebuchet MS", "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(i + 1), t.x + t.w / 2, t.y + t.h / 2 + 1);
      ctx.restore();
    }
  }

  function drawRing() {
    if (state.phase !== 'hop' && state.phase !== 'intro') return;
    var c = tileCenter(state.tileIdx);
    var scale = state.phase === 'intro' ? 1.75 : ringScale();
    var band = state.cfg.band;
    var inBand = Math.abs(scale - 1) <= band;
    var baseR = 42;
    ctx.save();
    // target reference ring
    ctx.strokeStyle = 'rgba(255,255,255,0.30)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 8]);
    ctx.beginPath();
    ctx.arc(c.x, c.y, baseR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    // closing ring
    ctx.strokeStyle = inBand ? 'rgba(124,252,154,0.95)' : 'rgba(255,255,255,0.9)';
    ctx.lineWidth = inBand ? 6 : 4;
    if (inBand) {
      ctx.shadowColor = 'rgba(124,252,154,0.9)';
      ctx.shadowBlur = 22;
    }
    ctx.beginPath();
    ctx.arc(c.x, c.y, Math.max(8, baseR * scale), 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  function drawChar() {
    var p = state.charPos || tileCenter(state.tileIdx);
    var t = performance.now() / 1000;
    var bob = (state.phase === 'hop') ? Math.sin(t * 6) * 2 : 0;
    var wob = (state.phase === 'flash' && state.flashType === 'miss') ? Math.sin(t * 40) * 3 : 0;
    ctx.save();
    ctx.translate(p.x + wob, p.y - 18 + bob);
    // shadow
    ctx.fillStyle = 'rgba(40,60,90,0.18)';
    ctx.beginPath();
    ctx.ellipse(0, 30, 20, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    // legs
    ctx.strokeStyle = '#5b6b7a';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-6, 8); ctx.lineTo(-8, 26);
    ctx.moveTo(6, 8); ctx.lineTo(8, 26);
    ctx.stroke();
    ctx.strokeStyle = '#e8563f';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(-11, 27); ctx.lineTo(-5, 27);
    ctx.moveTo(5, 27); ctx.lineTo(11, 27);
    ctx.stroke();
    // body (dress)
    ctx.fillStyle = '#ff6b9d';
    ctx.beginPath();
    ctx.moveTo(-13, -10);
    ctx.lineTo(13, -10);
    ctx.lineTo(18, 12);
    ctx.lineTo(-18, 12);
    ctx.closePath();
    ctx.fill();
    // arms
    ctx.strokeStyle = '#f2c9a0';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(-13, -6); ctx.lineTo(-22, 4);
    ctx.moveTo(13, -6); ctx.lineTo(22, 4);
    ctx.stroke();
    // head
    ctx.fillStyle = '#f2c9a0';
    ctx.beginPath();
    ctx.arc(0, -25, 13, 0, Math.PI * 2);
    ctx.fill();
    // hair
    ctx.fillStyle = '#6b4226';
    ctx.beginPath();
    ctx.arc(0, -29, 13, Math.PI * 0.95, Math.PI * 2.05);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(12, -30, 5, 0, Math.PI * 2);
    ctx.fill();
    // eyes
    ctx.fillStyle = '#2d2d2d';
    ctx.beginPath();
    ctx.arc(-4, -24, 1.8, 0, Math.PI * 2);
    ctx.arc(4, -24, 1.8, 0, Math.PI * 2);
    ctx.fill();
    // smile
    ctx.strokeStyle = '#b85c4a';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, -21, 4, 0.15, Math.PI - 0.15);
    ctx.stroke();
    ctx.restore();
  }

  function drawHUD() {
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(W - 172, 16, 156, 40, 14) : ctx.rect(W - 172, 16, 156, 40);
    ctx.fill();
    ctx.fillStyle = '#51657a';
    ctx.font = '800 14px "Trebuchet MS", "Segoe UI", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('HOPS', W - 156, 28);
    ctx.fillText('COMBO', W - 156, 45);
    ctx.fillStyle = '#1f3550';
    ctx.font = '800 16px "Trebuchet MS", "Segoe UI", sans-serif';
    ctx.fillText(Math.min(state.tileIdx, HOPS) + '/' + HOPS, W - 104, 28);
    ctx.fillText(String(state.combo), W - 104, 45);
    // misses dots bottom-left
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = '700 13px "Trebuchet MS", "Segoe UI", sans-serif';
    ctx.fillText('MISSES', 24, H - 30);
    for (var i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(96 + i * 18, H - 34, 5, 0, Math.PI * 2);
      ctx.fillStyle = i < state.misses ? '#ff7a7a' : 'rgba(255,255,255,0.35)';
      ctx.fill();
    }
    ctx.restore();
  }

  function drawPill() {
    if (!state.msg) return;
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    roundedRect(250, 18, 400, 40, 18);
    ctx.fill();
    ctx.fillStyle = state.msgColor === '#ffffff' ? '#51657a' : '#c98212';
    ctx.font = '800 15px "Trebuchet MS", "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(state.msg, 450, 39);
    ctx.restore();
  }

  function drawFloats() {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (var i = 0; i < state.floats.length; i++) {
      var f = state.floats[i];
      ctx.globalAlpha = Math.max(0, f.life / f.max);
      ctx.fillStyle = f.color;
      ctx.font = '800 20px "Trebuchet MS", "Segoe UI", sans-serif';
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.restore();
  }

  function drawSparkles() {
    ctx.save();
    for (var i = 0; i < state.sparkles.length; i++) {
      var s = state.sparkles[i];
      ctx.globalAlpha = Math.max(0, s.life / s.max);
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
    if (state.shake > 0.5) {
      ctx.translate((Math.random() - 0.5) * state.shake, (Math.random() - 0.5) * state.shake);
    }
    drawPlayground();
    drawTrail();
    drawTiles();
    drawRing();
    drawChar();
    drawSparkles();
    drawFloats();
    drawPill();
    drawHUD();
    ctx.restore();
  }

  // ---------- input ----------
  function setupInput() {
    var btn = el('hop-btn');
    if (btn) {
      var handler = function (e) {
        if (e && e.preventDefault) e.preventDefault();
        btn.classList.add('pressed');
        setTimeout(function () { btn.classList.remove('pressed'); }, 100);
        press();
      };
      if (window.PointerEvent) btn.addEventListener('pointerdown', handler);
      else btn.addEventListener('mousedown', handler);
      btn.addEventListener('touchstart', function (e) { e.preventDefault(); handler(e); }, { passive: false });
    }
    var modalBtn = el('modal-btn');
    if (modalBtn) modalBtn.addEventListener('click', function () { newGame(currentDiffKey()); });
    window.addEventListener('keydown', function (e) {
      if (e.code === 'Space' || e.key === ' ') {
        e.preventDefault();
        if (e.repeat) return;
        press();
      }
    });
  }

  // ---------- boot ----------
  if (typeof window.initGameFrame === 'function') {
    window.initGameFrame({
      title: 'Hopscotch',
      emoji: '🦶',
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

  window.__hop = {
    state: state,
    init: newGame,
    newGame: newGame,
    update: update,
    draw: draw,
    press: press,
    finish: finish,
    cfg: DIFFS,
    W: W,
    H: H,
    HOPS: HOPS,
    TILES: TILES,
    tileCenter: tileCenter,
    ringScale: ringScale
  };
})();
