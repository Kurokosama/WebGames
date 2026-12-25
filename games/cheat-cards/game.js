'use strict';

let state = null;

/* ============================================================
   Cheat! — a kid-friendly "I Doubt It" bluffing game.
   26 cards (two suits), 13 each. Ranks are claimed in pairs
   (A, A, 2, 2, ... K, K); picking up the pile restarts at Aces.
   ============================================================ */

const BEST_KEY = 'best-cheat-cards';
const SUITS = ['♠', '♥'];
const SUIT_NAMES = ['spades', 'hearts'];
const RANK_NAMES = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const RANK_WORDS = ['Ace', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'Jack', 'Queen', 'King'];
const RANK_PLURALS = ['Aces', '2s', '3s', '4s', '5s', '6s', '7s', '8s', '9s', '10s', 'Jacks', 'Queens', 'Kings'];
const CLAIMS_PER_RANK = 2;
// With 13 cards out of 26, a hand holds neither copy of the claimed rank ~24% of the time.
const FORCED_BLUFF = 0.24;

// aiLieRate = the share of computer plays that are bluffs overall (so the
// computer is honest ~70% on Easy and ~40% on Hard). The chance to bluff
// while actually holding matching cards is derived from it (see aiBluffChance).
// Challenge chance on YOUR plays = chBase + chPile * pile size + chCount * cards claimed, capped.
const DIFFS = {
  easy:   { aiLieRate: 0.30, aiMaxHonest: 1, aiMaxBluff: 2, aiBold: 0.25, aiThinkMs: 1150, judgeMs: 780, chBase: 0.08, chPile: 0.010, chCount: 0.04, chCap: 0.35 },
  medium: { aiLieRate: 0.45, aiMaxHonest: 2, aiMaxBluff: 3, aiBold: 0.50, aiThinkMs: 950,  judgeMs: 640, chBase: 0.18, chPile: 0.020, chCount: 0.07, chCap: 0.60 },
  hard:   { aiLieRate: 0.60, aiMaxHonest: 3, aiMaxBluff: 3, aiBold: 0.75, aiThinkMs: 780,  judgeMs: 520, chBase: 0.30, chPile: 0.035, chCount: 0.10, chCap: 0.80 }
};

let timer = null;
let generation = 0;

// Every timer in this game goes through these helpers. clearTimers() bumps the
// generation, so a callback queued by an old run can never touch the new one.
function clearTimers() {
  generation++;
  if (timer !== null) { clearTimeout(timer); timer = null; }
}

function later(fn, ms) {
  if (timer !== null) clearTimeout(timer);
  const gen = generation;
  timer = setTimeout(() => {
    if (gen !== generation) return; // stale timeout: touch nothing
    timer = null;
    if (!state || state.over) return;
    fn();
  }, ms);
}

// ---------- best score (fewest turns to win), safe if storage is blocked ----------
function readBest() {
  try { const n = parseInt(localStorage.getItem(BEST_KEY), 10); return Number.isFinite(n) && n > 0 ? n : null; } catch (err) { return null; }
}
function saveBest(n) { try { localStorage.setItem(BEST_KEY, String(n)); } catch (err) { /* still playable */ } }

// ---------- tiny helpers ----------
function sortHand(hand) { hand.sort((a, b) => (a.rank - b.rank) || (a.suitIndex - b.suitIndex)); }
function cardLabel(card) { return RANK_NAMES[card.rank] + SUITS[card.suitIndex]; }
function claimText(count, rank) { return count + ' ' + (count === 1 ? RANK_WORDS[rank] : RANK_PLURALS[rank]); }
function claimPlural(rank) { return RANK_PLURALS[rank]; }
function randomInt(lo, hi) { return lo + Math.floor(Math.random() * (hi - lo + 1)); }
function aiBluffChance(cfg) { return Math.max(0, Math.min(0.95, (cfg.aiLieRate - FORCED_BLUFF) / (1 - FORCED_BLUFF))); }

