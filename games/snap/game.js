'use strict';

/* Snap! — flip cards, spot matching ranks and slam the snap button first. */

const BEST_KEY = 'best-snap';
const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
const SUITS = ['♠', '♥', '♦', '♣'];

const DIFFS = {
  easy:   { reaction: 1000, cpuFlip: 1250 },
  medium: { reaction: 720,  cpuFlip: 980 },
  hard:   { reaction: 460,  cpuFlip: 760 }
};

let state = null;

function readBest() {
  try { const raw = localStorage.getItem(BEST_KEY); return raw ? Number(raw) || 0 : 0; } catch (e) { return 0; }
}
function saveBest(val) {
  try { localStorage.setItem(BEST_KEY, String(val)); } catch (e) { /* ignore */ }
}

function setMessage(text, life) {
  state.message = text || '';
  state.messageT = life === undefined ? 1.6 : life;
  const el = document.getElementById('message');
  if (el) el.textContent = state.message;
}

function isRed(suit) { return suit === '♥' || suit === '♦'; }

function makeDeck() {
  const deck = [];
  for (const rank of RANKS) for (const suit of SUITS) deck.push({ rank: rank, suit: suit });
  return shuffle(deck);
}

function paintPile() {
  const pileEl = document.getElementById('pile');
  if (!pileEl) return;
  pileEl.innerHTML = '';
  const visible = state.pile.slice(-4);
  for (let i = 0; i < visible.length; i++) {
    const card = visible[i];
    const el = document.createElement('div');
    el.className = 'snap-card' + (isRed(card.suit) ? ' red' : '') + (i === visible.length - 1 ? ' top' : '');
    el.innerHTML = '<span class="rank">' + card.rank + '</span><span class="suit">' + card.suit + '</span>';
    pileEl.appendChild(el);
  }
  const statusEl = document.getElementById('pile-status');
  if (statusEl) {
    if (!state.pile.length) statusEl.textContent = 'Flip a card to start';
    else if (matchNow()) statusEl.textContent = '⚡ Match! Snap it!';
    else statusEl.textContent = 'Top card: ' + state.pile[state.pile.length - 1].rank;
  }
  const leftEl = document.getElementById('player-left');
  const cpuLeftEl = document.getElementById('cpu-left');
  if (leftEl) leftEl.textContent = String(state.player.length);
  if (cpuLeftEl) cpuLeftEl.textContent = String(state.cpu.length);
  updateStats();
}

function updateStats() {
  const pEl = document.getElementById('player-score');
  const cEl = document.getElementById('cpu-score');
  const bestEl = document.getElementById('best');
  if (pEl) pEl.textContent = String(state.scores.player);
  if (cEl) cEl.textContent = String(state.scores.cpu);
  if (bestEl) bestEl.textContent = state.best ? String(state.best) : '—';
}

function matchNow() {
  if (state.pile.length < 2) return false;
  const a = state.pile[state.pile.length - 1];
  const b = state.pile[state.pile.length - 2];
  return a.rank === b.rank;
}

function flipCard(side) {
  if (!state || state.status !== 'playing') return false;
  if (side === 'player' && state.turn !== 'player') return false;
  if (side === 'cpu' && state.turn !== 'cpu') return false;
  const deck = side === 'player' ? state.player : state.cpu;
  if (!deck.length) {
    if (!state.player.length && !state.cpu.length) endRound();
    return false;
  }
  const card = deck.pop();
  state.pile.push(card);
  state.turn = side === 'player' ? 'cpu' : 'player';
  state.lastSide = side;
  paintPile();

  if (matchNow()) openSnapWindow();
  else closeSnapWindow(true);

  if (state.status === 'playing') {
    if (state.turn === 'cpu') state.cpuTimer = setTimeout(cpuTurn, state.cfg.cpuFlip);
    maybeEnd();
  }
  return true;
}

function openSnapWindow() {
  if (state.cpuSnapTimer) clearTimeout(state.cpuSnapTimer);
  state.snapOpen = true;
  state.cpuSnapTimer = setTimeout(cpuSnap, state.cfg.reaction);
  if (state.windowTimer) clearTimeout(state.windowTimer);
  state.windowTimer = setTimeout(function () {
    if (!state.snapOpen) return;
    state.snapOpen = false;
    setMessage('Too slow — the pile stays.', 1.4);
    paintPile();
  }, 2200);
  const btn = document.getElementById('snap-btn');
  if (btn) btn.classList.add('hot');
}

function closeSnapWindow(silent) {
  state.snapOpen = false;
  if (state.windowTimer) { clearTimeout(state.windowTimer); state.windowTimer = null; }
  if (state.cpuSnapTimer) { clearTimeout(state.cpuSnapTimer); state.cpuSnapTimer = null; }
  const btn = document.getElementById('snap-btn');
  if (btn) btn.classList.remove('hot');
  if (!silent) paintPile();
}

