/* Ski Jump — build speed, time the takeoff, hold the air and stick the landing */
(function () {
  'use strict';

  const W = 900;
  const H = 560;
  const BEST_KEY = 'best-ski-jump';

  const RUN_START = { x: 80, y: 112 };
  const LIP = { x: 560, y: 420 };
  const GROUND_Y = 492;
  const IDEAL_TILT = 0.16;
  const RUN_LEN = Math.hypot(LIP.x - RUN_START.x, LIP.y - RUN_START.y);
  const SLOPE_ANG = Math.atan2(LIP.y - RUN_START.y, LIP.x - RUN_START.x);

  const DIFFS = {
    easy: { jumps: 3, speedMax: 330, gravity: 620, windMax: 0.35, mult: 1.0 },
    medium: { jumps: 3, speedMax: 360, gravity: 650, windMax: 0.6, mult: 1.2 },
    hard: { jumps: 3, speedMax: 390, gravity: 690, windMax: 0.9, mult: 1.5 }
  };

  const state = {
    status: 'idle',
    phase: 'ready',
    difficulty: 'easy',
    cfg: DIFFS.easy,
    jump: 1,
    jumpsLeft: 3,
    score: 0,
    best: 0,
    speed: 0,
    p: 0,
    x: RUN_START.x,
    y: RUN_START.y,
    vx: 0,
    vy: 0,
    tilt: SLOPE_ANG,
    wind: 0,
    takeoffQuality: 0,
    airTime: 0,
    distance: 0,
    lastResult: null,
    msg: '',
    msgColor: '#fff',
    msgTime: 0,
    betweenTimer: 0,
    crash: false,
    particles: [],
    floats: [],
    raf: 0,
    lastTs: 0
  };

  let canvas = null;
  let ctx = null;
  const els = {};
  const keys = {};

  function $(id) { return document.getElementById(id); }
  function cacheEls() {
    els.jump = $('stat-jump');
    els.speed = $('stat-speed');
    els.wind = $('stat-wind');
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

  function syncStats() {
    if (els.jump) els.jump.textContent = String(state.jump);
    if (els.speed) els.speed.textContent = String(round(state.speed));
    if (els.wind) els.wind.textContent = state.wind.toFixed(1);
    if (els.score) els.score.textContent = String(state.score);
    if (els.best) els.best.textContent = String(state.best);
  }

  function newGame(difficulty) {
    state.difficulty = difficulty || 'easy';
    state.cfg = DIFFS[state.difficulty] || DIFFS.easy;
    state.jumpsLeft = state.cfg.jumps;
    state.jump = 1;
    state.score = 0;
    state.best = readBest();
    state.lastResult = null;
    resetRun();
    state.status = 'playing';
    hideModal();
    syncStats();
  }

  function resetRun() {
    state.phase = 'ready';
    state.speed = 0;
    state.p = 0;
    state.x = RUN_START.x;
    state.y = RUN_START.y;
    state.vx = 0;
    state.vy = 0;
    state.tilt = SLOPE_ANG;
    state.wind = rand(-state.cfg.windMax, state.cfg.windMax);
    state.takeoffQuality = 0;
    state.airTime = 0;
    state.distance = 0;
    state.crash = false;
    state.betweenTimer = 0;
    state.particles.length = 0;
    state.floats.length = 0;
    setMsg(state.jump === 1 ? 'Press Space to push out of the gate!' : 'Get ready…', '#dbeaff', 2.2);
    syncStats();
  }

  function startRun() {
    if (state.status !== 'playing' || state.phase !== 'ready') return;
    state.phase = 'run';
    state.speed = 40;
    setMsg('', '#fff', 0);
  }

  function takeoff(quality) {
    state.phase = 'air';
    state.takeoffQuality = clamp(quality, 0, 1);
    state.x = LIP.x;
    state.y = LIP.y;
    const v = state.speed;
    state.vx = v * 0.82;
    state.vy = -(v * 0.42 + 70 * state.takeoffQuality);
    state.tilt = SLOPE_ANG * 0.55;
    state.airTime = 0;
    if (state.takeoffQuality >= 0.85) setMsg('Perfect takeoff!', '#ffe066', 1.2);
    else if (state.takeoffQuality >= 0.4) setMsg('Good takeoff', '#bde0ff', 1.0);
    else setMsg('Late takeoff…', '#ffb3a7', 1.0);
  }

  function jump() {
    if (state.status !== 'playing') return;
    if (state.phase === 'ready') { startRun(); return; }
    if (state.phase !== 'run') return;
    const q = 1 - Math.min(1, Math.abs(1 - state.p) / 0.2);
    takeoff(q);
  }

  function land() {
    state.phase = 'landed';
    const dist = Math.max(0, state.x - LIP.x);
    state.distance = dist;
    const tiltErr = Math.abs(state.tilt - IDEAL_TILT);
    const clean = tiltErr < 0.34;
    const distPts = clamp(round(dist / 6), 0, 50);
    const stylePts = clean ? round(30 * (1 - Math.min(1, tiltErr / 0.34))) : 0;
    const bonusPts = round(25 * state.takeoffQuality);
    const gain = round((distPts + stylePts + bonusPts) * state.cfg.mult);
    state.score += gain;
    state.crash = !clean;
    state.lastResult = { distance: round(dist), distPts, stylePts, bonusPts, gain, clean };
    if (!clean) setMsg('Wipeout!', '#ff9f9f', 1.4);
    else if (distPts >= 34) setMsg('Huge jump!', '#9dffb0', 1.4);
    else setMsg('Telemark landing!', '#9dffb0', 1.2);
    addFloat(state.x, state.y - 30, '+' + gain, clean ? '#9dffb0' : '#ff9f9f');
    for (let i = 0; i < 18; i++) {
      state.particles.push({
        x: state.x + rand(-16, 16), y: GROUND_Y - rand(0, 12),
        vx: rand(-140, 140), vy: rand(-180, -20), life: rand(0.4, 0.9), r: rand(1.5, 3.5)
      });
    }
    state.jumpsLeft -= 1;
    state.betweenTimer = 1.5;
    syncStats();
  }

  function finish() {
    if (state.status === 'over') return;
    state.status = 'over';
    if (state.score > state.best) {
      state.best = state.score;
      saveBest();
    }
    let title = '⛷️ Nice Flight!';
    if (state.score >= 210) title = '🏆 Ski Jump Legend!';
    else if (state.score >= 110) title = '🎉 Podium Finish!';
    const text = 'Three jumps scored ' + state.score + ' points in total (best ' + state.best + ').';
    if (typeof window.showModal === 'function') window.showModal(title, text, 'Play Again', () => init(state.difficulty));
    else if (els.modal) { els.modal.classList.remove('hidden'); const t = $('modal-title'); if (t) t.textContent = title; const b = $('modal-text'); if (b) b.textContent = text; }
    syncStats();
  }

  function addFloat(x, y, text, color) {
    state.floats.push({ x, y, text, color, life: 1.1 });
  }

  function update(dt) {
    if (state.msgTime > 0) state.msgTime = Math.max(0, state.msgTime - dt);
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.vy += 480 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) state.particles.splice(i, 1);
    }
    for (let i = state.floats.length - 1; i >= 0; i--) {
      const f = state.floats[i];
      f.y -= 28 * dt;
      f.life -= dt;
      if (f.life <= 0) state.floats.splice(i, 1);
    }
    if (state.status !== 'playing') return;

    if (state.phase === 'ready') {
      state.x = RUN_START.x;
      state.y = RUN_START.y;
      return;
    }

    if (state.phase === 'run') {
      state.speed = Math.min(state.cfg.speedMax, state.speed + 250 * dt);
      const dp = (state.speed / RUN_LEN) * dt;
      state.p = Math.min(1, state.p + dp);
      state.x = RUN_START.x + (LIP.x - RUN_START.x) * state.p;
      state.y = RUN_START.y + (LIP.y - RUN_START.y) * state.p;
      state.tilt = SLOPE_ANG;
      if (state.p >= 1) takeoff(0.3);
      syncStats();
      return;
    }

    if (state.phase === 'air') {
      state.airTime += dt;
      state.vy += state.cfg.gravity * dt;
      state.vx += state.wind * 26 * dt;
      if (keys['ArrowUp'] || keys['w'] || keys['W']) state.tilt -= 1.9 * dt;
      else if (keys['ArrowDown'] || keys['s'] || keys['S']) state.tilt += 1.9 * dt;
      else state.tilt += 0.16 * dt;
      state.tilt = clamp(state.tilt, -0.85, 0.85);
      state.x += state.vx * dt;
      state.y += state.vy * dt;
      if (state.y >= GROUND_Y && state.x > LIP.x + 10) {
        state.y = GROUND_Y;
        land();
      }
      syncStats();
      return;
    }

    if (state.phase === 'landed') {
      state.betweenTimer -= dt;
      if (state.betweenTimer <= 0) {
        if (state.jumpsLeft > 0) {
          state.jump += 1;
          resetRun();
        } else {
          finish();
        }
      }
      syncStats();
    }
  }

  // ---------- drawing ----------
  function drawBackground() {
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#1b3a5c');
    sky.addColorStop(0.55, '#3f6c93');
    sky.addColorStop(1, '#a9c9e2');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    // distant mountains
    ctx.fillStyle = '#2c4d6e';
    ctx.beginPath();
    ctx.moveTo(0, 300);
    ctx.lineTo(110, 180); ctx.lineTo(210, 280); ctx.lineTo(320, 160);
    ctx.lineTo(430, 290); ctx.lineTo(560, 200); ctx.lineTo(690, 300);
    ctx.lineTo(810, 220); ctx.lineTo(900, 300);
    ctx.lineTo(900, 560); ctx.lineTo(0, 560);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#eaf4ff';
    ctx.beginPath();
    ctx.moveTo(110, 180); ctx.lineTo(138, 216); ctx.lineTo(86, 216); ctx.closePath();
    ctx.moveTo(320, 160); ctx.lineTo(352, 200); ctx.lineTo(290, 200); ctx.closePath();
    ctx.moveTo(810, 220); ctx.lineTo(838, 254); ctx.lineTo(782, 254); ctx.closePath();
    ctx.fill();
  }

  function drawSlope() {
    // in-run
    ctx.fillStyle = '#dfe9f5';
    ctx.beginPath();
    ctx.moveTo(RUN_START.x - 40, RUN_START.y - 46);
    ctx.lineTo(LIP.x + 6, LIP.y - 10);
    ctx.lineTo(LIP.x + 6, LIP.y + 14);
    ctx.lineTo(RUN_START.x - 40, RUN_START.y - 18);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#9fb6cf';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(RUN_START.x - 40, RUN_START.y - 32);
    ctx.lineTo(LIP.x + 4, LIP.y + 2);
    ctx.stroke();

    // landing hill
    ctx.fillStyle = '#f3f8ff';
    ctx.beginPath();
    ctx.moveTo(LIP.x + 10, LIP.y + 20);
    ctx.lineTo(660, GROUND_Y);
    ctx.lineTo(W, GROUND_Y);
    ctx.lineTo(W, H);
    ctx.lineTo(LIP.x + 10, H);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#dfe9f5';
    ctx.fillRect(LIP.x + 10, GROUND_Y, W - LIP.x - 10, H - GROUND_Y);

    // distance markers
    ctx.fillStyle = '#7f97b3';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    for (let d = 50; d <= 300; d += 50) {
      const mx = LIP.x + d;
      if (mx > W - 20) continue;
      ctx.fillStyle = '#8ba4c0';
      ctx.fillRect(mx - 1, GROUND_Y - 18, 2, 18);
      ctx.fillStyle = '#5f7a97';
      ctx.fillText(String(d), mx, GROUND_Y + 20);
    }

    // lip flag
    ctx.strokeStyle = '#ff6b6b';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(LIP.x + 8, LIP.y - 4);
    ctx.lineTo(LIP.x + 8, LIP.y - 46);
    ctx.stroke();
    ctx.fillStyle = '#ff6b6b';
    ctx.beginPath();
    ctx.moveTo(LIP.x + 8, LIP.y - 46);
    ctx.lineTo(LIP.x + 40, LIP.y - 38);
    ctx.lineTo(LIP.x + 8, LIP.y - 30);
    ctx.closePath();
    ctx.fill();
  }

  function drawSkier(x, y, tilt, onGround) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tilt);
    // skis
    ctx.strokeStyle = '#ff5a5a';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-26, 14);
    ctx.lineTo(26, 14);
    ctx.stroke();
    // body
    ctx.fillStyle = '#2b6cb0';
    ctx.beginPath();
    ctx.ellipse(0, -2, 10, 14, 0, 0, Math.PI * 2);
    ctx.fill();
    // arms
    ctx.strokeStyle = '#2b6cb0';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-4, -6); ctx.lineTo(-16, 4);
    ctx.moveTo(4, -6); ctx.lineTo(16, 4);
    ctx.stroke();
    // head + helmet
    ctx.fillStyle = '#f2c29b';
    ctx.beginPath();
    ctx.arc(0, -20, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e04545';
    ctx.beginPath();
    ctx.arc(0, -21, 8, Math.PI, Math.PI * 2);
    ctx.fill();
    // goggles
    ctx.fillStyle = '#1a2b3c';
    ctx.fillRect(-1, -22, 8, 4);
    ctx.restore();
  }

  function drawMessage() {
    if (!state.msg || state.msgTime <= 0) return;
    ctx.save();
    ctx.globalAlpha = Math.min(1, state.msgTime * 2.2);
    ctx.font = 'bold 24px system-ui, sans-serif';
    ctx.textAlign = 'center';
    const w = ctx.measureText(state.msg).width + 56;
    ctx.fillStyle = 'rgba(10, 22, 38, 0.8)';
    roundRect(W / 2 - w / 2, 22, w, 50, 16);
    ctx.fill();
    ctx.fillStyle = state.msgColor;
    ctx.fillText(state.msg, W / 2, 56);
    ctx.restore();
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawSpeedLines() {
    if (state.phase !== 'run' || state.speed < 150) return;
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 8; i++) {
      const off = (i * 97 + state.p * 700) % 240;
      const sx = state.x - 30 - off;
      const sy = state.y - 12 + (i % 3) * 14;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx - 26, sy);
      ctx.stroke();
    }
  }

  function draw() {
    if (!ctx) return;
    drawBackground();
    drawSlope();
    drawSpeedLines();

    if (state.phase === 'air' && state.tilt !== 0) {
      // subtle tilt indicator arc
    }
    if (state.phase === 'ready' || state.phase === 'run' || state.phase === 'landed') {
      drawSkier(state.x, state.y, state.tilt, true);
    } else if (state.phase === 'air') {
      drawSkier(state.x, state.y, state.tilt, false);
    }

    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    for (let i = 0; i < state.particles.length; i++) {
      const p = state.particles[i];
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.textAlign = 'center';
    for (let i = 0; i < state.floats.length; i++) {
      const f = state.floats[i];
      ctx.globalAlpha = Math.min(1, f.life * 1.6);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;

    drawMessage();

    // on-canvas wind + tilt readout during air
    if (state.phase === 'air') {
      ctx.fillStyle = 'rgba(10,22,38,0.55)';
      roundRect(24, 22, 200, 40, 12);
      ctx.fill();
      ctx.fillStyle = '#dbeaff';
      ctx.textAlign = 'left';
      ctx.font = 'bold 15px system-ui, sans-serif';
      ctx.fillText('Tilt ' + (state.tilt).toFixed(2), 38, 48);
      const tw = 90;
      ctx.fillStyle = '#33517a';
      roundRect(130, 34, tw, 10, 5);
      ctx.fill();
      ctx.fillStyle = Math.abs(state.tilt - IDEAL_TILT) < 0.34 ? '#7ee28a' : '#ff9f9f';
      const tpos = clamp((state.tilt + 0.85) / 1.7, 0, 1);
      ctx.fillRect(134 + tpos * (tw - 8) - 3, 32, 6, 14);
      ctx.textAlign = 'center';
    }

    if (state.status === 'over') {
      ctx.save();
      ctx.globalAlpha = 0.35;
      ctx.fillStyle = '#0b1626';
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

  function setupInput() {
    if (canvas) {
      canvas.addEventListener('pointerdown', (ev) => {
        if (state.status !== 'playing') return;
        jump();
        ev.preventDefault();
      });
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', (ev) => {
        const k = ev.key;
        keys[k] = true;
        if (k === ' ' || k === 'Enter') {
          if (state.status === 'playing') { jump(); ev.preventDefault(); }
        } else if (k === 'ArrowUp' || k === 'ArrowDown') {
          ev.preventDefault();
        }
      });
      window.addEventListener('keyup', (ev) => { keys[ev.key] = false; });
    }
  }

  function init(difficulty) {
    cacheEls();
    setupCanvas();
    setupInput();
    state.best = readBest();
    newGame(difficulty || 'easy');
    startLoop();
  }

  if (typeof initGameFrame === 'function') {
    initGameFrame({
      title: 'Ski Jump',
      emoji: '⛷️',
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

  function hideModal() {
    if (els.modal) els.modal.classList.add('hidden');
    if (typeof window.hideModal === 'function') window.hideModal();
  }

  window.__skip = {
    state,
    init,
    newGame,
    update,
    draw,
    startRun,
    jump,
    finish,
    cfg: DIFFS,
    W,
    H,
    RUN_START,
    LIP,
    GROUND_Y,
    IDEAL_TILT
  };

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => init('easy'));
    } else {
      init('easy');
    }
  }
})();
