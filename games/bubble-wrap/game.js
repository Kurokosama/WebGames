'use strict';

/* Bubble Wrap — pop every bubble before the timer runs out. */

const BEST_KEY = 'best-bubble-wrap';
const DIFFS = {
  easy: { cols: 10, rows: 13, time: 45, golden: 0.05 },
  medium: { cols: 12, rows: 15, time: 40, golden: 0.06 },
  hard: { cols: 14, rows: 17, time: 35, golden: 0.07 }
};

let state = null;

function gridSizeKey(diff) {
  return 'bubble-wrap-' + diff;
}

function buildSheet() {
  const cfg = DIFFS[state.diff];
  const wrap = $('#wrap');
  wrap.innerHTML = '';
  wrap.style.setProperty('--cols', String(cfg.cols));
  wrap.style.setProperty('--rows', String(cfg.rows));
  const total = cfg.cols * cfg.rows;
  state.bubbles = [];
  state.total = total;
  for (let i = 0; i < total; i++) {
    const bubble = document.createElement('button');
    bubble.type = 'button';
    bubble.className = 'bubble';
    bubble.dataset.index = String(i);
    if (Math.random() < cfg.golden) {
      bubble.classList.add('golden');
      state.goldenCount++;
    }
    const shine = document.createElement('span');
    shine.className = 'bubble-shine';
    bubble.appendChild(shine);
    bubble.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      state.pressing = true;
      popBubble(bubble);
    });
    bubble.addEventListener('pointerenter', () => {
      if (state.pressing) popBubble(bubble);
    });
    wrap.appendChild(bubble);
    state.bubbles.push({ el: bubble, popped: false, golden: bubble.classList.contains('golden') });
  }
  fitSheet(cfg);
}

function fitSheet(cfg) {
  if (!cfg) return;
  const wrap = $('#wrap');
  const gap = window.innerWidth < 620 ? 3 : 5;
  const pad = window.innerWidth < 620 ? 10 : 18;
  const availW = Math.min(window.innerWidth - 48, 860) - pad * 2;
  const availH = Math.max(220, window.innerHeight - 360) - pad * 2;
  const cell = Math.max(16, Math.min(46,
    Math.floor((availW - gap * (cfg.cols - 1)) / cfg.cols),
    Math.floor((availH - gap * (cfg.rows - 1)) / cfg.rows)
  ));
  wrap.style.setProperty('--cell', cell + 'px');
  wrap.style.setProperty('--gap', gap + 'px');
}

function popBubble(el) {
  if (!state || state.over) return;
  const index = Number(el.dataset.index);
  const bubble = state.bubbles[index];
  if (!bubble || bubble.popped) return;

  bubble.popped = true;
  el.classList.add('popped');
  el.disabled = true;

  state.popped++;
  const now = performance.now();
  if (now - state.lastPop < 900) {
    state.combo++;
  } else {
    state.combo = 1;
  }
  state.lastPop = now;
  const comboBonus = Math.min(10, Math.floor(state.combo / 3));
  const points = (bubble.golden ? 5 : 1) + comboBonus;
  state.score += points;

  spawnSparkle(el, bubble.golden ? '#ffd166' : '#bfeaff', points);
  updateStats();

  if (state.popped >= state.total) {
    finishRound(true);
  } else if (state.popped % 10 === 0) {
    state.messageTimer = 0;
    $('#message').textContent = state.popped + ' popped! Keep going!';
  }
}

function spawnSparkle(el, color, points) {
  const wrap = $('#wrap');
  const rect = el.getBoundingClientRect();
  const parentRect = wrap.getBoundingClientRect();
  const spark = document.createElement('span');
  spark.className = 'bw-spark';
  spark.textContent = '+' + points;
  spark.style.left = (rect.left - parentRect.left + rect.width / 2) + 'px';
  spark.style.top = (rect.top - parentRect.top + rect.height / 2) + 'px';
  spark.style.color = color;
  wrap.appendChild(spark);
  setTimeout(() => spark.remove(), 650);
}

