/* Snowboard Slalom — carve through every flag gate before time runs out */
(function () {
  'use strict';

  const W = 900;
  const H = 560;
  const BEST_KEY = 'best-snowboard-slalom';
  const LANES = { left: 96, right: 804 };
  const PLAYER_Y = 430;
  const TOTAL = 800; // meters in the course
  const SCROLL_PX = 4.0; // pixels per meter
  const STEER_SPEED = 380; // pixels per second
  const RUN_TIME = 60;

  const DIFFS = {
    easy: { gates: 10, gap: 210, runTime: 62, speed: 22, accel: 1.6, mult: 1.0 },
    medium: { gates: 14, gap: 176, runTime: 57, speed: 25, accel: 1.9, mult: 1.15 },
    hard: { gates: 18, gap: 148, runTime: 52, speed: 28, accel: 2.2, mult: 1.35 }
  };

  const state = {
    status: 'idle',
    difficulty: 'easy',
    cfg: DIFFS.easy,
    distance: 0,
    speed: 0,
    timeLeft: RUN_TIME,
    gates: [],
    gatesPassed: 0,
    gatesMissed: 0,
    score: 0,
    best: 0,
    playerX: W / 2,
    targetX: W / 2,
    tilt: 0,
    steerVel: 0,
    keys: {},
    particles: [],
    flakes: [],
    trees: [],
    msg: '',
    msgColor: '#ffffff',
    msgTime: 0,
    finishTimer: 0,
    shake: 0,
    lastTs: 0,
    raf: 0,
    lastHudDist: -1,
    lastHudTime: -1
  };

  let canvas = null;
  let ctx = null;
  const els = {};
  const reducedMotion = (function () {
    try { return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches; }
    catch (e) { return false; }
  })();

  function $(id) { return document.getElementById(id); }
  function cacheEls() {
    els.distance = $('stat-distance');
    els.gates = $('stat-gates');
    els.time = $('stat-time');
    els.score = $('stat-score');
    els.best = $('stat-best');
    els.hint = $('hint');
    els.modal = $('modal');
    els.modalTitle = $('modal-title');
    els.modalText = $('modal-text');
    els.modalBtn = $('modal-btn');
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

  function setupCanvas() {
    canvas = $('game-canvas');
    if (!canvas) return;
    ctx = canvas.getContext('2d');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function setMsg(text, color, seconds) {
    state.msg = text;
    state.msgColor = color || '#fff';
    state.msgTime = seconds || 1.2;
  }

  function makeCourse(cfg) {
    const gates = [];
    const spacing = (cfg.gates > 0) ? (TOTAL / (cfg.gates + 1)) : 0;
    for (let i = 0; i < cfg.gates; i++) {
      gates.push({
        z: spacing * (i + 1),
        x: rand(cfg.gap / 2 + 90, W - cfg.gap / 2 - 90),
        gap: cfg.gap,
        passed: false,
        missed: false,
        bonus: false
      });
    }
    gates.push({ z: TOTAL, finish: true });
    return gates;
  }

  function makeScenery() {
    state.flakes = [];
    for (let i = 0; i < 46; i++) {
      state.flakes.push({ x: rand(0, W), y: rand(0, H), r: rand(1.4, 3.4), s: rand(28, 70) });
    }
    state.trees = [];
    for (let i = 0; i < 12; i++) {
      state.trees.push({ x: rand(20, W - 20), y: rand(-H, H), side: Math.random() < 0.5 ? -1 : 1, scale: rand(0.7, 1.3) });
    }
  }

  function spawnSpray() {
    if (reducedMotion) return;
    for (let i = 0; i < 2; i++) {
      state.particles.push({
        x: state.playerX + rand(-12, 12),
        y: PLAYER_Y + 22,
        vx: rand(-50, 50) - state.steerVel * 0.3,
        vy: rand(20, 90),
        life: rand(0.25, 0.6),
        size: rand(2, 4.5)
      });
    }
  }

  function newGame(difficulty) {
    state.difficulty = difficulty || state.difficulty;
    const cfg = DIFFS[state.difficulty];
    state.cfg = cfg;
    state.status = 'riding';
    state.distance = 0;
    state.speed = cfg.speed;
    state.timeLeft = cfg.runTime;
    state.gates = makeCourse(cfg);
    state.gatesPassed = 0;
    state.gatesMissed = 0;
    state.score = 0;
    state.playerX = W / 2;
    state.targetX = W / 2;
    state.tilt = 0;
    state.steerVel = 0;
    state.particles = [];
    state.shake = 0;
    state.finishTimer = 0;
    state.lastHudDist = -1;
    state.lastHudTime = -1;
    makeScenery();
    setMsg('Go! Thread the gates!', '#ffffff', 1.4);
    if (els.hint) els.hint.textContent = 'Steer with the pointer, arrow keys or A/D — thread every gate before the clock runs out!';
    hideModal();
    updateHud();
    startLoop();
  }

  function hideModal() {
    if (typeof window.hideModal === 'function') window.hideModal();
    if (els.modal) els.modal.classList.add('hidden');
  }

  function updateHud() {
    if (!els.distance) return;
    const total = state.cfg ? state.cfg.gates : 0;
    els.distance.textContent = Math.max(0, Math.min(TOTAL, round(state.distance))) + 'm';
    els.gates.textContent = state.gatesPassed + '/' + total;
    els.time.textContent = Math.max(0, state.timeLeft).toFixed(1) + 's';
    els.score.textContent = String(state.score);
    els.best.textContent = String(Math.max(state.best, state.score));
  }

  function steerTo(x) {
    state.targetX = clamp(x, LANES.left, LANES.right);
  }

  function steerBy(dx) {
    state.targetX = clamp(state.targetX + dx, LANES.left, LANES.right);
  }

  function passGate(g) {
    g.passed = true;
    state.gatesPassed += 1;
    const bonus = round(100 * state.cfg.mult);
    state.score += bonus;
    setMsg('Gate ' + state.gatesPassed + ' — +' + bonus, '#d6ffd6', 0.9);
    updateHud();
  }

  function missGate(g) {
    g.missed = true;
    state.gatesMissed += 1;
    state.timeLeft = Math.max(0, state.timeLeft - 1.5);
    state.shake = 0.35;
    setMsg('Missed a gate — 1.5s penalty!', '#ffd0d0', 1.1);
    updateHud();
  }

  function finish() {
    state.status = 'over';
    const total = state.cfg.gates;
    const clean = state.gatesMissed === 0 ? 350 : 0;
    const elapsed = Math.max(0, state.cfg.runTime - state.timeLeft);
    const timeBonus = Math.max(0, round(state.cfg.runTime * 26 - elapsed * 26));
    state.score = Math.max(0, round(state.gatesPassed * 110 + timeBonus + clean) * state.cfg.mult);
    state.best = Math.max(state.best, state.score);
    saveBest();
    updateHud();
    const score = state.score;
    let title = '🏂 Nice Run!';
    let text = 'You scored ' + score + ' points with ' + state.gatesPassed + '/' + total + ' gates.';
    if (score >= 4200) {
      title = '🏆 Slalom Champion!';
      text = 'What a run — ' + score + ' points and ' + state.gatesPassed + '/' + total + ' gates!';
      if (typeof burstConfetti === 'function') burstConfetti();
    } else if (score >= 2800) {
      title = '🎉 Great Carving!';
      text = 'Strong run — ' + score + ' points. Push for more gates and a faster time!';
      if (typeof burstConfetti === 'function') burstConfetti();
    }
    if (els.modalTitle) els.modalTitle.textContent = title;
    if (els.modalText) els.modalText.textContent = text;
    if (typeof showModal === 'function') showModal(title, text, 'Play Again', () => newGame(state.difficulty));
    if (els.hint) els.hint.textContent = 'Press Play Again to hit the slopes again.';
  }

  function update(dt) {
    if (state.status !== 'riding') {
      if (state.status === 'over') return;
      return;
    }
    state.timeLeft -= dt;
    if (state.timeLeft <= 0) {
      state.timeLeft = 0;
      finish();
      return;
    }
    state.speed = Math.min(state.cfg.speed * 1.45, state.speed + state.cfg.accel * dt);
    state.distance += state.speed * dt;

    // steering: move player toward target, tilt with velocity
    const px = state.playerX;
    const dx = state.targetX - px;
    const move = clamp(dx, -STEER_SPEED * dt, STEER_SPEED * dt);
    state.playerX = clamp(px + move, LANES.left, LANES.right);
    state.steerVel = (state.playerX - px) / Math.max(dt, 0.001);
    state.tilt = clamp(state.steerVel / STEER_SPEED, -1, 1);
    if (state.steerVel < -60) spawnSpray();
    if (state.steerVel > 60) spawnSpray();

    // gates logic
    const playerZ = state.distance;
    for (let i = 0; i < state.gates.length; i++) {
      const g = state.gates[i];
      if (g.finish) {
        if (playerZ >= g.z && state.status === 'riding') {
          finish();
          return;
        }
        continue;
      }
      if (g.passed || g.missed) continue;
      const crossing = playerZ >= g.z - 10 && playerZ <= g.z + 45;
      if (crossing) {
        if (Math.abs(state.playerX - g.x) <= g.gap / 2 - 18) {
          passGate(g);
        } else {
          missGate(g);
        }
      }
    }

    // particles
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 120 * dt;
      p.life -= dt;
      if (p.life <= 0) state.particles.splice(i, 1);
    }
    if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 1.6);
    if (state.msgTime > 0) state.msgTime -= dt;

    if (state.distance >= TOTAL) finish();

    const d = round(state.distance);
    if (d !== state.lastHudDist) { state.lastHudDist = d; }
    if (Math.floor(state.timeLeft * 10) !== state.lastHudTime) {
      state.lastHudTime = Math.floor(state.timeLeft * 10);
      updateHud();
    }
  }

  // ---------- drawing ----------
  function roundRect(x, y, w, h, r) {
    if (!ctx) return;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
    else {
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
    }
  }

  function scrollOffsetFor(z) {
    return (state.distance - z) * SCROLL_PX;
  }

  function drawBackground() {
    if (!ctx) return;
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#9fd4f2');
    sky.addColorStop(0.42, '#c3e6f7');
    sky.addColorStop(1, '#eef8fd');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    // distant peaks
    const horizon = 150;
    ctx.fillStyle = 'rgba(150, 190, 220, 0.55)';
    ctx.beginPath();
    ctx.moveTo(0, horizon + 40);
    for (let i = 0; i < 7; i++) {
      const bx = i * 150 - 40;
      ctx.lineTo(bx + 75, 28 + ((i * 37) % 40));
      ctx.lineTo(bx + 150, horizon + 40);
    }
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.beginPath();
    ctx.moveTo(0, horizon + 52);
    for (let i = 0; i < 7; i++) {
      const bx = i * 150 - 40;
      ctx.lineTo(bx + 75, 28 + ((i * 37) % 40));
      ctx.lineTo(bx + 150, horizon + 52);
    }
    ctx.closePath();
    ctx.fill();

    // slope
    const slope = ctx.createLinearGradient(0, horizon, 0, H);
    slope.addColorStop(0, '#e3f1fa');
    slope.addColorStop(0.25, '#f3f9fd');
    slope.addColorStop(1, '#ffffff');
    ctx.fillStyle = slope;
    ctx.beginPath();
    ctx.moveTo(0, horizon + 52);
    ctx.quadraticCurveTo(W / 2, horizon + 20, W, horizon + 52);
    ctx.lineTo(W, H);
    ctx.lineTo(0, H);
    ctx.closePath();
    ctx.fill();

    // slope grooves (carve lines) moving down
    ctx.strokeStyle = 'rgba(180, 205, 225, 0.45)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 9; i++) {
      const y = horizon + 60 + ((i * 90 + (state.distance % 90)) % 470);
      ctx.globalAlpha = 0.16 + 0.12 * (i % 2);
      ctx.beginPath();
      ctx.moveTo(-20, y);
      ctx.quadraticCurveTo(W / 2, y + 8, W + 20, y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // trees at sides
    for (let i = 0; i < state.trees.length; i++) {
      const t = state.trees[i];
      const y = ((t.y + state.distance * 0.55) % (H + 260)) - 130;
      drawPine(t.x, y, t.scale, t.side);
    }
  }

  function drawPine(x, y, scale, side) {
    if (!ctx) return;
    ctx.save();
    ctx.translate(x, y);
    const lean = side * 0.16;
    ctx.rotate(lean);
    ctx.fillStyle = '#5b4636';
    ctx.fillRect(-3 * scale, 22 * scale, 6 * scale, 14 * scale);
    const layers = [
      { y: -6, w: 30, h: 36, c: '#2f6b4f' },
      { y: -30, w: 24, h: 32, c: '#357a58' },
      { y: -52, w: 17, h: 28, c: '#3f8a63' }
    ];
    for (const l of layers) {
      ctx.fillStyle = l.c;
      ctx.beginPath();
      ctx.moveTo(0, (l.y - l.h) * scale);
      ctx.lineTo(l.w * scale, (l.y + 10) * scale);
      ctx.lineTo(-l.w * scale, (l.y + 10) * scale);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.beginPath();
    ctx.moveTo(0, -52 * scale);
    ctx.lineTo(9 * scale, -34 * scale);
    ctx.lineTo(-9 * scale, -34 * scale);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawFlakes() {
    if (!ctx) return;
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < state.flakes.length; i++) {
      const f = state.flakes[i];
      f.y += (f.s * 0.35) % (H + 20);
      const y = (f.y + state.distance * 0.12) % (H + 30);
      ctx.globalAlpha = 0.7;
      ctx.beginPath();
      ctx.arc(f.x, y, f.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawGate(g) {
    if (!ctx) return;
    const dy = (g.z - state.distance) * SCROLL_PX;
    const y = PLAYER_Y - dy;
    if (y < 40 || y > H + 60) return;
    const alpha = clamp(1 - Math.max(0, Math.abs(y - PLAYER_Y) - 260) / 320, 0.15, 1);
    const next = !g.passed && !g.missed;
    const xl = g.x - g.gap / 2;
    const xr = g.x + g.gap / 2;
    ctx.save();
    ctx.globalAlpha = alpha;
    // flag poles
    ctx.strokeStyle = next ? '#ff6b6b' : (g.passed ? '#3fbf6f' : '#b8c4cf');
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(xl, y);
    ctx.lineTo(xl, y - 46);
    ctx.moveTo(xr, y);
    ctx.lineTo(xr, y - 46);
    ctx.stroke();
    // flags
    ctx.fillStyle = next ? '#ff6b6b' : (g.passed ? '#3fbf6f' : '#c4ced8');
    ctx.beginPath();
    ctx.moveTo(xl, y - 46);
    ctx.lineTo(xl + 26, y - 38);
    ctx.lineTo(xl, y - 28);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(xr, y - 46);
    ctx.lineTo(xr - 26, y - 38);
    ctx.lineTo(xr, y - 28);
    ctx.closePath();
    ctx.fill();
    // dashed goal band between the flags
    ctx.setLineDash([10, 8]);
    ctx.lineWidth = 3;
    ctx.strokeStyle = next ? 'rgba(255, 205, 105, 0.8)' : 'rgba(170, 195, 210, 0.55)';
    ctx.beginPath();
    ctx.moveTo(xl, y - 6);
    ctx.lineTo(xr, y - 6);
    ctx.stroke();
    ctx.setLineDash([]);
    // center glow marker
    ctx.fillStyle = next ? 'rgba(255, 210, 120, 0.5)' : 'rgba(180, 200, 215, 0.3)';
    ctx.beginPath();
    ctx.ellipse(xl, y, 16, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(xr, y, 16, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawFinishLine() {
    if (!ctx) return;
    const dy = (TOTAL - state.distance) * SCROLL_PX;
    const y = PLAYER_Y - dy;
    if (y < -60) return;
    if (y > H + 80) return;
    for (let row = 0; row < 6; row++) {
      for (let col = 0; col < 18; col++) {
        ctx.fillStyle = (row + col) % 2 === 0 ? 'rgba(40, 55, 75, 0.9)' : 'rgba(255, 255, 255, 0.95)';
        ctx.fillRect(col * 50, y + row * 15, 50, 15);
      }
    }
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = '700 22px Fredoka, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('FINISH', W / 2, y - 16);
  }

  function drawSnowboarder() {
    if (!ctx) return;
    const x = state.playerX;
    const y = PLAYER_Y + clamp(-state.speed * 0.02, -10, 0);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(state.tilt * 0.34);
    // shadow
    ctx.fillStyle = 'rgba(70, 100, 130, 0.22)';
    ctx.beginPath();
    ctx.ellipse(6, 30, 44, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    // board
    ctx.rotate(0.1);
    ctx.fillStyle = '#243b53';
    roundRect(-52, 20, 108, 12, 6);
    ctx.fill();
    ctx.fillStyle = '#3b86c9';
    roundRect(-52, 22, 108, 5, 3);
    ctx.fill();
    ctx.rotate(-0.1);
    // legs
    ctx.strokeStyle = '#243b53';
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-14, 22);
    ctx.lineTo(-8, -8);
    ctx.moveTo(16, 22);
    ctx.lineTo(10, -8);
    ctx.stroke();
    // body
    ctx.fillStyle = '#ff7e6b';
    roundRect(-20, -48, 40, 46, 14);
    ctx.fill();
    // arms
    ctx.strokeStyle = '#ffb29f';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(-16, -34);
    ctx.lineTo(-38, -12);
    ctx.moveTo(18, -34);
    ctx.lineTo(40, -16);
    ctx.stroke();
    // head
    ctx.fillStyle = '#ffcf9f';
    ctx.beginPath();
    ctx.arc(0, -60, 13, 0, Math.PI * 2);
    ctx.fill();
    // helmet
    ctx.fillStyle = '#2f7fd8';
    ctx.beginPath();
    ctx.arc(0, -63, 14, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = '#1f5fa6';
    ctx.fillRect(-14, -63, 28, 4);
    // goggles
    ctx.fillStyle = '#1d2b3a';
    roundRect(-10, -60, 20, 7, 3);
    ctx.fill();
    ctx.restore();
  }

  function drawParticles() {
    if (!ctx) return;
    for (let i = 0; i < state.particles.length; i++) {
      const p = state.particles[i];
      ctx.fillStyle = 'rgba(255, 255, 255, ' + clamp(p.life * 1.6, 0, 0.9) + ')';
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawMessage() {
    if (!ctx || state.msgTime <= 0 || !state.msg) return;
    ctx.save();
    ctx.globalAlpha = clamp(state.msgTime / 0.6, 0, 1);
    ctx.font = '700 26px Fredoka, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const tw = ctx.measureText(state.msg).width;
    ctx.fillStyle = 'rgba(24, 44, 68, 0.5)';
    roundRect(W / 2 - tw / 2 - 18, 92, tw + 36, 44, 22);
    ctx.fill();
    ctx.fillStyle = state.msgColor;
    ctx.fillText(state.msg, W / 2, 115);
    ctx.restore();
  }

  function draw() {
    if (!ctx) return;
    ctx.save();
    if (state.shake > 0) {
      ctx.translate(rand(-4, 4) * state.shake, rand(-3, 3) * state.shake);
    }
    drawBackground();
    drawFlakes();
    for (let i = 0; i < state.gates.length; i++) {
      const g = state.gates[i];
      if (g.finish) drawFinishLine();
      else drawGate(g);
    }
    drawSnowboarder();
    drawParticles();
    drawMessage();
    // speed streak
    if (state.status === 'riding' && state.speed > 300) {
      ctx.globalAlpha = 0.15;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, H - 6, W, 6);
    }
    ctx.restore();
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
    if (!canvas) return W / 2;
    const rect = canvas.getBoundingClientRect();
    const scaleX = W / Math.max(rect.width, 1);
    return (ev.clientX - rect.left) * scaleX;
  }

  function setupInput() {
    if (!canvas) return;
    canvas.addEventListener('pointermove', (ev) => {
      if (state.status !== 'riding') return;
      steerTo(pointerX(ev));
    });
    canvas.addEventListener('pointerdown', (ev) => {
      if (state.status !== 'riding') return;
      steerTo(pointerX(ev));
    });
    window.addEventListener('keydown', (ev) => {
      if (ev.key === 'ArrowLeft' || ev.key === 'a' || ev.key === 'A') {
        state.keys.left = true;
        if (state.status === 'riding') steerBy(-64);
        ev.preventDefault();
      } else if (ev.key === 'ArrowRight' || ev.key === 'd' || ev.key === 'D') {
        state.keys.right = true;
        if (state.status === 'riding') steerBy(64);
        ev.preventDefault();
      }
    });
    window.addEventListener('keyup', (ev) => {
      if (ev.key === 'ArrowLeft' || ev.key === 'a' || ev.key === 'A') state.keys.left = false;
      if (ev.key === 'ArrowRight' || ev.key === 'd' || ev.key === 'D') state.keys.right = false;
    });
  }

  function init(difficulty) {
    cacheEls();
    setupCanvas();
    setupInput();
    state.difficulty = difficulty || 'easy';
    state.best = readBest();
    newGame(state.difficulty);
  }

  if (typeof initGameFrame === 'function') {
    initGameFrame({
      title: 'Snowboard Slalom',
      emoji: '🏂',
      difficulties: [
        { value: 'easy', label: 'Easy' },
        { value: 'medium', label: 'Medium' },
        { value: 'hard', label: 'Hard' }
      ],
      defaultDifficulty: 'easy',
      onDifficulty: (diff) => init(diff),
      onRestart: () => init(state.difficulty)
    });
  }

  window.__sb = {
    state,
    init,
    newGame,
    update,
    draw,
    steerTo,
    steerBy,
    passGate,
    missGate,
    finish,
    cfg: DIFFS,
    W,
    H,
    PLAYER_Y,
    SCROLL_PX,
    RUN_TIME,
    TOTAL
  };

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => init('easy'));
    } else {
      init('easy');
    }
  }
})();
