'use strict';

/* ============================================================
   Golf Solitaire — clear the fairway with one-rank moves
   ============================================================ */

const BEST_KEY = 'best-golf-solitaire';
const RANKS = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const SUITS = ['♠', '♥', '♦', '♣'];
const RED_SUITS = [1, 2];

const DIFFS = {
  easy:   { redeals: 3, label: 'Easy' },
  medium: { redeals: 2, label: 'Medium' },
  hard:   { redeals: 0, label: 'Hard' }
};

let state = null;

function byId(id) { return document.getElementById(id); }

function readBest() {
  const raw = localStorage.getItem(BEST_KEY);
  return raw === null ? 0 : Number(raw) || 0;
}

function saveBest() {
  if (state.best > readBest()) localStorage.setItem(BEST_KEY, String(state.best));
}

/* ---------- deck ---------- */

function makeDeck() {
  const deck = [];
  for (let s = 0; s < 4; s++) {
    for (let r = 1; r <= 13; r++) deck.push({ rank: r, suit: s });
  }
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = deck[i]; deck[i] = deck[j]; deck[j] = t;
  }
  return deck;
}

function isRed(card) { return RED_SUITS.indexOf(card.suit) !== -1; }

function canPlay(card) {
  if (!state || !card) return false;
  const top = state.waste[state.waste.length - 1];
  if (!top) return false;
  return Math.abs(card.rank - top.rank) === 1;
}

/* ---------- rendering ---------- */

function cardHTML(card, extraClass) {
  return '<div class="gs-card ' + (isRed(card) ? 'red' : '') + ' ' + (extraClass || '') + '">' +
    '<span class="gs-rank">' + RANKS[card.rank] + '</span>' +
    '<span class="gs-suit">' + SUITS[card.suit] + '</span></div>';
}

function render() {
  const board = byId('board');
  if (!board) return;
  board.innerHTML = '';

  const colsEl = document.createElement('div');
  colsEl.className = 'gs-columns';
  state.columns.forEach((col, i) => {
    const colEl = document.createElement('div');
    colEl.className = 'gs-col';
    col.forEach((card, ci) => {
      const holder = document.createElement('div');
      holder.className = 'gs-slot';
      holder.style.top = (ci * 30) + 'px';
      const isTop = ci === col.length - 1;
      holder.innerHTML = cardHTML(card, isTop && canPlay(card) ? 'playable' : (isTop ? 'blocked' : 'covered'));
      if (isTop) {
        holder.querySelector('.gs-card').addEventListener('click', () => playColumn(i));
      }
      colEl.appendChild(holder);
    });
    colsEl.appendChild(colEl);
  });
  board.appendChild(colsEl);

  // stock + waste row
  const row = document.createElement('div');
  row.className = 'gs-row';

  const stock = document.createElement('button');
  stock.className = 'gs-stock' + (state.stock.length ? '' : ' empty');
  stock.id = 'gs-stock';
  stock.innerHTML = '<span class="gs-stock-label">Deck</span><b>' + state.stock.length + '</b>' +
    (state.stock.length === 0 && state.redeals > 0 ? '<small>♻️ Re-deal</small>' : '');
  stock.addEventListener('click', drawCard);

  const pair = document.createElement('div');
  pair.className = 'gs-pair';
  pair.appendChild(stock);

  const waste = document.createElement('div');
  waste.className = 'gs-waste';
  const top = state.waste[state.waste.length - 1];
  waste.innerHTML = top ? cardHTML(top) : '<div class="gs-card blank">🃏</div>';
  pair.appendChild(waste);
  row.appendChild(pair);

  const info = document.createElement('div');
  info.className = 'gs-hint';
  info.textContent = top
    ? 'Play a card one rank above or below ' + RANKS[top.rank] + SUITS[top.suit]
    : 'Draw from the deck to start.';
  row.appendChild(info);

  board.appendChild(row);

  // keep revealed cards visible: the last column card sits at the bottom of each column
  updateStats();
}

function updateStats() {
  const scoreEl = byId('score');
  if (!scoreEl) return;
  const cleared = 35 - state.columns.reduce((n, col) => n + col.length, 0);
  scoreEl.textContent = String(state.score);
  byId('cleared').textContent = cleared + '/35';
  byId('redeals').textContent = String(state.redeals);
  byId('best').textContent = state.best > 0 || state.score > 0 ? String(Math.max(state.best, state.score)) : '—';
  const msg = byId('message');
  if (msg) msg.textContent = state.messageT > 0 ? state.message : 'Only the bottom card of each column can be played.';
}

function setMessage(text) {
  state.message = text;
  state.messageT = 2.4;
  const msg = byId('message');
  if (msg) msg.textContent = text;
}

