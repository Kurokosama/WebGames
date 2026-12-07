'use strict';

/* Jump Rope — hop over the swinging rope and keep the combo alive. */
(function () {
  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');
  const W = 900;
  const H = 560;

  const BEST_KEY = 'best-jump-rope';
  const FEET_Y = 470;
  const JUMP_VY = -430;
  const GRAVITY = 1300;
  const PIVOT_Y = 150;
  const ROPE_LEN = 330;

  const DIFFS = {
    easy: { cycle: 1.25, mult: 1.0, lives: 3 },
    medium: { cycle: 1.05, mult: 1.2, lives: 3 },
    hard: { cycle: 0.88, mult: 1.5, lives: 3 }
  };

  const state = {
    status: 'playing',
    difficulty: 'easy',
    cfg: DIFFS.easy,
    ropePhase: 0.15,
    cycleTime: 1.25,
    jumps: 0,
    combo: 0,
    bestCombo: 0,
    lives: 3,
    score: 0,
    best: 0,
    jumpY: 0,
    jumpVy: 0,
    airborne: false,
    gracePass: true,
    msg: '',
    msgColor: '#fff',
    msgTime: 0,
    shake: 0,
    particles: [],
    floats: [],
    best: 0
  };

  let best = 0;
  try { best = parseInt(localStorage.getItem(BEST_KEY), 10) || 0; } catch (err) { best = 0; }
  state.best = best;

  const rand = (lo, hi) => lo + Math.random() * (hi - lo);

  function el(id) { return document.getElementById(id); }

  function init(difficulty) {
    state.difficulty = difficulty || state.difficulty || 'easy';
    state.cfg = DIFFS[state.difficulty] || DIFFS.easy;
    state.status = 'playing';
    state.ropePhase = 0.15;
    state.cycleTime = state.cfg.cycle;
    state.jumps = 0;
    state.combo = 0;
    state.bestCombo = 0;
    state.lives = state.cfg.lives;
    state.score = 0;
    state.jumpY = 0;
    state.jumpVy = 0;
    state.airborne = false;
    state.gracePass = true;
    state.msg = '';
    state.msgTime = 0;
    state.shake = 0;
    state.particles.length = 0;
    state.floats.length = 0;
    state.best = best;
    hideModal();
    sync();
  }

  function newGame(difficulty) {
    init(difficulty);
    setMsg('Ready? Jump when the rope comes around!', '#e6d6ff', 2.4);
  }

  function sync() {
    if (el('stat-jumps')) el('stat-jumps').textContent = state.jumps;
    if (el('stat-combo')) el('stat-combo').textContent = 'x' + (1 + Math.min(9, state.combo));
    if (el('stat-lives')) el('stat-lives').textContent = state.lives;
    if (el('stat-score')) el('stat-score').textContent = state.score;
    if (el('stat-best')) el('stat-best').textContent = Math.max(state.best, state.score);
  }

  function setMsg(text, color, hold) {
    state.msg = text;
    state.msgColor = color || '#fff';
    state.msgTime = hold || 1.4;
  }

  function hideModal() {
    const m = el('modal');
    if (m) m.classList.add('hidden');
  }

  function jump() {
    if (state.status !== 'playing') return;
    if (state.airborne) return;
    state.airborne = true;
    state.jumpVy = JUMP_VY;
    state.jumpY = 0;
  }

  function ropeBottomY() {
    return PIVOT_Y + ROPE_LEN * Math.sin(state.ropePhase * Math.PI);
  }

  function update(dt) {
    if (state.status !== 'playing') return;
    if (dt > 0.05) dt = 0.05;

    if (state.msgTime > 0) state.msgTime -= dt;
    if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 3);

    // rope swings down and under, then back up
    const prevPhase = state.ropePhase;
    state.ropePhase += dt / state.cycleTime;
    let passedBottom = false;
    if (state.ropePhase >= 1) {
      state.ropePhase -= 1;
      passedBottom = true;
    }
    // jump physics
    if (state.airborne) {
      state.jumpVy += GRAVITY * dt;
      state.jumpY += state.jumpVy * dt;
      if (state.jumpY >= 0) {
        state.jumpY = 0;
        state.jumpVy = 0;
        state.airborne = false;
      }
    }
    if (passedBottom) resolvePass();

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

  function resolvePass() {
    const airborne = state.airborne && state.jumpY < -20;
    if (airborne) {
      state.jumps += 1;
      state.combo = Math.min(9, state.combo + 1);
      state.bestCombo = Math.max(state.bestCombo, state.combo);
      const gain = Math.round((10 + state.combo * 3) * state.cfg.mult);
      state.score += gain;
      setMsg('Jump! +' + gain, '#b9ffcf', 0.9);
      state.floats.push({ x: 450, y: FEET_Y - 130, text: '+' + gain, color: '#b9ffcf', life: 0.9 });
      if (state.jumps % 5 === 0) {
        state.cycleTime = Math.max(0.6, state.cycleTime * 0.94);
        setMsg('Speed up!', '#ffe066', 1.2);
      }
      state.ropePhase = 0.02;
      sync();
    } else if (state.gracePass) {
      state.gracePass = false;
      setMsg('Ready!', '#ffe066', 1.0);
      state.ropePhase = 0.02;
      sync();
    } else {
      state.lives -= 1;
      state.combo = 0;
      state.shake = 1;
      setMsg('Missed!', '#ff9c9c', 1.2);
      for (let i = 0; i < 12; i++) {
        state.particles.push({ x: 450 + rand(-30, 30), y: FEET_Y - 20, vx: rand(-140, 140), vy: rand(-220, -40), life: rand(0.3, 0.7), color: '#ffb3b3' });
      }
      state.ropePhase = 0.02;
      sync();
      if (state.lives <= 0) finish();
    }
  }

  function finish() {
    if (state.status === 'over') return;
    state.status = 'over';
    if (state.score > best) {
      best = state.score;
      try { localStorage.setItem(BEST_KEY, String(best)); } catch (err) { /* ignore */ }
    }
    state.best = best;
    let title = '🪢 Nice Skipping!';
    if (state.jumps >= 30) title = '🏆 Jump Rope Champion!';
    else if (state.jumps >= 15) title = '🎉 Rope Master!';
    const text = state.jumps + ' jumps with a best combo of ' + state.bestCombo + '. Final score ' + state.score + ' (best ' + best + ').';
    if (typeof window.showModal === 'function') {
      window.showModal(title, text, 'Play Again', () => newGame(state.difficulty));
    } else if (el('modal')) {
      el('modal').classList.remove('hidden');
    }
    sync();
  }

  /* ------------------------------------------------------------------ */
  /* drawing                                                            */
  /* ------------------------------------------------------------------ */
  function draw() {
    ctx.save();
    if (state.shake > 0) {
      ctx.translate((Math.random() - 0.5) * state.shake * 8, (Math.random() - 0.5) * state.shake * 5);
    }

    // sky
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#6b4c86');
    sky.addColorStop(0.55, '#a77fb8');
    sky.addColorStop(1, '#e8c7a0');
    ctx.fillStyle = sky;
    ctx.fillRect(-20, -20, W + 40, H + 40);

    // sun
    ctx.fillStyle = 'rgba(255, 226, 170, 0.85)';
    ctx.beginPath();
    ctx.arc(760, 110, 46, 0, Math.PI * 2);
    ctx.fill();

    // clouds
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    for (const c of [{ x: 150, y: 100, r: 30 }, { x: 230, y: 110, r: 22 }, { x: 650, y: 150, r: 24 }]) {
      ctx.beginPath();
      ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // ground
    const ground = ctx.createLinearGradient(0, FEET_Y, 0, H);
    ground.addColorStop(0, '#8fce6b');
    ground.addColorStop(1, '#4f8a3a');
    ctx.fillStyle = ground;
    ctx.fillRect(0, FEET_Y, W, H - FEET_Y);
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    for (let i = 0; i < 8; i++) if (i % 2 === 0) ctx.fillRect(i * 120 - 30, FEET_Y, 120, H - FEET_Y);

    // rope handles
    ctx.fillStyle = '#3b2a52';
    ctx.beginPath();
    ctx.roundRect(250, PIVOT_Y - 92, 14, 60, 7);
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(636, PIVOT_Y - 92, 14, 60, 7);
    ctx.fill();

    // rope: a sweeping arc whose bottom follows the phase
    const bottom = ropeBottomY();
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(257, PIVOT_Y - 40);
    ctx.quadraticCurveTo(450, bottom + 55, 643, PIVOT_Y - 40);
    ctx.stroke();
    // rope glow tips
    ctx.fillStyle = '#ffe8a3';
    ctx.beginPath();
    ctx.arc(257, PIVOT_Y - 40, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(643, PIVOT_Y - 40, 9, 0, Math.PI * 2);
    ctx.fill();

    drawKid();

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
      ctx.font = 'bold 26px "Trebuchet MS", Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = f.color;
      ctx.strokeStyle = 'rgba(40,20,50,0.85)';
      ctx.lineWidth = 4;
      ctx.strokeText(f.text, f.x, f.y);
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;

    // message
    if (state.msgTime > 0 && state.msg) {
      ctx.globalAlpha = Math.min(1, state.msgTime * 2);
      ctx.font = 'bold 32px "Trebuchet MS", Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = 'rgba(40,20,50,0.85)';
      ctx.lineWidth = 6;
      ctx.strokeText(state.msg, W / 2, 84);
      ctx.fillStyle = state.msgColor;
      ctx.fillText(state.msg, W / 2, 84);
      ctx.globalAlpha = 1;
    }

    // combo bubble
    if (state.combo > 0) {
      ctx.fillStyle = 'rgba(20,12,30,0.55)';
      ctx.beginPath();
      ctx.roundRect(W - 168, 118, 128, 44, 22);
      ctx.fill();
      ctx.fillStyle = '#ffe066';
      ctx.font = 'bold 22px "Trebuchet MS", Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('COMBO x' + (1 + Math.min(9, state.combo)), W - 104, 148);
    }

    ctx.restore();
  }

  function drawKid() {
    const x = 450;
    const baseY = FEET_Y;
    const y = baseY + state.jumpY;
    const lift = Math.min(1, -state.jumpY / 130);
    ctx.save();
    ctx.translate(x, y);
    // shadow
    ctx.fillStyle = 'rgba(30,20,40,0.28)';
    ctx.beginPath();
    ctx.ellipse(0, baseY - y + 4, 30 - lift * 8, 9 - lift * 2, 0, 0, Math.PI * 2);
    ctx.fill();
    // legs
    ctx.strokeStyle = '#2f3a66';
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    if (state.airborne) {
      ctx.beginPath();
      ctx.moveTo(-7, -18);
      ctx.lineTo(-16, 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(7, -18);
      ctx.lineTo(17, -2);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(-6, -18);
      ctx.lineTo(-8, 0);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(6, -18);
      ctx.lineTo(8, 0);
      ctx.stroke();
    }
    // skirt / top
    ctx.fillStyle = '#e46e8a';
    ctx.beginPath();
    ctx.moveTo(-16, -44);
    ctx.quadraticCurveTo(0, -56, 16, -44);
    ctx.lineTo(12, -16);
    ctx.lineTo(-12, -16);
    ctx.closePath();
    ctx.fill();
    // arms
    ctx.strokeStyle = '#f2c18d';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(-13, -40);
    ctx.lineTo(-26, state.airborne ? -58 : -30);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(13, -40);
    ctx.lineTo(26, state.airborne ? -58 : -30);
    ctx.stroke();
    // head
    ctx.fillStyle = '#f2c18d';
    ctx.beginPath();
    ctx.arc(0, -66, 15, 0, Math.PI * 2);
    ctx.fill();
    // hair
    ctx.fillStyle = '#5b3a2e';
    ctx.beginPath();
    ctx.arc(0, -70, 15.5, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(-15, -66, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(15, -66, 5, 0, Math.PI * 2);
    ctx.fill();
    // face
    ctx.fillStyle = '#2c2433';
    ctx.beginPath();
    ctx.arc(-5, -65, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(5, -65, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#2c2433';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, -60, 5, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
    ctx.restore();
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

  /* wiring */
  function initGameFrame(opts) {
    init(opts.difficulty || 'easy');
    if (opts.title) {
      const h = el('game-title');
      if (h) h.textContent = opts.emoji + ' ' + opts.title;
    }
  }

  if (typeof window.initGameFrame === 'function') {
    window.initGameFrame({
      title: 'Jump Rope',
      emoji: '🪢',
      difficulties: [{ key: 'easy', label: 'Easy' }, { key: 'medium', label: 'Medium' }, { key: 'hard', label: 'Hard' }],
      onDifficulty: (key) => newGame(key),
      onReset: () => newGame()
    });
  }

  if (typeof canvas.addEventListener === 'function') {
    canvas.addEventListener('pointerdown', jump);
  }
  if (typeof window.addEventListener === 'function') {
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space' || e.key === ' ') { e.preventDefault(); jump(); }
    });
  }
  if (typeof el('modal-btn').addEventListener === 'function') {
    el('modal-btn').addEventListener('click', () => newGame());
  }
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => newGame('easy'));
    else newGame('easy');
  }

  requestAnimationFrame(loop);

  window.__jr = {
    state, init, newGame, update, draw, jump, ropeBottomY, resolvePass, finish, initGameFrame,
    cfg: DIFFS, W, H, FEET_Y, PIVOT_Y, ROPE_LEN
  };
})();
