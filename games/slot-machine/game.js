'use strict';

/* Slot Machine — spin the reels, match the symbols and chase the jackpot. */

const BEST_KEY = 'best-slot-machine';
const SYMBOLS = ['🍒', '🍋', '🔔', '⭐', '💎', '7️⃣'];
const TRIPLE_PAY = { '7️⃣': 500, '💎': 150, '🔔': 80, '⭐': 40, '🍒': 30, '🍋': 20 };
const SPIN_MS = [620, 880, 1160];
const BETS = [10, 25, 50];

const DIFFS = {
  easy: { credits: 200, label: 'Easy' },
  medium: { credits: 100, label: 'Medium' },
  hard: { credits: 50, label: 'Hard' }
};

let state = null;

function readBest() {
  const n = parseInt(localStorage.getItem(BEST_KEY) || '0', 10);
  return isNaN(n) ? 0 : n;
}

function saveBest(credits) {
  const best = readBest();
  if (credits > best) {
    localStorage.setItem(BEST_KEY, String(credits));
    return credits;
  }
  return best;
}

function el(id) { return document.getElementById(id); }

function setMessage(text) {
  const m = el('message');
  if (m) m.textContent = text;
}

function updateStats() {
  if (!state) return;
  if (el('credits')) el('credits').textContent = String(state.credits);
  if (el('bet')) el('bet').textContent = String(state.bet);
  if (el('best')) el('best').textContent = state.best ? String(state.best) : '—';
}

function renderReels() {
  for (let i = 0; i < 3; i++) {
    const reel = el('reel-' + i);
    if (reel) reel.textContent = state.reels[i];
  }
}

function randomSymbol() {
  return SYMBOLS[Math.floor(Math.random() * SYMBOLS.length)];
}

function evaluate(reels, bet) {
  const [a, b, c] = reels;
  if (a === b && b === c) {
    return { win: (TRIPLE_PAY[a] || 20) * bet, label: 'TRIPLE ' + a };
  }
  if ((a === b && a === '7️⃣') || (a === c && a === '7️⃣') || (b === c && b === '7️⃣')) {
    return { win: 15 * bet, label: 'DOUBLE 7️⃣' };
  }
  let same = 0;
  if (a === b) same += 1;
  if (a === c) same += 1;
  if (b === c) same += 1;
  if (same >= 1) return { win: 3 * bet, label: 'PAIR' };
  if (a === '🍒' || b === '🍒' || c === '🍒') return { win: 2 * bet, label: 'CHERRY' };
  return { win: 0, label: 'NO MATCH' };
}

function init(diff) {
  const cfg = DIFFS[diff] || DIFFS.medium;
  state = {
    diff: diff in DIFFS ? diff : 'medium',
    credits: cfg.credits,
    bet: 10,
    best: saveBest(Math.max(readBest(), cfg.credits)),
    reels: [randomSymbol(), randomSymbol(), randomSymbol()],
    spinning: false,
    spins: 0,
    lastWin: 0,
    flash: '',
    flashT: 0
  };
  renderReels();
  updateStats();
  drawControls();
  setMessage('Pick a bet, then pull the lever!');
}

function drawControls() {
  let wrap = el('slot-bets');
  if (!wrap) {
    wrap = document.createElement('div');
    wrap.id = 'slot-bets';
    wrap.className = 'slot-bets';
    const stage = document.querySelector('.slot-machine');
    if (stage && stage.parentNode) stage.parentNode.insertBefore(wrap, stage.nextSibling);
  }
  wrap.innerHTML = '';
  const spin = document.createElement('button');
  spin.id = 'spin-btn';
  spin.className = 'btn slot-spin';
  spin.textContent = '🎰 Spin';
  spin.addEventListener('click', function () { spinReels(); });
  wrap.appendChild(spin);
  BETS.forEach(function (value) {
    const btn = document.createElement('button');
    btn.className = 'slot-chip' + (value === state.bet ? ' selected' : '');
    btn.textContent = value;
    btn.addEventListener('click', function () {
      if (state.spinning) return;
      state.bet = value;
      updateStats();
      drawControls();
    });
    wrap.appendChild(btn);
  });
  const lever = document.createElement('button');
  lever.className = 'slot-lever';
  lever.id = 'lever-btn';
  lever.textContent = '↘';
  lever.title = 'Pull the lever';
  lever.addEventListener('click', function () { spinReels(); });
  wrap.appendChild(lever);
}

