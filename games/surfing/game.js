/* ============================================================
   Surfing — ride the endless wave, jump obstacles, grab shells.
   Canvas endless-runner skill game.
   ============================================================ */
(function () {
  'use strict';

  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');

  const W = 900;
  const H = 560;
  const WATER_Y = 392;
  const SURFER_X = 268;
  const GRAVITY = 1900;
  const JUMP_V = 640;
  const BEST_KEY = 'best-surfing';
  const RUN_TIME = 60;
  const PX_PER_M = 46;

  const DIFFS = {
    easy:   { label: 'Easy',   speed: 250, spawn: 1.55, hearts: 3, mult: 1.0  },
    medium: { label: 'Medium', speed: 310, spawn: 1.15, hearts: 3, mult: 1.15 },
    hard:   { label: 'Hard',   speed: 370, spawn: 0.88, hearts: 3, mult: 1.35 }
  };

  const state = {
    status: 'idle',       // idle | playing | over
    difficulty: 'easy',
    cfg: DIFFS.easy,
    score: 0,
    best: 0,
    distance: 0,
    speed: 250,
    shells: 0,
    hearts: 3,
    timeLeft: RUN_TIME,
    waveT: 0,
    jumpY: 0,
    jumpV: 0,
    onGround: true,
    obstacles: [],
    collectibles: [],
    particles: [],
    spawnTimer: 0,
    shellTimer: 0,
    invuln: 0,
    shake: 0,
    msg: '',
    msgColor: '#eafaff',
    msgTime: 0,
    raf: 0
  };

  let els = {};

  const readBest = () => {
    try { return parseInt(localStorage.getItem(BEST_KEY) || '0', 10) || 0; } catch (err) { return 0; }
  };
  const saveBest = () => {
    try { localStorage.setItem(BEST_KEY, String(state.best)); } catch (err) { /* ignore */ }
  };
  const TAU = Math.PI * 2;

  function surfaceY(x) {
    return WATER_Y
      + Math.sin(x * 0.012 + state.waveT * 1.6) * 14
      + Math.sin(x * 0.031 - state.waveT * 2.3) * 6;
  }

  function playerY() {
    return surfaceY(SURFER_X) - 26 - state.jumpY;
  }

  function shellY(c) {
    return surfaceY(c.x) - 8 + Math.sin(c.bob) * 3;
  }

  function setupCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    canvas.style.aspectRatio = W + ' / ' + H;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function cacheEls() {
    els = {
      distance: document.getElementById('stat-distance'),
      shells: document.getElementById('stat-shells'),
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
    if (els.distance) els.distance.textContent = Math.floor(state.distance / PX_PER_M) + 'm';
    if (els.shells) els.shells.textContent = String(state.shells);
    if (els.hearts) els.hearts.textContent = '❤️'.repeat(Math.max(0, state.hearts)) || '💔';
    if (els.time) els.time.textContent = Math.max(0, Math.ceil(state.timeLeft)) + 's';
    if (els.score) els.score.textContent = String(state.score);
    if (els.best) els.best.textContent = String(state.best);
  }

  function setMsg(text, color) {
    state.msg = text;
    state.msgColor = color || '#eafaff';
    state.msgTime = 1.3;
  }

  function splash(x, y, color) {
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * TAU;
      const s = 40 + Math.random() * 150;
      state.particles.push({
        x: x, y: y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 120,
        life: 0.35 + Math.random() * 0.3, max: 0.65, color: color || '#c9f2ff'
      });
    }
  }

  function newGame(difficulty) {
    state.difficulty = difficulty || state.difficulty;
    state.cfg = DIFFS[state.difficulty] || DIFFS.easy;
    state.status = 'playing';
    state.score = 0;
    state.distance = 0;
    state.speed = state.cfg.speed;
    state.shells = 0;
    state.hearts = state.cfg.hearts;
    state.timeLeft = RUN_TIME;
    state.waveT = Math.random() * 10;
    state.jumpY = 0;
    state.jumpV = 0;
    state.onGround = true;
    state.obstacles = [];
    state.collectibles = [];
    state.particles = [];
    state.spawnTimer = 0.9;
    state.shellTimer = 0.4;
    state.invuln = 0;
    state.shake = 0;
    state.best = readBest();
    setMsg('Ride the wave — jump the obstacles!', '#eafaff');
    if (typeof hideModal === 'function') hideModal();
    updateHud();
  }

  function jump() {
    if (state.status !== 'playing' || !state.onGround) return;
    state.jumpV = JUMP_V;
    state.jumpY = 1;
    state.onGround = false;
    splash(SURFER_X - 20, surfaceY(SURFER_X), '#d9f6ff');
  }

  function spawnObstacle(kind, x) {
    const type = kind || ['log', 'buoy', 'fin'][Math.floor(Math.random() * 3)];
    state.obstacles.push({
      type: type,
      x: x === undefined ? W + 60 : x,
      y: WATER_Y - 6 + Math.random() * 8,
      w: type === 'log' ? 84 : type === 'buoy' ? 34 : 46,
      h: type === 'log' ? 26 : type === 'buoy' ? 40 : 30,
      bob: Math.random() * TAU
    });
  }

  function spawnShell(x) {
    state.collectibles.push({
      x: x === undefined ? W + 40 + Math.random() * 120 : x,
      bob: Math.random() * TAU
    });
  }

  function updateScore() {
    const base = Math.floor(state.distance / 100) * 5;
    state.score = Math.round((base + state.shells * 50) * state.cfg.mult);
  }

  function collectShell(c) {
    state.shells += 1;
    splash(c.x, shellY(c), '#ffe9a8');
    setMsg('🐚 Shell! +' + Math.round(50 * state.cfg.mult) + ' points', '#ffe9a8');
    updateScore();
  }

  function hitObstacle(ob) {
    if (state.invuln > 0) return;
    state.hearts -= 1;
    state.invuln = 1.1;
    state.shake = 0.32;
    state.speed = Math.max(state.cfg.speed * 0.7, state.speed - 70);
    splash(SURFER_X + 18, surfaceY(SURFER_X) - 8, '#a9ddff');
    setMsg('Ouch! ' + Math.max(0, state.hearts) + ' lives left', '#ffb0a0');
    state.obstacles.splice(state.obstacles.indexOf(ob), 1);
    updateHud();
    if (state.hearts <= 0) finish();
  }

  function finish() {
    state.status = 'over';
    state.best = Math.max(state.best, state.score);
    saveBest();
    updateHud();
    let title, text;
    if (state.score >= 2500) {
      title = '🏄 Surf Legend!';
      text = state.score + ' points — that wave never saw you coming!';
      if (typeof burstConfetti === 'function') burstConfetti();
    } else if (state.score >= 1000) {
      title = '🎉 Cowabunga!';
      text = state.score + ' points — a legendary ride!';
    } else {
      title = '🏄 Nice Ride!';
      text = state.score + ' points — paddling out for another one?';
    }
    if (typeof showModal === 'function') showModal(title, text, 'Play Again', function () { newGame(state.difficulty); });
  }

  function update(dt) {
    dt = Math.min(dt, 0.05);
    if (state.status !== 'playing') return;
    state.waveT += dt;
    state.timeLeft -= dt;
    state.speed = Math.min(state.cfg.speed + 120, state.cfg.speed + state.distance * 0.0035);
    state.distance += state.speed * dt;
    state.invuln = Math.max(0, state.invuln - dt);
    state.shake = Math.max(0, state.shake - dt);
    if (state.msgTime > 0) state.msgTime = Math.max(0, state.msgTime - dt);
    if (state.timeLeft <= 0) {
      state.timeLeft = 0;
      updateScore();
      finish();
      return;
    }
    // jump physics
    if (!state.onGround) {
      state.jumpY += state.jumpV * dt;
      state.jumpV -= GRAVITY * dt;
      if (state.jumpY <= 0) {
        state.jumpY = 0;
        state.jumpV = 0;
        state.onGround = true;
        splash(SURFER_X, surfaceY(SURFER_X), '#cdefff');
      }
    }
    // spawn obstacles
    state.spawnTimer -= dt;
    if (state.spawnTimer <= 0) {
      spawnObstacle();
      state.spawnTimer = state.cfg.spawn * (0.8 + Math.random() * 0.5);
    }
    // spawn shells
    state.shellTimer -= dt;
    if (state.shellTimer <= 0) {
      spawnShell();
      state.shellTimer = 1.5 + Math.random() * 1.1;
    }
    const py = playerY();
    // move obstacles
    for (let i = state.obstacles.length - 1; i >= 0; i--) {
      const ob = state.obstacles[i];
      ob.x -= (state.speed * 0.92 + 40) * dt;
      ob.bob += dt * 2;
      if (ob.x < -120) { state.obstacles.splice(i, 1); continue; }
      if (Math.abs(ob.x - SURFER_X) < 30 && state.jumpY < 52) hitObstacle(ob);
    }
    // move shells
    for (let i = state.collectibles.length - 1; i >= 0; i--) {
      const c = state.collectibles[i];
      c.x -= (state.speed * 0.92 + 40) * dt;
      c.bob += dt * 3;
      if (c.x < -60) { state.collectibles.splice(i, 1); continue; }
      if (Math.hypot(c.x - SURFER_X, shellY(c) - py) < 38) {
        state.collectibles.splice(i, 1);
        collectShell(c);
      }
    }
    // particles
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 420 * dt;
      p.life -= dt;
      if (p.life <= 0) state.particles.splice(i, 1);
    }
    updateScore();
    updateHud();
  }

  /* ---------------- drawing ---------------- */

  function wavePath() {
    ctx.beginPath();
    ctx.moveTo(0, surfaceY(0));
    for (let x = 12; x <= W + 12; x += 12) ctx.lineTo(x, surfaceY(x));
    ctx.lineTo(W + 12, H);
    ctx.lineTo(0, H);
    ctx.closePath();
  }

  function drawBackground() {
    const sky = ctx.createLinearGradient(0, 0, 0, WATER_Y + 40);
    sky.addColorStop(0, '#ffd7a1');
    sky.addColorStop(0.45, '#ffb27a');
    sky.addColorStop(0.8, '#f78f76');
    sky.addColorStop(1, '#e8756f');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, WATER_Y + 40);
    // sun
    const sun = ctx.createRadialGradient(690, 148, 8, 690, 148, 120);
    sun.addColorStop(0, 'rgba(255, 246, 200, 0.95)');
    sun.addColorStop(0.50, 'rgba(255, 224, 140, 0.45)');
    sun.addColorStop(1, 'rgba(255, 200, 110, 0)');
    ctx.fillStyle = sun;
    ctx.fillRect(560, 20, 270, 260);
    ctx.fillStyle = '#fff3c4';
    ctx.beginPath();
    ctx.arc(690, 148, 34, 0, TAU);
    ctx.fill();
    // clouds
    ctx.fillStyle = 'rgba(255, 246, 238, 0.55)';
    [['x', 140], ['x', 380], ['x', 540], ['x', 780]].forEach(function (pair, i) {
      const cx = pair[1] + Math.sin(state.waveT * 0.2 + i) * 10;
      const cy = 90 + (i % 2) * 38;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 52, 16, 0, 0, TAU);
      ctx.ellipse(cx + 34, cy - 10, 34, 13, 0, 0, TAU);
      ctx.fill();
    });
  }

  function drawSea() {
    // distant sea
    ctx.fillStyle = '#4f8f9e';
    ctx.fillRect(0, WATER_Y - 6, W, H - WATER_Y + 6);
    // wave body
    const g = ctx.createLinearGradient(0, WATER_Y - 20, 0, H);
    g.addColorStop(0, '#3fa3c8');
    g.addColorStop(0.35, '#2d84ad');
    g.addColorStop(1, '#1a5a7c');
    wavePath();
    ctx.fillStyle = g;
    ctx.fill();
    // foam crest
    ctx.beginPath();
    for (let x = 0; x <= W; x += 12) {
      const y = surfaceY(x);
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = 'rgba(233, 251, 255, 0.85)';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.lineWidth = 10;
    ctx.stroke();
  }

  function drawSurfer() {
    const x = SURFER_X;
    const y = playerY();
    // board
    ctx.save();
    ctx.translate(x, y + 14);
    ctx.rotate(-0.12 + Math.sin(state.waveT * 3) * 0.04);
    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    ctx.ellipse(0, 0, 46, 9, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#ef8c3a';
    ctx.beginPath();
    ctx.ellipse(0, 0, 46, 9, 0, Math.PI, TAU);
    ctx.fill();
    ctx.restore();
    // legs + body
    ctx.strokeStyle = '#e8b48a';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(x - 8, y + 10);
    ctx.lineTo(x - 4, y - 2);
    ctx.moveTo(x + 10, y + 10);
    ctx.lineTo(x + 6, y - 2);
    ctx.stroke();
    ctx.fillStyle = '#20b2aa';
    if (typeof ctx.roundRect === 'function') {
      ctx.beginPath();
      ctx.roundRect(x - 13, y - 30, 26, 30, 10);
      ctx.fill();
    } else {
      ctx.fillRect(x - 13, y - 30, 26, 30);
    }
    // head
    ctx.fillStyle = '#f2c39b';
    ctx.beginPath();
    ctx.arc(x, y - 42, 12, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#3b2b20';
    ctx.beginPath();
    ctx.arc(x, y - 48, 12, Math.PI, TAU);
    ctx.fill();
    // arms out for balance
    ctx.strokeStyle = '#f2c39b';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(x - 12, y - 24);
    ctx.lineTo(x - 36, y - 30);
    ctx.moveTo(x + 12, y - 24);
    ctx.lineTo(x + 36, y - 18);
    ctx.stroke();
    // surf wake
    ctx.fillStyle = 'rgba(235, 252, 255, 0.75)';
    ctx.beginPath();
    ctx.ellipse(x - 52, y + 18, 26, 6, 0, 0, TAU);
    ctx.fill();
  }

  function drawObstacles() {
    for (let i = 0; i < state.obstacles.length; i++) {
      const ob = state.obstacles[i];
      const bob = Math.sin(ob.bob) * 3;
      if (ob.type === 'log') {
        ctx.save();
        ctx.translate(ob.x, ob.y + bob);
        ctx.rotate(Math.sin(ob.bob * 0.7) * 0.08);
        ctx.fillStyle = '#8a5a2b';
        if (typeof ctx.roundRect === 'function') {
          ctx.beginPath();
          ctx.roundRect(-42, -13, 84, 26, 13);
          ctx.fill();
        } else {
          ctx.fillRect(-42, -13, 84, 26);
        }
        ctx.fillStyle = '#c98f52';
        ctx.beginPath();
        ctx.ellipse(-42, 0, 10, 13, 0, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = 'rgba(70, 42, 16, 0.6)';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
      } else if (ob.type === 'buoy') {
        ctx.save();
        ctx.translate(ob.x, ob.y + bob);
        ctx.fillStyle = '#e05555';
        ctx.beginPath();
        ctx.arc(0, -14, 13, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#fff4ea';
        ctx.beginPath();
        ctx.arc(0, -14, 7, 0, Math.PI);
        ctx.fill();
        ctx.fillStyle = '#e05555';
        ctx.beginPath();
        ctx.arc(0, 16, 16, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#fff4ea';
        ctx.beginPath();
        ctx.arc(0, 16, 9, 0, TAU);
        ctx.fill();
        ctx.restore();
      } else {
        ctx.save();
        ctx.translate(ob.x, ob.y);
        ctx.fillStyle = '#48607a';
        ctx.beginPath();
        ctx.moveTo(0, -34);
        ctx.lineTo(22, 8);
        ctx.lineTo(-18, 8);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(220, 240, 255, 0.5)';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  function drawCollectibles() {
    for (let i = 0; i < state.collectibles.length; i++) {
      const c = state.collectibles[i];
      ctx.save();
      ctx.translate(c.x, shellY(c));
      ctx.rotate(Math.sin(c.bob * 0.8) * 0.15);
      const glow = ctx.createRadialGradient(0, -2, 4, 0, -2, 30);
      glow.addColorStop(0, 'rgba(255, 236, 180, 0.55)');
      glow.addColorStop(1, 'rgba(255, 236, 180, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, -2, 30, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#ffe3b8';
      ctx.beginPath();
      ctx.arc(0, 0, 16, Math.PI, 0);
      ctx.fill();
      ctx.strokeStyle = '#d9a86e';
      ctx.lineWidth = 2.5;
      for (let k = -1; k <= 1; k++) {
        ctx.beginPath();
        ctx.moveTo(k * 7, 0);
        ctx.lineTo(k * 9, -13);
        ctx.stroke();
      }
      ctx.strokeStyle = '#c98a52';
      ctx.beginPath();
      ctx.arc(0, 0, 16, Math.PI, 0);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawParticles() {
    for (let i = 0; i < state.particles.length; i++) {
      const p = state.particles[i];
      ctx.globalAlpha = Math.max(0, p.life / p.max);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawMessage() {
    if (state.msgTime <= 0) return;
    ctx.globalAlpha = Math.min(1, state.msgTime / 0.4);
    ctx.fillStyle = 'rgba(10, 34, 48, 0.55)';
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
      ctx.translate((Math.random() - 0.5) * 12 * state.shake, (Math.random() - 0.5) * 8 * state.shake);
    }
    drawBackground();
    drawSea();
    drawCollectibles();
    drawObstacles();
    drawSurfer();
    drawParticles();
    ctx.restore();
    drawMessage();
  }

  /* ---------------- loop / input ---------------- */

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
      jump();
    });
    window.addEventListener('keydown', function (ev) {
      if (ev.repeat) return;
      if (ev.code === 'Space' || ev.code === 'ArrowUp' || ev.key === ' ') {
        ev.preventDefault();
        jump();
      }
    });
  }

  function setup() {
    setupCanvas();
    cacheEls();
    bindInput();
    state.best = readBest();
    initGameFrame({
      title: 'Surfing',
      emoji: '🏄',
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

  window.__sf = {
    state: state, newGame: newGame, jump: jump, update: update, finish: finish,
    spawnObstacle: spawnObstacle, spawnShell: spawnShell, hitObstacle: hitObstacle,
    playerY: playerY, shellY: shellY, surfaceY: surfaceY, updateScore: updateScore,
    cfg: DIFFS, WATER_Y: WATER_Y, SURFER_X: SURFER_X, PX_PER_M: PX_PER_M, RUN_TIME: RUN_TIME
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', setup);
  } else {
    setup();
  }
})();
