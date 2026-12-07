'use strict';

/* Nine Men's Morris — place nine stones, form mills, capture the robot's army. */

var POINTS = [
  [10, 10], [50, 10], [90, 10], [90, 50], [90, 90], [50, 90], [10, 90], [10, 50],
  [22, 22], [50, 22], [78, 22], [78, 50], [78, 78], [50, 78], [22, 78], [22, 50],
  [34, 34], [50, 34], [66, 34], [66, 50], [66, 66], [50, 66], [34, 66], [34, 50]
];

var EDGES = [
  [0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 0],
  [8, 9], [9, 10], [10, 11], [11, 12], [12, 13], [13, 14], [14, 15], [15, 8],
  [16, 17], [17, 18], [18, 19], [19, 20], [20, 21], [21, 22], [22, 23], [23, 16],
  [1, 9], [3, 11], [5, 13], [7, 15],
  [9, 17], [11, 19], [13, 21], [15, 23]
];

var MILLS = [
  [0, 1, 2], [2, 3, 4], [4, 5, 6], [6, 7, 0],
  [8, 9, 10], [10, 11, 12], [12, 13, 14], [14, 15, 8],
  [16, 17, 18], [18, 19, 20], [20, 21, 22], [22, 23, 16],
  [1, 9, 17], [3, 11, 19], [5, 13, 21], [7, 15, 23]
];

var BEST_KEY = 'best-mill';
var HUMAN = 1;
var ROBOT = 2;

var ADJ = [];
var state = {};

function neighbours(i) {
  if (!ADJ[i]) {
    ADJ[i] = [];
    for (var e = 0; e < EDGES.length; e++) {
      if (EDGES[e][0] === i) ADJ[i].push(EDGES[e][1]);
      if (EDGES[e][1] === i) ADJ[i].push(EDGES[e][0]);
    }
  }
  return ADJ[i];
}

function countOnBoard(board, p) {
  var n = 0;
  for (var i = 0; i < 24; i++) if (board[i] === p) n++;
  return n;
}

function totalPieces(p) {
  return countOnBoard(state.board, p) + (9 - state.placed[p]);
}

function millsFor(board, p, point) {
  var out = [];
  for (var m = 0; m < MILLS.length; m++) {
    var mill = MILLS[m];
    if (mill.indexOf(point) === -1) continue;
    if (board[mill[0]] === p && board[mill[1]] === p && board[mill[2]] === p) out.push(mill);
  }
  return out;
}

function allMills(board, p) {
  var out = [];
  for (var m = 0; m < MILLS.length; m++) {
    var mill = MILLS[m];
    if (board[mill[0]] === p && board[mill[1]] === p && board[mill[2]] === p) out.push(mill);
  }
  return out;
}

function inMill(board, point, p) {
  var ms = millsFor(board, p, point);
  return ms.length > 0;
}

function allInMills(board, p) {
  var any = false;
  for (var i = 0; i < 24; i++) {
    if (board[i] !== p) continue;
    any = true;
    if (!inMill(board, i, p)) return false;
  }
  return any;
}

function canFly(p) {
  return state.placed[p] >= 9 && countOnBoard(state.board, p) === 3;
}

function legalTargets(from, p) {
  var targets = [];
  if (canFly(p)) {
    for (var i = 0; i < 24; i++) if (state.board[i] === 0) targets.push(i);
    return targets;
  }
  var nb = neighbours(from);
  for (var n = 0; n < nb.length; n++) if (state.board[nb[n]] === 0) targets.push(nb[n]);
  return targets;
}

function hasAnyMove(p) {
  if (state.phase === 'placing' && state.placed[p] < 9) return true;
  for (var i = 0; i < 24; i++) {
    if (state.board[i] === p && legalTargets(i, p).length) return true;
  }
  return false;
}

function canRemove(target, byPlayer) {
  var opp = 3 - byPlayer;
  if (state.board[target] !== opp) return false;
  if (allInMills(state.board, opp)) return true;
  return !inMill(state.board, target, opp);
}

/* ---------- AI ---------- */