function claimPile(who) {
  const points = state.pile.length;
  state.scores[who] += points;
  state.pile = [];
  state.winner = who;
  const label = who === 'player' ? 'You' : 'Rival';
  setMessage(label + ' shouted SNAP and took ' + points + ' card' + (points === 1 ? '' : 's') + '!', 1.6);
  burstConfetti && burstConfetti(who === 'player' ? 20 : 8);
  closeSnapWindow(true);
  paintPile();
  maybeEnd();
}

function snap(who) {
  if (!state || state.status !== 'playing') return false;
  if (state.snapOpen && matchNow()) {
    state.snapOpen = false;
    claimPile(who);
    return true;
  }
  // Wrong snap: the pile goes to the rival.
  if (state.pile.length) {
    claimPile(who === 'player' ? 'cpu' : 'player');
    state.scores[who === 'player' ? 'cpu' : 'player'] -= 0;
    setMessage('Wrong shout! The pile goes to the ' + (who === 'player' ? 'rival' : 'player') + '.', 1.7);
  }
  return false;
}

function cpuTurn() {
  if (!state || state.status !== 'playing') return;
  if (state.turn !== 'cpu') return;
  flipCard('cpu');
}

function cpuSnap() {
  if (!state || state.status !== 'playing' || !state.snapOpen) return;
  if (!matchNow()) return;
  snap('cpu');
}

function maybeEnd() {
  if (state.status !== 'playing') return;
  if (!state.player.length && !state.cpu.length && !state.snapOpen) {
    endRound();
  }
}

function endRound() {
  if (state.status !== 'playing') return;
  state.status = 'over';
  clearTimeout(state.cpuTimer);
  clearTimeout(state.windowTimer);
  if (state.pile.length) {
    // Nobody claimed the last pile: discard it.
    state.pile = [];
  }
  paintPile();
  const player = state.scores.player;
  const cpu = state.scores.cpu;
  if (player > state.best) { state.best = player; saveBest(player); }
  updateStats();
  burstConfetti && burstConfetti(30);
  const title = player > cpu ? '🎉 You Win!' : player === cpu ? '🤝 A Draw!' : '😅 Rival Wins!';
  setTimeout(function () {
    if (typeof showModal === 'function') {
      showModal(title, 'Your pile: ' + player + ' cards. Rival pile: ' + cpu + '. Best: ' + state.best + '.', 'Play Again', function () { init(state.diff); });
    }
  }, 700);
}

function init(diff) {
  const cfg = DIFFS[diff] || DIFFS.medium;
  if (state) {
    clearTimeout(state.cpuTimer);
    clearTimeout(state.windowTimer);
    clearTimeout(state.cpuSnapTimer);
  }
  const deck = makeDeck();
  state = {
    diff: diff || 'medium',
    cfg: cfg,
    status: 'playing',
    player: deck.slice(0, 26),
    cpu: deck.slice(26),
    pile: [],
    scores: { player: 0, cpu: 0 },
    turn: 'player',
    snapOpen: false,
    best: readBest(),
    message: 'Your turn — flip a card!',
    messageT: 2.2,
    cpuTimer: null,
    windowTimer: null,
    cpuSnapTimer: null,
    winner: null,
    lastSide: null
  };
  paintPile();
  setMessage('Your turn — flip a card!', 2.2);
}

function flipPlayer() {
  if (!state || state.status !== 'playing') return;
  if (state.turn !== 'player') {
    setMessage('Wait for your turn…', 0.9);
    return;
  }
  flipCard('player');
}

function onKeyDown(e) {
  if (!state) return;
  if (e.key === ' ' || e.key === 'ArrowDown') { flipPlayer(); e.preventDefault && e.preventDefault(); }
  if (e.key === 'Enter') { snap('player'); e.preventDefault && e.preventDefault(); }
}

function bindButtons() {
  const flip = document.getElementById('flip-btn');
  const shout = document.getElementById('snap-btn');
  if (flip) flip.addEventListener('click', flipPlayer);
  if (shout) shout.addEventListener('click', function () { snap('player'); });
}

if (typeof window !== 'undefined' && window.addEventListener) {
  window.addEventListener('keydown', onKeyDown);
}

initGameFrame({
  title: 'Snap!',
  emoji: '🃏',
  difficulties: [
    { value: 'easy', label: 'Easy' },
    { value: 'medium', label: 'Medium' },
    { value: 'hard', label: 'Hard' }
  ],
  defaultDifficulty: 'medium',
  onDifficulty: init,
  onRestart: function () { init(state ? state.diff : 'medium'); }
});

bindButtons();
init('medium');