function buildDeck() {
  const deck = [];
  for (let rank = 0; rank < 13; rank++) for (let suitIndex = 0; suitIndex < SUITS.length; suitIndex++) {
    deck.push({ id: 'c' + rank + '-' + suitIndex, rank, suitIndex, red: suitIndex === 1 });
  }
  return shuffle(deck);
}

// ---------- rendering ----------
function render() {
  const s = state;
  if (!s) return;
  $('#ai-count').textContent = String(s.theirs.length); $('#my-count').textContent = String(s.mine.length);
  $('#pile-count').textContent = String(s.pile.length); $('#rank').textContent = claimPlural(s.rank);
  $('#turns').textContent = String(s.turns); $('#best').textContent = s.best === null ? '—' : String(s.best);
  renderAiHand(); renderHand(); renderPile(); renderClaim(); renderButtons();
}

function renderAiHand() {
  const s = state, wrap = $('#ai-hand');
  wrap.innerHTML = '';
  s.theirs.forEach(() => {
    const el = document.createElement('div');
    el.className = 'card back'; el.setAttribute('aria-hidden', 'true'); wrap.appendChild(el);
  });
  if (s.theirs.length === 0) wrap.innerHTML = '<span class="empty-note">Computer is out of cards!</span>';
}

function renderHand() {
  const s = state, wrap = $('#hand');
  wrap.innerHTML = '';
  s.mine.forEach((card) => {
    const btn = document.createElement('button'), chosen = s.selected.indexOf(card.id) >= 0;
    btn.type = 'button';
    btn.className = 'card' + (card.red ? ' red' : '') + (chosen ? ' selected' : '');
    btn.setAttribute('data-id', card.id); btn.setAttribute('aria-pressed', chosen ? 'true' : 'false');
    btn.setAttribute('aria-label', RANK_WORDS[card.rank] + ' of ' + SUIT_NAMES[card.suitIndex] + (chosen ? ', selected' : ''));
    btn.innerHTML = '<span class="card-rank">' + RANK_NAMES[card.rank] + '</span><span class="card-suit">' + SUITS[card.suitIndex] + '</span>';
    btn.addEventListener('click', () => toggleCard(card.id)); wrap.appendChild(btn);
  });
  if (s.mine.length === 0) wrap.innerHTML = '<span class="empty-note">Your hand is empty — you did it! 🎉</span>';
}

function renderPile() {
  const s = state, wrap = $('#pile');
  wrap.innerHTML = '';
  if (s.pile.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'pile-empty'; empty.textContent = 'Pile is empty'; wrap.appendChild(empty);
    return;
  }
  const shown = s.pile.slice(-7);
  shown.forEach((card, i) => {
    const el = document.createElement('div');
    el.className = 'card back pile-card'; el.setAttribute('aria-hidden', 'true');
    el.style.transform = 'translate(-50%, -50%) rotate(' + ((i - (shown.length - 1) / 2) * 7).toFixed(1) + 'deg)';
    wrap.appendChild(el);
  });
  const badge = document.createElement('div');
  badge.className = 'pile-badge'; badge.textContent = String(s.pile.length); wrap.appendChild(badge);
}

function renderClaim() {
  const s = state, el = $('#claim');
  el.textContent = s.lastPlay
    ? (s.lastPlay.by === 'ai' ? '🤖 Computer claims ' : '🙋 You claim ') + claimText(s.lastPlay.cards.length, s.lastPlay.claimRank)
    : 'No cards on the table.';
  $('#message').textContent = s.message;
}

function renderButtons() {
  const s = state;
  const canPlay = !s.over && s.phase === 'player', playBtn = $('#play-btn'), n = s.selected.length;
  playBtn.disabled = !(canPlay && n >= 1 && n <= 3);
  playBtn.textContent = n === 0 ? 'Play cards' : 'Play ' + n + ' as ' + claimPlural(s.rank);
  const cheatBtn = $('#cheat-btn'), canCheat = !s.over && s.canChallenge && (s.phase === 'player' || s.phase === 'ai-out');
  cheatBtn.disabled = !canCheat; cheatBtn.classList.toggle('ready', canCheat);
  $('#letgo-btn').classList.toggle('hidden', s.phase !== 'ai-out');
}