function countTwoInRow(board, p) {
  var n = 0;
  for (var m = 0; m < MILLS.length; m++) {
    var mill = MILLS[m], mine = 0, empty = 0;
    for (var k = 0; k < 3; k++) {
      if (board[mill[k]] === p) mine++;
      else if (board[mill[k]] === 0) empty++;
    }
    if (mine === 2 && empty === 1) n++;
  }
  return n;
}

function mobility(board, p) {
  var n = 0;
  for (var i = 0; i < 24; i++) {
    if (board[i] !== p) continue;
    var nb = neighbours(i);
    for (var k = 0; k < nb.length; k++) if (board[nb[k]] === 0) n++;
  }
  return n;
}

function evaluate(board, p) {
  var opp = 3 - p;
  var score = (countOnBoard(board, p) - countOnBoard(board, opp)) * 24;
  score += (allMills(board, p).length - allMills(board, opp).length) * 70;
  score += (mobility(board, p) - mobility(board, opp)) * 2;
  score += (countTwoInRow(board, p) - countTwoInRow(board, opp)) * 9;
  return score;
}

function bestRemovalTarget(board, byPlayer) {
  var opp = 3 - byPlayer;
  var options = [];
  for (var i = 0; i < 24; i++) if (canRemove(i, byPlayer)) options.push(i);
  if (!options.length) return -1;
  var best = options[0], bestScore = -1e9;
  for (var o = 0; o < options.length; o++) {
    var i2 = options[o];
    var b = board.slice();
    b[i2] = 0;
    var s = -evaluate(b, opp);
    if (s > bestScore) { bestScore = s; best = i2; }
  }
  return best;
}

function scorePlacement(board, i, p) {
  var b = board.slice();
  b[i] = p;
  var score = evaluate(b, p);
  if (millsFor(b, p, i).length) {
    var t = bestRemovalTarget(b, p);
    if (t >= 0) { b[t] = 0; score += 75; }
  }
  return score;
}

function scoreMove(board, from, to, p) {
  var b = board.slice();
  b[from] = 0;
  b[to] = p;
  var score = evaluate(b, p);
  if (millsFor(b, p, to).length) {
    var t = bestRemovalTarget(b, p);
    if (t >= 0) { b[t] = 0; score += 75; }
  }
  return score;
}

function pickNoisy(scores, noise) {
  var ranked = scores.slice().sort(function (a, b) { return b.score - a.score; });
  var top = ranked.slice(0, Math.max(1, Math.min(4, ranked.length)));
  var jittered = top.map(function (item) {
    return { item: item, value: item.score + (Math.random() - 0.5) * noise };
  }).sort(function (a, b) { return b.value - a.value; });
  return jittered[0].item;
}

function aiChooseAction() {
  var p = ROBOT;
  var noise = state.diff === 'easy' ? 90 : state.diff === 'medium' ? 22 : 0;
  var i;
  if (state.phase === 'placing') {
    var placements = [];
    for (i = 0; i < 24; i++) {
      if (state.board[i] !== 0) continue;
      var s = scorePlacement(state.board, i, p);
      if (state.diff === 'hard') s -= 0.7 * bestReplyGain(state.board, i, p);
      placements.push({ to: i, score: s });
    }
    if (!placements.length) return null;
    var chosen = noise ? pickNoisy(placements, noise) : placements.sort(function (a, b) { return b.score - a.score; })[0];
    return { type: 'place', to: chosen.to };
  }
  var moves = [];
  for (i = 0; i < 24; i++) {
    if (state.board[i] !== p) continue;
    var targets = legalTargets(i, p);
    for (var t = 0; t < targets.length; t++) {
      var sc = scoreMove(state.board, i, targets[t], p);
      if (state.diff === 'hard') sc -= 0.7 * bestReplyGain(state.board, i, p, targets[t]);
      moves.push({ from: i, to: targets[t], score: sc });
    }
  }
  if (!moves.length) return null;
  var pick = noise ? pickNoisy(moves, noise) : moves.sort(function (a, b) { return b.score - a.score; })[0];
  return { type: 'move', from: pick.from, to: pick.to };
}

