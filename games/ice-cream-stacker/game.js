/* Ice Cream Stacker — build cones exactly how the customer asks. */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const BEST_KEY = 'best-ice-cream-stacker';

  const FLAVORS = {
    vanilla: { emoji: '🍦', name: 'Vanilla', color: '#fff1cf' },
    strawberry: { emoji: '🍓', name: 'Strawberry', color: '#f7a8bc' },
    chocolate: { emoji: '🍫', name: 'Chocolate', color: '#9a6b45' },
    matcha: { emoji: '🍵', name: 'Matcha', color: '#bfdc9c' },
    blueberry: { emoji: '🫐', name: 'Blueberry', color: '#a9c0ee' }
  };
  const TOPPINGS = {
    cherry: { emoji: '🍒', name: 'Cherry' },
    sprinkles: { emoji: '🍬', name: 'Sprinkles' },
    sauce: { emoji: '🍯', name: 'Caramel' },
    cookie: { emoji: '🍪', name: 'Cookie' }
  };
  const CUSTOMERS = ['🐻', '🐰', '🦊', '🐼', '🐸', '🐨', '🐮', '🐷'];
  const DIFFS = {
    easy: { time: 90, scoops: 2, toppings: 1, flavors: 3, toppingsPool: 2, mult: 1.0, label: 'Easy' },
    medium: { time: 80, scoops: 3, toppings: 1, flavors: 4, toppingsPool: 3, mult: 1.15, label: 'Medium' },
    hard: { time: 70, scoops: 3, toppings: 2, flavors: 5, toppingsPool: 4, mult: 1.35, label: 'Hard' }
  };

  function readBest() {
    try { return Number(localStorage.getItem(BEST_KEY)) || 0; } catch (e) { return 0; }
  }
  function saveBest(v) {
    try { localStorage.setItem(BEST_KEY, String(v)); } catch (e) { /* ignore */ }
  }
  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
  function shuffle(arr) {
    const out = arr.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }
  function round(n) { return Math.round(n); }

  const state = {
    status: 'idle',
    difficulty: 'easy',
    score: 0,
    best: readBest(),
    served: 0,
    combo: 0,
    timeLeft: 0,
    order: null,
    built: { scoops: [], toppings: [] },
    customer: '🐻',
    timers: [],
    raf: null,
    lastTs: 0,
    lastHudSec: -1
  };

  let els = {};

  function cacheEls() {
    els = {
      stats: { orders: $('stat-orders'), score: $('stat-score'), combo: $('stat-combo'), time: $('stat-time'), best: $('stat-best') },
      customerCard: $('customer-card'),
      customerFace: $('customer-face'),
      orderList: $('order-list'),
      coneSlots: $('cone-slots'),
      buildInfo: $('build-info'),
      flavorRow: $('flavor-row'),
      toppingRow: $('topping-row'),
      clearBtn: $('clear-btn'),
      serveBtn: $('serve-btn'),
      hint: $('hint'),
      modal: $('modal'),
      modalTitle: $('modal-title'),
      modalText: $('modal-text'),
      modalBtn: $('modal-btn'),
      startBtn: $('start-btn'),
      restartBtn: $('restart-btn'),
      title: $('game-title')
    };
  }

  function allowedFlavorIds() { return Object.keys(FLAVORS).slice(0, DIFFS[state.difficulty].flavors); }
  function allowedToppingIds() { return Object.keys(TOPPINGS).slice(0, DIFFS[state.difficulty].toppingsPool); }

  function makeOrder() {
    const cfg = DIFFS[state.difficulty];
    const scoops = [];
    const pool = allowedFlavorIds();
    for (let i = 0; i < cfg.scoops; i++) scoops.push(pick(pool));
    const toppings = shuffle(allowedToppingIds()).slice(0, cfg.toppings);
    return { scoops: scoops, toppings: toppings };
  }

  function newOrder() {
    state.order = makeOrder();
    state.customer = pick(CUSTOMERS);
    state.built = { scoops: [], toppings: [] };
    renderOrder();
    renderBuild();
  }

  function buildUi() {
    const flavorRow = els.flavorRow;
    Object.keys(FLAVORS).forEach((id) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ice-btn flavor-btn';
      btn.dataset.flavor = id;
      btn.innerHTML = '<span class="swatch" style="background:' + FLAVORS[id].color + '"></span>' + FLAVORS[id].name;
      btn.addEventListener('click', () => addScoop(id));
      flavorRow.appendChild(btn);
    });
    const toppingRow = els.toppingRow;
    Object.keys(TOPPINGS).forEach((id) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ice-btn topping-btn';
      btn.dataset.topping = id;
      btn.textContent = TOPPINGS[id].emoji + ' ' + TOPPINGS[id].name;
      btn.addEventListener('click', () => addTopping(id));
      toppingRow.appendChild(btn);
    });
    if (els.clearBtn) els.clearBtn.addEventListener('click', () => { clearBuild(); setHint('Cone cleared — start fresh!'); });
    if (els.serveBtn) els.serveBtn.addEventListener('click', serve);
    if (els.modalBtn) els.modalBtn.addEventListener('click', () => start(state.difficulty));
  }

  function eachChild(row, cls, fn) {
    if (!row) return;
    if (typeof row.querySelectorAll === 'function') {
      Array.prototype.forEach.call(row.querySelectorAll('.' + cls), fn);
      return;
    }
    const kids = row.children || [];
    Array.prototype.forEach.call(kids, (btn) => {
      if (btn && btn.dataset && btn.classList && btn.classList.contains && btn.classList.contains(cls)) fn(btn);
    });
  }

  function lockTool(btn, locked) {
    if (!btn) return;
    if (btn.classList && btn.classList.toggle) btn.classList.toggle('locked', locked);
    btn.disabled = locked;
  }

  function refreshToolLocks() {
    const flavorOk = allowedFlavorIds();
    const toppingOk = allowedToppingIds();
    if (!els.flavorRow) return;
    eachChild(els.flavorRow, 'flavor-btn', (btn) => {
      lockTool(btn, flavorOk.indexOf(btn.dataset.flavor) === -1);
    });
    if (!els.toppingRow) return;
    eachChild(els.toppingRow, 'topping-btn', (btn) => {
      lockTool(btn, toppingOk.indexOf(btn.dataset.topping) === -1);
    });
  }

  function setHint(text) {
    if (els.hint) els.hint.textContent = text;
  }

  function updateHud() {
    if (!els.stats) return;
    if (els.stats.orders) els.stats.orders.textContent = String(state.served);
    if (els.stats.score) els.stats.score.textContent = String(state.score);
    if (els.stats.combo) els.stats.combo.textContent = 'x' + Math.max(1, state.combo);
    if (els.stats.time) els.stats.time.textContent = Math.max(0, Math.ceil(state.timeLeft)) + 's';
    if (els.stats.best) els.stats.best.textContent = String(Math.max(state.best, state.score));
  }

  function renderOrder() {
    if (!els.orderList || !state.order) return;
    els.orderList.innerHTML = '';
    const order = state.order;
    order.scoops.forEach((id) => {
      const span = document.createElement('span');
      span.className = 'order-item';
      span.textContent = FLAVORS[id].emoji;
      span.title = FLAVORS[id].name;
      els.orderList.appendChild(span);
    });
    if (order.toppings.length) {
      const plus = document.createElement('span');
      plus.className = 'order-plus';
      plus.textContent = '+';
      els.orderList.appendChild(plus);
      order.toppings.forEach((id) => {
        const span = document.createElement('span');
        span.className = 'order-item';
        span.textContent = TOPPINGS[id].emoji;
        span.title = TOPPINGS[id].name;
        els.orderList.appendChild(span);
      });
    }
    if (els.customerFace) els.customerFace.textContent = state.customer;
  }

  function renderBuild() {
    if (!els.coneSlots) return;
    const cfg = DIFFS[state.difficulty];
    els.coneSlots.innerHTML = '';
    for (let i = 0; i < cfg.scoops; i++) {
      const slot = document.createElement('div');
      const flavorId = state.built.scoops[i];
      slot.className = 'cone-slot' + (flavorId ? ' filled pop' : '');
      if (flavorId) {
        slot.textContent = FLAVORS[flavorId].emoji;
        slot.style.background = FLAVORS[flavorId].color;
      }
      els.coneSlots.appendChild(slot);
    }
    if (state.built.toppings.length) {
      const row = document.createElement('div');
      row.className = 'build-toppings';
      state.built.toppings.forEach((id) => {
        const span = document.createElement('span');
        span.className = 'order-item';
        span.textContent = TOPPINGS[id].emoji;
        span.style.width = '30px';
        span.style.height = '30px';
        span.style.fontSize = '17px';
        row.appendChild(span);
      });
      els.coneSlots.appendChild(row);
    }
    if (els.buildInfo) {
      const parts = state.built.scoops.map((id) => FLAVORS[id].emoji).concat(state.built.toppings.map((id) => TOPPINGS[id].emoji));
      els.buildInfo.textContent = parts.length ? 'Your cone: ' + parts.join(' ') : 'Tap a flavor to start building';
    }
  }

  function addScoop(id) {
    if (state.status !== 'running') return;
    const cfg = DIFFS[state.difficulty];
    if (state.built.scoops.length >= cfg.scoops) {
      setHint('The cone is full — press Serve or Clear!');
      return;
    }
    state.built.scoops.push(id);
    setHint('');
    renderBuild();
  }

  function addTopping(id) {
    if (state.status !== 'running') return;
    const cfg = DIFFS[state.difficulty];
    if (state.built.toppings.length >= cfg.toppings) {
      setHint('Toppings are full — press Serve or Clear!');
      return;
    }
    state.built.toppings.push(id);
    setHint('');
    renderBuild();
  }

  function clearBuild() {
    state.built = { scoops: [], toppings: [] };
    renderBuild();
  }

  function sameArray(a, b) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
  }

  function serve() {
    if (state.status !== 'running') return;
    const order = state.order;
    if (!order) return;
    if (sameArray(state.built.scoops, order.scoops) && sameArray(state.built.toppings, order.toppings)) {
      const cfg = DIFFS[state.difficulty];
      const gain = round((80 + cfg.scoops * 25 + cfg.toppings * 15 + state.combo * 15) * cfg.mult);
      state.score += gain;
      state.combo += 1;
      state.served += 1;
      setHint('✅ Perfect order! +' + gain + ' points');
      burstHearts();
      updateHud();
      newOrder();
      return;
    }
    state.combo = 0;
    state.timeLeft = Math.max(0, state.timeLeft - 5);
    setHint('❌ That is not the order — check the bubble! (-5s)');
    if (els.customerCard) {
      els.customerCard.classList.add('shake');
      setTimeout(() => els.customerCard.classList.remove('shake'), 360);
    }
    updateHud();
  }

  function burstHearts() {
    if (!els.customerCard) return;
    els.customerCard.classList.add('happy');
    setTimeout(() => els.customerCard.classList.remove('happy'), 320);
  }

  function schedule(fn, ms) {
    const t = setTimeout(fn, ms);
    state.timers.push(t);
    return t;
  }
  function clearTimers() {
    state.timers.forEach((t) => clearTimeout(t));
    state.timers = [];
  }

  function start(difficulty) {
    clearTimers();
    state.difficulty = difficulty || state.difficulty;
    const cfg = DIFFS[state.difficulty];
    state.status = 'running';
    state.score = 0;
    state.served = 0;
    state.combo = 0;
    state.timeLeft = cfg.time;
    state.lastHudSec = -1;
    hideModal();
    refreshToolLocks();
    newOrder();
    updateHud();
    setHint('Build the order exactly, then press Serve. Combos boost your score!');
    startLoop();
  }

  function finish() {
    if (state.status === 'over') return;
    state.status = 'over';
    clearTimers();
    state.best = Math.max(state.best, state.score);
    saveBest(state.best);
    updateHud();
    const title = els.modalTitle, text = els.modalText;
    let heading = '🍦 Nice Scooping!';
    if (state.score >= 1800) heading = '🏆 Sundae Master!';
    else if (state.score >= 900) heading = '🎉 Sweet Server!';
    if (title) title.textContent = heading;
    if (text) text.textContent = 'You served ' + state.served + ' perfect orders and scored ' + state.score + ' points!';
    showModal();
    if (state.score >= 900 && typeof burstConfetti === 'function') {
      burstConfetti({ x: window.innerWidth / 2, y: window.innerHeight * 0.36, count: 90 });
    }
  }

  function showModal() { if (els.modal) els.modal.classList.remove('hidden'); }
  function hideModal() { if (els.modal) els.modal.classList.add('hidden'); }

  function update(dt) {
    if (state.status !== 'running') return;
    state.timeLeft -= dt;
    const sec = Math.ceil(state.timeLeft);
    if (sec !== state.lastHudSec) {
      state.lastHudSec = sec;
      updateHud();
    }
    if (state.timeLeft <= 0) {
      state.timeLeft = 0;
      updateHud();
      finish();
    }
  }

  function loop(ts) {
    const dt = state.lastTs ? Math.min(0.05, (ts - state.lastTs) / 1000) : 0;
    state.lastTs = ts;
    update(dt);
    state.raf = requestAnimationFrame(loop);
  }
  function startLoop() {
    if (state.raf) return;
    state.lastTs = 0;
    state.raf = requestAnimationFrame(loop);
  }

  function initGame() {
    cacheEls();
    buildUi();
    const diffWrap = $('difficulty-wrap');
    const restart = $('restart-btn');
    if (restart) restart.addEventListener('click', () => start(state.difficulty));
    if (typeof initGameFrame === 'function') {
      initGameFrame({
        title: 'Ice Cream Stacker',
        emoji: '🍦',
        difficulties: [{ value: 'easy', label: 'Easy' }, { value: 'medium', label: 'Medium' }, { value: 'hard', label: 'Hard' }],
        defaultDifficulty: 'easy',
        onDifficulty: (d) => { state.difficulty = d; start(d); },
        onRestart: () => start(state.difficulty)
      });
    }
    start('easy');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initGame);
  else initGame();

  window.__ic = {
    state: state, start: start, newOrder: newOrder, makeOrder: makeOrder,
    addScoop: addScoop, addTopping: addTopping, clearBuild: clearBuild,
    serve: serve, update: update, finish: finish, DIFFS: DIFFS,
    FLAVORS: FLAVORS, TOPPINGS: TOPPINGS, allowedFlavorIds: allowedFlavorIds, allowedToppingIds: allowedToppingIds
  };
})();
