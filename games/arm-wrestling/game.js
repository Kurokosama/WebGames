/* Arm Wrestling — hold-to-push match against a rival. */
(function () {
  'use strict';

  const canvas = document.getElementById('game-canvas');
  const ctx = canvas ? canvas.getContext('2d') : null;
  const W = 900;
  const H = 560;
  const BEST_KEY = 'best-arm-wrestling';

  const DIFFS = {
    easy: { time: 30, push: 42, ai: 15, pulse: 1.5, drain: 13, regen: 26, mult: 1.0 },
    medium: { time: 28, push: 47, ai: 20, pulse: 1.7, drain: 16, regen: 24, mult: 1.15 },
    hard: { time: 26, push: 52, ai: 25, pulse: 1.9, drain: 18, regen: 22, mult: 1.3 }
  };

  const state = {
    cfg: DIFFS.easy,
    diff: 'easy',
    phase: 'ready', // ready | play | over
    timeLeft: 30,
    grip: 50, // 0 = rival wins, 100 = player wins
    stamina: 100,
    holding: false,
    surgeT: 0,
    surgeWarn: 0,
    nextSurge: 3.4,
    aiNow: 15,
    aiJitterT: 0,
    msg: '',
    msgTimer: 0,
    msgColor: '#fff',
    floats: [],
    sweat: [],
    shake: 0,
    result: null,
    modal: null,
    best: 0
  };

  function el(id) { return document.getElementById(id); }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function roundRect(c, x, y, w, h, r) {
    c.beginPath();
    c.roundRect(x, y, w, h, r);
  }

  function loadBest() {
    try {
      const v = parseInt(localStorage.getItem(BEST_KEY), 10);
      state.best = Number.isFinite(v) ? v : 0;
    } catch (e) { state.best = 0; }
    syncStats();
  }

  function syncStats() {
    const t = el('stat-time'); if (t) t.textContent = String(Math.ceil(Math.max(0, state.timeLeft)));
    const st = el('stat-stamina'); if (st) st.textContent = String(Math.round(state.stamina));
    const g = el('stat-grip'); if (g) g.textContent = String(Math.round(state.grip));
    const b = el('stat-best'); if (b) b.textContent = String(state.best);
  }

  function say(text, color, dur) {
    state.msg = text;
    state.msgColor = color || '#fff';
    state.msgTimer = dur || 1.2;
  }

  function floatText(text, x, y, color) {
    state.floats.push({ text: text, x: x, y: y, color: color, life: 1.1 });
  }

  function showModal(shown, title, text) {
    const modal = el('modal');
    state.modal = shown ? { title: title, text: text } : null;
    if (!modal) return;
    if (shown) {
      const t = el('modal-title'); if (t) t.textContent = title;
      const p = el('modal-text'); if (p) p.textContent = text;
      modal.classList.remove('hidden');
    } else {
      modal.classList.add('hidden');
    }
  }

  function newGame(diff) {
    state.diff = DIFFS[diff] ? diff : 'easy';
    state.cfg = DIFFS[state.diff];
    state.phase = 'play';
    state.timeLeft = state.cfg.time;
    state.grip = 50;
    state.stamina = 100;
    state.holding = false;
    state.surgeT = 0;
    state.surgeWarn = 0;
    state.nextSurge = rand(2.6, 4.0);
    state.aiNow = state.cfg.ai;
    state.aiJitterT = 0;
    state.msg = '';
    state.msgTimer = 0;
    state.floats = [];
    state.sweat = [];
    state.shake = 0;
    state.result = null;
    showModal(false);
    const btn = el('arm-push');
    if (btn) btn.classList.remove('pressing', 'active');
    syncStats();
  }

  function holdStart() {
    if (state.phase !== 'play') return false;
    state.holding = true;
    const btn = el('arm-push');
    if (btn) btn.classList.add('pressing');
    return true;
  }

  function holdEnd() {
    if (!state.holding) return false;
    state.holding = false;
    const btn = el('arm-push');
    if (btn) btn.classList.remove('pressing');
    return true;
  }

  function finish(won) {
    if (state.phase === 'over') return;
    state.phase = 'over';
    state.holding = false;
    const btn = el('arm-push');
    if (btn) btn.classList.remove('pressing');
    const cfg = state.cfg;
    let raw;
    if (won) {
      raw = 520 + Math.round(state.timeLeft * 10) + Math.round(state.stamina * 2) + Math.round(state.grip * 2);
    } else {
      raw = Math.round(state.grip * 3) + Math.round(state.stamina);
    }
    const finalScore = Math.round(raw * cfg.mult);
    if (finalScore > state.best) {
      state.best = finalScore;
      try { localStorage.setItem(BEST_KEY, String(state.best)); } catch (e) {}
    }
    let title = '🤝 Good Match!';
    if (finalScore >= 1100) title = '🏆 Arm Wrestling Champion!';
    else if (finalScore >= 650) title = '💪 Strong Arm!';
    const text = (won ? 'You slammed the rival\'s arm down' : 'The rival took the match') +
      ' — ' + finalScore + ' points. Best: ' + state.best + '.';
    state.result = { won: !!won, score: finalScore, grip: Math.round(state.grip) };
    showModal(true, title, text);
    syncStats();
    return true;
  }

  function update(dt) {
    if (state.phase !== 'play') return;
    if (dt > 0.05) dt = 0.05;

    state.timeLeft -= dt;
    if (state.timeLeft <= 0) {
      state.timeLeft = 0;
      finish(state.grip > 55);
      return;
    }

    state.shake = Math.max(0, state.shake - dt);
    state.msgTimer = Math.max(0, state.msgTimer - dt);

    // rival surge rhythm with a short warning pulse
    if (state.surgeT > 0) {
      state.surgeT -= dt;
      if (state.surgeT <= 0) {
        say('💨 Surge over — now!', '#ffe066', 0.9);
        flashSweat(6);
      }
    } else {
      state.nextSurge -= dt;
      if (state.nextSurge <= 0.4 && state.surgeWarn <= 0) {
        state.surgeWarn = 0.4;
        say('⚠️ Rival is winding up!', '#ffb3a0', 0.75);
      }
      if (state.surgeWarn > 0) state.surgeWarn -= dt;
      if (state.nextSurge <= 0) {
        state.surgeT = rand(0.8, 1.15);
        state.nextSurge = rand(2.6, 4.4);
        say('⚡ Rival surge — ease off!', '#ff8f6b', 0.9);
        state.shake = 0.3;
      }
    }

    // stamina economy
    const surging = state.surgeT > 0;
    if (state.holding) {
      const drain = state.cfg.drain * (surging ? 1.7 : 1);
      state.stamina = Math.max(0, state.stamina - drain * dt);
    } else {
      state.stamina = Math.min(100, state.stamina + state.cfg.regen * dt);
    }

    // player push strength scales with remaining stamina
    let push = state.cfg.push;
    if (state.stamina <= 0) push *= 0.3;
    else if (state.stamina < 18) push *= 0.62;
    if (!state.holding) push = 0;

    // rival strength with jitter and surges
    state.aiJitterT -= dt;
    if (state.aiJitterT <= 0) {
      state.aiJitterT = rand(0.5, 0.9);
      state.aiNow = state.cfg.ai * rand(0.85, 1.15);
    }
    const ai = state.aiNow * (surging ? state.cfg.pulse : 1);

    state.grip += (push - ai) * dt * 0.2;
    if (state.grip <= 0) {
      state.grip = 0;
      finish(false);
      return;
    }
    if (state.grip >= 100) {
      state.grip = 100;
      finish(true);
      return;
    }

    // feedback particles
    for (let i = state.sweat.length - 1; i >= 0; i--) {
      const s = state.sweat[i];
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vy += 240 * dt;
      s.life -= dt;
      if (s.life <= 0) state.sweat.splice(i, 1);
    }
    for (let i = state.floats.length - 1; i >= 0; i--) {
      const f = state.floats[i];
      f.y -= 36 * dt;
      f.life -= dt;
      if (f.life <= 0) state.floats.splice(i, 1);
    }

    if (state.holding && Math.random() < dt * 2.2) {
      state.sweat.push({ x: 560 + rand(-120, 120), y: 268 + rand(-30, 30), vx: rand(-40, 40), vy: rand(-90, -40), life: 1.0, r: rand(3, 6) });
    }
    syncStats();
  }

  function flashSweat(n) {
    for (let i = 0; i < n; i++) {
      state.sweat.push({ x: 450 + rand(-160, 160), y: 280 + rand(-20, 50), vx: rand(-90, 90), vy: rand(-140, -50), life: 0.9, r: rand(3, 6) });
    }
  }

  // ---------- drawing ----------
  function drawBackground() {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#2b1220');
    g.addColorStop(0.55, '#3d1a2b');
    g.addColorStop(1, '#1a0b12');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // stage spotlights
    ctx.save();
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = '#ffd9a0';
    ctx.beginPath();
    ctx.moveTo(450, 0);
    ctx.lineTo(250, H);
    ctx.lineTo(650, H);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // bunting
    const colors = ['#ff6b8a', '#ffd166', '#7bdff2', '#b388ff'];
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, 26);
    ctx.quadraticCurveTo(450, 70, 900, 26);
    ctx.stroke();
    for (let i = 0; i < 14; i++) {
      const t = i / 13;
      const x = t * 900;
      const y = 26 + Math.sin(t * Math.PI) * 40;
      ctx.fillStyle = colors[i % colors.length];
      ctx.beginPath();
      ctx.moveTo(x - 12, y);
      ctx.lineTo(x + 12, y);
      ctx.lineTo(x, y + 22);
      ctx.closePath();
      ctx.fill();
    }

    // crowd silhouettes
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    for (let i = 0; i < 15; i++) {
      const x = 40 + i * 60;
      const h = 34 + (i % 4) * 10;
      ctx.beginPath();
      ctx.arc(x, H - 66 - h, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x, H - 30 - h, 26, Math.PI, 0);
      ctx.fill();
    }

    // table
    ctx.fillStyle = '#5b2a1c';
    ctx.beginPath();
    ctx.ellipse(450, 396, 300, 50, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#7a3a26';
    ctx.beginPath();
    ctx.ellipse(450, 386, 300, 50, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.beginPath();
    ctx.ellipse(450, 380, 250, 30, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawArm(side, tilt) {
    // side: -1 rival (left), +1 player (right)
    const shoulderX = side < 0 ? 150 : 750;
    const shoulderY = 350;
    const pivotX = 450;
    const pivotY = 336;
    const dx = pivotX - shoulderX;
    const dy = pivotY - shoulderY;
    const base = Math.atan2(dy, dx);
    const ang = base + tilt * side;

    ctx.save();
    // upper arm from shoulder toward elbow, bent upward to the clasp
    const elbowX = shoulderX + Math.cos(ang) * 150;
    const elbowY = shoulderY + Math.sin(ang) * 150 - 40;
    ctx.strokeStyle = '#e8a17b';
    ctx.lineWidth = 46;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(shoulderX, shoulderY);
    ctx.quadraticCurveTo((shoulderX + elbowX) / 2 + side * 24, shoulderY + 6, elbowX, elbowY);
    ctx.stroke();
    // forearm to the clasp
    ctx.strokeStyle = side < 0 ? '#e39a72' : '#f6c5a3';
    ctx.lineWidth = 38;
    ctx.beginPath();
    ctx.moveTo(elbowX, elbowY);
    ctx.quadraticCurveTo((elbowX + pivotX) / 2, Math.min(elbowY, pivotY) - 26, pivotX + side * 30, pivotY + tilt * 10);
    ctx.stroke();
    // wristband
    ctx.strokeStyle = side < 0 ? '#ffd166' : '#8ef0c0';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(pivotX + side * 56, pivotY + tilt * 10 - 14);
    ctx.lineTo(pivotX + side * 56, pivotY + tilt * 10 + 16);
    ctx.stroke();

    // jersey sleeve
    ctx.fillStyle = side < 0 ? '#a3273b' : '#2f6fb2';
    ctx.beginPath();
    ctx.ellipse(shoulderX + side * 26, shoulderY + 22, 44, 30, side * 0.3, 0, Math.PI * 2);
    ctx.fill();

    // fist at the clasp
    ctx.fillStyle = side < 0 ? '#e39a72' : '#f6c5a3';
    ctx.beginPath();
    ctx.arc(pivotX + side * 20, pivotY + tilt * 8, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.14)';
    ctx.beginPath();
    ctx.arc(pivotX + side * 20 + 4, pivotY + tilt * 8 + 9, 13, 0, Math.PI * 2);
    ctx.fill();
    // knuckle bumps
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    for (let k = -1; k <= 1; k++) {
      ctx.beginPath();
      ctx.arc(pivotX + side * 20 + k * 9, pivotY + tilt * 8 - 12, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawFighter(side) {
    // torso + head behind the arm
    const x = side < 0 ? 120 : 780;
    ctx.save();
    ctx.fillStyle = side < 0 ? '#7f1d30' : '#1f4f85';
    ctx.beginPath();
    ctx.ellipse(x, 404, 78, 90, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e8a17b';
    ctx.beginPath();
    ctx.arc(x, 288, 42, 0, Math.PI * 2);
    ctx.fill();
    // headband
    ctx.fillStyle = side < 0 ? '#ffd166' : '#8ef0c0';
    ctx.fillRect(x - 44, 272, 88, 12);
    // eyes
    ctx.fillStyle = '#2b1a12';
    ctx.beginPath();
    ctx.arc(x - 14, 296, 4.5, 0, Math.PI * 2);
    ctx.arc(x + 14, 296, 4.5, 0, Math.PI * 2);
    ctx.fill();
    // mouth (gritted teeth)
    ctx.strokeStyle = '#5a2a24';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x - 12, 316);
    ctx.lineTo(x + 12, 316);
    ctx.stroke();
    // headband tails
    ctx.strokeStyle = side < 0 ? '#ffd166' : '#8ef0c0';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(x - side * 40, 276);
    ctx.lineTo(x - side * 66, 292);
    ctx.stroke();
    ctx.restore();
  }

  function drawMeters() {
    // grip meter (top center)
    const gw = 300;
    const gx = W / 2 - gw / 2;
    const gy = 96;
    ctx.fillStyle = 'rgba(10, 5, 8, 0.55)';
    roundRect(ctx, gx - 8, gy - 8, gw + 16, 30, 15);
    ctx.fill();
    ctx.fillStyle = '#1d7a4c';
    roundRect(ctx, gx, gy, gw, 14, 7);
    ctx.fill();
    const frac = state.grip / 100;
    ctx.fillStyle = '#ffb43a';
    roundRect(ctx, gx + gw * (1 - frac) / 2, gy, gw * frac, 14, 7);
    ctx.fill();
    // divider for the halfway mark
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(W / 2, gy - 2);
    ctx.lineTo(W / 2, gy + 16);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.font = '700 12px "Nunito", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('RIVAL', gx - 2, gy + 28);
    ctx.textAlign = 'right';
    ctx.fillText('YOU', gx + gw + 2, gy + 28);

    // stamina bar under the table
    const sw = 260;
    const sx = W / 2 - sw / 2;
    const sy = 476;
    ctx.fillStyle = 'rgba(10, 5, 8, 0.55)';
    roundRect(ctx, sx - 10, sy - 10, sw + 20, 32, 16);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.15)';
    roundRect(ctx, sx, sy, sw, 12, 6);
    ctx.fill();
    const sf = state.stamina / 100;
    ctx.fillStyle = sf > 0.5 ? '#7bdff2' : sf > 0.22 ? '#ffd166' : '#ff6b6b';
    roundRect(ctx, sx, sy, Math.max(3, sw * sf), 12, 6);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = '700 12px "Nunito", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('STAMINA', W / 2, sy + 28);
  }

  function draw() {
    if (!ctx) return;
    ctx.clearRect(0, 0, W, H);
    drawBackground();

    const tilt = ((state.grip - 50) / 50) * 0.5;
    drawFighter(-1);
    drawFighter(1);
    drawArm(-1, tilt);
    drawArm(1, tilt);

    // clasp burst when winning
    if (state.grip > 82) {
      ctx.save();
      ctx.globalAlpha = 0.5;
      ctx.strokeStyle = '#ffe066';
      ctx.lineWidth = 3;
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + state.shake * 4;
        ctx.beginPath();
        ctx.moveTo(450 + Math.cos(a) * 34, 336 + Math.sin(a) * 34);
        ctx.lineTo(450 + Math.cos(a) * 52, 336 + Math.sin(a) * 52);
        ctx.stroke();
      }
      ctx.restore();
    }

    // surge warning ring
    if (state.surgeT > 0) {
      ctx.save();
      ctx.globalAlpha = 0.35 + 0.2 * Math.sin(performance.now() / 90);
      ctx.fillStyle = '#ff5c39';
      ctx.beginPath();
      ctx.arc(450, 336, 110, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // sweat drops
    for (const s of state.sweat) {
      ctx.globalAlpha = Math.max(0, s.life);
      ctx.fillStyle = '#9fe8ff';
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // floats
    for (const f of state.floats) {
      ctx.globalAlpha = Math.max(0, Math.min(1, f.life));
      ctx.fillStyle = f.color;
      ctx.font = '900 22px "Nunito", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;

    drawMeters();

    // timer
    ctx.fillStyle = 'rgba(10, 5, 8, 0.6)';
    roundRect(ctx, W - 150, 84, 120, 38, 19);
    ctx.fill();
    ctx.fillStyle = '#ffe066';
    ctx.font = '900 20px "Nunito", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('TIME ' + Math.ceil(Math.max(0, state.timeLeft)) + 's', W - 90, 109);

    // message pill
    if (state.msgTimer > 0 && state.msg) {
      const alpha = Math.min(1, state.msgTimer / 0.3);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = 'rgba(15, 8, 12, 0.82)';
      const tw = Math.min(560, ctx.measureText(state.msg).width + 70);
      roundRect(ctx, W / 2 - tw / 2, 146, tw, 44, 22);
      ctx.fill();
      ctx.fillStyle = state.msgColor;
      ctx.font = '900 20px "Nunito", sans-serif';
      ctx.fillText(state.msg, W / 2, 175);
      ctx.globalAlpha = 1;
    }
  }

  // ---------- input ----------
  function bind() {
    const btn = el('arm-push');
    if (btn) {
      btn.addEventListener('pointerdown', (e) => { e.preventDefault(); holdStart(); });
      btn.addEventListener('pointerup', (e) => { e.preventDefault(); holdEnd(); });
      btn.addEventListener('pointerleave', () => holdEnd());
      btn.addEventListener('pointercancel', () => holdEnd());
    }
    if (canvas) {
      canvas.addEventListener('pointerdown', (e) => { e.preventDefault(); holdStart(); });
      canvas.addEventListener('pointerup', (e) => { e.preventDefault(); holdEnd(); });
      canvas.addEventListener('pointerleave', () => holdEnd());
    }
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space' || e.code === 'ArrowUp') {
        e.preventDefault();
        if (!e.repeat) holdStart();
      }
    });
    window.addEventListener('keyup', (e) => {
      if (e.code === 'Space' || e.code === 'ArrowUp') {
        e.preventDefault();
        holdEnd();
      }
    });
    window.addEventListener('blur', holdEnd);
    const modalBtn = el('modal-btn');
    if (modalBtn) modalBtn.addEventListener('click', () => newGame(state.diff));

    if (typeof window.initGameFrame === 'function') {
      window.initGameFrame({
        title: 'Arm Wrestling',
        emoji: '💪',
        difficulties: [
          { value: 'easy', label: 'Easy' },
          { value: 'medium', label: 'Medium' },
          { value: 'hard', label: 'Hard' }
        ],
        defaultDifficulty: 'easy',
        onDifficulty: function (key) { newGame(key); },
        onRestart: function () { newGame(state.diff); }
      });
    }
  }

  function init() {
    loadBest();
    bind();
    newGame('easy');
    let last = 0;
    function loop(now) {
      if (!last) last = now;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      update(dt);
      draw();
      requestAnimationFrame(loop);
    }
    requestAnimationFrame(loop);
  }

  window.__arm = {
    state: state,
    init: init,
    newGame: newGame,
    update: update,
    draw: draw,
    holdStart: holdStart,
    holdEnd: holdEnd,
    finish: finish,
    cfg: DIFFS,
    W: W,
    H: H
  };

  init();
})();
