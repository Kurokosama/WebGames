'use strict';

var BEST_KEY = 'best-hearts';
var SUITS = ['♠', '♥', '♦', '♣'];
var RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
var VALUES = { '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7, '8': 8, '9': 9, '10': 10, 'J': 11, 'Q': 12, 'K': 13, 'A': 14 };
var NAMES = ['You', 'Lea', 'Max', 'Zoe'];

var boardEl = document.getElementById('board');
var state = null;

function readBest() { try { var v = parseInt(localStorage.getItem(BEST_KEY), 10); return isFinite(v) ? v : 0; } catch (e) { return 0; } }
function setMessage(t) { var m = document.getElementById('message'); if (m) m.textContent = t; }
function isRed(s) { return s === '♥' || s === '♦'; }
function updateStats() {
  var map = { moves: state.tricksPlayed, best: state.best || readBest(), status: 'Trick ' + (state.tricksPlayed + 1) };
  for (var k in map) { var el = document.getElementById(k); if (el) el.textContent = k === 'best' && !map[k] ? '—' : String(map[k]); }
}
function el(tag, cls, text) {
  var n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}

function makeDeck() {
  var deck = [];
  SUITS.forEach(function (s) { RANKS.forEach(function (r) { deck.push({ suit: s, rank: r, v: VALUES[r] }); }); });
  for (var i = deck.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = deck[i]; deck[i] = deck[j]; deck[j] = t; }
  return deck;
}

function init(diff) {
  var deck = makeDeck();
  state = {
    diff: diff || 'medium', hands: [[], [], [], []], trick: [], leader: 0, current: 0,
    heartsBroken: false, tricksPlayed: 0, scores: [0, 0, 0, 0], best: readBest(),
    status: 'playing', statusText: 'Trick 1', msg: ''
  };
  for (var i = 0; i < 52; i++) state.hands[i % 4].push(deck[i]);
  state.hands.forEach(function (h) { h.sort(function (a, b) { return a.suit.localeCompare(b.suit) || a.v - b.v; }); });
  state.current = findStarter();
  render();
  updateStats();
  setMessage(state.current === 0 ? 'You lead the first trick.' : NAMES[state.current] + ' leads. Watch the Q♠!');
}

function findStarter() {
  for (var p = 0; p < 4; p++) for (var i = 0; i < state.hands[p].length; i++) if (state.hands[p][i].suit === '♣' && state.hands[p][i].rank === '2') return p;
  return 0;
}

function legalCards(player) {
  var hand = state.hands[player];
  if (state.trick.length) {
    var lead = state.trick[0].card.suit;
    var follow = hand.filter(function (c) { return c.suit === lead; });
    return follow.length ? follow : hand.slice();
  }
  var nonHearts = hand.filter(function (c) { return c.suit !== '♥'; });
  if (state.heartsBroken || !nonHearts.length) return hand.slice();
  return nonHearts;
}

function playCard(player, card) {
  var hand = state.hands[player];
  var legal = legalCards(player);
  if (!legal.some(function (c) { return c.suit === card.suit && c.rank === card.rank; })) {
    setMessage('You must follow suit or follow the heart rule.');
    return;
  }
  hand.splice(hand.indexOf(card), 1);
  if (card.suit === '♥') state.heartsBroken = true;
  state.trick.push({ player: player, card: card });
  if (state.trick.length === 4) {
    setTimeout(resolveTrick, 520);
    state.current = -1;
  } else {
    state.current = (state.current + 1) % 4;
    maybeAi();
  }
  render();
}

function resolveTrick() {
  var lead = state.trick[0].card.suit;
  var winner = state.trick[0].player, best = state.trick[0].card.v;
  state.trick.forEach(function (t) {
    if (t.card.suit === lead && t.card.v > best) { best = t.card.v; winner = t.player; }
  });
  state.leader = winner;
  state.tricksPlayed += 1;
  var msg = '';
  state.trick.forEach(function (t) {
    if (t.card.suit === '♥') state.scores[t.player] += 1;
    if (t.card.suit === '♠' && t.card.rank === 'Q') { state.scores[t.player] += 13; msg = '💀 ' + NAMES[t.player] + ' caught the Queen of Spades!'; }
  });
  state.trick = [];
  if (state.tricksPlayed >= 13) { endRound(); return; }
  state.current = winner;
  setMessage(msg || (winner === 0 ? 'You take the trick — lead again.' : NAMES[winner] + ' takes the trick.'));
  render();
  updateStats();
  maybeAi();
}

function maybeAi() {
  if (state.status !== 'playing' || state.current <= 0) return;
  setTimeout(function () {
    if (state.status !== 'playing' || state.current <= 0) return;
    var card = chooseAiCard(state.current);
    if (!card) return;
    playCard(state.current, card);
  }, 560);
}

function chooseAiCard(player) {
  var legal = legalCards(player);
  if (!legal.length) return null;
  if (!state.trick.length) {
    var safe = legal.filter(function (c) { return c.suit !== '♥' && !(c.suit === '♠' && c.rank === 'Q'); });
    var pool = safe.length ? safe : legal;
    pool.sort(function (a, b) { return a.v - b.v; });
    return pool[0];
  }
  var lead = state.trick[0].card.suit;
  var winning = state.trick.reduce(function (m, t) { return t.card.suit === lead && t.card.v > (m && m.card.v || 0) ? t : m; }, null);
  var mustBeat = winning && winning.card.v;
  var spades = legal.filter(function (c) { return c.suit === '♠'; });
  if (lead !== '♠' && spades.length && !legal.some(function (c) { return c.suit === lead; })) {
    var qs = spades.filter(function (c) { return c.rank === 'Q'; });
    if (qs.length) return qs[0];
    spades.sort(function (a, b) { return a.v - b.v; });
    return spades[0];
  }
  var followers = legal.filter(function (c) { return c.suit === lead; });
  if (followers.length) {
    var lower = followers.filter(function (c) { return c.v < mustBeat; });
    if (lower.length) { lower.sort(function (a, b) { return b.v - a.v; }); return lower[0]; }
    followers.sort(function (a, b) { return a.v - b.v; });
    return followers[0];
  }
  var nonHearts = legal.filter(function (c) { return c.suit !== '♥'; });
  nonHearts.sort(function (a, b) { return b.v - a.v; });
  return nonHearts[0] || legal[0];
}

function endRound() {
  state.status = 'over';
  var lowest = Math.min.apply(null, state.scores);
  state.best = state.best ? Math.min(state.best, state.scores[0]) : state.scores[0];
  try { localStorage.setItem(BEST_KEY, String(state.best)); } catch (e) { /* ignore */ }
  updateStats();
  var lines = state.scores.map(function (s, i) { return NAMES[i] + ': ' + s; }).join(' · ');
  if (state.scores[0] === lowest) burstConfetti(30);
  showModal(state.scores[0] === lowest ? '🎉 Lowest Score!' : '🃏 Round Over', lines + '. Best: ' + (state.best || '—') + '.', 'Play Again', function () { init(state.diff); });
}

function cardNode(card, small) {
  var n = el('div', null, '');
  var w = small ? 42 : 72, h = small ? 62 : 104;
  n.style.cssText = 'width:' + w + 'px;height:' + h + 'px;border-radius:10px;background:#fff;display:flex;flex-direction:column;' +
    'justify-content:space-between;padding:' + (small ? 3 : 6) + 'px;color:' + (isRed(card.suit) ? '#d64545' : '#33505e') + ';' +
    'font:800 ' + (small ? '0.8rem' : '1.1rem') + ' "Baloo 2",sans-serif;box-shadow:0 4px 10px rgba(0,0,0,0.25);box-sizing:border-box;';
  var top = el('span', null, card.rank + card.suit);
  var bottom = el('span', null, card.rank + card.suit);
  bottom.style.cssText = 'align-self:flex-end;transform:rotate(180deg);';
  n.appendChild(top);
  if (!small) { var mid = el('span', null, card.suit); mid.style.cssText = 'font-size:2rem;text-align:center;'; n.appendChild(mid); }
  n.appendChild(bottom);
  return n;
}

function render() {
  boardEl.innerHTML = '';
  var wrap = el('div');
  wrap.style.cssText = 'display:flex;flex-direction:column;gap:14px;align-items:center;';

  var opponents = el('div');
  opponents.style.cssText = 'display:flex;gap:16px;justify-content:center;flex-wrap:wrap;';
  [1, 2, 3].forEach(function (p) {
    var box = el('div');
    box.style.cssText = 'background:rgba(255,255,255,0.14);border-radius:14px;padding:8px 12px;color:#fff;text-align:center;min-width:74px;';
    var name = el('div', null, NAMES[p]);
    name.style.cssText = 'font-weight:800;';
    var score = el('div', null, 'Score ' + state.scores[p] + ' · ' + state.hands[p].length + ' cards');
    score.style.cssText = 'font-size:0.78rem;opacity:0.9;';
    if (state.current === p && state.status === 'playing') box.style.outline = '3px solid #f6c453';
    box.appendChild(name); box.appendChild(score);
    opponents.appendChild(box);
  });
  wrap.appendChild(opponents);

  var trickArea = el('div');
  trickArea.style.cssText = 'display:flex;gap:10px;justify-content:center;min-height:114px;align-items:center;flex-wrap:wrap;';
  state.trick.forEach(function (t) {
    var box = el('div');
    box.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:4px;color:#fff;font-size:0.72rem;font-weight:700;';
    box.appendChild(cardNode(t.card, true));
    var who = el('span', null, NAMES[t.player]);
    box.appendChild(who);
    trickArea.appendChild(box);
  });
  if (!state.trick.length) {
    var msg = el('p', null, state.current === 0 ? 'Your turn — pick a card below.' : (state.current > 0 ? NAMES[state.current] + ' is thinking…' : 'Resolving trick…'));
    msg.style.cssText = 'color:rgba(255,255,255,0.85);font-weight:700;';
    trickArea.appendChild(msg);
  }
  wrap.appendChild(trickArea);

  var handWrap = el('div');
  handWrap.style.cssText = 'display:flex;gap:6px;justify-content:center;flex-wrap:wrap;max-width:640px;';
  state.hands[0].forEach(function (card) {
    var btn = el('button');
    btn.style.cssText = 'border:none;background:none;padding:0;cursor:' + (state.status === 'playing' && state.current === 0 ? 'pointer' : 'default') + ';transition:transform .12s;';
    var node = cardNode(card, false);
    var legal = state.current === 0 && state.status === 'playing' && legalCards(0).some(function (c) { return c.suit === card.suit && c.rank === card.rank; });
    if (!legal) node.style.opacity = '0.5';
    btn.addEventListener('mouseenter', function () { if (legal) btn.style.transform = 'translateY(-8px)'; });
    btn.addEventListener('mouseleave', function () { btn.style.transform = 'none'; });
    btn.addEventListener('click', function () { if (legal) playCard(0, card); });
    btn.appendChild(node);
    handWrap.appendChild(btn);
  });
  wrap.appendChild(handWrap);
  boardEl.appendChild(wrap);
}

initGameFrame({
  title: 'Hearts', emoji: '♥️',
  difficulties: [{ value: 'easy', label: 'Easy' }, { value: 'medium', label: 'Medium' }, { value: 'hard', label: 'Hard' }],
  defaultDifficulty: 'medium',
  onDifficulty: function (d) { init(d); },
  onRestart: function () { init(state ? state.diff : 'medium'); }
});

init('medium');
