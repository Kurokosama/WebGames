'use strict';

var BEST_KEY = 'best-boggle';
var TIME = 90;
var GRID = 4;
var DICE = [
  'AAEEGN', 'ABBJOO', 'ACHOPS', 'AFFKPS', 'AOOTTW', 'CIMOTU', 'DEILRX', 'DELRVY',
  'DISTTY', 'EEGHNW', 'EEINSU', 'EHRTVW', 'EIOSST', 'ELRTTY', 'HIMNQU', 'HLNNRZ'
];
var DICT = ('ace act add ado aft age ago aid ail aim air ale all and ant any ape apt arc are ark arm art ash ask ate awe axe aye ' +
  'bad bag ban bar bat bay bed bee beg bet bid big bin bit boa bob bog boo bow box boy bra bud bug bun bus but buy bye cab cad ' +
  'can cap car cat cob cod cog con coo cop cot cow coy cry cub cue cup cut dab dad dam day den dew did die dig dim din dip doe ' +
  'dog don dot dry dub dud due dug duo dye ear eat ebb eco eel egg ego elf elk elm end era eve eye fad fan far fat fax fed fee ' +
  'few fib fig fin fir fit fix flu fly foe fog for fox fry fun fur gab gad gag gal gap gas gel gem get gig gin got gum gun gut ' +
  'guy gym had hag ham has hat hay hem hen her hey hid him hip his hit hoe hog hop hot how hub hue hug hum hut ice icy ill ink ' +
  'inn ion ire irk its ivy jab jam jar jaw jay jet jig job jog jot joy jug jut keg key kid kin kit lab lad lag lap law lax lay ' +
  'led leg let lid lie lip lit lob log lot low lug mad man map mat maw may men met mid mix mob mod mop mud mug mum nab nag nap ' +
  'net new nib nil nip nod nor not now nub nut oak oar oat odd ode off oil old one opt orb ore our out owe owl own pad pal pan ' +
  'par pat paw pay pea peg pen per pet pew pie pig pin pit ply pod pop pot pro pry pub pug pun pup put rag ram ran rap rat raw ' +
  'ray red rib rid rig rim rip rob rod roe rot row rub rug rum run rut sad sag sap sat saw say sea see set sew she shy sip sir ' +
  'sit six ski sky sly sob sod son sow soy spa spy sub sum sun tab tad tag tan tap tar tax tea ten the tie tin tip toe ton too ' +
  'top tot tow toy try tub tug two urn use van vat vet via vie vow wad wag war was wax way web wed wee wet who why wig win wit ' +
  'woe wok won woo wow yak yam yap yaw yen yes yet yew yip you zap zip zoo').split(/\s+/).filter(function (w, i, a) { return w && a.indexOf(w) === i; });
var DICT_SET = {};
DICT.forEach(function (w) { DICT_SET[w] = true; });

var boardEl = document.getElementById('board');
var controlsEl = document.getElementById('controls');
var state = null;

function readBest() { try { var v = parseInt(localStorage.getItem(BEST_KEY), 10); return isFinite(v) ? v : 0; } catch (e) { return 0; } }
function setMessage(t) { var m = document.getElementById('message'); if (m) m.textContent = t; }
function updateStats() {
  var map = { score: state.score, time: Math.max(0, Math.ceil(state.seconds)), words: state.words.length, best: state.best || readBest() };
  for (var k in map) { var el = document.getElementById(k); if (el) el.textContent = k === 'best' && !map[k] ? '—' : String(map[k]); }
}
function el(tag, cls, text) {
  var n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}

function makeGrid() {
  var dice = shuffle(DICE.slice());
  var letters = [];
  dice.forEach(function (die) { letters.push(die[Math.floor(Math.random() * die.length)]); });
  return letters;
}

function init(diff) {
  if (state && state.timer) clearInterval(state.timer);
  state = {
    diff: 'medium', letters: makeGrid(), path: [], words: [], score: 0, seconds: TIME,
    best: readBest(), status: 'playing', timer: null
  };
  state.timer = setInterval(function () {
    if (state.status !== 'playing') return;
    state.seconds -= 1;
    updateStats();
    if (state.seconds <= 0) endGame();
  }, 1000);
  render();
  updateStats();
  setMessage('Tap letters next to each other to spell words of 3+ letters. Submit when ready!');
}

function cellIndex(row, col) { return row * GRID + col; }
function isAdjacent(a, b) {
  var ra = Math.floor(a / GRID), ca = a % GRID, rb = Math.floor(b / GRID), cb = b % GRID;
  return Math.abs(ra - rb) <= 1 && Math.abs(ca - cb) <= 1 && a !== b;
}

