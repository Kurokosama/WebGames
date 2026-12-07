/* Axe Throwing — aim through the wind and stick axes in the wooden target. */
(() => {
  'use strict';

  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');
  const BEST_KEY = 'best-axe-throwing';

  const W = 900;
  const H = 560;
  const BOARD = { x: 614, y: 234, r: 128 };
  const START = { x: 452, y: 516 };
  const ROUNDS = 3;
  const AXES_PER_ROUND = 5;
  const FLIGHT_TIME = 0.34;
  const RING_FRACTIONS = [0.15, 0.33, 0.53, 0.74, 1.0];
  const RING_POINTS = [120, 80, 60, 40, 20];

  const DIFFS = {
    easy: { windMax: 16, sway: 0, mult: 1.0 },
    medium: { windMax: 42, sway: 0, mult: 1.1 },
    hard: { windMax: 70, sway: 16, mult: 1.2 }
  };

  const els = {
    round: document.getElementById('stat-round'),
    axes: document.getElementById('stat-axes'),
    score: document.getElementById('stat-score'),
    best: document.getElementById('stat-best'),
    hint: document.getElementById('hint'),
    modal: document.getElementById('modal'),
    modalTitle: document.getElementById('modal-title'),
    modalText: document.getElementById('modal-text'),
    modalBtn: document.getElementById('modal-btn')
  };

  const state = {
    status: 'idle',
    difficulty: 'easy',
    cfg: DIFFS.easy,
    round: 1,
    axesLeft: AXES_PER_ROUND,
    score: 0,
    best: readBest(),
    aim: { x: BOARD.x, y: BOARD.y },
    wind: 0,
    sway: 0,
    time: 0,
    thrown: [],
    flying: null,
    msg: '',
    msgColor: '#fff',
    msgTime: 0,
    roundTimer: 0,
    hitRate: 0,
    throws: 0,
    hits: 0,
    raf: 0,
    lastTs: 0
  };

  function readBest() {
    const n = parseInt(localStorage.getItem(BEST_KEY), 10);
    return Number.isFinite(n) ? n : 0;
  }

  function saveBest() {
    if (state.score > state.best) {
      state.best = state.score;
      localStorage.setItem(BEST_KEY, String(state.best));
    }
  }

  function rand(min, max) {
    return min + Math.random() * (max - min);
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function setupCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function boardCenter() {
    return { x: BOARD.x + state.sway, y: BOARD.y };
  }

  function updateHud() {
    if (els.round) els.round.textContent = state.round + '/' + ROUNDS;
    if (els.axes) els.axes.textContent = state.axesLeft;
    if (els.score) els.score.textContent = state.score;
    if (els.best) els.best.textContent = state.best;
  }

  function setMsg(text, color, time = 1.2) {
    state.msg = text;
    state.msgColor = color || '#fff';
    state.msgTime = time;
  }

  function newWind() {
    state.wind = rand(-state.cfg.windMax, state.cfg.windMax);
  }

  function newGame(difficulty) {
    state.difficulty = difficulty;
    state.cfg = DIFFS[difficulty];
    state.status = 'aim';
    state.round = 1;
    state.axesLeft = AXES_PER_ROUND;
    state.score = 0;
    state.aim = { x: BOARD.x, y: BOARD.y };
    state.sway = 0;
    state.time = 0;
    state.thrown = [];
    state.flying = null;
    state.msg = '';
    state.msgTime = 0;
    state.roundTimer = 0;
    state.throws = 0;
    state.hits = 0;
    newWind();
    hideModal();
    if (els.hint) els.hint.textContent = 'Move the pointer to aim, then click, tap or press Space to throw. Watch the wind!';
    updateHud();
    setupCanvas();
    startLoop();
  }

  function aimAt(x, y) {
    if (state.status !== 'aim') return;
    state.aim.x = clamp(x, 30, W - 30);
    state.aim.y = clamp(y, 30, H - 40);
  }

  function throwNow() {
    if (state.status !== 'aim') return false;
    const target = { x: state.aim.x, y: state.aim.y };
    state.flying = {
      from: { x: START.x, y: START.y },
      to: target,
      t: 0,
      spin: rand(9, 13)
    };
    state.axesLeft -= 1;
    state.throws += 1;
    state.status = 'flying';
    updateHud();
    return true;
  }

  function resolveImpact() {
    const f = state.flying;
    if (!f) return;
    const center = boardCenter();
    const driftX = state.wind * 0.95 + rand(-7, 7);
    const driftY = rand(-6, 6);
    const hx = f.to.x + driftX;
    const hy = f.to.y + driftY;
    const d = Math.hypot(hx - center.x, hy - center.y);
    let points = 0;
    if (d <= BOARD.r) {
      let ring = RING_FRACTIONS.length - 1;
      for (let i = 0; i < RING_FRACTIONS.length; i++) {
        if (d <= BOARD.r * RING_FRACTIONS[i]) { ring = i; break; }
      }
      points = RING_POINTS[ring];
      state.thrown.push({ x: hx, y: hy, points, rot: rand(0, Math.PI * 2) });
      state.hits += 1;
      const gained = Math.round(points * state.cfg.mult);
      state.score += gained;
      setMsg(points >= 120 ? '🎯 BULLSEYE! +' + gained : '🪓 +' + gained + ' points', points >= 120 ? '#ffe9a0' : '#ffffff');
    } else {
      setMsg('Missed the board!', '#ffd0d0');
    }
    state.flying = null;
    updateHud();
    if (state.axesLeft <= 0) {
      state.status = 'roundEnd';
      state.roundTimer = 1.3;
      setMsg('Round ' + state.round + ' complete!', '#ffffff', 1.4);
    } else {
      state.status = 'aim';
      newWind();
    }
  }

  function nextRound() {
    if (state.round >= ROUNDS) {
      finish();
      return;
    }
    state.round += 1;
    state.axesLeft = AXES_PER_ROUND;
    state.status = 'aim';
    newWind();
    setMsg('Round ' + state.round + ' — good luck!', '#ffffff', 1.2);
    updateHud();
  }

  function finish() {
    state.status = 'over';
    saveBest();
    updateHud();
    const score = state.score;
    let title = '🪓 Good Throws!';
    let text = 'You scored ' + score + ' points across ' + ROUNDS + ' rounds.';
    if (score >= 1800) {
      title = '🏆 Axe Master!';
      text = 'Legendary arm — ' + score + ' points! The target is full of your axes.';
      if (typeof burstConfetti === 'function') burstConfetti();
    } else if (score >= 1000) {
      title = '🎉 Bullseye Ace!';
      text = 'Sharp shooting — ' + score + ' points. Keep aiming for the bullseye!';
      if (typeof burstConfetti === 'function') burstConfetti();
    }
    if (els.modalTitle) els.modalTitle.textContent = title;
    if (els.modalText) els.modalText.textContent = text;
    if (typeof showModal === 'function') showModal(title, text, 'Play Again', () => newGame(state.difficulty));
    if (els.hint) els.hint.textContent = 'Press Play Again to throw another round of axes.';
  }

  function hideModal() {
    if (typeof window.hideModal === 'function') window.hideModal();
    if (els.modal) els.modal.classList.add('hidden');
  }

  function update(dt) {
    state.time += dt;
    if (state.msgTime > 0) state.msgTime -= dt;
    state.sway = Math.sin(state.time * 1.35) * state.cfg.sway;

    if (state.status === 'flying' && state.flying) {
      state.flying.t += dt;
      if (state.flying.t >= FLIGHT_TIME) resolveImpact();
    } else if (state.status === 'roundEnd') {
      state.roundTimer -= dt;
      if (state.roundTimer <= 0) nextRound();
    }
  }

  function loop(ts) {
    if (!state.lastTs) state.lastTs = ts;
    let dt = (ts - state.lastTs) / 1000;
    state.lastTs = ts;
    if (dt > 0.05) dt = 0.05;
    update(dt);
    draw();
    state.raf = requestAnimationFrame(loop);
  }

  function startLoop() {
    if (state.raf) cancelAnimationFrame(state.raf);
    state.lastTs = 0;
    state.raf = requestAnimationFrame(loop);
  }

  function roundRect(x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function draw() {
    drawBackground();
    drawTarget();
    drawStuckAxes();
    drawThrower();
    drawAim();
    drawFlyingAxe();
    drawWind();
    drawMessage();
  }

  function drawBackground() {
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#1d2c22');
    sky.addColorStop(0.6, '#2c4230');
    sky.addColorStop(1, '#3f5b39');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = 'rgba(20, 34, 24, 0.55)';
    for (let i = 0; i < 9; i++) {
      const x = i * 112 + 30;
      const h = 120 + ((i * 53) % 90);
      ctx.beginPath();
      ctx.moveTo(x, 360);
      ctx.lineTo(x + 46, 360 - h);
      ctx.lineTo(x + 92, 360);
      ctx.closePath();
      ctx.fill();
    }

    const ground = ctx.createLinearGradient(0, 360, 0, H);
    ground.addColorStop(0, '#4c6c3f');
    ground.addColorStop(1, '#31472b');
    ctx.fillStyle = ground;
    ctx.fillRect(0, 360, W, H - 360);

    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 2;
    for (let x = 14; x < W; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, 430);
      ctx.lineTo(x + 10, 416);
      ctx.stroke();
    }
  }

  function drawTarget() {
    const c = boardCenter();
    const r = BOARD.r;
    ctx.save();
    // stand
    ctx.fillStyle = '#3b2a1c';
    ctx.fillRect(c.x - 70, c.y + r - 12, 14, 190);
    ctx.fillRect(c.x + 56, c.y + r - 12, 14, 190);
    ctx.fillRect(c.x - 82, c.y + r + 166, 164, 16);

    // board shadow
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.arc(c.x + 8, c.y + 12, r, 0, Math.PI * 2);
    ctx.fill();

    // wooden slice
    const wood = ctx.createRadialGradient(c.x - 30, c.y - 36, 20, c.x, c.y, r);
    wood.addColorStop(0, '#d9b184');
    wood.addColorStop(0.65, '#b4834f');
    wood.addColorStop(1, '#7c5330');
    ctx.fillStyle = wood;
    ctx.beginPath();
    ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
    ctx.fill();

    // rings
    for (let i = 0; i < RING_FRACTIONS.length; i++) {
      const rr = r * RING_FRACTIONS[i];
      ctx.strokeStyle = i === RING_FRACTIONS.length - 1 ? 'rgba(60, 34, 16, 0.8)' : 'rgba(94, 62, 32, 0.65)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(c.x, c.y, rr, 0, Math.PI * 2);
      ctx.stroke();
      if (i < RING_FRACTIONS.length - 1) {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 255, 255, 0.05)' : 'rgba(120, 78, 40, 0.12)';
        ctx.beginPath();
        ctx.arc(c.x, c.y, rr, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // bullseye
    ctx.fillStyle = '#d94f3d';
    ctx.beginPath();
    ctx.arc(c.x, c.y, r * RING_FRACTIONS[0], 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffe9d6';
    ctx.beginPath();
    ctx.arc(c.x, c.y, r * RING_FRACTIONS[0] * 0.42, 0, Math.PI * 2);
    ctx.fill();

    // wood grain
    ctx.strokeStyle = 'rgba(90, 60, 34, 0.3)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.arc(c.x, c.y, r * (0.2 + i * 0.16), 0.4, 2.2);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawStuckAxes() {
    for (const a of state.thrown) {
      ctx.save();
      ctx.translate(a.x, a.y);
      ctx.rotate(a.rot);
      drawAxeShape(0, 0, 0.9, true);
      ctx.restore();
    }
  }

  function drawAxeShape(x, y, scale, stuck) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    // handle
    ctx.strokeStyle = '#8a5a2f';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(0, 48);
    ctx.stroke();
    ctx.strokeStyle = '#6d4523';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-1.5, -6);
    ctx.lineTo(-1.5, 46);
    ctx.stroke();
    // head
    ctx.fillStyle = '#b9c1c9';
    ctx.beginPath();
    ctx.moveTo(-2, -6);
    ctx.lineTo(-30, -18);
    ctx.lineTo(-36, 4);
    ctx.lineTo(-16, 10);
    ctx.lineTo(-2, 8);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#7d8790';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#e3e8ec';
    ctx.beginPath();
    ctx.moveTo(-6, -6);
    ctx.lineTo(-26, -14);
    ctx.lineTo(-24, -6);
    ctx.lineTo(-8, 0);
    ctx.closePath();
    ctx.fill();
    if (stuck) {
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.beginPath();
      ctx.arc(0, 2, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawThrower() {
    if (state.status === 'over') return;
    ctx.save();
    ctx.globalAlpha = 0.9;
    // throw line
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 3;
    ctx.setLineDash([12, 10]);
    ctx.beginPath();
    ctx.moveTo(120, START.y + 26);
    ctx.lineTo(W - 120, START.y + 26);
    ctx.stroke();
    ctx.setLineDash([]);
    drawAxeShape(START.x, START.y, 1.05, false);
    ctx.restore();
  }

  function drawAim() {
    if (state.status !== 'aim') return;
    const a = state.aim;
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 240, 180, 0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(a.x, a.y, 20, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(a.x - 28, a.y);
    ctx.lineTo(a.x - 8, a.y);
    ctx.moveTo(a.x + 8, a.y);
    ctx.lineTo(a.x + 28, a.y);
    ctx.moveTo(a.x, a.y - 28);
    ctx.lineTo(a.x, a.y - 8);
    ctx.moveTo(a.x, a.y + 8);
    ctx.lineTo(a.x, a.y + 28);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255, 240, 180, 0.9)';
    ctx.beginPath();
    ctx.arc(a.x, a.y, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawFlyingAxe() {
    const f = state.flying;
    if (!f) return;
    const t = clamp(f.t / FLIGHT_TIME, 0, 1);
    const ease = t * t * (3 - 2 * t);
    const x = f.from.x + (f.to.x - f.from.x) * ease;
    const y = f.from.y + (f.to.y - f.from.y) * ease - Math.sin(t * Math.PI) * 26;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(f.spin * t);
    drawAxeShape(0, 0, 1.0, false);
    ctx.restore();
  }

  function drawWind() {
    if (state.status === 'over') return;
    const strength = Math.abs(state.wind);
    const dir = state.wind >= 0 ? 1 : -1;
    ctx.save();
    ctx.translate(72, 54);
    ctx.fillStyle = 'rgba(20, 30, 22, 0.55)';
    roundRect(-46, -26, 132, 52, 16);
    ctx.fill();
    ctx.fillStyle = '#dce8cf';
    ctx.font = '600 16px Fredoka, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('Wind', -28, 0);
    const len = 10 + strength * 1.1;
    ctx.strokeStyle = strength > 40 ? '#ffb4a2' : '#bfe6a8';
    ctx.fillStyle = ctx.strokeStyle;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(8, 0);
    ctx.lineTo(8 + len * dir, 0);
    ctx.stroke();
    const tipX = 8 + len * dir;
    ctx.beginPath();
    ctx.moveTo(tipX, 0);
    ctx.lineTo(tipX - 9 * dir, -7);
    ctx.lineTo(tipX - 9 * dir, 7);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawMessage() {
    if (state.msgTime <= 0 || !state.msg) return;
    const alpha = clamp(state.msgTime / 0.7, 0, 1);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = state.msgColor || '#fff';
    ctx.font = '700 34px Fredoka, sans-serif';
    ctx.textAlign = 'center';
    ctx.shadowColor = 'rgba(10, 20, 12, 0.6)';
    ctx.shadowBlur = 12;
    ctx.fillText(state.msg, W / 2, 96);
    ctx.restore();
  }

  function pointerPos(ev) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((ev.clientX - rect.left) / rect.width) * W,
      y: ((ev.clientY - rect.top) / rect.height) * H
    };
  }

  if (canvas) {
    canvas.addEventListener('pointermove', (ev) => {
      const p = pointerPos(ev);
      aimAt(p.x, p.y);
    });
    canvas.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      const p = pointerPos(ev);
      aimAt(p.x, p.y);
      throwNow();
    });
    window.addEventListener('keydown', (ev) => {
      if (ev.code === 'Space' || ev.code === 'Enter') {
        ev.preventDefault();
        throwNow();
      }
    });
  }

  if (els.modalBtn) els.modalBtn.addEventListener('click', () => newGame(state.difficulty));

  if (typeof initGameFrame === 'function') {
    initGameFrame({
      title: 'Axe Throwing',
      emoji: '🪓',
      difficulties: [
        { value: 'easy', label: 'Easy' },
        { value: 'medium', label: 'Medium' },
        { value: 'hard', label: 'Hard' }
      ],
      defaultDifficulty: 'easy',
      onDifficulty: (diff) => newGame(diff),
      onRestart: () => newGame(state.difficulty)
    });
  }

  setupCanvas();
  newGame('easy');

  window.__ax = {
    state,
    newGame,
    aimAt,
    throwNow,
    resolveImpact,
    update,
    finish,
    nextRound,
    cfg: DIFFS,
    W,
    H,
    BOARD,
    START,
    ROUNDS,
    AXES_PER_ROUND,
    RING_POINTS,
    boardCenter
  };
})();
