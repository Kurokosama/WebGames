/* Pottery — shape the clay to match each order, then fire it. */
(function () {
  'use strict';

  const canvas = document.getElementById('game-canvas');
  const ctx = canvas ? canvas.getContext('2d') : null;
  const W = 900;
  const H = 560;
  const BEST_KEY = 'best-pottery';
  const WHEEL = { x: 450, y: 388 };

  const ORDER_POOL = [
    { name: 'Tall Vase', emoji: '🏺', hMin: 0.64, hMax: 0.82, wMin: 0.26, wMax: 0.42 },
    { name: 'Wide Bowl', emoji: '🥣', hMin: 0.14, hMax: 0.3, wMin: 0.62, wMax: 0.82 },
    { name: 'Cozy Mug', emoji: '☕', hMin: 0.3, hMax: 0.46, wMin: 0.44, wMax: 0.6 },
    { name: 'Garden Planter', emoji: '🪴', hMin: 0.42, hMax: 0.56, wMin: 0.5, wMax: 0.68 },
    { name: 'Soda Bottle', emoji: '🍶', hMin: 0.56, hMax: 0.72, wMin: 0.34, wMax: 0.5 }
  ];

  const DIFFS = {
    easy: { orders: 3, time: 75, mult: 1.0 },
    medium: { orders: 3, time: 65, mult: 1.15 },
    hard: { orders: 4, time: 58, mult: 1.3 }
  };

  const state = {
    cfg: DIFFS.easy,
    diff: 'easy',
    phase: 'shape', // shape | result | over
    timeLeft: 75,
    orderIdx: 0,
    totalOrders: 3,
    orders: [],
    h: 0.12,
    w: 0.5,
    raising: false,
    score: 0,
    best: 0,
    msg: '',
    msgColor: '#fff',
    msgTimer: 0,
    shake: 0,
    wheelT: 0,
    resultTimer: 0,
    resultText: '',
    resultPts: 0,
    sparkles: [],
    floats: [],
    result: null,
    modal: null
  };

  function el(id) { return document.getElementById(id); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function roundRect(c, x, y, w, h, r) {
    c.beginPath();
    c.roundRect(x, y, w, h, r);
  }

  function showModal(shown, title, text) {
    state.modal = shown ? { title: title, text: text } : null;
    const modal = el('modal');
    if (!modal) return;
    if (shown) {
      const t = el('modal-title'); if (t) t.textContent = title;
      const p = el('modal-text'); if (p) p.textContent = text;
      modal.classList.remove('hidden');
    } else {
      modal.classList.add('hidden');
    }
  }

  function loadBest() {
    try {
      const v = parseInt(localStorage.getItem(BEST_KEY), 10);
      state.best = Number.isFinite(v) ? v : 0;
    } catch (e) { state.best = 0; }
  }

  function syncStats() {
    const t = el('stat-time'); if (t) t.textContent = Math.ceil(state.timeLeft) + 's';
    const o = el('stat-order'); if (o) o.textContent = Math.min(state.totalOrders, state.orderIdx + 1) + ' / ' + state.totalOrders;
    const s = el('stat-score'); if (s) s.textContent = String(state.score);
    const b = el('stat-best'); if (b) b.textContent = String(state.best);
  }

  function say(text, color, dur) {
    state.msg = text;
    state.msgColor = color || '#fff';
    state.msgTimer = dur || 1.3;
  }

  function pickOrders(count) {
    const pool = ORDER_POOL.slice();
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = pool[i]; pool[i] = pool[j]; pool[j] = tmp;
    }
    return pool.slice(0, count).map((o) => ({
      name: o.name, emoji: o.emoji,
      hMin: o.hMin, hMax: o.hMax, wMin: o.wMin, wMax: o.wMax
    }));
  }

  function currentOrder() {
    return state.orders[state.orderIdx] || ORDER_POOL[0];
  }

  function resetClay() {
    state.h = 0.12;
    state.w = 0.5;
    state.raising = false;
  }

  function newGame(diff) {
    state.diff = DIFFS[diff] ? diff : 'easy';
    state.cfg = DIFFS[state.diff];
    state.phase = 'shape';
    state.timeLeft = state.cfg.time;
    state.orderIdx = 0;
    state.totalOrders = state.cfg.orders;
    state.orders = pickOrders(state.totalOrders);
    state.score = 0;
    state.msg = '';
    state.msgTimer = 0;
    state.shake = 0;
    state.result = null;
    state.resultText = '';
    state.resultPts = 0;
    state.resultTimer = 0;
    state.sparkles = [];
    state.floats = [];
    resetClay();
    showModal(false);
    syncStats();
  }

  function outsideBand(v, lo, hi) {
    if (v < lo) return lo - v;
    if (v > hi) return v - hi;
    return 0;
  }

  function fire() {
    if (state.phase !== 'shape') return null;
    const order = currentOrder();
    const hd = outsideBand(state.h, order.hMin, order.hMax);
    const wd = outsideBand(state.w, order.wMin, order.wMax);
    const hMatch = clamp(1 - hd / 0.2, 0, 1);
    const wMatch = clamp(1 - wd / 0.2, 0, 1);
    const inside = hd === 0 && wd === 0;
    const base = 60 + 120 * ((hMatch + wMatch) / 2);
    const pts = Math.round((base + (inside ? 80 : 0)) * state.cfg.mult);

    state.score += pts;
    state.resultPts = pts;
    state.resultText = inside ? '🔥 Perfect shape! +' + pts
      : (hMatch + wMatch) / 2 > 0.55 ? '👍 Nice pot! +' + pts
        : '🏺 A bit off — +' + pts;
    state.phase = 'result';
    state.resultTimer = 1.25;
    state.raising = false;
    say(inside ? 'Perfect match!' : 'Fired!', inside ? '#b6ff7a' : '#ffe066', 1.2);

    if (inside) {
      for (let i = 0; i < 18; i++) {
        state.sparkles.push({
          x: WHEEL.x + rand(-90, 90), y: WHEEL.y - rand(40, 160),
          vx: rand(-90, 90), vy: rand(-160, -40), life: rand(0.5, 1.0), r: rand(2, 5),
          color: ['#ffd166', '#ffb4a2', '#c3f584'][i % 3]
        });
      }
    }
    syncStats();
    return { pts: pts, inside: inside, h: state.h, w: state.w };
  }

  function orderDone() {
    state.orderIdx += 1;
    if (state.orderIdx >= state.totalOrders) {
      finish(true);
      return;
    }
    resetClay();
    state.phase = 'shape';
    syncStats();
  }

  function finish(won) {
    if (state.phase === 'over') return null;
    state.phase = 'over';
    let raw = state.score + (won ? Math.round(state.timeLeft * 3) : 0);
    const finalScore = Math.round(raw * state.cfg.mult);
    if (finalScore > state.best) {
      state.best = finalScore;
      try { localStorage.setItem(BEST_KEY, String(state.best)); } catch (e) {}
    }
    let title = '🏺 Fun with Clay!';
    if (finalScore >= 900) title = '🏆 Master Potter!';
    else if (finalScore >= 550) title = '✨ Clay Artist!';
    const text = 'You shaped ' + state.orderIdx + ' of ' + state.totalOrders + ' orders for ' +
      finalScore + ' points. Best: ' + state.best + '.';
    state.result = { score: finalScore, orders: state.orderIdx, won: !!won };
    showModal(true, title, text);
    syncStats();
    return state.result;
  }

  function update(dt) {
    if (state.phase === 'over') return;
    if (dt > 0.05) dt = 0.05;
    state.msgTimer = Math.max(0, state.msgTimer - dt);
    state.shake = Math.max(0, state.shake - dt);
    state.wheelT += dt;

    for (let i = state.floats.length - 1; i >= 0; i--) {
      const f = state.floats[i];
      f.y -= 32 * dt; f.life -= dt;
      if (f.life <= 0) state.floats.splice(i, 1);
    }
    for (let i = state.sparkles.length - 1; i >= 0; i--) {
      const s = state.sparkles[i];
      s.x += s.vx * dt; s.y += s.vy * dt; s.vy += 240 * dt; s.life -= dt;
      if (s.life <= 0) state.sparkles.splice(i, 1);
    }

    if (state.phase === 'shape') {
      state.timeLeft = Math.max(0, state.timeLeft - dt);
      if (state.raising) {
        state.h = clamp(state.h + 0.55 * dt, 0, 1);
      }
      if (state.timeLeft <= 0) finish(false);
    } else if (state.phase === 'result') {
      state.resultTimer -= dt;
      if (state.resultTimer <= 0) orderDone();
    }
  }

  // ---------- drawing ----------
  function drawStudio() {
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#f3e3cd');
    bg.addColorStop(1, '#dcbfa0');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // back wall shelves with finished pots
    ctx.fillStyle = '#b98a5d';
    ctx.fillRect(60, 118, 300, 12);
    ctx.fillRect(560, 96, 280, 12);
    ctx.fillRect(80, 214, 240, 10);
    const shelfPots = [
      [92, 118, '#d9774b', 18], [140, 118, '#8aa37b', 22], [196, 118, '#7d93b2', 16],
      [588, 96, '#c98f5a', 20], [650, 96, '#a06a9a', 17], [712, 96, '#d9a05b', 23],
      [112, 214, '#9a7ab0', 15], [176, 214, '#cf7a58', 19]
    ];
    for (const p of shelfPots) {
      ctx.fillStyle = p[2];
      ctx.beginPath();
      ctx.ellipse(p[0], p[1] - p[3], p[3] * 0.62, p[3], 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.12)';
      ctx.beginPath();
      ctx.ellipse(p[0], p[1] - p[3] * 0.4, p[3] * 0.4, p[3] * 0.18, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // hanging plant
    ctx.strokeStyle = '#6d9c6a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(786, 0); ctx.lineTo(786, 46); ctx.stroke();
    ctx.fillStyle = '#558b4e';
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.ellipse(786 + (i - 2) * 14, 56 + (i % 2) * 12, 10, 16, i * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // floor
    ctx.fillStyle = '#c9a27c';
    ctx.fillRect(0, 470, W, 90);
    ctx.strokeStyle = 'rgba(109, 76, 65, 0.18)';
    ctx.lineWidth = 2;
    for (let x = 0; x < W; x += 90) {
      ctx.beginPath();
      ctx.moveTo(x, 470); ctx.lineTo(x + 60, H); ctx.stroke();
    }
  }

  function drawWheel() {
    // table
    ctx.fillStyle = '#7b4a24';
    ctx.beginPath();
    ctx.roundRect(WHEEL.x - 170, WHEEL.y + 66, 340, 74, 18);
    ctx.fill();
    ctx.fillStyle = '#9c5f2f';
    ctx.beginPath();
    ctx.roundRect(WHEEL.x - 150, WHEEL.y + 52, 300, 30, 12);
    ctx.fill();

    // spinning disc
    ctx.save();
    ctx.translate(WHEEL.x, WHEEL.y + 40);
    ctx.scale(1, 0.32);
    ctx.fillStyle = '#5d4037';
    ctx.beginPath();
    ctx.arc(0, 0, 138, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 4;
    for (let r = 40; r < 138; r += 26) {
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255, 214, 150, 0.35)';
    ctx.lineWidth = 6;
    ctx.rotate(state.wheelT * 2.2);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 34, Math.sin(a) * 34);
      ctx.lineTo(Math.cos(a) * 132, Math.sin(a) * 132);
      ctx.stroke();
    }
    ctx.restore();
  }

  function potMetrics() {
    const height = 46 + state.h * 208;
    const width = 54 + state.w * 168;
    return { height: height, width: width };
  }

  function drawGhost() {
    const order = currentOrder();
    if (!order) return;
    const hm = (order.hMin + order.hMax) / 2;
    const wm = (order.wMin + order.wMax) / 2;
    const ty = WHEEL.y + 34;
    const height = 46 + hm * 208;
    const width = 54 + wm * 168;
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.setLineDash([9, 7]);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(WHEEL.x, ty - height, width / 2, 10, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(WHEEL.x - width / 2, ty - height);
    ctx.quadraticCurveTo(WHEEL.x - width * 0.72, ty - height * 0.52, WHEEL.x - width * 0.4, ty - 4);
    ctx.lineTo(WHEEL.x + width * 0.4, ty - 4);
    ctx.quadraticCurveTo(WHEEL.x + width * 0.72, ty - height * 0.52, WHEEL.x + width / 2, ty - height);
    ctx.stroke();
    ctx.restore();
  }

  function drawPot() {
    const m = potMetrics();
    const ty = WHEEL.y + 36;
    const topY = ty - m.height;
    const half = m.width / 2;

    ctx.save();
    // shadow on the wheel
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath();
    ctx.ellipse(WHEEL.x, ty + 2, half * 0.9, 12, 0, 0, Math.PI * 2);
    ctx.fill();

    // clay body
    const grad = ctx.createLinearGradient(WHEEL.x - half, topY, WHEEL.x + half, ty);
    grad.addColorStop(0, '#c1734a');
    grad.addColorStop(0.45, '#d98a5c');
    grad.addColorStop(1, '#a55a33');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(WHEEL.x - half * 0.8, ty);
    ctx.bezierCurveTo(WHEEL.x - half * 1.05, ty - m.height * 0.42, WHEEL.x - half * 0.86, topY + m.height * 0.16, WHEEL.x - half * 0.94, topY + 10);
    ctx.quadraticCurveTo(WHEEL.x, topY - 12, WHEEL.x + half * 0.94, topY + 10);
    ctx.bezierCurveTo(WHEEL.x + half * 0.86, topY + m.height * 0.16, WHEEL.x + half * 1.05, ty - m.height * 0.42, WHEEL.x + half * 0.8, ty);
    ctx.quadraticCurveTo(WHEEL.x, ty + 12, WHEEL.x - half * 0.8, ty);
    ctx.closePath();
    ctx.fill();

    // rim
    ctx.fillStyle = '#e6a172';
    ctx.beginPath();
    ctx.ellipse(WHEEL.x, topY + 8, half * 0.92, 13, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#8d4a27';
    ctx.beginPath();
    ctx.ellipse(WHEEL.x, topY + 8, half * 0.7, 8.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // throwing lines
    ctx.strokeStyle = 'rgba(120, 62, 32, 0.35)';
    ctx.lineWidth = 2;
    for (let i = 1; i <= 4; i++) {
      const y = ty - (m.height - 16) * (i / 5);
      const spread = half * (0.62 + 0.3 * Math.sin((i / 5) * Math.PI));
      ctx.beginPath();
      ctx.ellipse(WHEEL.x, y, spread, 7, 0, 0, Math.PI);
      ctx.stroke();
    }

    // clay sheen
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.beginPath();
    ctx.ellipse(WHEEL.x - half * 0.36, topY + m.height * 0.34, half * 0.16, m.height * 0.24, -0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawOrderCard() {
    const order = currentOrder();
    if (!order || state.phase === 'over') return;
    const insideH = state.h >= order.hMin && state.h <= order.hMax;
    const insideW = state.w >= order.wMin && state.w <= order.wMax;
    const cardX = 24;
    const cardY = 20;
    const cardW = 300;
    const cardH = 118;

    ctx.save();
    ctx.fillStyle = 'rgba(62, 39, 35, 0.82)';
    roundRect(ctx, cardX, cardY, cardW, cardH, 18);
    ctx.fill();
    ctx.strokeStyle = insideH && insideW ? '#b6ff7a' : 'rgba(255,255,255,0.2)';
    ctx.lineWidth = 2.5;
    roundRect(ctx, cardX, cardY, cardW, cardH, 18);
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.font = '900 20px "Nunito", sans-serif';
    ctx.fillStyle = '#ffe8c9';
    ctx.fillText(order.emoji + ' ' + order.name, cardX + 18, cardY + 34);
    ctx.font = '700 14px "Nunito", sans-serif';
    ctx.fillStyle = 'rgba(255, 232, 201, 0.85)';
    ctx.fillText('Height ' + Math.round(order.hMin * 100) + '–' + Math.round(order.hMax * 100) + '%  •  Rim ' +
      Math.round(order.wMin * 100) + '–' + Math.round(order.wMax * 100) + '%', cardX + 18, cardY + 60);

    // order progress dots
    for (let i = 0; i < state.totalOrders; i++) {
      ctx.beginPath();
      ctx.arc(cardX + cardW - 28 - i * 18, cardY + 32, i === state.orderIdx ? 6 : 4, 0, Math.PI * 2);
      ctx.fillStyle = i < state.orderIdx ? '#b6ff7a' : i === state.orderIdx ? '#ffe066' : 'rgba(255,255,255,0.25)';
      ctx.fill();
    }

    // your pot meters
    const meterY = cardY + 76;
    ctx.font = '700 12px "Nunito", sans-serif';
    ctx.fillStyle = insideH ? '#b6ff7a' : 'rgba(255,255,255,0.75)';
    ctx.fillText('Your height: ' + Math.round(state.h * 100) + '%', cardX + 18, meterY + 4);
    ctx.fillStyle = insideW ? '#b6ff7a' : 'rgba(255,255,255,0.75)';
    ctx.fillText('Your rim: ' + Math.round(state.w * 100) + '%', cardX + 18, meterY + 22);

    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    roundRect(ctx, cardX + 172, meterY - 8, 108, 8, 4); ctx.fill();
    ctx.fillStyle = '#c1734a';
    roundRect(ctx, cardX + 172, meterY - 8, 108 * clamp(state.h, 0, 1), 8, 4); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    roundRect(ctx, cardX + 172, meterY + 10, 108, 8, 4); ctx.fill();
    ctx.fillStyle = '#8aa37b';
    roundRect(ctx, cardX + 172, meterY + 10, 108 * clamp(state.w, 0, 1), 8, 4); ctx.fill();
    ctx.restore();
  }

  function drawHud() {
    // timer bar top-right
    const frac = clamp(state.timeLeft / state.cfg.time, 0, 1);
    ctx.fillStyle = 'rgba(62, 39, 35, 0.6)';
    roundRect(ctx, W - 258, 24, 234, 34, 17); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    roundRect(ctx, W - 246, 36, 210, 10, 5); ctx.fill();
    ctx.fillStyle = frac > 0.3 ? '#b6ff7a' : '#ff8f6b';
    roundRect(ctx, W - 246, 36, 210 * frac, 10, 5); ctx.fill();
    ctx.fillStyle = 'rgba(90, 60, 30, 0.85)';
    roundRect(ctx, W - 118, 60, 94, 22, 8); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = '800 13px "Nunito", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(Math.ceil(state.timeLeft) + 's', W - 24, 74);

    // message
    if (state.msgTimer > 0 && state.msg) {
      ctx.globalAlpha = Math.min(1, state.msgTimer / 0.3);
      ctx.textAlign = 'center';
      ctx.font = '900 20px "Nunito", sans-serif';
      const tw = Math.min(560, ctx.measureText(state.msg).width + 70);
      ctx.fillStyle = 'rgba(62, 39, 35, 0.85)';
      roundRect(ctx, W / 2 - tw / 2, 116, tw, 44, 22); ctx.fill();
      ctx.fillStyle = state.msgColor;
      ctx.fillText(state.msg, W / 2, 145);
      ctx.globalAlpha = 1;
    }

    // result banner
    if (state.phase === 'result' && state.resultText) {
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(62, 39, 35, 0.86)';
      roundRect(ctx, W / 2 - 240, 196, 480, 60, 26); ctx.fill();
      ctx.fillStyle = state.resultPts >= 200 ? '#b6ff7a' : '#ffe066';
      ctx.font = '900 24px "Nunito", sans-serif';
      ctx.fillText(state.resultText, W / 2, 234);
    }

    for (const s of state.sparkles) {
      ctx.globalAlpha = Math.max(0, s.life);
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    for (const f of state.floats) {
      ctx.globalAlpha = Math.max(0, Math.min(1, f.life));
      ctx.fillStyle = f.color;
      ctx.font = '900 24px "Nunito", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;
  }

  function draw() {
    if (!ctx) return;
    ctx.save();
    if (state.shake > 0) {
      ctx.translate(Math.sin(state.shake * 60) * 4, 0);
    }
    ctx.clearRect(0, 0, W, H);
    drawStudio();
    drawWheel();
    drawGhost();
    drawPot();
    drawOrderCard();
    drawHud();
    ctx.restore();
  }

  // ---------- input ----------
  function startRaise() {
    if (state.phase !== 'shape') return false;
    state.raising = true;
    const btn = el('pot-raise');
    if (btn) btn.classList.add('holding');
    return true;
  }

  function endRaise() {
    state.raising = false;
    const btn = el('pot-raise');
    if (btn) btn.classList.remove('holding');
  }

  function widen() {
    if (state.phase !== 'shape') return;
    state.w = clamp(state.w + 0.1, 0, 1);
    syncStats();
  }

  function narrow() {
    if (state.phase !== 'shape') return;
    state.w = clamp(state.w - 0.1, 0, 1);
    syncStats();
  }

  function bindHold(button) {
    if (!button) return;
    const down = (e) => { e.preventDefault(); startRaise(); };
    const up = (e) => { e.preventDefault(); endRaise(); };
    button.addEventListener('pointerdown', down);
    button.addEventListener('pointerup', up);
    button.addEventListener('pointercancel', up);
    button.addEventListener('pointerleave', up);
  }

  function bind() {
    const raiseBtn = el('pot-raise');
    bindHold(raiseBtn);

    const widerBtn = el('pot-wider');
    if (widerBtn) widerBtn.addEventListener('click', widen);
    const narrowBtn = el('pot-narrower');
    if (narrowBtn) narrowBtn.addEventListener('click', narrow);
    const fireBtn = el('pot-fire');
    if (fireBtn) fireBtn.addEventListener('click', fire);

    const howtoBtn = el('pot-howto');
    if (howtoBtn) howtoBtn.addEventListener('click', () => {
      const howto = el('how-to');
      if (howto) howto.classList.toggle('hidden');
    });

    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      if (e.code === 'ArrowUp') { e.preventDefault(); startRaise(); }
      else if (e.code === 'ArrowLeft') { e.preventDefault(); narrow(); }
      else if (e.code === 'ArrowRight') { e.preventDefault(); widen(); }
      else if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); fire(); }
    });
    window.addEventListener('keyup', (e) => {
      if (e.code === 'ArrowUp') endRaise();
    });

    const modalBtn = el('modal-btn');
    if (modalBtn) modalBtn.addEventListener('click', () => newGame(state.diff));

    if (canvas) {
      canvas.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        const r = canvas.getBoundingClientRect();
        const x = ((e.clientX - r.left) / r.width) * W;
        if (x < W / 3) narrow();
        else if (x > (W * 2) / 3) widen();
        else startRaise();
      });
    }

    if (typeof window.initGameFrame === 'function') {
      window.initGameFrame({
        title: 'Pottery',
        emoji: '🏺',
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

  window.__pot = {
    state: state,
    init: init,
    newGame: newGame,
    update: update,
    draw: draw,
    startRaise: startRaise,
    endRaise: endRaise,
    widen: widen,
    narrow: narrow,
    fire: fire,
    finish: finish,
    currentOrder: currentOrder,
    cfg: DIFFS,
    W: W,
    H: H,
    WHEEL: WHEEL
  };

  init();
})();
