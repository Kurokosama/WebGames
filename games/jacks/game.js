'use strict';

/* Jacks — bounce the ball, scoop the jacks, clear all eight rounds. */
(function () {
  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');
  const W = 900;
  const H = 560;

  const BEST_KEY = 'best-jacks';
  const TABLE_Y = 470;
  const BALL_X = 760;
  const GRAVITY = 1000;
  const JACK_COUNT = 10;
  const MAX_ROUND = 8;

  const DIFFS = {
    easy: { airTime: 1.15, mult: 1.0, lives: 3 },
    medium: { airTime: 0.95, mult: 1.2, lives: 3 },
    hard: { airTime: 0.8, mult: 1.5, lives: 3 }
  };

  const state = {
    status: 'playing',
    difficulty: 'easy',
    cfg: DIFFS.easy,
    round: 1,
    need: 1,
    lives: 3,
    score: 0,
    best: 0,
    jacks: [],
    grabbed: [],
    ball: { x: BALL_X, y: TABLE_Y, vy: 0, active: false },
    tossActive: false,
    settleTimer: 0,
    msg: '',
    msgColor: '#fff',
    msgTime: 0,
    shake: 0,
    particles: [],
    floats: [],
    lastNow: 0
  };

  let best = 0;
  try { best = parseInt(localStorage.getItem(BEST_KEY), 10) || 0; } catch (err) { best = 0; }
  state.best = best;

  const rand = (lo, hi) => lo + Math.random() * (hi - lo);

  function el(id) { return document.getElementById(id); }

  function hideModal() {
    const m = el('modal');
    if (m) m.classList.add('hidden');
  }

  function sync() {
    if (el('stat-round')) el('stat-round').textContent = state.round;
    if (el('stat-need')) el('stat-need').textContent = state.need;
    if (el('stat-lives')) el('stat-lives').textContent = state.lives;
    if (el('stat-score')) el('stat-score').textContent = state.score;
    if (el('stat-best')) el('stat-best').textContent = Math.max(state.best, state.score);
  }

  function setMsg(text, color, hold) {
    state.msg = text;
    state.msgColor = color || '#fff';
    state.msgTime = hold || 1.3;
  }

  function scatterJacks() {
    state.jacks = [];
    const spots = [];
    for (let i = 0; i < JACK_COUNT; i++) {
      let x, y, tries = 0;
      do {
        x = rand(120, 660);
        y = rand(150, 420);
        tries++;
      } while (tries < 60 && spots.some((s) => Math.hypot(s.x - x, s.y - y) < 62));
      spots.push({ x, y });
      state.jacks.push({ x, y, grabbed: false, tilt: rand(-0.4, 0.4), color: i % 3 === 0 ? '#f0be4a' : '#c9d3dd' });
    }
  }

  function init(difficulty) {
    state.difficulty = difficulty || state.difficulty || 'easy';
    state.cfg = DIFFS[state.difficulty] || DIFFS.easy;
    state.status = 'playing';
    state.round = 1;
    state.need = 1;
    state.lives = state.cfg.lives;
    state.score = 0;
    state.grabbed = [];
    state.ball = { x: BALL_X, y: TABLE_Y, vy: 0, active: false };
    state.tossActive = false;
    state.settleTimer = 0;
    state.msg = '';
    state.msgTime = 0;
    state.shake = 0;
    state.particles.length = 0;
    state.floats.length = 0;
    state.best = best;
    scatterJacks();
    hideModal();
    sync();
    setMsg('Round 1: grab 1 jack!', '#ffe8b3', 2.0);
    state.settleTimer = 0.9;
  }

  function newGame(difficulty) {
    init(difficulty);
  }

  function startToss() {
    if (state.status !== 'playing') return;
    state.grabbed = [];
    scatterJacks();
    state.tossActive = true;
    const airTime = state.cfg.airTime;
    state.ball = { x: BALL_X, y: TABLE_Y, vy: -(GRAVITY * airTime) / 2, active: true };
    state.ball.toss = 0;
    state.need = Math.min(MAX_ROUND, state.round);
    setMsg('Grab ' + state.need + '!', '#ffe8b3', 1.0);
    sync();
  }

  function grabJack(mx, my) {
    if (!state.tossActive || state.status !== 'playing') return;
    let target = null;
    let bestDist = Infinity;
    for (const j of state.jacks) {
      if (j.grabbed) continue;
      const d = Math.hypot(j.x - mx, j.y - my);
      if (d < 70 && d < bestDist) { bestDist = d; target = j; }
    }
    if (!target) return;
    target.grabbed = true;
    state.grabbed.push(target);
    for (let i = 0; i < 6; i++) {
      state.particles.push({ x: target.x, y: target.y, vx: rand(-60, 60), vy: rand(-120, -20), life: rand(0.2, 0.5), color: '#ffe8b3' });
    }
    if (state.grabbed.length >= state.need) {
      setMsg('Got ' + state.grabbed.length + '!', '#b9ffcf', 0.9);
    }
    sync();
  }

  function settleToss() {
    if (!state.tossActive) return;
    state.tossActive = false;
    const got = state.grabbed.length;
    const need = state.need;
    if (got >= need) {
      const gain = Math.round(100 * need * state.cfg.mult);
      state.score += gain;
      state.floats.push({ x: BALL_X - 60, y: 220, text: '+' + gain, color: '#ffe066', life: 1.2 });
      setMsg('Round ' + state.round + ' cleared!', '#b9ffcf', 1.4);
      state.round += 1;
      if (state.round > MAX_ROUND) {
        finish(true);
        return;
      }
    } else {
      state.lives -= 1;
      state.shake = 1;
      setMsg('Only ' + got + '/' + need + ' jacks — life lost!', '#ff9c9c', 1.5);
      sync();
      if (state.lives <= 0) { finish(false); return; }
    }
    state.need = Math.min(MAX_ROUND, state.round);
    state.settleTimer = 1.0;
    sync();
  }

  function finish(complete) {
    if (state.status === 'over') return;
    state.status = 'over';
    if (state.score > best) {
      best = state.score;
      try { localStorage.setItem(BEST_KEY, String(best)); } catch (err) { /* ignore */ }
    }
    state.best = best;
    let title;
    if (complete) title = '🏆 Jacks Champion!';
    else if (state.round >= 5) title = '🎉 Great Scooping!';
    else title = '✴️ Nice Try!';
    const text = 'Cleared ' + (complete ? MAX_ROUND : state.round - 1) + ' rounds for ' + state.score + ' points (best ' + best + ').';
    if (typeof window.showModal === 'function') {
      window.showModal(title, text, 'Play Again', () => newGame());
    } else if (el('modal')) {
      el('modal').classList.remove('hidden');
    }
    sync();
  }

  function update(dt) {
    if (state.status !== 'playing') return;
    if (dt > 0.05) dt = 0.05;

    if (state.msgTime > 0) state.msgTime -= dt;
    if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 3);
    if (state.settleTimer > 0) {
      state.settleTimer -= dt;
      if (state.settleTimer <= 0) {
        state.settleTimer = 0;
        startToss();
      }
    }

    if (state.tossActive) {
      const b = state.ball;
      b.vy += GRAVITY * dt;
      b.y += b.vy * dt;
      b.x = BALL_X + Math.sin(b.toss + 0.6) * 14;
      b.toss = (b.toss || 0) + dt;
      if (b.y >= TABLE_Y && b.vy > 0) {
        b.y = TABLE_Y;
        b.vy = 0;
        settleToss();
      }
    }

    for (const p of state.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 900 * dt;
      p.life -= dt;
    }
    state.particles = state.particles.filter((p) => p.life > 0);
    for (const f of state.floats) {
      f.y -= 40 * dt;
      f.life -= dt;
    }
    state.floats = state.floats.filter((f) => f.life > 0);
  }

  /* drawing */
  function draw() {
    ctx.save();
    if (state.shake > 0) {
      ctx.translate((Math.random() - 0.5) * state.shake * 8, (Math.random() - 0.5) * state.shake * 5);
    }

    // table wood
    const wood = ctx.createLinearGradient(0, 0, 0, H);
    wood.addColorStop(0, '#c98f57');
    wood.addColorStop(0.6, '#b47a45');
    wood.addColorStop(1, '#9a6436');
    ctx.fillStyle = wood;
    ctx.fillRect(0, 0, W, H);

    // wood grain
    ctx.strokeStyle = 'rgba(90, 55, 25, 0.16)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 18; i++) {
      ctx.beginPath();
      ctx.moveTo(0, 20 + i * 30);
      ctx.bezierCurveTo(220, 10 + i * 30, 640, 40 + i * 30, W, 20 + i * 30);
      ctx.stroke();
    }

    // table edge highlight
    ctx.strokeStyle = 'rgba(255, 226, 180, 0.35)';
    ctx.lineWidth = 8;
    ctx.strokeRect(18, 18, W - 36, H - 36);

    // target hint
    ctx.fillStyle = 'rgba(40, 24, 12, 0.5)';
    ctx.beginPath();
    ctx.roundRect(36, 34, 250, 44, 14);
    ctx.fill();
    ctx.fillStyle = '#ffe8b3';
    ctx.font = 'bold 20px "Trebuchet MS", Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('Need ' + state.need + ' jack' + (state.need === 1 ? '' : 's'), 54, 62);

    // grabbed counter
    ctx.fillStyle = 'rgba(40, 24, 12, 0.5)';
    ctx.beginPath();
    ctx.roundRect(300, 34, 230, 44, 14);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 20px "Trebuchet MS", Arial, sans-serif';
    ctx.fillText('In hand: ' + state.grabbed.length + '/' + state.need, 318, 62);

    // jacks
    for (const j of state.jacks) {
      if (j.grabbed) continue;
      drawJack(j.x, j.y, j.tilt, j.color, 1);
    }

    // flying shoe? no — ball
    drawBall();

    // particles
    for (const p of state.particles) {
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - 3, p.y - 3, 6, 6);
    }
    ctx.globalAlpha = 1;

    // floats
    for (const f of state.floats) {
      ctx.globalAlpha = Math.min(1, f.life * 2);
      ctx.font = 'bold 30px "Trebuchet MS", Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = f.color;
      ctx.strokeStyle = 'rgba(40, 24, 12, 0.85)';
      ctx.lineWidth = 5;
      ctx.strokeText(f.text, f.x, f.y);
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;

    // message
    if (state.msgTime > 0 && state.msg) {
      ctx.globalAlpha = Math.min(1, state.msgTime * 2);
      ctx.font = 'bold 30px "Trebuchet MS", Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = 'rgba(40, 24, 12, 0.85)';
      ctx.lineWidth = 6;
      ctx.strokeText(state.msg, W / 2, 520);
      ctx.fillStyle = state.msgColor;
      ctx.fillText(state.msg, W / 2, 520);
      ctx.globalAlpha = 1;
    }

    ctx.restore();
  }

  function drawJack(x, y, tilt, color, scale) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tilt || 0);
    ctx.scale(scale, scale);
    ctx.strokeStyle = color;
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-16, -16);
    ctx.lineTo(16, 16);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(16, -16);
    ctx.lineTo(-16, 16);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, -22);
    ctx.lineTo(0, 22);
    ctx.stroke();
    ctx.fillStyle = '#f4f8ff';
    for (const p of [[-16, -16], [16, 16], [16, -16], [-16, 16], [0, -22], [0, 22]]) {
      ctx.beginPath();
      ctx.arc(p[0], p[1], 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawBall() {
    const b = state.ball;
    // shadow
    ctx.fillStyle = 'rgba(40, 24, 12, 0.28)';
    ctx.beginPath();
    ctx.ellipse(BALL_X, TABLE_Y + 12, 22, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f2f6ff';
    ctx.beginPath();
    ctx.arc(b.x, b.y, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(150, 170, 200, 0.5)';
    ctx.beginPath();
    ctx.arc(b.x - 6, b.y - 6, 7, 0, Math.PI * 2);
    ctx.fill();
  }

  function loop(now) {
    if (!state.lastNow) state.lastNow = now;
    let dt = (now - state.lastNow) / 1000;
    state.lastNow = now;
    if (dt > 0.05) dt = 0.05;
    update(dt);
    draw();
    requestAnimationFrame(loop);
  }

  function initGameFrame(opts) {
    init(opts.difficulty || 'easy');
  }

  if (typeof window.initGameFrame === 'function') {
    window.initGameFrame({
      title: 'Jacks',
      emoji: '✴️',
      difficulties: [{ key: 'easy', label: 'Easy' }, { key: 'medium', label: 'Medium' }, { key: 'hard', label: 'Hard' }],
      onDifficulty: (key) => newGame(key),
      onReset: () => newGame()
    });
  }

  function pointerPos(e) {
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const y = ((e.clientY - rect.top) / rect.height) * canvas.height;
    return { x, y };
  }
  if (typeof canvas.addEventListener === 'function') {
    canvas.addEventListener('pointerdown', (e) => { const p = pointerPos(e); grabJack(p.x, p.y); });
  }
  if (typeof el('modal-btn').addEventListener === 'function') {
    el('modal-btn').addEventListener('click', () => newGame());
  }
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => newGame('easy'));
    else newGame('easy');
  }

  requestAnimationFrame(loop);

  window.__jk = {
    state, init, newGame, update, draw, startToss, grabJack, settleToss, finish, initGameFrame,
    cfg: DIFFS, W, H, TABLE_Y, BALL_X, MAX_ROUND
  };
})();
