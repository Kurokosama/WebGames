/* ============================================================
   Bocce — roll your balls closest to the jack and outscore the bot.
   ============================================================ */
(function () {
  'use strict';

  const BEST_KEY = 'best-bocce';
  const W = 900;
  const H = 560;
  const FIELD = { left: 60, right: 840, top: 70, bottom: 520 };
  const LAUNCH = { x: 450, y: 500 };
  const BALL_R = 16;
  const JACK_R = 8;
  const ROUNDS = 3;
  const THROWS = 3;
  const MAX_SPEED = 1500;

  const DIFFS = {
    easy:   { botErr: 95, mult: 1.0 },
    medium: { botErr: 55, mult: 1.15 },
    hard:   { botErr: 26, mult: 1.35 }
  };

  const COLORS = {
    you: '#3d8bff',
    bot: '#ff7e67',
    jack: '#e3352f'
  };

  const state = {
    status: 'idle',       // idle | aim | rolling | bot | roundEnd | over
    difficulty: 'easy',
    cfg: DIFFS.easy,
    round: 1,
    throwIndex: 0,
    score: [0, 0],        // you, bot (match points)
    roundWins: 0,
    jack: { x: 450, y: 220 },
    balls: [],            // {x,y,vx,vy,owner,stopped}
    dragging: false,
    dragStart: null,
    dragEnd: null,
    power: 0,
    aim: { x: 1, y: -1 },
    msg: '',
    msgColor: '#f4fff4',
    timer: null,
    botAnim: null,
    raf: 0,
    best: 0,
    lastTs: 0
  };

  let canvas;
  let ctx;

  const els = {
    hint: document.getElementById('hint'),
    statRound: document.getElementById('stat-round'),
    statYou: document.getElementById('stat-you'),
    statBot: document.getElementById('stat-bot'),
    statBest: document.getElementById('stat-best')
  };

  function readBest() {
    try { return Number(localStorage.getItem(BEST_KEY)) || 0; } catch (err) { return 0; }
  }
  function saveBest() {
    try { localStorage.setItem(BEST_KEY, String(state.best)); } catch (err) { /* ignore */ }
  }
  function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }
  function schedule(fn, ms) {
    clearTimer();
    state.timer = setTimeout(function () { state.timer = null; fn(); }, ms);
  }
  function clearTimer() {
    if (state.timer) { clearTimeout(state.timer); state.timer = null; }
  }
  function setMsg(text, color) {
    state.msg = text;
    state.msgColor = color || '#f4fff4';
  }
  function updateHud() {
    if (els.statRound) els.statRound.textContent = Math.min(state.round, ROUNDS) + '/' + ROUNDS;
    if (els.statYou) els.statYou.textContent = state.score[0];
    if (els.statBot) els.statBot.textContent = state.score[1];
    if (els.statBest) els.statBest.textContent = state.best;
  }

  function newGame(difficulty) {
    state.difficulty = difficulty || 'easy';
    state.cfg = DIFFS[state.difficulty] || DIFFS.easy;
    state.round = 1;
    state.score = [0, 0];
    state.roundWins = 0;
    state.best = readBest();
    state.status = 'aim';
    state.balls = [];
    state.throwIndex = 0;
    state.dragging = false;
    state.dragStart = null;
    state.dragEnd = null;
    state.power = 0;
    clearTimer();
    hideModal();
    resetRound('Roll your first ball — pull back and release!');
    updateHud();
  }

  function resetRound(text) {
    state.balls = [];
    state.throwIndex = 0;
    state.jack = {
      x: 230 + Math.random() * (FIELD.right - FIELD.left - 340),
      y: 130 + Math.random() * 190
    };
    state.dragging = false;
    state.dragStart = null;
    state.dragEnd = null;
    state.power = 0;
    state.status = 'aim';
    setMsg(text || 'Your throw — get close to the red jack!', '#f4fff4');
    updateHud();
  }

  function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }

  function release() {
    if (state.status !== 'aim' || !state.dragging) return;
    const start = state.dragStart;
    const end = state.dragEnd;
    state.dragging = false;
    if (!start || !end) return;
    const dx = start.x - end.x;
    const dy = start.y - end.y;
    const pull = Math.hypot(dx, dy);
    if (pull < 40) {
      setMsg('Pull back further to power up your roll!', '#ffe36e');
      return;
    }
    const power = Math.min(pull / 320, 1);
    const speed = MAX_SPEED * (0.25 + power * 0.75);
    const len = Math.max(1, pull);
    const ball = {
      x: LAUNCH.x, y: LAUNCH.y,
      vx: (dx / len) * speed,
      vy: (dy / len) * speed,
      owner: 0,
      stopped: false,
      spin: 0
    };
    state.throwIndex++;
    state.balls.push(ball);
    state.status = 'rolling';
    state.power = 0;
    setMsg('Rolling…', '#dff3ff');
  }

  function stopBall(ball) {
    if (Math.hypot(ball.vx, ball.vy) < 6) {
      ball.vx = 0; ball.vy = 0; ball.stopped = true;
      ball.x = clamp(ball.x, FIELD.left + BALL_R, FIELD.right - BALL_R);
      ball.y = clamp(ball.y, FIELD.top + BALL_R, FIELD.bottom - BALL_R);
      return true;
    }
    return false;
  }

  function allStopped() {
    return state.balls.length > 0 && state.balls.every(function (b) { return b.stopped; });
  }

  function updateRolling(dt) {
    state.balls.forEach(function (ball) {
      if (ball.stopped) return;
      const decay = Math.exp(-2.1 * dt);
      ball.vx *= decay;
      ball.vy *= decay;
      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;
      ball.spin += Math.hypot(ball.vx, ball.vy) * dt * 0.02;
      if (ball.x < FIELD.left + BALL_R) { ball.x = FIELD.left + BALL_R; ball.vx = Math.abs(ball.vx) * 0.4; }
      if (ball.x > FIELD.right - BALL_R) { ball.x = FIELD.right - BALL_R; ball.vx = -Math.abs(ball.vx) * 0.4; }
      if (ball.y < FIELD.top + BALL_R) { ball.y = FIELD.top + BALL_R; ball.vy = Math.abs(ball.vy) * 0.4; }
      if (ball.y > FIELD.bottom - BALL_R) { ball.y = FIELD.bottom - BALL_R; ball.vy = -Math.abs(ball.vy) * 0.4; }
      stopBall(ball);
    });

    if (state.status === 'rolling' && allStopped()) {
      if (state.throwIndex < THROWS) {
        state.status = 'aim';
        setMsg('Nice roll! ' + (THROWS - state.throwIndex) + ' ball' + (THROWS - state.throwIndex > 1 ? 's' : '') + ' left.', '#f4fff4');
      } else {
        state.status = 'bot';
        setMsg('Bot is rolling…', '#ffd9c9');
        schedule(botThrow, 900);
      }
    }
  }

  function botThrow() {
    if (state.status !== 'bot') return;
    const botThrowIndex = state.balls.filter(function (b) { return b.owner === 1; }).length;
    const err = state.cfg.botErr;
    const angle = Math.random() * Math.PI * 2;
    const radius = Math.pow(Math.random(), 0.7) * err;
    const target = {
      x: clamp(state.jack.x + Math.cos(angle) * radius, FIELD.left + 40, FIELD.right - 40),
      y: clamp(state.jack.y + Math.sin(angle) * radius, FIELD.top + 60, FIELD.bottom - 60)
    };
    const from = { x: 450 + (Math.random() - 0.5) * 260, y: LAUNCH.y };
    const ball = { x: from.x, y: from.y, vx: 0, vy: 0, owner: 1, stopped: false, spin: 0 };
    state.balls.push(ball);
    const duration = 620 + botThrowIndex * 90;
    state.botAnim = { ball: ball, from: from, target: target, t: 0, duration: duration / 1000 };
    setMsg('Bot rolls…', '#ffd9c9');
    updateHud();
  }

  function updateBot(dt) {
    const anim = state.botAnim;
    if (!anim) {
      if (state.status === 'bot' && allStopped()) {
        const botBalls = state.balls.filter(function (b) { return b.owner === 1; });
        if (botBalls.length < THROWS) schedule(botThrow, 650);
        else schedule(scoreRound, 500);
      }
      return;
    }
    anim.t += dt;
    const t = Math.min(anim.t / anim.duration, 1);
    const ease = 1 - Math.pow(1 - t, 3);
    anim.ball.x = anim.from.x + (anim.target.x - anim.from.x) * ease;
    anim.ball.y = anim.from.y + (anim.target.y - anim.from.y) * ease;
    anim.ball.spin += dt * 8;
    if (t >= 1) {
      anim.ball.stopped = true;
      anim.ball.vx = 0; anim.ball.vy = 0;
      state.botAnim = null;
      const botBalls = state.balls.filter(function (b) { return b.owner === 1; });
      if (botBalls.length < THROWS) schedule(botThrow, 550);
      else schedule(scoreRound, 450);
    }
  }

  function scoreRound() {
    if (state.status !== 'bot') return;
    const mine = state.balls.filter(function (b) { return b.owner === 0; });
    const theirs = state.balls.filter(function (b) { return b.owner === 1; });
    const jack = state.jack;
    const myNear = mine.length ? Math.min.apply(null, mine.map(function (b) { return dist(b, jack); })) : Infinity;
    const theirNear = theirs.length ? Math.min.apply(null, theirs.map(function (b) { return dist(b, jack); })) : Infinity;
    let awarded = 0;
    let who = -1;
    if (myNear < theirNear) {
      who = 0;
      awarded = mine.filter(function (b) { return dist(b, jack) < theirNear; }).length;
    } else if (theirNear < myNear) {
      who = 1;
      awarded = theirs.filter(function (b) { return dist(b, jack) < myNear; }).length;
    }
    state.score[who === 0 ? 0 : 1] += awarded;
    if (who === 0) state.roundWins++;
    setMsg(who === 0
      ? 'Round ' + state.round + ': you scored ' + awarded + ' point' + (awarded === 1 ? '' : 's') + '! 🎯'
      : 'Round ' + state.round + ': bot scored ' + awarded + ' point' + (awarded === 1 ? '' : 's') + '.',
      who === 0 ? '#ffe36e' : '#ffb0a0');
    updateHud();
    state.status = 'roundEnd';
    if (state.round >= ROUNDS) schedule(finish, 1900);
    else schedule(function () {
      state.round++;
      resetRound('Round ' + state.round + ' — your throw!');
    }, 1900);
  }

  function finish() {
    state.status = 'over';
    clearTimer();
    const raw = state.score[0] * 100 + state.roundWins * 150;
    state.best = Math.max(state.best, Math.round(raw * state.cfg.mult));
    saveBest();
    updateHud();
    let title, text;
    if (state.score[0] > state.score[1]) {
      title = '🏆 Bocce Champion!';
      text = 'You beat the bot ' + state.score[0] + '–' + state.score[1] + ' over ' + ROUNDS + ' rounds!';
      if (typeof burstConfetti === 'function') burstConfetti();
    } else if (state.score[0] === state.score[1]) {
      title = '🤝 Photo Finish!';
      text = 'A ' + state.score[0] + '–' + state.score[1] + ' draw — rematch?';
    } else {
      title = '🎉 Close Match!';
      text = 'The bot won ' + state.score[0] + '–' + state.score[1] + '. Try pinning the jack next time!';
    }
    showModal(title, text, 'Play Again', function () { newGame(state.difficulty); });
  }

  // ---------- Drawing ----------
  function drawField() {
    // grass apron
    ctx.fillStyle = '#2f6b45';
    ctx.fillRect(0, 0, W, H);
    // court
    const grad = ctx.createLinearGradient(0, FIELD.top, 0, FIELD.bottom);
    grad.addColorStop(0, '#8fcf8b');
    grad.addColorStop(1, '#6fb96f');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(FIELD.left, FIELD.top, FIELD.right - FIELD.left, FIELD.bottom - FIELD.top, 26);
    ctx.fill();
    // lane lines
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = 3;
    ctx.strokeRect(FIELD.left + 14, FIELD.top + 14, FIELD.right - FIELD.left - 28, FIELD.bottom - FIELD.top - 28);
    ctx.setLineDash([14, 16]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(FIELD.left + 30, LAUNCH.y + 18);
    ctx.lineTo(FIELD.right - 30, LAUNCH.y + 18);
    ctx.stroke();
    ctx.setLineDash([]);
    // launch area marker
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.beginPath();
    ctx.arc(LAUNCH.x, LAUNCH.y + 6, 62, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
    ctx.lineWidth = 2;
    ctx.stroke();
    // distance rings around jack
    if (state.jack) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.32)';
      [36, 72, 108].forEach(function (r) {
        ctx.beginPath();
        ctx.arc(state.jack.x, state.jack.y, r, 0, Math.PI * 2);
        ctx.stroke();
      });
    }
  }

  function drawBall(ball) {
    const base = ball.owner === 0 ? COLORS.you : COLORS.bot;
    // shadow
    ctx.fillStyle = 'rgba(22, 52, 33, 0.28)';
    ctx.beginPath();
    ctx.ellipse(ball.x + 3, ball.y + 5, BALL_R * 0.95, BALL_R * 0.7, 0, 0, Math.PI * 2);
    ctx.fill();
    // body
    const g = ctx.createRadialGradient(ball.x - 5, ball.y - 6, 2, ball.x, ball.y, BALL_R);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.25, base);
    g.addColorStop(1, ball.owner === 0 ? '#1f5cb8' : '#b8422c');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, BALL_R, 0, Math.PI * 2);
    ctx.fill();
    // spin highlight
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, BALL_R * 0.55, ball.spin, ball.spin + Math.PI * 1.1);
    ctx.stroke();
  }

  function drawJack() {
    const jack = state.jack;
    ctx.fillStyle = 'rgba(22, 52, 33, 0.25)';
    ctx.beginPath();
    ctx.ellipse(jack.x + 2, jack.y + 3, JACK_R, JACK_R * 0.75, 0, 0, Math.PI * 2);
    ctx.fill();
    const g = ctx.createRadialGradient(jack.x - 2, jack.y - 3, 1, jack.x, jack.y, JACK_R);
    g.addColorStop(0, '#ff8a80');
    g.addColorStop(0.4, COLORS.jack);
    g.addColorStop(1, '#9c1f1a');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(jack.x, jack.y, JACK_R, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(jack.x, jack.y, JACK_R + 3, 0, Math.PI * 2);
    ctx.stroke();
  }

  function drawAim() {
    if (!state.dragging || !state.dragStart || !state.dragEnd) return;
    const start = state.dragStart;
    const end = state.dragEnd;
    const dx = start.x - end.x;
    const dy = start.y - end.y;
    const pull = Math.hypot(dx, dy);
    if (pull < 1) return;
    const power = Math.min(pull / 320, 1);
    // pull-back band
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.lineWidth = 4;
    ctx.setLineDash([8, 8]);
    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    ctx.lineTo(end.x, end.y);
    ctx.stroke();
    ctx.setLineDash([]);
    // trajectory arrow
    const len = Math.max(1, pull);
    const dirX = dx / len;
    const dirY = dy / len;
    ctx.strokeStyle = '#ffe36e';
    ctx.fillStyle = '#ffe36e';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(LAUNCH.x, LAUNCH.y - 26);
    ctx.lineTo(LAUNCH.x + dirX * (90 + power * 140), LAUNCH.y - 26 + dirY * (90 + power * 140));
    ctx.stroke();
    // power bar above launch point
    const bw = 150;
    const bx = LAUNCH.x - bw / 2;
    const by = LAUNCH.y + 46;
    ctx.fillStyle = 'rgba(18, 48, 28, 0.45)';
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, 12, 6);
    ctx.fill();
    const grad = ctx.createLinearGradient(bx, 0, bx + bw, 0);
    grad.addColorStop(0, '#7bd88f');
    grad.addColorStop(0.6, '#ffe36e');
    grad.addColorStop(1, '#ff7e67');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(bx + 2, by + 2, Math.max(0, (bw - 4) * power), 8, 4);
    ctx.fill();
  }

  function drawMessage() {
    if (!state.msg) return;
    ctx.font = '700 22px "Baloo 2", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const width = Math.min(W - 80, ctx.measureText(state.msg).width + 56);
    const x = W / 2;
    const y = 30;
    ctx.fillStyle = 'rgba(18, 43, 26, 0.55)';
    ctx.beginPath();
    ctx.roundRect(x - width / 2, y - 19, width, 38, 19);
    ctx.fill();
    ctx.fillStyle = state.msgColor;
    ctx.fillText(state.msg, x, y + 1);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
  }

  function drawReadyBall() {
    if (state.status !== 'aim') return;
    const t = performance.now() / 320;
    const pulse = 0.5 + 0.5 * Math.sin(t);
    ctx.save();
    ctx.beginPath();
    ctx.arc(LAUNCH.x, LAUNCH.y, BALL_R + 9 + pulse * 5, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 232, 150, ' + (0.2 + pulse * 0.3) + ')';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(LAUNCH.x + 2, LAUNCH.y + BALL_R + 5, BALL_R * 0.85, BALL_R * 0.34, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.fill();
    const g = ctx.createRadialGradient(LAUNCH.x - 5, LAUNCH.y - 7, 2, LAUNCH.x, LAUNCH.y, BALL_R);
    g.addColorStop(0, '#f6fbff');
    g.addColorStop(0.55, '#9cc3e8');
    g.addColorStop(1, '#3d6f9c');
    ctx.beginPath();
    ctx.arc(LAUNCH.x, LAUNCH.y, BALL_R, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = 'rgba(15, 37, 58, 0.5)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(LAUNCH.x - 4, LAUNCH.y - 5, BALL_R * 0.36, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.font = '700 11px "Baloo 2", sans-serif';
    ctx.fillStyle = 'rgba(8, 24, 18, 0.62)';
    ctx.fillText('YOU', LAUNCH.x, LAUNCH.y + 29);
    ctx.restore();
  }

  function drawScorePips() {
    for (let side = 0; side < 2; side++) {
      const x = side === 0 ? FIELD.left + 24 : FIELD.right - 24;
      const y = FIELD.bottom + 16;
      ctx.textAlign = side === 0 ? 'left' : 'right';
      ctx.font = '700 16px "Baloo 2", sans-serif';
      ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.fillText((side === 0 ? 'YOU ' : 'BOT ') + state.score[side], x, y);
    }
    ctx.textAlign = 'center';
    ctx.font = '600 14px "Baloo 2", sans-serif';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.fillText('first to roll closest — 3 rounds', W / 2, FIELD.bottom + 16);
    ctx.textAlign = 'left';
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    drawField();
    if (state.jack) drawJack();
    state.balls.forEach(drawBall);
    drawReadyBall();
    drawAim();
    drawScorePips();
    drawMessage();
  }

  function loop(ts) {
    const dt = Math.min((ts - (state.lastTs || ts)) / 1000, 0.05);
    state.lastTs = ts;
    if (state.status === 'rolling') updateRolling(dt);
    else if (state.status === 'bot') {
      updateRolling(dt);
      if (state.botAnim) updateBot(dt);
    }
    draw();
    state.raf = requestAnimationFrame(loop);
  }

  function setupCanvas() {
    canvas = document.getElementById('game-canvas');
    if (!canvas) return;
    ctx = canvas.getContext('2d');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    canvas.style.aspectRatio = W + ' / ' + H;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function pointerPos(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) * (W / rect.width),
      y: (event.clientY - rect.top) * (H / rect.height)
    };
  }

  function onDown(event) {
    if (state.status !== 'aim') return;
    const pos = pointerPos(event);
    state.dragging = true;
    state.dragStart = pos;
    state.dragEnd = pos;
    if (canvas.setPointerCapture && event.pointerId !== undefined) {
      try { canvas.setPointerCapture(event.pointerId); } catch (err) { /* ignore */ }
    }
  }

  function onMove(event) {
    if (!state.dragging) return;
    state.dragEnd = pointerPos(event);
    state.power = Math.min(Math.hypot(state.dragStart.x - state.dragEnd.x, state.dragStart.y - state.dragEnd.y) / 320, 1);
  }

  function onUp(event) {
    if (!state.dragging) return;
    if (event && event.clientX !== undefined) state.dragEnd = pointerPos(event);
    release();
  }

  function setupInput() {
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    // keyboard assist: hold Space to roll with a straight medium shot
    window.addEventListener('keydown', function (event) {
      if (event.code !== 'Space' || state.status !== 'aim') return;
      event.preventDefault();
      const jack = state.jack;
      const dx = jack.x - LAUNCH.x;
      const dy = jack.y - LAUNCH.y;
      const len = Math.max(1, Math.hypot(dx, dy));
      const speed = MAX_SPEED * 0.6;
      state.balls.push({ x: LAUNCH.x, y: LAUNCH.y, vx: (dx / len) * speed, vy: (dy / len) * speed, owner: 0, stopped: false, spin: 0 });
      state.throwIndex++;
      state.status = 'rolling';
      setMsg('Rolling…', '#dff3ff');
    });
  }

  function init(difficulty) {
    state.difficulty = difficulty || 'easy';
    state.cfg = DIFFS[state.difficulty] || DIFFS.easy;
    newGame(state.difficulty);
  }

  initGameFrame({
    title: 'Bocce',
    emoji: '🎯',
    difficulties: [
      { value: 'easy', label: 'Easy' },
      { value: 'medium', label: 'Medium' },
      { value: 'hard', label: 'Hard' }
    ],
    defaultDifficulty: 'easy',
    onDifficulty: function (difficulty) { init(difficulty); },
    onRestart: function () { init(state.difficulty); }
  });

  setupCanvas();
  setupInput();
  init('easy');
  state.lastTs = 0;
  state.raf = requestAnimationFrame(loop);

  window.__bc = {
    state: state,
    init: init,
    dragStart: onDown,
    dragMove: onMove,
    release: release,
    update: updateRolling,
    botThrow: botThrow,
    botStep: updateBot,
    scoreRound: scoreRound,
    finish: finish,
    resetRound: resetRound,
    newGame: newGame,
    dist: dist,
    cfg: DIFFS,
    ROUNDS: ROUNDS,
    THROWS: THROWS
  };
})();
