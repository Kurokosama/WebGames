'use strict';

/* Red Light, Green Light — reach the finish between green lights, but freeze when it turns red. */
(function () {
  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');
  const W = 900;
  const H = 560;

  const BEST_KEY = 'best-red-light-green-light';
  const START_X = 120;
  const FINISH_X = 790;
  const FEET_Y = 442;
  const RUN_SPEED = 300;

  const DIFFS = {
    easy: { heats: 3, heatTime: 44, greenMin: 1.5, greenMax: 2.4, redMin: 0.6, redMax: 1.05, mult: 1.0 },
    medium: { heats: 3, heatTime: 38, greenMin: 1.2, greenMax: 1.9, redMin: 0.7, redMax: 1.25, mult: 1.2 },
    hard: { heats: 3, heatTime: 32, greenMin: 0.95, greenMax: 1.5, redMin: 0.8, redMax: 1.45, mult: 1.5 }
  };

  const state = {
    status: 'playing',
    difficulty: 'easy',
    cfg: DIFFS.easy,
    heat: 1,
    heatsDone: 0,
    dist: 0,
    timeLeft: 44,
    light: 'green',
    lightTimer: 2.2,
    moving: false,
    redTime: 0,
    runPhase: 0,
    caught: 0,
    score: 0,
    best: 0,
    msg: '',
    msgColor: '#fff',
    msgTime: 0,
    shake: 0,
    flash: 0,
    particles: [],
    floats: []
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

  function sync() {
    if (el('stat-heat')) el('stat-heat').textContent = Math.min(state.heat, state.cfg.heats) + '/' + state.cfg.heats;
    if (el('stat-dist')) el('stat-dist').textContent = Math.round(state.dist * 100) + '%';
    if (el('stat-time')) el('stat-time').textContent = Math.ceil(Math.max(0, state.timeLeft));
    if (el('stat-score')) el('stat-score').textContent = state.score;
    if (el('stat-best')) el('stat-best').textContent = Math.max(state.best, state.score);
  }

  function resetHeat() {
    state.dist = 0;
    state.timeLeft = state.cfg.heatTime;
    state.light = 'green';
    state.lightTimer = rand(1.4, 2.2);
    state.redTime = 0;
    sync();
  }

  function init(difficulty) {
    state.difficulty = difficulty || state.difficulty || 'easy';
    state.cfg = DIFFS[state.difficulty] || DIFFS.easy;
    state.status = 'playing';
    state.heat = 1;
    state.heatsDone = 0;
    state.score = 0;
    state.moving = false;
    state.runPhase = 0;
    state.caught = 0;
    state.msg = '';
    state.msgTime = 0;
    state.shake = 0;
    state.flash = 0;
    state.particles.length = 0;
    state.floats.length = 0;
    state.best = best;
    resetHeat();
    hideModal();
    sync();
  }

  function newGame(difficulty) {
    init(difficulty);
    setMsg('On your marks… GO!', '#b9ffcf', 1.6);
  }

  function setRunning(active) {
    state.moving = !!active;
  }

  function nextLight() {
    if (state.light === 'green') {
      state.light = 'yellow';
      state.lightTimer = 0.45;
    } else if (state.light === 'yellow') {
      state.light = 'red';
      state.lightTimer = rand(state.cfg.redMin, state.cfg.redMax);
      state.redTime = 0;
    } else {
      state.light = 'green';
      state.lightTimer = rand(state.cfg.greenMin, state.cfg.greenMax);
      state.redTime = 0;
    }
  }

  function caughtInRed() {
    const checkpoint = Math.floor(state.dist * 4) / 4;
    state.dist = checkpoint;
    state.timeLeft = Math.max(0, state.timeLeft - 2.5);
    state.caught += 1;
    state.shake = 1;
    state.flash = 0.35;
    state.redTime = 0;
    state.light = 'green';
    state.lightTimer = rand(1.2, 1.8);
    setMsg('Caught! Back to ' + Math.round(checkpoint * 100) + '%', '#ff9c9c', 1.5);
    for (let i = 0; i < 16; i += 1) {
      state.particles.push({
        x: START_X + state.dist * (FINISH_X - START_X),
        y: FEET_Y - 20,
        vx: rand(-180, 180), vy: rand(-260, -40), life: rand(0.3, 0.8), color: '#ff8f8f'
      });
    }
    sync();
  }

  function completeHeat() {
    const gain = Math.round((100 + state.timeLeft * 8) * state.cfg.mult);
    state.score += gain;
    state.heatsDone += 1;
    state.floats.push({ x: 450, y: 250, text: '+' + gain, color: '#ffe066', life: 1.2 });
    if (state.heatsDone >= state.cfg.heats) { finish(true); return; }
    state.heat += 1;
    resetHeat();
    setMsg('Heat ' + (state.heat - 1) + ' cleared! +' + gain, '#b9ffcf', 1.6);
    sync();
  }

  function finish(completed) {
    if (state.status === 'over') return;
    state.status = 'over';
    if (state.score > best) {
      best = state.score;
      try { localStorage.setItem(BEST_KEY, String(best)); } catch (err) { /* ignore */ }
    }
    state.best = best;
    let title;
    if (completed) title = '🏆 Traffic Champion!';
    else if (state.heatsDone >= 2) title = '🎉 So Close!';
    else title = '🚦 Keep Practicing!';
    const text = 'Cleared ' + state.heatsDone + ' of ' + state.cfg.heats + ' heats for ' + state.score +
      ' points (best ' + best + '). Caught in the red ' + state.caught + ' time' + (state.caught === 1 ? '' : 's') + '.';
    showModal(title, text, 'Play Again', () => newGame());
    sync();
  }

  function update(dt) {
    if (state.status !== 'playing') return;
    if (dt > 0.05) dt = 0.05;

    if (state.msgTime > 0) state.msgTime -= dt;
    if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 3);
    if (state.flash > 0) state.flash = Math.max(0, state.flash - dt * 2.4);

    state.timeLeft -= dt;
    if (state.timeLeft <= 0) { finish(false); return; }

    state.lightTimer -= dt;
    if (state.lightTimer <= 0) nextLight();

    const running = state.moving;
    if (running) {
      state.runPhase += dt * 12;
      state.dist += (RUN_SPEED * dt) / (FINISH_X - START_X);
      if (state.light === 'red') {
        state.redTime += dt;
        if (state.redTime > 0.18) caughtInRed();
      } else {
        state.redTime = 0;
      }
      if (state.dist >= 1) {
        state.dist = 1;
        state.moving = false;
        completeHeat();
      }
    } else {
      state.runPhase = 0;
      state.redTime = 0;
    }

    for (const p of state.particles) {
      p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 900 * dt; p.life -= dt;
    }
    state.particles = state.particles.filter((p) => p.life > 0);
    for (const f of state.floats) { f.y -= 40 * dt; f.life -= dt; }
    state.floats = state.floats.filter((f) => f.life > 0);
    sync();
  }

  function drawTrafficLight(cx, cy) {
    // Pole
    ctx.fillStyle = '#2b3440';
    ctx.fillRect(cx - 6, cy - 26, 12, 120);
    ctx.fillStyle = '#222a34';
    ctx.fillRect(cx - 52, cy - 92, 104, 200);
    ctx.strokeStyle = '#3c4757';
    ctx.lineWidth = 4;
    ctx.strokeRect(cx - 52, cy - 92, 104, 200);
    const lights = [
      { y: cy - 48, color: '#ff4757', on: state.light === 'red' },
      { y: cy + 8, color: '#ffd93d', on: state.light === 'yellow' },
      { y: cy + 64, color: '#4ade80', on: state.light === 'green' }
    ];
    for (const l of lights) {
      ctx.beginPath();
      ctx.arc(cx, l.y, 26, 0, Math.PI * 2);
      ctx.fillStyle = l.on ? l.color : '#2c3644';
      ctx.fill();
      if (l.on) {
        ctx.shadowColor = l.color;
        ctx.shadowBlur = 22;
        ctx.beginPath();
        ctx.arc(cx, l.y, 20, 0, Math.PI * 2);
        ctx.fillStyle = l.color;
        ctx.fill();
        ctx.shadowBlur = 0;
      }
    }
    ctx.fillStyle = state.light === 'red' ? '#ff4757' : '#4ade80';
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(state.light === 'red' ? 'STOP!' : state.light === 'yellow' ? 'SLOW!' : 'RUN!', cx, cy - 118);
  }

  function drawRunner(x, y, running) {
    const bob = running ? Math.sin(state.runPhase) * 4 : 0;
    ctx.save();
    ctx.translate(x, y + bob);
    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath();
    ctx.ellipse(0, 4, 24, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    // Legs
    const legSwing = running ? Math.sin(state.runPhase) * 16 : 0;
    ctx.strokeStyle = '#2f3e6e';
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-6, -34);
    ctx.lineTo(-10 + legSwing, -4);
    ctx.moveTo(6, -34);
    ctx.lineTo(12 - legSwing, -4);
    ctx.stroke();
    // Body
    ctx.fillStyle = '#ffb86b';
    ctx.beginPath();
    ctx.roundRect(-16, -100, 32, 68, 14);
    ctx.fill();
    // Arms
    ctx.strokeStyle = '#ffb86b';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(-14, -78);
    ctx.lineTo(-24 - legSwing * 0.5, -52);
    ctx.moveTo(14, -78);
    ctx.lineTo(24 + legSwing * 0.5, -52);
    ctx.stroke();
    // Head
    ctx.fillStyle = '#ffd7a8';
    ctx.beginPath();
    ctx.arc(0, -118, 20, 0, Math.PI * 2);
    ctx.fill();
    // Hair
    ctx.fillStyle = '#6b4a2f';
    ctx.beginPath();
    ctx.arc(0, -124, 20, Math.PI, Math.PI * 2);
    ctx.fill();
    // Eyes
    ctx.fillStyle = '#222';
    ctx.beginPath();
    ctx.arc(-7, -118, 2.6, 0, Math.PI * 2);
    ctx.arc(7, -118, 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function draw() {
    ctx.save();
    if (state.shake > 0) ctx.translate(rand(-6, 6) * state.shake, rand(-4, 4) * state.shake);

    // Sky
    const sky = ctx.createLinearGradient(0, 0, 0, 340);
    sky.addColorStop(0, '#8fd3ff');
    sky.addColorStop(1, '#d7f0ff');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, 340);
    // Sun
    ctx.fillStyle = '#fff3b0';
    ctx.beginPath();
    ctx.arc(800, 90, 34, 0, Math.PI * 2);
    ctx.fill();
    // Distant hills
    ctx.fillStyle = '#a7e0b8';
    ctx.beginPath();
    ctx.moveTo(0, 340);
    ctx.quadraticCurveTo(160, 240, 330, 340);
    ctx.quadraticCurveTo(520, 220, 700, 340);
    ctx.quadraticCurveTo(820, 280, 900, 340);
    ctx.lineTo(900, 352);
    ctx.lineTo(0, 352);
    ctx.fill();

    // Track lane
    ctx.fillStyle = '#8e6f5b';
    ctx.fillRect(0, 352, W, 160);
    ctx.fillStyle = '#7d604d';
    ctx.fillRect(0, 460, W, 100);
    // Lane lines
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 4;
    ctx.setLineDash([18, 16]);
    ctx.beginPath();
    ctx.moveTo(0, 486);
    ctx.lineTo(W, 486);
    ctx.stroke();
    ctx.setLineDash([]);

    // Start line + checkpoints
    const lineY1 = 400, lineY2 = 500;
    function marker(x, label, color) {
      ctx.strokeStyle = color;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(x, lineY1);
      ctx.lineTo(x, lineY2);
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.font = 'bold 14px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(label, x, lineY1 - 10);
    }
    marker(START_X, 'START', '#ffffff');
    marker(START_X + 0.25 * (FINISH_X - START_X), '25%', 'rgba(255,255,255,0.45)');
    marker(START_X + 0.5 * (FINISH_X - START_X), '50%', 'rgba(255,255,255,0.45)');
    marker(START_X + 0.75 * (FINISH_X - START_X), '75%', 'rgba(255,255,255,0.45)');
    marker(FINISH_X, 'FINISH', '#ffe066');

    // Finish banners
    ctx.fillStyle = '#ff6b6b';
    ctx.fillRect(FINISH_X - 6, 300, 12, 120);
    ctx.fillStyle = '#ffd93d';
    ctx.fillRect(FINISH_X - 70, 292, 140, 30);
    ctx.fillStyle = '#7a2f2f';
    ctx.font = 'bold 17px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('FINISH', FINISH_X, 314);

    // Traffic light center
    drawTrafficLight(W / 2, 200);

    // Runner
    drawRunner(START_X + state.dist * (FINISH_X - START_X), FEET_Y, state.moving);

    // Checkpoint flash on caught
    if (state.flash > 0) {
      ctx.fillStyle = 'rgba(255,70,70,' + (0.32 * state.flash) + ')';
      ctx.fillRect(0, 0, W, H);
    }
    // Particles
    for (const p of state.particles) {
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life * 2.2));
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    // Floats
    for (const f of state.floats) {
      ctx.globalAlpha = Math.max(0, f.life);
      ctx.fillStyle = f.color;
      ctx.font = 'bold 26px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;

    // Message
    if (state.msgTime > 0) {
      ctx.fillStyle = state.msgColor;
      ctx.font = 'bold 24px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(state.msg, W / 2, 470);
    }

    // Timer bar
    const barW = 640;
    const frac = Math.max(0, Math.min(1, state.timeLeft / state.cfg.heatTime));
    ctx.fillStyle = 'rgba(0,0,0,0.30)';
    ctx.beginPath();
    ctx.roundRect(W / 2 - barW / 2, 520, barW, 16, 8);
    ctx.fill();
    ctx.fillStyle = frac > 0.35 ? '#4ade80' : '#ff6b6b';
    ctx.beginPath();
    ctx.roundRect(W / 2 - barW / 2, 520, Math.max(8, barW * frac), 16, 8);
    ctx.fill();

    if (state.status === 'over') {
      ctx.fillStyle = 'rgba(10,14,20,0.6)';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 40px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Heat over!', W / 2, H / 2 - 10);
      ctx.font = '20px system-ui, sans-serif';
      ctx.fillStyle = '#ffd7a8';
      ctx.fillText('Final score: ' + state.score, W / 2, H / 2 + 34);
    }
    ctx.restore();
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
      title: 'Red Light, Green Light',
      emoji: '🚦',
      difficulties: [{ key: 'easy', label: 'Easy' }, { key: 'medium', label: 'Medium' }, { key: 'hard', label: 'Hard' }],
      onDifficulty: (key) => newGame(key),
      onReset: () => newGame()
    });
  }

  if (typeof canvas.addEventListener === 'function') {
    canvas.addEventListener('pointerdown', () => setRunning(true));
    canvas.addEventListener('pointerup', () => setRunning(false));
    canvas.addEventListener('pointerleave', () => setRunning(false));
  }
  if (typeof window.addEventListener === 'function') {
    window.addEventListener('pointerup', () => setRunning(false));
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space' || e.key === ' ' || e.key === 'ArrowUp') { e.preventDefault(); setRunning(true); }
    });
    window.addEventListener('keyup', (e) => {
      if (e.code === 'Space' || e.key === ' ' || e.key === 'ArrowUp') setRunning(false);
    });
  }
  if (typeof el('modal-btn').addEventListener === 'function') {
    el('modal-btn').addEventListener('click', () => newGame());
  }
  if (typeof document !== 'undefined') {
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

  window.__rlgl = {
    state, init, newGame, update, draw, setRunning, finish, nextLight, caughtInRed, completeHeat, initGameFrame,
    cfg: DIFFS, W, H, START_X, FINISH_X, FEET_Y
  };
})();
