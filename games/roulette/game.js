'use strict';

/* Roulette — place your chips, spin the wheel and watch the ball bounce home. */

const W = 760;
const H = 420;
const BEST_KEY = 'best-roulette';
const WHEEL = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
const REDS = [1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36];
const SEG_ANGLE = Math.PI * 2 / WHEEL.length;
const CX = 250;
const CY = 210;
const WHEEL_R = 168;
const CHIPS = [10, 25, 50];
const MIN_CHIP = 10;

const DIFFS = {
  easy: { credits: 500, label: 'Easy' },
  medium: { credits: 300, label: 'Medium' },
  hard: { credits: 150, label: 'Hard' }
};

let state = null;
let ctx = null;
let rafId = 0;

function isRed(n) { return REDS.indexOf(n) !== -1; }
function colorOf(n) { return n === 0 ? 'green' : isRed(n) ? 'red' : 'black'; }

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
  if (el('bet')) el('bet').textContent = String(state.chip);
  if (el('best')) el('best').textContent = state.best ? String(state.best) : '—';
  if (el('bet-hint')) el('bet-hint').textContent = 'Chip: ' + state.chip;
}

function init(diff) {
  if (rafId) cancelAnimationFrame(rafId);
  const cfg = DIFFS[diff] || DIFFS.medium;
  state = {
    diff: diff in DIFFS ? diff : 'medium',
    credits: cfg.credits,
    chip: 10,
    best: saveBest(Math.max(readBest(), cfg.credits)),
    bets: {},
    spinning: false,
    phase: 'idle',
    wheelAngle: 0,
    ballAngle: -Math.PI / 2,
    ballRadius: WHEEL_R - 12,
    spinT: 0,
    spinDur: 4.4,
    startAngle: 0,
    deltaAngle: 0,
    result: null,
    lastWin: 0,
    history: [],
    message: '',
    t: 0
  };
  updateStats();
  buildTable();
  setMessage('Place a chip on the table, then spin the wheel!');
  if (!ctx) {
    const canvas = el('canvas');
    if (canvas && canvas.getContext) {
      ctx = canvas.getContext('2d');
    }
  }
  if (state) rafId = requestAnimationFrame(loop);
}

function totalStake() {
  return Object.keys(state.bets).reduce(function (sum, key) { return sum + state.bets[key]; }, 0);
}

function placeBet(key) {
  if (!state || state.spinning) return;
  if (state.credits < state.chip) {
    setMessage('Not enough credits for that chip.');
    return;
  }
  state.credits -= state.chip;
  state.bets[key] = (state.bets[key] || 0) + state.chip;
  updateStats();
  paintBets();
  setMessage('Chip placed — spin when you are ready!');
}

function clearBets() {
  if (!state || state.spinning) return;
  state.credits += totalStake();
  state.bets = {};
  updateStats();
  paintBets();
  setMessage('Bets cleared.');
}

