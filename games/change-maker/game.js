'use strict';

let state = null;

/* ============================================================
   Change Maker — ten customers, real coins and bills, and a tip
   streak that grows with every perfect first try.
   All money is kept in whole cents.
   ============================================================ */

const BEST_KEY = 'best-change-maker';
const ROUNDS = 10;
const COINS = [1, 5, 10, 25, 100, 500];
const COIN_LABEL = { 1: '1¢', 5: '5¢', 10: '10¢', 25: '25¢', 100: '$1', 500: '$5' };
const COIN_NAME = { 1: 'one cent', 5: 'five cents', 10: 'ten cents', 25: 'twenty-five cents', 100: 'one dollar', 500: 'five dollars' };
const COIN_SELECTOR = { 1: '#coin-1', 5: '#coin-5', 10: '#coin-10', 25: '#coin-25', 100: '#coin-100', 500: '#coin-500' };

// [emoji, name, lowest price in cents, highest price in cents]
const ITEMS = [
  ['🍪', 'Cookie', 100, 300], ['🍎', 'Apple', 100, 200], ['🍌', 'Banana', 100, 250],
  ['🧃', 'Juice box', 150, 350], ['🍩', 'Donut', 150, 350], ['🍦', 'Ice cream', 200, 500],
  ['🍫', 'Chocolate bar', 150, 400], ['🥪', 'Sandwich', 300, 650], ['🥛', 'Milk', 150, 400],
  ['🎈', 'Balloon', 150, 400], ['🍇', 'Grapes', 150, 450], ['🖍️', 'Crayons', 300, 650],
  ['📒', 'Notebook', 300, 650], ['⚽', 'Soccer ball', 500, 650], ['🧢', 'Cap', 400, 650],
  ['🧸', 'Teddy bear', 500, 650]
];
const FACES = ['🧒', '👧', '👦', '🧑‍🦱', '👩', '🧔', '👵', '👴', '👱‍♀️', '👩‍🦰', '🧑‍🦳', '👦🏽'];

// What changes with difficulty:
//   easy   — whole-dollar prices, exact / $5 / $10 payments; change is whole dollars.
//   medium — prices in dimes, exact / next-$1 / next-$5 / next-$10 payments, sometimes
//            with one extra coin; change can need quarters, dimes and nickels.
//   hard   — prices to the cent, exact / next-$1 / next-$5 / next-$10 payments, plus up
//            to two extra coins; change can need any coin all the way down to pennies.
const DIFFS = {
  easy: {
    value: 5, target: 100, step: 100, coins: [500, 100],
    pay: [['exact', 0.2], ['nextFive', 0.5], ['nextTen', 0.3]], extraMax: 0, extraCoins: []
  },
  medium: {
    value: 10, target: 200, step: 10, coins: [500, 100, 25, 10, 5],
    pay: [['exact', 0.15], ['nextDollar', 0.3], ['nextFive', 0.25], ['nextTen', 0.3]],
    extraMax: 1, extraCoins: [25, 10, 5]
  },
  hard: {
    value: 20, target: 400, step: 1, coins: [500, 100, 25, 10, 5, 1],
    pay: [['exact', 0.12], ['nextDollar', 0.36], ['nextFive', 0.26], ['nextTen', 0.26]],
    extraMax: 2, extraCoins: [25, 10, 5, 1]
  }
};

let timerIds = [];
let generation = 0;

// ---------- tracked timers (cleared and invalidated on every init) ----------
function clearTimers() {
  generation += 1;
  for (let i = 0; i < timerIds.length; i++) clearTimeout(timerIds[i]);
  timerIds = [];
}

function later(fn, ms) {
  const g = generation;
  const id = setTimeout(function () {
    const at = timerIds.indexOf(id);
    if (at !== -1) timerIds.splice(at, 1);
    if (g !== generation || !state) return;
    fn();
  }, ms);
  timerIds.push(id);
  return id;
}

