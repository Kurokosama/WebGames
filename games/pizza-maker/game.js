'use strict';
/* =========================================================
   Pizza Maker — match the customer's toppings and bake fast!
   ========================================================= */

const TOPPINGS = [
  { id: 'mushroom', emoji: '🍄', name: 'Mushroom' },
  { id: 'olive', emoji: '🫒', name: 'Olives' },
  { id: 'pepper', emoji: '🫑', name: 'Pepper' },
  { id: 'onion', emoji: '🧅', name: 'Onion' },
  { id: 'tomato', emoji: '🍅', name: 'Tomato' },
  { id: 'basil', emoji: '🌿', name: 'Basil' }
];

const CUSTOMERS = ['🧑', '👩', '🧒', '👦', '👧', '🧓', '👨‍🍳', '🧕', '👱', '🧔'];

const LINES = {
  2: ['A simple two-topping pizza, please!', 'Only two toppings for me today!', 'Keep it light — two toppings!'],
  3: ['Three toppings, please — surprise me!', 'A three-topping pizza sounds perfect!', 'I would love three toppings on mine.'],
  4: ['The works! Four toppings, please!', 'Make it a four-topping feast!', 'Load it up with four toppings!']
};

const DIFFS = {
  easy:   { orders: 5, maxToppings: 2, patience: 30, label: 'Easy' },
  medium: { orders: 5, maxToppings: 3, patience: 22, label: 'Medium' },
  hard:   { orders: 5, maxToppings: 4, patience: 15, label: 'Hard' }
};

const BEST_KEY = 'best-pizza-maker';
const SLOTS = [
  { x: 32, y: 26, r: -8 },
  { x: 68, y: 30, r: 14 },
  { x: 50, y: 48, r: 4 },
  { x: 26, y: 58, r: 18 },
  { x: 72, y: 62, r: -14 },
  { x: 48, y: 78, r: 8 }
];

let state = null;
let timerId = 0;

/* ---------- Rendering helpers ---------- */
function toppingById(id) {
  return TOPPINGS.find((t) => t.id === id) || TOPPINGS[0];
}

function renderShelf() {
  const shelf = $('#topping-shelf');
  shelf.innerHTML = '';
  TOPPINGS.forEach((t, i) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'topping-btn';
    btn.dataset.topping = t.id;
    btn.innerHTML = '<span class="topping-emoji">' + t.emoji + '</span><span class="topping-name">' + t.name + '</span><kbd>' + (i + 1) + '</kbd>';
    btn.addEventListener('click', () => addTopping(t.id));
    shelf.appendChild(btn);
  });
}

function renderOrder() {
  $('#customer-emoji').textContent = state.order.customer;
  $('#customer-line').textContent = state.order.line;
  const chips = $('#order-chips');
  chips.innerHTML = '';
  state.order.toppings.forEach((id) => {
    const t = toppingById(id);
    const chip = document.createElement('span');
    chip.className = 'order-chip';
    chip.dataset.topping = id;
    chip.innerHTML = '<span class="chip-emoji">' + t.emoji + '</span><span class="chip-name">' + t.name + '</span>';
    chips.appendChild(chip);
  });
  paintChips();
}

function paintChips() {
  const placed = state.placed.map((p) => p.id);
  $$('.order-chip').forEach((chip) => {
    const id = chip.dataset.topping;
    const needed = state.order.toppings.filter((t) => t === id).length;
    const have = placed.filter((t) => t === id).length;
    chip.classList.toggle('done', have >= needed);
    chip.classList.toggle('extra', have > needed);
  });
}

function paintPlaced() {
  const wrap = $('#pizza-toppings');
  wrap.innerHTML = '';
  state.placed.forEach((p, i) => {
    const slot = SLOTS[i % SLOTS.length];
    const span = document.createElement('span');
    span.className = 'placed-topping';
    span.dataset.topping = p.id;
    span.dataset.index = String(i);
    span.style.left = slot.x + '%';
    span.style.top = slot.y + '%';
    span.style.setProperty('--spin', slot.r + 'deg');
    span.textContent = toppingById(p.id).emoji;
    span.title = 'Tap to remove';
    wrap.appendChild(span);
  });
  paintChips();
  updateBakeButton();
}

