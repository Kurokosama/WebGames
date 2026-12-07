/* ============================================================
   Pickleball — a fast paddle rally, first to 7 points.
   ============================================================ */
(function () {
  'use strict';

  const BEST_KEY = 'best-pickleball';
  const W = 900;
  const H = 540;
  const COURT = { left: 60, right: 840, top: 70, bottom: 470 };
  const NET_X = 450;
  const PADDLE_W = 16;
  const PADDLE_H = 104;
  const PLAYER_X = 104;
  const AI_X = 796;
  const PLAYER_PLANE = PLAYER_X + PADDLE_W / 2;
  const AI_PLANE = AI_X - PADDLE_W / 2;
  const BALL_R = 11;
  const WIN_SCORE = 7;

  const DIFFS = {
    easy:   { aiSpeed: 250, err: 80, maxBall: 560, serve: 330, mult: 1.0 },
    medium: { aiSpeed: 340, err: 40, maxBall: 600, serve: 355, mult: 1.15 },
    hard:   { aiSpeed: 430, err: 16, maxBall: 660, serve: 380, mult: 1.35 }
  };

  const state = {
    status: 'idle',      // playing | point | over
    difficulty: 'easy',
    cfg: DIFFS.easy,
    score: [0, 0],       // you, bot
    server: 0,
    rally: 0,
    ball: { x: 300, y: H / 2, vx: 330, vy: 60 },
    playerY: H / 2,
    aiY: H / 2,
    keys: { up: false, down: false },
    trail: [],
    msg: '',
    msgColor: '#fff6e4',
    timer: null,
    best: 0,
    lastTs: 0,
    raf: 0,
    matchOver: false
  };

  let canvas, ctx;

  const els = {
    statYou: document.getElementById('stat-you'),
    statAi: document.getElementById('stat-ai'),
    statRally: document.getElementById('stat-rally'),
    statBest: document.getElementById('stat-best'),
    hint: document.getElementById('hint')
  };

  function readBest() {
    try { return Number(localStorage.getItem(BEST_KEY)) || 0; } catch (err) { return 0; }
  }
  function saveBest() {
    try { localStorage.setItem(BEST_KEY, String(Math.max(state.best, state.bestScore || 0))); } catch (err) { /* ignore */ }
  }
  function clamp(value, lo, hi) { return Math.max(lo, Math.min(hi, value)); }

  /* ---------- match flow ---------- */
  function newMatch(difficulty) {
    if (state.timer) { clearTimeout(state.timer); state.timer = null; }
    state.difficulty = difficulty || state.difficulty || 'easy';
    state.cfg = DIFFS[state.difficulty] || DIFFS.easy;
    state.status = 'playing';
    state.score = [0, 0];
    state.server = 0;
    state.rally = 0;
    state.matchOver = false;
    state.playerY = (COURT.top + COURT.bottom) / 2;
    state.aiY = (COURT.top + COURT.bottom) / 2;
    state.best = readBest();
    state.bestScore = 0;
    hideModal();
    serve('Your serve — good luck!');
  }

  function serve(text) {
    state.status = 'playing';
    state.rally = 0;
    state.msg = text || '';
    state.trail = [];
    const dir = state.server === 0 ? 1 : -1;
    state.ball.x = state.server === 0 ? 270 : 630;
    state.ball.y = clamp((COURT.top + COURT.bottom) / 2 + (Math.random() - 0.5) * 220,
      COURT.top + 60, COURT.bottom - 60);
    state.ball.vx = dir * state.cfg.serve;
    state.ball.vy = (Math.random() - 0.5) * 200;
    if (state.timer) { clearTimeout(state.timer); state.timer = null; }
  }

  function scorePoint(who) {
    if (state.status !== 'playing') return;
    state.score[who]++;
    state.server = who;
    state.rally = 0;
    updateHud();
    if (state.score[who] >= WIN_SCORE) {
      finishMatch();
      return;
    }
    state.status = 'point';
    state.msg = who === 0 ? 'Point you!' : 'Bot scores!';
    state.msgColor = who === 0 ? '#ffe36e' : '#ffb0a0';
    state.timer = setTimeout(function () {
      state.timer = null;
      serve(state.server === 0 ? 'Your serve…' : 'Bot serves…');
    }, 900);
  }

  function finishMatch() {
    if (state.status === 'over') return;
    state.status = 'over';
    state.matchOver = true;
    if (state.timer) { clearTimeout(state.timer); state.timer = null; }
    const you = state.score[0];
    const ai = state.score[1];
    const raw = 600 + Math.max(0, WIN_SCORE - ai) * 60;
    state.bestScore = Math.round(raw * state.cfg.mult);
    state.best = Math.max(state.best, state.bestScore);
    saveBest();
    let title, text;
    if (you >= WIN_SCORE) {
      title = '🏆 Pickleball Champ!';
      text = 'You win ' + you + '–' + ai + '! Perfected paddle work. Score: ' + state.bestScore + '.';
    } else if (ai <= 3) {
      title = '🎉 Great Rally!';
      text = 'A close ' + you + '–' + ai + ' match — almost had it! Score: ' + state.bestScore + '.';
    } else {
      title = '🥒 Good Match!';
      text = 'The bot took it ' + ai + '–' + you + '. Keep those rallies going! Score: ' + state.bestScore + '.';
    }
    updateHud();
    showModal(title, text, 'Play Again');
    if (you >= WIN_SCORE) burstConfetti(60);
  }

  /* ---------- physics ---------- */
  function hitPaddle(side) {
    const ball = state.ball;
    const paddleY = side === 0 ? state.playerY : state.aiY;
    const speed = Math.min(state.cfg.maxBall, Math.abs(ball.vx) + 16);
    const offset = clamp((ball.y - paddleY) / (PADDLE_H / 2), -1, 1);
    ball.vx = side === 0 ? speed : -speed;
    ball.vy = offset * speed * 0.72;
    if (Math.abs(ball.vy) < 30) ball.vy = (Math.random() > 0.5 ? 1 : -1) * 50;
    ball.x = side === 0 ? PLAYER_PLANE + BALL_R : AI_PLANE - BALL_R;
    state.rally++;
  }

  function updateAi(dt) {
    const ball = state.ball;
    let target = (COURT.top + COURT.bottom) / 2;
    if (ball.vx > 0) {
      const time = (AI_PLANE - ball.x) / ball.vx;
      if (time > 0) {
        let pred = ball.y + ball.vy * time;
        const span = COURT.bottom - COURT.top - 2 * BALL_R;
        let rel = (pred - (COURT.top + BALL_R)) % (2 * span);
        if (rel < 0) rel += 2 * span;
        pred = rel < span ? COURT.top + BALL_R + rel : COURT.top + BALL_R + 2 * span - rel;
        target = pred + Math.sin(performance.now() / 620) * state.cfg.err;
      }
    }
    target = clamp(target, COURT.top + PADDLE_H / 2, COURT.bottom - PADDLE_H / 2);
    const maxStep = state.cfg.aiSpeed * dt;
    state.aiY += clamp(target - state.aiY, -maxStep, maxStep);
  }

  function updatePlayer(dt) {
    let move = 0;
    if (state.keys.up) move -= 1;
    if (state.keys.down) move += 1;
    if (move) {
      state.playerY = clamp(state.playerY + move * 580 * dt,
        COURT.top + PADDLE_H / 2, COURT.bottom - PADDLE_H / 2);
    }
  }

  function update(dt) {
    if (state.status !== 'playing') return;
    const ball = state.ball;
    updatePlayer(dt);
    updateAi(dt);

    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;

    if (ball.y < COURT.top + BALL_R) { ball.y = COURT.top + BALL_R; ball.vy = Math.abs(ball.vy); }
    if (ball.y > COURT.bottom - BALL_R) { ball.y = COURT.bottom - BALL_R; ball.vy = -Math.abs(ball.vy); }

    state.trail.push({ x: ball.x, y: ball.y });
    if (state.trail.length > 12) state.trail.shift();

    if (ball.vx < 0 && ball.x - BALL_R <= PLAYER_PLANE && ball.x > PLAYER_X - 70) {
      if (Math.abs(ball.y - state.playerY) <= PADDLE_H / 2 + BALL_R * 0.7) hitPaddle(0);
    } else if (ball.vx > 0 && ball.x + BALL_R >= AI_PLANE && ball.x < AI_X + 70) {
      if (Math.abs(ball.y - state.aiY) <= PADDLE_H / 2 + BALL_R * 0.7) hitPaddle(1);
    }

    if (ball.x < COURT.left - 50) { scorePoint(1); return; }
    if (ball.x > COURT.right + 50) { scorePoint(0); return; }
    updateHud();
  }

  function updateHud() {
    if (!els.statYou) return;
    els.statYou.textContent = state.score[0];
    els.statAi.textContent = state.score[1];
    els.statRally.textContent = state.rally;
    els.statBest.textContent = state.best;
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

  function drawBackground() {
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#1b4a41');
    sky.addColorStop(1, '#123730');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    // court apron
    ctx.fillStyle = '#1e6153';
    roundRect(COURT.left - 18, COURT.top - 18, COURT.right - COURT.left + 36, COURT.bottom - COURT.top + 36, 20);
    ctx.fill();

    // court surface
    ctx.fillStyle = '#2f8b76';
    roundRect(COURT.left, COURT.top, COURT.right - COURT.left, COURT.bottom - COURT.top, 12);
    ctx.fill();

    // kitchen bands
    ctx.fillStyle = '#3ba18a';
    ctx.fillRect(NET_X - 92, COURT.top, 92, COURT.bottom - COURT.top);
    ctx.fillRect(NET_X, COURT.top, 92, COURT.bottom - COURT.top);

    // lines
    ctx.strokeStyle = 'rgba(255, 246, 228, 0.85)';
    ctx.lineWidth = 3;
    ctx.strokeRect(COURT.left, COURT.top, COURT.right - COURT.left, COURT.bottom - COURT.top);
    ctx.beginPath();
    ctx.moveTo(NET_X - 92, COURT.top); ctx.lineTo(NET_X - 92, COURT.bottom);
    ctx.moveTo(NET_X + 92, COURT.top); ctx.lineTo(NET_X + 92, COURT.bottom);
    ctx.moveTo(COURT.left + (COURT.right - COURT.left) * 0.25, COURT.top);
    ctx.lineTo(COURT.left + (COURT.right - COURT.left) * 0.25, COURT.bottom);
    ctx.moveTo(COURT.left + (COURT.right - COURT.left) * 0.75, COURT.top);
    ctx.lineTo(COURT.left + (COURT.right - COURT.left) * 0.75, COURT.bottom);
    ctx.stroke();

    // net
    ctx.strokeStyle = 'rgba(255, 246, 228, 0.65)';
    ctx.lineWidth = 5;
    ctx.setLineDash([10, 8]);
    ctx.beginPath();
    ctx.moveTo(NET_X, COURT.top - 18);
    ctx.lineTo(NET_X, COURT.bottom + 18);
    ctx.stroke();
    ctx.setLineDash([]);

    // net posts
    ctx.fillStyle = '#f5e6c8';
    ctx.fillRect(NET_X - 5, COURT.top - 32, 10, 24);
    ctx.fillRect(NET_X - 5, COURT.bottom + 8, 10, 24);

    // score text
    ctx.fillStyle = '#fff6e4';
    ctx.font = '800 26px "Baloo 2", "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('YOU ' + state.score[0] + '   —   ' + state.score[1] + ' BOT', W / 2, 44);
    ctx.font = '600 15px "Baloo 2", "Trebuchet MS", sans-serif';
    ctx.fillStyle = 'rgba(255, 246, 228, 0.6)';
    ctx.fillText('first to ' + WIN_SCORE + ' points', W / 2, H - 22);
  }

  function drawPaddle(x, y, color, light) {
    const top = y - PADDLE_H / 2;
    // shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.18)';
    roundRect(x - PADDLE_W / 2 + 3, top + 4, PADDLE_W, PADDLE_H, 8);
    ctx.fill();
    // handle
    ctx.strokeStyle = 'rgba(255, 246, 228, 0.55)';
    ctx.lineWidth = 7;
    ctx.beginPath();
    if (x < NET_X) {
      ctx.moveTo(x - PADDLE_W / 2 - 2, y);
      ctx.lineTo(COURT.left + 4, y);
    } else {
      ctx.moveTo(x + PADDLE_W / 2 + 2, y);
      ctx.lineTo(COURT.right - 4, y);
    }
    ctx.stroke();
    // body
    const grad = ctx.createLinearGradient(x - PADDLE_W / 2, 0, x + PADDLE_W / 2, 0);
    grad.addColorStop(0, color);
    grad.addColorStop(1, light);
    ctx.fillStyle = grad;
    roundRect(x - PADDLE_W / 2, top, PADDLE_W, PADDLE_H, 8);
    ctx.fill();
    // dotted grip holes
    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
    for (let i = -3; i <= 3; i++) {
      ctx.beginPath();
      ctx.arc(x, y + i * 12, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawBall() {
    const ball = state.ball;
    for (let i = 0; i < state.trail.length; i++) {
      const t = state.trail[i];
      const alpha = 0.05 + (i / state.trail.length) * 0.18;
      ctx.fillStyle = 'rgba(255, 226, 100, ' + alpha + ')';
      ctx.beginPath();
      ctx.arc(t.x, t.y, BALL_R * (0.4 + i / state.trail.length * 0.55), 0, Math.PI * 2);
      ctx.fill();
    }
    // shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
    ctx.beginPath();
    ctx.ellipse(ball.x + 4, ball.y + 7, BALL_R, BALL_R * 0.6, 0, 0, Math.PI * 2);
    ctx.fill();
    // ball
    const grad = ctx.createRadialGradient(ball.x - 4, ball.y - 5, 2, ball.x, ball.y, BALL_R);
    grad.addColorStop(0, '#fff8b0');
    grad.addColorStop(0.55, '#ffdd57');
    grad.addColorStop(1, '#e9a93a');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, BALL_R, 0, Math.PI * 2);
    ctx.fill();
    // seams
    ctx.strokeStyle = 'rgba(160, 110, 20, 0.45)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, BALL_R - 3.5, -0.7, 0.7);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, BALL_R - 3.5, Math.PI - 0.7, Math.PI + 0.7);
    ctx.stroke();
  }

  function drawMessage() {
    if (!state.msg) return;
    ctx.font = '800 40px "Baloo 2", "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(8, 40, 34, 0.35)';
    ctx.fillRect(0, H / 2 - 46, W, 92);
    ctx.fillStyle = state.msgColor;
    ctx.fillText(state.msg, W / 2, H / 2);
    ctx.textBaseline = 'alphabetic';
  }

  function draw() {
    if (!ctx) return;
    ctx.clearRect(0, 0, W, H);
    drawBackground();
    drawPaddle(PLAYER_X, state.playerY, '#ff8a70', '#ffb199');
    drawPaddle(AI_X, state.aiY, '#4a90d9', '#8bc0f0');
    drawBall();
    drawMessage();
  }

  function loop(ts) {
    const dt = Math.min(0.033, (ts - (state.lastTs || ts)) / 1000);
    state.lastTs = ts;
    update(dt);
    draw();
    state.raf = requestAnimationFrame(loop);
  }

  /* ---------- setup ---------- */
  function setupCanvas() {
    canvas = document.getElementById('game-canvas');
    if (!canvas || !canvas.getContext) return;
    ctx = canvas.getContext('2d');
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    canvas.style.aspectRatio = W + ' / ' + H;
  }

  function pointerY(event) {
    const rect = canvas.getBoundingClientRect();
    const scale = rect.height > 0 ? H / rect.height : 1;
    return clamp((event.clientY - rect.top) * scale,
      COURT.top + PADDLE_H / 2, COURT.bottom - PADDLE_H / 2);
  }

  function setupInput() {
    if (!canvas) return;
    canvas.addEventListener('pointermove', function (event) { state.playerY = pointerY(event); });
    canvas.addEventListener('pointerdown', function (event) { state.playerY = pointerY(event); });
    document.addEventListener('keydown', function (event) {
      if (event.key === 'ArrowUp' || event.key === 'w' || event.key === 'W') { state.keys.up = true; event.preventDefault(); }
      if (event.key === 'ArrowDown' || event.key === 's' || event.key === 'S') { state.keys.down = true; event.preventDefault(); }
    });
    document.addEventListener('keyup', function (event) {
      if (event.key === 'ArrowUp' || event.key === 'w' || event.key === 'W') state.keys.up = false;
      if (event.key === 'ArrowDown' || event.key === 's' || event.key === 'S') state.keys.down = false;
    });
  }

  function init(difficulty) {
    newMatch(difficulty);
    updateHud();
  }

  setupCanvas();
  setupInput();

  initGameFrame({
    title: 'Pickleball',
    emoji: '🥒',
    difficulties: [
      { value: 'easy', label: 'Easy' },
      { value: 'medium', label: 'Medium' },
      { value: 'hard', label: 'Hard' }
    ],
    defaultDifficulty: 'easy',
    onDifficulty: init,
    onRestart: function () { init(state.difficulty); }
  });

  init('easy');
  updateHud();
  state.lastTs = 0;
  state.raf = requestAnimationFrame(loop);

  window.__pb = {
    state: state,
    init: init,
    update: update,
    serve: serve,
    scorePoint: scorePoint,
    finishMatch: finishMatch,
    newMatch: newMatch,
    cfg: function () { return state.cfg; },
    W: W,
    H: H
  };
})();