// ---------- best score: the highest total tips in a full 10-customer game ----------
function readBest() {
  try {
    const n = parseInt(localStorage.getItem(BEST_KEY), 10);
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch (err) { return null; }
}

function saveBest(n) {
  try { localStorage.setItem(BEST_KEY, String(n)); } catch (err) { /* storage blocked — still playable */ }
}

// ---------- money helpers ----------
function fmtMoney(cents) {
  return (cents < 0 ? '-' : '') + '$' + (Math.abs(cents) / 100).toFixed(2);
}

function fmtShort(cents) {
  return cents < 100 ? cents + '¢' : fmtMoney(cents);
}

// ---------- customers, prices and payments ----------
function makePrice(item, cfg) {
  const lo = item[2], hi = item[3];
  if (cfg.step === 100) return randInt(Math.ceil(lo / 100), Math.floor(hi / 100)) * 100;
  if (cfg.step === 10) {
    const a = Math.ceil(lo / 10), b = Math.floor(hi / 10);
    return randInt(a, Math.max(a, b)) * 10;
  }
  for (let k = 0; k < 40; k++) {
    const p = randInt(lo, hi);
    if (p % 10 !== 0) return p;
  }
  return lo + (lo % 10 === 0 ? 1 : 0);
}

// Greedy change for an amount, using only the coins a difficulty allows.
function breakdown(amount, coins) {
  const out = [];
  let left = amount;
  for (let i = 0; i < coins.length; i++) {
    const n = Math.floor(left / coins[i]);
    if (n > 0) { out.push({ v: coins[i], n: n }); left -= n * coins[i]; }
  }
  return out;
}

function weightedKind(pay) {
  const r = Math.random();
  let acc = 0;
  for (let i = 0; i < pay.length; i++) {
    acc += pay[i][1];
    if (r < acc) return pay[i][0];
  }
  return pay[0][0];
}

function makePayment(price, cfg) {
  const kind = weightedKind(cfg.pay);
  let paid;
  if (kind === 'exact') paid = price;
  else if (kind === 'nextDollar') paid = Math.floor(price / 100) * 100 + 100;
  else if (kind === 'nextFive') paid = (Math.floor(price / 500) + 1) * 500;
  else paid = (Math.floor(price / 1000) + 1) * 1000;
  const extras = kind === 'exact' ? 0 : randInt(0, cfg.extraMax);
  for (let i = 0; i < extras; i++) paid += pick(cfg.extraCoins);
  return { kind: kind, paid: paid, owed: paid - price, pieces: breakdown(paid, cfg.coins) };
}

function makeCustomers(cfg) {
  const faces = shuffle(FACES.slice());
  const out = [];
  let lastEmoji = '';
  for (let i = 0; i < ROUNDS; i++) {
    let item = pick(ITEMS);
    for (let tries = 0; tries < 6 && item[0] === lastEmoji; tries++) item = pick(ITEMS);
    lastEmoji = item[0];
    const price = makePrice(item, cfg);
    const pay = makePayment(price, cfg);
    out.push({
      face: faces[i % faces.length], emoji: item[0], name: item[1], price: price,
      paid: pay.paid, owed: pay.owed, kind: pay.kind, pieces: pay.pieces
    });
  }
  return out;
}

// ---------- tiny DOM helpers ----------
function setText(id, text) {
  const el = $('#' + id);
  if (el) el.textContent = text;
}

function setDisabled(id, off) {
  const el = $('#' + id);
  if (el) el.disabled = !!off;
}

function on(sel, fn) {
  const el = $(sel);
  if (el && el.addEventListener) el.addEventListener('click', fn);
}

// ---------- rendering ----------
function payHtml(pieces) {
  let html = '';
  for (let i = 0; i < pieces.length; i++) {
    for (let j = 0; j < pieces[i].n; j++) {
      html += '<span class="pay-pill' + (pieces[i].v >= 100 ? ' bill' : '') + '">' + COIN_LABEL[pieces[i].v] + '</span>';
    }
  }
  return html;
}

function piecesText(pieces) {
  const parts = [];
  for (let i = 0; i < pieces.length; i++) {
    parts.push(pieces[i].n > 1 ? pieces[i].n + ' × ' + COIN_LABEL[pieces[i].v] : COIN_LABEL[pieces[i].v]);
  }
  return parts.join(' + ');
}

function trayHtml(tray) {
  if (!tray.length) return '<span class="tray-empty">Tap a coin or bill below to start…</span>';
  const counts = {};
  for (let i = 0; i < tray.length; i++) counts[tray[i]] = (counts[tray[i]] || 0) + 1;
  return COINS.filter(function (v) { return counts[v]; }).map(function (v) {
    return '<button type="button" class="chip chip-' + v + '" data-coin="' + v
      + '" aria-label="Take back one ' + COIN_NAME[v] + '">' + COIN_LABEL[v] + ' ×' + counts[v] + '</button>';
  }).join('');
}

function render() {
  if (!state) return;
  const cfg = state.cfg, c = state.c, waiting = state.phase === 'wait';
  setText('round', (state.round + 1) + ' / ' + ROUNDS);
  setText('score', String(state.score));
  setText('streak', String(state.streak));
  setText('goal', cfg.target + ' tips');
  setText('best', state.best === null ? '—' : String(state.best));
  setText('rule-line', 'First-try tip = ' + cfg.value + ' × streak');

  setText('customer-face', c.face);
  setText('customer-say', 'One ' + c.name.toLowerCase() + ', please!');
  setText('item-emoji', c.emoji);
  setText('item-name', c.name);
  setText('price', fmtMoney(c.price));
  const pays = $('#pays-with');
  if (pays) {
    pays.innerHTML = payHtml(c.pieces);
    pays.setAttribute('aria-label', 'Pays with: ' + piecesText(c.pieces));
  }

  setText('give-back', fmtMoney(trayTotal()));
  const tray = $('#tray');
  if (tray) tray.innerHTML = trayHtml(state.tray);

  for (let i = 0; i < COINS.length; i++) setDisabled('coin-' + COINS[i], !waiting);
  setDisabled('undo-btn', !waiting || state.tray.length === 0);
  setDisabled('clear-btn', !waiting || state.tray.length === 0);
  setText('confirm-btn', state.phase === 'done'
    ? (state.round >= ROUNDS - 1 ? '🏁 Close the register' : 'Next customer ➡️')
    : '✅ Confirm change');
  setDisabled('confirm-btn', state.phase === 'over');

  const fb = $('#feedback');
  if (fb) {
    fb.textContent = state.msg || 'Give the change, then press Confirm.';
    fb.className = 'feedback' + (state.msgTone ? ' ' + state.msgTone : '');
  }
}

// ---------- game flow ----------
function trayTotal() {
  let total = 0;
  for (let i = 0; i < state.tray.length; i++) total += state.tray[i];
  return total;
}

function startCustomer(i) {
  state.round = i;
  state.c = state.customers[i];
  state.tray = [];
  state.firstTry = true;
  state.phase = 'wait';
  state.gain = 0;
  state.msg = i === 0 ? 'Count out the change, then press Confirm!' : 'Next customer! Count out the change.';
  state.msgTone = 'info';
  const shake = $('#give-back-box');
  if (shake) shake.classList.remove('shake');
  render();
}

function addCoin(v) {
  if (!state || state.phase !== 'wait') return;
  if (state.tray.length >= 40) {
    state.msg = 'Whoa, that is a lot of coins! Try Undo or Clear to take some back.';
    state.msgTone = 'info';
    render();
    return;
  }
  state.tray.push(v);
  state.msg = '';
  state.msgTone = 'info';
  render();
}

function removeCoin(v) {
  if (!state || state.phase !== 'wait') return;
  const at = state.tray.lastIndexOf(v);
  if (at === -1) return;
  state.tray.splice(at, 1);
  state.msg = '';
  state.msgTone = 'info';
  render();
}

function undoCoin() {
  if (!state || state.phase !== 'wait' || !state.tray.length) return;
  state.tray.pop();
  state.msg = '';
  state.msgTone = 'info';
  render();
}

function clearTray() {
  if (!state || state.phase !== 'wait' || !state.tray.length) return;
  state.tray = [];
  state.msg = '';
  state.msgTone = 'info';
  render();
}

function shakeBox() {
  const box = $('#give-back-box');
  if (!box) return;
  box.classList.remove('shake');
  void box.offsetWidth;
  box.classList.add('shake');
  later(function () {
    const el = $('#give-back-box');
    if (el) el.classList.remove('shake');
  }, 480);
}

function confirmChange() {
  if (!state) return;
  if (state.phase === 'done') { advance(); return; }
  if (state.phase !== 'wait') return;
  const c = state.c, total = trayTotal();

  if (total === c.owed) {
    const first = state.firstTry;
    let gain = 0;
    if (first) {
      state.streak += 1;
      gain = state.cfg.value * state.streak;
      state.score += gain;
    } else {
      state.streak = 0;
    }
    state.gain = gain;
    state.phase = 'done';
    state.solved += 1;
    if (state.score > 0 && (state.best === null || state.score > state.best)) {
      state.best = state.score;
      saveBest(state.best);
    }
    const tipBit = gain > 0
      ? '+' + gain + ' tip' + (state.streak > 1 ? ' — streak ×' + state.streak : '') + (state.streak >= 4 ? ' 🔥' : '')
      : 'No tip this time — the next first-try customer starts a fresh streak.';
    if (c.owed === 0) state.msg = '🎉 Exact payment — no change needed! ' + tipBit;
    else if (gain > 0) state.msg = '🎉 Perfect change! ' + tipBit;
    else state.msg = '🎉 You got the change right! ' + tipBit;
    state.msgTone = 'good';
    render();
    return;
  }

  const diff = total - c.owed;
  state.firstTry = false;
  state.streak = 0;
  state.msg = diff < 0
    ? 'So close! You are ' + fmtShort(-diff) + ' short. Add a little more, then press Confirm again.'
    : 'Almost! That is ' + fmtShort(diff) + ' too much. Tap a coin in the tray or press Undo to take some back.';
  state.msgTone = 'oops';
  render();
  shakeBox();
}

function advance() {
  if (!state || state.phase !== 'done') return;
  if (state.round >= ROUNDS - 1) { finishGame(); return; }
  startCustomer(state.round + 1);
}

function finishGame() {
  if (!state || state.phase !== 'done' || state.round < ROUNDS - 1) return;
  state.phase = 'over';
  const cfg = state.cfg;
  const won = state.score >= cfg.target;
  const record = state.score > 0 && (state.bestBefore === null || state.score > state.bestBefore);
  if (state.score > 0 && (state.best === null || state.score > state.best)) {
    state.best = state.score;
    saveBest(state.best);
  }
  render();
  if (won && typeof burstConfetti === 'function') burstConfetti();
  let text;
  if (won) {
    text = 'All ' + ROUNDS + ' customers got the right change! You earned ' + state.score
      + ' tips and reached the ' + cfg.target + '-tip goal. '
      + (record ? 'That is a brand-new best score!' : 'Your best score is ' + state.best + ' tips.')
      + ' Press Play Again to try for an even longer streak!';
  } else {
    text = 'You helped all ' + ROUNDS + ' customers and earned ' + state.score + ' tips. The goal was '
      + cfg.target + ' tips — just ' + (cfg.target - state.score) + ' more would have done it. Every mistake starts a fresh streak, so try again — you have got this!'
      + (state.best !== null ? ' Your best score is ' + state.best + ' tips.' : '');
  }
  showModal(won ? '🎉 Super Cashier!' : '💪 Register Closed!', text, 'Play Again', function () {
    init(state ? state.diff : 'easy');
  });
}

// ---------- start / restart ----------
function init(diff) {
  clearTimers();
  hideModal();
  const key = Object.prototype.hasOwnProperty.call(DIFFS, diff) ? diff : 'easy';
  const cfg = DIFFS[key];
  state = {
    diff: key, cfg: cfg,
    customers: makeCustomers(cfg), c: null,
    round: 0, tray: [], phase: 'wait', firstTry: true,
    streak: 0, score: 0, gain: 0, solved: 0,
    best: readBest(), bestBefore: readBest(),
    msg: '', msgTone: 'info'
  };
  startCustomer(0);
}

// ---------- wiring ----------
COINS.forEach(function (v) {
  on(COIN_SELECTOR[v], function () { addCoin(v); });
});
on('#undo-btn', undoCoin);
on('#clear-btn', clearTray);
on('#confirm-btn', confirmChange);
(function () {
  const tray = $('#tray');
  if (tray && tray.addEventListener) {
    tray.addEventListener('click', function (e) {
      const btn = e.target && e.target.closest ? e.target.closest('[data-coin]') : null;
      if (btn) removeCoin(parseInt(btn.getAttribute('data-coin'), 10));
    });
  }
})();

initGameFrame({
  title: 'Change Maker',
  emoji: '💰',
  difficulties: [
    { value: 'easy', label: 'Easy' },
    { value: 'medium', label: 'Medium' },
    { value: 'hard', label: 'Hard' }
  ],
  defaultDifficulty: 'easy',
  onDifficulty: function (d) { init(d); },
  onRestart: function () { init(state ? state.diff : 'easy'); }
});

init('easy');