function tapCell(pos) {
  if (state.status !== 'playing') return;
  var idx = state.path.indexOf(pos);
  if (idx >= 0) { state.path = state.path.slice(0, idx); render(); updateStats(); return; }
  if (!state.path.length) { state.path.push(pos); render(); return; }
  var last = state.path[state.path.length - 1];
  if (!isAdjacent(last, pos)) { setMessage('Those letters are not neighbours — pick a touching tile.'); return; }
  state.path.push(pos);
  render();
}

function currentWord() {
  return state.path.map(function (p) { return state.letters[p]; }).join('').toLowerCase();
}

function submitWord() {
  if (state.status !== 'playing') return;
  var word = currentWord();
  if (word.length < 3) { setMessage('Words need at least 3 letters.'); return; }
  if (!DICT_SET[word]) { setMessage('"' + word.toUpperCase() + '" is not in this word list.'); state.path = []; render(); return; }
  if (state.words.indexOf(word) >= 0) { setMessage('Already found "' + word.toUpperCase() + '".'); state.path = []; render(); return; }
  state.words.push(word);
  var pts = word.length - 2;
  state.score += pts;
  burstConfetti(18);
  setMessage('+' + pts + ' for ' + word.toUpperCase() + '!');
  state.path = [];
  updateStats();
  render();
}

function endGame() {
  state.status = 'over';
  clearInterval(state.timer);
  state.best = Math.max(state.best, state.score);
  try { localStorage.setItem(BEST_KEY, String(state.best)); } catch (e) { /* ignore */ }
  updateStats();
  showModal('⏰ Time\'s Up!', 'You scored ' + state.score + ' points with ' + state.words.length + ' words. Best: ' + state.best + '.', 'Play Again', function () { init('medium'); });
}

function render() {
  boardEl.innerHTML = '';
  var wrap = el('div');
  wrap.style.cssText = 'display:grid;grid-template-columns:repeat(4,64px);gap:8px;justify-content:center;margin:0 auto;';
  for (var r = 0; r < GRID; r++) for (var c = 0; c < GRID; c++) {
    var pos = cellIndex(r, c);
    var btn = el('button', null, state.letters[pos]);
    var active = state.path.indexOf(pos) >= 0;
    btn.style.cssText = 'width:64px;height:64px;border:none;border-radius:14px;font:800 26px "Baloo 2",sans-serif;' +
      'background:' + (active ? 'linear-gradient(180deg,#ffe08a,#f6c453)' : 'rgba(255,255,255,0.92)') + ';' +
      'color:#33505e;cursor:pointer;box-shadow:0 5px 0 rgba(0,0,0,0.25);transform:' + (active ? 'translateY(3px)' : 'none') + ';';
    btn.addEventListener('click', (function (p) { return function () { tapCell(p); }; })(pos));
    wrap.appendChild(btn);
  }
  boardEl.appendChild(wrap);

  var word = el('div', null, currentWord().toUpperCase());
  word.style.cssText = 'text-align:center;color:#fff;font:800 1.3rem "Baloo 2",sans-serif;margin:16px 0 4px;letter-spacing:0.12em;';
  boardEl.appendChild(word);

  var list = el('div', null, state.words.map(function (w) { return w.toUpperCase(); }).join(' · '));
  list.style.cssText = 'text-align:center;color:rgba(255,255,255,0.85);font-weight:700;margin-top:8px;padding:0 12px;';
  boardEl.appendChild(list);

  controlsEl.innerHTML = '';
  var sub = el('button', 'btn btn-restart', 'Submit Word');
  sub.style.cssText = 'border:none;border-radius:14px;padding:12px 20px;background:linear-gradient(180deg,#6fe3c4,#4caf9b);color:#fff;font:800 1rem "Baloo 2",sans-serif;cursor:pointer;margin:0 6px;';
  sub.addEventListener('click', submitWord);
  var clr = el('button', 'btn', 'Clear');
  clr.style.cssText = 'border:none;border-radius:14px;padding:12px 20px;background:rgba(255,255,255,0.2);color:#fff;font:800 1rem "Baloo 2",sans-serif;cursor:pointer;margin:0 6px;';
  clr.addEventListener('click', function () { state.path = []; render(); });
  controlsEl.appendChild(sub);
  controlsEl.appendChild(clr);
}

initGameFrame({
  title: 'Boggle', emoji: '🔤',
  difficulties: [{ value: 'easy', label: 'Easy' }, { value: 'medium', label: 'Medium' }, { value: 'hard', label: 'Hard' }],
  defaultDifficulty: 'medium',
  onDifficulty: function (d) { init(d); },
  onRestart: function () { init('medium'); }
});

init('medium');
