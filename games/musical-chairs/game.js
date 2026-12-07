(() => {
  'use strict';

  const W = 900, H = 560;
  const CX = 450, CY = 306;
  const CHAIR_R = 150;
  const DANCE_R = 224;
  const BEST_KEY = 'best-musical-chairs';
  const START_CHAIRS = 6;

  const DIFFS = {
    easy: { orbit: 0.85, musicMin: 2.6, musicMax: 4.4, rush: 1.7, bonus: 60, label: 'Easy' },
    medium: { orbit: 1.05, musicMin: 2.2, musicMax: 3.8, rush: 1.35, bonus: 75, label: 'Medium' },
    hard: { orbit: 1.25, musicMin: 1.8, musicMax: 3.1, rush: 1.05, bonus: 90, label: 'Hard' }
  };

  const DANCER_COLORS = ['#ff7aa8', '#6ec6ff', '#ffd166', '#8bd450', '#c792ea', '#ffab6b', '#7de2d1'];

  const state = {
    cfg: DIFFS.easy,
    phase: 'intro', // intro | music | rush | result | over
    chairs: START_CHAIRS,
    round: 1,
    score: 0,
    best: 0,
    introTimer: 1.4,
    musicTimer: 3,
    rushTimer: 0,
    resultTimer: 0,
    orbitAngle: 0,
    dancerAngles: [],
    lastGrab: null,
    pressedThisRound: false,
    notes: [],
    confetti: [],
    msg: 'Get ready to dance!',
    msgColor: '#f6ecff',
    pulse: 0,
    shake: 0,
    modal: null
  };

  const el = (id) => {
    const d = document.getElementById ? document.getElementById(id) : null;
    return d || null;
  };

  function loadBest() {
    try {
      return parseInt(localStorage.getItem(BEST_KEY) || '0', 10) || 0;
    } catch (e) {
      return 0;
    }
  }

  function saveBest() {
    try {
      state.best = Math.max(state.best, state.score);
      localStorage.setItem(BEST_KEY, String(state.best));
    } catch (e) { /* storage unavailable */ }
  }

  function dancerCount() {
    return state.chairs + 1;
  }

  function distributeDancers() {
    const n = dancerCount();
    state.dancerAngles = [];
    for (let i = 0; i < n; i++) {
      state.dancerAngles.push((i / n) * Math.PI * 2 - Math.PI / 2);
    }
  }

  function startMusic() {
    state.phase = 'music';
    state.orbitAngle = 0;
    state.pressedThisRound = false;
    state.musicTimer = state.cfg.musicMin + Math.random() * (state.cfg.musicMax - state.cfg.musicMin);
    state.msg = '🎵 Music playing — dance and get ready!';
    state.msgColor = '#ffd166';
    syncStats();
  }

  function startRush() {
    state.phase = 'rush';
    state.rushTimer = state.cfg.rush;
    state.msg = '🔇 MUSIC STOPPED — grab a chair NOW!';
    state.msgColor = '#ff5c8a';
    state.shake = 0.35;
    syncStats();
  }

  function stopMusic() {
    if (state.phase === 'music') startRush();
  }

  function press() {
    if (state.phase === 'intro') return { type: 'idle' };
    if (state.phase === 'music') {
      state.score = Math.max(0, state.score - 25);
      state.msg = '⏰ Too early! Wait for the music to stop.';
      state.msgColor = '#ffb3cc';
      state.pulse = 0.3;
      syncStats();
      return { type: 'early' };
    }
    if (state.phase === 'rush' && !state.pressedThisRound) {
      state.pressedThisRound = true;
      const tight = Math.max(0, Math.min(1, state.rushTimer / state.cfg.rush));
      const bonus = Math.round(tight * state.cfg.bonus);
      const gained = 100 + bonus;
      state.score += gained;
      state.lastGrab = { gained, bonus };
      state.chairs -= 1;
      if (state.chairs <= 0) {
        win();
        return { type: 'grab', gained, bonus, champion: true };
      }
      state.phase = 'result';
      state.resultTimer = 1.15;
      state.msg = '🪑 Chair grabbed! +' + gained + ' (' + bonus + ' speed bonus)';
      state.msgColor = '#8bd450';
      for (let i = 0; i < 26; i++) {
        state.confetti.push({
          x: CX + (Math.random() - 0.5) * 240,
          y: CY + (Math.random() - 0.5) * 240,
          vx: (Math.random() - 0.5) * 220,
          vy: -60 - Math.random() * 180,
          life: 0.9 + Math.random() * 0.5,
          color: DANCER_COLORS[i % DANCER_COLORS.length]
        });
      }
      syncStats();
      return { type: 'grab', gained, bonus, champion: false };
    }
    return { type: 'idle' };
  }

  function missRush() {
    state.phase = 'over';
    state.msg = '🐢 Out of time — the music caught you!';
    state.msgColor = '#ffb3cc';
    saveBest();
    state.modal = {
      title: '🐢 Out of time!',
      text: 'You reached round ' + state.round + ' with ' + state.score + ' points. Watch the record spin and grab the instant it stops!'
    };
    if (typeof window.showModal === 'function') {
      window.showModal(state.modal.title, state.modal.text, 'Dance Again', () => newGame(currentDiffKey()));
    }
    syncStats();
  }

  function win() {
    state.phase = 'over';
    state.chairs = 0;
    state.msg = '🏆 Last dancer standing!';
    state.msgColor = '#ffd166';
    saveBest();
    state.modal = {
      title: '🏆 Musical Chairs Champion!',
      text: 'You survived all ' + START_CHAIRS + ' rounds with ' + state.score + ' points. Perfect party timing!'
    };
    if (typeof window.showModal === 'function') {
      window.showModal(state.modal.title, state.modal.text, 'Play Again', () => newGame(currentDiffKey()));
    }
    syncStats();
  }

  function currentDiffKey() {
    const keys = Object.keys(DIFFS);
    for (let i = 0; i < keys.length; i++) if (DIFFS[keys[i]] === state.cfg) return keys[i];
    return 'easy';
  }

  function nextRound() {
    state.round += 1;
    state.phase = 'intro';
    state.introTimer = 1.1;
    distributeDancers();
    state.msg = 'Round ' + state.round + ' — one chair fewer!';
    state.msgColor = '#c9b6e8';
    syncStats();
  }

  function update(dt) {
    state.pulse = Math.max(0, state.pulse - dt);
    state.shake = Math.max(0, state.shake - dt);

    if (state.phase === 'intro') {
      state.introTimer -= dt;
      if (state.introTimer <= 0) startMusic();
    } else if (state.phase === 'music') {
      state.orbitAngle += dt * state.cfg.orbit;
      const spin = 3.2;
      for (let i = 0; i < state.dancerAngles.length; i++) {
        state.dancerAngles[i] = ((i / state.dancerAngles.length) * Math.PI * 2 - Math.PI / 2) + state.orbitAngle * (1 + i * 0.02) + Math.sin(state.orbitAngle * spin + i) * 0.04;
      }
      state.musicTimer -= dt;
      if (state.musicTimer <= 0) startRush();
      if (Math.random() < dt * 3) {
        state.notes.push({
          x: CX + (Math.random() - 0.5) * 320,
          y: CY + (Math.random() - 0.5) * 220,
          life: 1,
          text: ['♪', '♫', '♬'][Math.floor(Math.random() * 3)],
          vy: -28,
          color: DANCER_COLORS[Math.floor(Math.random() * DANCER_COLORS.length)]
        });
      }
    } else if (state.phase === 'rush') {
      state.rushTimer -= dt;
      if (state.rushTimer <= 0) missRush();
    } else if (state.phase === 'result') {
      state.resultTimer -= dt;
      if (state.resultTimer <= 0) nextRound();
    }

    for (let i = state.notes.length - 1; i >= 0; i--) {
      const n = state.notes[i];
      n.y += n.vy * dt;
      n.life -= dt * 0.7;
      if (n.life <= 0) state.notes.splice(i, 1);
    }
    for (let i = state.confetti.length - 1; i >= 0; i--) {
      const c = state.confetti[i];
      c.vy += 320 * dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.life -= dt;
      if (c.life <= 0) state.confetti.splice(i, 1);
    }
  }

  // ---------- Drawing ----------
  let ctx = null;

  function chairAngle(i, total) {
    return -Math.PI / 2 + (i / total) * Math.PI * 2;
  }

  function drawRoom() {
    const bg = ctx.createRadialGradient(CX, 200, 80, CX, CY, 620);
    bg.addColorStop(0, '#4c2a6b');
    bg.addColorStop(0.6, '#2a1840');
    bg.addColorStop(1, '#160d26');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // dance floor circle
    ctx.save();
    ctx.translate(CX, CY + 40);
    ctx.scale(1, 0.55);
    const floor = ctx.createRadialGradient(0, 0, 40, 0, 0, 300);
    floor.addColorStop(0, 'rgba(120, 70, 170, 0.85)');
    floor.addColorStop(1, 'rgba(40, 20, 70, 0)');
    ctx.fillStyle = floor;
    ctx.beginPath();
    ctx.arc(0, 0, 300, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(200, 160, 255, 0.35)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, 250, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // bunting
    const colors = ['#ff7aa8', '#ffd166', '#8bd450', '#6ec6ff', '#c792ea'];
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, 34);
    ctx.quadraticCurveTo(W / 2, 92, W, 34);
    ctx.stroke();
    for (let i = 0; i < 14; i++) {
      const t = i / 13;
      const x = t * W;
      const y = 34 + Math.sin(Math.PI * t) * 56;
      ctx.fillStyle = colors[i % colors.length];
      ctx.beginPath();
      ctx.moveTo(x - 12, y);
      ctx.lineTo(x + 12, y);
      ctx.lineTo(x, y + 26);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // disco ball
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(CX, 0);
    ctx.lineTo(CX, 46);
    ctx.stroke();
    ctx.fillStyle = '#d8d2ee';
    ctx.beginPath();
    ctx.arc(CX, 62, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + state.orbitAngle;
      ctx.beginPath();
      ctx.arc(CX + Math.cos(a) * 30, 62 + Math.sin(a) * 30, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawChair(x, y, angle, glow) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle + Math.PI / 2);
    if (glow) {
      ctx.shadowColor = '#ffd166';
      ctx.shadowBlur = 24;
    }
    // seat
    ctx.fillStyle = glow ? '#ffdf8a' : '#c9a06a';
    ctx.strokeStyle = glow ? '#ffd166' : '#8a6338';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(-26, -6, 52, 22, 8);
    ctx.fill();
    ctx.stroke();
    // legs
    ctx.strokeStyle = glow ? '#ffd166' : '#8a6338';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(-18, 16); ctx.lineTo(-18, 34);
    ctx.moveTo(18, 16); ctx.lineTo(18, 34);
    ctx.stroke();
    // back
    ctx.fillStyle = glow ? '#ffcf66' : '#b98d5c';
    ctx.strokeStyle = glow ? '#ffd166' : '#7a5730';
    ctx.beginPath();
    ctx.roundRect(-26, -40, 52, 26, 8);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function drawChairs() {
    const total = START_CHAIRS;
    const start = (total - state.chairs) / 2;
    for (let i = 0; i < state.chairs; i++) {
      const idx = start + i;
      const a = chairAngle(idx, total);
      const x = CX + Math.cos(a) * CHAIR_R;
      const y = CY + Math.sin(a) * CHAIR_R * 0.62 + 46;
      drawChair(x, y, a, state.phase === 'rush');
    }
  }

  function drawDancer(x, y, idx, isPlayer, eliminated) {
    const color = DANCER_COLORS[idx % DANCER_COLORS.length];
    ctx.save();
    ctx.translate(x, y);
    if (eliminated) ctx.globalAlpha = 0.25;

    if (isPlayer) {
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, 30, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#ffd166';
      ctx.font = '800 12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('YOU', 0, -40);
    }

    // body
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.fill();
    // head
    ctx.fillStyle = '#f7d3b3';
    ctx.beginPath();
    ctx.arc(0, -6, 14, 0, Math.PI * 2);
    ctx.fill();
    // eyes
    ctx.fillStyle = '#3a2a20';
    ctx.beginPath();
    ctx.arc(-5, -8, 2.2, 0, Math.PI * 2);
    ctx.arc(5, -8, 2.2, 0, Math.PI * 2);
    ctx.fill();
    // smile
    ctx.strokeStyle = '#b5654a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, -2, 6, 0.2, Math.PI - 0.2);
    ctx.stroke();
    ctx.restore();
  }

  function drawDancers() {
    const n = dancerCount();
    for (let i = 0; i < n; i++) {
      const a = state.dancerAngles[i] !== undefined ? state.dancerAngles[i] : chairAngle(i, n);
      const x = CX + Math.cos(a) * DANCE_R;
      const y = CY + Math.sin(a) * DANCE_R * 0.62 + 40;
      drawDancer(x, y, i, i === 0, false);
    }
  }

  function drawRecord() {
    // vintage record player on the right: shows the current song position
    const rx = 748, ry = 476;
    ctx.save();
    ctx.fillStyle = '#241634';
    ctx.strokeStyle = '#8a63b8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(rx - 74, ry - 68, 148, 96, 12);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#0e0a14';
    ctx.beginPath();
    ctx.arc(rx, ry - 20, 34, 0, Math.PI * 2);
    ctx.fill();
    const spin = state.phase === 'music' ? state.orbitAngle * 1.6 : state.phase === 'rush' ? state.lastGrab ? 0 : 0 : 0;
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 4; i++) {
      const a = spin + (i / 4) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(rx + Math.cos(a) * 8, ry - 20 + Math.sin(a) * 8);
      ctx.lineTo(rx + Math.cos(a) * 30, ry - 20 + Math.sin(a) * 30);
      ctx.stroke();
    }
    ctx.fillStyle = state.phase === 'music' ? '#ff7aa8' : '#5a4a70';
    ctx.beginPath();
    ctx.arc(rx, ry - 20, 7, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = state.phase === 'music' ? '#ffd166' : '#8a7aa0';
    ctx.font = '700 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(state.phase === 'music' ? '♪ SPINNING' : state.phase === 'rush' ? 'STOPPED' : 'READY', rx, ry + 20);
    ctx.restore();
  }

  function drawTimerRing() {
    if (state.phase !== 'rush') return;
    const frac = Math.max(0, state.rushTimer / state.cfg.rush);
    ctx.save();
    ctx.translate(CX, CY + 46);
    ctx.strokeStyle = 'rgba(255, 92, 138, 0.9)';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, CHAIR_R + 34, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac);
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.fillStyle = 'rgba(255, 92, 138, ' + (0.35 + 0.25 * Math.sin(state.rushTimer * 12)) + ')';
    ctx.font = '800 30px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('GRAB!', CX, 150);
    ctx.restore();
  }

  function drawNotes() {
    for (let i = 0; i < state.notes.length; i++) {
      const n = state.notes[i];
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, n.life));
      ctx.fillStyle = n.color;
      ctx.font = '700 20px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(n.text, n.x, n.y);
      ctx.restore();
    }
  }

  function drawConfetti() {
    for (let i = 0; i < state.confetti.length; i++) {
      const c = state.confetti[i];
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, c.life));
      ctx.fillStyle = c.color;
      ctx.fillRect(c.x, c.y, 6, 10);
      ctx.restore();
    }
  }

  function drawMessage() {
    ctx.save();
    ctx.fillStyle = 'rgba(20, 12, 32, 0.72)';
    ctx.strokeStyle = 'rgba(200, 160, 255, 0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(180, H - 76, 540, 50, 25);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = state.msgColor;
    ctx.font = '700 17px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(state.msg, 450, H - 44);
    ctx.restore();
  }

  function draw() {
    if (!ctx) return;
    ctx.save();
    if (state.shake > 0) {
      ctx.translate((Math.random() - 0.5) * 10 * state.shake, (Math.random() - 0.5) * 10 * state.shake);
    }
    drawRoom();
    drawChairs();
    drawDancers();
    drawRecord();
    drawTimerRing();
    drawNotes();
    drawConfetti();
    drawMessage();
    ctx.restore();
  }

  // ---------- DOM sync ----------
  function syncStats() {
    const r = el('stat-round');
    if (r) r.textContent = String(state.phase === 'over' ? state.round : Math.min(START_CHAIRS, state.round));
    const c = el('stat-chairs');
    if (c) c.textContent = String(Math.max(0, state.chairs));
    const s = el('stat-score');
    if (s) s.textContent = String(state.score);
    const b = el('stat-best');
    if (b) b.textContent = String(state.best);
    const h = el('hint');
    if (h) h.textContent = state.msg;
  }

  function newGame(diff, opts) {
    const key = (typeof diff === 'string' && DIFFS[diff]) ? diff : 'easy';
    state.cfg = DIFFS[key];
    state.phase = 'intro';
    state.chairs = START_CHAIRS;
    state.round = 1;
    state.score = 0;
    state.best = loadBest();
    state.introTimer = 1.4;
    state.musicTimer = state.cfg.musicMin;
    state.rushTimer = 0;
    state.resultTimer = 0;
    state.orbitAngle = 0;
    state.lastGrab = null;
    state.pressedThisRound = false;
    state.notes = [];
    state.confetti = [];
    state.msg = 'Get ready to dance!';
    state.msgColor = '#f6ecff';
    state.pulse = 0;
    state.shake = 0;
    state.modal = null;
    distributeDancers();
    syncStats();
    if (typeof window.hideModal === 'function') window.hideModal();
  }

  // ---------- Input ----------
  function setupInput(canvas) {
    canvas.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      press();
    });
    const btn = el('grab-btn');
    if (btn) btn.addEventListener('click', (e) => { e.preventDefault(); press(); });
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space' || e.key === ' ') {
        e.preventDefault();
        if (state.phase === 'over') { newGame(currentDiffKey()); return; }
        if (!e.repeat) press();
      }
    });
  }

  // ---------- Boot ----------
  if (typeof window.initGameFrame === 'function') {
    window.initGameFrame({
      title: 'Musical Chairs',
      emoji: '🪑',
      difficulties: [
        { key: 'easy', value: 'easy', label: 'Easy' },
        { key: 'medium', value: 'medium', label: 'Medium' },
        { key: 'hard', value: 'hard', label: 'Hard' }
      ],
      defaultDifficulty: 'easy',
      onDifficulty: (key) => newGame(key),
      onRestart: () => newGame(currentDiffKey())
    });
  }

  const canvas = el('game-canvas');
  if (canvas && canvas.getContext) {
    ctx = canvas.getContext('2d');
    setupInput(canvas);
  }
  const rb = el('restart-btn');
  if (rb) rb.addEventListener('click', () => newGame(currentDiffKey()));

  newGame('easy');

  let lastNow = 0;
  function loop(now) {
    if (!lastNow) lastNow = now;
    const dt = Math.min(0.05, (now - lastNow) / 1000);
    lastNow = now;
    update(dt);
    draw();
    requestAnimationFrame(loop);
  }
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(loop);

  window.__chairs = {
    state,
    init: newGame,
    newGame,
    update,
    draw,
    press,
    stopMusic,
    startMusic,
    startRush,
    win,
    missRush,
    cfg: DIFFS,
    START_CHAIRS,
    W, H
  };
})();
