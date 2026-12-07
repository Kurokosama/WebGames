'use strict';

/* Uno — match colors, play action cards and shout UNO before the rival does. */

const COLORS = ['red', 'yellow', 'green', 'blue'];
const COLOR_INFO = {
  red: { name: 'Red', hex: '#e63946' },
  yellow: { name: 'Yellow', hex: '#ffd166' },
  green: { name: 'Green', hex: '#43aa8b' },
  blue: { name: 'Blue', hex: '#4a90c4' },
  wild: { name: 'Wild', hex: '#7b2cbf' }
};
const BEST_KEY = 'best-uno';
const DIFFS = {
  easy: { cpuDelay: 1150, smart: 0.25, label: 'Easy' },
  medium: { cpuDelay: 900, smart: 0.62, label: 'Medium' },
  hard: { cpuDelay: 720, smart: 0.9, label: 'Hard' }
};

let state = null;
let aiTimer = 0;
let unoTimer = 0;

function readBest() {
  const n = parseInt(localStorage.getItem(BEST_KEY) || '0', 10);
  return isNaN(n) ? 0 : n;
}

function saveBest(score) {
  const best = readBest();
  if (score > best) {
    localStorage.setItem(BEST_KEY, String(score));
    return score;
  }
  return best;
}

function el(id) { return document.getElementById(id); }

function shuffleDeck(deck) {
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = deck[i];
    deck[i] = deck[j];
    deck[j] = tmp;
  }
  return deck;
}

function makeDeck() {
  const deck = [];
  let id = 0;
  COLORS.forEach(function (color) {
    deck.push({ id: id++, color: color, kind: 'num', value: 0 });
    for (let v = 1; v <= 9; v++) {
      deck.push({ id: id++, color: color, kind: 'num', value: v });
      deck.push({ id: id++, color: color, kind: 'num', value: v });
    }
    ['skip', 'reverse', 'draw2'].forEach(function (kind) {
      deck.push({ id: id++, color: color, kind: kind });
      deck.push({ id: id++, color: color, kind: kind });
    });
  });
  for (let i = 0; i < 4; i++) {
    deck.push({ id: id++, color: 'wild', kind: 'wild' });
    deck.push({ id: id++, color: 'wild', kind: 'wild4' });
  }
  return deck;
}

function cardPoints(card) {
  if (card.kind === 'num') return card.value;
  if (card.kind === 'wild' || card.kind === 'wild4') return 50;
  return 20;
}

function handPoints(hand) {
  return hand.reduce(function (sum, card) { return sum + cardPoints(card); }, 0);
}

function cardLabel(card) {
  if (card.kind === 'num') return String(card.value);
  if (card.kind === 'skip') return '🚫';
  if (card.kind === 'reverse') return '🔄';
  if (card.kind === 'draw2') return '+2';
  if (card.kind === 'wild') return '🌈';
  return '+4 🌈';
}

function cardClass(card) {
  return 'uno-card card-' + (card.color === 'wild' ? 'wild' : card.color);
}

function topCard() {
  return state.discard[state.discard.length - 1];
}

function canPlay(card) {
  if (card.color === 'wild') return true;
  const top = topCard();
  if (!top) return true;
  if (card.color === state.color) return true;
  if (card.kind === top.kind && card.kind !== 'num') return true;
  return card.kind === 'num' && top.kind === 'num' && card.value === top.value;
}

function refillDeck() {
  if (state.deck.length > 0) return;
  const top = state.discard.pop();
  state.deck = shuffleDeck(state.discard.slice());
  state.discard = [top];
}

function drawCard() {
  refillDeck();
  return state.deck.pop() || null;
}

function drawFor(target, count) {
  const hand = target === 'player' ? state.player : state.cpu;
  for (let i = 0; i < count; i++) {
    const card = drawCard();
    if (card) hand.push(card);
  }
}

function setMessage(text) {
  const m = el('message');
  if (m) m.textContent = text;
}

function updateStats() {
  if (!state) return;
  if (el('cards')) el('cards').textContent = String(state.player.length);
  if (el('cpu-cards')) el('cpu-cards').textContent = String(state.cpu.length);
  if (el('score')) el('score').textContent = String(state.score);
  if (el('best')) el('best').textContent = state.best ? String(state.best) : '—';
  const hint = el('turn-hint');
  if (hint) hint.textContent = state.status !== 'playing' ? 'Round over' : state.pickingColor ? 'Pick a color!' : state.turn === 'player' ? 'Your turn' : 'Rival thinking…';
}

