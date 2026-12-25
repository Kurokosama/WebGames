'use strict';

let state = null;

/* Snowman Builder — read the order card, stack three snowballs, then add accessories. */
const BEST_KEY = 'best-snowman-build';
const BALL_KEYS = ['L', 'M', 'S'];
const BALL_LABELS = { L: 'Large', M: 'Medium', S: 'Small' };
const ACCESSORIES = [
  { key: 'eyes', emoji: '👀', label: 'Eyes' },
  { key: 'nose', emoji: '🥕', label: 'Nose' },
  { key: 'arms', emoji: '🪵', label: 'Arms' },
  { key: 'scarf', emoji: '🧣', label: 'Scarf' },
  { key: 'hat', emoji: '🎩', label: 'Hat' },
  { key: 'buttons', emoji: '⚫', label: 'Buttons' }
];
const ACC_BY_KEY = {};
ACCESSORIES.forEach((a) => { ACC_BY_KEY[a.key] = a; });
const SHELF = {
  L: $('#pick-L'), M: $('#pick-M'), S: $('#pick-S'),
  eyes: $('#pick-eyes'), nose: $('#pick-nose'), arms: $('#pick-arms'),
  scarf: $('#pick-scarf'), hat: $('#pick-hat'), buttons: $('#pick-buttons')
};

const DIFFS = {
  easy: { orders: 5, items: 3, time: 240, bonus: 8, shuffled: false },
  medium: { orders: 6, items: 4, time: 210, bonus: 8, shuffled: true },
  hard: { orders: 7, items: 6, time: 180, bonus: 8, shuffled: true }
};

/* ---------- One tracked timer helper: every callback is generation-guarded ---------- */
const clock = { gen: 0, timeouts: [], interval: null };

function clearTimers() {
  clock.gen++;
  clock.timeouts.forEach((id) => clearTimeout(id));
  clock.timeouts = [];
  if (clock.interval !== null) { clearInterval(clock.interval); clock.interval = null; }
}
function after(ms, fn) {
  const gen = clock.gen;
  const id = setTimeout(() => {
    if (gen !== clock.gen || !state || state.gen !== gen) return;
    fn();
  }, ms);
  clock.timeouts.push(id);
  return id;
}
function every(ms, fn) {
  const gen = clock.gen;
  if (clock.interval !== null) clearInterval(clock.interval);
  clock.interval = setInterval(() => {
    if (gen !== clock.gen || !state || state.gen !== gen) return;
    fn();
  }, ms);
}

/* ---------- Storage & helpers ---------- */
function readBest() {
  try {
    const n = parseInt(localStorage.getItem(BEST_KEY), 10);
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch (e) { return 0; }
}
function saveBest(n) {
  try { localStorage.setItem(BEST_KEY, String(n)); } catch (e) { /* play on without storage */ }
}
function isBall(key) { return key === 'L' || key === 'M' || key === 'S'; }
function orderPoints(order, clean) { return 100 + 25 * order.acc.length + (clean ? 50 : 0); }

function makeOrder(cfg) {
  const pool = ACCESSORIES.slice();
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = pool[i]; pool[i] = pool[j]; pool[j] = tmp;
  }
  const chosen = pool.slice(0, cfg.items);
  if (!cfg.shuffled) chosen.sort((a, b) => ACCESSORIES.indexOf(a) - ACCESSORIES.indexOf(b));
  return { balls: BALL_KEYS.slice(), acc: chosen.map((a) => a.key) };
}

/* ---------- Rendering ---------- */
function renderCard() {
  const order = state.order;
  $('#order-title').textContent = 'Order ' + (state.orderIdx + 1) + ' of ' + state.cfg.orders;
  $('#order-worth').textContent = '+' + orderPoints(order, true) + ' pts';

  const ballParts = [];
  order.balls.forEach((k, i) => {
    if (i > 0) ballParts.push('<span class="arrow">→</span>');
    const cls = i < state.ballStep ? 'done' : (i === state.ballStep ? 'now' : '');
    ballParts.push('<span class="chip ' + cls + '"><i class="mini-ball mb-' + k + '"></i>' + BALL_LABELS[k] + (i < state.ballStep ? ' ✓' : '') + '</span>');
  });
  $('#order-balls').innerHTML = ballParts.join('');

  const accParts = [];
  order.acc.forEach((k, i) => {
    if (i > 0) accParts.push('<span class="arrow">→</span>');
    const a = ACC_BY_KEY[k];
    const done = i < state.accStep;
    const cls = done ? 'done' : (i === state.accStep && state.ballStep >= 3 ? 'now' : '');
    accParts.push('<span class="chip ' + cls + '">' + a.emoji + ' ' + a.label + (done ? ' ✓' : '') + '</span>');
  });
  $('#order-acc').innerHTML = accParts.join('');
}

function paintHUD() {
  $('#stat-time').textContent = Math.max(0, Math.ceil(state.timeLeft)) + 's';
  $('#stat-order').textContent = (state.orderIdx + 1) + ' / ' + state.cfg.orders;
  $('#stat-score').textContent = String(state.score);
  $('#stat-best').textContent = String(state.best);
}

function say(msg) {
  state.msgToken++;
  const token = state.msgToken;
  const box = $('#stage-msg');
  box.textContent = msg;
  box.classList.add('show');
  after(1900, () => {
    if (!state || state.msgToken !== token) return;
    box.classList.remove('show');
  });
}

function addPart(cls) {
  const node = document.createElement('div');
  node.className = cls;
  $('#snowman').appendChild(node);
}

