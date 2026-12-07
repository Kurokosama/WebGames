/* ============================================================
   Knife Hit — throw knives into a spinning log without hitting
   the knives already stuck in it. Canvas arcade skill game.
   ============================================================ */
(function () {
  'use strict';

  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');

  const W = 900;
  const H = 560;
  const LOG = { x: 450, y: 248, r: 96 };
  const THROW_X = 450;
  const THROW_Y = 516;
  const KNIFE_SPEED = 1600;
  const MAX_SEP = 0.20;
  const BEST_KEY = 'best-knife-hit';
  const RUN_TIME = 90;

  const DIFFS = {
    easy:   { label: 'Easy',   spin: 1.5, goal: 7, hearts: 3, mult: 1.0  },
    medium: { label: 'Medium', spin: 2.0, goal: 8, hearts: 3, mult: 1.15 },
    hard:   { label: 'Hard',   spin: 2.6, goal: 9, hearts: 3, mult: 1.35 }
  };

  const state = {
    status: 'idle',        // idle | playing | over
    difficulty: 'easy',
    cfg: DIFFS.easy,
    level: 1,
    goal: 7,
    score: 0,
    best: 0,
    hearts: 3,
    stuck: 0,
    knives: [],            // { a: local angle in log frame }
    flying: null,          // { x, y }
    timeLeft: RUN_TIME,
    log: { angle: 0, speed: 1.5, dir: 1 },
    msg: '',
    msgColor: '#fff2cc',
    msgTime: 0,
    shake: 0,
    particles: [],
    raf: 0,
    lastTs: 0
  };

  let els = {};

  const readBest = () => {
    try { return parseInt(localStorage.getItem(BEST_KEY) || '0', 10) || 0; } catch (err) { return 0; }
  };
  const saveBest = () => {
    try { localStorage.setItem(BEST_KEY, String(state.best)); } catch (err) { /* ignore */ }
  };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const TAU = Math.PI * 2;
  const normalizeAngle = (a) => ((a % TAU) + TAU) % TAU;
  const angDiff = (a, b) => {
    let d = Math.abs(normalizeAngle(a) - normalizeAngle(b));
    if (d > Math.PI) d = TAU - d;
    return d;
  };

  function setupCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    canvas.style.aspectRatio = W + ' / ' + H;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function cacheEls() {
    els = {
      level: document.getElementById('stat-level'),
      stuck: document.getElementById('stat-stuck'),
      hearts: document.getElementById('stat-hearts'),
      time: document.getElementById('stat-time'),
      score: document.getElementById('stat-score'),
      best: document.getElementById('stat-best'),
      hint: document.getElementById('hint'),
      modal: document.getElementById('modal'),
      modalTitle: document.getElementById('modal-title'),
      modalText: document.getElementById('modal-text'),
      modalBtn: document.getElementById('modal-btn'),
      restartBtn: document.getElementById('restart-btn')
    };
  }

  function updateHud() {
    if (els.level) els.level.textContent = String(state.level);
    if (els.stuck) els.stuck.textContent = state.stuck + '/' + state.goal;
    if (els.hearts) els.hearts.textContent = '❤️'.repeat(Math.max(0, state.hearts)) || '💔';
    if (els.time) els.time.textContent = Math.max(0, Math.ceil(state.timeLeft)) + 's';
    if (els.score) els.score.textContent = String(state.score);
    if (els.best) els.best.textContent = String(state.best);
  }

  function setMsg(text, color) {
    state.msg = text;
    state.msgColor = color || '#fff2cc';
    state.msgTime = 1.4;
  }

  function spark(x, y, color) {
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * TAU;
      const s = 60 + Math.random() * 140;
      state.particles.push({
        x: x, y: y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 40,
        life: 0.4 + Math.random() * 0.3, max: 0.7, color: color || '#ffe6a3'
      });
    }
  }

  function newGame(difficulty) {
    state.difficulty = difficulty || state.difficulty;
    state.cfg = DIFFS[state.difficulty] || DIFFS.easy;
    state.status = 'playing';
    state.level = 1;
    state.goal = state.cfg.goal;
    state.score = 0;
    state.hearts = state.cfg.hearts;
    state.stuck = 0;
    state.knives = [];
    state.flying = null;
    state.timeLeft = RUN_TIME;
    state.log = { angle: Math.random() * TAU, speed: state.cfg.spin, dir: Math.random() < 0.5 ? -1 : 1 };
    state.particles = [];
    state.shake = 0;
    state.best = readBest();
    setMsg('Level 1 — stick ' + state.goal + ' knives!', '#fff2cc');
    if (typeof hideModal === 'function') hideModal();
    updateHud();
  }

  function throwKnife() {
    if (state.status !== 'playing' || state.flying) return;
    state.flying = { x: THROW_X, y: THROW_Y };
  }

  function impactAngle() {
    // Knife hits the bottom of the log; world angle points straight down.
    return normalizeAngle(Math.PI / 2 - state.log.angle);
  }

  function landKnife(localAngle) {
    if (state.status !== 'playing') return;
    const hitX = LOG.x;
    const hitY = LOG.y + LOG.r;
    for (let i = 0; i < state.knives.length; i++) {
      if (angDiff(state.knives[i].a, localAngle) < MAX_SEP) {
        state.hearts -= 1;
        state.shake = 0.3;
        spark(hitX, hitY, '#ff9d7e');
        setMsg('Clang! You hit a knife — ' + Math.max(0, state.hearts) + ' lives left', '#ff9d7e');
        updateHud();
        if (state.hearts <= 0) finish();
        return;
      }
    }
    state.knives.push({ a: normalizeAngle(localAngle) });
    state.stuck += 1;
    state.score += Math.round(25 * state.cfg.mult);
    spark(hitX, hitY, '#ffe9a8');
    setMsg('Stuck! +' + Math.round(25 * state.cfg.mult) + ' points', '#b9ffb0');
    if (state.stuck >= state.goal) levelClear();
    updateHud();
  }

  function levelClear() {
    const bonus = Math.round(state.level * 50 * state.cfg.mult);
    state.score += bonus;
    state.level += 1;
    state.goal += 1;
    state.stuck = 0;
    state.knives = [];
    state.log.speed = state.cfg.spin + (state.level - 1) * 0.3;
    setMsg('Level cleared! +' + bonus + ' bonus — the log spins faster! 🎉', '#9fe8ff');
    spark(LOG.x, LOG.y, '#a8f0ff');
    updateHud();
  }

  function finish() {
    state.status = 'over';
    state.flying = null;
    state.best = Math.max(state.best, state.score);
    saveBest();
    updateHud();
    let title, text;
    if (state.score >= 2500) {
      title = '🏆 Knife Master!';
      text = state.score + ' points — the log never stood a chance!';
      if (typeof burstConfetti === 'function') burstConfetti();
    } else if (state.score >= 1000) {
      title = '🎉 Sharp Shooter!';
      text = state.score + ' points — some serious knife skills!';
    } else {
      title = '🔪 Nice Throwing!';
      text = state.score + ' points — come back for a sharper run!';
    }
    if (typeof showModal === 'function') showModal(title, text, 'Play Again', function () { newGame(state.difficulty); });
  }

  function update(dt) {
    dt = Math.min(dt, 0.05);
    if (state.status !== 'playing') return;
    state.log.angle = normalizeAngle(state.log.angle + state.log.speed * dt * state.log.dir);
    state.timeLeft -= dt;
    if (state.timeLeft <= 0) {
      state.timeLeft = 0;
      finish();
      return;
    }
    if (state.msgTime > 0) state.msgTime = Math.max(0, state.msgTime - dt);
    if (state.shake > 0) state.shake = Math.max(0, state.shake - dt);
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 300 * dt;
      p.life -= dt;
      if (p.life <= 0) state.particles.splice(i, 1);
    }
    if (state.flying) {
      state.flying.y -= KNIFE_SPEED * dt;
      if (state.flying.y <= LOG.y + LOG.r) {
        state.flying = null;
        landKnife(impactAngle());
      }
    }
    updateHud();
  }

  /* ---------------- drawing ---------------- */

  function drawBackground() {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#3d2b1d');
    g.addColorStop(0.55, '#2c1e13');
    g.addColorStop(1, '#1d120b');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(255, 220, 170, 0.06)';
    ctx.lineWidth = 2;
    for (let x = -H; x < W; x += 56) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + H, H);
      ctx.stroke();
    }
    const glow = ctx.createRadialGradient(LOG.x, LOG.y, 40, LOG.x, LOG.y, 330);
    glow.addColorStop(0, 'rgba(255, 205, 130, 0.18)');
    glow.addColorStop(1, 'rgba(255, 205, 130, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);
  }

  function drawKnife(x, y, angle, scale, stuck) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(scale || 1, scale || 1);
    // handle
    ctx.fillStyle = stuck ? '#8a5a2b' : '#a9713a';
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(6, -7, 44, 14, 5) : ctx.rect(6, -7, 44, 14);
    ctx.fill();
    ctx.stroke();
    // blade
    ctx.fillStyle = '#dfe7ee';
    ctx.beginPath();
    ctx.moveTo(6, -9);
    ctx.lineTo(-34, -4);
    ctx.lineTo(-42, 0);
    ctx.lineTo(-34, 4);
    ctx.lineTo(6, 9);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(90,110,125,0.7)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }

  function drawLog() {
    ctx.save();
    ctx.translate(LOG.x, LOG.y);
    ctx.rotate(state.log.angle);
    // body
    const wood = ctx.createRadialGradient(-20, -24, 12, 0, 0, LOG.r);
    wood.addColorStop(0, '#d9a86e');
    wood.addColorStop(0.7, '#b0803f');
    wood.addColorStop(1, '#7d5628');
    ctx.fillStyle = wood;
    ctx.beginPath();
    ctx.arc(0, 0, LOG.r, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(70, 44, 18, 0.7)';
    ctx.lineWidth = 6;
    ctx.stroke();
    // rings
    ctx.strokeStyle = 'rgba(110, 72, 30, 0.45)';
    for (let r = 20; r < LOG.r - 12; r += 18) {
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, TAU);
      ctx.lineWidth = r % 36 === 20 ? 2.4 : 1.4;
      ctx.stroke();
    }
    // bullseye
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#e05f4a' : '#fff3dc';
      ctx.beginPath();
      ctx.arc(0, 0, 30 - i * 9, 0, TAU);
      ctx.fill();
    }
    // stuck knives
    for (let i = 0; i < state.knives.length; i++) {
      ctx.save();
      ctx.rotate(state.knives[i].a);
      drawKnife(LOG.r + 4, 0, 0, 1, true);
      ctx.restore();
    }
    ctx.restore();
  }

  function drawFlying() {
    if (!state.flying) return;
    drawKnife(state.flying.x - 6, state.flying.y + 4, -Math.PI / 2, 1.15, false);
  }

  function drawLaunchHint() {
    if (state.status !== 'playing' || state.flying) return;
    const pulse = 0.55 + Math.sin(performance.now() / 260) * 0.2;
    ctx.save();
    ctx.globalAlpha = Math.max(0.15, pulse);
    ctx.strokeStyle = '#ffe6a3';
    ctx.lineWidth = 3;
    ctx.setLineDash([10, 8]);
    ctx.beginPath();
    ctx.moveTo(THROW_X - 70, THROW_Y + 20);
    ctx.lineTo(THROW_X + 70, THROW_Y + 20);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = Math.min(1, pulse + 0.3);
    drawKnife(THROW_X - 6, THROW_Y, -Math.PI / 2, 1.05, false);
    ctx.restore();
  }

  function drawParticles() {
    for (let i = 0; i < state.particles.length; i++) {
      const p = state.particles[i];
      ctx.globalAlpha = Math.max(0, p.life / p.max);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
    }
    ctx.globalAlpha = 1;
  }

  function drawMessage() {
    if (state.msgTime <= 0) return;
    ctx.globalAlpha = Math.min(1, state.msgTime / 0.4);
    ctx.fillStyle = 'rgba(20, 12, 6, 0.55)';
    ctx.fillRect(0, 18, W, 44);
    ctx.fillStyle = state.msgColor;
    ctx.font = '800 22px "Baloo 2", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(state.msg, W / 2, 48);
    ctx.globalAlpha = 1;
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    if (state.shake > 0) {
      ctx.translate((Math.random() - 0.5) * 10 * state.shake, (Math.random() - 0.5) * 10 * state.shake);
    }
    drawBackground();
    drawLog();
    drawLaunchHint();
    drawFlying();
    drawParticles();
    ctx.restore();
    drawMessage();
  }

  /* ---------------- loop ---------------- */

  let lastTs = 0;
  function loop(ts) {
    if (!lastTs) lastTs = ts;
    let dt = (ts - lastTs) / 1000;
    lastTs = ts;
    if (dt > 0.1) dt = 0.1;
    update(dt);
    draw();
    state.raf = requestAnimationFrame(loop);
  }

  function bindInput() {
    canvas.addEventListener('pointerdown', function (ev) {
      if (ev && ev.preventDefault) ev.preventDefault();
      throwKnife();
    });
    window.addEventListener('keydown', function (ev) {
      if (ev.repeat) return;
      if (ev.code === 'Space' || ev.code === 'ArrowUp' || ev.key === ' ') {
        ev.preventDefault();
        throwKnife();
      }
    });
  }

  function setup() {
    setupCanvas();
    cacheEls();
    bindInput();
    state.best = readBest();
    initGameFrame({
      title: 'Knife Hit',
      emoji: '🔪',
      difficulties: [
        { value: 'easy', label: 'Easy' },
        { value: 'medium', label: 'Medium' },
        { value: 'hard', label: 'Hard' }
      ],
      defaultDifficulty: 'easy',
      onDifficulty: newGame,
      onRestart: function () { newGame(state.difficulty); }
    });
    if (els.modalBtn) els.modalBtn.addEventListener('click', function () { newGame(state.difficulty); });
    newGame('easy');
    lastTs = 0;
    state.raf = requestAnimationFrame(loop);
  }

  window.__kh = {
    state: state, newGame: newGame, throwKnife: throwKnife, landKnife: landKnife,
    levelClear: levelClear, update: update, finish: finish,
    impactAngle: impactAngle, normalizeAngle: normalizeAngle, angDiff: angDiff,
    cfg: DIFFS, LOG: LOG, MAX_SEP: MAX_SEP, THROW_X: THROW_X, THROW_Y: THROW_Y, RUN_TIME: RUN_TIME
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', setup);
  } else {
    setup();
  }
})();