function buildPlayerHand() {
  const wrap = el('player-hand');
  if (!wrap) return;
  wrap.innerHTML = '';
  state.player.forEach(function (card, index) {
    const b = document.createElement('button');
    b.className = cardClass(card) + (state.turn === 'player' && state.status === 'playing' && !state.pickingColor && canPlay(card) ? ' playable' : ' dim');
    b.dataset.index = String(index);
    b.innerHTML = '<span class="uno-value">' + cardLabel(card) + '</span>';
    b.addEventListener('click', function () { playerPlay(index); });
    wrap.appendChild(b);
  });
}

function buildCpuHand() {
  const wrap = el('cpu-hand');
  if (!wrap) return;
  wrap.innerHTML = '';
  const count = state.cpu.length;
  for (let i = 0; i < count; i++) {
    const b = document.createElement('span');
    b.className = 'uno-card uno-back' + (state.cpu.length === 1 ? ' uno-danger' : '');
    if (i < 10) wrap.appendChild(b);
    else if (i === 10) {
      const more = document.createElement('span');
      more.className = 'uno-more';
      more.textContent = '+' + (count - 10);
      wrap.appendChild(more);
    }
  }
}

function buildDiscard() {
  const wrap = el('discard');
  if (!wrap) return;
  wrap.innerHTML = '';
  const top = topCard();
  const face = document.createElement('div');
  face.className = cardClass(top);
  face.innerHTML = '<span class="uno-value">' + cardLabel(top) + '</span>';
  wrap.appendChild(face);
  const pileLabel = document.querySelector('.uno-pile-label');
  if (pileLabel) pileLabel.textContent = state.color.toUpperCase() + ' · ' + state.deck.length + ' left';
}

function render() {
  if (!state) return;
  buildPlayerHand();
  buildCpuHand();
  buildDiscard();
  const picker = el('color-picker');
  if (picker) picker.classList.toggle('open', state.pickingColor);
  const unoBtn = el('uno-btn');
  if (unoBtn) unoBtn.classList.toggle('waiting', !!state.unoPending);
  const drawBtn = el('draw-btn');
  if (drawBtn) drawBtn.classList.toggle('disabled', state.turn !== 'player' || state.status !== 'playing');
  updateStats();
}

function startUnoTimer() {
  clearTimeout(unoTimer);
  state.unoPending = true;
  unoTimer = setTimeout(function () {
    if (!state || !state.unoPending) return;
    state.unoPending = false;
    state.player.push(drawCard(), drawCard());
    setMessage('😬 You forgot to shout UNO — draw two cards!');
    render();
  }, 2600);
}

function applyCard(who, card, chosenColor, gainedFrom) {
  const hand = who === 'player' ? state.player : state.cpu;
  const other = who === 'player' ? 'cpu' : 'player';
  const idx = hand.indexOf(card);
  if (idx !== -1) hand.splice(idx, 1);
  state.discard.push(card);
  if (card.color === 'wild') {
    state.color = chosenColor || COLORS[Math.floor(Math.random() * COLORS.length)];
  } else {
    state.color = card.color;
  }
  const isAction = card.kind !== 'num';
  let again = false;
  if (card.kind === 'skip' || card.kind === 'reverse') {
    again = true;
    setMessage(who === 'player' ? (card.kind === 'skip' ? '🚫 Rival is skipped — play again!' : '🔄 Reverse — you again!') : 'Rival reversed — you are skipped!');
  } else if (card.kind === 'draw2') {
    drawFor(other, 2);
    again = true;
    setMessage(who === 'player' ? '✌️ Rival draws two and is skipped — you again!' : '😖 You draw two and lose your turn!');
  } else if (card.kind === 'wild4') {
    drawFor(other, 4);
    again = true;
    setMessage(who === 'player' ? '🌈💥 Rival draws four — you again!' : '😱 You draw four — rival plays again!');
  } else if (who === 'player') {
    setMessage('Nice card — rival is thinking…');
  }

  if (hand.length === 0) {
    finishRound(who);
    return;
  }
  if (who === 'player' && hand.length === 1 && !isAction) {
    startUnoTimer();
    setMessage('Last card! Press the big UNO button!');
  } else if (who === 'player' && hand.length === 1) {
    startUnoTimer();
  }
  if (who === 'cpu' && hand.length === 1) {
    state.cpuUno = true;
    if (state.turn === 'player') setMessage('Rival shouts UNO! Their last card…');
  }
  if (again) {
    state.turn = who;
  } else {
    state.turn = other;
  }
  render();
  if (state.turn === 'cpu' && state.status === 'playing') {
    clearTimeout(aiTimer);
    aiTimer = setTimeout(function () { aiTimer = 0; cpuTurn(); }, state.cfg.cpuDelay);
  }
}

