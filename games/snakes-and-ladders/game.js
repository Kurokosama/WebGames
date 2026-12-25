/* Snakes and Ladders — a cheerful board race against a robot. */
'use strict';

var SIZE = 10;
var LAST = SIZE * SIZE;
var BEST_KEY = 'best-snakes-and-ladders';

var LADDERS = { 4: 14, 9: 31, 20: 38, 28: 84, 40: 59, 51: 67, 63: 81, 71: 91 };
var SNAKES = { 17: 7, 54: 34, 62: 19, 64: 60, 87: 24, 93: 73, 95: 75, 98: 79 };

var state = {
  positions: [1, 1],
  turn: 0,
  rolls: 0,
  best: null,
  busy: false,
  over: false
};

var cellsEl, overlayEl, diceEl, rollBtn, messageEl, playerToken, robotToken;

function cellCenter(n) {
  var row = Math.floor((n - 1) / SIZE);
  var col = (n - 1) % SIZE;
  if (row % 2 === 1) col = SIZE - 1 - col;
  var topRow = SIZE - 1 - row;
  return { x: col * 10 + 5, y: topRow * 10 + 5 };
}

function buildBoard() {
  cellsEl.innerHTML = '';
  // The visual grid is top-to-bottom, but the numbered path starts at the
  // bottom-left and snakes up the board. Walk the grid in visual order and
  // derive each cell's number from the same boustrophedon mapping that
  // cellCenter() uses for pieces, snakes and ladders.
  for (var visualRow = 0; visualRow < SIZE; visualRow++) {
    var pathRow = SIZE - 1 - visualRow;
    for (var col = 0; col < SIZE; col++) {
      var n = pathRow * SIZE + (pathRow % 2 === 0 ? col + 1 : SIZE - col);
      var cell = document.createElement('div');
      cell.className = 'sn-cell ' + (pathRow % 2 === 0 ? 'tone-a' : 'tone-b');
      if (n === LAST) cell.className += ' finish';
      cell.textContent = String(n);
      cell.dataset.n = String(n);
      cellsEl.appendChild(cell);
    }
  }
}

function buildOverlay() {
  overlayEl.innerHTML = '';
  var ns = 'http://www.w3.org/2000/svg';

  Object.keys(LADDERS).forEach(function (startKey) {
    var start = cellCenter(Number(startKey));
    var end = cellCenter(LADDERS[startKey]);
    var dx = end.x - start.x, dy = end.y - start.y;
    var len = Math.sqrt(dx * dx + dy * dy) || 1;
    var ux = dx / len, uy = dy / len;
    var px = -uy, py = ux;
    var gap = 1.7;

    [-gap, gap].forEach(function (off) {
      var rail = document.createElementNS(ns, 'line');
      rail.setAttribute('x1', (start.x + px * off).toFixed(2));
      rail.setAttribute('y1', (start.y + py * off).toFixed(2));
      rail.setAttribute('x2', (end.x + px * off).toFixed(2));
      rail.setAttribute('y2', (end.y + py * off).toFixed(2));
      rail.setAttribute('class', 'ladder-rail');
      overlayEl.appendChild(rail);
    });

    var rungs = Math.max(2, Math.floor(len / 7));
    for (var i = 1; i < rungs; i++) {
      var t = i / rungs;
      var cx = start.x + dx * t, cy = start.y + dy * t;
      var rung = document.createElementNS(ns, 'line');
      rung.setAttribute('x1', (cx - px * gap).toFixed(2));
      rung.setAttribute('y1', (cy - py * gap).toFixed(2));
      rung.setAttribute('x2', (cx + px * gap).toFixed(2));
      rung.setAttribute('y2', (cy + py * gap).toFixed(2));
      rung.setAttribute('class', 'ladder-rung');
      overlayEl.appendChild(rung);
    }
  });

  var SNAKE_COLORS = ['#5abf7a', '#3fa9c4', '#c46cc0', '#8f6dd6'];
  Object.keys(SNAKES).forEach(function (headKey, index) {
    var head = cellCenter(Number(headKey));
    var tail = cellCenter(SNAKES[headKey]);
    var dx = tail.x - head.x, dy = tail.y - head.y;
    var len = Math.sqrt(dx * dx + dy * dy) || 1;
    var px = -dy / len, py = dx / len;
    var pts = [];
    for (var i = 0; i <= 28; i++) {
      var t = i / 28;
      var wave = Math.sin(t * Math.PI * 4) * 2.6 * Math.sin(Math.PI * t);
      pts.push({
        x: head.x + dx * t + px * wave,
        y: head.y + dy * t + py * wave
      });
    }
    var d = 'M ' + pts[0].x.toFixed(2) + ' ' + pts[0].y.toFixed(2);
    for (var j = 1; j < pts.length; j++) {
      d += ' L ' + pts[j].x.toFixed(2) + ' ' + pts[j].y.toFixed(2);
    }
    var body = document.createElementNS(ns, 'path');
    body.setAttribute('d', d);
    body.setAttribute('class', 'snake-body');
    body.setAttribute('stroke', SNAKE_COLORS[index % SNAKE_COLORS.length]);
    overlayEl.appendChild(body);

    var headDot = document.createElementNS(ns, 'circle');
    headDot.setAttribute('cx', head.x.toFixed(2));
    headDot.setAttribute('cy', head.y.toFixed(2));
    headDot.setAttribute('r', '2.4');
    headDot.setAttribute('fill', SNAKE_COLORS[index % SNAKE_COLORS.length]);
    headDot.setAttribute('class', 'snake-head');
    overlayEl.appendChild(headDot);
  });
}

