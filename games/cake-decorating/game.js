(() => {
  'use strict';

  const W = 900;
  const H = 560;
  const BEST_KEY = 'best-cake-decorating';

  const DECOR = [
    { key: 'strawberry', emoji: '🍓', label: 'Strawberry' },
    { key: 'candle', emoji: '🕯️', label: 'Candle' },
    { key: 'flower', emoji: '🌸', label: 'Flower' },
    { key: 'cherry', emoji: '🍒', label: 'Cherry' },
    { key: 'star', emoji: '⭐', label: 'Star' }
  ];

  const ORDER_THEMES = [
    { name: 'Birthday Party', emoji: '🎂', items: ['candle', 'strawberry', 'cherry', 'star'] },
    { name: 'Garden Party', emoji: '🌷', items: ['flower', 'strawberry', 'star', 'cherry'] },
    { name: 'Princess Cake', emoji: '👑', items: ['flower', 'cherry', 'star', 'candle'] },
    { name: 'Berry Delight', emoji: '🍓', items: ['strawberry', 'cherry', 'flower', 'candle'] },
    { name: 'Twinkle Cake', emoji: '✨', items: ['star', 'candle', 'flower', 'strawberry'] },
    { name: 'Sweet Surprise', emoji: '🎁', items: ['cherry', 'strawberry', 'candle', 'flower'] }
  ];

  const DIFFS = {
    easy: { orders: 3, time: 80, items: 2, maxCount: 2, wrongPenalty: 15, mult: 1.0 },
    medium: { orders: 4, time: 70, items: 3, maxCount: 2, wrongPenalty: 20, mult: 1.15 },
    hard: { orders: 5, time: 60, items: 4, maxCount: 2, wrongPenalty: 25, mult: 1.3 }
  };

  // places on the cake where a topping can sit (top surface, middle and bottom tiers)
  const SLOTS = [
    [500, 222], [452, 228], [548, 228], [500, 248],
    [404, 292], [452, 286], [500, 292], [548, 286], [596, 292],
    [356, 352], [406, 344], [456, 350], [506, 344], [556, 350], [606, 344], [656, 352]
  ];

  const state = {
    cfg: DIFFS.easy,
    diff: 'easy',
    phase: 'design',
    timeLeft: 80,
    orderIdx: 0,
    totalOrders: 3,
    score: 0,
    best: 0,
    order: null,
    selected: 'strawberry',
    decor: [],
    slotIdx: 0,
    wrong: 0,
    serveTimer: 0,
    msg: '',
    msgTimer: 0,
    shake: 0,
    floats: [],
    sparkles: [],
    result: null,
    modal: null
  };

  const el = (id) => document.getElementById(id);

  function rand(a, b) {
    return a + Math.random() * (b - a);
  }

  function randInt(a, b) {
    return Math.floor(rand(a, b + 1));
  }

  function shuffle(list) {
    const copy = list.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function emojiFor(key) {
    const d = DECOR.find((item) => item.key === key);
    return d ? d.emoji : '🍓';
  }

  function loadBest() {
    try {
      const saved = Number(localStorage.getItem(BEST_KEY) || 0);
      state.best = Number.isFinite(saved) ? saved : 0;
    } catch (e) {
      state.best = 0;
    }
  }

  function makeOrder() {
    const theme = shuffle(ORDER_THEMES)[0];
    const keys = shuffle(theme.items).slice(0, state.cfg.items);
    return {
      theme: theme.name,
      emoji: theme.emoji,
      items: keys.map((key) => ({
        key: key,
        emoji: emojiFor(key),
        count: randInt(1, state.cfg.maxCount),
        placed: 0
      }))
    };
  }

  function orderDone() {
    if (!state.order) return false;
    return state.order.items.every((item) => item.placed >= item.count);
  }

  function setText(id, value) {
    const node = el(id);
    if (node) node.textContent = String(value);
  }

  function syncStats() {
    setText('stat-time', Math.max(0, Math.ceil(state.timeLeft)));
    setText('stat-order', Math.min(state.orderIdx + 1, state.totalOrders) + '/' + state.totalOrders);
    setText('stat-score', state.score);
    setText('stat-best', state.best);

    const buttons = document.querySelectorAll('.c-decor');
    for (let i = 0; i < buttons.length; i++) {
      const btn = buttons[i];
      const key = btn.getAttribute('data-decor');
      const badge = btn.querySelector('b');
      const item = state.order ? state.order.items.find((it) => it.key === key) : null;
      const active = state.selected === key;
      if (active) btn.classList.add('active');
      else btn.classList.remove('active');
      btn.style.opacity = item ? '1' : '0.62';
      if (badge) badge.textContent = item ? item.placed + '/' + item.count : '–';
    }

    const serve = el('cake-serve');
    if (serve) {
      if (orderDone() && state.phase === 'design') serve.classList.add('ready');
      else serve.classList.remove('ready');
    }
  }

  function showModal(show, title, text) {
    if (show) state.modal = { title: title, text: text, shown: true };
    const modal = el('modal');
    if (!modal) return;
    const titleNode = el('modal-title');
    const textNode = el('modal-text');
    if (title && titleNode) titleNode.textContent = title;
    if (text && textNode) textNode.textContent = text;
    if (show) modal.classList.remove('hidden');
    else modal.classList.add('hidden');
  }

  function say(text, seconds) {
    state.msg = text;
    state.msgTimer = seconds || 1.5;
  }

  function floatText(text, x, y, color) {
    state.floats.push({ text: text, x: x, y: y, life: 1.1, color: color || '#c2456b' });
  }

  function sparkle(x, y) {
    for (let i = 0; i < 6; i++) {
      state.sparkles.push({
        x: x,
        y: y,
        vx: rand(-70, 70),
        vy: rand(-90, -20),
        life: rand(0.4, 0.8),
        color: ['#ffd166', '#ff9fbd', '#b8e0ff'][i % 3]
      });
    }
  }

  function newGame(diffKey) {
    const key = DIFFS[diffKey] ? diffKey : 'easy';
    state.diff = key;
    state.cfg = DIFFS[key];
    loadBest();
    state.phase = 'design';
    state.timeLeft = state.cfg.time;
    state.orderIdx = 0;
    state.totalOrders = state.cfg.orders;
    state.score = 0;
    state.wrong = 0;
    state.decor = [];
    state.slotIdx = 0;
    state.floats = [];
    state.sparkles = [];
    state.serveTimer = 0;
    state.msg = '';
    state.msgTimer = 0;
    state.shake = 0;
    state.result = null;
    state.order = makeOrder();
    state.selected = state.order.items[0].key;
    showModal(false);
    syncStats();
  }

  function selectDecor(key) {
    if (state.phase !== 'design') return false;
    if (!DECOR.some((d) => d.key === key)) return false;
    state.selected = key;
    syncStats();
    return true;
  }

  function halfExtent() {
    return { x: 330, y: 210, w: 350, h: 240 };
  }

  function placeAt(x, y) {
    if (state.phase !== 'design') return false;
    const b = halfExtent();
    if (x < b.x || x > b.x + b.w || y < b.y || y > b.y + b.h) return false;

    const item = state.order ? state.order.items.find((it) => it.key === state.selected) : null;
    if (!item || item.placed >= item.count) {
      state.score = Math.max(0, state.score - state.cfg.wrongPenalty);
      state.wrong += 1;
      state.shake = 0.3;
      say('Oops — that topping is not needed! −' + state.cfg.wrongPenalty, 1.5);
      syncStats();
      return false;
    }

    item.placed += 1;
    const slot = SLOTS[state.slotIdx % SLOTS.length];
    state.slotIdx += 1;
    state.decor.push({ emoji: item.emoji, x: slot[0] + rand(-5, 5), y: slot[1] + rand(-4, 4), rot: rand(-0.18, 0.18), pop: 1 });
    state.score += 40;
    floatText('+40', slot[0], slot[1] - 30, '#e0567f');
    sparkle(slot[0], slot[1]);
    if (orderDone()) say('Order complete — serve it!', 2.0);
    else say('Nice topping!', 0.5);
    syncStats();
    return true;
  }

  function serve() {
    if (state.phase !== 'design') return false;
    if (!orderDone()) {
      say('The order is not ready yet!', 1.4);
      return false;
    }
    state.score += 150;
    const perfect = state.wrong === 0;
    if (perfect) state.score += 100;
    floatText(perfect ? 'PERFECT +250' : 'SERVED +150', 500, 200, '#b03a5e');
    for (let i = 0; i < 14; i++) sparkle(rand(380, 620), rand(200, 380));
    state.orderIdx += 1;
    state.phase = 'serve';
    state.serveTimer = 0.9;
    say(perfect ? '🎉 Perfect cake! +250 tip' : '🎂 Order served! +150', 2.0);
    syncStats();
    return true;
  }

  function finish(won) {
    if (state.phase === 'over') return;
    state.phase = 'over';
    const timeBonus = won ? Math.round(state.timeLeft * 2) : 0;
    const finalScore = Math.round((state.score + timeBonus) * state.cfg.mult);
    if (finalScore > state.best) {
      state.best = finalScore;
      try { localStorage.setItem(BEST_KEY, String(state.best)); } catch (e) {}
    }
    let title = '🎂 Sweet Start!';
    if (finalScore >= 1600) title = '🏆 Cake Boss!';
    else if (finalScore >= 900) title = '✨ Pastry Artist!';
    const text = 'You served ' + state.orderIdx + ' of ' + state.totalOrders + ' orders for ' + finalScore +
      ' points' + (won ? ' before the shift ended' : ' when time ran out') + '. Best: ' + state.best + '.';
    state.result = { score: finalScore, orders: state.orderIdx, won: !!won };
    showModal(true, title, text);
    syncStats();
  }

  function update(dt) {
    if (state.phase === 'over') return;
    if (dt > 0.05) dt = 0.05;

    state.msgTimer = Math.max(0, state.msgTimer - dt);
    state.shake = Math.max(0, state.shake - dt);
    for (let i = state.floats.length - 1; i >= 0; i--) {
      const f = state.floats[i];
      f.y -= 46 * dt;
      f.life -= dt;
      if (f.life <= 0) state.floats.splice(i, 1);
    }
    for (let i = state.sparkles.length - 1; i >= 0; i--) {
      const p = state.sparkles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 120 * dt;
      p.life -= dt;
      if (p.life <= 0) state.sparkles.splice(i, 1);
    }
    for (let i = 0; i < state.decor.length; i++) {
      const d = state.decor[i];
      d.pop = Math.max(0, (d.pop || 0) - dt * 3);
    }

    if (state.phase === 'design') {
      state.timeLeft -= dt;
      if (state.timeLeft <= 0) {
        state.timeLeft = 0;
        finish(false);
      }
      return;
    }

    if (state.phase === 'serve') {
      state.serveTimer -= dt;
      if (state.serveTimer <= 0) {
        if (state.orderIdx >= state.totalOrders) {
          finish(true);
        } else {
          state.phase = 'design';
          state.order = makeOrder();
          state.decor = [];
          state.slotIdx = 0;
          state.wrong = 0;
          state.selected = state.order.items[0].key;
          syncStats();
        }
      }
    }
  }

  // ---------- drawing ----------
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
  }

  function drawBackground(ctx) {
    const wall = ctx.createLinearGradient(0, 0, 0, H);
    wall.addColorStop(0, '#ffe4ec');
    wall.addColorStop(0.55, '#fff0df');
    wall.addColorStop(1, '#fdf3dd');
    ctx.fillStyle = wall;
    ctx.fillRect(0, 0, W, H);

    // wallpaper stripes
    ctx.globalAlpha = 0.35;
    for (let x = 0; x < W; x += 64) {
      ctx.fillStyle = x % 128 === 0 ? '#ffd7e3' : '#ffe9d2';
      ctx.fillRect(x, 0, 32, 470);
    }
    ctx.globalAlpha = 1;

    // little window with sunshine
    ctx.fillStyle = '#cdeaf7';
    roundRect(ctx, 700, 60, 160, 130, 14);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 8;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
    ctx.beginPath();
    ctx.arc(770, 100, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(780, 60);
    ctx.lineTo(780, 190);
    ctx.moveTo(700, 125);
    ctx.lineTo(860, 125);
    ctx.stroke();

    // shelves with jars
    ctx.fillStyle = '#e9c6a2';
    ctx.fillRect(40, 120, 210, 14);
    ctx.fillRect(40, 230, 210, 14);
    const jars = ['#f7a8c4', '#ffd166', '#b8e0b0', '#c4b5f7'];
    for (let i = 0; i < 4; i++) {
      const jx = 58 + i * 46;
      ctx.fillStyle = jars[i];
      roundRect(ctx, jx, 78, 30, 42, 8);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      roundRect(ctx, jx - 2, 72, 34, 10, 5);
      ctx.fill();
    }
    for (let i = 0; i < 3; i++) {
      const cx2 = 66 + i * 62;
      ctx.fillStyle = '#ffffff';
      roundRect(ctx, cx2, 186, 46, 34, 8);
      ctx.fill();
      ctx.fillStyle = ['#f7a8c4', '#ffd166', '#a8d8ea'][i];
      roundRect(ctx, cx2 + 6, 178, 34, 12, 6);
      ctx.fill();
    }

    // counter
    ctx.fillStyle = '#d9a679';
    ctx.fillRect(0, 470, W, 90);
    ctx.fillStyle = '#c89264';
    ctx.fillRect(0, 470, W, 14);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    for (let x = 20; x < W; x += 90) ctx.fillRect(x, 500, 52, 6);

    // bunting
    ctx.strokeStyle = '#f0a0b8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, 34);
    ctx.quadraticCurveTo(450, 66, W, 34);
    ctx.stroke();
    const flagColors = ['#f7a8c4', '#ffd166', '#a8d8ea', '#b8e0b0', '#c4b5f7'];
    for (let i = 0; i < 14; i++) {
      const t = i / 13;
      const x = t * W;
      const y = 36 + Math.sin(t * Math.PI) * 26;
      ctx.fillStyle = flagColors[i % flagColors.length];
      ctx.beginPath();
      ctx.moveTo(x - 12, y);
      ctx.lineTo(x + 12, y);
      ctx.lineTo(x, y + 22);
      ctx.closePath();
      ctx.fill();
    }
  }

  function drawCake(ctx) {
    // stand
    ctx.fillStyle = '#d8c3e8';
    ctx.beginPath();
    ctx.ellipse(500, 452, 205, 24, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#c9aee0';
    ctx.fillRect(486, 424, 28, 28);
    ctx.fillStyle = '#e7dcf5';
    ctx.beginPath();
    ctx.ellipse(500, 424, 120, 16, 0, 0, Math.PI * 2);
    ctx.fill();

    // bottom tier
    const tierBottom = ctx.createLinearGradient(0, 330, 0, 440);
    tierBottom.addColorStop(0, '#ffd9e6');
    tierBottom.addColorStop(1, '#f6a9c3');
    ctx.fillStyle = tierBottom;
    roundRect(ctx, 330, 330, 340, 100, 18);
    ctx.fill();
    ctx.fillStyle = '#fff2f7';
    ctx.fillRect(330, 330, 340, 22);
    ctx.fillStyle = '#ffd9e6';
    for (let x = 336; x < 664; x += 26) {
      ctx.beginPath();
      ctx.arc(x, 352, 12, 0, Math.PI);
      ctx.fill();
    }

    // middle tier
    const tierMid = ctx.createLinearGradient(0, 282, 0, 340);
    tierMid.addColorStop(0, '#fff0c9');
    tierMid.addColorStop(1, '#f7d488');
    ctx.fillStyle = tierMid;
    roundRect(ctx, 372, 282, 256, 58, 14);
    ctx.fill();
    ctx.fillStyle = '#fffaf0';
    ctx.fillRect(372, 282, 256, 18);
    ctx.fillStyle = '#fff0c9';
    for (let x = 380; x < 620; x += 24) {
      ctx.beginPath();
      ctx.arc(x, 300, 11, 0, Math.PI);
      ctx.fill();
    }

    // top tier
    const tierTop = ctx.createLinearGradient(0, 232, 0, 292);
    tierTop.addColorStop(0, '#ffe3ea');
    tierTop.addColorStop(1, '#f9b6c9');
    ctx.fillStyle = tierTop;
    roundRect(ctx, 408, 232, 184, 58, 14);
    ctx.fill();
    ctx.fillStyle = '#fff6fa';
    ctx.beginPath();
    ctx.ellipse(500, 234, 92, 22, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffd9e6';
    for (let x = 418; x < 590; x += 22) {
      ctx.beginPath();
      ctx.arc(x, 250, 10, 0, Math.PI);
      ctx.fill();
    }

    // sprinkles scattered on top
    ctx.globalAlpha = 0.9;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const rx = 70 * Math.cos(a);
      const ry = 14 * Math.sin(a);
      ctx.fillStyle = ['#ff8fab', '#ffd166', '#8fd3f4', '#9ee493'][i % 4];
      ctx.beginPath();
      ctx.ellipse(500 + rx, 234 + ry - 4, 4, 2, a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // placed toppings
    for (let i = 0; i < state.decor.length; i++) {
      const d = state.decor[i];
      ctx.save();
      ctx.translate(d.x, d.y);
      const scale = 1 + (d.pop || 0) * 0.35;
      ctx.rotate(d.rot);
      ctx.globalAlpha = 0.15;
      ctx.fillStyle = '#7a4a5c';
      ctx.beginPath();
      ctx.ellipse(0, 16, 11, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.font = Math.round(24 * scale) + 'px "Apple Color Emoji", "Segoe UI Emoji", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(d.emoji, 0, 0);
      ctx.restore();
    }
  }

  function drawOrderCard(ctx) {
    if (!state.order) return;
    const x = 24;
    const y = 66;
    const w = 262;
    const h = 286;
    ctx.save();
    ctx.shadowColor = 'rgba(150, 90, 110, 0.22)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 8;
    ctx.fillStyle = '#fffdfc';
    roundRect(ctx, x, y, w, h, 18);
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = '#f2cbd8';
    ctx.lineWidth = 3;
    roundRect(ctx, x, y, w, h, 18);
    ctx.stroke();

    ctx.fillStyle = '#8b4a5e';
    ctx.font = '800 20px "Nunito", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('📋 ORDER', x + 18, y + 30);

    ctx.fillStyle = '#e0567f';
    ctx.font = '800 17px "Nunito", sans-serif';
    ctx.fillText(state.order.emoji + '  ' + state.order.theme, x + 18, y + 60);

    ctx.strokeStyle = '#f6dbe4';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x + 16, y + 76);
    ctx.lineTo(x + w - 16, y + 76);
    ctx.stroke();

    for (let i = 0; i < state.order.items.length; i++) {
      const item = state.order.items[i];
      const row = y + 112 + i * 52;
      const done = item.placed >= item.count;
      ctx.fillStyle = done ? '#eaf8ee' : '#fff5f8';
      roundRect(ctx, x + 14, row - 26, w - 28, 44, 12);
      ctx.fill();
      if (done) {
        ctx.strokeStyle = '#a8dfb4';
        ctx.lineWidth = 2;
        roundRect(ctx, x + 14, row - 26, w - 28, 44, 12);
        ctx.stroke();
      }
      ctx.font = '24px "Apple Color Emoji", "Segoe UI Emoji", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(item.emoji, x + 26, row + 2);
      ctx.fillStyle = '#7c4a5a';
      ctx.font = '800 16px "Nunito", sans-serif';
      ctx.fillText(item.placed + ' / ' + item.count, x + 66, row + 5);
      ctx.textAlign = 'right';
      ctx.fillStyle = done ? '#3f9d5d' : '#c9a2ae';
      ctx.font = '800 20px "Nunito", sans-serif';
      ctx.fillText(done ? '✓' : '…', x + w - 26, row + 5);
    }

    const total = state.order.items.reduce((n, it) => n + it.count, 0);
    const placed = state.order.items.reduce((n, it) => n + it.placed, 0);
    ctx.fillStyle = '#b98a9a';
    ctx.font = '700 13px "Nunito", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('Toppings placed: ' + placed + ' / ' + total, x + 18, y + h - 16);
  }

  function drawHud(ctx) {
    // shift timer bar (top centre)
    const barW = 250;
    const barX = (W - barW) / 2;
    const barY = 26;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
    roundRect(ctx, barX, barY, barW, 18, 9);
    ctx.fill();
    const frac = state.cfg.time ? Math.max(0, Math.min(1, state.timeLeft / state.cfg.time)) : 0;
    ctx.fillStyle = frac > 0.25 ? '#f7a8c4' : '#ff6b6b';
    roundRect(ctx, barX, barY, Math.max(8, barW * frac), 18, 9);
    ctx.fill();
    ctx.fillStyle = 'rgba(120, 60, 80, 0.55)';
    roundRect(ctx, barX + barW - 120, barY + 24, 120, 22, 11);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 13px "Nunito", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('SHIFT ' + Math.max(0, Math.ceil(state.timeLeft)) + 's', barX + barW - 8, barY + 40);

    // message pill
    if (state.msgTimer > 0) {
      ctx.globalAlpha = Math.min(1, state.msgTimer * 2);
      ctx.fillStyle = 'rgba(150, 70, 95, 0.88)';
      roundRect(ctx, 290, 64, 380, 40, 20);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 16px "Nunito", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(state.msg, 480, 90);
      ctx.globalAlpha = 1;
    }

    // floats
    ctx.textAlign = 'center';
    ctx.font = '800 18px "Nunito", sans-serif';
    for (const f of state.floats) {
      ctx.globalAlpha = Math.max(0, Math.min(1, f.life * 1.6));
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;

    // sparkles
    for (const p of state.sparkles) {
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life * 2));
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function draw() {
    const canvas = el('game-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.save();
    const shake = state.shake > 0 ? Math.sin(state.shake * 90) * state.shake * 14 : 0;
    ctx.translate(shake, 0);
    drawBackground(ctx);
    drawCake(ctx);
    ctx.restore();
    drawOrderCard(ctx);
    drawHud(ctx);
  }

  // ---------- input ----------
  function canvasPoint(event) {
    const canvas = el('game-canvas');
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    return {
      x: ((event.clientX - rect.left) / rect.width) * W,
      y: ((event.clientY - rect.top) / rect.height) * H
    };
  }

  function bind() {
    const canvas = el('game-canvas');
    if (canvas) {
      canvas.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        const p = canvasPoint(event);
        if (p) placeAt(p.x, p.y);
      });
    }
    const decorButtons = document.querySelectorAll('.c-decor');
    for (let i = 0; i < decorButtons.length; i++) {
      const btn = decorButtons[i];
      btn.addEventListener('click', () => selectDecor(btn.getAttribute('data-decor')));
    }
    const serveBtn = el('cake-serve');
    if (serveBtn) serveBtn.addEventListener('click', () => serve());

    document.addEventListener('keydown', (event) => {
      const key = event.key;
      const index = '12345'.indexOf(key);
      if (index >= 0 && DECOR[index]) {
        event.preventDefault();
        selectDecor(DECOR[index].key);
      } else if (key === 'Enter') {
        event.preventDefault();
        serve();
      }
    });

    if (typeof window.initGameFrame === 'function') {
      window.initGameFrame({
        title: 'Cake Decorating',
        emoji: '🎂',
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

  window.__cake = {
    state: state,
    init: init,
    newGame: newGame,
    update: update,
    draw: draw,
    selectDecor: selectDecor,
    placeAt: placeAt,
    serve: serve,
    finish: finish,
    orderDone: orderDone,
    cfg: DIFFS,
    DECOR: DECOR,
    ORDER_THEMES: ORDER_THEMES,
    W: W,
    H: H
  };

  init();
})();
