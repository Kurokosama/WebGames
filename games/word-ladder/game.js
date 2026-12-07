'use strict';

var BEST_KEY = 'best-word-ladder';
var WORDS = ('cold cord card ward warm word wood good gold bold bald band bond bend bent belt best rest test text tent rent sent seat salt sale pale page pane pine pint pant part past post cost coat boat boot bolt belt ' +
  'milk silk sink link line lane lake cake care hare hard hand land lane late gate gale tale tall ball bell bill bull pull poll pole role rule ' +
  'time tame name game fame came case base vase vast east ease easy busy bury fury jury ' +
  'rain main mail tail fail jail hail wait want ward warm worm work fork form farm firm fire fine line live love dove move movie ' +
  'note node nose rose rise risk disk desk dusk dust must rust rush push pull full fill file pile pole pale ' +
  'star stay stab slab slam slim slip skip skin spin spun stun stone tone tune tube cube cure pure sure sore sort port part ' +
  'road load lead read real teal team term germ brave save safe sale salt').split(/\s+/).filter(function (w, i, a) { return w.length === 4 && a.indexOf(w) === i; });
var WORD_SET = {};
WORDS.forEach(function (w) { WORD_SET[w] = true; });

var boardEl = document.getElementById('board');
var controlsEl = document.getElementById('controls');
var state = null;

function readBest() { try { var v = parseInt(localStorage.getItem(BEST_KEY), 10); return isFinite(v) ? v : 0; } catch (e) { return 0; } }
function setMessage(t) { var m = document.getElementById('message'); if (m) m.textContent = t; }
function updateStats() {
  var map = { moves: state.moves, best: state.best || readBest(), status: state.statusText };
  for (var k in map) { var el = document.getElementById(k); if (el) el.textContent = k === 'best' && !map[k] ? '—' : String(map[k]); }
}
function el(tag, cls, text) {
  var n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}

function differsByOne(a, b) {
  if (a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) diff++;
  return diff === 1;
}

function neighbours(word) {
  return WORDS.filter(function (w) { return differsByOne(word, w); });
}

function bfsDistance(start) {
  var dist = {};
  dist[start] = 0;
  var queue = [start];
  while (queue.length) {
    var w = queue.shift();
    neighbours(w).forEach(function (n) {
      if (dist[n] === undefined) { dist[n] = dist[w] + 1; queue.push(n); }
    });
  }
  return dist;
}

function pickPair(minDist) {
  for (var attempt = 0; attempt < 300; attempt++) {
    var start = WORDS[Math.floor(Math.random() * WORDS.length)];
    var dist = bfsDistance(start);
    var candidates = WORDS.filter(function (w) { return dist[w] >= minDist; });
    if (candidates.length) return { start: start, target: candidates[Math.floor(Math.random() * candidates.length)] };
  }
  return { start: 'cold', target: 'warm' };
}

function init(diff) {
  var minDist = diff === 'hard' ? 5 : diff === 'easy' ? 3 : 4;
  var pair = pickPair(minDist);
  state = {
    diff: diff || 'medium', start: pair.start, target: pair.target, current: pair.start,
    path: [pair.start], moves: 0, best: readBest(), status: 'playing',
    statusText: diff === 'easy' ? 'Easy ladder' : diff === 'hard' ? 'Hard ladder' : 'Medium ladder'
  };
  render();
  updateStats();
  setMessage('Change exactly one letter each step. Reach ' + state.target.toUpperCase() + '!');
}

function submitLadder() {
  if (state.status !== 'playing') return;
  var input = document.getElementById('wl-input');
  if (!input) return;
  var word = String(input.value || '').trim().toLowerCase();
  input.value = '';
  if (word.length !== 4 || !/^[a-z]+$/.test(word)) { setMessage('Enter a four-letter word.'); return; }
  if (!WORD_SET[word]) { setMessage('"' + word.toUpperCase() + '" is not in this word ladder list.'); return; }
  if (word === state.current) { setMessage('That is the same word — change one letter.'); return; }
  if (!differsByOne(state.current, word)) { setMessage(word.toUpperCase() + ' differs by more than one letter from ' + state.current.toUpperCase() + '.'); return; }
  if (state.path.indexOf(word) >= 0) { setMessage('You already used ' + word.toUpperCase() + '.'); return; }
  state.path.push(word);
  state.current = word;
  state.moves += 1;
  render();
  updateStats();
  if (word === state.target) {
    win();
  } else {
    setMessage('Good — now change one letter of ' + word.toUpperCase() + '.');
  }
}