function updateStats() {
  $('#popped').textContent = state.popped + ' / ' + state.total;
  $('#combo').textContent = String(state.combo);
  $('#score').textContent = String(state.score);
  $('#time').textContent = String(Math.max(0, Math.ceil(state.timeLeft)));
  $('#best').textContent = state.best === null ? '—' : String(state.best);
  const pct = (state.popped / state.total) * 100;
  $('#progress').style.width = pct + '%';
  $('#progress').classList.toggle('full', pct >= 100);
}

function finishRound(cleared) {
  if (!state || state.over) return;
  state.over = true;
  state.pressing = false;
  clearInterval(state.ticker);
  state.ticker = null;
  if (state.score > (state.best || 0)) {
    state.best = state.score;
    localStorage.setItem(BEST_KEY, String(state.score));
  }
  updateStats();
  const cfg = DIFFS[state.diff];
  const timeBonus = cleared ? Math.round(state.timeLeft * 3) : 0;
  if (cleared) {
    state.score += timeBonus;
    state.best = Math.max(state.best || 0, state.score);
    localStorage.setItem(BEST_KEY, String(state.best));
    updateStats();
    burstConfetti();
    showModal('🫧 All popped!', 'Amazing popping! You cleared the whole sheet with ' + Math.ceil(state.timeLeft) + ' seconds to spare. Time bonus: +' + timeBonus + ' points. Final score: ' + state.score + '.', 'Pop Again', () => init(state.diff));
  } else {
    showModal('⏰ Time\'s up!', 'You popped ' + state.popped + ' of ' + state.total + ' bubbles and scored ' + state.score + ' points. So close — try again!', 'Pop Again', () => init(state.diff));
  }
}

function tick() {
  if (!state || state.over) return;
  state.timeLeft -= 1;
  if (state.timeLeft <= 0) {
    state.timeLeft = 0;
    updateStats();
    finishRound(false);
    return;
  }
  if (state.timeLeft <= 5) {
    const stat = $('#time').parentElement;
    if (stat) stat.classList.add('bw-hurry');
  }
  updateStats();
}

function init(diff) {
  const key = DIFFS[diff] ? diff : 'easy';
  const bestRaw = parseInt(localStorage.getItem(BEST_KEY), 10);
  const cfg = DIFFS[key];
  if (state && state.ticker) clearInterval(state.ticker);
  state = {
    diff: key,
    total: 0,
    popped: 0,
    score: 0,
    combo: 0,
    lastPop: 0,
    timeLeft: cfg.time,
    best: Number.isFinite(bestRaw) && bestRaw > 0 ? bestRaw : null,
    bubbles: [],
    goldenCount: 0,
    pressing: false,
    over: false,
    ticker: null,
    messageTimer: 0
  };
  hideModal();
  buildSheet();
  updateStats();
  $('#message').textContent = 'Pop ' + state.total + ' bubbles before time runs out — drag to pop fast!';
  const timeStat = $('#time').parentElement;
  if (timeStat) timeStat.classList.remove('bw-hurry');
  state.ticker = setInterval(tick, 1000);
}

initGameFrame({
  title: 'Bubble Wrap',
  difficulties: [
    { value: 'easy', label: 'Easy · 45s' },
    { value: 'medium', label: 'Medium · 40s' },
    { value: 'hard', label: 'Hard · 35s' }
  ],
  defaultDifficulty: 'easy',
  onDifficulty: (d) => init(d),
  onRestart: () => { if (state) init(state.diff); }
});

document.addEventListener('pointerup', () => {
  if (state) state.pressing = false;
});
document.addEventListener('pointercancel', () => {
  if (state) state.pressing = false;
});

window.addEventListener('resize', () => {
  if (state) fitSheet(DIFFS[state.diff]);
});

init('easy');