// ---------- starting a round ----------
function init(diff) {
  clearTimers();
  hideModal();
  const key = DIFFS[diff] ? diff : 'easy', mine = [], theirs = [];
  buildDeck().forEach((card, i) => { (i % 2 === 0 ? mine : theirs).push(card); });
  sortHand(mine);
  state = { diff: key, cfg: DIFFS[key], mine, theirs, pile: [], rank: 0, claimsAtRank: 0,
    phase: 'player', canChallenge: false, lastAiPlay: null, lastPlay: null, pending: null,
    selected: [], turns: 0, pickups: 0, challenges: 0, caught: 0, best: readBest(), over: false, won: false,
    message: 'Your turn! Tap 1–3 cards, then play them face down as Aces.' };
  render();
}

// ---------- claim progression ----------
// Each rank is claimed twice (once by each player) before the next rank begins.
function noteClaim() {
  state.claimsAtRank++;
  if (state.claimsAtRank >= CLAIMS_PER_RANK) {
    state.rank = (state.rank + 1) % 13;
    state.claimsAtRank = 0;
  }
}
// Clearing the pile restarts the claiming at Aces.
function resetClaiming() {
  state.rank = 0;
  state.claimsAtRank = 0;
}

// ---------- player input ----------
function toggleCard(id) {
  const s = state;
  if (!s || s.over || s.phase !== 'player') return;
  const at = s.selected.indexOf(id);
  if (at >= 0) {
    s.selected.splice(at, 1);
  } else if (s.selected.length >= 3) {
    s.message = 'You can play up to 3 cards in one turn. Tap a gold card to put it back.';
  } else {
    s.selected.push(id);
  }
  render();
}

function selectedCards() {
  return state.selected.map((id) => state.mine.find((c) => c.id === id)).filter(Boolean);
}

function playerPlay() {
  const s = state;
  if (!s || s.over || s.phase !== 'player') return;
  const cards = selectedCards();
  if (cards.length < 1 || cards.length > 3) return;
  const claimRank = s.rank;
  const lie = cards.some((c) => c.rank !== claimRank);
  const ids = cards.map((c) => c.id);
  s.mine = s.mine.filter((c) => ids.indexOf(c.id) < 0);
  s.selected = [];
  s.pile = s.pile.concat(cards);
  s.lastPlay = { by: 'player', cards: cards.slice(), claimRank, lie };
  s.canChallenge = false; // the computer's earlier play can no longer be doubted
  s.lastAiPlay = null;
  noteClaim();
  s.turns++;
  s.pending = { cards: cards.slice(), claimRank, lie, empty: s.mine.length === 0 };
  s.phase = 'thinking';
  s.message = 'You play ' + claimText(cards.length, claimRank) + ' face down… What will the computer say?';
  render();
  later(aiJudge, s.cfg.judgeMs);
}

// ---------- the computer decides whether to doubt YOUR play ----------
function aiJudge() {
  const s = state;
  if (!s || s.over || s.phase !== 'thinking' || !s.pending) return;
  const p = s.pending;
  s.pending = null;
  const chance = Math.min(s.cfg.chCap, s.cfg.chBase + s.cfg.chPile * s.pile.length + s.cfg.chCount * p.cards.length);
  const doubt = Math.random() < chance;
  const played = p.cards.map(cardLabel).join(', ');
  if (doubt) {
    s.challenges++;
    if (p.lie) {
      const taken = s.pile.length;
      s.mine = s.mine.concat(s.pile);
      s.pile = [];
      sortHand(s.mine);
      s.lastPlay = null;
      s.pickups++;
      s.message = '🔔 CHEAT! The computer caught your bluff (' + played + ' is not ' + claimPlural(p.claimRank) + '). You pick up ' + taken + ' card' + (taken === 1 ? '' : 's') + '. Shake it off — you can still win!';
      beginAiTurn();
      return;
    }
    const taken = s.pile.length;
    s.theirs = s.theirs.concat(s.pile);
    s.pile = [];
    s.lastPlay = null;
    resetClaiming();
    if (p.empty) {
      winRound('🔔 The computer shouted CHEAT! … but you told the truth (' + played + ' really is ' + claimPlural(p.claimRank) + '). It picks up ' + taken + ' card' + (taken === 1 ? '' : 's') + ' and your hand is empty!');
      return;
    }
    s.message = '🔔 The computer shouts CHEAT! … but you told the truth (' + played + '). It picks up ' + taken + ' card' + (taken === 1 ? '' : 's') + '. Your turn again!';
    beginPlayerTurn();
    return;
  }
  if (p.empty) {
    winRound('🤫 The computer did not doubt your last play. You slipped your final ' + (p.cards.length === 1 ? 'card' : p.cards.length + ' cards') + ' onto the pile — and your hand is empty!');
    return;
  }
  beginAiTurn('The computer does not doubt you. It is thinking about its own play…');
}