function updateBakeButton() {
  const btn = $('#bake-btn');
  btn.disabled = state.status !== 'cooking' || state.placed.length === 0;
  btn.classList.toggle('ready', state.placed.length > 0 && state.status === 'cooking');
}

function updateHud() {
  $('#served').textContent = state.served + ' / ' + state.cfg.orders;
  $('#score').textContent = state.score;
  $('#best').textContent = state.best === null ? '—' : state.best + ' pts';
}

function setMessage(text, tone) {
  const el = $('#message');
  el.textContent = text;
  el.className = 'game-message' + (tone ? ' ' + tone : '');
}

/* ---------- Game flow ---------- */
function newOrder() {
  if (state.served >= state.cfg.orders) {
    finishGame();
    return;
  }
  const max = Math.min(state.cfg.maxToppings, TOPPINGS.length);
  const count = randInt(2, max);
  const picked = shuffle(TOPPINGS).slice(0, count).map((t) => t.id).sort();
  state.order = {
    toppings: picked,
    customer: pick(CUSTOMERS),
    line: pick(LINES[count] || LINES[2])
  };
  state.placed = [];
  state.patienceMax = state.cfg.patience;
  state.patience = state.patienceMax;
  state.status = 'cooking';
  state.orderNum += 1;
  renderOrder();
  paintPlaced();
  updateHud();
  updateBakeButton();
  $('#pizza-disc').classList.remove('baking', 'success', 'fail');
  $('#oven-glow').classList.remove('on');
  setMessage('Tap the toppings the customer asked for!');
  startPatience();
}

function startPatience() {
  stopTimer();
  timerId = setInterval(() => {
    if (!state || state.status !== 'cooking') return;
    state.patience = Math.max(0, state.patience - 0.1);
    const pct = (state.patience / state.patienceMax) * 100;
    const fill = $('#patience-fill');
    fill.style.width = pct + '%';
    fill.classList.toggle('low', pct < 30);
    if (state.patience <= 0) timeUp();
  }, 100);
}

function stopTimer() {
  if (timerId) {
    clearInterval(timerId);
    timerId = 0;
  }
}

function addTopping(id) {
  if (!state || state.status !== 'cooking') return;
  if (state.placed.length >= 6) {
    setMessage('The pizza is full! Tap a topping on it to take one off.', 'warn');
    return;
  }
  state.placed.push({ id: id });
  paintPlaced();
  const t = toppingById(id);
  setMessage(t.emoji + ' ' + t.name + ' added.');
}

function removeTopping(index) {
  if (!state || state.status !== 'cooking') return;
  if (index < 0 || index >= state.placed.length) return;
  const [removed] = state.placed.splice(index, 1);
  paintPlaced();
  setMessage(toppingById(removed.id).emoji + ' removed — keep tinkering!');
}

function bake() {
  if (!state || state.status !== 'cooking' || state.placed.length === 0) return;
  stopTimer();
  state.status = 'baking';
  updateBakeButton();
  const wanted = state.order.toppings.slice().sort();
  const made = state.placed.map((p) => p.id).sort();
  const exact = wanted.length === made.length && wanted.every((id, i) => id === made[i]);
  $('#pizza-disc').classList.add('baking');
  $('#oven-glow').classList.add('on');

  if (exact) {
    const patienceBonus = Math.round(state.patience * 4);
    const points = 100 + patienceBonus;
    state.score += points;
    state.correctOrders += 1;
    $('#pizza-disc').classList.add('success');
    setMessage('🔥 Perfect pizza! +' + points + ' points (patience bonus +' + patienceBonus + ')', 'good');
    burstConfetti();
  } else {
    let matches = 0;
    const remaining = wanted.slice();
    made.forEach((id) => {
      const at = remaining.indexOf(id);
      if (at >= 0) {
        remaining.splice(at, 1);
        matches += 1;
      }
    });
    const points = matches * 15;
    state.score += points;
    $('#pizza-disc').classList.add('fail');
    const missing = remaining.map((id) => toppingById(id).emoji).join(' ');
    setMessage('😕 Not quite! ' + (matches ? points + ' points for the right toppings. ' : '') + (missing ? 'Still missing: ' + missing : 'Too many toppings!'), 'bad');
  }

  state.served += 1;
  updateHud();
  setTimeout(() => {
    if (!state || state.status === 'over') return;
    $('#pizza-disc').classList.remove('baking', 'success', 'fail');
    $('#oven-glow').classList.remove('on');
    newOrder();
  }, 1400);
}

