'use strict';

// Tri-Peaks Solitaire — clear three card peaks by playing cards adjacent in rank.

var BEST_KEY = 'best-tri-peaks';
var SUITS = ['♠', '♥', '♦', '♣'];
var RED = [false, true, true, false];
var RANKS = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
var ROWS = [3, 6, 9, 10];
var ROW_GAP = 1.42;
var REDEALS = { easy: 3, medium: 2, hard: 1 };

var state = null;

function init(diff) {
  state = {
    diff: diff,
    redeals: REDEALS[diff] || 2,
    score: 0,
    best: Number(localStorage.getItem(BEST_KEY) || 0),
    status: 'playing',
    message: '',
    stock: [],
    waste: [],
    peaks: [],
    layout: []
  };
  buildLayout();
  deal();
  drawStock(true);
  setMessage('Play a card one rank above or below the pile! 🏔️');
  render();
  updateStats();
}

function buildLayout() {
  var board = document.getElementById('board');
  var width = board && board.clientWidth ? board.clientWidth : 760;
  var w = Math.max(34, Math.min(78, (width - 24) / 10.3));
  var h = w * 1.4;
  var totalW = width - 24;
  var centers = [0.167, 0.5, 0.833].map(function (f) { return 12 + totalW * f; });

  state.layout = [];
  var idx = 0;
  // Three pyramids: 1 + 2 + 3 cards each.
  for (var p = 0; p < 3; p++) {
    var c = centers[p];
    state.layout.push({ row: 0, x: c - w / 2, y: 0, w: w, h: h, idx: idx++ });
    state.layout.push({ row: 1, x: c - w, y: h * ROW_GAP * 0.55, w: w, h: h, idx: idx++ });
    state.layout.push({ row: 1, x: c, y: h * ROW_GAP * 0.55, w: w, h: h, idx: idx++ });
    state.layout.push({ row: 2, x: c - w * 1.5, y: h * ROW_GAP, w: w, h: h, idx: idx++ });
    state.layout.push({ row: 2, x: c - w * 0.5, y: h * ROW_GAP, w: w, h: h, idx: idx++ });
    state.layout.push({ row: 2, x: c + w * 0.5, y: h * ROW_GAP, w: w, h: h, idx: idx++ });
  }
  // Base row of ten cards.
  var baseY = h * (ROW_GAP + 0.42);
  var spacing = (totalW - w) / (ROWS[3] - 1);
  for (var i = 0; i < ROWS[3]; i++) {
    state.layout.push({ row: 3, x: 12 + i * spacing, y: baseY, w: w, h: h, idx: idx++ });
  }
  state.cardW = w;
  state.cardH = h;
  state.baseY = baseY;
  state.boardH = baseY + h * 2 + 30;
}

function shuffleDeck() {
  var deck = [];
  for (var s = 0; s < 4; s++) {
    for (var r = 1; r <= 13; r++) deck.push({ rank: r, suit: s });
  }
  for (var i = deck.length - 1; i > 0; i--) {
    var j = Math.floor(Math.random() * (i + 1));
    var t = deck[i]; deck[i] = deck[j]; deck[j] = t;
  }
  return deck;
}

function deal() {
  var deck = shuffleDeck();
  state.peaks = state.layout.map(function (pos) {
    return { pos: pos, card: deck.pop(), alive: true };
  });
  state.stock = deck;
  state.waste = [];
}

function drawStock(first) {
  if (state.status !== 'playing') return false;
  if (!state.stock.length) {
    if (state.redeals > 0) {
      var top = state.waste.pop();
      state.stock = state.waste;
      state.waste = top ? [top] : [];
      for (var i = state.stock.length - 1; i > 0; i--) {
        var j = Math.floor(Math.random() * (i + 1));
        var t = state.stock[i]; state.stock[i] = state.stock[j]; state.stock[j] = t;
      }
      state.redeals -= 1;
      setMessage('Re-deal! ' + state.redeals + ' left 🔄');
      render(); updateStats();
      return true;
    }
    if (!first) {
      setMessage('Out of cards — no re-deals left.');
      render();
      return false;
    }
  }
  if (state.stock.length) {
    state.waste.push(state.stock.pop());
    render();
    updateStats();
    return true;
  }
  return false;
}

function wasteTop() {
  return state.waste[state.waste.length - 1] || null;
}

function isCovered(peak) {
  if (peak.pos.row === 0) return false;
  var x = peak.pos.x;
  var w = peak.pos.w;
  for (var i = 0; i < state.peaks.length; i++) {
    var other = state.peaks[i];
    if (!other.alive || other.pos.row !== peak.pos.row - 1) continue;
    var overlap = Math.min(x + w, other.pos.x + w) - Math.max(x, other.pos.x);
    if (overlap > w * 0.28) return true;
  }
  return false;
}

function isPlayable(peak) {
  if (!peak.alive) return false;
  if (isCovered(peak)) return false;
  var top = wasteTop();
  if (!top) return true;
  return Math.abs(top.rank - peak.card.rank) === 1;
}

function playableCount() {
  var n = 0;
  for (var i = 0; i < state.peaks.length; i++) if (isPlayable(state.peaks[i])) n++;
  return n;
}