function placeToken(player, n, bump) {
  var el = player === 0 ? playerToken : robotToken;
  var c = cellCenter(n);
  var side = player === 0 ? -2.4 : 2.4;
  // cellCenter() percentages refer to the 10px-inset cell grid (the same
  // space as the svg overlay), not to the padded board box.
  el.style.left = 'calc(10px + (100% - 20px) * ' + ((c.x + side) / 100).toFixed(4) + ')';
  el.style.top = 'calc(10px + (100% - 20px) * ' + (c.y / 100).toFixed(4) + ')';
  if (bump) {
    el.classList.remove('hop');
    void el.offsetWidth;
    el.classList.add('hop');
    var cell = cellsEl.querySelector('[data-n="' + n + '"]');
    if (cell) {
      cell.classList.remove('placed');
      void cell.offsetWidth;
      cell.classList.add('placed');
    }
  }
}

function dieFace(n) {
  diceEl.className = 'die show-' + n;
  var dots = ['', '5', '1,9', '1,5,9', '1,3,7,9', '1,3,5,7,9', '1,3,4,6,7,9'][n];
  var wanted = dots ? dots.split(',') : [];
  Array.prototype.forEach.call(diceEl.children, function (dot, i) {
    dot.style.visibility = wanted.indexOf(String(i + 1)) >= 0 ? 'visible' : 'hidden';
  });
}

function updateStats() {
  document.getElementById('rolls').textContent = String(state.rolls);
  document.getElementById('best').textContent = state.best ? state.best + ' rolls' : '—';
  document.getElementById('whose-turn').textContent = state.over
    ? 'Game over'
    : (state.turn === 0 ? 'Your turn' : 'Robot turn');
}

function say(text) {
  messageEl.textContent = text;
}

function nextPosition(pos, roll) {
  var target = pos + roll;
  return target > LAST ? pos : target;
}

function slideOf(pos) {
  if (LADDERS[pos]) return LADDERS[pos];
  if (SNAKES[pos]) return SNAKES[pos];
  return pos;
}

function landing(pos, roll) {
  return slideOf(nextPosition(pos, roll));
}

function animateMove(player, from, to, done) {
  var step = to > from ? 1 : -1;
  var current = from;

  function tick() {
    current += step;
    placeToken(player, current, true);
    if (current !== to) setTimeout(tick, 140);
    else setTimeout(done, 170);
  }
  if (from === to) { setTimeout(done, 80); } else { tick(); }
}

