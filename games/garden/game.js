/* ============================================================
   Garden — plant, water, harvest and fill flower orders!
   ============================================================ */
(function () {
  'use strict';

  const BEST_KEY = 'best-garden';
  const PLOT_COUNT = 12;
  const MAX_GROWTH = 100;
  const WATER_BOOST = 26;
  const HARVEST_POINTS = 10;

  const FLOWERS = {
    tulip: { name: 'Tulip', emoji: '🌷' },
    sunflower: { name: 'Sunflower', emoji: '🌻' },
    daisy: { name: 'Daisy', emoji: '🌼' }
  };

  const DIFFS = {
    easy:   { label: 'Easy',   time: 90, growth: 7,  types: ['tulip', 'daisy'],                    orderMin: 2, orderMax: 2, mult: 1.0 },
    medium: { label: 'Medium', time: 80, growth: 9,  types: ['tulip', 'sunflower', 'daisy'],       orderMin: 2, orderMax: 3, mult: 1.15 },
    hard:   { label: 'Hard',   time: 70, growth: 12, types: ['tulip', 'sunflower', 'daisy'],       orderMin: 3, orderMax: 3, mult: 1.35 }
  };

  const readBest = () => {
    try { return parseInt(localStorage.getItem(BEST_KEY) || '0', 10) || 0; } catch (err) { return 0; }
  };
  const saveBest = () => {
    try { localStorage.setItem(BEST_KEY, String(state.best)); } catch (err) { /* ignore */ }
  };
  const randInt = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

  const state = {
    status: 'idle',       // idle | running | over
    difficulty: 'easy',
    cfg: DIFFS.easy,
    score: 0,
    best: 0,
    timeLeft: 90,
    delivered: 0,
    plots: [],
    orders: [],
    inventory: { tulip: 0, sunflower: 0, daisy: 0 },
    selected: 'tulip',
    orderSeq: 1,
    timers: [],
    raf: 0,
    lastTs: 0,
    lastHudSec: -1
  };

  let els = {};
  let plotRefs = [];
  let toolRefs = [];
  let nextOrderId = 1;

  function setupDom() {
    els = {
      score: document.getElementById('stat-score'),
      time: document.getElementById('stat-time'),
      ordersDone: document.getElementById('stat-orders'),
      best: document.getElementById('stat-best'),
      plots: document.getElementById('plots'),
      orders: document.getElementById('orders'),
      inventory: document.getElementById('inventory'),
      hint: document.getElementById('hint')
    };
  }

  function allowedTypes() {
    return state.cfg.types;
  }

  function buildPlot(i) {
    const btn = document.createElement('button');
    btn.className = 'plot';
    btn.type = 'button';
    btn.dataset.index = String(i);
    const plant = document.createElement('span');
    plant.className = 'plot-plant';
    const barWrap = document.createElement('span');
    barWrap.className = 'plot-grow';
    const bar = document.createElement('i');
    barWrap.appendChild(bar);
    btn.appendChild(plant);
    btn.appendChild(barWrap);
    btn.addEventListener('click', function () { onPlotClick(i); });
    return { btn: btn, plant: plant, bar: bar };
  }

  function buildPlots() {
    if (!els.plots) return;
    els.plots.innerHTML = '';
    plotRefs = [];
    for (let i = 0; i < PLOT_COUNT; i++) {
      const ref = buildPlot(i);
      plotRefs.push(ref);
      els.plots.appendChild(ref.btn);
    }
  }

  function buildTools() {
    toolRefs = [];
    const nodes = document.querySelectorAll ? document.querySelectorAll('.tool') : [];
    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i];
      const type = node.dataset ? node.dataset.type : null;
      if (!type) continue;
      toolRefs.push({ node: node, type: type });
      node.addEventListener('click', function () { selectTool(type); });
    }
  }

  function selectTool(type) {
    if (!state.cfg.types.includes(type)) return;
    state.selected = type;
    toolRefs.forEach(function (ref) {
      ref.node.classList.remove('selected');
      if (ref.type === type) ref.node.classList.add('selected');
    });
  }

  function refreshTools() {
    toolRefs.forEach(function (ref) {
      ref.node.disabled = !state.cfg.types.includes(ref.type);
      ref.node.classList.remove('selected');
      if (ref.type === state.selected) ref.node.classList.add('selected');
    });
  }

  function renderPlots() {
    state.plots.forEach(function (p, i) {
      const ref = plotRefs[i];
      if (!ref) return;
      const cls = p.type ? (p.bloomed ? 'plot bloom' : 'plot seed') : 'plot';
      ref.btn.className = cls;
      if (p.bloomed) {
        ref.btn.classList.add('ready');
        ref.plant.textContent = FLOWERS[p.type].emoji;
        ref.bar.style.width = '100%';
      } else if (p.type) {
        ref.plant.textContent = '🌱';
        ref.bar.style.width = Math.round(p.growth) + '%';
      } else {
        ref.plant.textContent = '🟫';
        ref.bar.style.width = '0%';
      }
    });
  }

  function renderInventory() {
    if (!els.inventory) return;
    els.inventory.innerHTML = state.cfg.types.map(function (type) {
      return '<span class="inv-chip">' + FLOWERS[type].emoji + ' ' + state.inventory[type] + '</span>';
    }).join('');
  }

  function renderOrders() {
    if (!els.orders) return;
    els.orders.innerHTML = state.orders.map(function (order) {
      const flower = FLOWERS[order.type];
      const have = Math.min(order.qty, state.inventory[order.type]);
      const pct = Math.round((have / order.qty) * 100);
      return '<div class="order' + (order.done ? ' done' : '') + (order.bump ? ' bump' : '') + '">' +
        '<span class="order-emoji">' + flower.emoji + '</span>' +
        '<span class="order-info">' +
          '<span class="order-name">' + flower.name + '</span>' +
          '<span class="order-count">' + have + '/' + order.qty + '</span>' +
          '<span class="order-bar"><i style="width:' + pct + '%"></i></span>' +
        '</span>' +
      '</div>';
    }).join('');
  }

  function updateHud() {
    if (els.score) els.score.textContent = String(state.score);
    if (els.time) els.time.textContent = String(Math.max(0, Math.ceil(state.timeLeft)));
    if (els.ordersDone) els.ordersDone.textContent = String(state.delivered);
    if (els.best) els.best.textContent = String(state.best);
  }

  function makeOrder() {
    const types = allowedTypes();
    for (let attempt = 0; attempt < 20; attempt++) {
      const type = pick(types);
      const qty = randInt(state.cfg.orderMin, state.cfg.orderMax);
      const clash = state.orders.some(function (o) {
        return !o.done && o.type === type && o.qty === qty;
      });
      if (!clash) return { id: nextOrderId++, type: type, qty: qty, done: false, bump: false };
    }
    return { id: nextOrderId++, type: pick(types), qty: state.cfg.orderMin, done: false, bump: false };
  }

  function fillOrders() {
    state.orders = [];
    for (let i = 0; i < 3; i++) state.orders.push(makeOrder());
  }

  function checkOrders() {
    let fulfilled = 0;
    state.orders.forEach(function (order) {
      if (order.done) return;
      if (state.inventory[order.type] >= order.qty) {
        state.inventory[order.type] -= order.qty;
        order.done = true;
        state.delivered += 1;
        fulfilled += 1;
        state.score += Math.round((100 + order.qty * 40) * state.cfg.mult);
        order.bump = true;
        scheduleOrderSwap(order.id);
      }
    });
    if (fulfilled > 0) {
      renderOrders();
      renderInventory();
      updateHud();
      if (els.hint) els.hint.textContent = 'Order delivered! Keep those flowers blooming! 🎉';
    }
    return fulfilled;
  }

  function scheduleOrderSwap(id) {
    const timer = setTimeout(function () {
      const idx = state.orders.findIndex(function (o) { return o.id === id; });
      if (idx >= 0 && state.status === 'running') {
        state.orders[idx] = makeOrder();
        renderOrders();
      }
    }, 800);
    state.timers.push(timer);
  }

  function onPlotClick(i) {
    const plot = state.plots[i];
    if (!plot) return;
    if (!plot.type) {
      plantAt(i);
    } else if (!plot.bloomed) {
      waterAt(i);
    } else {
      harvestAt(i);
    }
  }

  function plantAt(i) {
    if (state.status !== 'running') return false;
    const plot = state.plots[i];
    if (!plot || plot.type) return false;
    plot.type = state.selected;
    plot.growth = 0;
    plot.bloomed = false;
    renderPlots();
    return true;
  }

  function waterAt(i) {
    if (state.status !== 'running') return false;
    const plot = state.plots[i];
    if (!plot || !plot.type || plot.bloomed) return false;
    plot.growth = Math.min(MAX_GROWTH, plot.growth + WATER_BOOST);
    if (plot.growth >= MAX_GROWTH) {
      plot.bloomed = true;
      if (els.hint) els.hint.textContent = 'A flower bloomed! Tap it to harvest 🌸';
    }
    renderPlots();
    return true;
  }

  function harvestAt(i) {
    if (state.status !== 'running') return false;
    const plot = state.plots[i];
    if (!plot || !plot.type || !plot.bloomed) return false;
    const type = plot.type;
    state.inventory[type] += 1;
    state.score += Math.round(HARVEST_POINTS * state.cfg.mult);
    plot.type = null;
    plot.growth = 0;
    plot.bloomed = false;
    minSparkle(plotRefs[i]);
    renderPlots();
    renderInventory();
    checkOrders();
    updateHud();
    return true;
  }

  function minSparkle(ref) {
    if (ref && ref.btn && ref.btn.classList) {
      ref.btn.classList.add('bloom');
      setTimeout(function () { ref.btn.classList.remove('bloom'); }, 400);
    }
  }

  function newGame(difficulty) {
    state.difficulty = DIFFS[difficulty] ? difficulty : 'easy';
    state.cfg = DIFFS[state.difficulty];
    state.score = 0;
    state.best = readBest();
    state.timeLeft = state.cfg.time;
    state.delivered = 0;
    state.selected = state.cfg.types[0];
    state.inventory = { tulip: 0, sunflower: 0, daisy: 0 };
    state.plots = [];
    for (let i = 0; i < PLOT_COUNT; i++) state.plots.push({ type: null, growth: 0, bloomed: false });
    state.timers.forEach(function (t) { clearTimeout(t); });
    state.timers = [];
    state.status = 'running';
    fillOrders();
    hideModal();
    refreshTools();
    renderPlots();
    renderOrders();
    renderInventory();
    updateHud();
    state.lastHudSec = -1;
    if (els.hint) els.hint.textContent = 'Pick a flower and tap a soil plot to plant it!';
  }

  function finish() {
    state.status = 'over';
    state.timers.forEach(function (t) { clearTimeout(t); });
    state.timers = [];
    state.best = Math.max(state.best, state.score);
    saveBest();
    updateHud();
    let title, text;
    if (state.score >= 1800) {
      title = '🏆 Master Gardener!';
      text = state.score + ' points — the whole garden is blooming!';
      if (typeof burstConfetti === 'function') burstConfetti();
    } else if (state.score >= 900) {
      title = '🎉 Green Thumb!';
      text = state.score + ' points — lovely work in the garden!';
    } else {
      title = '🌱 Nice Growing!';
      text = state.score + ' points — time to plant another seed!';
    }
    showModal(title, text, 'Play Again', function () { newGame(state.difficulty); });
  }

  function update(dt) {
    dt = Math.min(dt, 0.1);
    if (state.status !== 'running') return;
    state.timeLeft -= dt;
    for (let i = 0; i < state.plots.length; i++) {
      const plot = state.plots[i];
      if (!plot.type || plot.bloomed) continue;
      plot.growth += state.cfg.growth * dt;
      if (plot.growth >= MAX_GROWTH) {
        plot.growth = MAX_GROWTH;
        plot.bloomed = true;
      }
    }
    const shown = Math.ceil(state.timeLeft);
    if (shown !== state.lastHudSec) {
      state.lastHudSec = shown;
      updateHud();
      renderPlots();
    }
    if (state.timeLeft <= 0) {
      state.timeLeft = 0;
      updateHud();
      finish();
    }
  }

  function loop(ts) {
    const dt = state.lastTs ? Math.min((ts - state.lastTs) / 1000, 0.1) : 0;
    state.lastTs = ts;
    update(dt);
    state.raf = requestAnimationFrame(loop);
  }

  function init(difficulty) {
    state.difficulty = DIFFS[difficulty] ? difficulty : 'easy';
    state.cfg = DIFFS[state.difficulty];
    state.best = readBest();
    buildPlots();
    newGame(state.difficulty);
    if (!state.raf) state.raf = requestAnimationFrame(loop);
  }

  setupDom();
  buildTools();
  refreshTools();

  const restartBtn = document.getElementById('restart-btn');
  if (restartBtn) restartBtn.addEventListener('click', function () { init(state.difficulty); });
  const modalBtn = document.getElementById('modal-btn');
  if (modalBtn) modalBtn.addEventListener('click', function () { init(state.difficulty); });

  initGameFrame({
    title: 'Garden',
    emoji: '🌻',
    difficulties: [
      { value: 'easy', label: 'Easy' },
      { value: 'medium', label: 'Medium' },
      { value: 'hard', label: 'Hard' }
    ],
    defaultDifficulty: 'easy',
    onDifficulty: init,
    onRestart: function () { init(state.difficulty); }
  });

  window.__gd = {
    state: state, init: init, newGame: newGame, plantAt: plantAt, waterAt: waterAt,
    harvestAt: harvestAt, checkOrders: checkOrders, update: update, finish: finish,
    selectTool: selectTool, allowedTypes: allowedTypes, makeOrder: makeOrder,
    cfg: DIFFS, FLOWERS: FLOWERS, PLOT_COUNT: PLOT_COUNT, MAX_GROWTH: MAX_GROWTH
  };

  init('easy');
})();
