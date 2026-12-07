/* ============================================================
   Marbles — knock the glass marbles out of the ring!
   Canvas physics: slingshot the pearl shooter, clear the ring.
   ============================================================ */
(function () {
  'use strict';

  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');

  const W = 900;
  const H = 560;
  const CX = 450;
  const CY = 290;
  const RING_R = 195;
  const WALL = 26; // ring wall thickness (visual)
  const SHOT_R = 15;
  const MARBLE_R = 13;
  const FRICTION = 2.25;
  const REST = 0.62;
  const START = { x: CX, y: 505 };
  const BEST_KEY = 'best-marbles';

  const COLORS = ['#5aa9ff', '#ff6b8b', '#ffd166', '#8b6dff', '#4ecdc4', '#ff9f43', '#e85d75', '#59c98a'];

  const DIFFS = {
    easy:   { label: 'Easy',   shots: 8, marbles: 9,  gold: 1, mult: 1.0,  bot: 0 },
    medium: { label: 'Medium', shots: 8, marbles: 11, gold: 1, mult: 1.15, bot: 0 },
    hard:   { label: 'Hard',   shots: 7, marbles: 13, gold: 2, mult: 1.35, bot: 0 }
  };

  const readBest = () => parseInt(localStorage.getItem(BEST_KEY) || '0', 10) || 0;
  const saveBest = (v) => { if (v > readBest()) localStorage.setItem(BEST_KEY, String(v)); };

  let $statScore, $statShots, $statMarbles, $statWave, $statBest, $hint;
  let rafId = 0;
  let lastTs = 0;
  let msgTimer = null;

  const state = {
    difficulty: 'easy',
    cfg: DIFFS.easy,
    status: 'aim',           // aim | rolling | over
    score: 0,
    best: 0,
    shotsLeft: 8,
    wave: 1,
    marbles: [],
    shooter: { x: START.x, y: START.y, vx: 0, vy: 0, r: SHOT_R, alive: true },
    particles: [],
    dragging: false,
    dragStart: null,
    dragNow: null,
    settleTimer: 0,
    msg: '',
    msgColor: '#fff8e6',
    lastLaunchPower: 0,
    totalCollected: 0
  };

  function setupDom() {
    $statScore = document.getElementById('stat-score');
    $statShots = document.getElementById('stat-shots');
    $statMarbles = document.getElementById('stat-marbles');
    $statWave = document.getElementById('stat-wave');
    $statBest = document.getElementById('stat-best');
    $hint = document.getElementById('hint');
  }

  function updateHud() {
    if ($statScore) $statScore.textContent = String(state.score);
    if ($statShots) $statShots.textContent = String(Math.max(0, state.shotsLeft));
    if ($statMarbles) $statMarbles.textContent = String(state.marbles.length);
    if ($statWave) $statWave.textContent = String(state.wave);
    if ($statBest) $statBest.textContent = String(state.best);
  }

  function msg(text, color) {
    state.msg = text;
    state.msgColor = color || '#fff8e6';
    if (msgTimer) clearTimeout(msgTimer);
    msgTimer = setTimeout(() => { state.msg = ''; }, 1600);
  }

  function spawnWave() {
    const count = state.cfg.marbles + (state.wave - 1) * 2;
    const list = [];
    let guard = 0;
    while (list.length < count && guard++ < 600) {
      const a = Math.random() * Math.PI * 2;
      const rr = Math.sqrt(Math.random()) * (RING_R - MARBLE_R - 34);
      const x = CX + Math.cos(a) * rr;
      const y = CY + Math.sin(a) * rr;
      if (list.some((m) => Math.hypot(m.x - x, m.y - y) < MARBLE_R * 2.4)) continue;
      list.push({
        x, y, vx: 0, vy: 0, r: MARBLE_R,
        color: COLORS[list.length % COLORS.length],
        gold: list.length < state.cfg.gold,
        alive: true
      });
    }
    state.marbles = list;
  }

  function resetShooter() {
    state.shooter = { x: START.x, y: START.y, vx: 0, vy: 0, r: SHOT_R, alive: true };
  }

  function newGame() {
    state.score = 0;
    state.best = readBest();
    state.status = 'aim';
    state.wave = 1;
    state.shotsLeft = state.cfg.shots;
    state.totalCollected = 0;
    state.dragging = false;
    state.dragStart = null;
    state.dragNow = null;
    state.settleTimer = 0;
    state.particles = [];
    state.msg = '';
    spawnWave();
    resetShooter();
    updateHud();
    hideModal();
    if ($hint) $hint.textContent = 'Flick the pearl shooter — clear every marble to earn the wave bonus!';
  }

  /* ---------- physics ---------- */
  const speedOf = (b) => Math.hypot(b.vx, b.vy);

  function physicsStep(b, dt) {
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    const damp = Math.exp(-FRICTION * dt);
    b.vx *= damp;
    b.vy *= damp;
    if (Math.abs(b.vx) < 2) b.vx = 0;
    if (Math.abs(b.vy) < 2) b.vy = 0;
  }

  function collide(a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const minD = a.r + b.r;
    const d = Math.hypot(dx, dy) || 0.001;
    if (d >= minD) return;
    const nx = dx / d;
    const ny = dy / d;
    const overlap = minD - d;
    const ma = a.r > SHOT_R ? 3 : 1;
    const mb = b.r > SHOT_R ? 3 : 1;
    const total = ma + mb;
    a.x -= nx * overlap * (mb / total);
    a.y -= ny * overlap * (mb / total);
    b.x += nx * overlap * (ma / total);
    b.y += ny * overlap * (ma / total);
    const rvx = b.vx - a.vx;
    const rvy = b.vy - a.vy;
    const vn = rvx * nx + rvy * ny;
    if (vn > 0) return;
    const imp = -(1 + REST) * vn / (1 / ma + 1 / mb);
    a.vx -= imp * nx / ma;
    a.vy -= imp * ny / ma;
    b.vx += imp * nx / mb;
    b.vy += imp * ny / mb;
  }

  function collectMarble(m) {
    m.alive = false;
    const gain = m.gold ? 250 : 100;
    state.score += gain;
    state.totalCollected += 1;
    state.particles.push({ x: m.x, y: m.y, vx: 0, vy: 0, life: 0.5, r: m.r, color: m.gold ? '#ffd700' : m.color, grow: true });
    for (let i = 0; i < (m.gold ? 16 : 10); i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 60 + Math.random() * 170;
      state.particles.push({
        x: m.x, y: m.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life: 0.45 + Math.random() * 0.35, r: 1.5 + Math.random() * 2.5,
        color: m.gold ? '#ffe07a' : m.color, grow: false
      });
    }
    msg(m.gold ? '✨ Golden marble +250!' : '+' + gain + ' marble!', m.gold ? '#ffd700' : '#b6f0ff');
    updateHud();
  }

  function checkRingOut() {
    state.marbles = state.marbles.filter((m) => {
      if (!m.alive) return false;
      const d = Math.hypot(m.x - CX, m.y - CY);
      if (d > RING_R + m.r * 0.6) {
        collectMarble(m);
        return false;
      }
      return true;
    });
  }

  function flick(vx, vy) {
    if (state.status !== 'aim') return false;
    const sp = Math.hypot(vx, vy);
    if (sp < 90) return false;
    state.shotsLeft -= 1;
    state.status = 'rolling';
    state.settleTimer = 0;
    state.shooter.vx = vx;
    state.shooter.vy = vy;
    state.lastLaunchPower = sp;
    return true;
  }

  function updateParticles(dt) {
    for (const p of state.particles) {
      p.life -= dt;
      if (!p.grow) {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 0.96;
        p.vy *= 0.96;
      }
    }
    state.particles = state.particles.filter((p) => p.life > 0);
  }

  function allBodies() {
    return [state.shooter].concat(state.marbles.map((m) => m));
  }

  function settle() {
    state.settleTimer = 0;
    checkRingOut();
    if (state.shotsLeft <= 0) {
      finish();
      return;
    }
    if (state.marbles.length === 0) {
      state.score += 300;
      state.wave += 1;
      spawnWave();
      resetShooter();
      state.status = 'aim';
      msg('🌟 Wave cleared! +300 bonus', '#a8ffcb');
      updateHud();
      return;
    }
    resetShooter();
    state.status = 'aim';
    updateHud();
  }

  function finish() {
    state.status = 'over';
    state.score = Math.round(state.score * state.cfg.mult);
    saveBest(state.score);
    state.best = Math.max(state.best, state.score);
    if (state.score >= 2600) {
      showModal('🏆 Marble Master!', `${state.score} points — the ring is spotless!`, 'Play Again');
    } else if (state.score >= 1400) {
      showModal('🎉 Great Flicking!', `${state.score} points — those marbles went flying!`, 'Play Again');
    } else {
      showModal('🔮 Nice Try!', `${state.score} points — line up another shot!`, 'Play Again');
    }
    if (state.score >= 800) burstConfetti();
    updateHud();
  }

  function update(dt) {
    dt = Math.min(dt, 0.05);
    updateParticles(dt);
    if (state.status !== 'rolling') return;

    physicsStep(state.shooter, dt);
    for (const m of state.marbles) physicsStep(m, dt);
    const bodies = allBodies();
    for (let i = 0; i < bodies.length; i++) {
      for (let j = i + 1; j < bodies.length; j++) collide(bodies[i], bodies[j]);
    }
    checkRingOut();

    const maxSpeed = bodies.reduce((mx, b) => Math.max(mx, speedOf(b)), 0);
    if (maxSpeed < 8) {
      state.settleTimer += dt;
      if (state.settleTimer > 0.28) settle();
    } else {
      state.settleTimer = 0;
    }
  }

  /* ---------- input ---------- */
  function pointerPos(e) {
    const r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) * (W / r.width), y: (e.clientY - r.top) * (H / r.height) };
  }

  function onDown(e) {
    if (state.status !== 'aim') return;
    const p = pointerPos(e);
    state.dragging = true;
    state.dragStart = p;
    state.dragNow = p;
    if (canvas.setPointerCapture) { try { canvas.setPointerCapture(e.pointerId); } catch (err) {} }
    e.preventDefault();
  }

  function onMove(e) {
    if (!state.dragging) return;
    state.dragNow = pointerPos(e);
    e.preventDefault();
  }

  function onUp(e) {
    if (!state.dragging) return;
    state.dragging = false;
    const up = pointerPos(e);
    const start = state.dragStart;
    state.dragStart = null;
    state.dragNow = null;
    if (!start) return;
    const pullX = start.x - up.x;
    const pullY = start.y - up.y;
    const pull = Math.hypot(pullX, pullY);
    if (pull < 18) {
      // simple tap: shoot from the shooter toward the tapped point
      flick((up.x - state.shooter.x) * 4.2, (up.y - state.shooter.y) * 4.2);
    } else {
      const k = Math.min(9, 2600 / Math.max(60, pull));
      flick(pullX * k, pullY * k);
    }
    e.preventDefault();
  }

  function onKey(e) {
    if (e.code === 'Space' || e.code === 'ArrowUp') {
      e.preventDefault();
      if (state.status === 'aim') flick((CX - state.shooter.x) * 6, (CY - state.shooter.y) * 6);
    }
  }

  /* ---------- drawing ---------- */
  const roundRect = (x, y, w, h, r) => {
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
    else {
      ctx.moveTo(x, y); ctx.lineTo(x + w, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + r);
      ctx.lineTo(x + w, y + h - r);
      ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      ctx.lineTo(x + r, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - r);
      ctx.lineTo(x, y + r);
      ctx.quadraticCurveTo(x, y, x + r, y);
    }
    ctx.closePath();
  };

  function drawBackground() {
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#5b4130');
    bg.addColorStop(1, '#33231a');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // wooden planks
    ctx.strokeStyle = 'rgba(0,0,0,0.14)';
    ctx.lineWidth = 2;
    for (let x = 0; x < W; x += 90) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x - 30, H); ctx.stroke();
    }
    for (let y = 60; y < H; y += 100) {
      ctx.strokeStyle = 'rgba(255,255,255,0.035)';
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y + 24); ctx.stroke();
    }

    // ring pad
    ctx.save();
    ctx.beginPath();
    ctx.arc(CX, CY, RING_R + WALL + 10, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.34)';
    ctx.fill();
    ctx.restore();
  }

  function drawRing() {
    // bevel ring
    ctx.save();
    ctx.beginPath();
    ctx.arc(CX, CY, RING_R + WALL, 0, Math.PI * 2);
    const g = ctx.createRadialGradient(CX - 40, CY - 60, 30, CX, CY, RING_R + WALL);
    g.addColorStop(0, '#7a5c42');
    g.addColorStop(1, '#4c3727');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();

    // play area
    const pad = ctx.createRadialGradient(CX - 60, CY - 90, 40, CX, CY, RING_R);
    pad.addColorStop(0, '#2d5c4a');
    pad.addColorStop(1, '#18392d');
    ctx.beginPath();
    ctx.arc(CX, CY, RING_R, 0, Math.PI * 2);
    ctx.fillStyle = pad;
    ctx.fill();

    ctx.strokeStyle = 'rgba(255,255,255,0.13)';
    ctx.lineWidth = 2;
    for (let i = 1; i <= 3; i++) {
      ctx.beginPath();
      ctx.arc(CX, CY, 52 * i, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.setLineDash([10, 12]);
    ctx.beginPath();
    ctx.arc(CX, CY, RING_R - 12, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,225,150,0.22)';
    ctx.stroke();
    ctx.setLineDash([]);

    // launch marker
    ctx.beginPath();
    ctx.arc(START.x, START.y, SHOT_R + 11, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 6]);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  function drawMarble(m) {
    const col = m.gold ? '#ffcf3f' : m.color;
    const g = ctx.createRadialGradient(m.x - m.r * 0.38, m.y - m.r * 0.45, 1, m.x, m.y, m.r);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.28, col);
    g.addColorStop(1, m.gold ? '#a8752a' : 'rgba(8,20,20,0.78)');
    ctx.beginPath();
    ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.25)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // swirl
    ctx.beginPath();
    ctx.arc(m.x, m.y, m.r * 0.55, 0.6, 2.6);
    ctx.strokeStyle = m.gold ? 'rgba(120,70,0,0.55)' : 'rgba(255,255,255,0.55)';
    ctx.lineWidth = m.gold ? 2.4 : 1.6;
    ctx.stroke();
    if (m.gold) {
      ctx.fillStyle = '#fff4b0';
      ctx.font = '700 10px "Baloo 2", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('★', m.x, m.y + 0.5);
    }
  }

  function drawShooter() {
    const s = state.shooter;
    if (!s.alive) return;
    ctx.beginPath();
    ctx.arc(s.x + 2, s.y + 4, s.r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fill();
    const g = ctx.createRadialGradient(s.x - s.r * 0.4, s.y - s.r * 0.5, 1, s.x, s.y, s.r);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.6, '#eaf7ff');
    g.addColorStop(1, '#9fc2d6');
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = 'rgba(30,60,80,0.35)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(s.x - 3, s.y - 4, s.r * 0.42, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,170,220,0.8)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(s.x + 2, s.y + 3, s.r * 0.3, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(140,220,255,0.7)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }

  function drawAim() {
    if (!state.dragging || !state.dragStart || !state.dragNow) return;
    const start = state.dragStart;
    const now = state.dragNow;
    ctx.save();
    ctx.setLineDash([8, 8]);
    ctx.strokeStyle = 'rgba(255,232,150,0.85)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    ctx.lineTo(now.x, now.y);
    ctx.stroke();
    ctx.setLineDash([]);
    // aim direction from shooter to opposite of pull
    const dx = start.x - now.x;
    const dy = start.y - now.y;
    const len = Math.hypot(dx, dy);
    if (len > 6) {
      const ux = dx / len;
      const uy = dy / len;
      ctx.strokeStyle = 'rgba(255,255,255,0.65)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(state.shooter.x + ux * (SHOT_R + 6), state.shooter.y + uy * (SHOT_R + 6));
      ctx.lineTo(state.shooter.x + ux * 200, state.shooter.y + uy * 200);
      ctx.stroke();
    }
    // power bar
    const power = Math.min(1, len / 240);
    const bw = 180;
    const bx = W / 2 - bw / 2;
    const by = H - 26;
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    roundRect(bx, by, bw, 12, 6);
    ctx.fill();
    const grad = ctx.createLinearGradient(bx, 0, bx + bw, 0);
    grad.addColorStop(0, '#8be8c9');
    grad.addColorStop(1, '#ff9f43');
    ctx.fillStyle = grad;
    roundRect(bx, by, Math.max(12, bw * power), 12, 6);
    ctx.fill();
    ctx.restore();
  }

  function drawParticles() {
    for (const p of state.particles) {
      ctx.globalAlpha = Math.max(0, p.life / 0.6);
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.grow ? p.r * (1 + (0.5 - p.life) * 2) : lerpR(p.r), 0, Math.PI * 2);
      ctx.fillStyle = p.color;
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  function lerpR(r) { return Math.max(0.5, r); }

  function drawHud() {
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(255,248,230,0.92)';
    ctx.font = '700 20px "Baloo 2", sans-serif';
    ctx.fillText('Score ' + state.score, 26, 30);
    ctx.font = '600 15px "Baloo 2", sans-serif';
    ctx.fillStyle = 'rgba(255,248,230,0.65)';
    ctx.fillText('Shots ' + Math.max(0, state.shotsLeft) + '  ·  Wave ' + state.wave, 26, 56);

    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(255,248,230,0.65)';
    ctx.font = '600 15px "Baloo 2", sans-serif';
    ctx.fillText('Pull back to flick', W - 26, 32);
    ctx.textAlign = 'center';
  }

  function drawMessage() {
    if (!state.msg) return;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = '800 28px "Baloo 2", sans-serif';
    ctx.fillStyle = 'rgba(20,16,12,0.55)';
    const w = ctx.measureText(state.msg).width + 46;
    roundRect(W / 2 - w / 2, 84, w, 48, 24);
    ctx.fill();
    ctx.fillStyle = state.msgColor;
    ctx.fillText(state.msg, W / 2, 108);
    ctx.restore();
  }

  function draw() {
    drawBackground();
    drawRing();
    for (const m of state.marbles) drawMarble(m);
    drawShooter();
    drawAim();
    drawParticles();
    drawHud();
    drawMessage();
  }

  /* ---------- loop ---------- */
  function loop(ts) {
    if (!lastTs) lastTs = ts;
    const dt = (ts - lastTs) / 1000;
    lastTs = ts;
    update(dt);
    draw();
    rafId = requestAnimationFrame(loop);
  }

  function setupCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    canvas.style.aspectRatio = W + ' / ' + H;
  }

  function init(difficulty) {
    state.difficulty = DIFFS[difficulty] ? difficulty : 'easy';
    state.cfg = DIFFS[state.difficulty];
    state.best = readBest();
    newGame();
    lastTs = 0;
    if (!rafId) rafId = requestAnimationFrame(loop);
  }

  /* ---------- wire up ---------- */
  setupDom();
  setupCanvas();
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  document.addEventListener('keydown', onKey);

  initGameFrame({
    title: 'Marbles',
    emoji: '🔮',
    difficulties: [
      { value: 'easy', label: 'Easy' },
      { value: 'medium', label: 'Medium' },
      { value: 'hard', label: 'Hard' }
    ],
    defaultDifficulty: 'easy',
    onDifficulty: init,
    onRestart: () => init(state.difficulty)
  });

  const modalBtn = document.getElementById('modal-btn');
  if (modalBtn) modalBtn.addEventListener('click', () => init(state.difficulty));

  window.__mb = {
    state, init, newGame, spawnWave, flick, update, settle, finish, checkRingOut,
    collectMarble, resetShooter, spawnWaveTest: spawnWave, cfg: DIFFS,
    W, H, CX, CY, RING_R, START, BEST_KEY
  };

  init('easy');
})();