function saveBest() {
  if (state.best === null || state.rolls < state.best) {
    state.best = state.rolls;
    try { localStorage.setItem(BEST_KEY, String(state.best)); } catch (e) { /* ignore */ }
  }
}

function finishGame(winner) {
  state.over = true;
  state.busy = false;
  updateStats();
  if (winner === 0) {
    saveBest();
    burstConfetti();
    say('🏆 You reached square 100!');
    showModal('🏆 You win!', 'You climbed to 100 in ' + state.rolls + ' rolls. Roll again to beat your record!', 'Play Again', restart);
  } else {
    say('🤖 The robot reached 100 first!');
    showModal('🤖 Robot wins!', 'The robot got to square 100 first. Try again — you can do it!', 'Play Again', restart);
  }
}

function endTurn(player, roll, reachedTarget) {
  state.busy = false;
  if (state.positions[player] === LAST) { finishGame(player); return; }
  if (roll === 6 && reachedTarget) {
    if (player === 0) {
      say('🎉 A six! Roll again!');
      rollBtn.disabled = false;
    } else {
      say('🤖 The robot rolled a six — extra turn!');
      setTimeout(robotTurn, 650);
    }
    updateStats();
    return;
  }
  state.turn = 1 - state.turn;
  updateStats();
  if (state.turn === 1) {
    say('🤖 The robot is rolling…');
    setTimeout(robotTurn, 650);
  } else {
    say('Your turn — roll the dice!');
    rollBtn.disabled = false;
  }
}

function doRoll(player, value) {
  state.rolls += player === 0 ? 1 : 0;
  var from = state.positions[player];
  var target = nextPosition(from, value);

  if (target === from) {
    say(player === 0 ? 'You need the exact number to reach 100 — no move.' : 'The robot needs an exact roll — it stays put.');
    endTurn(player, value, false);
    return;
  }

  animateMove(player, from, target, function () {
    state.positions[player] = target;
    var slid = slideOf(target);
    if (slid !== target) {
      var up = !!LADDERS[target];
      say(up ? '🪜 Up the ladder to ' + slid + '!' : '🐍 A snake! Slither down to ' + slid + '!');
      setTimeout(function () {
        state.positions[player] = slid;
        placeToken(player, slid, true);
        setTimeout(function () { endTurn(player, value, true); }, 380);
      }, 260);
    } else {
      endTurn(player, value, true);
    }
  });
}

function beginRoll(player, done) {
  state.busy = true;
  if (player === 0) rollBtn.disabled = true;
  diceEl.classList.add('rolling');
  var value = 1 + Math.floor(Math.random() * 6);
  setTimeout(function () {
    diceEl.classList.remove('rolling');
    dieFace(value);
    setTimeout(function () { done(value); }, 240);
  }, 380);
}

function robotTurn() {
  if (state.over || state.turn !== 1 || state.busy) return;
  beginRoll(1, function (value) { doRoll(1, value); });
}

function humanRoll() {
  if (state.busy || state.over || state.turn !== 0) return;
  beginRoll(0, function (value) { doRoll(0, value); });
}

function restart() {
  hideModal();
  state.positions = [1, 1];
  state.turn = 0;
  state.rolls = 0;
  state.busy = false;
  state.over = false;
  rollBtn.disabled = false;
  placeToken(0, 1, false);
  placeToken(1, 1, false);
  dieFace(1);
  say('Roll the dice to start your climb!');
  updateStats();
}

function init() {
  cellsEl = document.getElementById('cells');
  overlayEl = document.getElementById('overlay');
  diceEl = document.getElementById('dice');
  rollBtn = document.getElementById('roll-btn');
  messageEl = document.getElementById('message');
  playerToken = document.getElementById('token-player');
  robotToken = document.getElementById('token-robot');

  try {
    var stored = localStorage.getItem(BEST_KEY);
    state.best = stored ? Number(stored) : null;
  } catch (e) { state.best = null; }

  buildBoard();
  buildOverlay();
  rollBtn.addEventListener('click', humanRoll);

  initGameFrame({
    title: 'Snakes and Ladders',
    emoji: '🎲',
    difficulties: [],
    onRestart: restart
  });

  restart();
}

init();