function playerPlay(index) {
  if (!state || state.status !== 'playing' || state.turn !== 'player' || state.pickingColor) return;
  const card = state.player[index];
  if (!card || !canPlay(card)) {
    setMessage('That card does not match the pile — try another.');
    return;
  }
  if (card.color === 'wild') {
    state.pickingColor = true;
    state.pendingWild = card;
    setMessage('You played a wild card — pick a new color!');
    render();
    return;
  }
  applyCard('player', card, null);
}

function chooseColor(color) {
  if (!state || !state.pickingColor) return;
  const card = state.pendingWild;
  state.pickingColor = false;
  state.pendingWild = null;
  if (!card) return;
  applyCard('player', card, color);
}

function playerDraw() {
  if (!state || state.status !== 'playing' || state.turn !== 'player' || state.pickingColor) return;
  const card = drawCard();
  if (!card) {
    setMessage('The pile is empty — turn passes.');
    state.turn = 'cpu';
    render();
    aiTimer = setTimeout(function () { aiTimer = 0; cpuTurn(); }, state.cfg.cpuDelay);
    return;
  }
  state.player.push(card);
  if (canPlay(card)) {
    setMessage('You drew a matching card — playing it for you!');
    render();
    setTimeout(function () {
      if (state && state.status === 'playing' && state.player.indexOf(card) !== -1) {
        playerPlay(state.player.indexOf(card));
      }
    }, 350);
  } else {
    setMessage('No match — rival draws a turn.');
    state.turn = 'cpu';
    render();
    aiTimer = setTimeout(function () { aiTimer = 0; cpuTurn(); }, state.cfg.cpuDelay);
  }
}

function cpuPlayable() {
  return state.cpu.filter(canPlay);
}

function chooseCpuCard(list) {
  // Prefer action cards, especially draw2/draw4 when the player is close to winning.
  const sorted = list.slice().sort(function (a, b) {
    const scoreA = (a.kind === 'skip' ? 2 : 0) + (a.kind === 'draw2' ? 3 : 0) + (a.kind === 'reverse' ? 1 : 0) + (a.kind === 'wild4' ? 4 : 0);
    const scoreB = (b.kind === 'skip' ? 2 : 0) + (b.kind === 'draw2' ? 3 : 0) + (b.kind === 'reverse' ? 1 : 0) + (b.kind === 'wild4' ? 4 : 0);
    return scoreB - scoreA;
  });
  if (Math.random() < state.cfg.smart) return sorted[0];
  return sorted[Math.floor(Math.random() * sorted.length)];
}

function pickCpuColor() {
  const counts = { red: 0, yellow: 0, green: 0, blue: 0 };
  state.cpu.forEach(function (card) {
    if (card.color !== 'wild') counts[card.color] = (counts[card.color] || 0) + 1;
  });
  let best = COLORS[0];
  COLORS.forEach(function (color) { if (counts[color] > counts[best]) best = color; });
  return best;
}

function cpuTurn() {
  if (!state || state.status !== 'playing' || state.turn !== 'cpu' || state.pickingColor) return;
  const playable = cpuPlayable();
  if (playable.length === 0) {
    const card = drawCard();
    if (card) {
      state.cpu.push(card);
      render();
      if (canPlay(card)) {
        setMessage('Rival draws a card… and plays it!');
        setTimeout(function () {
          if (state && state.status === 'playing') applyCard('cpu', card, card.color === 'wild' ? pickCpuColor() : null);
        }, 420);
        return;
      }
    }
    setMessage('Rival has no match — your turn!');
    state.turn = 'player';
    state.unoPending = state.unoPending;
    render();
    if (state.player.length === 1) setMessage('Your turn — and remember to shout UNO!');
    return;
  }
  const card = chooseCpuCard(playable);
  const color = card.color === 'wild' ? pickCpuColor() : null;
  setMessage('Rival plays ' + cardLabel(card) + '…');
  render();
  setTimeout(function () {
    if (state && state.status === 'playing') applyCard('cpu', card, color);
  }, 380);
}

