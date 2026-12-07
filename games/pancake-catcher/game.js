/* Pancake Catcher — slide the pan, catch pancakes, dodge the burnt ones */
(function () {
  'use strict';

  const W = 900;
  const H = 560;
  const BEST_KEY = 'best-pancake-catcher';
  const PAN_Y = 468;
  const PAN_W = 190;
  const PAN_H = 40;
  const RUN_TIME = 60;
  const LIVES = 3;

  const DIFFS = {
    easy: { time: 60, fall: 150, spawn: 900, burnt: 0.1, golden: 0.12, mult: 1.0 },
    medium: { time: 55, fall: 195, spawn: 740, burnt: 0.18, golden: 0.12, mult: 1.15 },
    hard: { time: 50, fall: 240, spawn: 600, burnt: 0.24, golden: 0.1, mult: 1.35 }
  };

  const state = {
    status: 'idle',
    difficulty: 'easy',
    cfg: DIFFS.easy,
    timeLeft: RUN_TIME,
    lives: LIVES,
    caught: 0,
    burntCaught: 0,
    dropped: 0,
    score: 0,
    best: 0,
    combo: 0,
    maxCombo: 0,
    panX: W / 2,
    targetX: W / 2,
    panTilt: 0,
    items: [],
    particles: [],
    steam: [],
    spawnTimer: 900,
    msg: '',
    msgColor: '#ffffff',
    msgTime: 0,
    shake: 0,
    lastTs: 0,
    raf: 0,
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
    els.time = $('stat-time');
    els.caught = $('stat-caught');
    els.lives = $('stat-lives');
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
    state.msgTime = seconds || 1.1;
  }

  function makeSteam() {
    state.steam = [];
    for (let i = 0; i < 3; i++) {
      state.steam.push({ x: W / 2 + rand(-160, 160), y: rand(60, 380), r: rand(16, 34), a: rand(0.06, 0.14), s: rand(6, 16) });
    }
  }

  function newGame(difficulty) {
    state.difficulty = difficulty || state.difficulty;
    const cfg = DIFFS[state.difficulty];
    state.cfg = cfg;
    state.status = 'playing';
    state.timeLeft = cfg.time;
    state.lives = LIVES;
    state.caught = 0;
    state.burntCaught = 0;
    state.dropped = 0;
    state.score = 0;
    state.combo = 0;
    state.maxCombo = 0;
    state.panX = W / 2;
    state.targetX = W / 2;
    state.panTilt = 0;
    state.items = [];
    state.particles = [];
    state.spawnTimer = 700;
    state.msg = '';
    state.msgTime = 0;
    state.shake = 0;
    state.lastHudTime = -1;
    makeSteam();
    setMsg('Catch the pancakes!', '#ffe9c2', 1.4);
    if (els.hint) els.hint.textContent = 'Move the pointer, arrow keys or A/D to slide the pan — catch pancakes, dodge the burnt ones!';
    hideModal();
    updateHud();
    startLoop();
  }

  function hideModal() {
    if (typeof window.hideModal === 'function') window.hideModal();
    if (els.modal) els.modal.classList.add('hidden');
  }

  function updateHud() {
    if (!els.time) return;
    els.time.textContent = Math.max(0, state.timeLeft).toFixed(1) + 's';
    els.caught.textContent = String(state.caught);
    els.lives.textContent = '❤️'.repeat(state.lives) + '🤍'.repeat(Math.max(0, LIVES - state.lives));
    els.score.textContent = String(state.score);
    els.best.textContent = String(Math.max(state.best, state.score));
  }

  function panBounds() {
    return { left: 30 + PAN_W / 2, right: W - 30 - PAN_W / 2 };
  }

  function steerTo(x) {
    const b = panBounds();
    state.targetX = clamp(x, b.left, b.right);
  }

  function steerBy(dx) {
    const b = panBounds();
    state.targetX = clamp(state.targetX + dx, b.left, b.right);
  }

  function spawnItem() {
    const r = Math.random();
    let kind = 'pancake';
    if (r < state.cfg.burnt) kind = 'burnt';
    else if (r < state.cfg.burnt + state.cfg.golden) kind = 'golden';
    const x = rand(70, W - 70);
    state.items.push({
      kind: kind,
      x: x,
      y: -40,
      vy: state.cfg.fall * (kind === 'golden' ? 1.12 : 1) * rand(0.9, 1.15),
      spin: rand(-2.2, 2.2),
      angle: rand(0, Math.PI * 2),
      r: kind === 'golden' ? 30 : 28,
      wobble: rand(0, Math.PI * 2),
      caught: false
    });
  }

  function catchItem(item) {
    item.caught = true;
    if (item.kind === 'burnt') {
      state.lives -= 1;
      state.combo = 0;
      state.burntCaught += 1;
      state.shake = 0.5;
      setMsg('Yuck — burnt pancake!', '#ffd0d0', 1.1);
      if (!reducedMotion) burstParticles(item.x, item.y, '#7a5137', 12);
    } else if (item.kind === 'golden') {
      state.caught += 1;
      state.combo += 1;
      state.maxCombo = Math.max(state.maxCombo, state.combo);
      const gain = round((150 + state.combo * 15) * state.cfg.mult);
      state.score += gain;
      setMsg('✨ Golden pancake! +' + gain, '#ffe9a0', 1.1);
      if (!reducedMotion) burstParticles(item.x, item.y, '#ffd75e', 14);
      if (typeof burstConfetti === 'function') burstConfetti({ x: item.x, y: item.y, count: 16 });
    } else {
      state.caught += 1;
      state.combo += 1;
      state.maxCombo = Math.max(state.maxCombo, state.combo);
      const gain = round((50 + state.combo * 10) * state.cfg.mult);
      state.score += gain;
      setMsg('Catch! +' + gain, '#d6ffd6', 0.8);
      if (!reducedMotion) burstParticles(item.x, item.y, '#f9d9a8', 8);
    }
    updateHud();
  }

  function dropItem(item) {
    if (item.kind === 'burnt') {
      state.combo += 1;
      state.maxCombo = Math.max(state.maxCombo, state.combo);
      setMsg('Phew — let it fall!', '#d6ffd6', 0.7);
      return;
    }
    state.lives -= 1;
    state.combo = 0;
    state.dropped += 1;
    state.shake = 0.4;
    setMsg('Missed one!', '#ffd0d0', 0.9);
    if (!reducedMotion) burstParticles(item.x, PAN_Y + 30, '#f3d9b0', 8);
    updateHud();
  }

  function burstParticles(x, y, color, count) {
    for (let i = 0; i < count; i++) {
      state.particles.push({
        x: x + rand(-12, 12),
        y: y + rand(-6, 6),
        vx: rand(-120, 120),
        vy: rand(-180, -40),
        life: rand(0.35, 0.8),
        size: rand(2, 5),
        color: color
      });
    }
  }

  function finish() {
    state.status = 'over';
    state.best = Math.max(state.best, state.score);
    saveBest();
    updateHud();
    const score = state.score;
    let title = '🥞 Nice Flipping!';
    let text = 'You caught ' + state.caught + ' pancakes for ' + score + ' points.';
    if (score >= 1600) {
      title = '🏆 Pancake Master!';
      text = 'Short-order hero — ' + score + ' points and ' + state.caught + ' pancakes!';
      if (typeof burstConfetti === 'function') burstConfetti();
    } else if (score >= 800) {
      title = '🎉 Great Breakfast!';
      text = 'Tasty work — ' + score + ' points with a best combo of ' + state.maxCombo + '!';
      if (typeof burstConfetti === 'function') burstConfetti();
    }
    if (els.modalTitle) els.modalTitle.textContent = title;
    if (els.modalText) els.modalText.textContent = text;
    if (typeof showModal === 'function') showModal(title, text, 'Play Again', () => newGame(state.difficulty));
    if (els.hint) els.hint.textContent = 'Press Play Again to catch another batch.';
  }

  function update(dt) {
    if (state.status !== 'playing') return;
    state.timeLeft -= dt;
    if (state.timeLeft <= 0) {
      state.timeLeft = 0;
      finish();
      return;
    }
    if (state.lives <= 0) {
      finish();
      return;
    }

    // pan follow
    const b = panBounds();
    const tx = clamp(state.targetX, b.left, b.right);
    const dx = tx - state.panX;
    const move = clamp(dx, -640 * dt, 640 * dt);
    state.panX = clamp(state.panX + move, b.left, b.right);
    state.panTilt = clamp(move / Math.max(dt * 640, 0.001), -1, 1);

    // spawn
    state.spawnTimer -= dt * 1000;
    if (state.spawnTimer <= 0) {
      spawnItem();
      state.spawnTimer = state.cfg.spawn * rand(0.85, 1.18);
    }

    // items
    const panLeft = state.panX - PAN_W / 2;
    const panRight = state.panX + PAN_W / 2;
    for (let i = state.items.length - 1; i >= 0; i--) {
      const it = state.items[i];
      it.y += it.vy * dt;
      it.angle += it.spin * dt;
      it.wobble += dt * 2;
      const catchLine = PAN_Y - 14;
      if (!it.caught && it.y + it.r >= catchLine && it.y - it.r <= catchLine + PAN_H) {
        if (it.x >= panLeft - 6 && it.x <= panRight + 6) {
          catchItem(it);
          state.items.splice(i, 1);
          continue;
        }
      }
      if (it.y > H + 60) {
        dropItem(it);
        state.items.splice(i, 1);
        continue;
      }
    }

    // particles
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 620 * dt;
      p.life -= dt;
      if (p.life <= 0) state.particles.splice(i, 1);
    }
    if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 1.8);
    if (state.msgTime > 0) state.msgTime -= dt;

    const sec = Math.floor(state.timeLeft * 10);
    if (sec !== state.lastHudTime) {
      state.lastHudTime = sec;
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

  function drawBackground() {
    if (!ctx) return;
    const wall = ctx.createLinearGradient(0, 0, 0, H);
    wall.addColorStop(0, '#ffe4bf');
    wall.addColorStop(1, '#ffd3a1');
    ctx.fillStyle = wall;
    ctx.fillRect(0, 0, W, H);

    // wall tiles
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 2;
    for (let x = 0; x < W; x += 90) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 400);
      ctx.stroke();
    }
    for (let y = 0; y < 400; y += 90) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }

    // window
    ctx.fillStyle = '#bfe3f9';
    roundRect(628, 62, 208, 158, 16);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 8;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(732, 62);
    ctx.lineTo(732, 220);
    ctx.moveTo(628, 141);
    ctx.lineTo(836, 141);
    ctx.stroke();
    // window sun
    ctx.fillStyle = '#ffe08a';
    ctx.beginPath();
    ctx.arc(690, 100, 18, 0, Math.PI * 2);
    ctx.fill();

    // shelf with jars
    ctx.fillStyle = '#c98f5a';
    roundRect(92, 128, 210, 12, 5);
    ctx.fill();
    const jarColors = ['#ffb4a8', '#ffd98a', '#b7e2a5'];
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = jarColors[i];
      roundRect(118 + i * 60, 78, 42, 50, 9);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      roundRect(124 + i * 60, 84, 30, 12, 5);
      ctx.fill();
    }

    // counter
    const counter = ctx.createLinearGradient(0, 470, 0, H);
    counter.addColorStop(0, '#e7b47c');
    counter.addColorStop(1, '#cf9257');
    ctx.fillStyle = counter;
    roundRect(0, 472, W, H - 472, 20);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fillRect(0, 472, W, 6);

    // steam
    for (let i = 0; i < state.steam.length; i++) {
      const s = state.steam[i];
      s.y -= s.s * 0.02;
      if (s.y < -30) { s.y = 560; s.x = rand(60, W - 60); }
      ctx.fillStyle = 'rgba(255, 255, 255, ' + s.a + ')';
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawPancake(x, y, angle, r, kind) {
    if (!ctx) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.fillStyle = 'rgba(120, 70, 30, 0.18)';
    ctx.beginPath();
    ctx.ellipse(4, 5, r, r * 0.72, 0, 0, Math.PI * 2);
    ctx.fill();
    let base = '#f6c987';
    let edge = '#e8a860';
    if (kind === 'burnt') { base = '#a5703f'; edge = '#6d4526'; }
    if (kind === 'golden') { base = '#ffd96e'; edge = '#f2b53c'; }
    ctx.fillStyle = base;
    ctx.beginPath();
    ctx.ellipse(0, 0, r, r * 0.72, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = edge;
    ctx.beginPath();
    ctx.ellipse(0, 0, r, r * 0.72, 0, Math.PI * 0.15, Math.PI * 0.85);
    ctx.fill();
    // butter pat
    if (kind !== 'burnt') {
      ctx.fillStyle = '#fff3b8';
      roundRect(-r * 0.32, -r * 0.22, r * 0.62, r * 0.34, 5);
      ctx.fill();
    }
    if (kind === 'burnt') {
      ctx.fillStyle = '#4a2f1a';
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.arc(-r * 0.4 + i * r * 0.26, -r * 0.1 + (i % 2) * 7, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawPan() {
    if (!ctx) return;
    const x = state.panX;
    ctx.save();
    ctx.translate(x, PAN_Y);
    ctx.rotate(state.panTilt * 0.06);
    // stack of caught pancakes
    const stack = Math.min(4, Math.floor(state.combo / 2));
    for (let i = 0; i < stack; i++) {
      ctx.fillStyle = '#f2c088';
      ctx.beginPath();
      ctx.ellipse(0, -6 - i * 5, 62 - i * 2, 12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e0a25f';
      ctx.beginPath();
      ctx.ellipse(0, -8 - i * 5, 62 - i * 2, 12, 0, Math.PI * 0.1, Math.PI * 0.9);
      ctx.fill();
    }
    // handle (right side)
    ctx.fillStyle = '#3f3b3b';
    roundRect(88, 2, 76, 16, 8);
    ctx.fill();
    ctx.fillStyle = '#4c4747';
    roundRect(160, 0, 14, 20, 7);
    ctx.fill();
    // pan body
    ctx.fillStyle = '#33302f';
    roundRect(-96, 0, 192, 36, 18);
    ctx.fill();
    ctx.fillStyle = '#4a4543';
    roundRect(-92, 3, 184, 14, 9);
    ctx.fill();
    // rim highlight
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-84, 8);
    ctx.lineTo(84, 8);
    ctx.stroke();
    ctx.restore();
  }

  function drawParticles() {
    if (!ctx) return;
    for (let i = 0; i < state.particles.length; i++) {
      const p = state.particles[i];
      ctx.globalAlpha = clamp(p.life * 1.5, 0, 1);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawMessage() {
    if (!ctx || state.msgTime <= 0 || !state.msg) return;
    ctx.save();
    ctx.globalAlpha = clamp(state.msgTime / 0.6, 0, 1);
    ctx.font = '700 26px Fredoka, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const tw = ctx.measureText(state.msg).width;
    ctx.fillStyle = 'rgba(70, 40, 20, 0.55)';
    roundRect(W / 2 - tw / 2 - 18, 86, tw + 36, 44, 22);
    ctx.fill();
    ctx.fillStyle = state.msgColor;
    ctx.fillText(state.msg, W / 2, 109);
    ctx.restore();
  }

  function drawHudExtras() {
    if (!ctx) return;
    // combo meter
    if (state.combo > 0) {
      ctx.fillStyle = 'rgba(70, 40, 20, 0.45)';
      roundRect(24, 22, 180, 44, 14);
      ctx.fill();
      ctx.fillStyle = '#ffe9c2';
      ctx.font = '700 20px Fredoka, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('COMBO x' + state.combo, 40, 52);
    }
  }

  function draw() {
    if (!ctx) return;
    ctx.save();
    if (state.shake > 0) {
      ctx.translate(rand(-5, 5) * state.shake, rand(-3, 3) * state.shake);
    }
    drawBackground();
    for (let i = 0; i < state.items.length; i++) {
      const it = state.items[i];
      drawPancake(it.x, it.y, it.angle, it.r, it.kind);
    }
    drawPan();
    drawParticles();
    drawHudExtras();
    drawMessage();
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
      if (state.status !== 'playing') return;
      steerTo(pointerX(ev));
    });
    canvas.addEventListener('pointerdown', (ev) => {
      if (state.status !== 'playing') return;
      steerTo(pointerX(ev));
      ev.preventDefault();
    });
    window.addEventListener('keydown', (ev) => {
      if (state.status !== 'playing') return;
      if (ev.key === 'ArrowLeft' || ev.key === 'a' || ev.key === 'A') { steerBy(-72); ev.preventDefault(); }
      else if (ev.key === 'ArrowRight' || ev.key === 'd' || ev.key === 'D') { steerBy(72); ev.preventDefault(); }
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
      title: 'Pancake Catcher',
      emoji: '🥞',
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

  window.__pc = {
    state,
    init,
    newGame,
    update,
    draw,
    steerTo,
    steerBy,
    spawnItem,
    catchItem,
    dropItem,
    finish,
    cfg: DIFFS,
    W,
    H,
    PAN_Y,
    PAN_W,
    RUN_TIME,
    LIVES
  };

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => init('easy'));
    } else {
      init('easy');
    }
  }
})();
