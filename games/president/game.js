/* ============================================================
   President — a friendly card-shedding game against 3 bots.
   Rank order: 3 4 5 6 7 8 9 10 J Q K A 2
   ============================================================ */
(function () {
  'use strict';

  const BEST_KEY = 'best-president';
  const RANKS = ['3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A', '2'];
  const SUITS = [
    { sym: '♠', red: false },
    { sym: '♥', red: true },
    { sym: '♦', red: true },
    { sym: '♣', red: false }
  ];
  const PLAYERS = [
    { name: 'You', emoji: '🙂' },
    { name: 'Mia', emoji: '🦊' },
    { name: 'Leo', emoji: '🐸' },
    { name: 'Zoe', emoji: '🐼' }
  ];
  const DIFFS = {
    easy:   { delay: 950, mult: 1.0,  smart: 0.22 },
    medium: { delay: 720, mult: 1.15, smart: 0.62 },
    hard:   { delay: 520, mult: 1.3,  smart: 0.96 }
  };
  const PLACE_POINTS = [600, 350, 150, 50];

  const state = {
    status: 'idle',      // idle | playing | over
    difficulty: 'easy',
    cfg: DIFFS.easy,
    hands: [[], [], [], []],
    turn: 0,
    lastPlay: null,      // { rank, count, by }
    passes: 0,
    finishOrder: [],
    selected: [],        // card ids you picked
    score: 0,
    best: 0,
    log: [],
    aiTimer: null
  };

  const els = {
    opponents: document.getElementById('opponents'),
    turnLabel: document.getElementById('turn-label'),
    playedRow: document.getElementById('played-row'),
    log: document.getElementById('log'),
    hand: document.getElementById('hand'),
    playBtn: document.getElementById('play-btn'),
    passBtn: document.getElementById('pass-btn'),
    statScore: document.getElementById('stat-score'),
    statCards: document.getElementById('stat-cards'),
    statTrick: document.getElementById('stat-trick'),
    statBest: document.getElementById('stat-best'),
    tableArea: document.getElementById('table-area'),
    hint: document.getElementById('hint')
  };

  function readBest() {
    try { return Number(localStorage.getItem(BEST_KEY)) || 0; } catch (err) { return 0; }
  }
  function saveBest() {
    try { localStorage.setItem(BEST_KEY, String(Math.max(state.best, state.score))); } catch (err) { /* ignore */ }
  }

  /* ---------- deck & cards ---------- */
  function makeDeck() {
    const deck = [];
    for (let r = 0; r < RANKS.length; r++) {
      for (let s = 0; s < SUITS.length; s++) {
        deck.push({ id: 'c' + r + 's' + s, r: r, s: s });
      }
    }
    return deck;
  }

  function cardLabel(card) { return RANKS[card.r] + SUITS[card.s].sym; }

  function deal(deck) {
    const hands = [[], [], [], []];
    for (let i = 0; i < deck.length; i++) hands[i % 4].push(deck[i]);
    hands.forEach(function (hand) { sortHand(hand); });
    return hands;
  }

  function sortHand(hand) {
    hand.sort(function (a, b) {
      if (a.r !== b.r) return a.r - b.r;
      return a.s - b.s;
    });
  }

  /* ---------- turn logic ---------- */
  function canBeatRank(rank) {
    if (!state.lastPlay) return true;
    return rank > state.lastPlay.rank;
  }

  function rankGroup(hand, rank) {
    return hand.filter(function (card) { return card.r === rank; });
  }

  function activePlayers() {
    return state.hands.filter(function (hand) { return hand.length > 0; }).length;
  }

  function nextActive(from) {
    for (let step = 1; step <= 4; step++) {
      const i = (from + step) % 4;
      if (state.hands[i].length > 0) return i;
    }
    return -1;
  }

  function cardById(id) {
    const hand = state.hands[0] || [];
    for (let i = 0; i < hand.length; i++) if (hand[i].id === id) return hand[i];
    return null;
  }

  function selectionRank() {
    let rank = -1;
    for (let i = 0; i < state.selected.length; i++) {
      const card = cardById(state.selected[i]);
      if (!card) continue;
      if (rank === -1) rank = card.r;
      else if (card.r !== rank) return -2; // mixed ranks
    }
    return rank;
  }

  function validSelection() {
    if (state.status !== 'playing' || state.turn !== 0) return false;
    if (!state.selected.length) return false;
    const rank = selectionRank();
    if (rank < 0) return false;
    return canBeatRank(rank);
  }

  function log(text) {
    state.log.unshift(text);
    if (state.log.length > 4) state.log.length = 4;
  }

  function setStatusLine() {
    if (state.status === 'over') return;
    if (state.turn === 0) {
      els.turnLabel.textContent = state.lastPlay
        ? 'Your turn — beat a ' + RANKS[state.lastPlay.rank]
        : 'Your turn — play any cards';
    } else {
      els.turnLabel.textContent = PLAYERS[state.turn].name + ' is thinking…';
    }
  }

  function scheduleAi() {
    if (state.aiTimer) { clearTimeout(state.aiTimer); state.aiTimer = null; }
    if (state.status !== 'playing' || state.turn === 0) return;
    state.aiTimer = setTimeout(function () {
      state.aiTimer = null;
      botTurn();
    }, state.cfg.delay);
  }

  function advance() {
    if (state.status !== 'playing') return;
    if (state.hands[0].length === 0 && state.turn === 0) return;
    const next = nextActive(state.turn);
    if (next === -1) { finishGame(); return; }
    if (state.lastPlay && next === state.lastPlay.by) {
      state.lastPlay = null;
      state.passes = 0;
      log('New trick — ' + PLAYERS[next].name + ' leads');
    }
    state.turn = next;
    state.selected = [];
    render();
    setStatusLine();
    scheduleAi();
  }

  function selectCard(card) {
    if (state.status !== 'playing' || state.turn !== 0 || !card) return;
    const idx = state.selected.indexOf(card.id);
    if (idx >= 0) {
      state.selected.splice(idx, 1);
    } else {
      if (state.selected.length) {
        const first = cardById(state.selected[0]);
        if (first && first.r !== card.r) state.selected = [];
      }
      state.selected.push(card.id);
    }
    render();
  }

  function playCards(player, cards) {
    if (!cards.length || state.status !== 'playing') return false;
    const rank = cards[0].r;
    for (let i = 0; i < cards.length; i++) {
      if (cards[i].r !== rank) return false;
      const hand = state.hands[player];
      const pos = hand.indexOf(cards[i]);
      if (pos < 0) return false;
      hand.splice(pos, 1);
    }
    state.lastPlay = { rank: rank, count: cards.length, by: player };
    state.passes = 0;
    state.selected = [];
    log(PLAYERS[player].name + ' played ' + cards.length + '× ' + RANKS[rank]);
    if (state.hands[player].length === 0) {
      finishPlayer(player);
      return true;
    }
    state.turn = player;
    advance();
    return true;
  }

  function playSelected() {
    if (!validSelection()) return;
    const cards = state.selected.map(cardById).filter(Boolean);
    if (!cards.length) return;
    const rank = cards[0].r;
    if (!canBeatRank(rank)) return;
    playCards(0, cards);
  }

  function passTurn() {
    if (state.status !== 'playing' || state.turn !== 0) return;
    if (!state.lastPlay) {
      els.hint.textContent = 'You are leading — you must play something!';
      els.tableArea && els.tableArea.classList.add('shake');
      return;
    }
    state.selected = [];
    state.passes++;
    log('You passed');
    if (lastPlayOwnerActive() && state.passes >= activePlayers() - 1) {
      retSetTrick();
    } else {
      advance();
    }
    render();
  }

  function lastPlayOwnerActive() {
    return !!(state.lastPlay && state.hands[state.lastPlay.by].length > 0);
  }

  function retSetTrick() {
    const owner = state.lastPlay.by;
    state.lastPlay = null;
    state.passes = 0;
    state.turn = owner;
    log('Trick reset — ' + PLAYERS[owner].name + ' leads');
    render();
    setStatusLine();
    scheduleAi();
  }

  function finishPlayer(player) {
    if (state.finishOrder.indexOf(player) >= 0) return;
    state.finishOrder.push(player);
    const place = state.finishOrder.length;
    log(PLAYERS[player].name + ' finished #' + place + '!');
    if (player === 0) {
      state.score = Math.round(PLACE_POINTS[place - 1] * state.cfg.mult);
      state.best = Math.max(state.best, state.score);
      saveBest();
    }
    if (state.finishOrder.length >= 3) {
      const last = [0, 1, 2, 3].filter(function (i) { return state.finishOrder.indexOf(i) === -1; })[0];
      if (last !== undefined) state.finishOrder.push(last);
      finishGame();
      return;
    }
    state.turn = player;
    advance();
  }

  function finishGame() {
    if (state.status === 'over') return;
    state.status = 'over';
    if (state.aiTimer) { clearTimeout(state.aiTimer); state.aiTimer = null; }
    const place = state.finishOrder.indexOf(0) + 1;
    if (place > 0) {
      state.score = Math.round(PLACE_POINTS[place - 1] * state.cfg.mult);
      state.best = Math.max(state.best, state.score);
      saveBest();
    }
    let title = '😅 Last Place';
    if (place === 1) title = '🏆 You are President!';
    else if (place === 2) title = '🎉 Vice President!';
    else if (place === 3) title = '👍 Cabinet Member!';
    const words = place === 1 ? 'You shed every card first — the bots bow to you.' :
      place === 2 ? 'So close! One bot emptied its hand first.' :
      place === 3 ? 'Not last — a solid cabinet seat.' :
      'You held the big cards too long. Try again?';
    log('Game over — place #' + place);
    render();
    showModal(title, words + ' You scored ' + state.score + ' points.', 'Play Again');
    if (place <= 2) burstConfetti(60);
  }

  /* ---------- bots ---------- */
  function chooseBot(player) {
    const hand = state.hands[player];
    if (!hand.length) return { action: 'pass' };
    if (!state.lastPlay) {
      // Leading: prefer the lowest rank, sometimes shed a group.
      const ranks = uniqueRanks(hand);
      const rank = ranks[0];
      const cards = rankGroup(hand, rank);
      return { action: 'play', cards: state.cfg.smart > 0.5 ? cards : [cards[0]] };
    }
    const valid = [];
    for (let r = state.lastPlay.rank + 1; r < RANKS.length; r++) {
      const group = rankGroup(hand, r);
      if (group.length) valid.push({ rank: r, cards: group });
    }
    if (!valid.length) return { action: 'pass' };
    if (Math.random() > state.cfg.smart) {
      const pick = valid[Math.floor(Math.random() * valid.length)];
      return { action: 'play', cards: pick.cards };
    }
    const lowest = valid[0];
    let cards = lowest.cards;
    // Hard bots hold a lone 2 when a cheaper trick is available.
    if (lowest.rank === 12 && valid.length > 1) cards = valid[0].cards;
    // Shed groups when they are still the lowest valid rank.
    return { action: 'play', cards: cards };
  }

  function uniqueRanks(hand) {
    const ranks = [];
    for (let i = 0; i < hand.length; i++) if (ranks.indexOf(hand[i].r) === -1) ranks.push(hand[i].r);
    ranks.sort(function (a, b) { return a - b; });
    return ranks;
  }

  function botTurn() {
    if (state.status !== 'playing' || state.turn === 0) return;
    const player = state.turn;
    const move = chooseBot(player);
    if (move.action === 'play' && move.cards && move.cards.length) {
      playCards(player, move.cards);
    } else {
      state.passes++;
      log(PLAYERS[player].name + ' passed');
      if (lastPlayOwnerActive() && state.passes >= activePlayers() - 1) retSetTrick();
      else advance();
    }
  }

  /* ---------- render ---------- */
  function renderOpponents() {
    let html = '';
    for (let i = 1; i < 4; i++) {
      const done = state.hands[i].length === 0;
      const active = state.turn === i && state.status === 'playing';
      html += '<div class="opponent' + (active ? ' active' : '') + (done ? ' done' : '') + '">' +
        '<span class="oppo-emoji">' + PLAYERS[i].emoji + '</span>' +
        '<span>' + PLAYERS[i].name + '</span>' +
        '<span class="oppo-count">' + state.hands[i].length + ' cards</span></div>';
    }
    els.opponents.innerHTML = html;
  }

  function cardHtml(card, selectable, selected) {
    return '<button type="button" class="card ' + (SUITS[card.s].red ? 'red' : '') +
      (selectable ? ' selectable' : '') + (selected ? ' selected' : '') + '" data-id="' + card.id + '">' +
      '<span class="rank">' + RANKS[card.r] + '</span>' +
      '<span class="suit">' + SUITS[card.s].sym + '</span></button>';
  }

  function renderTable() {
    if (state.lastPlay) {
      const played = state.lastPlay;
      let html = '';
      for (let i = 0; i < played.count; i++) {
        html += '<span class="card ' + (SUITS[i % 4].red ? 'red' : '') + '"><span class="rank">' +
          RANKS[played.rank] + '</span><span class="suit">' + SUITS[i % 4].sym + '</span></span>';
      }
      els.playedRow.innerHTML = html;
      els.statTrick.textContent = RANKS[played.rank];
    } else {
      els.playedRow.innerHTML = '<span class="empty-tip">No cards on the table — play anything!</span>';
      els.statTrick.textContent = 'Any';
    }
    let logHtml = '';
    for (let i = 0; i < state.log.length; i++) logHtml += '<div>' + state.log[i] + '</div>';
    els.log.innerHTML = logHtml;
  }

  function renderHand() {
    let html = '';
    if (!state.hands[0].length) {
      html = '<span class="empty-hand">🎉 Hand empty!</span>';
    } else {
      for (let i = 0; i < state.hands[0].length; i++) {
        const card = state.hands[0][i];
        html += cardHtml(card, state.status === 'playing' && state.turn === 0, state.selected.indexOf(card.id) >= 0);
      }
    }
    els.hand.innerHTML = html;
  }

  function render() {
    renderOpponents();
    renderTable();
    renderHand();
    els.statScore.textContent = state.score;
    els.statCards.textContent = state.hands[0].length;
    els.statBest.textContent = state.best;
    els.playBtn.disabled = !validSelection();
    els.passBtn.disabled = !(state.status === 'playing' && state.turn === 0 && state.lastPlay);
  }

  /* ---------- setup ---------- */
  function newGame(difficulty) {
    if (state.aiTimer) { clearTimeout(state.aiTimer); state.aiTimer = null; }
    state.difficulty = difficulty || state.difficulty || 'easy';
    state.cfg = DIFFS[state.difficulty] || DIFFS.easy;
    const deck = shuffle(makeDeck());
    state.hands = deal(deck);
    state.status = 'playing';
    state.turn = 0;
    // The holder of 3♣ leads; if it is you, great.
    for (let p = 0; p < 4; p++) {
      for (let i = 0; i < state.hands[p].length; i++) {
        if (state.hands[p][i].r === 0 && state.hands[p][i].s === 3) state.turn = p;
      }
    }
    state.lastPlay = null;
    state.passes = 0;
    state.finishOrder = [];
    state.selected = [];
    state.score = 0;
    state.log = [];
    state.best = readBest();
    log('New game — ' + PLAYERS[state.turn].name + ' holds the 3♣ and leads');
    hideModal();
    render();
    setStatusLine();
    scheduleAi();
  }

  els.hand.addEventListener('click', function (event) {
    const btn = event.target.closest('.card');
    if (!btn) return;
    const card = cardById(btn.getAttribute('data-id'));
    if (card) selectCard(card);
  });

  els.playBtn.addEventListener('click', playSelected);
  els.passBtn.addEventListener('click', passTurn);

  document.addEventListener('keydown', function (event) {
    if (event.code === 'Space' && !els.playBtn.disabled) { event.preventDefault(); playSelected(); }
    if (event.key === 'Escape') { state.selected = []; render(); }
  });

  initGameFrame({
    title: 'President',
    emoji: '🃏',
    difficulties: [
      { value: 'easy', label: 'Easy' },
      { value: 'medium', label: 'Medium' },
      { value: 'hard', label: 'Hard' }
    ],
    defaultDifficulty: 'easy',
    onDifficulty: function (difficulty) { newGame(difficulty); },
    onRestart: function () { newGame(state.difficulty); }
  });

  newGame('easy');

  window.__pr = {
    state: state,
    RANKS: RANKS,
    PLACE_POINTS: PLACE_POINTS,
    makeDeck: makeDeck,
    deal: deal,
    canBeatRank: canBeatRank,
    selectCard: selectCard,
    playSelected: playSelected,
    playCards: playCards,
    passTurn: passTurn,
    chooseBot: chooseBot,
    botTurn: botTurn,
    finishGame: finishGame,
    newGame: newGame,
    DIFFS: DIFFS
  };
})();