function spinReels() {
  if (!state || state.spinning) return;
  if (state.credits < state.bet) {
    setMessage('Not enough credits for that bet — pick a smaller chip.');
    return;
  }
  state.spinning = true;
  state.spins += 1;
  state.credits -= state.bet;
  state.lastWin = 0;
  updateStats();
  setMessage('Spinning…');
  const btns = document.querySelectorAll('.slot-chip, .slot-spin, .slot-lever');
  btns.forEach(function (b) { b.classList.add('disabled'); });
  for (let i = 0; i < 3; i++) {
    const reel = el('reel-' + i);
    if (reel) reel.classList.add('spinning');
  }
  SPIN_MS.forEach(function (ms, i) {
    setTimeout(function () { stopReel(i); }, ms);
  });
}

function stopReel(i) {
  if (!state) return;
  state.reels[i] = randomSymbol();
  const reel = el('reel-' + i);
  if (reel) {
    reel.classList.remove('spinning');
    reel.classList.add('stopped');
    reel.textContent = state.reels[i];
    setTimeout(function () { if (reel) reel.classList.remove('stopped'); }, 260);
  }
  if (i === 2) finishSpin();
}

function finishSpin() {
  if (!state) return;
  const result = evaluate(state.reels, state.bet);
  state.spinning = false;
  state.lastWin = result.win;
  if (result.win > 0) {
    state.credits += result.win;
    state.flash = 'WIN +' + result.win + '!';
    state.flashT = 1.4;
    setMessage((result.label === 'TRIPLE 7️⃣' ? '🎉 JACKPOT! ' : '✨ ') + result.label + ' — you win ' + result.win + ' credits!');
    const line = el('slot-line');
    if (line) {
      line.classList.add('win');
      setTimeout(function () { line.classList.remove('win'); }, 1200);
    }
    if (result.label === 'TRIPLE 7️⃣' && window.burstConfetti) window.burstConfetti(60);
    coinBurst(result.win);
  } else {
    setMessage('No match — try again!');
  }
  state.best = saveBest(state.credits);
  updateStats();
  const btns = document.querySelectorAll('.slot-chip, .slot-spin, .slot-lever');
  btns.forEach(function (b) { b.classList.remove('disabled'); });
  drawControls();
  if (state.credits < 10) {
    setTimeout(outOfCredits, 900);
  }
}

function coinBurst(win) {
  const stage = document.querySelector('.slot-stage');
  if (!stage) return;
  const n = Math.min(26, 6 + Math.floor(win / 10));
  for (let i = 0; i < n; i++) {
    const coin = document.createElement('span');
    coin.className = 'slot-coin';
    coin.textContent = '🪙';
    coin.style.left = (30 + Math.random() * 40) + '%';
    coin.style.animationDelay = (Math.random() * 0.3) + 's';
    coin.style.setProperty('--dx', (Math.random() * 160 - 80) + 'px');
    stage.appendChild(coin);
    setTimeout(function () { if (coin.parentNode) coin.parentNode.removeChild(coin); }, 1600);
  }
}

function outOfCredits() {
  if (!state) return;
  if (window.showModal) {
    window.showModal('💸 Out of Credits!', 'You ran out of credits after ' + state.spins + ' spins. Best total: ' + state.best + '.', 'Play Again', function () {
      init(state.diff);
    });
  }
}

initGameFrame({
  title: 'Slot Machine',
  emoji: '🎰',
  difficulties: [
    { value: 'easy', label: 'Easy · 200 credits' },
    { value: 'medium', label: 'Medium · 100 credits' },
    { value: 'hard', label: 'Hard · 50 credits' }
  ],
  defaultDifficulty: 'medium',
  onDifficulty: function (diff) { init(diff); },
  onRestart: function () { init(state ? state.diff : 'medium'); }
});

init('medium');
