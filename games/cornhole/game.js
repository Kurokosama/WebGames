/* ============================================================
   Cornhole — drag and release to toss bean bags at the board
   ============================================================ */
(function () {
  'use strict';

  var W = 900, H = 560;
  var BAGS = 8;
  var BEST_KEY = 'best-cornhole';

  var BOARD = { cx: 652, cy: 250, rot: -0.30 };
  var BAG_START = { x: 150, y: 474 };

  var DIFFS = {
    easy:   { rx: 182, ry: 96, hole: 30, mult: 1.0 },
    medium: { rx: 164, ry: 88, hole: 26, mult: 1.15 },
    hard:   { rx: 146, ry: 80, hole: 22, mult: 1.3 }
  };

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
  function loadBest() {
    try { return parseInt(localStorage.getItem(BEST_KEY) || '0', 10) || 0; } catch (e) { return 0; }
  }
  function saveBest() {
    try { localStorage.setItem(BEST_KEY, String(state.best)); } catch (e) { /* ignore */ }
  }
  function currentDiffKey() { return currentKey; }
  function dist(x1, y1, x2, y2) {
    var dx = x2 - x1, dy = y2 - y1;
    return Math.sqrt(dx * dx + dy * dy);
  }

  function syncStats() {
    var bags = el('stat-bags');
    var score = el('stat-score');
    var best = el('stat-best');
    if (bags) bags.textContent = state.bagsLeft + '/' + BAGS;
    if (score) score.textContent = state.score;
    if (best) best.textContent = state.best;
  }

  // ---------- scoring ----------
  function scoreLanding(x, y) {
    var cfg = state.cfg;
    var dx = x - BOARD.cx;
    var dy = y - BOARD.cy;
    var cos = Math.cos(BOARD.rot);
    var sin = Math.sin(BOARD.rot);
    var lx = dx * cos + dy * sin;
    var ly = -dx * sin + dy * cos;
    // hole sits slightly toward the top of the board
    var hx = 0, hy = -12;
    var hd = dist(lx, ly, hx, hy);
    if (hd <= cfg.hole) return 3;
    if ((lx * lx) / (cfg.rx * cfg.rx) + (ly * ly) / (cfg.ry * cfg.ry) <= 1) return 1;
    return 0;
  }

  // ---------- game lifecycle ----------
  function newGame(diffKey) {
    currentKey = DIFFS[diffKey] ? diffKey : 'easy';
    var cfg = DIFFS[currentKey];
    state.cfg = cfg;
    state.phase = 'aim';
    state.bagsLeft = BAGS;
    state.score = 0;
    state.holes = 0;
    state.msg = 'Drag toward the board and release to toss!';
    state.msgColor = '#ffffff';
    state.drag = { active: false, to: { x: BAG_START.x, y: BAG_START.y } };
    state.flight = null;
    state.resultTimer = 0;
    state.landing = null;
    state.floats = [];
    state.sparkles = [];
    state.shake = 0;
    state.result = null;
    state.modal = null;
    state.best = loadBest();
    hideModal();
    var hint = el('hint');
    if (hint) hint.style.opacity = '1';
    syncStats();
  }

  function addFloat(x, y, text, color) {
    state.floats.push({ x: x, y: y, text: text, color: color || '#ffffff', life: 1.2, max: 1.2 });
  }
  function burst(x, y, n, color) {
    for (var i = 0; i < n; i++) {
      var a = Math.random() * Math.PI * 2;
      var sp = 40 + Math.random() * 170;
      state.sparkles.push({
        x: x, y: y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 60,
        life: 0.7 + Math.random() * 0.5,
        max: 1.2,
        color: color || '#ffe066',
        size: 2 + Math.random() * 3
      });
    }
  }

  function startDrag(x, y) {
    if (state.phase !== 'aim' || state.bagsLeft <= 0) return false;
    state.drag.active = true;
    state.drag.to = { x: clamp(x, 40, W - 40), y: clamp(y, 40, H - 40) };
    state.msg = 'Release to toss!';
    state.msgColor = '#ffffff';
    return true;
  }

  function moveDrag(x, y) {
    if (!state.drag.active) return false;
    state.drag.to = { x: clamp(x, 40, W - 40), y: clamp(y, 40, H - 40) };
    return true;
  }

  function endDrag() {
    if (!state.drag.active) return false;
    var to = state.drag.to;
    state.drag.active = false;
    if (state.phase !== 'aim' || state.bagsLeft <= 0) return false;
    if (dist(to.x, to.y, BAG_START.x, BAG_START.y) < 46) {
      state.msg = 'Drag toward the board to aim!';
      state.msgColor = '#ffd1a1';
      return false;
    }
    return throwBag(to.x, to.y);
  }

  function throwBag(x, y) {
    if (state.phase !== 'aim' || state.bagsLeft <= 0) return false;
    state.bagsLeft--;
    state.flight = {
      t: 0,
      dur: 0.78,
      from: { x: BAG_START.x, y: BAG_START.y },
      to: { x: x, y: y }
    };
    state.phase = 'fly';
    syncStats();
    return true;
  }

  function land() {
    var to = state.flight.to;
    var pts = scoreLanding(to.x, to.y);
    state.score += pts;
    state.landing = { x: to.x, y: to.y, pts: pts, life: 1.4, max: 1.4 };
    state.phase = 'result';
    state.resultTimer = 0.7;
    if (pts === 3) {
      state.holes++;
      state.msg = 'IN THE HOLE! +3';
      state.msgColor = '#c98212';
      addFloat(to.x, to.y - 40, '+3', '#ffe066');
      burst(to.x, to.y, 22, '#ffe066');
      state.shake = 8;
    } else if (pts === 1) {
      state.msg = 'On the board! +1';
      state.msgColor = '#2f9b5f';
      addFloat(to.x, to.y - 40, '+1', '#b7f7c9');
      burst(to.x, to.y, 8, '#b7f7c9');
    } else {
      state.msg = 'Off the board…';
      state.msgColor = '#ffb3b3';
      addFloat(to.x, to.y - 40, '+0', '#ffb3b3');
    }
    state.flight = null;
    syncStats();
  }

  function finish() {
    state.phase = 'over';
    var final = Math.round(state.score * state.cfg.mult);
    state.result = { score: final, raw: state.score, holes: state.holes };
    if (final > state.best) {
      state.best = final;
      saveBest();
    }
    if (final >= 18) {
      state.modal = { title: '🏆 Cornhole Champ!', text: 'Unstoppable! ' + final + ' points with ' + state.holes + ' hole-in-ones. You own the board!' };
    } else if (final >= 9) {
      state.modal = { title: '✨ Board Master!', text: 'Nice tossing! ' + final + ' points — ' + state.holes + ' landed in the hole.' };
    } else {
      state.modal = { title: '🎯 Warm-Up Toss!', text: 'You scored ' + final + ' points. Aim for the hole — it is worth 3!' };
    }
    if (typeof window.showModal === 'function') {
      window.showModal(state.modal.title, state.modal.text, 'Toss Again', function () { newGame(currentDiffKey()); });
    } else {
      showLocalModal();
    }
    var hint = el('hint');
    if (hint) hint.style.opacity = '0.55';
    syncStats();
  }

  // ---------- modal fallback ----------
  function showLocalModal() {
    var modal = el('modal');
    if (!modal) return;
    var t = el('modal-title'), p = el('modal-text'), b = el('modal-btn');
    if (t) t.textContent = state.modal.title;
    if (p) p.textContent = state.modal.text;
    if (b) b.textContent = 'Toss Again';
    modal.classList.remove('hidden');
  }
  function hideModal() {
    var modal = el('modal');
    if (modal) modal.classList.add('hidden');
  }

  // ---------- update ----------
  function update(dt) {
    dt = Math.min(0.05, dt || 0);
    if (state.phase === 'fly' && state.flight) {
      state.flight.t += dt;
      if (state.flight.t >= state.flight.dur) land();
    } else if (state.phase === 'result') {
      state.resultTimer -= dt;
      if (state.resultTimer <= 0) {
        if (state.bagsLeft <= 0) finish();
        else {
          state.phase = 'aim';
          state.msg = 'Toss bag ' + (BAGS - state.bagsLeft + 1) + ' of ' + BAGS + '!';
          state.msgColor = '#ffffff';
        }
      }
    }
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
      s.vy += 300 * dt;
      if (s.life <= 0) state.sparkles.splice(j, 1);
    }
    if (state.landing) {
      state.landing.life -= dt;
      if (state.landing.life <= 0) state.landing = null;
    }
    state.shake *= Math.pow(0.001, dt);
    if (state.shake < 0.4) state.shake = 0;
    syncStats();
  }

  // ---------- drawing ----------
  function drawYard() {
    var sky = ctx.createLinearGradient(0, 0, 0, 240);
    sky.addColorStop(0, '#bfe6ff');
    sky.addColorStop(1, '#e6f7ff');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, 240);

    // sun
    ctx.fillStyle = 'rgba(255,226,120,0.85)';
    ctx.beginPath();
    ctx.arc(96, 86, 42, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,244,196,0.55)';
    ctx.beginPath();
    ctx.arc(96, 86, 58, 0, Math.PI * 2);
    ctx.fill();

    // clouds
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    for (var c = 0; c < 3; c++) {
      var cx = 240 + c * 240, cy = 74 + (c % 2) * 22;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 36, 16, 0, 0, Math.PI * 2);
      ctx.ellipse(cx + 30, cy + 4, 26, 12, 0, 0, Math.PI * 2);
      ctx.ellipse(cx - 30, cy + 6, 24, 11, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // fence silhouette
    ctx.fillStyle = '#c7b18d';
    ctx.fillRect(0, 206, W, 26);
    ctx.fillStyle = '#b09a76';
    for (var f = 0; f < 26; f++) {
      ctx.fillRect(f * 36, 198, 20, 34);
    }

    // grass
    var grass = ctx.createLinearGradient(0, 232, 0, H);
    grass.addColorStop(0, '#8ed36b');
    grass.addColorStop(0.55, '#77c455');
    grass.addColorStop(1, '#63b244');
    ctx.fillStyle = grass;
    ctx.fillRect(0, 232, W, H - 232);

    // mowed stripes
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    for (var s = 0; s < 6; s++) {
      ctx.fillRect(0, 250 + s * 54, W, 26);
    }
    // bushes
    ctx.fillStyle = '#5da944';
    for (var b = 0; b < 5; b++) {
      ctx.beginPath();
      ctx.arc(60 + b * 210, 262, 34, Math.PI, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(90 + b * 210, 262, 24, Math.PI, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawBoard() {
    var cfg = state.cfg;
    ctx.save();
    ctx.translate(BOARD.cx, BOARD.cy);
    // soft shadow under the board
    ctx.save();
    ctx.translate(10, cfg.ry * 0.55 + 18);
    ctx.fillStyle = 'rgba(48,78,42,0.22)';
    ctx.beginPath();
    ctx.ellipse(0, 0, cfg.rx * 0.92, cfg.ry * 0.30, BOARD.rot, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.rotate(BOARD.rot);
    // board body
    var wood = ctx.createLinearGradient(0, -cfg.ry, 0, cfg.ry);
    wood.addColorStop(0, '#e3b97f');
    wood.addColorStop(0.5, '#d6a465');
    wood.addColorStop(1, '#c08a4f');
    ctx.fillStyle = wood;
    roundedRect(-cfg.rx, -cfg.ry, cfg.rx * 2, cfg.ry * 2, 16);
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#a9762f';
    ctx.stroke();
    // plank seams
    ctx.strokeStyle = 'rgba(150,102,44,0.35)';
    ctx.lineWidth = 2;
    for (var i = 1; i < 5; i++) {
      var px = -cfg.rx + (cfg.rx * 2 / 5) * i;
      ctx.beginPath();
      ctx.moveTo(px, -cfg.ry + 8);
      ctx.lineTo(px, cfg.ry - 8);
      ctx.stroke();
    }
    // rim highlight
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 2;
    roundedRect(-cfg.rx + 9, -cfg.ry + 9, cfg.rx * 2 - 18, cfg.ry * 2 - 18, 12);
    ctx.stroke();
    // hole
    ctx.save();
    ctx.translate(0, -12);
    ctx.fillStyle = '#5b4022';
    ctx.beginPath();
    ctx.arc(0, 0, cfg.hole + 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2c1d10';
    ctx.beginPath();
    ctx.arc(0, 0, cfg.hole, 0, Math.PI * 2);
    ctx.fill();
    // hole inner highlight
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, cfg.hole - 2, Math.PI * 0.1, Math.PI * 0.9);
    ctx.stroke();
    ctx.restore();
    // brand decal
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.font = '800 15px "Trebuchet MS", "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('KIDS GAME LAND', 0, cfg.ry * 0.52);
    ctx.restore();
    // hole caption
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.font = '800 14px "Trebuchet MS", "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('3 POINTS', BOARD.cx + 6, BOARD.cy - cfg.ry - 20);
    ctx.restore();
  }

  function drawBag(x, y, scale, rot) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot || 0);
    ctx.scale(scale || 1, scale || 1);
    ctx.fillStyle = 'rgba(40,70,40,0.18)';
    ctx.beginPath();
    ctx.ellipse(3, 16, 22, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    // body
    ctx.fillStyle = '#e2574c';
    roundedRect(-20, -14, 40, 28, 9);
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#b23a31';
    ctx.stroke();
    // seams
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-20, -4); ctx.lineTo(20, -4);
    ctx.moveTo(-20, 5); ctx.lineTo(20, 5);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath();
    ctx.arc(-6, -8, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function previewPoints(x, y) {
    return scoreLanding(x, y);
  }

  function drawAim() {
    if (state.phase !== 'aim') return;
    // bean bag waiting at the throwing spot
    drawBag(BAG_START.x, BAG_START.y, 1, -0.12);
    if (!state.drag.active) {
      // gentle pulsing ring hint
      var pulse = 0.5 + Math.sin(performance.now() / 300) * 0.5;
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,' + (0.35 + pulse * 0.4) + ')';
      ctx.lineWidth = 3;
      ctx.setLineDash([6, 8]);
      ctx.beginPath();
      ctx.arc(BAG_START.x, BAG_START.y, 34 + pulse * 8, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      return;
    }
    var to = state.drag.to;
    var pts = previewPoints(to.x, to.y);
    var col = pts === 3 ? '#7CFC9A' : pts === 1 ? '#ffe066' : '#ff9d9d';
    // dotted flight arc
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 3;
    ctx.setLineDash([10, 10]);
    ctx.beginPath();
    var midX = (BAG_START.x + to.x) / 2;
    var midY = Math.min(BAG_START.y, to.y) - 90;
    ctx.moveTo(BAG_START.x, BAG_START.y);
    ctx.quadraticCurveTo(midX, midY, to.x, to.y);
    ctx.stroke();
    ctx.setLineDash([]);
    // crosshair
    ctx.strokeStyle = col;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(to.x, to.y, 22, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(to.x - 32, to.y); ctx.lineTo(to.x - 10, to.y);
    ctx.moveTo(to.x + 10, to.y); ctx.lineTo(to.x + 32, to.y);
    ctx.moveTo(to.x, to.y - 32); ctx.lineTo(to.x, to.y - 10);
    ctx.moveTo(to.x, to.y + 10); ctx.lineTo(to.x, to.y + 32);
    ctx.stroke();
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    roundedRect(to.x - 34, to.y + 32, 68, 22, 8);
    ctx.fill();
    ctx.fillStyle = col;
    ctx.font = '800 13px "Trebuchet MS", "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(pts === 3 ? '3 PTS!' : pts === 1 ? '1 PT' : 'MISS', to.x, to.y + 44);
    ctx.restore();
  }

  function drawFlight() {
    if (state.phase !== 'fly' || !state.flight) return;
    var f = state.flight;
    var t = clamp(f.t / f.dur, 0, 1);
    var x = f.from.x + (f.to.x - f.from.x) * t;
    var y = f.from.y + (f.to.y - f.from.y) * t - Math.sin(t * Math.PI) * 200;
    var scale = 1 + t * 0.25;
    // shadow on the ground
    ctx.save();
    ctx.fillStyle = 'rgba(40,70,40,0.20)';
    ctx.beginPath();
    ctx.ellipse(f.from.x + (f.to.x - f.from.x) * t, f.from.y + (f.to.y - f.from.y) * t, 18 * (1 - t * 0.4), 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    drawBag(x, y, scale, t * Math.PI * 2);
  }

  function drawLandingMark() {
    if (!state.landing) return;
    var l = state.landing;
    var a = Math.max(0, l.life / l.max);
    ctx.save();
    ctx.globalAlpha = a;
    var col = l.pts === 3 ? '#7CFC9A' : l.pts === 1 ? '#ffe066' : '#ff9d9d';
    ctx.strokeStyle = col;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(l.x, l.y, 16 + (1 - a) * 30, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  function drawHUD() {
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    roundedRect(W - 200, 16, 184, 56, 14);
    ctx.fill();
    ctx.fillStyle = '#51657a';
    ctx.font = '800 13px "Trebuchet MS", "Segoe UI", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('BAGS', W - 184, 32);
    ctx.fillText('SCORE', W - 184, 52);
    ctx.fillStyle = '#1f3550';
    ctx.font = '800 17px "Trebuchet MS", "Segoe UI", sans-serif';
    ctx.fillText(state.bagsLeft + '/' + BAGS, W - 128, 32);
    ctx.fillText(String(state.score), W - 128, 52);
    ctx.fillStyle = '#e2574c';
    ctx.fillText('🫘', W - 62, 42);
    ctx.restore();
  }

  function drawPill() {
    if (!state.msg) return;
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    roundedRect(250, 18, 400, 40, 18);
    ctx.fill();
    var dark = state.msgColor === '#c98212';
    ctx.fillStyle = dark ? '#b8760d' : state.msgColor === '#ffb3b3' ? '#c35d5d' : state.msgColor === '#2f9b5f' ? '#2f9b5f' : '#51657a';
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
      ctx.font = '800 22px "Trebuchet MS", "Segoe UI", sans-serif';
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

  function draw() {
    if (!ctx) return;
    ctx.save();
    if (state.shake > 0.5) {
      ctx.translate((Math.random() - 0.5) * state.shake, (Math.random() - 0.5) * state.shake);
    }
    drawYard();
    drawBoard();
    drawLandingMark();
    drawAim();
    drawFlight();
    drawSparkles();
    drawFloats();
    drawPill();
    drawHUD();
    ctx.restore();
  }

  // ---------- input ----------
  function canvasPoint(e) {
    var rect = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) * (W / rect.width),
      y: (e.clientY - rect.top) * (H / rect.height)
    };
  }

  function setupInput() {
    if (canvas) {
      var down = function (e) {
        if (e.preventDefault) e.preventDefault();
        var p = canvasPoint(e);
        if (state.phase === 'over') return;
        if (!state.drag.active) startDrag(p.x, p.y);
        else moveDrag(p.x, p.y);
      };
      var move = function (e) {
        if (!state.drag.active) return;
        if (e.preventDefault) e.preventDefault();
        var p = canvasPoint(e);
        moveDrag(p.x, p.y);
      };
      var up = function (e) {
        if (!state.drag.active) return;
        if (e.preventDefault) e.preventDefault();
        endDrag();
      };
      if (window.PointerEvent) {
        canvas.addEventListener('pointerdown', down);
        canvas.addEventListener('pointermove', move);
        canvas.addEventListener('pointerup', up);
        canvas.addEventListener('pointercancel', up);
        canvas.addEventListener('pointerleave', move);
      } else {
        canvas.addEventListener('mousedown', down);
        canvas.addEventListener('mousemove', move);
        canvas.addEventListener('mouseup', up);
        canvas.addEventListener('touchstart', function (e) { var t = e.touches[0]; down({ clientX: t.clientX, clientY: t.clientY, preventDefault: function () {} }); }, { passive: false });
        canvas.addEventListener('touchmove', function (e) { var t = e.touches[0]; move({ clientX: t.clientX, clientY: t.clientY, preventDefault: function () {} }); }, { passive: false });
        canvas.addEventListener('touchend', function (e) { up({ preventDefault: function () {} }); }, { passive: false });
      }
    }
    var modalBtn = el('modal-btn');
    if (modalBtn) modalBtn.addEventListener('click', function () { newGame(currentDiffKey()); });
  }

  // ---------- boot ----------
  if (typeof window.initGameFrame === 'function') {
    window.initGameFrame({
      title: 'Cornhole',
      emoji: '🫘',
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

  window.__corn = {
    state: state,
    init: newGame,
    newGame: newGame,
    update: update,
    draw: draw,
    startDrag: startDrag,
    moveDrag: moveDrag,
    endDrag: endDrag,
    throwBag: throwBag,
    land: land,
    scoreLanding: scoreLanding,
    finish: finish,
    cfg: DIFFS,
    W: W,
    H: H,
    BAGS: BAGS,
    BOARD: BOARD,
    BAG_START: BAG_START
  };
})();
