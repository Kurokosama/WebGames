'use strict';
let state = null;
/* ============================================================
   Lemonade Stand — five days of buying, pricing and selling.
   Customers come for the weather, your price and your reputation.
   All money is kept in whole cents so every sum adds up exactly.
   ============================================================ */
const BEST_KEY = 'best-lemonade-stand';
const DAYS = 5;
const SIM_MS = 2400;
const MAX_STOCK = 80;
const WEATHER = {
  sunny: { emoji: '🌤️', name: 'Sunny', traffic: 1, will: 1, hint: 'Lovely weather — a steady stream of thirsty neighbors.' },
  rain: { emoji: '🌧️', name: 'Rainy', traffic: 0.58, will: 0.92, hint: 'Puddles everywhere! Fewer people are out walking.' },
  hot: { emoji: '🔥', name: 'Heat wave', traffic: 1.38, will: 1.18, hint: 'Hot, hot, HOT! Everyone is craving something cold.' }
};
const DIFFS = {
  easy: {
    startCash: 1200, goal: 3000, minPrice: 25, maxPrice: 500, defaultPrice: 150, priceStep: 10,
    cost: { lemon: 25, cup: 8, ice: 5 }, baseTraffic: 16, baseWill: 150, jitter: 10, repBoost: 0.25,
    weather: [['sunny', 0.5], ['rain', 0.15], ['hot', 0.35]] },
  medium: {
    startCash: 900, goal: 5000, minPrice: 25, maxPrice: 600, defaultPrice: 150, priceStep: 10,
    cost: { lemon: 38, cup: 18, ice: 10 }, baseTraffic: 13, baseWill: 155, jitter: 12, repBoost: 0.22,
    weather: [['sunny', 0.45], ['rain', 0.2], ['hot', 0.35]] },
  hard: {
    startCash: 800, goal: 7000, minPrice: 25, maxPrice: 700, defaultPrice: 160, priceStep: 10,
    cost: { lemon: 38, cup: 18, ice: 10 }, baseTraffic: 15, baseWill: 165, jitter: 18, repBoost: 0.25,
    weather: [['sunny', 0.4], ['rain', 0.25], ['hot', 0.35]] }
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

// ---------- best profit (localStorage, safe when storage is blocked) ----------
function readBest() {
  try {
    const n = parseInt(localStorage.getItem(BEST_KEY), 10);
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch (err) { return null; }
}
function saveBest(n) {
  try {
    localStorage.setItem(BEST_KEY, String(n));
  } catch (err) { /* storage blocked in private mode — the game still works */ }
}

// ---------- money & weather helpers ----------
function fmtMoney(cents) {
  const n = Math.round(cents);
  return (n < 0 ? '-' : '') + '$' + (Math.abs(n) / 100).toFixed(2);
}
function fmtShort(cents) {
  return cents < 100 ? cents + '¢' : '$' + (cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2));
}
function pickWeather(cfg) {
  const r = Math.random();
  let acc = 0;
  for (let i = 0; i < cfg.weather.length; i++) {
    acc += cfg.weather[i][1];
    if (r < acc) return cfg.weather[i][0];
  }
  return cfg.weather[0][0];
}
// Each day gets a weather hint and a hidden "willingness": the most a walker
// will pay for one cup. It follows the weather but wobbles a little.
function makeForecast(cfg) {
  const out = [];
  for (let d = 0; d < DAYS; d++) {
    const kind = pickWeather(cfg);
    const w = WEATHER[kind];
    const raw = cfg.baseWill * w.will + (Math.random() * 2 - 1) * cfg.jitter;
    out.push({ kind: kind, will: Math.max(50, Math.round(raw / 5) * 5) });
  }
  return out;
}
function trafficFor(cfg, kind, rep) {
  return Math.max(1, Math.round(cfg.baseTraffic * WEATHER[kind].traffic * (1 + cfg.repBoost * rep)));
}
// How many walkers want a cup at this price, and how many we can actually serve.
function calcDemand(cfg, dayInfo, price, stock, rep) {
  const traffic = trafficFor(cfg, dayInfo.kind, rep);
  let factor = 1;
  if (price > dayInfo.will) {
    factor = Math.max(0.12, 1 - (price - dayInfo.will) / (dayInfo.will * 0.75));
  }
  const wanted = Math.round(traffic * factor);
  const have = Math.max(0, Math.floor(stock));
  return { traffic: traffic, factor: factor, wanted: wanted, sold: Math.min(have, wanted), stock: have };
}
function unitCost(cfg) {
  return cfg.cost.lemon + cfg.cost.cup + cfg.cost.ice;
}
// Cost of getting ready to sell `plan` cups, using lemons and cups saved
// from yesterday first (ice always has to be bought fresh).
function costFor(plan, inv, cfg) {
  const lemons = Math.max(0, plan - inv.lemon);
  const cups = Math.max(0, plan - inv.cup);
  const ice = Math.max(0, plan - inv.ice);
  return lemons * cfg.cost.lemon + cups * cfg.cost.cup + ice * cfg.cost.ice;
}
function maxStock(cfg, cash, inv) {
  let n = 0;
  while (n < MAX_STOCK && costFor(n + 1, inv, cfg) <= cash) n += 1;
  return n;
}
function profit() {
  return state.cash - state.startCash;
}

// ---------- small DOM helpers ----------
function setText(id, text) {
  const el = $('#' + id);
  if (el) el.textContent = text;
}
function showPanel(id, on) {
  const el = $('#' + id);
  if (el) el.classList.toggle('hidden', !on);
}
function setDisabled(id, off) {
  const el = $('#' + id);
  if (el) el.disabled = !!off;
}
function on(sel, fn) {
  const el = $(sel);
  if (el && el.addEventListener) el.addEventListener('click', fn);
}

// ---------- morning: shopping and pricing ----------
function repLine(rep, cfg) {
  const pct = Math.round(cfg.repBoost * rep * 100);
  if (rep < 0.05) return '📣 Word of mouth: nobody knows your stand yet.';
  if (rep < 0.5) return '📣 Word of mouth: a few neighbors are curious (+' + pct + '% walkers).';
  if (rep < 0.8) return '📣 Word of mouth: neighbors are spreading the word (+' + pct + '% walkers).';
  return '📣 Word of mouth: everyone is talking about your stand (+' + pct + '% walkers)!';
}
function setStock(n) {
  if (!state || state.phase !== 'morning') return;
  const max = maxStock(state.cfg, state.cash, state.inv);
  state.plan = Math.max(0, Math.min(max, Math.floor(Number(n) || 0)));
  render();
}
function changePrice(delta) {
  if (!state || state.phase !== 'morning') return;
  state.price = Math.max(state.cfg.minPrice, Math.min(state.cfg.maxPrice, state.price + delta));
  render();
}
function renderMorning(dayInfo, w) {
  const cfg = state.cfg, inv = state.inv, plan = state.plan;
  const perCup = unitCost(cfg);
  const cost = costFor(plan, inv, cfg);
  const max = maxStock(cfg, state.cash, inv);
  const needL = Math.max(0, plan - inv.lemon);
  const needC = Math.max(0, plan - inv.cup);
  const needI = Math.max(0, plan - inv.ice);
  setText('weather-emoji', w.emoji);
  setText('weather-name', w.name + ' today');
  setText('weather-hint', w.hint);
  setText('crowd-estimate', 'about ' + trafficFor(cfg, dayInfo.kind, state.rep) + ' walkers');
  setText('word-of-mouth', repLine(state.rep, cfg));
  setText('lemon-cost', fmtShort(cfg.cost.lemon) + ' each' + (inv.lemon ? ' · ' + inv.lemon + ' saved' : ''));
  setText('cup-cost', fmtShort(cfg.cost.cup) + ' each' + (inv.cup ? ' · ' + inv.cup + ' saved' : ''));
  setText('ice-cost', fmtShort(cfg.cost.ice) + ' each');
  setText('lemon-qty', String(needL));
  setText('cup-qty', String(needC));
  setText('ice-qty', String(needI));
  setText('stock-count', String(plan));
  const range = $('#stock-range');
  if (range) { range.max = String(max); range.value = String(plan); }
  setDisabled('stock-minus', plan <= 0);
  setDisabled('stock-plus', plan >= max);
  if (plan === 0) {
    setText('stock-cost', 'Slide to choose how many cups to stock today.');
  } else {
    setText('stock-cost', 'Buy ' + needL + ' 🍋, ' + needC + ' 🥤 and ' + needI + ' 🧊 for ' + fmtMoney(cost) + '.');
  }
  setText('cash-after', 'Cash after shopping: ' + fmtMoney(state.cash - cost));
  setText('leftover-hint', inv.lemon > 0 && plan < Math.min(inv.lemon, inv.cup)
    ? '🧺 You have ' + inv.lemon + ' lemons and ' + inv.cup + ' cups saved from yesterday — stock at least '
      + Math.min(inv.lemon, inv.cup) + ' cups to use them!'
    : '');
  setText('price', fmtMoney(state.price));
  setDisabled('price-minus', state.price <= cfg.minPrice);
  setDisabled('price-plus', state.price >= cfg.maxPrice);
  const warn = state.price < perCup;
  setText('price-warning', warn
    ? 'Heads up: at ' + fmtMoney(state.price) + ' a cup, you lose money on every sale! A cup costs ' + fmtMoney(perCup) + ' to make.'
    : 'It costs you ' + fmtMoney(perCup) + ' to make one cup.');
  const pw = $('#price-warning');
  if (pw) pw.classList.toggle('warn', warn);
}

// ---------- selling ----------
function spawnWalkers(dem) {
  const street = $('#street');
  if (!street) return;
  street.innerHTML = '';
  const quiet = dem.stock === 0 || dem.wanted === 0;
  const count = Math.max(2, Math.min(8, Math.round((dem.wanted || dem.traffic) / 3)));
  for (let i = 0; i < count; i++) {
    const walker = document.createElement('span');
    walker.className = 'walker';
    walker.textContent = quiet ? '🚶' : '🧍';
    walker.style.left = '-12%';
    walker.style.animationDelay = (i * 0.14) + 's';
    walker.style.animationDuration = (1.5 + (i % 3) * 0.18) + 's';
    walker.style.bottom = (6 + (i % 3) * 11) + 'px';
    street.appendChild(walker);
  }
  setText('day-status', dem.stock === 0 ? '🚶 You have no lemonade to sell today…'
    : dem.wanted === 0 ? '🚶 Neighbors are strolling right past today…'
    : '🧍 ' + dem.wanted + ' thirsty neighbors are heading to your stand…');
}
function openDay() {
  if (!state || state.phase !== 'morning') return;
  const cfg = state.cfg;
  const dayInfo = state.forecast[state.day - 1];
  const inv = state.inv;
  const plan = state.plan;
  const cost = costFor(plan, inv, cfg);
  if (cost > state.cash) {
    setStock(maxStock(cfg, state.cash, inv));
    return;
  }
  const dem = calcDemand(cfg, dayInfo, state.price, plan, state.rep);
  const revenue = dem.sold * state.price;
  state.cash = state.cash - cost + revenue;
  state.spent = cost;
  state.inv = {
    lemon: Math.max(inv.lemon, plan) - dem.sold,
    cup: Math.max(inv.cup, plan) - dem.sold,
    ice: Math.max(inv.ice, plan) - dem.sold
  };
  state.rep = Math.min(1, dem.sold / (cfg.baseTraffic * 1.1));
  state.last = {
    day: state.day, kind: dayInfo.kind, will: dayInfo.will, price: state.price,
    traffic: dem.traffic, wanted: dem.wanted, sold: dem.sold, stock: plan,
    revenue: revenue, cost: cost
  };
  state.totalSold += dem.sold;
  state.totalRevenue += revenue;
  if (profit() >= cfg.goal && !state.goalHit) {
    state.goalHit = true;
    state.goalDay = state.day;
  }
  state.phase = 'sim';
  spawnWalkers(dem);
  render();
  later(finishDay, SIM_MS);
}
function finishDay() {
  if (!state || state.phase !== 'sim') return;
  state.phase = 'evening';
  state.tip = makeTip(state.last);
  render();
}
// The evening "snail-mail" tip explains what happened and what to try next.
function makeTip(last) {
  const parts = [];
  if (last.stock === 0) {
    parts.push('You opened with no lemonade to sell! Pick a number of cups to stock next time and add ice to chill them.');
  } else if (last.wanted === 0) {
    parts.push('At ' + fmtMoney(last.price) + ' a cup, every walker kept their money. Try a lower price tomorrow.');
  } else if (last.wanted > last.stock) {
    parts.push('You sold out! ' + (last.wanted - last.stock) + ' thirsty walkers went home empty-handed. Try stocking a few more cups tomorrow.');
  } else if (last.price < last.will * 0.85) {
    parts.push('Your lemonade was a bargain at ' + fmtMoney(last.price) + ' a cup — you may want to charge a little more tomorrow.');
  } else if (last.price > last.will) {
    parts.push('A few walkers thought ' + fmtMoney(last.price) + ' was a bit steep. Tomorrow, try charging closer to ' + fmtMoney(last.will) + '.');
  } else {
    parts.push('Your price of ' + fmtMoney(last.price) + ' was just right for today\'s crowd. Nice work!');
  }
  if (last.kind === 'rain') parts.push('The rain kept the crowd small (' + last.traffic + ' walkers), so every sale counts.');
  else if (last.kind === 'hot') parts.push('The heat wave brought ' + last.traffic + ' thirsty neighbors!');
  if (last.sold > 0 && state.rep >= 0.8) parts.push('Your busy stand is the talk of the block — word of mouth will bring more customers tomorrow!');
  if (last.wanted > 0) parts.push('For the record: most walkers would have paid up to ' + fmtMoney(last.will) + ' a cup.');
  return parts.join(' ');
}

// ---------- evening report & the end of the week ----------
function renderReport(dayInfo, w) {
  const cfg = state.cfg, inv = state.inv;
  const last = state.last || { sold: 0, stock: 0, traffic: 0, wanted: 0, revenue: 0, cost: 0 };
  const p = profit();
  const goalMet = state.goalHit || p >= cfg.goal;
  setText('report-title', w.emoji + ' Day ' + state.day + ' report');
  setText('r-sold', String(last.sold));
  setText('r-revenue', fmtMoney(last.revenue));
  setText('r-spent', fmtMoney(last.cost));
  setText('r-profit', fmtMoney(p));
  const fill = $('#goal-fill');
  if (fill) {
    fill.style.width = Math.max(0, Math.min(100, Math.round((p / cfg.goal) * 100))) + '%';
    fill.classList.toggle('met', goalMet);
  }
  if (state.goalHit) {
    setText('goal-note', '🎉 Goal reached' + (state.goalDay ? ' on day ' + state.goalDay : '')
      + '! Keep selling to grow your best profit. Profit so far: ' + fmtMoney(p) + '.');
  } else if (state.day >= DAYS) {
    setText('goal-note', 'Goal: ' + fmtMoney(cfg.goal) + ' profit. You finished with ' + fmtMoney(p)
      + ' — ' + fmtMoney(Math.max(0, cfg.goal - p)) + ' short.');
  } else {
    setText('goal-note', 'Goal: ' + fmtMoney(cfg.goal) + ' profit by day 5. You have ' + fmtMoney(p)
      + ' after day ' + state.day + '.');
  }
  setText('tip-text', state.tip || '');
  if (state.phase === 'over') {
    setText('leftover-note', 'Leftover supplies: ' + inv.lemon + ' lemons and ' + inv.cup
      + ' cups. They don\'t count toward your profit.');
  } else if (inv.lemon > 0 || inv.cup > 0) {
    setText('leftover-note', '🧺 Saved for tomorrow: ' + inv.lemon + ' lemons and ' + inv.cup
      + ' cups. Any leftover ice melts overnight.');
  } else if (inv.ice > 0) {
    setText('leftover-note', '🧊 ' + inv.ice + ' ice cubes are left — they will melt overnight.');
  } else {
    setText('leftover-note', 'No supplies left over for tomorrow.');
  }
  setText('next-btn', state.day >= DAYS ? '🏁 See my results' : '☀️ Next morning');
}
function nextDay() {
  if (!state || state.phase !== 'evening') return;
  if (state.day >= DAYS) {
    finishGame();
    return;
  }
  state.day += 1;
  state.inv.ice = 0;
  state.phase = 'morning';
  state.last = null;
  state.spent = 0;
  state.tip = '';
  state.plan = Math.min(state.inv.lemon, state.inv.cup, maxStock(state.cfg, state.cash, state.inv));
  render();
}
function finishGame() {
  if (!state || state.phase !== 'evening') return;
  state.phase = 'over';
  const cfg = state.cfg;
  const finalProfit = profit();
  const won = state.goalHit || finalProfit >= cfg.goal;
  const prevBest = state.best;
  let record = false;
  if (finalProfit > 0 && (prevBest === null || finalProfit > prevBest)) {
    state.best = finalProfit;
    saveBest(finalProfit);
    record = true;
  }
  render();
  if (won && typeof burstConfetti === 'function') burstConfetti();
  let text;
  if (won) {
    const when = state.goalDay ? ' on day ' + state.goalDay : '';
    text = 'You finished all ' + DAYS + ' days with ' + fmtMoney(finalProfit) + ' profit and reached your '
      + fmtMoney(cfg.goal) + ' goal' + when + '! '
      + (record ? 'That is a brand-new best profit!' : 'Your best profit is ' + fmtMoney(state.best) + '.')
      + ' Press Play Again to try another 5 days.';
  } else {
    text = 'You finished all ' + DAYS + ' days with ' + fmtMoney(finalProfit) + ' profit. The goal was '
      + fmtMoney(cfg.goal) + ' — you were ' + fmtMoney(cfg.goal - finalProfit)
      + ' short. Every stand has slow days: try a lower price or stocking a few more cups. Press Play Again for another 5 days!';
  }
  showModal(won ? '🎉 Goal Reached!' : '🌤️ Good Effort!', text, 'Play Again', function () {
    init(state ? state.diff : 'easy');
  });
}

// ---------- paint everything from state ----------
function render() {
  if (!state) return;
  const cfg = state.cfg;
  const dayInfo = state.forecast[state.day - 1];
  const w = WEATHER[dayInfo.kind];
  setText('day', state.day + ' / ' + DAYS);
  setText('cash', fmtMoney(state.cash));
  setText('profit', fmtMoney(profit()));
  setText('goal', fmtMoney(cfg.goal));
  setText('best', state.best === null ? '—' : fmtMoney(state.best));
  showPanel('morning-panel', state.phase === 'morning');
  showPanel('day-panel', state.phase === 'sim');
  showPanel('report-panel', state.phase === 'evening' || state.phase === 'over');
  if (state.phase === 'morning') renderMorning(dayInfo, w);
  if (state.phase === 'evening' || state.phase === 'over') renderReport(dayInfo, w);
}

// ---------- start / restart ----------
function init(diff) {
  clearTimers();
  hideModal();
  const key = Object.prototype.hasOwnProperty.call(DIFFS, diff) ? diff : 'easy';
  const cfg = DIFFS[key];
  state = {
    diff: key, cfg: cfg,
    day: 1, cash: cfg.startCash, startCash: cfg.startCash,
    goalHit: false, goalDay: 0, best: readBest(),
    inv: { lemon: 0, cup: 0, ice: 0 },
    plan: 0, price: cfg.defaultPrice,
    forecast: makeForecast(cfg),
    rep: 0.4, phase: 'morning',
    last: null, tip: '', spent: 0,
    totalSold: 0, totalRevenue: 0
  };
  render();
}

// ---------- wiring ----------
on('#stock-minus', function () { if (state) setStock(state.plan - 1); });
on('#stock-plus', function () { if (state) setStock(state.plan + 1); });
on('#price-minus', function () { if (state) changePrice(-state.cfg.priceStep); });
on('#price-plus', function () { if (state) changePrice(state.cfg.priceStep); });
on('#open-btn', openDay);
on('#next-btn', nextDay);
(function () {
  const range = $('#stock-range');
  if (range && range.addEventListener) {
    range.addEventListener('input', function (e) { setStock(parseInt(e.target.value, 10)); });
  }
})();
initGameFrame({
  title: 'Lemonade Stand',
  emoji: '🍋',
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