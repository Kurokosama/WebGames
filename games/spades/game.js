'use strict';

var BEST_KEY = 'best-spades';
var SUITS = ['♠', '♥', '♦', '♣'];
var RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
var VALUES = { '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7, '8': 8, '9': 9, '10': 10, 'J': 11, 'Q': 12, 'K': 13, 'A': 14 };
var NAMES = ['You', 'Lea', 'Max', 'Zoe'];
var TEAM = [0, 1, 0, 1];

var boardEl = document.getElementById('board');
var state = null;

function readBest() { try { var v = parseInt(localStorage.getItem(BEST_KEY), 10); return isFinite(v) ? v : 0; } catch (e) { return 0; } }
function setMessage(t) { var m = document.getElementById('message'); if (m) m.textContent = t; }
function isRed(s) { return s === '♥' || s === '♦'; }
function updateStats() {
  var map = { moves: state.tricksPlayed, best: state.best || readBest(), status: 'Bid ' + state.bids[0] };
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

function estimateBid(hand) {
  var spades = hand.filter(function (c) { return c.suit === '♠'; }).length;
  var high = hand.filter(function (c) { return c.v >= 12; }).length;
  return Math.max(1, Math.min(13, spades + Math.round(high / 3)));
}

var trickTimer = null;

function init(diff) {
  if (trickTimer) { clearTimeout(trickTimer); trickTimer = null; }
  var deck = makeDeck();
  state = {
    diff: diff || 'medium', hands: [[], [], [], []], bids: [0, 0, 0, 0], tricks: [0, 0, 0, 0],
    trick: [], leader: 0, current: 0, tricksPlayed: 0, spadesBroken: false,
    best: readBest(), status: 'playing', statusText: 'Trick 1'
  };
  for (var i = 0; i < 52; i++) state.hands[i % 4].push(deck[i]);
  state.hands.forEach(function (h) { h.sort(function (a, b) { return a.suit.localeCompare(b.suit) || a.v - b.v; }); });
  state.bids = state.hands.map(function (h) { return estimateBid(h); });
  state.bids[0] = estimateBid(state.hands[0]);
  state.current = 0;
  render();
  updateStats();
  setMessage('Your auto-bid is ' + state.bids[0] + '. You lead the first trick — spades are trump!');
}

function legalCards(player) {
  var hand = state.hands[player];
  if (!state.trick.length) return hand.slice();
  var lead = state.trick[0].card.suit;
  var follow = hand.filter(function (c) { return c.suit === lead; });
  return follow.length ? follow : hand.slice();
}

function playCard(player, card) {
  var legal = legalCards(player);
  if (!legal.some(function (c) { return c.suit === card.suit && c.rank === card.rank; })) {
    setMessage('Follow the led suit if you can.');
    return;
  }
  var hand = state.hands[player];
  hand.splice(hand.indexOf(card), 1);
  if (card.suit === '♠') state.spadesBroken = true;
  state.trick.push({ player: player, card: card });
  if (state.trick.length === 4) {
    state.current = -1;
    trickTimer = setTimeout(resolveTrick, 520);
  } else {
    state.current = (state.current + 1) % 4;
    maybeAi();
  }
  render();
}

function resolveTrick() {
  // Guard: a pending resolve timer can fire after init() reset the trick
  // (Restart within the 520ms window) — QA round 7 caught the crash here.
  if (!state || !state.trick || !state.trick.length) return;
  var lead = state.trick[0].card.suit;
  var winner = state.trick[0].player;
  var best = -1;
  state.trick.forEach(function (t) {
    var beats = t.card.suit === lead || t.card.suit === '♠';
    if (!beats) return;
    var val = t.card.suit === '♠' && lead !== '♠' ? 100 + t.card.v : t.card.v;
    if (val > best) { best = val; winner = t.player; }
  });
  state.tricks[winner] += 1;
  state.tricksPlayed += 1;
  state.trick = [];
  if (state.tricksPlayed >= 13) { endRound(); return; }
  state.current = winner;
  setMessage(winner === 0 ? 'You take the trick — lead again.' : NAMES[winner] + ' takes the trick.');
  updateStats();
  render();
  maybeAi();
}

function maybeAi() {
  if (state.status !== 'playing' || state.current <= 0) return;
  setTimeout(function () {
    if (state.status !== 'playing' || state.current <= 0) return;
    var card = chooseAiCard(state.current);
    if (card) playCard(state.current, card);
  }, 520);
}

function chooseAiCard(player) {
  var legal = legalCards(player);
  if (!legal.length) return null;
  if (!state.trick.length) {
    var nonSpades = legal.filter(function (c) { return c.suit !== '♠'; });
    var pool = nonSpades.length ? nonSpades : legal;
    pool.sort(function (a, b) { return b.v - a.v; });
    return pool[0];
  }
  var lead = state.trick[0].card.suit;
  var currentBest = state.trick.reduce(function (m, t) {
    var val = t.card.suit === '♠' && lead !== '♠' ? 100 + t.card.v : t.card.suit === lead ? t.card.v : -1;
    return Math.max(m, val);
  }, -1);
  var followers = legal.filter(function (c) { return c.suit === lead; });
  if (followers.length) {
    followers.sort(function (a, b) { return a.v - b.v; });
    var wins = followers.filter(function (c) { return c.v > currentBest; });
    return wins.length ? wins[wins.length - 1] : followers[0];
  }
  var spades = legal.filter(function (c) { return c.suit === '♠'; });
  if (spades.length && currentBest !== -1) {
    spades.sort(function (a, b) { return a.v - b.v; });
    return spades[0];
  }
  legal.sort(function (a, b) { return b.v - a.v; });
  return legal[0];
}

function endRound() {
  state.status = 'over';
  var teamTricks0 = state.tricks[0] + state.tricks[2];
  var teamTricks1 = state.tricks[1] + state.tricks[3];
  var bid0 = state.bids[0] + state.bids[2];
  var bid1 = state.bids[1] + state.bids[3];
  var score0 = teamTricks0 >= bid0 ? bid0 * 10 + (teamTricks0 - bid0) : -bid0 * 10;
  var score1 = teamTricks1 >= bid1 ? bid1 * 10 + (teamTricks1 - bid1) : -bid1 * 10;
  state.best = state.best ? Math.max(state.best, score0) : score0;
  try { localStorage.setItem(BEST_KEY, String(state.best)); } catch (e) { /* ignore */ }
  updateStats();
  var text = 'Your team ' + score0 + ' · Rivals ' + score1 + '. Bids: ' + state.bids.join(' / ') + '.';
  if (score0 > 0) burstConfetti(30);
  showModal(score0 >= 0 ? '🎉 Round Complete!' : '📉 Set!', text + ' Best: ' + (state.best || '—') + '.', 'Play Again', function () { init(state.diff); });
}

function cardNode(card, small) {
  var n = el('div');
  var w = small ? 42 : 72, h = small ? 62 : 104;
  n.style.cssText = 'width:' + w + 'px;height:' + h + 'px;border-radius:10px;background:#fff;display:flex;flex-direction:column;' +
    'justify-content:space-between;padding:' + (small ? 3 : 6) + 'px;color:' + (isRed(card.suit) ? '#d64545' : '#33505e') + ';' +
    'font:800 ' + (small ? '0.8rem' : '1.1rem') + ' "Baloo 2",sans-serif;line-height:1;' +
    'box-shadow:0 4px 10px rgba(0,0,0,0.25);box-sizing:border-box;';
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
    box.style.cssText = 'background:rgba(255,255,255,0.14);border-radius:14px;padding:8px 12px;color:#fff;text-align:center;min-width:84px;';
    var name = el('div', null, NAMES[p] + (TEAM[p] === 0 ? ' (your team)' : ''));
    name.style.cssText = 'font-weight:800;font-size:0.82rem;';
    var bid = el('div', null, 'Bid ' + state.bids[p] + ' · ' + state.hands[p].length + ' cards');
    bid.style.cssText = 'font-size:0.74rem;opacity:0.9;';
    if (state.current === p && state.status === 'playing') box.style.outline = '3px solid #f6c453';
    box.appendChild(name); box.appendChild(bid);
    opponents.appendChild(box);
  });
  wrap.appendChild(opponents);

  var trickArea = el('div');
  trickArea.style.cssText = 'display:flex;gap:10px;justify-content:center;min-height:114px;align-items:center;flex-wrap:wrap;';
  state.trick.forEach(function (t) {
    var box = el('div');
    box.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:4px;color:#fff;font-size:0.72rem;font-weight:700;';
    box.appendChild(cardNode(t.card, true));
    box.appendChild(el('span', null, NAMES[t.player]));
    trickArea.appendChild(box);
  });
  if (!state.trick.length) {
    var msg = el('p', null, state.current === 0 ? 'Your turn — pick a card below.' : (state.current > 0 ? NAMES[state.current] + ' is thinking…' : 'Resolving trick…'));
    msg.style.cssText = 'color:rgba(255,255,255,0.85);font-weight:700;';
    trickArea.appendChild(msg);
  }
  wrap.appendChild(trickArea);

  var teamLine = el('div', null, 'Your team bid ' + (state.bids[0] + state.bids[2]) + ' · Rivals bid ' + (state.bids[1] + state.bids[3]));
  teamLine.style.cssText = 'color:rgba(255,255,255,0.85);font-weight:700;font-size:0.82rem;';
  wrap.appendChild(teamLine);

  var handWrap = el('div');
  handWrap.style.cssText = 'display:flex;gap:6px;justify-content:center;flex-wrap:wrap;max-width:640px;';
  state.hands[0].forEach(function (card) {
    var btn = el('button');
    btn.style.cssText = 'border:none;background:none;padding:0;cursor:pointer;transition:transform .12s;';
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
  title: 'Spades', emoji: '♠️',
  difficulties: [{ value: 'easy', label: 'Easy' }, { value: 'medium', label: 'Medium' }, { value: 'hard', label: 'Hard' }],
  defaultDifficulty: 'easy',
  onDifficulty: function (d) { init(d); },
  onRestart: function () { init(state ? state.diff : 'medium'); }
});

init('easy');
