'use strict';

/* Hula Hoop — alternate left/right pumps to keep the hoop spinning for 60 seconds. */
(function () {
  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');
  const W = 900;
  const H = 560;

  const BEST_KEY = 'best-hula-hoop';
  const CX = 450;
  const WAIST_Y = 300;
  const HOOP_RX = 152;
  const HOOP_RY = 58;
  const DURATION = 60;

  const DIFFS = {
    easy: { decay: 0.11, pump: 0.2, mult: 1.0 },
    medium: { decay: 0.16, pump: 0.18, mult: 1.2 },
    hard: { decay: 0.22, pump: 0.16, mult: 1.5 }
  };

  const state = {
    status: 'playing',
    difficulty: 'easy',
    cfg: DIFFS.easy,
    timeLeft: DURATION,
    lives: 3,
    energy: 0.7,
    combo: 0,
    bestCombo: 0,
    score: 0,
    best: 0,
    side: null,
    pumps: 0,
    mistakes: 0,
    hoopAngle: 0,
    tilt: 0,
    flash: 0,
    shake: 0,
    msg: '',
    msgColor: '#fff',
    msgTime: 0,
    floats: [],
    particles: []
  };

  let best = 0;
  try { best = parseInt(localStorage.getItem(BEST_KEY), 10) || 0; } catch (err) { best = 0; }
  state.best = best;

  const rand = (lo, hi) => lo + Math.random() * (hi - lo);
  function el(id) { return document.getElementById(id); }

  function setMsg(text, color, hold) {
    state.msg = text;
    state.msgColor = color || '#fff';
    state.msgTime = hold || 1.2;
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
    if (el('stat-time')) el('stat-time').textContent = Math.ceil(Math.max(0, state.timeLeft));
    if (el('stat-combo')) el('stat-combo').textContent = state.combo;
    if (el('stat-lives')) el('stat-lives').textContent = state.lives;
    if (el('stat-score')) el('stat-score').textContent = state.score;
    if (el('stat-best')) el('stat-best').textContent = Math.max(state.best, state.score);
  }

  function init(difficulty) {
    state.difficulty = difficulty || state.difficulty || 'easy';
    state.cfg = DIFFS[state.difficulty] || DIFFS.easy;
    state.status = 'playing';
    state.timeLeft = DURATION;
    state.lives = 3;
    state.energy = 0.7;
    state.combo = 0;
    state.bestCombo = 0;
    state.score = 0;
    state.side = null;
    state.pumps = 0;
    state.mistakes = 0;
    state.hoopAngle = 0;
    state.tilt = 0;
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
    setMsg('Alternate Left and Right to keep the hoop spinning!', '#ffe8b3', 2.0);
  }

  function loseLife() {
    state.lives -= 1;
    state.energy = 0.62;
    state.combo = 0;
    state.side = null;
    state.shake = 1;
    setMsg('The hoop dropped!', '#ffb0a0', 1.4);
    if (state.lives <= 0) finish();
  }

  function pump(side) {
    if (state.status !== 'playing') return;
    if (side !== 'left' && side !== 'right') return;
    if (state.side === side) {
      // Same side twice — the hoop wobbles.
      state.energy = Math.max(0, state.energy - 0.28);
      state.combo = 0;
      state.mistakes += 1;
      state.shake = 0.6;
      setMsg('Oops! Alternate sides!', '#ffb0a0', 1.0);
      if (state.energy <= 0) loseLife();
      sync();
      return;
    }
    state.side = side;
    state.pumps += 1;
    state.combo += 1;
    state.bestCombo = Math.max(state.bestCombo, state.combo);
    state.energy = Math.min(1, state.energy + state.cfg.pump);
    const gain = Math.round((10 + state.combo * 2) * state.cfg.mult);
    state.score += gain;
    state.flash = 0.25;
    const dir = side === 'left' ? -1 : 1;
    for (let i = 0; i < 6; i += 1) {
      state.particles.push({
        x: CX + dir * HOOP_RX * 0.9 + rand(-20, 20),
        y: WAIST_Y + rand(-30, 30),
        vx: dir * rand(40, 160),
        vy: rand(-150, -30),
        life: rand(0.25, 0.6),
        color: side === 'left' ? '#7ee1ff' : '#ffd166'
      });
    }
    state.floats.push({ x: CX + rand(-60, 60), y: WAIST_Y - 150, text: '+' + gain, color: side === 'left' ? '#7ee1ff' : '#ffd166', life: 0.9 });
    setMsg(side === 'left' ? 'Left! +' + gain : 'Right! +' + gain, side === 'left' ? '#7ee1ff' : '#ffd166', 0.6);
    sync();
  }

  function finish() {
    if (state.status === 'over') return;
    state.status = 'over';
    state.score += Math.round(Math.max(0, state.timeLeft) * 5);
    if (state.score > best) {
      best = state.score;
      try { localStorage.setItem(BEST_KEY, String(best)); } catch (err) { /* ignore */ }
    }
    state.best = best;
    let title;
    if (state.score >= 900) title = '🏆 Hula Champion!';
    else if (state.score >= 450) title = '🎉 Groovy Spinner!';
    else title = '💫 Nice Spinning!';
    showModal(title, 'Score ' + state.score + ' — best combo ' + state.bestCombo + ' with ' + state.pumps + ' pumps.', 'Play Again', () => newGame());
    sync();
  }

  function update(dt) {
    if (state.status !== 'playing') return;
    state.timeLeft -= dt;
    state.energy = Math.max(0, state.energy - state.cfg.decay * dt);
    state.hoopAngle += (1.7 + state.energy * 2.6) * dt;
    state.tilt = Math.sin(state.hoopAngle * 1.7) * (0.1 + (1 - state.energy) * 0.28);
    state.msgTime = Math.max(0, state.msgTime - dt);
    state.flash = Math.max(0, state.flash - dt);
    state.shake = Math.max(0, state.shake - dt * 2.2);
    for (let i = state.particles.length - 1; i >= 0; i -= 1) {
      const p = state.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 320 * dt;
      p.life -= dt;
      if (p.life <= 0) state.particles.splice(i, 1);
    }
    for (let i = state.floats.length - 1; i >= 0; i -= 1) {
      const f = state.floats[i];
      f.y -= 42 * dt;
      f.life -= dt;
      if (f.life <= 0) state.floats.splice(i, 1);
    }
    if (state.energy <= 0) loseLife();
    if (state.timeLeft <= 0) finish();
    sync();
  }

  function drawHeart(x, y, filled) {
    ctx.save();
    ctx.fillStyle = filled ? '#ff6b81' : 'rgba(255,255,255,.18)';
    ctx.beginPath();
    ctx.arc(x - 5, y, 6, 0, Math.PI * 2);
    ctx.arc(x + 5, y, 6, 0, Math.PI * 2);
    ctx.moveTo(x - 11, y + 2);
    ctx.lineTo(x, y + 14);
    ctx.lineTo(x + 11, y + 2);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);

    // Gym floor + wall.
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#332a5e');
    bg.addColorStop(1, '#1b1533');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(255,255,255,.06)';
    ctx.lineWidth = 2;
    for (let x = 60; x < W; x += 80) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x - 40, H);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,255,255,.05)';
    ctx.fillRect(0, 444, W, 116);
    ctx.strokeStyle = 'rgba(255,255,255,.16)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, 444);
    ctx.lineTo(W, 444);
    ctx.stroke();

    const shakeX = state.shake > 0 ? rand(-6, 6) * state.shake : 0;
    ctx.save();
    ctx.translate(shakeX, 0);

    // Player body.
    const bodyY = 280;
    ctx.fillStyle = '#ffd9c0';
    ctx.beginPath();
    ctx.arc(CX, bodyY - 96, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2f2a45';
    ctx.beginPath();
    ctx.arc(CX, bodyY - 104, 34, Math.PI * 1.02, Math.PI * 1.98);
    ctx.fill();
    // Hair tuft.
    ctx.fillStyle = '#ffb27a';
    ctx.beginPath();
    ctx.ellipse(CX, bodyY - 128, 18, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    // Torso.
    ctx.fillStyle = '#ff8f6b';
    ctx.beginPath();
    ctx.moveTo(CX - 40, bodyY - 66);
    ctx.quadraticCurveTo(CX, bodyY - 76, CX + 40, bodyY - 66);
    ctx.lineTo(CX + 28, bodyY + 62);
    ctx.quadraticCurveTo(CX, bodyY + 74, CX - 28, bodyY + 62);
    ctx.closePath();
    ctx.fill();
    // Arms out.
    ctx.strokeStyle = '#ffd9c0';
    ctx.lineWidth = 14;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(CX - 34, bodyY - 44);
    ctx.lineTo(CX - 92, bodyY - 12);
    ctx.moveTo(CX + 34, bodyY - 44);
    ctx.lineTo(CX + 92, bodyY - 12);
    ctx.stroke();
    // Legs.
    ctx.strokeStyle = '#3b4b8c';
    ctx.lineWidth = 18;
    ctx.beginPath();
    ctx.moveTo(CX - 18, bodyY + 62);
    ctx.lineTo(CX - 26, bodyY + 150);
    ctx.moveTo(CX + 18, bodyY + 62);
    ctx.lineTo(CX + 26, bodyY + 150);
    ctx.stroke();
    ctx.strokeStyle = '#e8e8ef';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(CX - 26, bodyY + 150);
    ctx.lineTo(CX - 44, bodyY + 152);
    ctx.moveTo(CX + 26, bodyY + 150);
    ctx.lineTo(CX + 44, bodyY + 152);
    ctx.stroke();

    // Hoop (two offset ellipses for a 3D tube look).
    const wobble = Math.sin(state.hoopAngle) * 10;
    ctx.save();
    ctx.translate(CX + wobble * 0.2, WAIST_Y + wobble * 0.6);
    ctx.rotate(state.tilt);
    ctx.lineWidth = 15;
    ctx.strokeStyle = 'rgba(255, 209, 102, .28)';
    ctx.beginPath();
    ctx.ellipse(0, 0, HOOP_RX + 6, HOOP_RY + 4, 0, 0, Math.PI * 2);
    ctx.stroke();
    const hoopGrad = ctx.createLinearGradient(-HOOP_RX, 0, HOOP_RX, 0);
    hoopGrad.addColorStop(0, '#ff8f6b');
    hoopGrad.addColorStop(0.5, '#ffd166');
    hoopGrad.addColorStop(1, '#7ee1ff');
    ctx.strokeStyle = hoopGrad;
    ctx.lineWidth = 13;
    ctx.beginPath();
    ctx.ellipse(0, 0, HOOP_RX, HOOP_RY, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.5)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(0, -3, HOOP_RX * 0.94, HOOP_RY * 0.8, 0, Math.PI * 0.9, Math.PI * 1.4);
    ctx.stroke();
    ctx.restore();

    // Energy bar above the player.
    const barW = 260;
    const barX = CX - barW / 2;
    const barY = 118;
    ctx.fillStyle = 'rgba(255,255,255,.12)';
    ctx.beginPath();
    ctx.roundRect(barX, barY, barW, 18, 9);
    ctx.fill();
    const eGrad = ctx.createLinearGradient(barX, 0, barX + barW, 0);
    eGrad.addColorStop(0, '#ff6b81');
    eGrad.addColorStop(0.5, '#ffd166');
    eGrad.addColorStop(1, '#7ee1ff');
    ctx.fillStyle = eGrad;
    ctx.beginPath();
    ctx.roundRect(barX, barY, Math.max(0, barW * state.energy), 18, 9);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('HOOP ENERGY', CX, barY - 8);
    ctx.textAlign = 'left';

    // On-canvas left/right pump buttons.
    const drawBtn = (x, label, color, active) => {
      ctx.fillStyle = active ? color : 'rgba(255,255,255,.1)';
      ctx.beginPath();
      ctx.roundRect(x, 476, 150, 52, 14);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.22)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = active ? '#26203c' : '#e8e4ff';
      ctx.font = 'bold 20px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(label, x + 75, 508);
      ctx.textAlign = 'left';
    };
    drawBtn(300, '← LEFT', '#7ee1ff', state.side === 'left');
    drawBtn(450, 'RIGHT →', '#ffd166', state.side === 'right');

    // Combo + lives.
    ctx.fillStyle = '#ffe8b3';
    ctx.font = 'bold 24px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('COMBO ×' + state.combo, 40, 60);
    for (let i = 0; i < 3; i += 1) drawHeart(760 + i * 40, 48, i < state.lives);

    // Message.
    if (state.msgTime > 0) {
      ctx.fillStyle = 'rgba(20,14,40,.72)';
      ctx.beginPath();
      ctx.roundRect(CX - 240, 12, 480, 44, 22);
      ctx.fill();
      ctx.fillStyle = state.msgColor;
      ctx.font = 'bold 20px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(state.msg, CX, 41);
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
      ctx.fillStyle = 'rgba(12, 8, 26, .55)';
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
    canvas.addEventListener('pointerdown', (e) => {
      const p = pointerPos(e);
      if (p.y > 460 && p.y < 540) {
        if (p.x < 450) pump('left');
        else pump('right');
      } else if (p.x < 450) pump('left');
      else pump('right');
    });
  }
  if (typeof window.addEventListener === 'function') {
    window.addEventListener('keydown', (e) => {
      if (e.code === 'ArrowLeft' || e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') { e.preventDefault(); pump('left'); }
      if (e.code === 'ArrowRight' || e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') { e.preventDefault(); pump('right'); }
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
      title: 'Hula Hoop',
      emoji: '💫',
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

  window.__hula = {
    state, init, newGame, update, draw, pump, finish, initGameFrame,
    cfg: DIFFS, W, H, CX, WAIST_Y, DURATION
  };
})();
