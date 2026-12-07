/* Skydiving — freefall through golden rings and stick the landing. */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const BEST_KEY = 'best-skydiving';
  const W = 900;
  const H = 560;
  const PLAYER_Y = 300;
  const ALT_START = 4000;
  const RING_SCALE = 0.55;
  const JUMPS = 3;

  const DIFFS = {
    easy: { fall: 300, rings: 8, ringR: 62, wind: 0, zoneR: 112, mult: 1.0, label: 'Easy' },
    medium: { fall: 330, rings: 10, ringR: 54, wind: 32, zoneR: 96, mult: 1.15, label: 'Medium' },
    hard: { fall: 360, rings: 12, ringR: 47, wind: 62, zoneR: 82, mult: 1.35, label: 'Hard' }
  };

  let els = {};
  function cacheEls() {
    els = {
      jump: $('stat-jump'),
      rings: $('stat-rings'),
      alt: $('stat-alt'),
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
  function rand(min, max) { return min + Math.random() * (max - min); }
  function round(n) { return Math.round(n); }

  const state = {
    status: 'idle',
    difficulty: 'easy',
    cfg: DIFFS.easy,
    jump: 1,
    rings: [],
    ringsPassed: 0,
    score: 0,
    best: readBest(),
    alt: ALT_START,
    fallRate: 0,
    playerX: W / 2,
    targetX: W / 2,
    wind: 0,
    time: 0,
    clouds: [],
    msg: '',
    msgColor: '#fff',
    msgTime: 0,
    landedTimer: 0,
    shake: 0,
    raf: 0,
    lastTs: 0,
    lastHudAlt: -1,
    trail: []
  };

  function setMsg(text, color, time) {
    state.msg = text;
    state.msgColor = color || '#fff';
    state.msgTime = time || 1.2;
  }

  function makeClouds() {
    const clouds = [];
    for (let i = 0; i < 14; i++) {
      clouds.push({
        x: rand(-60, W + 120),
        y: rand(-200, H + 200),
        scale: rand(0.55, 1.5),
        depth: rand(0.35, 1)
      });
    }
    return clouds;
  }

  function makeRings(cfg) {
    const rings = [];
    const spacing = 3400 / cfg.rings;
    let lastX = W / 2;
    for (let i = 0; i < cfg.rings; i++) {
      let x = lastX + rand(-260, 260);
      x = clamp(x, 130, W - 130);
      lastX = x;
      rings.push({
        x: x,
        alt: ALT_START - 450 - i * spacing,
        r: cfg.ringR,
        passed: false,
        missed: false,
        flash: 0
      });
    }
    return rings;
  }

  function startJump() {
    const cfg = DIFFS[state.difficulty];
    state.cfg = cfg;
    state.status = 'jumping';
    state.alt = ALT_START;
    state.fallRate = cfg.fall;
    state.rings = makeRings(cfg);
    state.ringsPassed = 0;
    state.playerX = W / 2 + rand(-90, 90);
    state.targetX = state.playerX;
    state.wind = rand(-cfg.wind, cfg.wind);
    state.time = 0;
    state.landedTimer = 0;
    state.trail = [];
    state.clouds = makeClouds();
    setMsg('Jump ' + state.jump + ' — fly through the golden rings!', '#ffffff', 1.6);
    updateHud();
  }

  function newGame(difficulty) {
    state.difficulty = difficulty || state.difficulty;
    state.jump = 1;
    state.score = 0;
    hideModal();
    if (els.hint) els.hint.textContent = 'Steer with the pointer, arrow keys or A/D — fly through every golden ring and land on the target!';
    startJump();
    startLoop();
  }

  function updateHud() {
    if (!els.jump) return;
    els.jump.textContent = Math.min(state.jump, JUMPS) + '/' + JUMPS;
    els.rings.textContent = state.ringsPassed + '/' + state.cfg.rings;
    els.alt.textContent = Math.max(0, round(state.alt)) + 'm';
    els.score.textContent = String(state.score);
    els.best.textContent = String(Math.max(state.best, state.score));
  }

  function passRing(ring) {
    ring.passed = true;
    ring.flash = 1;
    state.ringsPassed += 1;
    const gain = round(100 * state.cfg.mult);
    state.score += gain;
    setMsg('✨ Ring ' + state.ringsPassed + ' — +' + gain + '!', '#ffe9a0', 1.0);
    updateHud();
  }

  function missRing(ring) {
    ring.missed = true;
    setMsg('Missed a ring — keep steering!', '#ffd0d0', 0.9);
  }

  function land() {
    const cfg = state.cfg;
    const d = Math.abs(state.playerX - W / 2);
    if (d < cfg.zoneR) {
      const bonus = round((1 - d / cfg.zoneR) * 220 * cfg.mult) + round(60 * cfg.mult);
      state.score += bonus;
      setMsg('🎯 Perfect landing! +' + bonus, '#ffe9a0', 1.8);
    } else {
      setMsg('Landed off the target — no landing bonus.', '#ffd0d0', 1.5);
    }
    state.status = 'landed';
    state.landedTimer = 1.5;
    updateHud();
  }

  function afterLanding() {
    if (state.jump >= JUMPS) {
      finish();
      return;
    }
    state.jump += 1;
    startJump();
  }

  function finish() {
    state.status = 'over';
    state.best = Math.max(state.best, state.score);
    saveBest();
    updateHud();
    const score = state.score;
    let title = '🪂 Nice Jump!';
    let text = 'You scored ' + score + ' points in three jumps. Try to land closer to the middle!';
    if (score >= 2500) {
      title = '🏆 Sky Ace!';
      text = 'Amazing skydiving — ' + score + ' points! The sky is yours.';
      if (typeof burstConfetti === 'function') burstConfetti();
    } else if (score >= 1200) {
      title = '🎉 Smooth Landing!';
      text = 'Great flying — ' + score + ' points. Aim for every ring and the bullseye!';
      if (typeof burstConfetti === 'function') burstConfetti();
    }
    if (els.modalTitle) els.modalTitle.textContent = title;
    if (els.modalText) els.modalText.textContent = text;
    if (typeof showModal === 'function') showModal(title, text, 'Play Again', () => newGame(state.difficulty));
    if (els.hint) els.hint.textContent = 'Press Play Again for another skydive.';
  }

  function hideModal() {
    if (typeof window.hideModal === 'function') window.hideModal();
    if (els.modal) els.modal.classList.add('hidden');
  }

  function steerTo(x) {
    state.targetX = clamp(x, 70, W - 70);
  }

  function update(dt) {
    if (state.msgTime > 0) state.msgTime -= dt;
    for (let i = 0; i < state.rings.length; i++) {
      if (state.rings[i].flash > 0) state.rings[i].flash = Math.max(0, state.rings[i].flash - dt * 2);
    }
    if (state.status !== 'jumping') {
      if (state.status === 'landed') {
        state.landedTimer -= dt;
        if (state.landedTimer <= 0) afterLanding();
      }
      return;
    }
    state.time += dt;

    // Parachute slows the last stretch of the fall.
    const chute = state.alt < 900;
    const rate = state.fallRate * (chute ? 0.6 : 1);
    const prevAlt = state.alt;
    state.alt -= rate * dt;

    // Steering.
    const accel = 520;
    const diff = state.targetX - state.playerX;
    if (Math.abs(diff) > 3) state.playerX += clamp(diff, -accel * dt, accel * dt);
    state.playerX += state.wind * dt * 0.6;
    state.playerX = clamp(state.playerX, 60, W - 60);
    if (state.trail.length > 26) state.trail.shift();
    state.trail.push({ x: state.playerX + rand(-7, 7), y: PLAYER_Y + 30 + rand(-4, 4), life: 1 });

    // Ring crossings.
    for (let i = 0; i < state.rings.length; i++) {
      const ring = state.rings[i];
      if (ring.passed || ring.missed) continue;
      if (prevAlt > ring.alt && state.alt <= ring.alt) {
        if (Math.abs(state.playerX - ring.x) <= ring.r * 0.85) passRing(ring);
        else missRing(ring);
      }
    }

    // Clouds drift down slowly as we fall.
    for (let i = 0; i < state.clouds.length; i++) {
      const c = state.clouds[i];
      c.y += rate * dt * 0.06 * c.depth;
      if (c.y > H + 160) {
        c.y = -180;
        c.x = rand(-60, W + 120);
        c.scale = rand(0.55, 1.5);
      }
    }

    if (state.alt <= 0) {
      state.alt = 0;
      state.playerX = clamp(state.playerX, 90, W - 90);
      land();
    }
    const altSec = Math.round(state.alt / 10);
    if (altSec !== state.lastHudAlt) {
      state.lastHudAlt = altSec;
      updateHud();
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
  function skyColors() {
    const t = clamp(state.alt / ALT_START, 0, 1);
    const top = [46, 116, 196];
    const bottom = [120, 178, 226];
    const lowTop = [96, 170, 228];
    const lowBottom = [206, 232, 246];
    const mix = (a, b, k) => Math.round(a + (b - a) * k);
    const topC = [mix(lowTop[0], top[0], t), mix(lowTop[1], top[1], t), mix(lowTop[2], top[2], t)];
    const botC = [mix(lowBottom[0], bottom[0], t), mix(lowBottom[1], bottom[1], t), mix(lowBottom[2], bottom[2], t)];
    return { top: `rgb(${topC.join(',')})`, bottom: `rgb(${botC.join(',')})` };
  }

  function drawSky() {
    const c = skyColors();
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, c.top);
    g.addColorStop(1, c.bottom);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = '#fff7c9';
    ctx.beginPath();
    ctx.arc(760, 92, 44, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.18;
    ctx.beginPath();
    ctx.arc(760, 92, 70, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawCloud(x, y, scale) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
    ctx.beginPath();
    ctx.arc(0, 0, 26, 0, Math.PI * 2);
    ctx.arc(30, -8, 20, 0, Math.PI * 2);
    ctx.arc(54, 4, 24, 0, Math.PI * 2);
    ctx.arc(-28, 8, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawClouds() {
    for (let i = 0; i < state.clouds.length; i++) {
      drawCloud(state.clouds[i].x, state.clouds[i].y, state.clouds[i].scale);
    }
  }

  function drawGround() {
    if (state.alt > 700) return;
    const k = 1 - state.alt / 700;
    const fieldY = H - 60 - k * 90;
    ctx.save();
    ctx.fillStyle = '#7cbf6f';
    ctx.beginPath();
    ctx.moveTo(0, H);
    ctx.lineTo(0, fieldY + 46);
    ctx.quadraticCurveTo(W / 2, fieldY - 30, W, fieldY + 46);
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#63a957';
    for (let i = 0; i < 12; i++) {
      const gx = i * 80 + 20;
      ctx.beginPath();
      ctx.ellipse(gx, fieldY + 90 + (i % 2) * 14, 40, 10, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // landing target
    const ty = fieldY + 74;
    const zr = state.cfg.zoneR;
    ctx.globalAlpha = k;
    const rings = [[zr, '#ef6a4a'], [zr * 0.72, '#fff4e4'], [zr * 0.44, '#ef6a4a'], [zr * 0.18, '#fff4e4']];
    rings.forEach((r) => {
      ctx.fillStyle = r[1];
      ctx.beginPath();
      ctx.ellipse(W / 2, ty, r[0], r[0] * 0.3, 0, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(W / 2, ty, zr + 8, (zr + 8) * 0.3, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  function drawRings() {
    for (let i = 0; i < state.rings.length; i++) {
      const ring = state.rings[i];
      if (ring.passed || ring.missed) continue;
      const screenY = PLAYER_Y - (ring.alt - state.alt) * RING_SCALE;
      if (screenY < -80 || screenY > H + 80) continue;
      const alpha = screenY < 0 ? 1 - (-screenY) / 80 : screenY > H ? 1 - (screenY - H) / 80 : 1;
      const near = clamp(1 - Math.abs(ring.alt - state.alt) / 800, 0.35, 1);
      ctx.save();
      ctx.globalAlpha = clamp(alpha, 0, 1);
      ctx.translate(ring.x, screenY);
      // hoop glow
      ctx.shadowColor = 'rgba(255, 214, 90, 0.9)';
      ctx.shadowBlur = 18 * near;
      ctx.strokeStyle = '#ffd75e';
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.arc(0, 0, ring.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, ring.r - 8, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255, 224, 130, 0.10)';
      ctx.beginPath();
      ctx.arc(0, 0, ring.r - 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawSkydiver() {
    const x = state.playerX;
    const y = PLAYER_Y;
    const chute = state.alt < 900;
    ctx.save();
    // trail
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    for (let i = 0; i < state.trail.length; i++) {
      const t = state.trail[i];
      ctx.globalAlpha = (i / state.trail.length) * 0.45;
      ctx.beginPath();
      ctx.arc(t.x, t.y - 8, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    if (chute) {
      // parachute canopy
      ctx.fillStyle = '#ff8a6b';
      ctx.beginPath();
      ctx.ellipse(x, y - 96, 74, 40, 0, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = '#ffd66b';
      ctx.beginPath();
      ctx.ellipse(x - 24, y - 96, 22, 32, 0, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = '#8fd3ff';
      ctx.beginPath();
      ctx.ellipse(x + 26, y - 96, 22, 32, 0, Math.PI, 0);
      ctx.fill();
      ctx.strokeStyle = 'rgba(70, 60, 40, 0.65)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x - 62, y - 92); ctx.lineTo(x - 10, y - 34);
      ctx.moveTo(x + 62, y - 92); ctx.lineTo(x + 10, y - 34);
      ctx.moveTo(x - 20, y - 130); ctx.lineTo(x - 6, y - 34);
      ctx.moveTo(x + 22, y - 128); ctx.lineTo(x + 6, y - 34);
      ctx.stroke();
    }
    // body
    ctx.fillStyle = '#ef6a4a';
    roundRect(x - 14, y - 18, 28, 40, 12);
    ctx.fill();
    ctx.fillStyle = '#2f3d50';
    ctx.beginPath();
    ctx.arc(x, y - 48, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#9be0ff';
    ctx.fillRect(x - 11, y - 52, 22, 9);
    // arms / legs
    ctx.strokeStyle = '#ef6a4a';
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    const wave = Math.sin(state.time * 6) * 6;
    ctx.beginPath();
    ctx.moveTo(x - 12, y - 8); ctx.lineTo(x - 40, y - 20 + wave);
    ctx.moveTo(x + 12, y - 8); ctx.lineTo(x + 40, y - 20 - wave);
    ctx.moveTo(x - 8, y + 18); ctx.lineTo(x - 24, y + 44 - wave * 0.6);
    ctx.moveTo(x + 8, y + 18); ctx.lineTo(x + 26, y + 42 + wave * 0.6);
    ctx.stroke();
    if (!chute) {
      // goggles shine
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.beginPath();
      ctx.arc(x - 5, y - 48, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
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

  function drawWind() {
    if (!state.cfg.wind) return;
    const strength = Math.abs(state.wind);
    if (strength < 4) return;
    const dir = state.wind > 0 ? 1 : -1;
    ctx.save();
    ctx.translate(78, 54);
    ctx.fillStyle = 'rgba(20, 42, 60, 0.45)';
    roundRect(-48, -25, 146, 50, 15);
    ctx.fill();
    ctx.fillStyle = '#e8f6ff';
    ctx.font = '600 15px Fredoka, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('Wind', -32, 0);
    const len = 12 + strength * 0.75;
    ctx.strokeStyle = strength > 45 ? '#ffb4a2' : '#c7e9ff';
    ctx.fillStyle = ctx.strokeStyle;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(12, 0);
    ctx.lineTo(12 + len * dir, 0);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(12 + len * dir, 0);
    ctx.lineTo(12 + len * dir - 9 * dir, -7);
    ctx.lineTo(12 + len * dir - 9 * dir, 7);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawMessage() {
    if (state.msgTime <= 0 || !state.msg) return;
    ctx.save();
    ctx.globalAlpha = clamp(state.msgTime / 0.7, 0, 1);
    ctx.font = '700 30px Fredoka, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const tw = ctx.measureText(state.msg).width;
    ctx.fillStyle = 'rgba(18, 38, 62, 0.52)';
    ctx.beginPath();
    ctx.roundRect(W / 2 - tw / 2 - 22, 120 - 26, tw + 44, 52, 26);
    ctx.fill();
    ctx.fillStyle = state.msgColor || '#fff';
    ctx.shadowColor = 'rgba(10, 25, 45, 0.35)';
    ctx.shadowBlur = 8;
    ctx.fillText(state.msg, W / 2, 120);
    ctx.restore();
  }

  function draw() {
    if (!ctx) return;
    drawSky();
    drawClouds();
    if (state.alt < 700) drawGround();
    drawRings();
    drawSkydiver();
    drawWind();
    drawMessage();
  }

  // ---------- input ----------
  function pointerX(ev) {
    if (!els.canvas) return state.targetX;
    const rect = els.canvas.getBoundingClientRect();
    return (ev.clientX - rect.left) * (W / rect.width);
  }

  function setupInput() {
    if (els.canvas) {
      els.canvas.addEventListener('pointermove', (ev) => {
        if (state.status !== 'jumping') return;
        steerTo(pointerX(ev));
      });
      els.canvas.addEventListener('pointerdown', (ev) => {
        if (state.status !== 'jumping') return;
        steerTo(pointerX(ev));
      });
    }
    window.addEventListener('keydown', (ev) => {
      if (state.status !== 'jumping') return;
      if (ev.key === 'ArrowLeft' || ev.key === 'a' || ev.key === 'A') { ev.preventDefault(); steerTo(state.playerX - 90); }
      if (ev.key === 'ArrowRight' || ev.key === 'd' || ev.key === 'D') { ev.preventDefault(); steerTo(state.playerX + 90); }
    });
  }

  function init() {
    cacheEls();
    setupCanvas();
    setupInput();
    if (els.modalBtn) els.modalBtn.addEventListener('click', () => newGame(state.difficulty));
    if (typeof initGameFrame === 'function') {
      initGameFrame({
        title: 'Skydiving',
        emoji: '🪂',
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

  window.__sd = {
    state,
    newGame,
    startJump,
    update,
    draw,
    land,
    finish,
    steerTo,
    passRing,
    cfg: DIFFS,
    W,
    H,
    ALT_START,
    PLAYER_Y,
    JUMPS,
    RING_SCALE
  };
})();
