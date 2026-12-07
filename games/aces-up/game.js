'use strict';

/* Aces Up — a light solitaire game for Kids Game Land. */

const SUITS = [
  { sym: '♠', color: 'black' },
  { sym: '♥', color: 'red' },
  { sym: '♦', color: 'red' },
  { sym: '♣', color: 'black' }
];
const RANK_LABELS = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
const BEST_KEY = 'best-aces-up';
const DIFFS = {
  easy: { shuffles: 3, label: 'Easy' },
  medium: { shuffles: 1, label: 'Medium' },
  hard: { shuffles: 0, label: 'Hard' }
};

const state = {
  diff: 'medium',
  columns: [[], [], [], []],
  stock: [],
  discards: 0,
  shufflesLeft: 0,
  over: false,
  busy: false,
  selected: -1,
  wins: 0,
  streak: 0,
  best: 0,
  prevTops: [null, null, null, null],
  timers: []
};

function rankLabel(rank) {
  return RANK_LABELS[rank] || String(rank);
}

function cardLabel(card) {
  return rankLabel(card.rank) + SUITS[card.suit].sym;
}

function makeDeck() {
  const deck = [];
  for (let suit = 0; suit < 4; suit++) {
    for (let rank = 2; rank <= 14; rank++) deck.push({ rank, suit });
  }
  return deck;
}