/* ---------- actions ---------- */

function playColumn(index) {
  if (!state || state.phase !== 'playing') return;
  const col = state.columns[index];
  if (!col || !col.length) return;
  const card = col[col.length - 1];
  if (!canPlay(card)) {
    setMessage('Not next to the pile card — play one rank up or down.');
    const board = byId('board');
    const cards = board ? board.querySelectorAll('.gs-col') : [];
    if (cards[index]) cards[index].classList.add('gs-shake');
    setTimeout(() => { if (cards[index]) cards[index].classList.remove('gs-shake'); }, 400);
    return;
  }
  col.pop();
  state.waste.push(card);
  state.score += 10;
  state.cleared++;
  const playableCount = state.columns.filter(c => c.length && canPlay(c[c.length - 1])).length;
  setMessage(playableCount > 0
    ? 'Nice shot! +10'
    : (state.stock.length ? 'No moves — draw from the deck.' : 'No moves left!'));
  render();
  checkRoundEnd();
}

function drawCard() {
  if (!state || state.phase !== 'playing') return;
  if (state.stock.length === 0) {
    if (state.redeals > 0) {
      const top = state.waste.pop();
      const rest = state.waste.slice();
      state.stock = rest;
      for (let i = state.stock.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const t = state.stock[i]; state.stock[i] = state.stock[j]; state.stock[j] = t;
      }
      state.waste = top ? [top] : [];
      state.redeals--;
      state.message = 'Re-dealt! ' + state.redeals + ' re-deal' + (state.redeals === 1 ? '' : 's') + ' left.';
      state.messageT = 2.2;
      render();
      return;
    }
    if (noMovesLeft()) return endRound('Out of moves!', '😢 Out of Moves!');
    setMessage('Deck is empty. Play from the columns!');
    return;
  }
  const card = state.stock.pop();
  state.waste.push(card);
  render();
  if (!state.columns.some(c => c.length && canPlay(c[c.length - 1])) && state.stock.length === 0 && state.redeals === 0) {
    endRound('Out of moves!', '😢 Out of Moves!');
  }
}

function noMovesLeft() {
  return !state.columns.some(c => c.length && canPlay(c[c.length - 1])) && state.stock.length === 0;
}

function checkRoundEnd() {
  const left = state.columns.reduce((n, col) => n + col.length, 0);
  if (left === 0) {
    state.score += 100 + state.redeals * 50;
    state.best = Math.max(state.best, state.score);
    saveBest();
    state.phase = 'won';
    burstConfetti(70);
    updateStats();
    setMessage('🏌️ Hole in one! +' + (100 + state.redeals * 50) + ' bonus');
    setTimeout(() => {
      showModal('🏌️ Hole in One!',
        'You cleared the whole fairway with ' + state.redeals + ' re-deal(s) to spare! Score: ' + state.score + '. Best: ' + state.best + '.',
        'Play Again', () => init(state.diff));
    }, 420);
    return;
  }
  if (noMovesLeft() && state.redeals === 0) {
    endRound('Out of moves!', '😢 Out of Moves!');
  }
}

function endRound(message, title) {
  if (state.phase !== 'playing') return;
  state.phase = 'over';
  state.best = Math.max(state.best, state.score);
  saveBest();
  updateStats();
  setMessage(message);
  setTimeout(() => {
    showModal(title, 'Score: ' + state.score + '. Best: ' + state.best + '.', 'Try Again', () => init(state.diff));
  }, 380);
}

/* ---------- lifecycle ---------- */

function init(diff) {
  const cfg = DIFFS[diff] || DIFFS.medium;
  const deck = makeDeck();
  const columns = [];
  for (let i = 0; i < 7; i++) columns.push(deck.splice(0, 5).slice().reverse());
  state = {
    diff: Object.keys(DIFFS).includes(diff) ? diff : 'medium',
    cfg,
    phase: 'playing',
    score: 0,
    cleared: 0,
    redeals: cfg.redeals,
    best: readBest(),
    columns,
    stock: deck.slice(),
    waste: [],
    message: 'Draw a card to start the hole.',
    messageT: 2.8
  };
  render();
}

/* ---------- start ---------- */

initGameFrame({
  title: 'Golf Solitaire',
  emoji: '⛳',
  difficulties: [
    { value: 'easy', label: 'Easy' },
    { value: 'medium', label: 'Medium' },
    { value: 'hard', label: 'Hard' }
  ],
  defaultDifficulty: 'medium',
  onDifficulty: (value) => init(value),
  onRestart: () => init(state ? state.diff : 'medium')
});

init('medium');