function finishRound(who) {
  clearTimeout(aiTimer);
  clearTimeout(unoTimer);
  aiTimer = 0;
  state.unoPending = false;
  state.status = 'over';
  render();
  if (who === 'player') {
    const gained = handPoints(state.cpu);
    state.score += gained;
    state.best = saveBest(state.score);
    state.rounds = (state.rounds || 0) + 1;
    updateStats();
    if (window.burstConfetti) window.burstConfetti(70);
    setMessage('🎉 UNO! You win the round with ' + gained + ' points!');
    if (window.showModal) {
      window.showModal('🎉 UNO!', 'You scored ' + gained + ' points from the rival\'s hand. Total score: ' + state.score + ' · Best: ' + state.best + '.', 'Next Round', function () { startRound(); });
    }
  } else {
    setMessage('😅 The rival emptied their hand first!');
    if (window.showModal) {
      window.showModal('😅 Rival Wins!', 'The rival got rid of every card. Your score stays at ' + state.score + '.', 'Try Again', function () { startRound(); });
    }
    state.best = saveBest(state.score);
    updateStats();
  }
}

function startRound() {
  clearTimeout(aiTimer);
  clearTimeout(unoTimer);
  aiTimer = 0;
  state.deck = shuffleDeck(makeDeck());
  state.player = [];
  state.cpu = [];
  state.discard = [];
  state.pickingColor = false;
  state.pendingWild = null;
  state.unoPending = false;
  state.cpuUno = false;
  state.status = 'playing';
  state.turn = 'player';
  for (let i = 0; i < 7; i++) {
    const p = state.deck.pop();
    if (p) state.player.push(p);
    const c = state.deck.pop();
    if (c) state.cpu.push(c);
  }
  let top = null;
  while (state.deck.length) {
    const card = state.deck.pop();
    if (card.kind === 'num') { top = card; break; }
    state.deck.unshift(card);
  }
  if (!top) top = state.deck.pop();
  state.discard.push(top);
  state.color = top.color === 'wild' ? COLORS[Math.floor(Math.random() * COLORS.length)] : top.color;
  setMessage('Your turn — match the color or number on the pile!');
  render();
}

function init(diff) {
  clearTimeout(aiTimer);
  clearTimeout(unoTimer);
  const cfg = DIFFS[diff] || DIFFS.medium;
  const best = saveBest(readBest());
  state = {
    diff: diff in DIFFS ? diff : 'medium',
    cfg: cfg,
    deck: [],
    discard: [],
    player: [],
    cpu: [],
    color: 'red',
    turn: 'player',
    status: 'playing',
    score: 0,
    best: best,
    rounds: 0,
    pickingColor: false,
    pendingWild: null,
    unoPending: false,
    cpuUno: false
  };
  const picker = el('color-picker');
  if (picker) {
    picker.querySelectorAll('button').forEach(function (b) {
      if (!b._bound) {
        b._bound = true;
        b.addEventListener('click', function () { chooseColor(b.dataset.color); });
      }
    });
  }
  const drawBtn = el('draw-btn');
  if (drawBtn && !drawBtn._bound) {
    drawBtn._bound = true;
    drawBtn.addEventListener('click', playerDraw);
  }
  const unoBtn = el('uno-btn');
  if (unoBtn && !unoBtn._bound) {
    unoBtn._bound = true;
    unoBtn.addEventListener('click', function () {
      if (!state) return;
      if (state.unoPending) {
        clearTimeout(unoTimer);
        state.unoPending = false;
        setMessage('UNO! 🎉');
        render();
      } else {
        setMessage('Shout UNO when you have one card left!');
      }
    });
  }
  startRound();
}

initGameFrame({
  title: 'Uno',
  emoji: '🃏',
  difficulties: [
    { value: 'easy', label: 'Easy' },
    { value: 'medium', label: 'Medium' },
    { value: 'hard', label: 'Hard' }
  ],
  defaultDifficulty: 'medium',
  onDifficulty: function (diff) { init(diff); },
  onRestart: function () { init(state ? state.diff : 'medium'); }
});

init('medium');
