'use strict';

/* Horseshoes — charge, throw, and ring the stake. */
(function () {
  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');
  const W = 900;
  const H = 560;

  const BEST_KEY = 'best-horseshoes';
  const GROUND_Y = 452;
  const THROW_X = 150;
  const THROW_Y = GROUND_Y - 12;
  const GRAVITY = 980;
  const ANGLE = 0.9; // ~51.6 degrees
  const RINGER_R = 30;
  const LEAN_R = 78;

  const DIFFS = {
    easy: { throws: 5, windMax: 0.18, mult: 1.0 },
    medium: { throws: 5, windMax: 0.36, mult: 1.2 },
    hard: { throws: 5, windMax: 0.6, mult: 1.5 }
  };

  const state = {
    status: 'idle',
    diffKey: 'easy',
    phase: 'ready', // ready | charging | flying | settled | over
    difficulty: DIFFS.easy,
    throwsLeft: 5,
    score: 0,
    best: 0,
    power: 0,
    stakeX: 520,
    wind: 0,
    shoe: null,
    trail: [],
    landed: [],
    floating: [],
    particles: [],
    msg: '',
    msgColor: '#fff',
    msgTime: 0,
    lastText: '—',
    timer: 0,
    shake: 0
  };

  let best = 0;
  try { best = parseInt(localStorage.getItem(BEST_KEY), 10) || 0; } catch (err) { best = 0; }
  state.best = best;

  const rand = (lo, hi) => lo + Math.random() * (hi - lo);
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  function el(id) { return document.getElementById(id); }

  function init() {
    state.status = 'playing';
    state.phase = 'ready';
    state.throwsLeft = state.difficulty.throws;
    state.score = 0;
    state.power = 0;
    state.shoe = null;
    state.trail = [];
    state.landed = [];
    state.floating = [];
    state.particles = [];
    state.msg = '';
    state.msgTime = 0;
    state.lastText = '—';
    state.shake = 0;
    state.best = best;
    state.stakeX = rand(300, 520);
    state.wind = rand(-state.difficulty.windMax, state.difficulty.windMax);
    state.timer = 0;
    updateHud();
  }

  function newGame(difficultyKey) {
    const key = difficultyKey || state.diffKey || 'easy';
    state.diffKey = key;
    state.difficulty = DIFFS[key] || DIFFS.easy;
    init();
  }

  function updateHud() {
    el('stat-throws').textContent = state.throwsLeft;
    el('stat-wind').textContent = (state.wind >= 0 ? '→ ' : '← ') + Math.abs(state.wind).toFixed(1);
    el('stat-score').textContent = state.score;
    el('stat-best').textContent = Math.max(state.best, state.score);
    el('stat-last').textContent = state.lastText;
  }

  function setMessage(text, color, hold) {
    state.msg = text;
    state.msgColor = color || '#fff';
    state.msgTime = hold || 1.6;
  }

  function chargeStart() {
    if (state.status !== 'playing') return;
    if (state.phase !== 'ready') return;
    state.phase = 'charging';
    state.power = 0;
    state.timer = 0;
  }

  function chargeEnd() {
    if (state.status !== 'playing' || state.phase !== 'charging') return;
    state.phase = 'flying';
    const speed = 470 + state.power * 300;
    const vx = Math.cos(ANGLE) * speed;
    const vy = -Math.sin(ANGLE) * speed;
    state.shoe = {
      x: THROW_X + 14, y: THROW_Y - 16,
      vx, vy, t: 0, spin: 0,
      started: true
    };
    state.trail = [];
    state.power = 0;
  }

  function update(dt) {
    if (state.status !== 'playing') return;
    if (dt > 0.05) dt = 0.05;

    if (state.msgTime > 0) state.msgTime -= dt;
    if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 3);

    if (state.phase === 'charging') {
      state.power = Math.min(1, state.power + 1.5 * dt);
    }

    if (state.phase === 'flying') {
      const s = state.shoe;
      s.t += dt;
      s.x += s.vx * dt;
      s.vy += GRAVITY * dt;
      s.y += s.vy * dt;
      // wind pushes the shoe mid-flight
      s.x += state.wind * 60 * dt * dt;
      s.spin += (s.vx > 0 ? 1 : -1) * 9 * dt;
      state.trail.push({ x: s.x, y: s.y, a: 0.5 });
      if (state.trail.length > 30) state.trail.shift();
      if (s.t > 0.3 && s.y >= GROUND_Y && s.vy > 0) settleThrow();
    }

    if (state.timer > 0) {
      state.timer -= dt;
      if (state.timer <= 0) afterSettle();
    }

    for (const p of state.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 700 * dt;
      p.life -= dt;
    }
    state.particles = state.particles.filter((p) => p.life > 0);

    for (const f of state.floating) {
      f.y -= 36 * dt;
      f.life -= dt;
    }
    state.floating = state.floating.filter((f) => f.life > 0);
  }

  function settleThrow() {
    const s = state.shoe;
    const landX = s.x;
    const d = Math.abs(landX - state.stakeX);
    let pts = 0;
    let label = 'MISS';
    let color = '#ff9c9c';
    if (d <= RINGER_R) {
      pts = 3;
      label = 'RINGER!';
      color = '#ffe066';
      state.shake = 0.8;
    } else if (d <= LEAN_R) {
      pts = 1;
      label = 'LEANER!';
      color = '#9be7ff';
    }
    state.score += Math.round(pts * state.difficulty.mult);
    state.lastText = pts > 0 ? '+' + Math.round(pts * state.difficulty.mult) : 'miss';
    state.landed.push({ x: landX, y: GROUND_Y, pts, tilt: rand(-0.3, 0.3) });
    state.shoe = null;
    state.phase = 'settled';
    state.throwsLeft -= 1;
    setMessage(label + (pts > 0 ? ' +' + Math.round(pts * state.difficulty.mult) : ''), color, 1.4);
    for (let i = 0; i < 14; i++) {
      state.particles.push({
        x: landX, y: GROUND_Y,
        vx: rand(-90, 90), vy: rand(-160, -20),
        life: rand(0.3, 0.7), color: pts > 0 ? '#ffe066' : '#c9b48e'
      });
    }
    if (pts > 0) state.floating.push({ x: landX, y: GROUND_Y - 30, text: pts === 3 ? '+3' : '+1', color, life: 1.2 });
    state.timer = 1.25;
    updateHud();
  }

  function afterSettle() {
    if (state.throwsLeft <= 0) {
      finish();
      return;
    }
    state.phase = 'ready';
    state.wind = rand(-state.difficulty.windMax, state.difficulty.windMax);
    state.stakeX = rand(300, 520);
    state.power = 0;
    updateHud();
  }

  function finish() {
    state.status = 'over';
    state.phase = 'over';
    if (state.score > best) {
      best = state.score;
      try { localStorage.setItem(BEST_KEY, String(best)); } catch (err) { /* ignore storage failures */ }
    }
    state.best = best;
    updateHud();
    let result;
    if (state.score >= 9) result = '🏆 Horseshoe Master!';
    else if (state.score >= 5) result = '🎉 Sharpshooter!';
    else result = '🧲 Nice Tossing!';
    const msg = state.score + ' point' + (state.score === 1 ? '' : 's') + ' with ' + state.difficulty.throws + ' shoes (best ' + best + ').';
    if (typeof window.showModal === 'function') {
      window.showModal(result, msg, 'Play Again', () => { state.difficulty = state.difficulty; newGame(); });
    } else if (typeof window.initGameFrame === 'function') {
      window.initGameFrame({ title: 'Horseshoes', emoji: '🧲' });
      newGame();
    }
  }

  /* ------------------------------------------------------------------ */
  /* drawing                                                            */
  /* ------------------------------------------------------------------ */

  function draw() {
    ctx.save();
    if (state.shake > 0) {
      ctx.translate((Math.random() - 0.5) * state.shake * 10, (Math.random() - 0.5) * state.shake * 6);
    }

    const sky = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
    sky.addColorStop(0, '#9fd8ef');
    sky.addColorStop(1, '#dff2e3');
    ctx.fillStyle = sky;
    ctx.fillRect(-20, -20, W + 40, GROUND_Y + 20);

    // sun
    ctx.fillStyle = 'rgba(255, 232, 160, 0.9)';
    ctx.beginPath();
    ctx.arc(W - 120, 92, 44, 0, Math.PI * 2);
    ctx.fill();

    // distant hills
    ctx.fillStyle = '#a9cf9d';
    ctx.beginPath();
    ctx.moveTo(0, GROUND_Y);
    ctx.quadraticCurveTo(180, 250, 380, GROUND_Y);
    ctx.quadraticCurveTo(560, 280, 760, GROUND_Y);
    ctx.fill();

    // grass field
    const grass = ctx.createLinearGradient(0, GROUND_Y, 0, H);
    grass.addColorStop(0, '#7cbf59');
    grass.addColorStop(1, '#4d8a37');
    ctx.fillStyle = grass;
    ctx.fillRect(0, GROUND_Y, W, H - GROUND_Y);

    // mowing stripes
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    for (let i = 0; i < 10; i++) {
      if (i % 2 === 0) ctx.fillRect(i * 95 - 40, GROUND_Y, 95, H - GROUND_Y);
    }

    // measuring tape to the stake
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.setLineDash([6, 8]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(THROW_X, GROUND_Y + 26);
    ctx.lineTo(state.stakeX, GROUND_Y + 26);
    ctx.stroke();
    ctx.setLineDash([]);

    // stake
    drawStake(state.stakeX, GROUND_Y);

    // landed shoes
    for (const l of state.landed) drawShoe(l.x, l.y, 0.35, l.tilt);

    // trail
    for (const t of state.trail) {
      ctx.fillStyle = 'rgba(255,255,255,' + t.a.toFixed(2) + ')';
      ctx.beginPath();
      ctx.arc(t.x, t.y, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    // player
    drawPlayer();

    // flying shoe
    if (state.shoe) {
      drawShoe(state.shoe.x, state.shoe.y, 0.55, state.shoe.spin);
    }

    // particles
    for (const p of state.particles) {
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - 3, p.y - 3, 6, 6);
    }
    ctx.globalAlpha = 1;

    // floating score
    for (const f of state.floating) {
      ctx.globalAlpha = Math.min(1, f.life * 2);
      ctx.font = 'bold 30px "Trebuchet MS", Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = f.color;
      ctx.strokeStyle = 'rgba(20,40,20,0.8)';
      ctx.lineWidth = 4;
      ctx.strokeText(f.text, f.x, f.y);
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;

    // message
    if (state.msgTime > 0 && state.msg) {
      ctx.globalAlpha = Math.min(1, state.msgTime * 2);
      ctx.font = 'bold 34px "Trebuchet MS", Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = 'rgba(20,40,20,0.85)';
      ctx.lineWidth = 6;
      ctx.strokeText(state.msg, W / 2, 92);
      ctx.fillStyle = state.msgColor;
      ctx.fillText(state.msg, W / 2, 92);
      ctx.globalAlpha = 1;
    }

    // wind flag
    drawWindFlag();

    // power meter
    if (state.phase === 'charging') {
      const bx = W / 2 - 150;
      const by = H - 44;
      ctx.fillStyle = 'rgba(20,34,20,0.7)';
      ctx.beginPath();
      ctx.roundRect(bx, by, 300, 20, 10);
      ctx.fill();
      ctx.fillStyle = state.power > 0.82 ? '#ffe066' : '#7fd47f';
      ctx.beginPath();
      ctx.roundRect(bx + 3, by + 3, Math.max(6, 294 * state.power), 14, 7);
      ctx.fill();
      ctx.font = 'bold 15px "Trebuchet MS", Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#eafbe0';
      ctx.fillText('THROW POWER', W / 2, by + 64);
    }

    // aim hint
    if (state.phase === 'ready' && state.status === 'playing') {
      ctx.font = '15px "Trebuchet MS", Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      ctx.fillText('Charge, then release — watch the wind!', W / 2, H - 34);
    }

    ctx.restore();
  }

  function drawStake(x, y) {
    ctx.strokeStyle = '#6b5334';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - 6, y - 86);
    ctx.stroke();
    // sign board
    ctx.fillStyle = '#f4e8c9';
    ctx.strokeStyle = '#8a6d44';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(x - 40, y - 118, 80, 30, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#7a5b34';
    ctx.font = 'bold 15px "Trebuchet MS", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('STAKE', x, y - 98);
    // base
    ctx.fillStyle = '#7a8a4f';
    ctx.beginPath();
    ctx.ellipse(x - 4, y + 4, 26, 8, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawShoe(x, y, scale, tilt) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tilt || 0);
    const s = 34 * scale;
    ctx.strokeStyle = '#454a4e';
    ctx.lineWidth = 9 * scale + 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, s * 0.62, Math.PI * 0.18, Math.PI * 0.82);
    ctx.stroke();
    ctx.strokeStyle = '#8d959b';
    ctx.lineWidth = 3 * scale + 1;
    ctx.beginPath();
    ctx.arc(0, 0, s * 0.62, Math.PI * 0.2, Math.PI * 0.8);
    ctx.stroke();
    ctx.fillStyle = '#5a6166';
    ctx.beginPath();
    ctx.roundRect(-s * 0.16, -s * 0.62, s * 0.32, s * 0.22, 3 * scale);
    ctx.fill();
    ctx.restore();
  }

  function drawPlayer() {
    const x = THROW_X;
    const y = THROW_Y;
    ctx.save();
    ctx.translate(x, y);
    // legs
    ctx.strokeStyle = '#2f4d6b';
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-2, 0);
    ctx.lineTo(-12, -30);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(4, 0);
    ctx.lineTo(14, -28);
    ctx.stroke();
    // body
    ctx.fillStyle = '#e0574f';
    ctx.beginPath();
    ctx.roundRect(-14, -66, 28, 40, 12);
    ctx.fill();
    // head
    ctx.fillStyle = '#f2c18d';
    ctx.beginPath();
    ctx.arc(0, -78, 14, 0, Math.PI * 2);
    ctx.fill();
    // cap
    ctx.fillStyle = '#2f4d6b';
    ctx.beginPath();
    ctx.arc(0, -80, 14, Math.PI, Math.PI * 2);
    ctx.fill();
    // arm holding shoe
    ctx.strokeStyle = '#f2c18d';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(8, -54);
    ctx.lineTo(26, -34);
    ctx.stroke();
    if (state.phase === 'ready' || state.phase === 'charging') {
      drawShoe(30, -30, 0.42, -0.4);
    }
    ctx.restore();
  }

  function drawWindFlag() {
    const x = 70;
    const y = 300;
    ctx.strokeStyle = '#7d8f63';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x, y - 90);
    ctx.stroke();
    const dir = state.wind >= 0 ? 1 : -1;
    const strength = Math.min(1, Math.abs(state.wind));
    const wave = Math.sin(performance.now() / 200) * 6;
    ctx.fillStyle = 'rgba(255,244,214,0.92)';
    ctx.beginPath();
    ctx.moveTo(x, y - 90);
    ctx.lineTo(x + dir * (26 + 44 * strength), y - 78 + wave * 0.5);
    ctx.lineTo(x + dir * (26 + 44 * strength), y - 58 + wave);
    ctx.lineTo(x, y - 66);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(60,62,30,0.75)';
    ctx.font = 'bold 13px "Trebuchet MS", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('WIND', x, y + 14);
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

  /* ------------------------------------------------------------------ */
  /* wiring                                                             */
  /* ------------------------------------------------------------------ */
  function initGameFrame(opts) {
    state.diffKey = opts.difficulty || 'easy';
    state.difficulty = DIFFS[state.diffKey] || DIFFS.easy;
    init();
  }

  if (typeof window.initGameFrame === 'function') {
    window.initGameFrame({
      title: 'Horseshoes',
      emoji: '🧲',
      difficulties: [{ key: 'easy', label: 'Easy' }, { key: 'medium', label: 'Medium' }, { key: 'hard', label: 'Hard' }],
      onDifficulty: (key) => { state.difficulty = DIFFS[key] || DIFFS.easy; newGame(key); },
      onReset: () => newGame()
    });
  }

  let charging = false;
  if (typeof canvas.addEventListener === 'function') {
    canvas.addEventListener('pointerdown', (e) => { charging = true; chargeStart(); });
    canvas.addEventListener('pointerup', () => { if (charging) { charging = false; chargeEnd(); } });
    canvas.addEventListener('pointercancel', () => { charging = false; });
  }
  if (typeof window.addEventListener === 'function') {
    window.addEventListener('pointerup', () => { if (charging) { charging = false; chargeEnd(); } });
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space' || e.key === ' ') { e.preventDefault(); if (!charging) { charging = true; chargeStart(); } }
    });
    window.addEventListener('keyup', (e) => {
      if (e.code === 'Space' || e.key === ' ') { e.preventDefault(); if (charging) { charging = false; chargeEnd(); } }
    });
  }
  if (typeof el('modal-btn').addEventListener === 'function') {
    el('modal-btn').addEventListener('click', () => { newGame(); });
  }

  requestAnimationFrame(loop);

  window.__horse = {
    state, init, newGame, update, draw, chargeStart, chargeEnd, settleThrow, finish, initGameFrame,
    cfg: DIFFS, W, H, GROUND_Y, THROW_X, THROW_Y, RINGER_R, LEAN_R
  };

  function boot() { init(); }
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
  }
})();