function playCard(index) {
  var peak = state.peaks[index];
  if (!peak || !peak.alive) return false;
  if (isCovered(peak)) {
    setMessage('That card is still covered! 🚫');
    shake(index);
    return false;
  }
  var top = wasteTop();
  if (top && Math.abs(top.rank - peak.card.rank) !== 1) {
    setMessage('Play one rank above or below ' + RANKS[top.rank] + '. 🚫');
    shake(index);
    return false;
  }
  peak.alive = false;
  state.waste.push(peak.card);
  state.score += 10;
  setMessage('Nice! +10 ✨');
  render();
  updateStats();
  if (state.peaks.every(function (p) { return !p.alive; })) win();
  else if (state.stock.length === 0 && playableCount() === 0) endOfCards();
  return true;
}

function shake(index) {
  var el = document.querySelector('[data-peak="' + index + '"]');
  if (!el) return;
  el.classList.remove('tp-shake');
  void el.offsetWidth;
  el.classList.add('tp-shake');
}

function endOfCards() {
  if (state.redeals > 0) { setMessage('No moves — draw a re-deal!', 2); return; }
  gameOver();
}

function win() {
  state.status = 'won';
  state.score += 50 + state.redeals * 40;
  updateStats();
  burstConfetti();
  showModal('🏔️ Peaks Cleared!', 'You cleared all three peaks with ' + state.score + ' points!', function () {
    init(state.diff);
  });
}

function gameOver() {
  state.status = 'over';
  updateStats();
  showModal('🏔️ No Moves Left', 'No playable cards and no re-deals. Score: ' + state.score + '.', function () {
    init(state.diff);
  });
}

function recordBest() {
  if (state.score > state.best) {
    state.best = state.score;
    localStorage.setItem(BEST_KEY, String(state.best));
  }
}

function setMessage(text) {
  state.message = text;
  var el = document.getElementById('message');
  if (el) el.textContent = text;
}

function updateStats() {
  recordBest();
  setText('score', state.score);
  setText('left', state.peaks.filter(function (p) { return p.alive; }).length);
  setText('redeals', state.redeals);
  setText('best', state.best || '—');
}

function setText(id, value) {
  var el = document.getElementById(id);
  if (el) el.textContent = String(value);
}

function cardLabel(card) {
  return RANKS[card.rank] + SUITS[card.suit];
}

function render() {
  var board = document.getElementById('board');
  if (!board) return;
  board.style.height = state.boardH + 'px';
  board.style.position = 'relative';
  var html = '';
  for (var i = 0; i < state.peaks.length; i++) {
    var p = state.peaks[i];
    if (!p.alive) continue;
    var playable = isPlayable(p) ? ' tp-playable' : '';
    var covered = isCovered(p) ? ' tp-covered' : '';
    var red = RED[p.card.suit] ? ' tp-red' : '';
    html += '<button class="tp-card' + playable + covered + red + '" data-peak="' + i + '"' +
      ' style="left:' + p.pos.x.toFixed(1) + 'px;top:' + p.pos.y.toFixed(1) + 'px;width:' + p.pos.w.toFixed(1) + 'px;height:' + p.pos.h.toFixed(1) + 'px"' +
      ' aria-label="' + cardLabel(p.card) + '">' +
      '<span class="tp-rank">' + RANKS[p.card.rank] + '</span>' +
      '<span class="tp-suit">' + SUITS[p.card.suit] + '</span></button>';
  }
  // Stock and waste row.
  var rowY = state.baseY + state.cardH + 14;
  var w = state.cardW;
  var h = state.cardH;
  state.stockY = rowY;
  var waste = wasteTop();
  html += '<div class="tp-pile" style="left:12px;top:' + rowY + 'px;width:' + w + 'px;height:' + h + 'px">' +
    (waste ? '<span class="tp-rank">' + RANKS[waste.rank] + '</span><span class="tp-suit">' + SUITS[waste.suit] + '</span>' : '') +
    '</div>';
  html += '<button class="tp-draw" id="draw-btn" style="left:' + (12 + w + 14) + 'px;top:' + rowY + 'px;height:' + h + 'px">' +
    '<span class="tp-stock-stack">' + (state.stock.length ? '🂠' : '📦') + '</span>' +
    '<span class="tp-draw-label">Draw (' + state.stock.length + ')</span></button>';
  board.innerHTML = html;
  var drawBtn = document.getElementById('draw-btn');
  if (drawBtn) drawBtn.addEventListener('click', function () { drawStock(false); });
  board.onclick = function (e) {
    var btn = e.target.closest ? e.target.closest('.tp-card') : null;
    if (btn) playCard(Number(btn.getAttribute('data-peak')));
  };
}

if (document.getElementById('game-title')) {
  initGameFrame({
    title: 'Tri-Peaks Solitaire',
    emoji: '🏔️',
    difficulties: ['Easy', 'Medium', 'Hard'],
    onRestart: function () { init(state ? state.diff : 'medium'); }
  });
  init('medium');
  window.addEventListener('resize', function () {
    if (!state) return;
    var diff = state.diff;
    if (state.status === 'playing') {
      buildLayout();
      state.peaks.forEach(function (p, i) { p.pos = state.layout[i]; });
      render();
    }
  });
}
