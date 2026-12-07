/* Dodgeball — dodge the incoming balls, throw back, clear the waves */
(function () {
  'use strict';

  const W = 900;
  const H = 560;
  const BEST_KEY = 'best-dodgeball';
  const TOP_Y = 128;
  const PLAYER_Y = 462;
  const PLAYER_R = 26;
  const BOT_R = 30;
  const BOT_XS = [220, 450, 680];

  const DIFFS = {
    easy:   { time: 60, throwInterval: 1.55, ballSpeed: 215, dodge: 0.10, mult: 1.0,  lives: 3 },
    medium: { time: 60, throwInterval: 1.15, ballSpeed: 255, dodge: 0.20, mult: 1.2,  lives: 3 },
    hard:   { time: 60, throwInterval: 0.85, ballSpeed: 300, dodge: 0.30, mult: 1.5,  lives: 3 }
  };

  const canvas = document.getElementById('game-canvas');
  const ctx = canvas ? canvas.getContext('2d') : null;
  const els = {};

  const state = {
    status: 'idle',
    difficulty: 'easy',
    cfg: DIFFS.easy,
    timeLeft: 60,
    lives: 3,
    wave: 1,
    score: 0,
    best: 0,
    playerX: W / 2,
    targetX: W / 2,
    bots: [],
    enemyBalls: [],
    playerBalls: [],
    particles: [],
    floats: [],
    throwTimer: 1.2,
    throwCooldown: 0,
    waveTimer: -1,
    shake: 0,
    msg: '',
    msgColor: '#fff',
    msgTime: 0,
    raf: 0,
    lastTs: 0
  };

  function $(id) { return document.getElementById(id); }
  function cacheEls() {
    els.time = $('stat-time');
    els.lives = $('stat-lives');
    els.wave = $('stat-wave');
    els.score = $('stat-score');
    els.best = $('stat-best');
    els.hint = $('hint');
    els.modal = $('modal');
  }

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function round(v) { return Math.round(v); }
  function rand(min, max) { return min + Math.random() * (max - min); }

  function readBest() {
    try { return Number(localStorage.getItem(BEST_KEY)) || 0; } catch (e) { return 0; }
  }
  function saveBest() {
    try { localStorage.setItem(BEST_KEY, String(state.best)); } catch (e) { /* ignore */ }
  }

  function setMsg(text, color, seconds) {
    state.msg = text;
    state.msgColor = color || '#fff';
    state.msgTime = seconds || 1.0;
  }

  function burst(x, y, color, n) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2);
      const s = rand(60, 260);
      state.particles.push({ x: x, y: y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 60, life: rand(0.35, 0.7), color: color, r: rand(2, 5) });
    }
  }

  function addFloat(x, y, text, color) {
    state.floats.push({ x: x, y: y, text: text, color: color || '#fff', life: 0.9 });
  }

  function spawnBots() {
    state.bots = [];
    for (let i = 0; i < BOT_XS.length; i++) {
      state.bots.push({
        x: BOT_XS[i],
        y: TOP_Y,
        baseX: BOT_XS[i],
        bob: i * 1.7,
        alive: true,
        flash: 0,
        dodgeCd: 0,
        hitBy: -1
      });
    }
  }

  function newGame(difficulty) {
    state.difficulty = difficulty || 'easy';
    state.cfg = DIFFS[state.difficulty] || DIFFS.easy;
    const c = state.cfg;
    state.status = 'playing';
    state.timeLeft = c.time;
    state.lives = c.lives;
    state.wave = 1;
    state.score = 0;
    state.best = readBest();
    state.playerX = W / 2;
    state.targetX = W / 2;
    state.enemyBalls = [];
    state.playerBalls = [];
    state.particles = [];
    state.floats = [];
    state.throwTimer = 1.1;
    state.throwCooldown = 0;
    state.waveTimer = -1;
    state.shake = 0;
    state.msg = '';
    state.msgTime = 0;
    spawnBots();
    if (typeof hideModal === 'function') hideModal();
    else if (els.modal) els.modal.classList.add('hidden');
    syncStats();
    startLoop();
  }

  function syncStats() {
    if (els.time) els.time.textContent = String(Math.max(0, Math.ceil(state.timeLeft)));
    if (els.lives) els.lives.textContent = String(state.lives);
    if (els.wave) els.wave.textContent = String(state.wave);
    if (els.score) els.score.textContent = String(state.score);
    if (els.best) els.best.textContent = String(state.best);
  }

  function setTarget(x) {
    state.targetX = clamp(x, PLAYER_R + 20, W - PLAYER_R - 20);
  }

  function steerBy(dx) {
    setTarget(state.targetX + dx);
  }

  // A player throw aims at the nearest living bot and arrives in about 0.42s.
  function throwBall() {
    if (state.status !== 'playing' || state.throwCooldown > 0) return null;
    const alive = state.bots.filter((b) => b.alive);
    if (!alive.length) return null;
    let best = alive[0];
    let bestD = Infinity;
    for (let i = 0; i < alive.length; i++) {
      const d = Math.abs(alive[i].x - state.playerX);
      if (d < bestD) { bestD = d; best = alive[i]; }
    }
    const t = 0.42;
    const ball = {
      x: state.playerX,
      y: PLAYER_Y - PLAYER_R - 8,
      vx: (best.x - state.playerX) / t,
      vy: (best.y - (PLAYER_Y - PLAYER_R - 8)) / t,
      r: 11,
      dead: false
    };
    state.playerBalls.push(ball);
    state.throwCooldown = 0.3;
    return ball;
  }

  function spawnEnemyBall() {
    const alive = state.bots.filter((b) => b.alive);
    if (!alive.length) return null;
    const bot = alive[Math.floor(Math.random() * alive.length)];
    const sx = bot.x;
    const sy = bot.y + 26;
    const dx = state.playerX - sx + rand(-38, 38);
    const dy = PLAYER_Y - sy;
    const len = Math.sqrt(dx * dx + dy * dy) || 1;
    const speed = state.cfg.ballSpeed;
    const ball = { x: sx, y: sy, vx: (dx / len) * speed, vy: (dy / len) * speed, r: 12, dead: false };
    state.enemyBalls.push(ball);
    return ball;
  }

  function update(dt) {
    if (state.status !== 'playing') return;
    const c = state.cfg;
    state.timeLeft = Math.max(0, state.timeLeft - dt);
    state.throwCooldown = Math.max(0, state.throwCooldown - dt);
    if (state.msgTime > 0) state.msgTime = Math.max(0, state.msgTime - dt);
    state.shake = Math.max(0, state.shake - dt * 4);

    // Player slides towards the target x.
    const dx = state.targetX - state.playerX;
    const step = 430 * dt;
    if (Math.abs(dx) <= step) state.playerX = state.targetX;
    else state.playerX += Math.sign(dx) * step;
    state.playerX = clamp(state.playerX, PLAYER_R + 20, W - PLAYER_R - 20);

    // Bots bob and drift a little.
    for (let i = 0; i < state.bots.length; i++) {
      const b = state.bots[i];
      if (!b.alive) continue;
      b.bob += dt * 2.2;
      b.x = b.baseX + Math.sin(b.bob) * 26;
      b.flash = Math.max(0, b.flash - dt * 3);
      b.dodgeCd = Math.max(0, b.dodgeCd - dt);
    }

    // Enemy throw timer.
    if (state.waveTimer < 0) {
      state.throwTimer -= dt;
      if (state.throwTimer <= 0) {
        spawnEnemyBall();
        state.throwTimer = c.throwInterval * rand(0.78, 1.2);
      }
    }

    // Enemy balls move and may hit the player.
    for (let i = state.enemyBalls.length - 1; i >= 0; i--) {
      const ball = state.enemyBalls[i];
      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;
      if (ball.dead) { state.enemyBalls.splice(i, 1); continue; }
      if (ball.y > H + 40 || ball.x < -60 || ball.x > W + 60) { state.enemyBalls.splice(i, 1); continue; }
      const d = Math.hypot(ball.x - state.playerX, ball.y - PLAYER_Y);
      if (d < PLAYER_R + ball.r - 4) {
        ball.dead = true;
        state.lives -= 1;
        state.shake = 1;
        burst(ball.x, ball.y, '#ff6b6b', 18);
        addFloat(state.playerX, PLAYER_Y - 40, 'OUCH!', '#ff8f8f');
        if (state.lives <= 0) { finish('out'); return; }
      }
    }

    // Player balls fly towards the bots.
    for (let i = state.playerBalls.length - 1; i >= 0; i--) {
      const ball = state.playerBalls[i];
      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;
      if (ball.dead || ball.y < -50) { state.playerBalls.splice(i, 1); continue; }
      for (let j = 0; j < state.bots.length; j++) {
        const b = state.bots[j];
        if (!b.alive) continue;
        // Bots sometimes sidestep an incoming ball.
        if (b.dodgeCd <= 0 && Math.abs(ball.x - b.x) < 70 && Math.abs(ball.y - b.y) < 110) {
          b.dodgeCd = 0.9;
          if (Math.random() < c.dodge) {
            b.baseX = clamp(b.baseX + (Math.random() < 0.5 ? -68 : 68), 130, W - 130);
          }
        }
        const d = Math.hypot(ball.x - b.x, ball.y - b.y);
        if (d < BOT_R + ball.r) {
          ball.dead = true;
          b.alive = false;
          b.flash = 1;
          burst(b.x, b.y, '#ffb3c1', 20);
          state.score += round(150 * c.mult);
          addFloat(b.x, b.y - 18, '+' + round(150 * c.mult), '#7ef0b0');
          setMsg('Knockout!', '#7ef0b0', 0.8);
          break;
        }
      }
      if (ball.dead) state.playerBalls.splice(i, 1);
    }

    // Wave clear detection.
    const aliveCount = state.bots.filter((b) => b.alive).length;
    if (aliveCount === 0 && state.waveTimer < 0) {
      state.waveTimer = 1.25;
      setMsg('Wave clear! +bonus', '#7ef0b0', 1.2);
    }
    if (state.waveTimer >= 0) {
      state.waveTimer -= dt;
      if (state.waveTimer <= 0) {
        state.waveTimer = -1;
        state.wave += 1;
        state.score += round(100 * state.wave * c.mult);
        state.throwTimer = 1.1;
        spawnBots();
        setMsg('Wave ' + state.wave + '!', '#ffd93b', 1.0);
      }
    }

    // Particles and floating text.
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.vy += 320 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) state.particles.splice(i, 1);
    }
    for (let i = state.floats.length - 1; i >= 0; i--) {
      state.floats[i].y -= 34 * dt;
      state.floats[i].life -= dt;
      if (state.floats[i].life <= 0) state.floats.splice(i, 1);
    }

    if (state.timeLeft <= 0) finish('time');
    syncStats();
  }

  function finish(reason) {
    if (state.status === 'over') return;
    state.status = 'over';
    if (state.score > state.best) {
      state.best = state.score;
      saveBest();
    }
    let title = '🥎 Nice Dodging!';
    if (state.score >= 2400) title = '🏆 Dodgeball Legend!';
    else if (state.score >= 1200) title = '🎉 Baller!';
    const text = (reason === 'out' ? 'Your team was knocked out. ' : 'Time is up! ') +
      'You survived ' + state.wave + ' wave' + (state.wave === 1 ? '' : 's') + ' and scored ' + state.score + ' (best ' + state.best + ').';
    if (typeof showModal === 'function') showModal(title, text, 'Play Again', function () { init(state.difficulty); });
    else if (els.modal) {
      els.modal.classList.remove('hidden');
      const mt = $('modal-title');
      const mx = $('modal-text');
      if (mt) mt.textContent = title;
      if (mx) mx.textContent = text;
    }
    syncStats();
  }

  function drawBackground() {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#213a63');
    g.addColorStop(0.5, '#1a2c4d');
    g.addColorStop(1, '#22375c');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // Court lines.
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, 280);
    ctx.lineTo(W, 280);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.beginPath();
    ctx.arc(W / 2, 280, 72, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(W / 2, 280, 6, 0, Math.PI * 2);
    ctx.stroke();

    // Team zones.
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 2;
    ctx.strokeRect(40, 40, W - 80, 480);
    ctx.strokeRect(40, 40, W - 80, 200);
    ctx.strokeRect(40, 320, W - 80, 200);
  }

  function drawBots() {
    for (let i = 0; i < state.bots.length; i++) {
      const b = state.bots[i];
      if (!b.alive) continue;
      const bobY = Math.sin(b.bob * 2) * 4;
      ctx.save();
      ctx.translate(b.x, b.y + bobY);
      const flash = b.flash > 0 ? 1 : 0;
      ctx.fillStyle = flash ? '#ffd93b' : '#e05656';
      ctx.beginPath();
      ctx.arc(0, 0, BOT_R, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath();
      ctx.arc(-10, -6, 7, 0, Math.PI * 2);
      ctx.arc(10, -6, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#20304a';
      ctx.beginPath();
      ctx.arc(-10, -6, 3.4, 0, Math.PI * 2);
      ctx.arc(10, -6, 3.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#20304a';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-9, 12);
      ctx.lineTo(9, 8);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawPlayer() {
    const f = state.shake > 0 ? Math.sin(state.shake * 50) * 6 * state.shake : 0;
    ctx.save();
    ctx.translate(state.playerX + f, PLAYER_Y);
    ctx.fillStyle = '#3d7bf7';
    ctx.beginPath();
    ctx.arc(0, 0, PLAYER_R, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    ctx.arc(-10, -7, 7, 0, Math.PI * 2);
    ctx.arc(10, -7, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#16223a';
    ctx.beginPath();
    ctx.arc(-10, -7, 3.6, 0, Math.PI * 2);
    ctx.arc(10, -7, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#16223a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 8, 8, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
    // Arms.
    ctx.strokeStyle = '#3d7bf7';
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-24, -6);
    ctx.lineTo(-38, 14);
    ctx.moveTo(24, -6);
    ctx.lineTo(38, 14);
    ctx.stroke();
    ctx.restore();
  }

  function drawBalls() {
    for (let i = 0; i < state.enemyBalls.length; i++) {
      const b = state.enemyBalls[i];
      ctx.fillStyle = '#ff8a3d';
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.5)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r - 4, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (let i = 0; i < state.playerBalls.length; i++) {
      const b = state.playerBalls[i];
      ctx.fillStyle = '#7ee8a2';
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r - 4, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  function drawParticles() {
    for (let i = 0; i < state.particles.length; i++) {
      const p = state.particles[i];
      ctx.globalAlpha = Math.max(0, p.life * 1.6);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.textAlign = 'center';
    for (let i = 0; i < state.floats.length; i++) {
      const f = state.floats[i];
      ctx.globalAlpha = Math.max(0, f.life * 1.4);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;
  }

  function drawMessage() {
    if (state.msgTime <= 0 || !state.msg) return;
    ctx.save();
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.textAlign = 'center';
    const w = ctx.measureText(state.msg).width + 48;
    ctx.fillStyle = 'rgba(10, 20, 36, 0.8)';
    ctx.beginPath();
    ctx.roundRect(W / 2 - w / 2, 18, w, 46, 14);
    ctx.fill();
    ctx.fillStyle = state.msgColor;
    ctx.fillText(state.msg, W / 2, 50);
    ctx.restore();
  }

  function draw() {
    if (!ctx) return;
    drawBackground();
    drawBots();
    drawBalls();
    drawPlayer();
    drawParticles();
    drawMessage();
    if (state.status === 'over') {
      ctx.save();
      ctx.globalAlpha = 0.4;
      ctx.fillStyle = '#0b1526';
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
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

  function pointerX(ev) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = W / Math.max(rect.width, 1);
    return (ev.clientX - rect.left) * scaleX;
  }

  function setupInput() {
    if (!canvas) return;
    canvas.addEventListener('pointermove', function (ev) {
      if (state.status !== 'playing') return;
      setTarget(pointerX(ev));
    });
    canvas.addEventListener('pointerdown', function (ev) {
      if (state.status !== 'playing') return;
      setTarget(pointerX(ev));
      throwBall();
      ev.preventDefault();
    });
    window.addEventListener('keydown', function (ev) {
      if (ev.key === 'ArrowLeft' || ev.key === 'a' || ev.key === 'A') { steerBy(-60); ev.preventDefault(); }
      else if (ev.key === 'ArrowRight' || ev.key === 'd' || ev.key === 'D') { steerBy(60); ev.preventDefault(); }
      else if (ev.key === ' ' || ev.key === 'Enter') { if (state.status === 'playing') { throwBall(); ev.preventDefault(); } }
    });
  }

  function init(difficulty) {
    cacheEls();
    state.difficulty = difficulty || 'easy';
    newGame(state.difficulty);
    setupInput();
  }

  if (typeof initGameFrame === 'function') {
    initGameFrame({
      title: 'Dodgeball',
      emoji: '🥎',
      difficulties: [
        { value: 'easy', label: 'Easy' },
        { value: 'medium', label: 'Medium' },
        { value: 'hard', label: 'Hard' }
      ],
      defaultDifficulty: 'easy',
      onDifficulty: function (diff) { init(diff); },
      onRestart: function () { init(state.difficulty); }
    });
  }

  window.__db = {
    state: state,
    init: init,
    newGame: newGame,
    update: update,
    draw: draw,
    setTarget: setTarget,
    steerBy: steerBy,
    throwBall: throwBall,
    spawnEnemyBall: spawnEnemyBall,
    spawnBots: spawnBots,
    finish: finish,
    cfg: DIFFS,
    W: W,
    H: H,
    PLAYER_Y: PLAYER_Y,
    BOT_R: BOT_R
  };

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', function () { init('easy'); });
    } else {
      init('easy');
    }
  }
})();