function buildTable() {
  const table = el('roulette-table');
  if (!table) return;
  table.innerHTML = '';
  const chipsRow = document.createElement('div');
  chipsRow.className = 'roulette-chips';
  CHIPS.forEach(function (value) {
    const b = document.createElement('button');
    b.className = 'roulette-chip' + (value === state.chip ? ' selected' : '');
    b.textContent = value;
    b.addEventListener('click', function () {
      if (state.spinning) return;
      state.chip = value;
      updateStats();
      paintChips();
    });
    b.dataset.chip = String(value);
    chipsRow.appendChild(b);
  });
  table.appendChild(chipsRow);

  const outside = document.createElement('div');
  outside.className = 'roulette-outside';
  [
    { key: 'red', label: 'RED', cls: 'bet-red' },
    { key: 'black', label: 'BLACK', cls: 'bet-black' },
    { key: 'odd', label: 'ODD', cls: '' },
    { key: 'even', label: 'EVEN', cls: '' },
    { key: 'low', label: '1–18', cls: '' },
    { key: 'high', label: '19–36', cls: '' }
  ].forEach(function (bet) {
    const b = document.createElement('button');
    b.className = 'roulette-bet ' + bet.cls;
    b.dataset.bet = bet.key;
    b.innerHTML = bet.label + '<span class="chips"></span>';
    b.addEventListener('click', function () { placeBet(bet.key); });
    outside.appendChild(b);
  });
  table.appendChild(outside);

  const grid = document.createElement('div');
  grid.className = 'roulette-grid';
  const zero = makeNumberButton(0);
  grid.appendChild(zero);
  for (let n = 1; n <= 36; n++) grid.appendChild(makeNumberButton(n));
  table.appendChild(grid);

  const actions = document.createElement('div');
  actions.className = 'roulette-actions';
  const clear = document.createElement('button');
  clear.className = 'btn roulette-clear';
  clear.id = 'clear-bets';
  clear.textContent = 'Clear bets';
  clear.addEventListener('click', clearBets);
  actions.appendChild(clear);
  table.appendChild(actions);

  const spin = el('spin-btn');
  if (spin && !spin._bound) {
    spin._bound = true;
    spin.addEventListener('click', spinWheel);
  }
  paintBets();
}

function makeNumberButton(n) {
  const b = document.createElement('button');
  b.className = 'roulette-num ' + colorOf(n);
  b.dataset.bet = 'n:' + n;
  b.innerHTML = n + '<span class="chips"></span>';
  b.addEventListener('click', function () { placeBet('n:' + n); });
  return b;
}

function paintChips() {
  const chips = document.querySelectorAll('.roulette-chip');
  chips.forEach(function (c) {
    c.classList.toggle('selected', Number(c.dataset.chip) === state.chip);
  });
}

function paintBets() {
  const cells = document.querySelectorAll('.roulette-bet, .roulette-num');
  cells.forEach(function (cell) {
    const key = cell.dataset.bet;
    const amount = state.bets[key] || 0;
    const chips = cell.querySelector('.chips');
    if (chips) {
      chips.textContent = amount ? String(amount) : '';
      chips.classList.toggle('has', amount > 0);
    }
  });
  paintChips();
}

