/* Sandcastle Builder — place beach treasures on the sandcastle before the tide. */
(function () {
  'use strict';

  const canvas = document.getElementById('game-canvas');
  const ctx = canvas ? canvas.getContext('2d') : null;
  const W = 900;
  const H = 560;
  const BEST_KEY = 'best-sandcastle';

  const DIFFS = {
    easy: { time: 60, perfect: 52, good: 100, mult: 1.0 },
    medium: { time: 52, perfect: 44, good: 88, mult: 1.15 },
    hard: { time: 46, perfect: 36, good: 76, mult: 1.3 }
  };

  const PIECES = [
    { key: 'flag', emoji: '🚩', tx: 450, ty: 146 },
    { key: 'door', emoji: '🚪', tx: 450, ty: 326 },
    { key: 'shell', emoji: '🐚', tx: 336, ty: 398 },
    { key: 'star', emoji: '⭐', tx: 564, ty: 398 },
    { key: 'bucket', emoji: '🪣', tx: 278, ty: 436 },
    { key: 'crab', emoji: '🦀', tx: 622, ty: 436 }
  ];
  const TOTAL = PIECES.length;

  const state = {
    cfg: DIFFS.easy,
    diff: 'easy',
    phase: 'build', // build | over
    timeLeft: 60,
    pieces: PIECES.map((p) => ({ key: p.key, emoji: p.emoji, placed: false, x: p.tx, y: p.ty })),
    selected: null,
    score: 0,
    best: 0,
    msg: '',
    msgTimer: 0,
    msgColor: '#fff',
    floats: [],
    sparkles: [],
    shake: 0,
    result: null,
    modal: null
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

  function placedCount() {
    return state.pieces.filter((p) => p.placed).length;
  }

  function syncStats() {
    const t = el('stat-time'); if (t) t.textContent = String(Math.ceil(Math.max(0, state.timeLeft)));
    const d = el('stat-decor'); if (d) d.textContent = String(placedCount());
    const s = el('stat-score'); if (s) s.textContent = String(Math.round(state.score));
    const b = el('stat-best'); if (b) b.textContent = String(state.best);
    syncPalette();
  }

  function syncPalette() {
    const buttons = document.querySelectorAll('.decor-btn');
    buttons.forEach((btn) => {
      const piece = state.pieces.find((p) => p.key === btn.dataset.piece);
      if (!piece) return;
      btn.classList.toggle('placed', piece.placed);
      btn.classList.toggle('selected', state.selected === piece.key);
      btn.disabled = piece.placed;
    });
  }

  function say(text, color, dur) {
    state.msg = text;
    state.msgColor = color || '#fff';
    state.msgTimer = dur || 1.3;
  }

  function floatText(text, x, y, color) {
    state.floats.push({ text: text, x: x, y: y, color: color, life: 1.2 });
  }

  function burst(x, y, color) {
    for (let i = 0; i < 14; i++) {
      const a = rand(0, Math.PI * 2);
      const sp = rand(40, 180);
      state.sparkles.push({ x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60, life: rand(0.5, 0.95), r: rand(2, 5), color: color });
    }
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
    state.phase = 'build';
    state.timeLeft = state.cfg.time;
    state.pieces = PIECES.map((p) => ({ key: p.key, emoji: p.emoji, placed: false, x: p.tx, y: p.ty, tx: p.tx, ty: p.ty }));
    state.selected = null;
    state.score = 0;
    state.msg = '';
    state.msgTimer = 0;
    state.floats = [];
    state.sparkles = [];
    state.shake = 0;
    state.result = null;
    showModal(false);
    syncStats();
  }

  function selectPiece(key) {
    if (state.phase !== 'build') return false;
    const piece = state.pieces.find((p) => p.key === key);
    if (!piece || piece.placed) return false;
    state.selected = state.selected === key ? null : key;
    if (state.selected) {
      const names = { flag: 'the flag', door: 'the door', shell: 'the shell', star: 'the starfish', bucket: 'the bucket', crab: 'the crab' };
      say('Tap a spot for ' + (names[key] || 'it') + '!', '#fff2cc', 1.4);
    }
    syncPalette();
    return true;
  }

  function placeAt(x, y) {
    if (state.phase !== 'build') return null;
    if (!state.selected) {
      say('Pick a beach treasure first!', '#ffd9a0', 1.2);
      return null;
    }
    const piece = state.pieces.find((p) => p.key === state.selected);
    if (!piece || piece.placed) return null;
    const d = Math.hypot(x - piece.tx, y - piece.ty);
    let pts;
    let label;
    if (d <= state.cfg.perfect) {
      pts = 120;
      label = 'PERFECT +120';
      burst(x, y, '#ffe066');
    } else if (d <= state.cfg.good) {
      pts = 60;
      label = 'Nice! +60';
    } else {
      pts = 20;
      label = 'Placed +20';
    }
    piece.placed = true;
    piece.x = x;
    piece.y = y;
    state.score += pts;
    state.selected = null;
    floatText(label, x, y - 26, pts >= 120 ? '#ffe066' : '#fff2cc');
    say(pts >= 120 ? '🌟 Perfect placement!' : label, '#fff2cc', 1.1);
    syncStats();

    if (placedCount() === TOTAL) {
      state.score += 300;
      say('🏖️ Castle complete! +300 bonus', '#c8ff9e', 1.6);
      finish(true);
    }
    return pts;
  }

  function finish(won) {
    if (state.phase === 'over') return;
    state.phase = 'over';
    const timeBonus = won ? Math.round(state.timeLeft * 8) : 0;
    const raw = state.score + timeBonus;
    const finalScore = Math.round(raw * state.cfg.mult);
    if (finalScore > state.best) {
      state.best = finalScore;
      try { localStorage.setItem(BEST_KEY, String(state.best)); } catch (e) {}
    }
    let title = '🏖️ Fun in the Sun!';
    if (finalScore >= 1000) title = '🏆 Sandcastle Master!';
    else if (finalScore >= 600) title = '✨ Beach Artist!';
    const text = 'You decorated ' + placedCount() + '/' + TOTAL + ' spots for ' + finalScore +
      ' points' + (won ? ' before the tide!' : ' when the tide rolled in.') + ' Best: ' + state.best + '.';
    state.result = { score: finalScore, placed: placedCount(), won: !!won };
    showModal(true, title, text);
    syncStats();
  }

  function update(dt) {
    if (state.phase !== 'build') return;
    if (dt > 0.05) dt = 0.05;
    state.timeLeft -= dt;
    state.msgTimer = Math.max(0, state.msgTimer - dt);
    state.shake = Math.max(0, state.shake - dt);

    for (let i = state.sparkles.length - 1; i >= 0; i--) {
      const s = state.sparkles[i];
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vy += 260 * dt;
      s.life -= dt;
      if (s.life <= 0) state.sparkles.splice(i, 1);
    }
    for (let i = state.floats.length - 1; i >= 0; i--) {
      const f = state.floats[i];
      f.y -= 38 * dt;
      f.life -= dt;
      if (f.life <= 0) state.floats.splice(i, 1);
    }
    if (state.timeLeft <= 0) {
      state.timeLeft = 0;
      finish(placedCount() === TOTAL);
      return;
    }
    syncStats();
  }

  // ---------- drawing ----------
  function drawSky() {
    const g = ctx.createLinearGradient(0, 0, 0, 340);
    g.addColorStop(0, '#7ec9ef');
    g.addColorStop(0.7, '#bfe7f7');
    g.addColorStop(1, '#ffe9bd');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, 340);

    // sun
    ctx.save();
    ctx.globalAlpha = 0.9;
    const sunG = ctx.createRadialGradient(760, 92, 10, 760, 92, 70);
    sunG.addColorStop(0, '#fff6c4');
    sunG.addColorStop(1, 'rgba(255, 240, 160, 0)');
    ctx.fillStyle = sunG;
    ctx.beginPath();
    ctx.arc(760, 92, 70, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffe066';
    ctx.beginPath();
    ctx.arc(760, 92, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // clouds
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    const clouds = [[150, 96, 42], [300, 66, 30], [560, 120, 36], [680, 66, 24]];
    for (const c of clouds) {
      ctx.beginPath();
      ctx.arc(c[0], c[1], c[2], 0, Math.PI * 2);
      ctx.arc(c[0] + c[2] * 0.8, c[1] + 8, c[2] * 0.7, 0, Math.PI * 2);
      ctx.arc(c[0] - c[2] * 0.8, c[1] + 10, c[2] * 0.6, 0, Math.PI * 2);
      ctx.fill();
    }

    // seagulls
    ctx.strokeStyle = 'rgba(60, 60, 70, 0.65)';
    ctx.lineWidth = 2.5;
    for (const g2 of [[210, 150, 10], [250, 138, 8], [620, 150, 9]]) {
      ctx.beginPath();
      ctx.moveTo(g2[0] - g2[2], g2[1]);
      ctx.quadraticCurveTo(g2[0] - g2[2] / 2, g2[1] - g2[2] * 0.7, g2[0], g2[1]);
      ctx.quadraticCurveTo(g2[0] + g2[2] / 2, g2[1] - g2[2] * 0.7, g2[0] + g2[2], g2[1]);
      ctx.stroke();
    }

    // sea band
    const sea = ctx.createLinearGradient(0, 300, 0, 380);
    sea.addColorStop(0, '#3fa9d6');
    sea.addColorStop(1, '#7fd2ec');
    ctx.fillStyle = sea;
    ctx.fillRect(0, 300, W, 80);
    ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    ctx.lineWidth = 3;
    for (let row = 0; row < 2; row++) {
      ctx.beginPath();
      for (let x = 0; x <= W; x += 24) {
        const y = 316 + row * 26 + Math.sin(x * 0.05 + Date.now() / 900 + row) * 4;
        if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }

  function drawSand() {
    const g = ctx.createLinearGradient(0, 368, 0, H);
    g.addColorStop(0, '#ffe2a8');
    g.addColorStop(1, '#f2c76b');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, 372);
    ctx.quadraticCurveTo(W / 2, 356, W, 372);
    ctx.lineTo(W, H);
    ctx.lineTo(0, H);
    ctx.closePath();
    ctx.fill();

    // sand speckles
    ctx.fillStyle = 'rgba(190, 140, 60, 0.22)';
    for (let i = 0; i < 70; i++) {
      const x = (i * 137.5) % W;
      const y = 400 + ((i * 71) % 140);
      ctx.beginPath();
      ctx.arc(x, y, 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function castlePath(x, baseY, w, h) {
    ctx.beginPath();
    ctx.moveTo(x - w / 2, baseY);
    ctx.lineTo(x - w / 2 + 6, baseY - h);
    ctx.lineTo(x - w / 2 + 6, baseY - h - 18);
    ctx.lineTo(x - w / 2 + 22, baseY - h - 18);
    ctx.lineTo(x - w / 2 + 22, baseY - h + 4);
    ctx.lineTo(x + w / 2 - 22, baseY - h + 4);
    ctx.lineTo(x + w / 2 - 22, baseY - h - 18);
    ctx.lineTo(x + w / 2 - 6, baseY - h - 18);
    ctx.lineTo(x + w / 2 - 6, baseY - h);
    ctx.lineTo(x + w / 2, baseY);
    ctx.closePath();
  }

  function drawCastle() {
    const g = ctx.createLinearGradient(0, 160, 0, 420);
    g.addColorStop(0, '#ffe8b0');
    g.addColorStop(1, '#e6b566');
    ctx.fillStyle = g;

    // side towers
    castlePath(336, 420, 110, 120);
    ctx.fill();
    castlePath(564, 420, 110, 120);
    ctx.fill();
    // main keep
    castlePath(450, 424, 170, 220);
    ctx.fill();

    // shading
    ctx.fillStyle = 'rgba(150, 100, 30, 0.16)';
    ctx.beginPath();
    ctx.moveTo(450, 200);
    ctx.lineTo(450, 430);
    ctx.lineTo(530, 424);
    ctx.lineTo(530, 205);
    ctx.closePath();
    ctx.fill();

    // brick lines
    ctx.strokeStyle = 'rgba(150, 100, 30, 0.22)';
    ctx.lineWidth = 1.5;
    for (let y = 250; y < 420; y += 26) {
      ctx.beginPath();
      ctx.moveTo(376, y);
      ctx.lineTo(524, y);
      ctx.stroke();
    }

    // windows (dark arches)
    ctx.fillStyle = 'rgba(90, 60, 25, 0.55)';
    for (const w of [[406, 262], [494, 262], [336, 330], [564, 330]]) {
      ctx.beginPath();
      ctx.roundRect(w[0] - 11, w[1] - 22, 22, 34, 10);
      ctx.fill();
    }

    // sandy base mound
    ctx.fillStyle = 'rgba(240, 200, 120, 0.9)';
    ctx.beginPath();
    ctx.ellipse(450, 424, 210, 26, 0, 0, Math.PI * 2);
    ctx.fill();

    // palm tree on the left
    ctx.strokeStyle = '#8a5a2b';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(120, 470);
    ctx.quadraticCurveTo(136, 408, 152, 356);
    ctx.stroke();
    ctx.fillStyle = '#3f9e58';
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + (i - 2) * 0.55;
      ctx.beginPath();
      ctx.ellipse(152 + Math.cos(a) * 34, 350 + Math.sin(a) * 24, 34, 12, a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#7a4a20';
    ctx.beginPath();
    ctx.arc(152, 372, 7, 0, Math.PI * 2);
    ctx.fill();

    // beach towel + ball on the right
    ctx.fillStyle = '#ff8fa3';
    ctx.beginPath();
    ctx.roundRect(700, 452, 116, 34, 8);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.fillRect(700, 460, 116, 5);
    ctx.fillRect(700, 474, 116, 5);
    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    ctx.arc(776, 438, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ff6b6b';
    ctx.beginPath();
    ctx.arc(776, 438, 15, -0.3, 0.9);
    ctx.fill();
    ctx.strokeStyle = 'rgba(120, 70, 20, 0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(776, 438, 15, 0, Math.PI * 2);
    ctx.stroke();
  }

  function drawTargets() {
    for (const piece of state.pieces) {
      if (piece.placed) continue;
      const pulse = 0.5 + 0.5 * Math.sin(Date.now() / 380 + piece.tx);
      ctx.save();
      ctx.globalAlpha = piece.key === state.selected ? 0.85 : 0.4;
      ctx.strokeStyle = piece.key === state.selected ? '#ff7a1c' : '#8a5a1e';
      ctx.lineWidth = piece.key === state.selected ? 3.5 : 2;
      ctx.setLineDash(piece.key === state.selected ? [] : [6, 6]);
      ctx.beginPath();
      ctx.arc(piece.tx, piece.ty, 20 + pulse * 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 0.55;
      ctx.font = '22px "Nunito", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(piece.emoji, piece.tx, piece.ty + 1);
      ctx.restore();
    }
  }

  function drawPieces() {
    for (const piece of state.pieces) {
      if (!piece.placed) continue;
      ctx.save();
      ctx.fillStyle = 'rgba(90, 55, 20, 0.25)';
      ctx.beginPath();
      ctx.ellipse(piece.x + 2, piece.y + 14, 14, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = '40px "Nunito", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(piece.emoji, piece.x, piece.y);
      ctx.restore();
    }
  }

  function drawOverlay() {
    // sparkles
    for (const s of state.sparkles) {
      ctx.globalAlpha = Math.max(0, s.life);
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // floats
    for (const f of state.floats) {
      ctx.globalAlpha = Math.max(0, Math.min(1, f.life));
      ctx.fillStyle = f.color;
      ctx.font = '900 24px "Nunito", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;

    // timer pill
    ctx.fillStyle = 'rgba(60, 35, 10, 0.55)';
    roundRect(ctx, W - 158, 18, 130, 40, 20);
    ctx.fill();
    ctx.fillStyle = '#fff6cc';
    ctx.font = '900 20px "Nunito", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('TIME ' + Math.ceil(Math.max(0, state.timeLeft)) + 's', W - 93, 45);

    // selected pill
    if (state.selected) {
      const piece = state.pieces.find((p) => p.key === state.selected);
      if (piece) {
        ctx.fillStyle = 'rgba(60, 35, 10, 0.55)';
        roundRect(ctx, 20, 18, 220, 40, 20);
        ctx.fill();
        ctx.fillStyle = '#fff6cc';
        ctx.font = '900 18px "Nunito", sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText('Placing ' + piece.emoji + ' — tap a ring', 34, 45);
      }
    }

    if (state.msgTimer > 0 && state.msg) {
      ctx.globalAlpha = Math.min(1, state.msgTimer / 0.3);
      ctx.fillStyle = 'rgba(50, 30, 8, 0.72)';
      const tw = Math.min(600, ctx.measureText(state.msg).width + 70);
      roundRect(ctx, W / 2 - tw / 2, 92, tw, 44, 22);
      ctx.fill();
      ctx.fillStyle = state.msgColor;
      ctx.font = '900 20px "Nunito", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(state.msg, W / 2, 121);
      ctx.globalAlpha = 1;
    }
  }

  function draw() {
    if (!ctx) return;
    ctx.clearRect(0, 0, W, H);
    drawSky();
    drawSand();
    drawCastle();
    drawTargets();
    drawPieces();
    drawOverlay();
  }

  // ---------- input ----------
  function canvasPoint(e) {
    const r = canvas.getBoundingClientRect();
    const scaleX = W / r.width;
    const scaleY = H / r.height;
    return { x: (e.clientX - r.left) * scaleX, y: (e.clientY - r.top) * scaleY };
  }

  function bind() {
    if (canvas) {
      canvas.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        const p = canvasPoint(e);
        placeAt(p.x, p.y);
      });
    }

    document.querySelectorAll('.decor-btn').forEach((btn) => {
      btn.addEventListener('click', () => selectPiece(btn.dataset.piece));
    });

    const modalBtn = el('modal-btn');
    if (modalBtn) modalBtn.addEventListener('click', () => newGame(state.diff));

    if (typeof window.initGameFrame === 'function') {
      window.initGameFrame({
        title: 'Sandcastle Builder',
        emoji: '🏰',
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

  window.__sand = {
    state: state,
    init: init,
    newGame: newGame,
    update: update,
    draw: draw,
    selectPiece: selectPiece,
    placeAt: placeAt,
    finish: finish,
    cfg: DIFFS,
    W: W,
    H: H,
    PIECES: PIECES,
    TOTAL: TOTAL
  };

  init();
})();
