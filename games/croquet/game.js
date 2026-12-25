/* ============================================================
   Croquet — whack the ball through every hoop, then the peg!
   Canvas slingshot lawn game with three rounds.
   ============================================================ */
(function () {
  'use strict';

  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');

  const W = 900;
  const H = 560;
  const FIELD = { left: 70, right: 830, top: 62, bottom: 520 };
  const TEE = { x: 450, y: 492 };
  const BALL_R = 13;
  const PEG_R = 17;
  const MAX_STROKES = 10;
  const ROUNDS = 3;
  const BEST_KEY = 'best-croquet';
  const MAX_SPEED = 1300;

  const DIFFS = {
    easy:   { label: 'Easy',   gateW: 128, friction: 1.55, mult: 1.0,  par: 8 },
    medium: { label: 'Medium', gateW: 100, friction: 1.75, mult: 1.15, par: 9 },
    hard:   { label: 'Hard',   gateW: 74,  friction: 1.95, mult: 1.35, par: 10 }
  };

  // hoop layouts per round (openings are horizontal; ball crosses the line)
  const LAYOUTS = [
    {
      gates: [{ x: 300, y: 392 }, { x: 602, y: 336 }, { x: 302, y: 236 }, { x: 600, y: 172 }],
      peg: { x: 450, y: 106 }
    },
    {
      gates: [{ x: 256, y: 380 }, { x: 646, y: 306 }, { x: 452, y: 226 }, { x: 300, y: 130 }],
      peg: { x: 640, y: 108 }
    },
    {
      gates: [{ x: 640, y: 404 }, { x: 264, y: 330 }, { x: 636, y: 226 }, { x: 268, y: 140 }],
      peg: { x: 460, y: 100 }
    }
  ];

  const state = {
    status: 'idle',        // idle | aim | rolling | roundEnd | over
    difficulty: 'easy',
    cfg: DIFFS.easy,
    round: 1,
    gateIndex: 0,
    gates: [],
    peg: { x: 450, y: 106, r: PEG_R },
    ball: { x: TEE.x, y: TEE.y, vx: 0, vy: 0, r: BALL_R },
    trail: [],
    strokes: 0,
    roundStrokes: 0,
    score: 0,
    best: 0,
    dragging: false,
    dragStart: null,
    dragEnd: null,
    msg: '',
    msgColor: '#f2ffe2',
    timer: null,
    raf: 0,
    lastTs: 0,
    pulse: 0
  };

  let canvasEl = canvas;
  let els = {};

  const readBest = () => {
    try { return parseInt(localStorage.getItem(BEST_KEY) || '0', 10) || 0; } catch (err) { return 0; }
  };
  const saveBest = () => {
    try { localStorage.setItem(BEST_KEY, String(state.best)); } catch (err) { /* ignore */ }
  };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  function schedule(fn, ms) {
    clearTimer();
    state.timer = setTimeout(function () {
      state.timer = null;
      fn();
    }, ms);
  }
  function clearTimer() {
    if (state.timer) { clearTimeout(state.timer); state.timer = null; }
  }
  function msg(text, color) {
    state.msg = text;
    state.msgColor = color || '#f2ffe2';
  }

  function setupDom() {
    els = {
      round: document.getElementById('stat-round'),
      hoops: document.getElementById('stat-hoops'),
      strokes: document.getElementById('stat-strokes'),
      score: document.getElementById('stat-score'),
      best: document.getElementById('stat-best'),
      hint: document.getElementById('hint')
    };
  }

  function updateHud() {
    if (els.round) els.round.textContent = state.round + '/' + ROUNDS;
    if (els.hoops) els.hoops.textContent = state.gates.filter(function (g) { return g.passed; }).length + '/' + state.gates.length;
    if (els.strokes) els.strokes.textContent = state.roundStrokes + '/' + MAX_STROKES;
    if (els.score) els.score.textContent = String(state.score);
    if (els.best) els.best.textContent = String(state.best);
  }

  function startRound(round) {
    const layout = LAYOUTS[(round - 1) % LAYOUTS.length];
    state.round = round;
    state.gateIndex = 0;
    state.gates = layout.gates.map(function (g) {
      return { x: g.x, y: g.y, w: state.cfg.gateW, passed: false };
    });
    state.peg = { x: layout.peg.x, y: layout.peg.y, r: PEG_R };
    state.ball = { x: TEE.x, y: TEE.y, vx: 0, vy: 0, r: BALL_R };
    state.trail = [];
    state.roundStrokes = 0;
    state.dragging = false;
    state.dragStart = null;
    state.dragEnd = null;
    state.status = 'aim';
    msg('Round ' + round + ' — hoop 1 of 4', '#f2ffe2');
    if (els.hint) els.hint.textContent = 'Pull back and release to whack the ball through the next hoop!';
    updateHud();
  }

  function newGame(difficulty) {
    state.difficulty = DIFFS[difficulty] ? difficulty : 'easy';
    state.cfg = DIFFS[state.difficulty];
    state.score = 0;
    state.strokes = 0;
    state.best = readBest();
    hideModal();
    startRound(1);
  }

  function release() {
    if (state.status !== 'aim' || !state.dragging) return;
    const start = state.dragStart;
    const end = state.dragEnd;
    state.dragging = false;
    if (!start || !end) return;
    const dx = start.x - end.x;
    const dy = start.y - end.y;
    const pull = Math.hypot(dx, dy);
    if (pull < 32) {
      msg('Pull back further to power up your swing!', '#ffe36e');
      return;
    }
    const power = Math.min(pull / 310, 1);
    const speed = 260 + power * (MAX_SPEED - 260);
    const len = Math.max(1, pull);
    state.roundStrokes += 1;
    state.strokes += 1;
    state.ball.vx = (dx / len) * speed;
    state.ball.vy = (dy / len) * speed;
    state.trail = [];
    state.status = 'rolling';
    msg('Whack!', '#f2ffe2');
    updateHud();
  }

  function crossGate(g, prev) {
    const b = state.ball;
    const withinOpen = Math.abs(b.x - g.x) <= g.w / 2;
    if (!withinOpen) return false;
    const crossedUp = prev.y > g.y && b.y <= g.y;
    const crossedDown = prev.y < g.y && b.y >= g.y;
    return crossedUp || crossedDown;
  }

  function stopBall() {
    const b = state.ball;
    b.vx = 0;
    b.vy = 0;
    b.x = clamp(b.x, FIELD.left + BALL_R, FIELD.right - BALL_R);
    b.y = clamp(b.y, FIELD.top + BALL_R, FIELD.bottom - BALL_R);
  }

  function afterShot() {
    const allPassed = state.gates.every(function (g) { return g.passed; });
    if (allPassed && dist(state.ball, state.peg) <= BALL_R + state.peg.r + 12) {
      finishRound(true);
      return;
    }
    if (state.roundStrokes >= MAX_STROKES) {
      finishRound(false);
      return;
    }
    state.status = 'aim';
    const next = state.gates[state.gateIndex];
    msg(allPassed ? 'So close — finish on the peg!' : 'Line up hoop ' + (state.gateIndex + 1) + '!', '#f2ffe2');
    if (els.hint) els.hint.textContent = allPassed
      ? 'All hoops cleared! Land the ball on the yellow peg.'
      : 'Pull back and release — hoop ' + (state.gateIndex + 1) + ' is next!';
    updateHud();
  }

  function finishRound(onPeg) {
    const passed = state.gates.filter(function (g) { return g.passed; }).length;
    const raw = Math.max(100, passed * 100 + (onPeg ? 400 : 0) - state.roundStrokes * 30);
    state.score += Math.round(raw * state.cfg.mult);
    state.status = 'roundEnd';
    msg(onPeg
      ? 'Round ' + state.round + ' finished! +' + Math.round(raw * state.cfg.mult) + ' points 🎉'
      : 'Out of strokes — round closed with ' + passed + ' hoop' + (passed === 1 ? '' : 's') + '.', onPeg ? '#ffe36e' : '#ffb0a0');
    updateHud();
    if (state.round >= ROUNDS) {
      schedule(finish, 1700);
    } else {
      schedule(function () { startRound(state.round + 1); }, 1700);
    }
  }

  function finish() {
    state.status = 'over';
    clearTimer();
    state.best = Math.max(state.best, state.score);
    saveBest();
    updateHud();
    let title, text;
    if (state.score >= 2000) {
      title = '🏆 Croquet Champion!';
      text = state.score + ' points — you owned that lawn!';
      if (typeof burstConfetti === 'function') burstConfetti();
    } else if (state.score >= 1000) {
      title = '🎉 Great Lawn Day!';
      text = state.score + ' points — a lovely bit of croquet!';
    } else {
      title = '🏑 Nice Match!';
      text = state.score + ' points — let\'s play another round!';
    }
    showModal(title, text, 'Play Again', function () { newGame(state.difficulty); });
  }

  /* ---------- physics ---------- */
  function crossPassGates(prev) {
    if (state.gateIndex >= state.gates.length) return;
    const gate = state.gates[state.gateIndex];
    if (crossGate(gate, prev)) {
      gate.passed = true;
      state.gateIndex += 1;
      msg('Hoop ' + state.gateIndex + ' cleared! 🎯', '#a8ffcb');
      updateHud();
    }
  }

  function update(dt) {
    dt = Math.min(dt, 0.05);
    state.pulse += dt;
    if (state.status !== 'rolling') return;
    const b = state.ball;
    const prev = { x: b.x, y: b.y };
    const damp = Math.exp(-state.cfg.friction * dt);
    b.vx *= damp;
    b.vy *= damp;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    state.trail.push({ x: b.x, y: b.y });
    if (state.trail.length > 14) state.trail.shift();

    // walls: keep the ball on the lawn
    if (b.x < FIELD.left + BALL_R) { b.x = FIELD.left + BALL_R; b.vx = Math.abs(b.vx) * 0.45; }
    if (b.x > FIELD.right - BALL_R) { b.x = FIELD.right - BALL_R; b.vx = -Math.abs(b.vx) * 0.45; }
    if (b.y < FIELD.top + BALL_R) { b.y = FIELD.top + BALL_R; b.vy = Math.abs(b.vy) * 0.45; }
    if (b.y > FIELD.bottom - BALL_R) { b.y = FIELD.bottom - BALL_R; b.vy = -Math.abs(b.vy) * 0.45; }

    crossPassGates(prev);

    if (Math.hypot(b.vx, b.vy) < 6) {
      stopBall();
      state.status = 'waiting';
      schedule(afterShot, 140);
    }
  }

  /* ---------- input ---------- */
  function pointerPos(e) {
    const r = canvasEl.getBoundingClientRect();
    return { x: (e.clientX - r.left) * (W / r.width), y: (e.clientY - r.top) * (H / r.height) };
  }

  function onDown(e) {
    if (state.status !== 'aim') return;
    state.dragging = true;
    state.dragStart = pointerPos(e);
    state.dragEnd = pointerPos(e);
    if (canvasEl.setPointerCapture) { try { canvasEl.setPointerCapture(e.pointerId); } catch (err) {} }
    e.preventDefault();
  }
  function onMove(e) {
    if (!state.dragging) return;
    state.dragEnd = pointerPos(e);
    e.preventDefault();
  }
  function onUp(e) {
    if (!state.dragging) return;
    state.dragEnd = pointerPos(e);
    release();
    e.preventDefault();
  }
  function onKey(e) {
    if (e.code === 'Space' || e.code === 'ArrowUp') {
      e.preventDefault();
      if (state.status !== 'aim') return;
      state.dragging = true;
      state.dragStart = { x: TEE.x, y: TEE.y + 170 };
      state.dragEnd = { x: TEE.x, y: TEE.y + 20 };
      release();
    }
  }

  /* ---------- drawing ---------- */
  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
    else {
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + w - r, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + r);
      ctx.lineTo(x + w, y + h - r);
      ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      ctx.lineTo(x + r, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - r);
      ctx.lineTo(x, y + r);
      ctx.quadraticCurveTo(x, y, x + r, y);
    }
    ctx.closePath();
  }

  function drawLawn() {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#6fbf5a');
    g.addColorStop(1, '#3f8f43');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // mown stripes
    ctx.save();
    ctx.globalAlpha = 0.08;
    for (let i = -H; i < W + H; i += 74) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 34, 0);
      ctx.lineTo(i + 34 + H, H);
      ctx.lineTo(i + H, H);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // field border
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 3;
    roundRect(FIELD.left, FIELD.top, FIELD.right - FIELD.left, FIELD.bottom - FIELD.top, 26);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([9, 10]);
    roundRect(FIELD.left + 10, FIELD.top + 10, FIELD.right - FIELD.left - 20, FIELD.bottom - FIELD.top - 20, 20);
    ctx.stroke();
    ctx.setLineDash([]);

    // tee
    ctx.beginPath();
    ctx.arc(TEE.x, TEE.y, 22, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.setLineDash([5, 6]);
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.setLineDash([]);
  }

  function drawPeg() {
    const p = state.peg;
    const allPassed = state.gates.every(function (gate) { return gate.passed; });
    const glow = allPassed ? 0.5 + 0.5 * Math.sin(state.pulse * 5) : 0.18;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r + 16 + glow * 6, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 214, 64, ' + (0.1 + glow * 0.22) + ')';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(p.x, p.y + 4, p.r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fill();
    const grad = ctx.createRadialGradient(p.x - 5, p.y - 6, 2, p.x, p.y, p.r);
    grad.addColorStop(0, '#fff6c9');
    grad.addColorStop(0.5, '#ffd23f');
    grad.addColorStop(1, '#d9941c');
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(120, 74, 8, 0.5)';
    ctx.lineWidth = 2;
    ctx.stroke();
    // tiny flag
    ctx.strokeStyle = '#6b4a1e';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - p.r + 2);
    ctx.lineTo(p.x, p.y - p.r - 22);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(p.x + 1, p.y - p.r - 22);
    ctx.lineTo(p.x + 18, p.y - p.r - 16);
    ctx.lineTo(p.x + 1, p.y - p.r - 10);
    ctx.closePath();
    ctx.fillStyle = '#ff5e7a';
    ctx.fill();
  }

  function drawGates() {
    state.gates.forEach(function (g, i) {
      const isNext = i === state.gateIndex;
      const col = g.passed ? '#8fffb2' : isNext ? '#fff3a8' : 'rgba(255,255,255,0.75)';
      const alpha = g.passed ? 0.85 : isNext ? 1 : 0.55;

      // hoop arch (drawn as an ellipse hoop seen from above)
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(g.x, g.y);
      // opening line
      ctx.beginPath();
      ctx.moveTo(-g.w / 2, 0);
      ctx.lineTo(g.w / 2, 0);
      ctx.strokeStyle = 'rgba(20, 50, 20, 0.28)';
      ctx.lineWidth = 8;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-g.w / 2, 0);
      ctx.lineTo(g.w / 2, 0);
      ctx.strokeStyle = col;
      ctx.lineWidth = 4;
      ctx.stroke();
      // posts
      [-g.w / 2, g.w / 2].forEach(function (px) {
        ctx.beginPath();
        ctx.arc(px, 0, 6, 0, Math.PI * 2);
        ctx.fillStyle = g.passed ? '#57d879' : '#ffffff';
        ctx.fill();
        ctx.strokeStyle = 'rgba(20, 44, 24, 0.45)';
        ctx.lineWidth = 2;
        ctx.stroke();
      });
      // hoop arch hint
      ctx.beginPath();
      ctx.ellipse(0, -9, g.w / 2, 11, 0, Math.PI, Math.PI * 2);
      ctx.strokeStyle = g.passed ? 'rgba(87, 216, 121, 0.9)' : 'rgba(255,255,255,0.7)';
      ctx.lineWidth = 2.4;
      ctx.setLineDash(isNext ? [] : [6, 6]);
      ctx.stroke();
      ctx.setLineDash([]);
      // number
      ctx.fillStyle = g.passed ? '#0f4a24' : '#234d20';
      ctx.font = '700 12px "Baloo 2", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(i + 1), 0, 20);
      ctx.restore();
    });
  }

  function drawBall() {
    const b = state.ball;
    // trail
    state.trail.forEach(function (t, i) {
      ctx.beginPath();
      ctx.arc(t.x, t.y, Math.max(1.5, (i / state.trail.length) * 6), 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 240, 200, ' + (i / state.trail.length) * 0.35 + ')';
      ctx.fill();
    });
    ctx.beginPath();
    ctx.ellipse(b.x + 2, b.y + 5, BALL_R * 0.9, BALL_R * 0.4, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fill();
    const grad = ctx.createRadialGradient(b.x - 5, b.y - 6, 2, b.x, b.y, BALL_R);
    grad.addColorStop(0, '#fff3d8');
    grad.addColorStop(0.45, '#ff7e67');
    grad.addColorStop(1, '#a63428');
    ctx.beginPath();
    ctx.arc(b.x, b.y, BALL_R, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(70, 18, 12, 0.45)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(b.x - 4, b.y - 5, 3.4, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fill();
  }

  function drawAim() {
    if (!state.dragging || !state.dragStart || !state.dragEnd) return;
    const s = state.dragStart;
    const e = state.dragEnd;
    const dx = s.x - e.x;
    const dy = s.y - e.y;
    const len = Math.hypot(dx, dy);
    ctx.save();
    ctx.setLineDash([9, 8]);
    ctx.strokeStyle = 'rgba(255, 240, 190, 0.9)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(s.x, s.y);
    ctx.lineTo(e.x, e.y);
    ctx.stroke();
    ctx.setLineDash([]);
    if (len > 8) {
      const ux = dx / len;
      const uy = dy / len;
      ctx.strokeStyle = 'rgba(255,255,255,0.8)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(state.ball.x + ux * (BALL_R + 4), state.ball.y + uy * (BALL_R + 4));
      ctx.lineTo(state.ball.x + ux * 220, state.ball.y + uy * 220);
      ctx.stroke();
      // arrow head
      ctx.beginPath();
      ctx.moveTo(state.ball.x + ux * 232, state.ball.y + uy * 232);
      ctx.lineTo(state.ball.x + ux * 214 - uy * 9, state.ball.y + uy * 214 + ux * 9);
      ctx.lineTo(state.ball.x + ux * 214 + uy * 9, state.ball.y + uy * 214 - ux * 9);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fill();
    }
    // power bar
    const power = Math.min(1, len / 310);
    const bw = 180;
    const bx = W / 2 - bw / 2;
    const by = H - 24;
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    roundRect(bx, by, bw, 12, 6);
    ctx.fill();
    const pg = ctx.createLinearGradient(bx, 0, bx + bw, 0);
    pg.addColorStop(0, '#b6f0b0');
    pg.addColorStop(1, '#ff9f43');
    ctx.fillStyle = pg;
    roundRect(bx, by, Math.max(12, bw * power), 12, 6);
    ctx.fill();
    ctx.restore();
  }

  function drawHud() {
    const passed = state.gates.filter(function (g) { return g.passed; }).length;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0, 40, 20, 0.55)';
    ctx.shadowBlur = 5;
    ctx.fillStyle = 'rgba(255,255,255,1)';
    ctx.font = '700 19px "Baloo 2", sans-serif';
    ctx.fillText('Round ' + state.round + '/' + ROUNDS, 26, 30);
    ctx.fillStyle = 'rgba(255,255,255,1)';
    ctx.font = '600 14px "Baloo 2", sans-serif';
    ctx.fillText('Hoops ' + passed + '/' + state.gates.length + '  ·  Strokes ' + state.roundStrokes + '/' + MAX_STROKES, 26, 54);
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(255,255,255,1)';
    ctx.font = '700 19px "Baloo 2", sans-serif';
    ctx.fillText(state.score + ' pts', W - 26, 30);
    ctx.shadowBlur = 0;
    ctx.textAlign = 'center';
  }

  function drawMessage() {
    if (!state.msg) return;
    ctx.save();
    ctx.font = '800 24px "Baloo 2", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const w = Math.max(260, ctx.measureText(state.msg).width + 48);
    ctx.fillStyle = 'rgba(24, 58, 24, 0.6)';
    roundRect(W / 2 - w / 2, 74, w, 46, 23);
    ctx.fill();
    ctx.fillStyle = state.msgColor;
    ctx.fillText(state.msg, W / 2, 97);
    ctx.restore();
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    drawLawn();
    drawPeg();
    drawGates();
    drawBall();
    drawAim();
    drawHud();
    drawMessage();
  }

  function loop(ts) {
    const dt = state.lastTs ? Math.min((ts - state.lastTs) / 1000, 0.05) : 0;
    state.lastTs = ts;
    update(dt);
    draw();
    state.raf = requestAnimationFrame(loop);
  }

  function setupCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvasEl.width = Math.round(W * dpr);
    canvasEl.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    canvasEl.style.aspectRatio = W + ' / ' + H;
  }

  function init(difficulty) {
    canvasEl = document.getElementById('game-canvas') || canvasEl;
    state.difficulty = DIFFS[difficulty] ? difficulty : 'easy';
    state.cfg = DIFFS[state.difficulty];
    state.best = readBest();
    setupCanvas();
    state.lastTs = 0;
    newGame(state.difficulty);
    if (!state.raf) state.raf = requestAnimationFrame(loop);
  }

  setupDom();
  setupCanvas();
  canvasEl.addEventListener('pointerdown', onDown);
  canvasEl.addEventListener('pointermove', onMove);
  canvasEl.addEventListener('pointerup', onUp);
  canvasEl.addEventListener('pointercancel', onUp);
  document.addEventListener('keydown', onKey);

  const restartBtn = document.getElementById('restart-btn');
  if (restartBtn) restartBtn.addEventListener('click', function () { init(state.difficulty); });
  const modalBtn = document.getElementById('modal-btn');
  if (modalBtn) modalBtn.addEventListener('click', function () { init(state.difficulty); });

  initGameFrame({
    title: 'Croquet',
    emoji: '🏑',
    difficulties: [
      { value: 'easy', label: 'Easy' },
      { value: 'medium', label: 'Medium' },
      { value: 'hard', label: 'Hard' }
    ],
    defaultDifficulty: 'easy',
    onDifficulty: init,
    onRestart: function () { init(state.difficulty); }
  });

  window.__cq = {
    state: state, init: init, newGame: newGame, startRound: startRound,
    release: release, update: update, finishRound: finishRound, finish: finish,
    afterShot: afterShot, crossGate: crossGate, crossPassGates: crossPassGates, cfg: DIFFS, ROUNDS: ROUNDS,
    MAX_STROKES: MAX_STROKES, LAYOUTS: LAYOUTS, TEE: TEE, BALL_R: BALL_R, dist: dist
  };

  init('easy');
})();