function popOff(key) {
  const btn = SHELF[key];
  btn.classList.remove('nope');
  void btn.offsetWidth;
  btn.classList.add('nope');
  const ghost = $('#ghost');
  ghost.textContent = isBall(key) ? '⚪' : ACC_BY_KEY[key].emoji;
  ghost.className = 'ghost';
  void ghost.offsetWidth;
  ghost.className = 'ghost pop';
  after(430, () => { SHELF[key].classList.remove('nope'); });
}

/* ---------- Modal ---------- */
function openModal(title, text, btnText, onBtn) {
  $('#modal-title').textContent = title;
  $('#modal-text').textContent = text;
  const btn = $('#modal-btn');
  btn.textContent = btnText;
  btn.onclick = () => { closeModal(); if (onBtn) onBtn(); };
  $('#modal').classList.remove('hidden');
}
function closeModal() {
  $('#modal').classList.add('hidden');
  $('#modal-btn').onclick = null;
}

/* ---------- Gameplay ---------- */
function pickPart(key) {
  if (!state || state.phase !== 'play') return;
  const order = state.order;

  if (isBall(key)) {
    if (state.ballStep >= 3) { wrongPick(key, 'The snowballs are stacked! Add the next accessory.'); return; }
    if (order.balls[state.ballStep] === key) {
      state.ballStep++;
      addPart('ball ball-' + key);
    } else {
      wrongPick(key, 'Almost! Stack the snowballs from the bottom up.');
      return;
    }
  } else if (state.ballStep < 3) {
    wrongPick(key, 'Stack all three snowballs first, then add the accessories.');
    return;
  } else if (order.acc[state.accStep] === key) {
    state.accStep++;
    addPart('acc acc-' + key);
  } else {
    wrongPick(key, 'Oops, that one pops off! Check the next item on the order card.');
    return;
  }
  renderCard();
  checkOrderDone();
}

function wrongPick(key, msg) {
  state.clean = false;
  popOff(key);
  say(msg);
}

function checkOrderDone() {
  const order = state.order;
  if (state.ballStep < 3 || state.accStep < order.acc.length) return;

  const pts = orderPoints(order, state.clean);
  state.score += pts;
  let record = false;
  if (state.score > state.best) {
    state.best = state.score;
    state.newBest = true;
    record = true;
    saveBest(state.best);
  }
  paintHUD();
  renderCard();

  if (state.orderIdx >= state.cfg.orders - 1) { finish(true, pts); return; }

  state.orderIdx++;
  state.order = makeOrder(state.cfg);
  state.ballStep = 0;
  state.accStep = 0;
  state.clean = true;
  state.timeLeft = Math.min(state.cfg.time, state.timeLeft + state.cfg.bonus);
  $('#snowman').innerHTML = '';
  say('✨ Order complete! +' + pts + ' points and +' + state.cfg.bonus + 's of sunshine' + (record ? ' · New best!' : ''));
  paintHUD();
  renderCard();
}

function finish(win, pts) {
  if (!state || state.phase !== 'play') return;
  state.phase = 'over';
  const cfg = state.cfg;
  const diff = state.diff;
  if (state.score > state.best) { state.best = state.score; saveBest(state.best); state.newBest = true; }
  clearTimers();
  paintHUD();
  renderCard();
  $('#stage-msg').classList.remove('show');
  $('#ghost').className = 'ghost';
  if (win) {
    if (typeof burstConfetti === 'function') burstConfetti();
    const text = 'You built all ' + cfg.orders + ' snowmen and scored ' + state.score + ' points!' +
      (state.newBest ? ' That is a new best score!' : ' Every one of them looks wonderful!');
    openModal('🎉 Beautiful Snowmen!', text, 'Build Again', () => init(diff));
  } else {
    const done = state.orderIdx;
    const text = done > 0
      ? 'The sun is setting! You finished ' + done + ' of ' + cfg.orders + ' snowmen and scored ' + state.score + ' points. Your frosty friends had a lovely day.'
      : 'The sun is setting, but your snow friends are still waiting to be built. Take your time and try again!';
    openModal('🌅 The Sun Is Setting!', text, 'Try Again', () => init(diff));
  }
}

/* ---------- Setup ---------- */
function init(diff) {
  clearTimers();
  const key = DIFFS[diff] ? diff : 'easy';
  const cfg = DIFFS[key];
  const gen = clock.gen;
  state = {
    diff: key, cfg, gen,
    phase: 'play',
    orderIdx: 0,
    order: makeOrder(cfg),
    ballStep: 0,
    accStep: 0,
    clean: true,
    score: 0,
    best: readBest(),
    newBest: false,
    timeLeft: cfg.time,
    msgToken: 0
  };

  closeModal();
  $('#snowman').innerHTML = '';
  const ghost = $('#ghost');
  ghost.className = 'ghost';
  ghost.textContent = '';
  const msg = $('#stage-msg');
  msg.textContent = '';
  msg.classList.remove('show');
  Object.keys(SHELF).forEach((k) => SHELF[k].classList.remove('nope'));
  paintHUD();
  renderCard();

  every(1000, () => {
    if (!state || state.gen !== gen || state.phase !== 'play') return;
    state.timeLeft = Math.max(0, state.timeLeft - 1);
    paintHUD();
    if (state.timeLeft <= 0) finish(false);
  });
}

Object.keys(SHELF).forEach((key) => {
  SHELF[key].addEventListener('click', () => pickPart(key));
});

initGameFrame({
  title: 'Snowman Builder',
  emoji: '⛄',
  difficulties: [
    { value: 'easy', label: 'Easy' },
    { value: 'medium', label: 'Medium' },
    { value: 'hard', label: 'Hard' }
  ],
  defaultDifficulty: 'easy',
  onDifficulty: (d) => init(d),
  onRestart: () => init(state ? state.diff : 'easy')
});

init('easy');