/* Shallow look at the human's best answer, to keep the robot from walking into traps. */
function bestReplyGain(board, from, p, to) {
  var b = board.slice();
  if (to === undefined) b[from] = p;
  else { b[from] = 0; b[to] = p; }
  var human = 3 - p;
  var best = 0;
  for (var i = 0; i < 24; i++) {
    if (b[i] !== human) continue;
    var targets = [];
    var flying = countOnBoard(b, human) === 3;
    if (flying) { for (var e = 0; e < 24; e++) if (b[e] === 0) targets.push(e); }
    else { var nb = neighbours(i); for (var k = 0; k < nb.length; k++) if (b[nb[k]] === 0) targets.push(nb[k]); }
    for (var t = 0; t < targets.length; t++) {
      var sim = b.slice();
      sim[i] = 0; sim[targets[t]] = human;
      var gain = evaluate(sim, human);
      if (millsFor(sim, human, targets[t]).length) gain += 70;
      if (gain > best) best = gain;
    }
  }
  return best * 0.02;
}

/* ---------- game flow ---------- */

function startGame(diff) {
  state = {
    diff: diff || 'medium',
    board: new Array(24).fill(0),
    placed: { 1: 0, 2: 0 },
    turn: HUMAN,
    phase: 'placing',
    selected: -1,
    pending: false,
    lastPoint: -1,
    winner: 0,
    thinking: false,
    wins: Number(localStorage.getItem(BEST_KEY)) || 0
  };
  buildPoints();
  render();
  updateStats();
  setMessage('Place a stone — make a row of three to form a mill!');
}

function buildPoints() {
  var layer = $('#points');
  layer.innerHTML = '';
  for (var i = 0; i < 24; i++) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'mm-point';
    b.dataset.index = String(i);
    b.setAttribute('aria-label', 'Intersection ' + (i + 1));
    b.style.left = POINTS[i][0] + '%';
    b.style.top = POINTS[i][1] + '%';
    b.addEventListener('click', makePointHandler(i));
    layer.appendChild(b);
  }
}

function makePointHandler(i) {
  return function () { handlePoint(i); };
}

function handlePoint(i) {
  if (state.winner || state.thinking || state.turn !== HUMAN) return;
  if (state.pending) {
    if (canRemove(i, HUMAN)) captureStone(i, HUMAN);
    return;
  }
  if (state.phase === 'placing') {
    if (state.board[i] !== 0) return;
    commitPlace(i, HUMAN);
    finishCommit(HUMAN);
    return;
  }
  if (state.board[i] === HUMAN) {
    state.selected = state.selected === i ? -1 : i;
    render();
    setMessage(state.selected >= 0 ? 'Tap a glowing spot to slide this stone.' : defaultMessage());
    return;
  }
  if (state.selected >= 0 && state.board[i] === 0 && legalTargets(state.selected, HUMAN).indexOf(i) !== -1) {
    commitMove(state.selected, i, HUMAN);
    state.selected = -1;
    finishCommit(HUMAN);
  }
}

function commitPlace(i, p) {
  state.board[i] = p;
  state.placed[p]++;
  state.lastPoint = i;
}

function commitMove(from, to, p) {
  state.board[from] = 0;
  state.board[to] = p;
  state.lastPoint = to;
}

function finishCommit(actor) {
  render();
  updateStats();
  if (state.placed[HUMAN] >= 9 && state.placed[ROBOT] >= 9) state.phase = 'moving';
  if (millsFor(state.board, actor, state.lastPoint).length) {
    beginMill(actor);
    return;
  }
  endAction(actor);
}

function beginMill(actor) {
  if (actor === ROBOT) {
    state.pending = true;
    render();
    setTimeout(function () {
      if (state.winner) return;
      var target = bestRemovalTarget(state.board, ROBOT);
      if (target >= 0) captureStone(target, ROBOT);
      else endAction(ROBOT);
    }, 420);
    return;
  }
  state.pending = true;
  state.selected = -1;
  render();
  setMessage('Mill! Tap a robot stone to capture it.');
}

function captureStone(i, byPlayer) {
  state.board[i] = 0;
  state.pending = false;
  render();
  updateStats();
  flashPoint(i);
  endAction(byPlayer);
}