function spinWheel() {
  if (!state || state.spinning) return;
  const stake = totalStake();
  if (stake <= 0) {
    setMessage('Place at least one chip before spinning!');
    return;
  }
  state.spinning = true;
  state.phase = 'spin';
  state.spinT = 0;
  state.result = WHEEL[Math.floor(Math.random() * WHEEL.length)];
  state.lastWin = 0;
  state.startAngle = state.wheelAngle;
  const index = WHEEL.indexOf(state.result);
  const target = -Math.PI / 2 - index * SEG_ANGLE - SEG_ANGLE / 2;
  let delta = ((target - state.startAngle) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
  delta += Math.PI * 2 * 5;
  state.deltaAngle = delta;
  state.ballAngle = -Math.PI / 2 - Math.PI * 1.4;
  setMessage('The wheel is spinning…');
  const spinBtn = el('spin-btn');
  if (spinBtn) spinBtn.classList.add('disabled');
}

function settleSpin() {
  const result = state.result;
  const color = colorOf(result);
  let returns = 0;
  for (const key of Object.keys(state.bets)) {
    const amount = state.bets[key];
    let win = false;
    if (key === 'red') win = color === 'red';
    else if (key === 'black') win = color === 'black';
    else if (key === 'odd') win = result !== 0 && result % 2 === 1;
    else if (key === 'even') win = result !== 0 && result % 2 === 0;
    else if (key === 'low') win = result >= 1 && result <= 18;
    else if (key === 'high') win = result >= 19 && result <= 36;
    else if (key.indexOf('n:') === 0) win = Number(key.slice(2)) === result;
    if (!win) continue;
    if (key.indexOf('n:') === 0) returns += amount * 36;
    else returns += amount * 2;
  }
  const stake = totalStake();
  state.lastWin = returns;
  state.credits += returns;
  state.bets = {};
  state.spinning = false;
  state.phase = 'idle';
  state.history.unshift(result);
  if (state.history.length > 10) state.history.pop();
  state.best = saveBest(Math.max(state.credits, state.best));
  updateStats();
  paintBets();
  const spinBtn = el('spin-btn');
  if (spinBtn) spinBtn.classList.remove('disabled');
  if (returns > 0) {
    setMessage('🎉 ' + result + ' ' + color + ' — you win ' + returns + ' credits!');
    if (returns >= stake * 10) {
      if (window.burstConfetti) window.burstConfetti(70);
    } else if (window.burstConfetti) {
      window.burstConfetti(24);
    }
  } else {
    setMessage(result + ' ' + color + ' — no win this time.');
  }
  if (state.credits < MIN_CHIP) {
    setTimeout(function () {
      if (window.showModal) {
        window.showModal('💸 Out of Credits!', 'You ran out of chips. Best total: ' + state.best + '.', 'Play Again', function () {
          init(state.diff);
        });
      }
    }, 900);
  }
}

function update(dt) {
  if (!state) return;
  state.t += dt;
  if (state.phase === 'spin') {
    state.spinT += dt;
    const t = Math.min(1, state.spinT / state.spinDur);
    const ease = 1 - Math.pow(1 - t, 3);
    state.wheelAngle = state.startAngle + state.deltaAngle * ease;
    state.ballAngle = -Math.PI / 2 - Math.PI * 1.4 - t * Math.PI * 2;
    state.ballRadius = WHEEL_R - 16 - Math.sin(Math.min(1, t * 1.2) * Math.PI) * 8;
    if (t >= 1) settleSpin();
  }
}

function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
  else {
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
}

function drawBackdrop() {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#1a3a24');
  g.addColorStop(0.55, '#14301d');
  g.addColorStop(1, '#0c1f13');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(255, 209, 102, 0.12)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 12; i++) {
    ctx.beginPath();
    ctx.arc(CX, CY, 190 + i * 12, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function drawWheel() {
  ctx.save();
  ctx.translate(CX, CY);
  /* outer rim */
  ctx.beginPath();
  ctx.arc(0, 0, WHEEL_R + 14, 0, Math.PI * 2);
  ctx.fillStyle = '#6b4a1a';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, 0, WHEEL_R + 8, 0, Math.PI * 2);
  ctx.fillStyle = '#c99a3e';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, 0, WHEEL_R + 3, 0, Math.PI * 2);
  ctx.fillStyle = '#f6e3b0';
  ctx.fill();
  /* segments */
  for (let i = 0; i < WHEEL.length; i++) {
    const n = WHEEL[i];
    const start = state.wheelAngle + i * SEG_ANGLE;
    const end = start + SEG_ANGLE;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, WHEEL_R, start, end);
    ctx.closePath();
    ctx.fillStyle = n === 0 ? '#1f6b3c' : isRed(n) ? '#c8402f' : '#22252c';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 240, 200, 0.65)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    /* number labels */
    const mid = start + SEG_ANGLE / 2;
    ctx.save();
    ctx.rotate(mid);
    ctx.translate(WHEEL_R - 16, 0);
    ctx.rotate(Math.PI / 2);
    ctx.fillStyle = '#fff8e8';
    ctx.font = '700 13px "Baloo 2", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(n), 0, 0);
    ctx.restore();
  }
  /* hub */
  ctx.beginPath();
  ctx.arc(0, 0, 46, 0, Math.PI * 2);
  ctx.fillStyle = '#f6e3b0';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, 0, 34, 0, Math.PI * 2);
  const hub = ctx.createRadialGradient(-8, -8, 4, 0, 0, 34);
  hub.addColorStop(0, '#8a5a28');
  hub.addColorStop(1, '#4a2a10');
  ctx.fillStyle = hub;
  ctx.fill();
  ctx.fillStyle = '#ffe9a8';
  ctx.font = '800 15px "Baloo 2", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(state.result == null ? 'ROULETTE' : String(state.result), 0, 0);
  ctx.restore();
  /* pointer */
  ctx.save();
  ctx.translate(CX, CY - WHEEL_R - 16);
  ctx.beginPath();
  ctx.moveTo(0, 14);
  ctx.lineTo(-10, -4);
  ctx.lineTo(10, -4);
  ctx.closePath();
  ctx.fillStyle = '#ffd166';
  ctx.fill();
  ctx.strokeStyle = '#8a5a10';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
  /* ball */
  const ba = state.ballAngle;
  const bx = CX + Math.cos(ba) * state.ballRadius;
  const by = CY + Math.sin(ba) * state.ballRadius;
  ctx.beginPath();
  ctx.arc(bx, by, 7, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = 'rgba(255,255,255,0.9)';
  ctx.shadowBlur = 14;
  ctx.fill();
  ctx.shadowBlur = 0;
}

