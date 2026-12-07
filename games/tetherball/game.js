'use strict';

/* Tetherball — hit the orbitting ball as it passes and wrap the rope for points. */
(function () {
  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');
  const W = 900;
  const H = 560;

  const BEST_KEY = 'best-tetherball';
  const CX = 450;
  const CY = 286;
  const POLE_R = 16;
  const ORBIT_R = 138;
  const PLAYER_ANGLE = Math.PI / 2; // bottom of the circle
  const BOT_ANGLE = -Math.PI / 2; // top of the circle
  const WRAP_PER_HIT = 1 / 3;
  const WIN_POINTS = 5;

  const DIFFS = {
    easy: { omega: 2.0, reach: 0.38, mult: 1.0 },
    medium: { omega: 2.4, reach: 0.32, mult: 1.2 },
    hard: { omega: 2.8, reach: 0.26, mult: 1.5 }
  };

  const state = {
    status: 'playing',
    difficulty: 'easy',
    cfg: DIFFS.easy,
    ballAngle: -Math.PI / 2,
    omega: DIFFS.easy.omega,
    wrap: 0,
    hits: 0,
    you: 0,
    bot: 0,
    passes: 0,
    misses: 0,
    inZone: false,
    passActive: false,
    passHit: false,
    flash: 0,
    shake: 0,
    msg: '',
    msgColor: '#fff',
    msgTime: 0,
    floats: [],
    particles: [],
    best: 0
  };

  let best = 0;
  try { best = parseInt(localStorage.getItem(BEST_KEY), 10) || 0; } catch (err) { best = 0; }
  state.best = best;

  const rand = (lo, hi) => lo + Math.random() * (hi - lo);
  function el(id) { return document.getElementById(id); }

  function setMsg(text, color, hold) {
    state.msg = text;
    state.msgColor = color || '#fff';
    state.msgTime = hold || 1.3;
  }

  function hideModal() {
    const m = el('modal');
    if (m) m.classList.add('hidden');
  }

  function showModal(title, text, btn, cb) {
    const m = el('modal');
    if (typeof window.showModal === 'function') { window.showModal(title, text, btn, cb); return; }
    if (!m) return;
    if (el('modal-title')) el('modal-title').textContent = title;
    if (el('modal-text')) el('modal-text').textContent = text;
    m.classList.remove('hidden');
  }

  function angDiff(a, b) {
    let d = a - b;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return d;
  }

  function score() {
    return Math.round((state.you * 100 + (state.you >= WIN_POINTS ? 200 : 0)) * state.cfg.mult);
  }

  function sync() {
    if (el('stat-you')) el('stat-you').textContent = state.you;
    if (el('stat-bot')) el('stat-bot').textContent = state.bot;
    if (el('stat-wrap')) el('stat-wrap').textContent = Math.round(state.wrap * 100) + '%';
    if (el('stat-best')) el('stat-best').textContent = Math.max(state.best, score());
  }

  function init(difficulty) {
    state.difficulty = difficulty || state.difficulty || 'easy';
    state.cfg = DIFFS[state.difficulty] || DIFFS.easy;
    state.status = 'playing';
    state.ballAngle = -Math.PI / 2;
    state.omega = state.cfg.omega;
    state.wrap = 0;
    state.hits = 0;
    state.you = 0;
    state.bot = 0;
    state.passes = 0;
    state.misses = 0;
    state.inZone = false;
    state.passActive = false;
    state.passHit = false;
    state.flash = 0;
    state.shake = 0;
    state.msg = '';
    state.msgTime = 0;
    state.floats.length = 0;
    state.particles.length = 0;
    state.best = best;
    hideModal();
    sync();
  }

  function newGame(difficulty) {
    init(difficulty);
    setMsg('Time your hits as the ball reaches you!', '#ffe8b3', 2.0);
  }

  function youScore() {
    state.you += 1;
    state.wrap = 0;
    state.hits = 0;
    state.omega = state.cfg.omega * 1.12;
    state.flash = 0.4;
    for (let i = 0; i < 18; i += 1) {
      state.particles.push({
        x: CX, y: CY,
        vx: rand(-260, 260), vy: rand(-260, 220),
        life: rand(0.3, 0.8),
        color: '#7ee1ff'
      });
    }
    state.floats.push({ x: CX, y: CY - 70, text: 'WRAP! +1', color: '#7ee1ff', life: 1.2 });
    setMsg('WRAP! You score!', '#7ee1ff', 1.4);
    if (state.you >= WIN_POINTS) finish(true);
    sync();
  }

  function botScore() {
    state.bot += 1;
    state.misses += 1;
    state.wrap = 0;
    state.hits = 0;
    state.omega = state.cfg.omega;
    state.shake = 1;
    setMsg('Missed! Bot scores.', '#ffb0a0', 1.4);
    if (state.bot >= WIN_POINTS) finish(false);
    sync();
  }

  function hit() {
    if (state.status !== 'playing') return;
    if (!state.inZone || state.passHit) return;
    state.passHit = true;
    state.hits += 1;
    state.wrap = Math.min(1, state.wrap + WRAP_PER_HIT);
    state.omega = Math.min(4.4, state.omega * 1.06);
    state.flash = 0.25;
    for (let i = 0; i < 8; i += 1) {
      state.particles.push({
        x: CX + Math.cos(PLAYER_ANGLE) * ORBIT_R,
        y: CY + Math.sin(PLAYER_ANGLE) * ORBIT_R,
        vx: rand(-140, 140), vy: rand(-160, -30),
        life: rand(0.25, 0.55), color: '#ffd166'
      });
    }
    state.floats.push({
      x: CX + rand(-40, 40),
      y: CY + 40,
      text: 'HIT ' + state.hits + '/3',
      color: '#ffd166',
      life: 0.8
    });
    setMsg('Clean hit! ' + state.hits + '/3', '#ffe8b3', 0.8);
    if (state.wrap >= 1 - 1e-6) youScore();
    sync();
  }

  function finish(won) {
    if (state.status === 'over') return;
    state.status = 'over';
    const total = score();
    state.score = total;
    if (total > best) {
      best = total;
      try { localStorage.setItem(BEST_KEY, String(best)); } catch (err) { /* ignore */ }
    }
    state.best = best;
    let title;
    if (won) title = '🏆 Tether Champion!';
    else if (state.you >= 3) title = '🎉 Great Rally!';
    else title = '🪀 Nice Swings!';
    showModal(title, 'You ' + state.you + ' — ' + state.bot + ' Bot · match score ' + total + '.', 'Play Again', () => newGame());
    sync();
  }

  function update(dt) {
    if (state.status !== 'playing') return;
    state.ballAngle += state.omega * dt;
    const d = angDiff(state.ballAngle, PLAYER_ANGLE);
    const inZone = Math.abs(d) <= state.cfg.reach;
    if (inZone && !state.inZone) {
      state.passActive = true;
      state.passHit = false;
      state.passes += 1;
    } else if (!inZone && state.inZone && state.passActive) {
      state.passActive = false;
      if (!state.passHit) botScore();
    }
    state.inZone = inZone;
    state.msgTime = Math.max(0, state.msgTime - dt);
    state.flash = Math.max(0, state.flash - dt);
    state.shake = Math.max(0, state.shake - dt * 2.2);
    for (let i = state.particles.length - 1; i >= 0; i -= 1) {
      const p = state.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 260 * dt;
      p.life -= dt;
      if (p.life <= 0) state.particles.splice(i, 1);
    }
    for (let i = state.floats.length - 1; i >= 0; i -= 1) {
      const f = state.floats[i];
      f.y -= 50 * dt;
      f.life -= dt;
      if (f.life <= 0) state.floats.splice(i, 1);
    }
  }

  function paddle(x, y, angle, color, label) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(-46, -12, 92, 24, 12);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.35)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = color;
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, x, y + 42);
    ctx.textAlign = 'left';
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);

    // Playground grass + sandy court.
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#26465e');
    bg.addColorStop(1, '#10202e');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    const shakeX = state.shake > 0 ? rand(-7, 7) * state.shake : 0;
    ctx.save();
    ctx.translate(shakeX, 0);

    // Court ring.
    ctx.fillStyle = 'rgba(255, 231, 178, .1)';
    ctx.beginPath();
    ctx.arc(CX, CY, ORBIT_R + 90, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 231, 178, .4)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(CX, CY, ORBIT_R + 90, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([10, 12]);
    ctx.strokeStyle = 'rgba(255,255,255,.14)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(CX, CY, ORBIT_R, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Player zone highlight at the bottom.
    const zonePulse = state.inZone ? 0.5 : 0.22;
    ctx.fillStyle = 'rgba(126, 225, 255, ' + zonePulse + ')';
    ctx.beginPath();
    ctx.arc(CX, CY, ORBIT_R + 30, PLAYER_ANGLE - state.cfg.reach, PLAYER_ANGLE + state.cfg.reach);
    ctx.arc(CX, CY, ORBIT_R - 24, PLAYER_ANGLE + state.cfg.reach, PLAYER_ANGLE - state.cfg.reach, true);
    ctx.closePath();
    ctx.fill();

    // Pole.
    ctx.fillStyle = '#9aa7b8';
    ctx.beginPath();
    ctx.arc(CX, CY, POLE_R, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#cfd8e6';
    ctx.beginPath();
    ctx.arc(CX - 4, CY - 4, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#7c8899';
    ctx.beginPath();
    ctx.ellipse(CX, CY + 30, 10, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Wrap progress ring around the pole.
    if (state.wrap > 0) {
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.arc(CX, CY, POLE_R + 12, -Math.PI / 2, -Math.PI / 2 + state.wrap * Math.PI * 2);
      ctx.stroke();
    }

    // Rope + ball.
    const bx = CX + Math.cos(state.ballAngle) * ORBIT_R;
    const by = CY + Math.sin(state.ballAngle) * ORBIT_R;
    ctx.strokeStyle = 'rgba(255,255,255,.75)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(CX, CY);
    ctx.lineTo(bx, by);
    ctx.stroke();
    ctx.fillStyle = state.flash > 0 ? '#ffe8b3' : '#ff6b6b';
    ctx.beginPath();
    ctx.arc(bx, by, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.5)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(bx - 4, by - 4, 5, 0, Math.PI * 2);
    ctx.stroke();

    // Paddles.
    paddle(CX, CY + ORBIT_R + 6, 0, '#5ab0ff', 'YOU');
    paddle(CX, CY - ORBIT_R - 6, 0, '#ff8f8f', 'BOT');

    // Points dots.
    for (let i = 0; i < WIN_POINTS; i += 1) {
      ctx.fillStyle = i < state.you ? '#7ee1ff' : 'rgba(255,255,255,.16)';
      ctx.beginPath();
      ctx.arc(62 + i * 30, 60, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = i < state.bot ? '#ff8f8f' : 'rgba(255,255,255,.16)';
      ctx.beginPath();
      ctx.arc(W - 62 - i * 30, 60, 9, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,255,255,.8)';
    ctx.font = 'bold 14px system-ui, sans-serif';
    ctx.fillText('YOU', 40, 88);
    ctx.textAlign = 'right';
    ctx.fillText('BOT', W - 40, 88);
    ctx.textAlign = 'left';

    // Message.
    if (state.msgTime > 0) {
      ctx.fillStyle = 'rgba(10, 18, 28, .72)';
      ctx.beginPath();
      ctx.roundRect(CX - 230, 150, 460, 44, 22);
      ctx.fill();
      ctx.fillStyle = state.msgColor;
      ctx.font = 'bold 20px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(state.msg, CX, 179);
      ctx.textAlign = 'left';
    }

    // Particles.
    for (const p of state.particles) {
      ctx.globalAlpha = Math.max(0, p.life * 2);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Floats.
    for (const f of state.floats) {
      ctx.globalAlpha = Math.max(0, f.life);
      ctx.fillStyle = f.color;
      ctx.font = 'bold 26px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;

    ctx.restore();

    if (state.status === 'over') {
      ctx.fillStyle = 'rgba(8, 14, 22, .55)';
      ctx.fillRect(0, 0, W, H);
    }
  }

  function pointerPos(e) {
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const y = ((e.clientY - rect.top) / rect.height) * canvas.height;
    return { x, y };
  }

  if (typeof canvas.addEventListener === 'function') {
    canvas.addEventListener('pointerdown', () => hit());
  }
  if (typeof window.addEventListener === 'function') {
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space' || e.key === ' ' || e.key === 'Enter') { e.preventDefault(); hit(); }
    });
  }
  if (typeof el('modal-btn').addEventListener === 'function') {
    el('modal-btn').addEventListener('click', () => newGame());
  }

  function initGameFrame(opts) {
    init(opts.difficulty || 'easy');
    if (opts.title) {
      const h = el('game-title');
      if (h) h.textContent = opts.emoji + ' ' + opts.title;
    }
  }

  if (typeof window.initGameFrame === 'function') {
    window.initGameFrame({
      title: 'Tetherball',
      emoji: '🪀',
      difficulties: [{ key: 'easy', label: 'Easy' }, { key: 'medium', label: 'Medium' }, { key: 'hard', label: 'Hard' }],
      onDifficulty: (key) => newGame(key),
      onReset: () => newGame()
    });
  } else if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => newGame('easy'));
    else newGame('easy');
  }

  let lastNow = 0;
  function loop(now) {
    const dt = lastNow ? Math.min(0.05, (now - lastNow) / 1000) : 0.016;
    lastNow = now;
    update(dt);
    draw();
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  window.__tb = {
    state, init, newGame, update, draw, hit, finish, initGameFrame,
    cfg: DIFFS, W, H, CX, CY, PLAYER_ANGLE, BOT_ANGLE, WIN_POINTS, WRAP_PER_HIT, angDiff
  };
})();
