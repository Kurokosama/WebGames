'use strict';

/*
 * Cookie Clicker — tap the big cookie, buy sweet upgrades, get rich.
 */

const BEST_KEY = 'best-cookie-clicker';
const GOLDEN_LIFETIME = 8;

const DIFFS = {
  easy:   { goal: 800,  goldMin: 9,  goldMax: 15, label: 'Easy' },
  medium: { goal: 2600, goldMin: 12, goldMax: 20, label: 'Medium' },
  hard:   { goal: 7000, goldMin: 16, goldMax: 26, label: 'Hard' }
};

const UPGRADES = [
  { id: 'finger',  name: 'Finger Power', emoji: '👆', desc: '+1 per tap',      baseCost: 25,   clickAdd: 1 },
  { id: 'cursor',  name: 'Cookie Cursor', emoji: '🖱️', desc: '+1 / sec',       baseCost: 60,   cpsAdd: 1 },
  { id: 'farm',    name: 'Cookie Farm',  emoji: '🌾', desc: '+5 / sec',        baseCost: 300,  cpsAdd: 5 },
  { id: 'factory', name: 'Cookie Factory', emoji: '🏭', desc: '+18 / sec',     baseCost: 1200, cpsAdd: 18 },
  { id: 'oven',    name: 'Golden Oven',  emoji: '🔥', desc: 'x2 all cookies/s', baseCost: 5000, mult: 2 }
];

let state = null;
let els = null;

function rand(a, b) { return a + Math.random() * (b - a); }

function formatNum(n) {
  n = Math.floor(n);
  if (n >= 1000000) return (n / 1000000).toFixed(2) + 'M';
  if (n >= 10000) return (n / 1000).toFixed(1) + 'K';
  return String(n);
}

function setMessage(text) {
  if (els && els.message) els.message.textContent = text;
}

function init(diff) {
  if (state && state.tickId) clearInterval(state.tickId);
  const cfg = DIFFS[diff] || DIFFS.medium;

  state = {
    diff: diff in DIFFS ? diff : 'medium',
    cfg: cfg,
    goal: cfg.goal,
    cookies: 0,
    spent: 0,
    cps: 0,
    clickPower: 1,
    status: 'playing',
    playTime: 0,
    tickId: 0,
    owned: {},
    best: Number(localStorage.getItem(BEST_KEY)) || 0,
    golden: { active: false, nextIn: rand(cfg.goldMin, cfg.goldMax), life: 0, bonus: 0 },
    upgrades: UPGRADES.map(function (u) { return Object.assign({}, u, { owned: 0 }); })
  };

  UPGRADES.forEach(function (u) { state.owned[u.id] = 0; });

  buildBoard();
  updateStats();
  updateShop();
  setMessage('Tap the giant cookie to start baking!');

  state.tickId = setInterval(function () { tick(0.1); }, 100);
}

function buildBoard() {
  const board = document.getElementById('board');
  if (!board) return;
  board.innerHTML =
    '<div class="cc-hero">' +
      '<button class="cc-cookie" id="cookie-btn" aria-label="Bake a cookie">' +
        '<span class="cc-cookie-shine"></span>' +
      '</button>' +
      '<button class="cc-golden" id="golden-btn" aria-label="Golden cookie">✨</button>' +
      '<div class="cc-hint" id="cc-hint">Every tap bakes one cookie</div>' +
    '</div>' +
    '<div class="cc-upgrades" id="upgrades"></div>';

  els = {
    board: board,
    cookie: document.getElementById('cookie-btn'),
    golden: document.getElementById('golden-btn'),
    hint: document.getElementById('cc-hint'),
    upgrades: document.getElementById('upgrades'),
    cookies: document.getElementById('cookies'),
    cps: document.getElementById('cps'),
    goal: document.getElementById('goal'),
    best: document.getElementById('best'),
    message: document.getElementById('message')
  };

  els.cookie.addEventListener('click', function (e) {
    e.preventDefault();
    clickCookie(e);
  });
  els.golden.addEventListener('click', function (e) {
    e.preventDefault();
    collectGolden();
  });
}

function clearBoard() {
  if (els && els.upgrades) els.upgrades.innerHTML = '';
  els = null;
}

function cookieCenter() {
  const btn = els && els.cookie;
  if (!btn) return { x: 150, y: 120 };
  const w = btn.offsetWidth || 188;
  const h = btn.offsetHeight || 188;
  return {
    x: (btn.offsetLeft || 0) + w / 2,
    y: (btn.offsetTop || 0) + h / 2
  };
}

function addCookies(amount, quiet) {
  if (!state || state.status !== 'playing') return;
  state.cookies += amount;
  if (state.cookies > state.best) {
    state.best = state.cookies;
    localStorage.setItem(BEST_KEY, String(Math.floor(state.best)));
  }
  if (!quiet) floatCookie('+' + formatNum(amount));
  updateStats();
  checkWin();
}

function clickCookie() {
  if (!state || state.status !== 'playing') return;
  state.playTime += 0.1;
  addCookies(state.clickPower);
  if (els && els.cookie) {
    els.cookie.classList.remove('cc-pop');
    void els.cookie.offsetWidth;
    els.cookie.classList.add('cc-pop');
  }
}

function floatCookie(text) {
  if (!els || !els.board) return;
  const span = document.createElement('span');
  span.className = 'cc-float';
  const c = cookieCenter();
  span.textContent = text;
  span.style.left = (c.x + rand(-34, 34)) + 'px';
  span.style.top = (c.y + rand(-10, 12)) + 'px';
  els.board.appendChild(span);
  setTimeout(function () {
    if (span.parentNode) span.parentNode.removeChild(span);
  }, 950);
}

function upgradeCost(up) {
  return Math.round(up.baseCost * Math.pow(1.16, up.owned));
}