function shuffleDeck(deck) {
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

function columnTop(col) {
  const cards = state.columns[col];
  return cards.length ? cards[cards.length - 1] : null;
}

/* A card may be discarded when another pile shows a higher card of the same suit. */
function canDiscard(col) {
  const card = columnTop(col);
  if (!card) return false;
  for (let other = 0; other < state.columns.length; other++) {
    if (other === col) continue;
    const top = columnTop(other);
    if (top && top.suit === card.suit && top.rank > card.rank) return true;
  }
  return false;
}

function discardableColumns() {
  const out = [];
  for (let col = 0; col < state.columns.length; col++) {
    if (canDiscard(col)) out.push(col);
  }
  return out;
}

function emptyColumns() {
  const out = [];
  for (let col = 0; col < state.columns.length; col++) {
    if (state.columns[col].length === 0) out.push(col);
  }
  return out;
}

function totalCards() {
  return state.columns.reduce((sum, cards) => sum + cards.length, 0) + state.stock.length;
}

function hasEmptyMove() {
  return emptyColumns().length > 0 && state.columns.some((cards) => cards.length > 0);
}

function updateStats() {
  const left = $('#cards-left');
  const stock = $('#stock-count');
  const best = $('#best');
  const badge = $('#stock-badge');
  const discarded = $('#discard-count');
  if (left) left.textContent = String(totalCards());
  if (stock) stock.textContent = String(state.stock.length);
  if (badge) badge.textContent = String(state.stock.length);
  if (discarded) discarded.textContent = String(state.discards);
  if (best) best.textContent = state.best ? String(state.best) : '—';
}

function setMessage(text) {
  const el = $('#message');
  if (el) el.textContent = text;
}

function renderCard(col, card, extraClass) {
  const suit = SUITS[card.suit];
  const el = document.createElement('button');
  el.type = 'button';
  el.className = 'au-card ' + (suit.color === 'red' ? 'red' : 'black') + (extraClass ? ' ' + extraClass : '');
  el.dataset.col = String(col);
  el.setAttribute('aria-label', cardLabel(card));

  const corner = document.createElement('span');
  corner.className = 'au-corner';
  corner.textContent = rankLabel(card.rank) + suit.sym;

  const pip = document.createElement('span');
  pip.className = 'au-pip';
  pip.textContent = suit.sym;

  el.appendChild(corner);
  el.appendChild(pip);
  return el;
}

function render() {
  const wrap = $('#columns');
  if (!wrap) return;
  wrap.innerHTML = '';
  const cols = state.columns.length;
  wrap.style.setProperty('--cols', String(cols));

  state.columns.forEach((cards, col) => {
    const colEl = document.createElement('div');
    colEl.className = 'au-column';
    colEl.dataset.col = String(col);

    if (!cards.length) {
      colEl.classList.add('is-empty');
      const slot = document.createElement('div');
      slot.className = 'au-empty';
      slot.textContent = 'empty';
      colEl.appendChild(slot);
    } else {
      const top = cards[cards.length - 1];
      const isNewTop = state.prevTops[col] !== cardLabel(top) || state.lastAction === 'deal';
      const cardEl = renderCard(col, top, isNewTop ? 'au-deal' : '');
      if (state.selected === col) cardEl.classList.add('au-selected');
      if (canDiscard(col) && !state.over) cardEl.classList.add('au-playable');
      colEl.appendChild(cardEl);

      if (cards.length > 1) {
        const badge = document.createElement('span');
        badge.className = 'au-stack-count';
        badge.textContent = '×' + cards.length;
        colEl.appendChild(badge);
      }
      state.prevTops[col] = cardLabel(top);
    }
    wrap.appendChild(colEl);
  });

  updateStats();
  state.lastAction = '';
}

function dealRound(initial) {
  const before = state.prevTops.slice();
  state.columns.forEach((cards, col) => {
    const card = state.stock.pop();
    if (card) {
      cards.push(card);
      state.prevTops[col] = null;
      if (initial) state.prevTops[col] = cardLabel(card);
    } else if (!initial) {
      state.prevTops[col] = cardLabel(cards[cards.length - 1] || { rank: 2, suit: 0 });
    }
  });
  state.prevTops = initial ? state.prevTops : before;
  state.lastAction = initial ? 'initial' : 'deal';
  render();
  checkEnd();
}

function discardCard(col) {
  if (state.busy || state.over || !canDiscard(col)) return;
  const card = columnTop(col);
  const cardEl = document.querySelector('.au-column[data-col="' + col + '"] .au-card');
  state.busy = true;
  state.selected = -1;
  setMessage(cardLabel(card) + ' goes to the discard pile!');
  if (cardEl) cardEl.classList.add('au-discard');

  const timer = setTimeout(() => {
    state.columns[col].pop();
    state.discards += 1;
    state.busy = false;
    state.prevTops[col] = columnTop(col) ? cardLabel(columnTop(col)) : null;
    render();
    if (canDiscard(col)) setMessage('Nice! Another card is ready to discard.');
    checkEnd();
  }, 280);
  state.timers.push(timer);
}

function moveToEmpty(from, to) {
  if (state.busy || state.over) return;
  const cards = state.columns[from];
  if (!cards.length) return;
  if (state.columns[to].length) return;
  const card = cards.pop();
  state.columns[to].push(card);
  state.selected = -1;
  state.prevTops[from] = columnTop(from) ? cardLabel(columnTop(from)) : null;
  state.prevTops[to] = cardLabel(card);
  setMessage(cardLabel(card) + ' moves to the empty pile.');
  render();
  checkEnd();
}

function handleColumnClick(col) {
  if (state.busy || state.over) return;
  if (!state.columns[col].length) {
    if (state.selected >= 0 && state.selected !== col) {
      moveToEmpty(state.selected, col);
    } else {
      setMessage('Pick a card from another pile, then tap this empty pile.');
    }
    return;
  }

  if (state.selected === col) {
    state.selected = -1;
    render();
    return;
  }

  if (canDiscard(col)) {
    state.selected = -1;
    discardCard(col);
    return;
  }

  if (emptyColumns().length) {
    state.selected = col;
    setMessage('Tap an empty pile to move ' + cardLabel(columnTop(col)) + ' there.');
    render();
    return;
  }

  setMessage('That card can’t be discarded — deal more cards or shuffle the stock.');
}

function hasAnyDiscard() {
  return discardableColumns().length > 0;
}

function onlyAcesLeft() {
  if (totalCards() !== 4) return false;
  const all = state.columns.flat().concat(state.stock);
  return all.every((card) => card && card.rank === 14);
}

function checkEnd() {
  if (onlyAcesLeft()) {
    finishGame(true);
    return;
  }
  if (state.stock.length === 0 && !hasAnyDiscard() && !hasEmptyMove()) {
    finishGame(false);
  }
}

function finishGame(won) {
  if (state.over) return;
  state.over = true;
  state.busy = false;
  state.selected = -1;

  if (won) {
    state.wins += 1;
    state.streak += 1;
    state.best = Math.max(state.best, state.streak);
    try { localStorage.setItem(BEST_KEY, String(state.best)); } catch (_) { /* ignore */ }
    updateStats();
    if (typeof burstConfetti === 'function') burstConfetti();
    if (typeof showModal === 'function') {
      showModal('👑 Aces Up!', 'You cleared every card except the four aces. Win streak: ' + state.streak + '.', 'Play again');
    }
  } else {
    state.streak = 0;
    updateStats();
    if (typeof showModal === 'function') {
      showModal('🃏 No moves left', 'The stock is empty and nothing can be discarded. Deal again!', 'Play again');
    }
  }
  setMessage(won ? 'You win! Only the aces remain.' : 'No moves left — try a new deal!');
}

function dealFromStock() {
  if (state.busy || state.over) return;
  if (state.stock.length < state.columns.length) {
    setMessage('The stock is empty — discard or shuffle to keep going.');
    return;
  }
  state.selected = -1;
  dealRound(false);
  if (emptyColumns().length) setMessage('Four new cards dealt. Tap any discardable card.');
}

function shuffleStock() {
  if (state.busy || state.over) return;
  if (state.stock.length < 2) {
    setMessage('Not enough cards left in the stock to shuffle.');
    return;
  }
  if (state.shufflesLeft <= 0) {
    setMessage('No shuffles left on this difficulty — win with what you have!');
    return;
  }
  state.shufflesLeft -= 1;
  shuffleDeck(state.stock);
  updateShuffleButton();
  setMessage('Stock shuffled! ' + state.shufflesLeft + ' shuffle' + (state.shufflesLeft === 1 ? '' : 's') + ' left.');
  checkEnd();
}

function updateShuffleButton() {
  const btn = $('#shuffle-btn');
  if (!btn) return;
  btn.disabled = state.shufflesLeft <= 0 || state.over;
  btn.textContent = state.shufflesLeft > 0
    ? '🔀 Shuffle stock (' + state.shufflesLeft + ')'
    : '🔀 No shuffles left';
}

function startGame(diff) {
  state.timers.forEach((timer) => clearTimeout(timer));
  state.timers = [];
  state.diff = DIFFS[diff] ? diff : 'medium';
  const cfg = DIFFS[state.diff];
  state.columns = [[], [], [], []];
  state.stock = shuffleDeck(makeDeck());
  state.discards = 0;
  state.shufflesLeft = cfg.shuffles;
  state.over = false;
  state.busy = false;
  state.selected = -1;
  state.streak = 0;
  state.prevTops = [null, null, null, null];
  state.lastAction = '';

  try {
    const saved = parseInt(localStorage.getItem(BEST_KEY) || '0', 10);
    state.best = Number.isFinite(saved) ? saved : 0;
  } catch (_) {
    state.best = 0;
  }

  for (let round = 0; round < 1; round++) {
    for (let col = 0; col < 4; col++) {
      const card = state.stock.pop();
      state.columns[col].push(card);
      state.prevTops[col] = cardLabel(card);
    }
  }
  state.lastAction = 'initial';

  updateShuffleButton();
  render();
  setMessage('Tap the stock to deal four cards. Discard a card when a higher card of the same suit is showing.');
}

function init(diff) {
  startGame(diff);
}

if (typeof initGameFrame === 'function') {
  initGameFrame({
    title: 'Aces Up',
    emoji: '🃏',
    difficulties: [
      { value: 'easy', label: 'Easy' },
      { value: 'medium', label: 'Medium' },
      { value: 'hard', label: 'Hard' }
    ],
    defaultDifficulty: 'medium',
    onDifficulty: (value) => init(value),
    onRestart: () => init(state.diff)
  });
}

(function boot() {
  const stock = document.getElementById('stock');
  if (stock) stock.addEventListener('click', dealFromStock);

  const shuffleBtn = document.getElementById('shuffle-btn');
  if (shuffleBtn) shuffleBtn.addEventListener('click', shuffleStock);

  const columns = document.getElementById('columns');
  if (columns) {
    columns.addEventListener('click', (event) => {
      const card = event.target.closest('.au-card');
      const colEl = event.target.closest('.au-column');
      const col = card ? Number(card.dataset.col) : (colEl ? Number(colEl.dataset.col) : -1);
      if (Number.isFinite(col) && col >= 0) handleColumnClick(col);
    });
  }

  init('medium');
})();
