/* Strongman Striker — time the power meter and smash the high striker. */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const BEST_KEY = 'best-strongman';
  const W = 900;
  const H = 560;
  const SWINGS = 5;
  const GROUND_Y = 500;

  const DIFFS = {
    easy: { meterSpeed: 0.75, bell: 0.82, mult: 1.0, label: 'Easy' },
    medium: { meterSpeed: 1.0, bell: 0.87, mult: 1.15, label: 'Medium' },
    hard: { meterSpeed: 1.3, bell: 0.91, mult: 1.35, label: 'Hard' }
  };

  let els = {};
  function cacheEls() {
    els = {
      swings: $('stat-swings'),
      power: $('stat-power'),
      bells: $('stat-bells'),
      score: $('stat-score'),
      best: $('stat-best'),
      hint: $('hint'),
      modal: $('modal'),
      modalTitle: $('modal-title'),
      modalText: $('modal-text'),
      modalBtn: $('modal-btn'),
      canvas: $('game-canvas')
    };
  }

  let ctx = null;
  function setupCanvas() {
    if (!els.canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    els.canvas.width = W * dpr;
    els.canvas.height = H * dpr;
    ctx = els.canvas.getContext('2d');
    if (ctx && ctx.setTransform) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function readBest() {
    try { return Number(localStorage.getItem(BEST_KEY)) || 0; } catch (e) { return 0; }
  }
  function saveBest() {
    try { localStorage.setItem(BEST_KEY, String(state.best)); } catch (e) { /* ignore */ }
  }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function round(n) { return Math.round(n); }

  const state = {
    status: 'ready',
    difficulty: 'easy',
    cfg: DIFFS.easy,
    power: 0.2,
    powerDir: 1,
    score: 0,
    bells: 0,
    best: readBest(),
    swingsLeft: SWINGS,
    swingT: 0,
    swingPower: 0,
    impact: false,
    settleT: 0,
    puckY: 440,
    puckTarget: 440,
    bellShake: 0,
    msg: '',
    msgColor: '#fff',
    msgTime: 0,
    particles: [],
    raf: 0,
    lastTs: 0,
    lastHudPower: -1
  };

  function setMsg(text, color, time) {
    state.msg = text;
    state.msgColor = color || '#fff';
    state.msgTime = time || 1.4;
  }

  function powerToY(p) { return 430 - p * 270; }
  function targetForPower(p) { return powerToY(p); }

  function newGame(difficulty) {
    state.difficulty = difficulty || state.difficulty;
    state.cfg = DIFFS[state.difficulty];
    state.status = 'ready';
    state.power = 0.15;
    state.powerDir = 1;
    state.score = 0;
    state.bells = 0;
    state.swingsLeft = SWINGS;
    state.swingT = 0;
    state.swingPower = 0;
    state.impact = false;
    state.settleT = 0;
    state.puckY = powerToY(0);
    state.puckTarget = powerToY(0);
    state.bellShake = 0;
    state.particles = [];
    state.msg = '';
    state.msgTime = 0;
    hideModal();
    if (els.hint) els.hint.textContent = 'Press Space, click or tap when the power meter is in the golden zone — then smash the striker!';
    updateHud();
    startLoop();
  }

  function updateHud() {
    if (!els.swings) return;
    els.swings.textContent = String(Math.max(0, state.swingsLeft));
    els.power.textContent = round(state.power * 100) + '%';
    els.bells.textContent = String(state.bells);
    els.score.textContent = String(state.score);
    els.best.textContent = String(Math.max(state.best, state.score));
  }

  function strike() {
    if (state.status !== 'ready') return;
    state.status = 'swinging';
    state.swingT = 0;
    state.swingPower = state.power;
    state.impact = false;
    state.puckTarget = signalTarget(state.swingPower);
    if (els.hint) els.hint.textContent = 'Swing!';
  }

  function signalTarget(p) { return targetForPower(p); }

  function resolveImpact() {
    state.impact = true;
    const p = state.swingPower;
    const cfg = state.cfg;
    const base = round(p * 1000 * cfg.mult);
    let gain = base;
    let bell = false;
    if (p >= cfg.bell) {
      bell = true;
      gain += round(500 * cfg.mult);
      state.bells += 1;
      state.bellShake = 1;
      spawnBellParticles();
      setMsg('🔔 BELL RINGER! +' + gain, '#ffe9a0', 1.8);
      if (typeof burstConfetti === 'function') burstConfetti({ x: W / 2, y: 160, count: 60 });
    } else if (p >= cfg.bell - 0.18) {
      setMsg('💪 Great hit! +' + gain, '#ffffff', 1.4);
    } else if (p >= 0.45) {
      setMsg('Nice swing! +' + gain, '#ffffff', 1.3);
    } else {
      setMsg('Weak hit… +' + gain, '#ffd0d0', 1.2);
    }
    state.score += gain;
    updateHud();
  }

  function spawnBellParticles() {
    for (let i = 0; i < 26; i++) {
      state.particles.push({
        x: 590 + (Math.random() - 0.5) * 40,
        y: 120,
        vx: (Math.random() - 0.5) * 260,
        vy: -Math.random() * 300 - 50,
        life: 1,
        color: ['#ffd75e', '#ff8a6b', '#9be0ff', '#ffffff'][Math.floor(Math.random() * 4)]
      });
    }
  }

  function finish() {
    state.status = 'over';
    state.best = Math.max(state.best, state.score);
    saveBest();
    updateHud();
    const score = state.score;
    let title = '💪 Nice Swings!';
    let text = 'You scored ' + score + ' points with ' + state.bells + ' bell ringers. Try the golden zone again!';
    if (score >= 4500) {
      title = '🏆 Strongman Champion!';
      text = 'The crowd goes wild — ' + score + ' points and ' + state.bells + ' bells!';
      if (typeof burstConfetti === 'function') burstConfetti();
    } else if (score >= 2500) {
      title = '🎉 Crowd Favorite!';
      text = 'Powerful stuff — ' + score + ' points. Keep aiming for the bell!';
      if (typeof burstConfetti === 'function') burstConfetti();
    }
    if (els.modalTitle) els.modalTitle.textContent = title;
    if (els.modalText) els.modalText.textContent = text;
    if (typeof showModal === 'function') showModal(title, text, 'Play Again', () => newGame(state.difficulty));
    if (els.hint) els.hint.textContent = 'Press Play Again for another round of swings.';
  }

  function hideModal() {
    if (typeof window.hideModal === 'function') window.hideModal();
    if (els.modal) els.modal.classList.add('hidden');
  }

  function afterSwing() {
    state.swingsLeft -= 1;
    if (state.swingsLeft <= 0) {
      finish();
      return;
    }
    state.status = 'ready';
    state.impact = false;
    if (els.hint) els.hint.textContent = 'Press Space, click or tap when the power meter is in the golden zone!';
  }

  function update(dt) {
    if (state.msgTime > 0) state.msgTime -= dt;
    if (state.bellShake > 0) state.bellShake = Math.max(0, state.bellShake - dt * 1.6);
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 620 * dt;
      p.life -= dt * 0.8;
      if (p.life <= 0) state.particles.splice(i, 1);
    }

    if (state.status === 'ready') {
      state.power += state.powerDir * state.cfg.meterSpeed * dt;
      if (state.power >= 1) { state.power = 1; state.powerDir = -1; }
      if (state.power <= 0) { state.power = 0; state.powerDir = 1; }
      state.puckY = lerp(state.puckY, powerToY(0), Math.min(1, dt * 8));
    } else if (state.status === 'swinging') {
      state.swingT += dt;
      if (!state.impact && state.swingT >= 0.2) resolveImpact();
      state.puckY = lerp(state.puckY, state.puckTarget, Math.min(1, dt * 9));
      if (state.swingT >= 0.55) {
        state.status = 'settle';
        state.settleT = 1.25;
      }
    } else if (state.status === 'settle') {
      state.settleT -= dt;
      state.puckY = lerp(state.puckY, state.puckTarget, Math.min(1, dt * 9));
      if (state.settleT <= 0) afterSwing();
    }
    const pct = round(state.power * 100);
    if (pct !== state.lastHudPower) {
      state.lastHudPower = pct;
      if (els.power) els.power.textContent = pct + '%';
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

  // ---------- drawing ----------
  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawBackground() {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#332342');
    g.addColorStop(0.65, '#4a2d55');
    g.addColorStop(1, '#2a1c33');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    // tent stripes
    ctx.save();
    ctx.globalAlpha = 0.09;
    ctx.fillStyle = '#ffd9b0';
    for (let i = 0; i < 12; i++) {
      ctx.beginPath();
      const x = i * 90 + (i % 2) * 30 - 40;
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 46, 0);
      ctx.lineTo(x + 110, H);
      ctx.lineTo(x + 64, H);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    // string lights
    ctx.strokeStyle = 'rgba(255, 235, 180, 0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 34);
    ctx.quadraticCurveTo(W / 2, 74, W, 34);
    ctx.stroke();
    for (let i = 0; i < 16; i++) {
      const t = i / 15;
      const x = t * W;
      const y = 34 + Math.sin(t * Math.PI) * 40;
      const colors = ['#ffd75e', '#ff8a6b', '#9be0ff'];
      ctx.fillStyle = colors[i % 3];
      ctx.beginPath();
      ctx.arc(x, y + 6, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    // crowd silhouette
    ctx.fillStyle = 'rgba(16, 10, 22, 0.5)';
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let i = 0; i < 18; i++) {
      const x = i * 52 + 10;
      const hgt = 26 + ((i * 7) % 10);
      ctx.lineTo(x, H - 40);
      ctx.arc(x + 16, H - 40, 16, Math.PI, 0);
      ctx.lineTo(x + 32, H - 40 + hgt * 0.2);
    }
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fill();
  }

  function drawMeter() {
    const x = 118;
    const yTop = 150;
    const height = 320;
    const width = 58;
    ctx.save();
    // frame
    ctx.fillStyle = 'rgba(12, 8, 18, 0.6)';
    roundRect(x - 12, yTop - 16, width + 24, height + 32, 16);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 250, 240, 0.14)';
    roundRect(x, yTop, width, height, 10);
    ctx.fill();
    // fill
    const fillH = height * state.power;
    const fillGrad = ctx.createLinearGradient(0, yTop + height, 0, yTop);
    fillGrad.addColorStop(0, '#8de08a');
    fillGrad.addColorStop(0.55, '#ffd75e');
    fillGrad.addColorStop(1, '#ff6b6b');
    ctx.fillStyle = fillGrad;
    roundRect(x + 4, yTop + height - fillH + 4, width - 8, Math.max(0, fillH - 8), 7);
    ctx.fill();
    // bell zone
    const zoneTop = yTop + height * (1 - state.cfg.bell);
    ctx.strokeStyle = '#ffe9a0';
    ctx.lineWidth = 3;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.moveTo(x - 6, zoneTop);
    ctx.lineTo(x + width + 6, zoneTop);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#ffe9a0';
    ctx.font = '700 13px Fredoka, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('BELL', x + width / 2, zoneTop - 10);
    // percent label
    ctx.fillStyle = '#fff7e6';
    ctx.font = '800 22px Fredoka, sans-serif';
    ctx.fillText(round(state.power * 100) + '%', x + width / 2, yTop + height + 42);
    ctx.restore();
  }

  function drawTower() {
    const cx = 590;
    const baseY = GROUND_Y;
    const topY = 150;
    // base
    ctx.save();
    ctx.fillStyle = '#7a4b2b';
    roundRect(cx - 120, baseY - 26, 240, 34, 10);
    ctx.fill();
    ctx.fillStyle = '#5d3720';
    roundRect(cx - 120, baseY + 4, 240, 12, 6);
    ctx.fill();
    // pole
    const poleW = 46;
    const poleGrad = ctx.createLinearGradient(cx - poleW / 2, 0, cx + poleW / 2, 0);
    poleGrad.addColorStop(0, '#c98a52');
    poleGrad.addColorStop(0.5, '#f2c489');
    poleGrad.addColorStop(1, '#b2743f');
    ctx.fillStyle = poleGrad;
    roundRect(cx - poleW / 2, topY + 30, poleW, baseY - topY - 50, 8);
    ctx.fill();
    // measurement marks
    ctx.strokeStyle = 'rgba(74, 44, 22, 0.5)';
    ctx.lineWidth = 2;
    for (let i = 0; i <= 10; i++) {
      const y = powerToY(i / 10);
      ctx.beginPath();
      ctx.moveTo(cx + poleW / 2 - 14, y);
      ctx.lineTo(cx + poleW / 2 + 4, y);
      ctx.stroke();
    }
    // puck
    const pY = state.puckY;
    ctx.fillStyle = '#d7dde8';
    roundRect(cx - 42, pY - 16, 84, 30, 12);
    ctx.fill();
    ctx.fillStyle = '#f4f7fb';
    roundRect(cx - 36, pY - 13, 60, 10, 5);
    ctx.fill();
    ctx.fillStyle = '#8e99ab';
    roundRect(cx - 42, pY + 6, 84, 8, 4);
    ctx.fill();
    // bell
    const shake = Math.sin(state.bellShake * 40) * state.bellShake * 8;
    ctx.save();
    ctx.translate(cx + shake, topY - 2);
    ctx.fillStyle = '#ffd75e';
    ctx.beginPath();
    ctx.moveTo(-30, 6);
    ctx.quadraticCurveTo(-26, -46, 0, -52);
    ctx.quadraticCurveTo(26, -46, 30, 6);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#f0b93e';
    roundRect(-34, 4, 68, 12, 6);
    ctx.fill();
    ctx.fillStyle = '#fff3c0';
    ctx.beginPath();
    ctx.arc(-8, -24, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(60, 40, 10, 0.4)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, -52);
    ctx.lineTo(0, -66);
    ctx.stroke();
    ctx.restore();
    // "HIT" plate
    ctx.fillStyle = 'rgba(255, 240, 200, 0.92)';
    ctx.beginPath(); ctx.roundRect(cx - 44, baseY - 64, 88, 28, 9); ctx.fill();
    ctx.fillStyle = '#6b3a12';
    ctx.font = '800 22px Fredoka, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('HIT!', cx, baseY - 44);
    ctx.restore();
  }

  function drawHammer() {
    // pivot bottom-left, swings when striking
    const px = 238;
    const py = 478;
    let angle = -0.95; // resting angle (radians, 0 = pointing right)
    if (state.status === 'swinging') {
      const t = clamp(state.swingT / 0.22, 0, 1);
      angle = lerp(-0.95, 0.35, 1 - Math.pow(1 - t, 2));
    } else if (state.status === 'settle') {
      angle = 0.35;
    }
    const len = 236;
    ctx.save();
    ctx.translate(px, py);
    // handle
    ctx.save();
    ctx.rotate(angle);
    ctx.fillStyle = '#a86f3e';
    roundRect(0, -9, len, 18, 8);
    ctx.fill();
    ctx.fillStyle = '#c98a52';
    roundRect(0, -6, len, 6, 3);
    ctx.fill();
    // mallet head
    const headX = len;
    ctx.fillStyle = '#6d7787';
    roundRect(headX - 18, -40, 52, 80, 14);
    ctx.fill();
    ctx.fillStyle = '#9aa6b8';
    roundRect(headX - 12, -34, 18, 68, 8);
    ctx.fill();
    ctx.fillStyle = '#4d5665';
    roundRect(headX + 22, -36, 12, 72, 6);
    ctx.fill();
    ctx.restore();
    // grip
    ctx.fillStyle = '#6b4526';
    ctx.beginPath();
    ctx.arc(0, 0, 17, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawParticles() {
    for (let i = 0; i < state.particles.length; i++) {
      const p = state.particles[i];
      ctx.globalAlpha = clamp(p.life, 0, 1);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawMessage() {
    if (state.msgTime <= 0 || !state.msg) return;
    ctx.save();
    ctx.globalAlpha = clamp(state.msgTime / 0.7, 0, 1);
    ctx.fillStyle = state.msgColor || '#fff';
    ctx.font = '800 30px Fredoka, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(10, 5, 15, 0.6)';
    ctx.shadowBlur = 14;
    ctx.fillText(state.msg, W / 2, 96);
    ctx.restore();
  }

  function draw() {
    if (!ctx) return;
    drawBackground();
    drawMeter();
    drawTower();
    drawHammer();
    drawParticles();
    drawMessage();
  }

  function setupInput() {
    if (els.canvas) {
      els.canvas.addEventListener('pointerdown', (ev) => {
        ev.preventDefault();
        strike();
      });
    }
    window.addEventListener('keydown', (ev) => {
      if (ev.code === 'Space' || ev.code === 'Enter') {
        ev.preventDefault();
        strike();
      }
    });
  }

  function init() {
    cacheEls();
    setupCanvas();
    setupInput();
    if (els.modalBtn) els.modalBtn.addEventListener('click', () => newGame(state.difficulty));
    if (typeof initGameFrame === 'function') {
      initGameFrame({
        title: 'Strongman Striker',
        emoji: '💪',
        difficulties: [
          { value: 'easy', label: 'Easy' },
          { value: 'medium', label: 'Medium' },
          { value: 'hard', label: 'Hard' }
        ],
        defaultDifficulty: 'easy',
        onDifficulty: (d) => newGame(d),
        onRestart: () => newGame(state.difficulty)
      });
    }
    newGame('easy');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.__sm = {
    state,
    newGame,
    strike,
    resolveImpact,
    update,
    draw,
    finish,
    afterSwing,
    spawnBellParticles,
    cfg: DIFFS,
    W,
    H,
    SWINGS,
    powerToY
  };
})();