// ---------- the computer's turn ----------
function beginAiTurn(msg) {
  const s = state;
  if (!s || s.over) return;
  if (s.pile.length === 0) resetClaiming();
  s.phase = 'thinking';
  s.canChallenge = false;
  s.lastAiPlay = null;
  s.selected = [];
  s.lastPlay = null;
  if (msg) s.message = msg;
  render();
  later(aiPlay, s.cfg.aiThinkMs);
}

function aiPlay() {
  const s = state;
  if (!s || s.over || s.phase !== 'thinking') return;
  if (s.pile.length === 0) resetClaiming();
  const claimRank = s.rank;
  const play = chooseAiPlay(claimRank);
  if (!play) return;
  const ids = play.cards.map((c) => c.id);
  s.theirs = s.theirs.filter((c) => ids.indexOf(c.id) < 0);
  s.pile = s.pile.concat(play.cards);
  s.lastAiPlay = { cards: play.cards.slice(), claimRank, lie: play.lie };
  s.lastPlay = { by: 'ai', cards: play.cards.slice(), claimRank, lie: play.lie };
  s.canChallenge = true;
  noteClaim();
  const desc = claimText(play.cards.length, claimRank);
  if (s.theirs.length === 0) {
    s.phase = 'ai-out';
    s.message = '😮 The computer plays its LAST cards, claiming ' + desc + '! Tap CHEAT! 🔔 if you think it is bluffing, or let it go.';
  } else {
    s.phase = 'player';
    s.message = '🤖 The computer claims ' + desc + ' and puts ' + (play.cards.length === 1 ? 'it' : 'them') + ' face down. Tap CHEAT! 🔔 to doubt it — or play your own cards.';
  }
  render();
}

function aiCount(max, cfg) {
  if (max <= 1) return 1;
  if (Math.random() < cfg.aiBold) return max;
  return randomInt(1, max);
}

function chooseAiPlay(cur) {
  const s = state, cfg = s.cfg, hand = s.theirs;
  if (hand.length === 0) return null;
  const real = shuffle(hand.filter((c) => c.rank === cur));
  const fakes = shuffle(hand.filter((c) => c.rank !== cur));
  // Holding matching cards: sometimes tell the truth, sometimes slip in fakes.
  const wantsBluff = real.length > 0 && fakes.length > 0 && Math.random() < aiBluffChance(cfg);
  if ((real.length === 0 || wantsBluff) && fakes.length > 0) {
    const max = Math.min(fakes.length, cfg.aiMaxBluff);
    return { cards: fakes.slice(0, aiCount(max, cfg)), lie: true };
  }
  if (real.length > 0) {
    const max = Math.min(real.length, cfg.aiMaxHonest);
    return { cards: real.slice(0, randomInt(1, max)), lie: false };
  }
  const card = hand[0];
  return { cards: [card], lie: card.rank !== cur };
}

// ---------- nobody doubts the computer ----------
function beginPlayerTurn() {
  const s = state;
  if (!s || s.over) return;
  s.phase = 'player';
  s.selected = [];
  render();
}