function timeUp() {
  if (!state || state.status !== 'cooking') return;
  stopTimer();
  state.status = 'baking';
  state.served += 1;
  updateHud();
  $('#pizza-disc').classList.add('fail');
  setMessage('⏰ Too slow! The customer left hungry.', 'bad');
  setTimeout(() => {
    if (!state || state.status === 'over') return;
    $('#pizza-disc').classList.remove('baking', 'success', 'fail');
    newOrder();
  }, 1400);
}

function finishGame() {
  stopTimer();
  state.status = 'over';
  updateBakeButton();
  const isBest = state.best === null || state.score > state.best;
  state.best = isBest ? state.score : state.best;
  if (isBest) localStorage.setItem(BEST_KEY, String(state.best));
  updateHud();
  let title = '🍕 Day Complete!';
  let stars = '⭐⭐';
  if (state.correctOrders >= 5) { title = '🏆 Master Pizzaiolo!'; stars = '⭐⭐⭐⭐⭐'; }
  else if (state.correctOrders >= 4) { title = '🍕 Pizza Pro!'; stars = '⭐⭐⭐⭐'; }
  else if (state.correctOrders >= 3) { title = '😋 Good Shift!'; stars = '⭐⭐⭐'; }
  else if (state.correctOrders <= 1) { title = '🧑‍🍳 Practice Makes Perfect!'; stars = '⭐'; }
  setMessage(stars + ' Shift over — ' + state.score + ' points!');
  if (state.correctOrders >= 4) burstConfetti();
  showModal(title, 'You served ' + state.correctOrders + ' perfect pizza' + (state.correctOrders === 1 ? '' : 's') + ' out of ' + state.cfg.orders + ' and scored ' + state.score + ' points. ' + stars + (isBest ? ' New best score!' : ' Best: ' + state.best + ' points.'));
}

/* ---------- Setup ---------- */
function loadBest() {
  const raw = localStorage.getItem(BEST_KEY);
  const value = raw === null ? null : parseInt(raw, 10);
  return Number.isFinite(value) ? value : null;
}

function init(diff) {
  const key = DIFFS[diff] ? diff : 'easy';
  const cfg = DIFFS[key];
  stopTimer();
  state = {
    diff: key,
    cfg: cfg,
    orderNum: 0,
    served: 0,
    correctOrders: 0,
    score: 0,
    best: loadBest(),
    order: { toppings: [], customer: '🧑', line: '' },
    placed: [],
    patience: cfg.patience,
    patienceMax: cfg.patience,
    status: 'cooking'
  };
  renderShelf();
  newOrder();
  updateHud();
  updateBakeButton();
}

function wireEvents() {
  $('#bake-btn').addEventListener('click', bake);
  $('#pizza-toppings').addEventListener('click', (event) => {
    const topping = event.target.closest ? event.target.closest('.placed-topping') : null;
    if (!topping) return;
    const index = parseInt(topping.dataset.index, 10);
    if (Number.isFinite(index)) removeTopping(index);
  });
  document.addEventListener('keydown', (event) => {
    if (!state || state.status !== 'cooking') return;
    if (event.key === 'Backspace' || event.key === 'Delete') {
      event.preventDefault();
      removeTopping(state.placed.length - 1);
      return;
    }
    const index = parseInt(event.key, 10);
    if (Number.isFinite(index) && index >= 1 && index <= TOPPINGS.length) {
      event.preventDefault();
      addTopping(TOPPINGS[index - 1].id);
    }
  });
}

initGameFrame({
  title: 'Pizza Maker',
  emoji: '🍕',
  difficulties: [
    { value: 'easy', label: 'Easy · 30s patience' },
    { value: 'medium', label: 'Medium · 22s patience' },
    { value: 'hard', label: 'Hard · 15s patience' }
  ],
  onDifficulty: function (d) { init(d); },
  onRestart: init
});

wireEvents();
init('easy');