function computeCps() {
  let base = 0;
  let mult = 1;
  state.upgrades.forEach(function (u) {
    if (u.cpsAdd) base += u.cpsAdd * u.owned;
    if (u.mult) mult *= Math.pow(u.mult, u.owned);
  });
  return base * mult;
}

function buy(index) {
  if (!state || state.status !== 'playing') return;
  const up = state.upgrades[index];
  if (!up) return;
  const cost = upgradeCost(up);
  if (state.cookies < cost) {
    setMessage('Not enough cookies for ' + up.name + ' yet — keep tapping!');
    return;
  }
  state.cookies -= cost;
  state.spent += cost;
  up.owned += 1;
  state.owned[up.id] = up.owned;
  if (up.clickAdd) state.clickPower += up.clickAdd;
  state.cps = computeCps();
  updateStats();
  updateShop();
  setMessage(up.emoji + ' ' + up.name + ' bought!');
  flashShop(index);
  checkWin();
}

function tick(dt) {
  if (!state || state.status !== 'playing') return;
  state.playTime += dt;
  addCookies(state.cps * dt, true);

  const g = state.golden;
  if (g.active) {
    g.life -= dt;
    if (g.life <= 0) hideGolden();
  } else {
    g.nextIn -= dt;
    if (g.nextIn <= 0) spawnGolden();
  }
}

function spawnGolden() {
  const g = state.golden;
  g.active = true;
  g.life = GOLDEN_LIFETIME;
  g.bonus = Math.max(40, Math.round(state.cps * 22 + state.clickPower * 12 + 20));
  if (els && els.golden) {
    els.golden.classList.add('cc-golden-live');
    els.golden.style.left = rand(6, 84) + '%';
    els.golden.style.top = rand(4, 62) + '%';
  }
  setMessage('✨ A golden cookie! Grab it for a big bonus!');
}

function hideGolden() {
  const g = state.golden;
  g.active = false;
  g.nextIn = rand(state.cfg.goldMin, state.cfg.goldMax);
  if (els && els.golden) els.golden.classList.remove('cc-golden-live');
}

function collectGolden() {
  if (!state || state.status !== 'playing') return;
  const g = state.golden;
  if (!g.active) return;
  addCookies(g.bonus);
  floatCookie('GOLDEN +' + formatNum(g.bonus), true);
  hideGolden();
  setMessage('Golden cookie! +' + formatNum(g.bonus) + ' cookies!');
}

function checkWin() {
  if (!state || state.status !== 'playing') return;
  if (state.cookies >= state.goal) {
    state.status = 'won';
    if (state.tickId) clearInterval(state.tickId);
    recordBest();
    burstConfetti();
    showModal('🍪 Sweet Success!', 'You baked ' + formatNum(state.cookies) + ' cookies and reached the goal in ' + Math.round(state.playTime) + 's. Best ' + formatNum(state.best) + '!');
    setMessage('Goal reached — you are a cookie tycoon!');
  }
}

function recordBest() {
  if (state.cookies > state.best) {
    state.best = state.cookies;
    localStorage.setItem(BEST_KEY, String(Math.floor(state.best)));
  }
  updateStats();
}

function updateStats() {
  if (!els) return;
  if (els.cookies) els.cookies.textContent = formatNum(state.cookies);
  if (els.cps) els.cps.textContent = formatNum(state.cps);
  if (els.goal) els.goal.textContent = formatNum(state.goal);
  if (els.best) els.best.textContent = state.best > 0 ? formatNum(state.best) : '—';
  refreshAffordability();
}

function refreshAffordability() {
  if (!els || !els.upgrades) return;
  const btns = els.upgrades.querySelectorAll('.cc-up');
  btns.forEach(function (btn, i) {
    const up = state.upgrades[i];
    if (!up) return;
    const affordable = state.cookies >= upgradeCost(up);
    btn.disabled = !affordable;
    btn.classList.toggle('cc-affordable', affordable);
  });
}

function updateShop() {
  if (!els || !els.upgrades) return;
  const rows = state.upgrades.map(function (up, i) {
    const cost = upgradeCost(up);
    const affordable = state.cookies >= cost;
    return '<button type="button" class="cc-up' + (affordable ? ' cc-affordable' : '') + '" data-i="' + i + '"' + (affordable ? '' : ' disabled') + '>' +
      '<span class="cc-up-emoji">' + up.emoji + '</span>' +
      '<span class="cc-up-text">' +
        '<span class="cc-up-name">' + up.name + '</span>' +
        '<span class="cc-up-desc">' + up.desc + '</span>' +
        '<span class="cc-up-cost">🍪 ' + formatNum(cost) + (up.owned > 0 ? ' · owned ' + up.owned : '') + '</span>' +
      '</span>' +
    '</button>';
  }).join('');
  els.upgrades.innerHTML = rows;
  els.upgrades.querySelectorAll('.cc-up').forEach(function (btn) {
    btn.addEventListener('click', function () {
      buy(Number(btn.dataset.i));
    });
  });
}

function flashShop(index) {
  if (!els || !els.upgrades) return;
  const btn = els.upgrades.querySelector('.cc-up[data-i="' + index + '"]');
  if (!btn) return;
  btn.classList.add('cc-bought');
  setTimeout(function () { btn.classList.remove('cc-bought'); }, 420);
}

initGameFrame({
  title: 'Cookie Clicker',
  emoji: '🍪',
  difficulties: [
    { value: 'easy', label: 'Easy (800)' },
    { value: 'medium', label: 'Medium (2.6K)' },
    { value: 'hard', label: 'Hard (7K)' }
  ],
  onDifficulty: function (d) { init(d); },
  onRestart: function () { init(state ? state.diff : 'medium'); }
});

init('medium');