function flashPoint(i) {
  var el = pointEl(i);
  if (el) {
    el.classList.add('captured');
    setTimeout(function () { el.classList.remove('captured'); }, 450);
  }
}

function endAction(actor) {
  var next = 3 - actor;
  if (state.placed[HUMAN] >= 9 && state.placed[ROBOT] >= 9) state.phase = 'moving';
  if (totalPieces(next) < 3 || (state.phase === 'moving' && !hasAnyMove(next))) {
    finishGame(actor);
    return;
  }
  state.turn = next;
  state.selected = -1;
  state.pending = false;
  render();
  updateStats();
  if (next === ROBOT) {
    state.thinking = true;
    setMessage('Robot is thinking…');
    render();
    setTimeout(runRobotTurn, state.diff === 'hard' ? 560 : 430);
  } else {
    setMessage(defaultMessage());
  }
}

function runRobotTurn() {
  if (state.winner || state.turn !== ROBOT) { state.thinking = false; render(); return; }
  state.thinking = false;
  var action = aiChooseAction();
  if (!action) { finishGame(HUMAN); return; }
  if (action.type === 'place') commitPlace(action.to, ROBOT);
  else commitMove(action.from, action.to, ROBOT);
  finishCommit(ROBOT);
}

function finishGame(winner) {
  state.winner = winner;
  state.thinking = false;
  state.pending = false;
  render();
  updateStats();
  if (winner === HUMAN) {
    state.wins++;
    localStorage.setItem(BEST_KEY, String(state.wins));
    updateStats();
    burstConfetti();
    showModal('🏆 You win!', 'Beautiful mill work — the robot is out of stones and options!', 'Play again', function () { startGame(state.diff); });
  } else {
    showModal('🤖 Robot wins!', 'The robot closed off your stones. Try a fresh rematch!', 'Try again', function () { startGame(state.diff); });
  }
}

/* ---------- rendering ---------- */

function pointEl(i) {
  return $('#points').children[i] || null;
}

function render() {
  for (var i = 0; i < 24; i++) {
    var el = pointEl(i);
    if (!el) continue;
    var p = state.board[i];
    var classes = ['mm-point'];
    if (p === HUMAN) classes.push('p1');
    if (p === ROBOT) classes.push('p2');
    if (state.selected === i) classes.push('selected');
    if (state.pending && state.turn === HUMAN && canRemove(i, HUMAN)) classes.push('capture');
    if (!state.winner && state.turn === HUMAN && !state.pending && state.phase === 'moving' && state.selected >= 0 && p === 0 && legalTargets(state.selected, HUMAN).indexOf(i) !== -1) classes.push('target');
    el.className = classes.join(' ');
  }
}

function updateStats() {
  var you = countOnBoard(state.board, HUMAN) + (9 - state.placed[HUMAN]);
  var robot = countOnBoard(state.board, ROBOT) + (9 - state.placed[ROBOT]);
  $('#your-pieces').textContent = String(you);
  $('#robot-pieces').textContent = String(robot);
  $('#best').textContent = state.wins ? String(state.wins) : '—';
}

function defineMessage() {}
function defaultMessage() {
  if (state.winner) return state.winner === HUMAN ? 'You won! 🎉' : 'The robot won this one.';
  if (state.phase === 'placing') return 'Place a stone — ' + (9 - state.placed[HUMAN]) + ' left in hand.';
  if (canFly(HUMAN)) return 'Flying time! Tap any empty spot to move a stone.';
  return 'Slide a stone along a line to make a mill.';
}

function setMessage(text) {
  var el = $('#message');
  if (el) el.textContent = text;
}

initGameFrame({
  title: "Nine Men's Morris",
  emoji: '⚫',
  difficulties: [
    { value: 'easy', label: 'Easy' },
    { value: 'medium', label: 'Medium' },
    { value: 'hard', label: 'Hard' }
  ],
  defaultDifficulty: 'medium',
  onDifficulty: function (value) { startGame(value); },
  onRestart: function () { startGame(state.diff); }
});

startGame('medium');