function win() {
  state.status = 'over';
  state.best = state.best ? Math.min(state.best, state.moves) : state.moves;
  try { localStorage.setItem(BEST_KEY, String(state.best)); } catch (e) { /* ignore */ }
  updateStats();
  burstConfetti(26);
  showModal('🎉 Ladder Complete!', 'You climbed from ' + state.start.toUpperCase() + ' to ' + state.target.toUpperCase() + ' in ' + state.moves + ' moves. Best: ' + state.best + '.', 'New Ladder', function () { init(state.diff); });
}

function render() {
  boardEl.innerHTML = '';
  var startRow = el('div');
  startRow.style.cssText = 'display:flex;align-items:center;justify-content:center;gap:16px;flex-wrap:wrap;color:#fff;font:800 1.6rem "Baloo 2",sans-serif;';
  var from = el('span', null, state.current.toUpperCase());
  from.style.cssText = 'padding:10px 20px;border-radius:16px;background:linear-gradient(180deg,#ffe08a,#f6c453);color:#33505e;';
  var arrow = el('span', null, '→');
  var to = el('span', null, state.target.toUpperCase());
  to.style.cssText = 'padding:10px 20px;border-radius:16px;background:rgba(255,255,255,0.16);';
  startRow.appendChild(from); startRow.appendChild(arrow); startRow.appendChild(to);
  boardEl.appendChild(startRow);

  var inputWrap = el('div');
  inputWrap.style.cssText = 'display:flex;gap:10px;justify-content:center;margin-top:22px;flex-wrap:wrap;';
  var input = el('input');
  input.id = 'wl-input';
  input.setAttribute('maxlength', '4');
  input.setAttribute('aria-label', 'type a four-letter word');
  input.setAttribute('placeholder', 'WORD');
  input.style.cssText = 'width:150px;border:none;border-radius:14px;padding:12px 16px;font:800 1.2rem "Baloo 2",sans-serif;text-transform:uppercase;text-align:center;color:#33505e;';
  var go = el('button', null, 'Climb');
  go.style.cssText = 'border:none;border-radius:14px;padding:12px 22px;background:linear-gradient(180deg,#6fe3c4,#4caf9b);color:#fff;font:800 1rem "Baloo 2",sans-serif;cursor:pointer;';
  go.addEventListener('click', submitLadder);
  inputWrap.appendChild(input);
  inputWrap.appendChild(go);
  boardEl.appendChild(inputWrap);

  var trail = el('div');
  trail.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;justify-content:center;margin-top:18px;';
  state.path.forEach(function (w) {
    var chip = el('span', null, w.toUpperCase());
    chip.style.cssText = 'padding:6px 12px;border-radius:999px;background:rgba(255,255,255,' + (w === state.target ? '0.9' : '0.22') + ');color:' + (w === state.target ? '#33505e' : '#fff') + ';font-weight:800;';
    trail.appendChild(chip);
  });
  boardEl.appendChild(trail);

  controlsEl.innerHTML = '';
  var hint = el('button', 'btn', 'Hint');
  hint.style.cssText = 'border:none;border-radius:14px;padding:12px 20px;background:rgba(255,255,255,0.2);color:#fff;font:800 1rem "Baloo 2",sans-serif;cursor:pointer;';
  hint.addEventListener('click', function () {
    var next = neighbours(state.current).filter(function (w) { var d = bfsDistance(w); return d[state.target] === state.path.length + 1; });
    var pick = next[0] || neighbours(state.current)[0];
    setMessage(pick ? 'Try ' + pick.toUpperCase() + ' — it is one letter away.' : 'Look for a word that differs by one letter.');
  });
  controlsEl.appendChild(hint);

  if (state.status === 'playing') {
    setTimeout(function () {
      var el2 = document.getElementById('wl-input');
      if (el2) el2.addEventListener('keydown', function (e) { if (e.key === 'Enter') submitLadder(); });
    }, 0);
  }
}

initGameFrame({
  title: 'Word Ladder', emoji: '🪜',
  difficulties: [{ value: 'easy', label: 'Easy' }, { value: 'medium', label: 'Medium' }, { value: 'hard', label: 'Hard' }],
  defaultDifficulty: 'medium',
  onDifficulty: function (d) { init(d); },
  onRestart: function () { init(state ? state.diff : 'medium'); }
});

init('medium');