function drawSide() {
  ctx.font = '800 20px "Baloo 2", system-ui, sans-serif';
  ctx.fillStyle = '#ffe9a8';
  ctx.textAlign = 'left';
  ctx.fillText('ROULETTE', 430, 54);
  ctx.font = '700 14px "Baloo 2", system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255, 233, 168, 0.8)';
  ctx.fillText('European wheel · 37 numbers', 430, 76);
  /* payouts */
  ctx.fillStyle = 'rgba(255, 240, 210, 0.92)';
  ctx.font = '700 15px "Baloo 2", system-ui, sans-serif';
  ctx.fillText('Outside bets pay 1:1', 430, 128);
  ctx.fillText('Single number pays 35:1', 430, 152);
  ctx.fillText('Red or black pays 1:1', 430, 176);
  /* history */
  ctx.fillStyle = 'rgba(255, 233, 168, 0.85)';
  ctx.font = '700 14px "Baloo 2", system-ui, sans-serif';
  ctx.fillText('Last spins', 430, 238);
  state.history.forEach(function (n, i) {
    const x = 436 + i * 30;
    ctx.beginPath();
    ctx.arc(x + 12, 272, 13, 0, Math.PI * 2);
    ctx.fillStyle = colorOf(n) === 'red' ? '#c8402f' : colorOf(n) === 'black' ? '#22252c' : '#1f6b3c';
    ctx.fill();
    ctx.fillStyle = '#fff8e8';
    ctx.font = '700 11px "Baloo 2", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(String(n), x + 12, 276);
  });
  /* stack of chips */
  ctx.textAlign = 'left';
  let chips = 0;
  for (const key of Object.keys(state.bets)) chips += state.bets[key];
  ctx.fillStyle = 'rgba(255, 240, 210, 0.92)';
  ctx.font = '700 15px "Baloo 2", system-ui, sans-serif';
  ctx.fillText('On the table: ' + chips + ' credits', 430, 336);
  ctx.font = '700 13px "Baloo 2", system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255, 233, 168, 0.65)';
  ctx.fillText('Good luck!', 430, 360);
}

function draw() {
  ctx.clearRect(0, 0, W, H);
  drawBackdrop();
  drawWheel();
  drawSide();
}

function loop(now) {
  if (!state) return;
  let dt = state.last ? (now - state.last) / 1000 : 0.016;
  state.last = now;
  dt = Math.min(0.05, Math.max(0, dt));
  update(dt);
  draw();
  rafId = requestAnimationFrame(loop);
}

initGameFrame({
  title: 'Roulette',
  emoji: '🎡',
  difficulties: [
    { value: 'easy', label: 'Easy · 500 credits' },
    { value: 'medium', label: 'Medium · 300 credits' },
    { value: 'hard', label: 'Hard · 150 credits' }
  ],
  defaultDifficulty: 'medium',
  onDifficulty: function (diff) { init(diff); },
  onRestart: function () { init(state ? state.diff : 'medium'); }
});

init('medium');
