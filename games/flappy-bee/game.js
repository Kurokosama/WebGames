/* Flappy Bee — a sunny one-button flyer with hearts and honey. */
(() => {
  'use strict';

  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');
  const BEST_KEY = 'best-flappy-bee';

  const W = 900;
  const H = 560;
  const GROUND = H - 44;
  const BEE_X = 244;
  const BEE_R = 20;
  const GRAVITY = 1500;
  const FLAP = -430;
  const MAX_FALL = 780;
  const PIPE_W = 82;
  const PIPE_SPACING = 372;

  const DIFFS = {
    easy: { gap: 206, speed: 190, wind: 0.0, mult: 1.0 },
    medium: { gap: 176, speed: 232, wind: 0.35, mult: 1.15 },
    hard: { gap: 150, speed: 274, wind: 0.7, mult: 1.35 }
  };

  const els = {
    pipes: document.getElementById('stat-pipes'),
    honey: document.getElementById('stat-honey'),
    lives: document.getElementById('stat-lives'),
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
    started: false,
    difficulty: 'easy',
    cfg: DIFFS.easy,
    bee: { x: BEE_X, y: H / 2, vy: 0 },
    pipes: [],
    honey: [],
    pipesPassed: 0,
    pipesCleared: 0,
    honeyCollected: 0,
    lives: 3,
    score: 0,
    best: readBest(),
    spawnTimer: 0,
    invuln: 0,
    shake: 0,
    flapPulse: 0,
    wingT: 0,
    msg: '',
    msgColor: '#fff',
    msgTime: 0,
    particles: [],
    clouds: [],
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

  function makeClouds() {
    state.clouds = [];
    for (let i = 0; i < 7; i++) {
      state.clouds.push({ x: Math.random() * W, y: 40 + Math.random() * 180, s: 0.6 + Math.random() * 0.9, v: 10 + Math.random() * 22 });
    }
  }

  function updateHud() {
    els.pipes.textContent = state.pipesCleared;
    els.honey.textContent = state.honeyCollected;
    els.lives.textContent = '❤️'.repeat(Math.max(0, state.lives)) + '🤍'.repeat(Math.max(0, 3 - state.lives));
    els.score.textContent = state.score;
    els.best.textContent = state.best;
  }

  function setMsg(text, color, time = 1.6) {
    state.msg = text;
    state.msgColor = color;
    state.msgTime = time;
  }

  function newGame(difficulty) {
    state.difficulty = difficulty;
    state.cfg = DIFFS[difficulty];
    state.bee = { x: BEE_X, y: H / 2, vy: -260 };
    state.pipes = [];
    state.honey = [];
    state.pipesPassed = 0;
    state.pipesCleared = 0;
    state.honeyCollected = 0;
    state.lives = 3;
    state.score = 0;
    state.started = false;
    state.spawnTimer = 0.9;
    state.invuln = 0;
    state.shake = 0;
    state.flapPulse = 0;
    state.wingT = 0;
    state.particles = [];
    state.msg = '';
    state.msgTime = 0;
    state.status = 'playing';
    makeClouds();
    if (els.hint) els.hint.textContent = 'Tap, click or press Space to start flapping!';
    hideModal();
    setupCanvas();
    updateHud();
    spawnPipe(W - 70);
    startLoop();
  }

  function spawnPipe(x) {
    const gap = state.cfg.gap;
    const center = rand(gap / 2 + 90, GROUND - gap / 2 - 74);
    const hasHoney = Math.random() < 0.45;
    state.pipes.push({ x, center, gap, scored: false, passed: false });
    if (hasHoney) {
      state.honey.push({ x: x + PIPE_W / 2, y: center, taken: false, bob: Math.random() * Math.PI * 2 });
    }
  }

  function flap() {
    if (state.status === 'over' || state.status === 'idle') return;
    if (!state.started) {
      state.started = true;
      setMsg('Tap, tap, tap!', '#ffffff', 1.0);
    }
    state.bee.vy = FLAP;
    state.flapPulse = 1;
    state.wingT += 0.35;
    spark(state.bee.x - 10, state.bee.y + 16, '#ffe08a', 3);
  }

  function spark(x, y, color, count) {
    for (let i = 0; i < count; i++) {
      state.particles.push({
        x, y,
        vx: rand(-60, 60), vy: rand(-90, 20),
        life: rand(0.25, 0.6), max: 0.6, color, size: rand(2, 5)
      });
    }
  }

  function hit(reason) {
    if (state.invuln > 0 || state.status !== 'playing') return;
    state.lives -= 1;
    state.invuln = 1.15;
    state.shake = 10;
    state.bee.vy = -220;
    spark(state.bee.x, state.bee.y, '#ffb3b3', 10);
    setMsg(reason, '#ffd5d5');
    if (state.lives <= 0) {
      finish();
    }
    updateHud();
  }

  function finish() {
    state.status = 'over';
    state.started = false;
    saveBest();
    updateHud();
    const score = state.score;
    let title = '🐝 Good Flutter!';
    let text = 'You flew ' + state.pipesCleared + ' pipes and gathered ' + state.honeyCollected + ' honey jars for ' + score + ' points.';
    if (score >= 2400) {
      title = '🏆 Bee Legend!';
      text = 'Unbelievable flying — ' + score + ' points! The whole hive is buzzing about you.';
      if (typeof burstConfetti === 'function') burstConfetti();
    } else if (score >= 1000) {
      title = '🎉 Busy Bee!';
      text = 'Great run — ' + score + ' points. Keep buzzing for the big score!';
      if (typeof burstConfetti === 'function') burstConfetti();
    } else if (state.pipesCleared === 0) {
      title = '🐝 Keep Trying!';
      text = 'Flap early and aim for the middle of each gap. You will be buzzing in no time!';
    }
    if (els.modalTitle) els.modalTitle.textContent = title;
    if (els.modalText) els.modalText.textContent = text;
    if (typeof showModal === 'function') showModal(title, text, 'Play Again', () => newGame(state.difficulty));
    if (typeof hideModal === 'function') { /* noop */ }
    els.hint.textContent = 'Press Space or tap the canvas to play again.';
  }

  function hideModal() {
    if (typeof window.hideModal === 'function') window.hideModal();
    if (els.modal) els.modal.classList.add('hidden');
  }

  function update(dt) {
    state.wingT += dt * 18;
    state.invuln = Math.max(0, state.invuln - dt);
    state.shake = Math.max(0, state.shake - dt * 26);
    state.flapPulse = Math.max(0, state.flapPulse - dt * 4);
    if (state.msgTime > 0) state.msgTime -= dt;

    for (const c of state.clouds) {
      c.x -= (c.v + state.cfg.wind * 12) * dt;
      if (c.x < -140) { c.x = W + 120; c.y = 40 + Math.random() * 180; }
    }

    if (state.status !== 'playing') return;

    if (!state.started) {
      state.bee.y = H / 2 + Math.sin(performance.now() / 620) * 7;
      state.bee.vy = 0;
      for (const pt of state.particles) {
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.life -= dt;
      }
      state.particles = state.particles.filter((p) => p.life > 0);
      if (els.hint) els.hint.textContent = 'Tap, click or press Space to start flapping!';
      return;
    }

    state.bee.vy = Math.min(MAX_FALL, state.bee.vy + GRAVITY * dt);
    state.bee.y += state.bee.vy * dt;

    if (state.bee.y > GROUND - BEE_R) {
      state.bee.y = GROUND - BEE_R;
      hit('Ouch! Mind the grass!');
    } else if (state.bee.y < BEE_R + 24) {
      state.bee.y = BEE_R + 24;
      hit('Don\'t fly too high!');
    }

    state.spawnTimer -= dt;
    if (state.spawnTimer <= 0) {
      spawnPipe(W + 60);
      state.spawnTimer = (PIPE_SPACING / 100) / (state.cfg.speed / 100) * 0.34 + PIPE_SPACING / state.cfg.speed;
    }

    const speed = state.cfg.speed;
    for (const p of state.pipes) p.x -= speed * dt;
    for (const h of state.honey) h.x -= speed * dt;

    while (state.pipes.length && state.pipes[0].x + PIPE_W < -20) state.pipes.shift();
    state.honey = state.honey.filter((h) => h.x > -30 && !h.taken);

    for (const p of state.pipes) {
      if (!p.scored && p.x + PIPE_W < state.bee.x - BEE_R) {
        p.scored = true;
        p.passed = true;
        state.pipesPassed += 1;
        state.pipesCleared += 1;
        state.score += Math.round(50 * state.cfg.mult);
        updateHud();
      }
      if (state.invuln <= 0 && state.status === 'playing') {
        if (circleRect(state.bee.x, state.bee.y, BEE_R, p.x, 0, PIPE_W, p.center - p.gap / 2) ||
            circleRect(state.bee.x, state.bee.y, BEE_R, p.x, p.center + p.gap / 2, PIPE_W, GROUND - (p.center + p.gap / 2))) {
          hit('Ouch! Mind the stem!');
        }
      }
    }

    for (const h of state.honey) {
      if (h.taken) continue;
      const hb = Math.sin(h.bob + performance.now() / 400) * 4;
      if (Math.hypot(h.x - state.bee.x, h.y + hb - state.bee.y) < BEE_R + 24) {
        h.taken = true;
        state.honeyCollected += 1;
        state.score += Math.round(25 * state.cfg.mult);
        spark(h.x, h.y, '#ffd45e', 12);
        setMsg('🍯 +' + Math.round(25 * state.cfg.mult) + ' honey!', '#ffe6a2');
        updateHud();
      }
    }

    for (const pt of state.particles) {
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += 220 * dt;
      pt.life -= dt;
    }
    state.particles = state.particles.filter((p) => p.life > 0);
  }

  function circleRect(cx, cy, r, rx, ry, rw, rh) {
    const nx = clamp(cx, rx, rx + rw);
    const ny = clamp(cy, ry, ry + rh);
    return (cx - nx) * (cx - nx) + (cy - ny) * (cy - ny) < r * r;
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
    ctx.save();
    if (state.shake > 0) {
      ctx.translate(rand(-state.shake, state.shake), rand(-state.shake, state.shake));
    }
    drawSky();
    drawHills();
    drawClouds();
    drawPipes();
    drawHoney();
    drawGround();
    drawParticles();
    drawBee();
    ctx.restore();
    drawMessage();
  }

  function drawSky() {
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#8fd3f4');
    sky.addColorStop(0.55, '#c9ecf8');
    sky.addColorStop(1, '#fdf0d2');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    ctx.save();
    ctx.globalAlpha = 0.9;
    const sun = ctx.createRadialGradient(730, 96, 12, 730, 96, 90);
    sun.addColorStop(0, 'rgba(255, 243, 178, 1)');
    sun.addColorStop(1, 'rgba(255, 243, 178, 0)');
    ctx.fillStyle = sun;
    ctx.beginPath();
    ctx.arc(730, 96, 90, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff6c9';
    ctx.beginPath();
    ctx.arc(730, 96, 42, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawHills() {
    ctx.save();
    ctx.fillStyle = '#a9dcb0';
    ctx.beginPath();
    ctx.moveTo(0, GROUND);
    ctx.quadraticCurveTo(160, GROUND - 150, 340, GROUND);
    ctx.quadraticCurveTo(540, GROUND - 190, 760, GROUND);
    ctx.quadraticCurveTo(880, GROUND - 96, W, GROUND);
    ctx.lineTo(W, GROUND);
    ctx.lineTo(0, GROUND);
    ctx.fill();
    ctx.restore();
  }

  function drawClouds() {
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    for (const c of state.clouds) {
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.scale(c.s, c.s);
      ctx.beginPath();
      ctx.arc(0, 0, 26, 0, Math.PI * 2);
      ctx.arc(26, 8, 20, 0, Math.PI * 2);
      ctx.arc(-28, 10, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  function drawPipes() {
    for (const p of state.pipes) {
      const topH = p.center - p.gap / 2;
      const botY = p.center + p.gap / 2;
      drawStalk(p.x, 0, PIPE_W, topH, true);
      drawStalk(p.x, botY, PIPE_W, GROUND - botY, false);
    }
  }

  function drawStalk(x, y, w, h, isTop) {
    if (h <= 6) return;
    const grad = ctx.createLinearGradient(x, 0, x + w, 0);
    grad.addColorStop(0, '#4ea463');
    grad.addColorStop(0.5, '#6cc47d');
    grad.addColorStop(1, '#3f8f54');
    ctx.fillStyle = grad;
    roundRect(x, y, w, h, 10);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    roundRect(x + 8, y + 4, 10, h - 8, 5);
    ctx.fill();
    const capY = isTop ? y + h - 34 : y;
    ctx.fillStyle = '#3c8a4f';
    roundRect(x - 8, capY, w + 16, 34, 12);
    ctx.fill();
    ctx.fillStyle = '#2f6f3f';
    roundRect(x - 8, isTop ? capY + 24 : capY + 6, w + 16, 10, 5);
    ctx.fill();
    if (isTop) {
      drawFlower(x + w / 2, y + h - 42, 0.9);
    } else {
      drawFlower(x + w / 2, y + 12, 0.9);
    }
  }

  function drawFlower(x, y, scale) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.fillStyle = '#ff8fa8';
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 12, Math.sin(a) * 12, 9, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#ffd45e';
    ctx.beginPath();
    ctx.arc(0, 0, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawHoney() {
    for (const h of state.honey) {
      if (h.taken) continue;
      const bob = Math.sin(h.bob + performance.now() / 400) * 4;
      ctx.save();
      ctx.translate(h.x, h.y + bob);
      const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, 26);
      glow.addColorStop(0, 'rgba(255, 212, 94, 0.6)');
      glow.addColorStop(1, 'rgba(255, 212, 94, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f3b63b';
      roundRect(-13, -14, 26, 28, 8);
      ctx.fill();
      ctx.fillStyle = '#ffe6a2';
      roundRect(-9, -10, 8, 20, 4);
      ctx.fill();
      ctx.fillStyle = '#b9791c';
      roundRect(-9, -19, 18, 7, 3);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawGround() {
    ctx.fillStyle = '#7cc47c';
    ctx.fillRect(0, GROUND, W, H - GROUND);
    ctx.fillStyle = '#5fa95f';
    ctx.fillRect(0, GROUND, W, 8);
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 2;
    for (let x = 12; x < W; x += 46) {
      ctx.beginPath();
      ctx.moveTo(x, GROUND + 16);
      ctx.lineTo(x + 12, GROUND + 8);
      ctx.stroke();
    }
  }

  function drawBee() {
    if (state.status === 'over') return;
    const b = state.bee;
    const flap = Math.sin(state.wingT * 2.4);
    ctx.save();
    if (state.invuln > 0 && Math.floor(performance.now() / 90) % 2 === 0) ctx.globalAlpha = 0.35;
    ctx.translate(b.x, b.y);
    const angle = clamp(b.vy / 900, -0.5, 0.9);
    ctx.rotate(angle);

    // wings
    ctx.save();
    ctx.globalAlpha = 0.75;
    ctx.fillStyle = '#eaf7ff';
    ctx.beginPath();
    ctx.ellipse(-6, -16 + flap * 5, 15, 9, -0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(10, -14 - flap * 5, 13, 8, 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // body
    const body = ctx.createLinearGradient(-22, 0, 22, 0);
    body.addColorStop(0, '#ffd45e');
    body.addColorStop(1, '#f5a623');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.ellipse(0, 0, 24, 18, 0, 0, Math.PI * 2);
    ctx.fill();

    // stripes
    ctx.fillStyle = '#3a2c12';
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(0, 0, 24, 18, 0, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillRect(-4, -20, 7, 40);
    ctx.fillRect(11, -20, 7, 40);
    ctx.restore();

    // face
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(14, -6, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2a2118';
    ctx.beginPath();
    ctx.arc(15.5, -6, 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#2a2118';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(10, 4, 6, 0.15, Math.PI - 0.4);
    ctx.stroke();

    // stinger
    ctx.fillStyle = '#3a2c12';
    ctx.beginPath();
    ctx.moveTo(-22, 2);
    ctx.lineTo(-30, 6);
    ctx.lineTo(-21, 9);
    ctx.fill();

    // little legs
    ctx.strokeStyle = '#3a2c12';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-6, 17);
    ctx.lineTo(-10, 23);
    ctx.moveTo(2, 18);
    ctx.lineTo(0, 24);
    ctx.stroke();

    ctx.restore();
  }

  function drawParticles() {
    for (const p of state.particles) {
      ctx.save();
      ctx.globalAlpha = clamp(p.life / p.max, 0, 1);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawMessage() {
    if (state.msgTime <= 0 || !state.msg) return;
    const alpha = clamp(state.msgTime / 0.6, 0, 1);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = state.msgColor || '#fff';
    ctx.font = '700 34px Fredoka, sans-serif';
    ctx.textAlign = 'center';
    ctx.shadowColor = 'rgba(20, 34, 20, 0.5)';
    ctx.shadowBlur = 10;
    ctx.fillText(state.msg, W / 2, 72);
    ctx.restore();
  }

  function pointerFlap(ev) {
    if (ev && ev.type === 'keydown') ev.preventDefault();
    if (state.status === 'playing') {
      flap();
    } else if (state.status === 'over') {
      newGame(state.difficulty);
    } else {
      newGame('easy');
    }
  }

  if (canvas) {
    canvas.addEventListener('pointerdown', pointerFlap);
    canvas.addEventListener('click', pointerFlap);
    window.addEventListener('keydown', (ev) => {
      if (ev.code === 'Space' || ev.code === 'ArrowUp' || ev.code === 'KeyW') {
        ev.preventDefault();
        pointerFlap(ev);
      }
    });
  }

  if (els.modalBtn) els.modalBtn.addEventListener('click', () => newGame(state.difficulty));

  if (typeof initGameFrame === 'function') {
    initGameFrame({
      title: 'Flappy Bee',
      emoji: '🐝',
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

  window.__fb = {
    state,
    newGame,
    flap,
    update,
    spawnPipe,
    hit,
    finish,
    draw,
    cfg: DIFFS,
    W,
    H,
    BEE_X,
    BEE_R,
    GRAVITY,
    FLAP,
    PIPE_W,
    PIPE_SPACING,
    GROUND
  };
})();
