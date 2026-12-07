/* Crane Grabber — steer the claw, grab plush toys, fill the prize chute */
(function () {
  'use strict';

  const W = 900;
  const H = 560;
  const BEST_KEY = 'best-crane-grabber';

  const RAIL_Y = 118;
  const REST_Y = 168;
  const FLOOR_Y = 468;
  const CHUTE_X = 806;
  const CLAW_MIN = 118;
  const CLAW_MAX = 824;

  const PLUSH = {
    bear: { value: 60, color: '#b07a4a', shade: '#8d5f36' },
    bunny: { value: 80, color: '#f0a6c8', shade: '#d47fa8' },
    duck: { value: 100, color: '#ffd166', shade: '#e6b23e' },
    gold: { value: 250, color: '#ffc93c', shade: '#e09c00' }
  };

  const DIFFS = {
    easy: { time: 65, speed: 300, radius: 46, gold: 0.22, mult: 1.0 },
    medium: { time: 58, speed: 340, radius: 38, gold: 0.16, mult: 1.15 },
    hard: { time: 50, speed: 380, radius: 31, gold: 0.1, mult: 1.35 }
  };

  const state = {
    status: 'idle',
    phase: 'aim',
    difficulty: 'easy',
    cfg: DIFFS.easy,
    timeLeft: 65,
    score: 0,
    best: 0,
    prizesCaught: 0,
    dropCount: 0,
    clawX: W / 2,
    clawY: REST_Y,
    targetX: W / 2,
    grabbed: null,
    prizes: [],
    particles: [],
    sparks: [],
    refillTimer: 0,
    msg: '',
    msgColor: '#ffffff',
    msgTime: 0,
    shake: 0,
    dropCooldown: 0,
    lastTs: 0,
    raf: 0,
    lastHudTime: -1,
    lastHudScore: -1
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
    els.prizes = $('stat-prizes');
    els.drops = $('stat-drops');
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
    state.msgTime = seconds || 1.1;
  }

  function makeSparks() {
    state.sparks = [];
    for (let i = 0; i < 26; i++) {
      state.sparks.push({
        x: rand(80, 820),
        y: rand(80, 460),
        r: rand(1, 2.6),
        a: rand(0.15, 0.5),
        p: rand(0, Math.PI * 2),
        s: rand(0.6, 1.6)
      });
    }
  }

  function newGame(difficulty) {
    state.difficulty = difficulty || state.difficulty;
    const cfg = DIFFS[state.difficulty];
    state.cfg = cfg;
    state.status = 'playing';
    state.phase = 'aim';
    state.timeLeft = cfg.time;
    state.score = 0;
    state.prizesCaught = 0;
    state.dropCount = 0;
    state.clawX = W / 2;
    state.clawY = REST_Y;
    state.targetX = W / 2;
    state.grabbed = null;
    state.particles = [];
    state.refillTimer = 0;
    state.msg = '';
    state.msgTime = 0;
    state.shake = 0;
    state.dropCooldown = 0;
    state.lastHudTime = -1;
    state.lastHudScore = -1;
    makeSparks();
    spawnPrizes(14);
    setMsg('Grab some plush!', '#ffe9c2', 1.4);
    if (els.hint) els.hint.textContent = 'Move the pointer or arrow keys to aim the claw, then click or press Space to drop it. Grab plush toys and drop them in the chute!';
    hideModal();
    updateHud(true);
    startLoop();
  }

  function hideModal() {
    if (typeof window.hideModal === 'function') window.hideModal();
    if (els.modal) els.modal.classList.add('hidden');
  }

  function spawnPrizes(count) {
    const cfg = state.cfg;
    const kinds = ['bear', 'bunny', 'duck'];
    for (let i = 0; i < count; i++) {
      let x = rand(140, 690);
      let y = rand(400, 452);
      for (let t = 0; t < 20; t++) {
        const hit = state.prizes.some((p) => Math.abs(p.x - x) < 52 && Math.abs(p.y - y) < 40);
        if (!hit) break;
        x = rand(140, 690);
        y = rand(400, 452);
      }
      const roll = Math.random();
      let kind = kinds[randIntLocal(0, kinds.length - 1)];
      if (roll < cfg.gold) kind = 'gold';
      state.prizes.push({
        x: x,
        y: y,
        kind: kind,
        value: PLUSH[kind].value,
        wobble: rand(0, Math.PI * 2),
        tilt: rand(-0.14, 0.14),
        grabbed: false
      });
    }
  }

  function randIntLocal(min, max) {
    return min + Math.floor(Math.random() * (max - min + 1));
  }

  function updateHud(force) {
    if (!els.time) return;
    const t = Math.max(0, Math.ceil(state.timeLeft));
    if (force || t !== state.lastHudTime) {
      els.time.textContent = String(t);
      state.lastHudTime = t;
    }
    if (force || state.score !== state.lastHudScore) {
      els.score.textContent = String(state.score);
      els.best.textContent = String(state.best);
      state.lastHudScore = state.score;
    }
    els.prizes.textContent = String(state.prizesCaught);
    els.drops.textContent = String(state.dropCount);
  }

  function setTarget(x) {
    if (state.status !== 'playing') return;
    state.targetX = clamp(x, CLAW_MIN, CLAW_MAX);
  }

  function steerBy(dx) {
    setTarget(state.targetX + dx);
  }

  function canDrop() {
    return state.status === 'playing' && state.phase === 'aim' && state.dropCooldown <= 0;
  }

  function drop() {
    if (!canDrop()) return false;
    state.phase = 'down';
    state.dropCount++;
    state.dropCooldown = 0.25;
    setMsg('Claw away!', '#9ad8ff', 0.8);
    updateHud();
    return true;
  }

  function grabTarget() {
    let best = null;
    let bestDist = Infinity;
    for (let i = 0; i < state.prizes.length; i++) {
      const p = state.prizes[i];
      if (p.grabbed) continue;
      const d = Math.hypot(p.x - state.clawX, p.y - (state.clawY + 22));
      if (d < bestDist) { bestDist = d; best = p; }
    }
    return (best && bestDist <= state.cfg.radius) ? best : null;
  }

  function attemptGrab() {
    const target = grabTarget();
    if (target) {
      target.grabbed = true;
      state.grabbed = target;
      state.phase = 'lift';
      spawnParticles(target.x, target.y, PLUSH[target.kind].color, 10, 0.7);
      setMsg('Got a ' + target.kind + ' plush!', '#b8f5c8', 1.0);
      return true;
    }
    state.grabbed = null;
    state.phase = 'lift';
    setMsg('Missed — try again!', '#ffb3a7', 0.9);
    return false;
  }

  function deliverPrize() {
    const prize = state.grabbed;
    if (!prize) return 0;
    const idx = state.prizes.indexOf(prize);
    if (idx >= 0) state.prizes.splice(idx, 1);
    const gain = round(prize.value * state.cfg.mult);
    state.score += gain;
    state.prizesCaught++;
    state.grabbed = null;
    spawnParticles(prize.x, prize.y, PLUSH[prize.kind].color, 16, 0.9);
    burstConfettiLocal(prize.x, prize.y, 10);
    setMsg('+' + gain + ' — nice catch!', '#ffe9a3', 1.1);
    state.refillTimer = 0.9;
    updateHud();
    return gain;
  }

  function spawnParticles(x, y, color, count, scale) {
    const n = reducedMotion ? Math.min(count, 4) : count;
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2);
      const sp = rand(40, 150) * (scale || 1);
      state.particles.push({
        x: x,
        y: y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 60,
        life: rand(0.5, 1.0),
        max: 1.0,
        color: color,
        r: rand(2, 4.5)
      });
    }
  }

  function burstConfettiLocal(x, y, n) {
    if (typeof burstConfetti === 'function') {
      try { burstConfetti(x, y, n); return; } catch (e) { /* ignore */ }
    }
  }

  function finish() {
    if (state.status === 'over') return;
    state.status = 'over';
    state.phase = 'aim';
    if (state.score > state.best) {
      state.best = state.score;
      saveBest();
    }
    let title = '🧸 Nice Catch!';
    if (state.score >= 1200) title = '🏆 Crane Champion!';
    else if (state.score >= 600) title = '🎉 Prize Grabber!';
    const text = 'You grabbed ' + state.prizesCaught + ' plush in ' + state.dropCount + ' drops — score ' + state.score + ' (best ' + state.best + ').';
    if (typeof window.showModal === 'function') window.showModal(title, text, 'Play Again', () => init(state.difficulty));
    else if (els.modal) els.modal.classList.remove('hidden');
  }

  function update(dt) {
    if (state.status !== 'playing') return;
    state.timeLeft = Math.max(0, state.timeLeft - dt);
    state.dropCooldown = Math.max(0, state.dropCooldown - dt);
    if (state.msgTime > 0) state.msgTime = Math.max(0, state.msgTime - dt);

    // Claw sway / particle physics
    if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 3);
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.vy += 220 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) state.particles.splice(i, 1);
    }
    for (let i = 0; i < state.sparks.length; i++) {
      state.sparks[i].p += state.sparks[i].s * dt;
    }

    if (state.phase === 'aim') {
      const dx = state.targetX - state.clawX;
      const move = clamp(dx, -state.cfg.speed * dt, state.cfg.speed * dt);
      state.clawX += move;
      state.clawY += (REST_Y - state.clawY) * Math.min(1, dt * 8);
      state.clawX = clamp(state.clawX, CLAW_MIN, CLAW_MAX);
    } else if (state.phase === 'down') {
      state.clawY += 430 * dt;
      if (state.clawY >= FLOOR_Y - 46) {
        state.clawY = FLOOR_Y - 46;
        attemptGrab();
      }
    } else if (state.phase === 'lift') {
      state.clawY -= 330 * dt;
      if (state.clawY <= REST_Y) state.clawY = REST_Y;
      if (state.grabbed) {
        state.grabbed.x = state.clawX;
        state.grabbed.y = state.clawY + 30;
      }
      if (state.clawY === REST_Y) {
        state.phase = state.grabbed ? 'carry' : 'aim';
      }
    } else if (state.phase === 'carry') {
      const dx = CHUTE_X - state.clawX;
      const move = clamp(dx, -320 * dt, 320 * dt);
      state.clawX += move;
      if (state.grabbed) {
        state.grabbed.x = state.clawX;
        state.grabbed.y = state.clawY + 30;
      }
      if (Math.abs(CHUTE_X - state.clawX) <= 2) {
        state.clawX = CHUTE_X;
        deliverPrize();
        state.phase = 'aim';
      }
    }

    if (state.phase === 'aim' && state.refillTimer > 0) {
      state.refillTimer = Math.max(0, state.refillTimer - dt);
      if (state.refillTimer === 0 && state.prizes.length < 9) spawnPrizes(2);
    }

    if (state.timeLeft <= 0) finish();
    updateHud();
  }

  // ---------- Drawing ----------
  function drawBackground() {
    if (!ctx) return;
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#2e1a46');
    bg.addColorStop(0.55, '#241536');
    bg.addColorStop(1, '#1a102a');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Cabinet glass panel
    ctx.save();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.strokeStyle = 'rgba(255, 209, 102, 0.3)';
    ctx.lineWidth = 3;
    roundRect(64, 56, 772, 462, 22);
    ctx.fill();
    ctx.stroke();

    // Inner glow
    const glow = ctx.createRadialGradient(W / 2, 170, 40, W / 2, 260, 430);
    glow.addColorStop(0, 'rgba(255, 225, 160, 0.16)');
    glow.addColorStop(1, 'rgba(255, 225, 160, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(66, 58, 768, 458);
    ctx.restore();

    // Twinkling sparks
    for (let i = 0; i < state.sparks.length; i++) {
      const s = state.sparks[i];
      ctx.globalAlpha = s.a * (0.55 + 0.45 * Math.sin(s.p));
      ctx.fillStyle = '#ffd98a';
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function roundRect(x, y, w, h, r) {
    if (!ctx) return;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawFloor() {
    // Pile floor / platform
    const g = ctx.createLinearGradient(0, 452, 0, 512);
    g.addColorStop(0, '#5a3a7a');
    g.addColorStop(1, '#3a2250');
    ctx.fillStyle = g;
    roundRect(84, 452, 726, 56, 12);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 209, 102, 0.25)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Prize chute on the right
    ctx.fillStyle = '#4a2f63';
    roundRect(760, 250, 74, 214, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 209, 102, 0.5)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = '#1c1129';
    roundRect(768, 386, 58, 74, 8);
    ctx.fill();

    // Chute mouth (glowing)
    ctx.save();
    ctx.shadowColor = '#ffd166';
    ctx.shadowBlur = 14;
    ctx.fillStyle = 'rgba(255, 209, 102, 0.85)';
    roundRect(770, 300, 54, 10, 5);
    ctx.fill();
    ctx.restore();

    // Prize tray counter
    ctx.fillStyle = 'rgba(255, 209, 102, 0.9)';
    ctx.font = 'bold 20px "Trebuchet MS", "Avenir Next", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('PRIZES', 686, 506);
  }

  function drawRail() {
    ctx.fillStyle = '#241536';
    roundRect(96, RAIL_Y - 12, 722, 24, 12);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 209, 102, 0.4)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Rail bolts
    for (let x = 120; x <= 796; x += 56) {
      ctx.fillStyle = 'rgba(255, 209, 102, 0.5)';
      ctx.beginPath();
      ctx.arc(x, RAIL_Y, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawClaw() {
    const cx = state.clawX;
    const cy = state.clawY;

    // Cable
    ctx.strokeStyle = '#cbb9e8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, RAIL_Y);
    ctx.lineTo(cx, cy - 16);
    ctx.stroke();

    // Claw body
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = '#e8e2f4';
    roundRect(-26, -16, 52, 26, 8);
    ctx.fill();
    ctx.fillStyle = '#9a8cb8';
    roundRect(-26, -16, 52, 8, 5);
    ctx.fill();

    const open = state.phase === 'aim' || state.phase === 'down';
    const spread = open ? 1 : 0.45;
    ctx.strokeStyle = '#d9d1ec';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-14, 6);
    ctx.quadraticCurveTo(-30 * spread, 18, -20 * spread, 32);
    ctx.moveTo(14, 6);
    ctx.quadraticCurveTo(30 * spread, 18, 20 * spread, 32);
    ctx.stroke();
    ctx.restore();
  }

  function drawPlush(x, y, kind, scale, tilt, grabbed) {
    const info = PLUSH[kind];
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tilt || 0);
    const s = scale || 1;
    ctx.scale(s, s);

    // Shadow
    if (!grabbed) {
      ctx.globalAlpha = 0.25;
      ctx.fillStyle = '#000';
      ctx.beginPath();
      ctx.ellipse(0, 30, 30, 8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    // Gold glow
    if (kind === 'gold') {
      ctx.shadowColor = '#ffd166';
      ctx.shadowBlur = 18;
    }

    // Body
    ctx.fillStyle = info.color;
    ctx.beginPath();
    ctx.ellipse(0, 8, 26, 22, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = info.shade;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Head
    ctx.fillStyle = info.color;
    ctx.beginPath();
    ctx.arc(0, -14, 19, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = info.shade;
    ctx.stroke();

    // Ears
    ctx.fillStyle = info.shade;
    if (kind === 'bunny') {
      ctx.beginPath();
      ctx.ellipse(-9, -40, 5, 15, -0.15, 0, Math.PI * 2);
      ctx.ellipse(9, -40, 5, 15, 0.15, 0, Math.PI * 2);
      ctx.fill();
    } else if (kind === 'duck') {
      ctx.beginPath();
      ctx.arc(-13, -30, 6, 0, Math.PI * 2);
      ctx.arc(13, -30, 6, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(-13, -31, 8, 0, Math.PI * 2);
      ctx.arc(13, -31, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath();
      ctx.arc(-13, -31, 4, 0, Math.PI * 2);
      ctx.arc(13, -31, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    // Face
    ctx.fillStyle = '#2a1c1f';
    ctx.beginPath();
    ctx.arc(-6, -16, 2.2, 0, Math.PI * 2);
    ctx.arc(6, -16, 2.2, 0, Math.PI * 2);
    ctx.fill();
    if (kind === 'duck') {
      ctx.fillStyle = '#e67e22';
      ctx.beginPath();
      ctx.moveTo(-5, -8);
      ctx.lineTo(5, -8);
      ctx.lineTo(0, -2);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.strokeStyle = '#2a1c1f';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, -11, 4.5, 0.2, Math.PI - 0.2);
      ctx.stroke();
    }

    if (kind === 'gold') {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('★', 0, 26);
    }
    ctx.restore();
  }

  function drawPrizes() {
    for (let i = 0; i < state.prizes.length; i++) {
      const p = state.prizes[i];
      const bob = reducedMotion ? 0 : Math.sin(p.wobble) * 1.5;
      drawPlush(p.x, p.y + bob, p.kind, 1, p.tilt, p.grabbed);
    }
  }

  function drawParticles() {
    for (let i = 0; i < state.particles.length; i++) {
      const p = state.particles[i];
      ctx.globalAlpha = Math.max(0, p.life / p.max);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawMessage() {
    if (state.msgTime <= 0 || !state.msg) return;
    ctx.save();
    ctx.globalAlpha = Math.min(1, state.msgTime * 1.4);
    ctx.font = 'bold 26px "Trebuchet MS", "Avenir Next", sans-serif';
    ctx.textAlign = 'center';
    const w = ctx.measureText(state.msg).width + 48;
    ctx.fillStyle = 'rgba(20, 10, 32, 0.82)';
    roundRect(W / 2 - w / 2, 18, w, 48, 14);
    ctx.fill();
    ctx.fillStyle = state.msgColor || '#fff';
    ctx.fillText(state.msg, W / 2, 51);
    ctx.restore();
  }

  function draw() {
    if (!ctx) return;
    drawBackground();
    drawFloor();
    drawRail();
    drawPrizes();
    drawClaw();
    if (state.grabbed) {
      drawPlush(state.grabbed.x, state.grabbed.y, state.grabbed.kind, 1, 0, true);
    }
    drawParticles();
    drawMessage();
    if (state.status === 'over') {
      ctx.save();
      ctx.globalAlpha = 0.35;
      ctx.fillStyle = '#140a20';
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
      setTarget(pointerX(ev));
    });
    canvas.addEventListener('pointerdown', (ev) => {
      if (state.status !== 'playing') return;
      setTarget(pointerX(ev));
      drop();
      ev.preventDefault();
    });
    window.addEventListener('keydown', (ev) => {
      if (state.status !== 'playing') return;
      if (ev.key === 'ArrowLeft' || ev.key === 'a' || ev.key === 'A') { steerBy(-56); ev.preventDefault(); }
      else if (ev.key === 'ArrowRight' || ev.key === 'd' || ev.key === 'D') { steerBy(56); ev.preventDefault(); }
      else if (ev.key === ' ' || ev.key === 'ArrowDown' || ev.key === 's' || ev.key === 'S') { drop(); ev.preventDefault(); }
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
      title: 'Crane Grabber',
      emoji: '🧸',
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

  window.__cg = {
    state,
    init,
    newGame,
    update,
    draw,
    setTarget,
    steerBy,
    drop,
    canDrop,
    attemptGrab,
    deliverPrize,
    grabTarget,
    spawnPrizes,
    finish,
    cfg: DIFFS,
    W,
    H,
    RAIL_Y,
    REST_Y,
    FLOOR_Y,
    CHUTE_X,
    PLUSH
  };

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => init('easy'));
    } else {
      init('easy');
    }
  }
})();