// ---------- YOU ring the bell ----------
function playerChallenge() {
  const s = state;
  if (!s || s.over || !s.canChallenge || !s.lastAiPlay) return;
  if (s.phase !== 'player' && s.phase !== 'ai-out') return;
  const info = s.lastAiPlay;
  const taken = s.pile.length;
  const played = info.cards.map(cardLabel).join(', ');
  s.canChallenge = false;
  s.lastAiPlay = null;
  s.lastPlay = null;
  s.challenges++;
  if (info.lie) {
    s.theirs = s.theirs.concat(s.pile);
    s.pile = [];
    s.caught++;
    resetClaiming();
    s.message = '🔔 CHEAT! You caught the computer bluffing — it played ' + played + ', not ' + claimPlural(info.claimRank) + '! It picks up ' + taken + ' card' + (taken === 1 ? '' : 's') + '. Your turn!';
    beginPlayerTurn();
    return;
  }
  // The computer was telling the truth, so YOU pick up the pile.
  s.mine = s.mine.concat(s.pile);
  s.pile = [];
  sortHand(s.mine);
  s.pickups++;
  resetClaiming();
  if (s.theirs.length === 0) {
    aiWins('🔔 You shouted CHEAT! … but the computer really did play ' + played + '. You pick up the pile, and the computer is out of cards!');
    return;
  }
  s.message = '🔔 Oops! The computer really did play ' + played + ' — a true ' + claimPlural(info.claimRank) + '! You pick up ' + taken + ' card' + (taken === 1 ? '' : 's') + '. No worries — you can still win!';
  s.phase = 'thinking';
  s.selected = [];
  render();
  later(aiPlay, s.cfg.aiThinkMs + 450);
}

function letGo() {
  const s = state;
  if (!s || s.over || s.phase !== 'ai-out') return;
  aiWins('🏳️ The computer played its last cards and you let them go — it is out of cards first!');
}

// ---------- endings ----------
function winRound(note) {
  const s = state;
  if (!s || s.over) return;
  s.over = true;
  s.won = true;
  s.phase = 'over';
  s.canChallenge = false;
  s.lastAiPlay = null;
  clearTimers();
  const record = s.best === null || s.turns < s.best;
  if (record) {
    s.best = s.turns;
    saveBest(s.best);
  }
  s.message = note;
  render();
  if (typeof burstConfetti === 'function') burstConfetti();
  showModal(
    '🏆 You Won!',
    note + ' You emptied your hand in ' + s.turns + ' turn' + (s.turns === 1 ? '' : 's') +
      ' with ' + s.pickups + ' pile pickup' + (s.pickups === 1 ? '' : 's') +
      '. ' + (record ? 'That is a brand-new best!' : 'Your best is ' + s.best + ' turns.'),
    'Play Again',
    () => init(s.diff)
  );
}

function aiWins(note) {
  const s = state;
  if (!s || s.over) return;
  s.over = true;
  s.won = false;
  s.phase = 'over';
  s.canChallenge = false;
  s.lastAiPlay = null;
  clearTimers();
  s.message = note;
  render();
  showModal(
    '😅 So Close!',
    note + ' You played ' + s.turns + ' turn' + (s.turns === 1 ? '' : 's') + ', rang the bell ' +
      s.challenges + ' time' + (s.challenges === 1 ? '' : 's') + ' and caught ' + s.caught +
      ' bluff' + (s.caught === 1 ? '' : 's') + '. One more go — you nearly had it!',
    'Play Again',
    () => init(s.diff)
  );
}

// ---------- wiring ----------
$('#play-btn').addEventListener('click', playerPlay);
$('#cheat-btn').addEventListener('click', playerChallenge);
$('#letgo-btn').addEventListener('click', letGo);

initGameFrame({
  title: 'Cheat!',
  emoji: '🤥',
  difficulties: [
    { value: 'easy', label: 'Easy' },
    { value: 'medium', label: 'Medium' },
    { value: 'hard', label: 'Hard' }
  ],
  defaultDifficulty: 'easy',
  onDifficulty: (d) => init(d),
  onRestart: () => init(state ? state.diff : 'easy')
});

init('easy');
