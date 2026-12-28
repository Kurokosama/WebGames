'use strict';

/* Mahjong Solitaire — match free tile pairs and clear the layered board. */

const BEST_KEY = 'best-mahjong-solitaire';
const STEP_X = 48;
const STEP_Y = 58;
const TILE_W = 44;
const TILE_H = 54;

const LAYOUTS = {
  easy: [{ z: 0, x: 0, y: 0, w: 6, h: 6 }],
  medium: [{ z: 0, x: 0, y: 0, w: 8, h: 6 }, { z: 1, x: 2, y: 0, w: 4, h: 6 }],
  hard: [{ z: 0, x: 0, y: 0, w: 12, h: 8 }, { z: 1, x: 3, y: 0, w: 6, h: 8 }]
};

const SUITS = [
  { id: 'char', label: '文', cls: 'suit-char', color: '#c0392b' },
  { id: 'bamboo', label: '🎋', cls: 'suit-bamboo', color: '#1e8449' },
  { id: 'circle', label: '●', cls: 'suit-circle', color: '#1f5f9e' }
];
const WINDS = ['東', '南', '西', '北'];
const DRAGONS = [
  { id: 'dragon-red', label: '中', cls: 'dragon-red' },
  { id: 'dragon-green', label: '發', cls: 'dragon-green' },
  { id: 'dragon-white', label: '白', cls: 'dragon-white' }
];
const FLOWER = { id: 'flower', label: '🌸', cls: 'flower', group: 'flower' };
const SEASON = { id: 'season', label: '🍂', cls: 'season', group: 'season' };

const DIFFS = {
  easy: { layout: 'easy', label: 'Easy' },
  medium: { layout: 'medium', label: 'Medium' },
  hard: { layout: 'hard', label: 'Hard' }
};

let state = null;
let timer = 0;

function el(id) { return document.getElementById(id); }

function readBest() {
  try {
    const parsed = JSON.parse(localStorage.getItem(BEST_KEY) || '{}');
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (err) {
    return {};
  }
}

function saveBestMap(map) {
  localStorage.setItem(BEST_KEY, JSON.stringify(map));
}

function getBest(diff) {
  const map = readBest();
  return typeof map[diff] === 'number' ? map[diff] : 0;
}

function recordBest(diff, seconds) {
  const map = readBest();
  const current = typeof map[diff] === 'number' ? map[diff] : 0;
  if (!current || seconds < current) {
    map[diff] = seconds;
    saveBestMap(map);
    return true;
  }
  return false;
}

function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return m + ':' + (s < 10 ? '0' : '') + s;
}

function setMessage(text) {
  const m = el('message');
  if (m) m.textContent = text;
}

function shuffleItems(list) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = list[i];
    list[i] = list[j];
    list[j] = tmp;
  }
  return list;
}

/* ---------- face pool ---------- */
function makeFacePool() {
  const faces = [];
  SUITS.forEach(function (suit) {
    for (let n = 1; n <= 9; n++) {
      for (let k = 0; k < 4; k++) {
        faces.push({ id: suit.id + '-' + n, num: n, suit: suit.label, cls: suit.cls, kind: suit.id });
      }
    }
  });
  WINDS.forEach(function (w) {
    for (let k = 0; k < 4; k++) faces.push({ id: 'wind-' + w, wind: w, cls: 'wind', kind: 'wind' });
  });
  DRAGONS.forEach(function (d) {
    for (let k = 0; k < 4; k++) faces.push({ id: d.id, dragon: d.label, cls: d.cls, kind: 'dragon' });
  });
  for (let k = 0; k < 4; k++) faces.push({ id: 'flower', label: FLOWER.label, cls: FLOWER.cls, kind: 'flower', group: 'flower' });
  for (let k = 0; k < 4; k++) faces.push({ id: 'season', label: SEASON.label, cls: SEASON.cls, kind: 'season', group: 'season' });
  return faces;
}

function makePairPool() {
  const faces = makeFacePool();
  const counts = {};
  faces.forEach(function (face) { counts[face.id] = (counts[face.id] || 0) + 1; });
  const pairs = [];
  faces.forEach(function (face) {
    if (!counts[face.id]) return;
    const n = counts[face.id];
    counts[face.id] = 0;
    for (let i = 0; i < Math.floor(n / 2); i++) pairs.push(face);
  });
  return shuffleItems(pairs);
}

/* ---------- layout ---------- */
function buildPositions(layout) {
  const tiles = [];
  let id = 0;
  layout.forEach(function (layer) {
    for (let y = layer.y; y < layer.y + layer.h; y++) {
      for (let x = layer.x; x < layer.x + layer.w; x++) {
        tiles.push({ id: id++, x: x, y: y, z: layer.z, face: null, alive: true, el: null });
      }
    }
  });
  return tiles;
}

function layoutBounds(layout) {
  let maxX = 0;
  let maxY = 0;
  layout.forEach(function (layer) {
    maxX = Math.max(maxX, layer.x + layer.w);
    maxY = Math.max(maxY, layer.y + layer.h);
  });
  return { cols: maxX, rows: maxY };
}

/* ---------- free / pairs ---------- */
function findTileAt(x, y, z) {
  return state.tiles.find(function (t) { return t.alive && t.x === x && t.y === y && t.z === z; });
}

function isFree(tile) {
  if (!tile.alive) return false;
  const above = findTileAt(tile.x, tile.y, tile.z + 1);
  if (above) return false;
  const left = findTileAt(tile.x - 1, tile.y, tile.z);
  const right = findTileAt(tile.x + 1, tile.y, tile.z);
  return !left || !right;
}

function facesMatch(a, b) {
  if (!a || !b) return false;
  if (a.group && b.group) return a.group === b.group;
  return a.id === b.id;
}

function aliveTiles() {
  return state.tiles.filter(function (t) { return t.alive; });
}

function freeTiles() {
  return aliveTiles().filter(isFree);
}

function findFreePair() {
  const free = freeTiles();
  for (let i = 0; i < free.length; i++) {
    for (let j = i + 1; j < free.length; j++) {
      if (facesMatch(free[i].face, free[j].face)) return [free[i], free[j]];
    }
  }
  return null;
}

/* ---------- solvable face assignment (reverse removal) ---------- */
function assignSolvableFaces(tiles, pairPool) {
  const remaining = tiles.slice();
  let poolIndex = 0;
  const faces = remaining.map(function () { return null; });
  const byId = new Map();
  remaining.forEach(function (t) { byId.set(t.id, t); });
  const remainingIds = new Set(remaining.map(function (t) { return t.id; }));

  function tileFree(t) {
    if (!remainingIds.has(t.id)) return false;
    const above = remaining.some(function (o) { return o.id !== t.id && o.x === t.x && o.y === t.y && o.z === t.z + 1; });
    if (above) return false;
    const left = remaining.some(function (o) { return o.id !== t.id && o.x === t.x - 1 && o.y === t.y && o.z === t.z; });
    const right = remaining.some(function (o) { return o.id !== t.id && o.x === t.x + 1 && o.y === t.y && o.z === t.z; });
    return !left || !right;
  }

  let guard = 0;
  while (remainingIds.size > 0 && guard < 5000) {
    guard++;
    const free = remaining.filter(function (t) { return remainingIds.has(t.id) && tileFree(t); });
    if (free.length < 2) break;
    const a = free[Math.floor(Math.random() * free.length)];
    let b = free[Math.floor(Math.random() * free.length)];
    let tries = 0;
    while (b.id === a.id && tries < 40) {
      b = free[Math.floor(Math.random() * free.length)];
      tries++;
    }
    if (b.id === a.id) continue;
    const face = pairPool[poolIndex % pairPool.length];
    poolIndex++;
    a.face = face;
    b.face = face;
    remainingIds.delete(a.id);
    remainingIds.delete(b.id);
  }
  // Fallback for any unassigned tiles: pair them up by face id.
  const leftovers = remaining.filter(function (t) { return !t.face; });
  for (let i = 0; i + 1 < leftovers.length; i += 2) {
    const face = pairPool[poolIndex % pairPool.length];
    poolIndex++;
    leftovers[i].face = face;
    leftovers[i + 1].face = face;
  }
  return tiles;
}

/* ---------- rendering ---------- */
function tileFaceHTML(tile) {
  const face = tile.face || {};
  if (face.num) {
    return '<span class="mj-num">' + face.num + '</span><span class="mj-suit">' + face.suit + '</span>';
  }
  if (face.wind) return '<span class="mj-big">' + face.wind + '</span>';
  if (face.dragon) return '<span class="mj-big">' + face.dragon + '</span>';
  return '<span class="mj-big">' + (face.label || '🀄') + '</span>';
}

function tileClass(tile) {
  const face = tile.face || {};
  return 'mj-tile ' + (face.cls || '') + ' z' + tile.z;
}

function applyFaceToElement(tile) {
  if (!tile.el) return;
  tile.el.className = tileClass(tile);
  tile.el.innerHTML = tileFaceHTML(tile);
}

function buildBoard() {
  const board = el('board');
  if (!board) return;
  board.innerHTML = '';
  const bounds = state.bounds;
  board.style.width = (bounds.cols * STEP_X) + 'px';
  board.style.height = (bounds.rows * STEP_Y) + 'px';
  state.tiles.forEach(function (tile) {
    const b = document.createElement('button');
    b.className = tileClass(tile);
    b.style.left = (tile.x * STEP_X) + 'px';
    b.style.top = (tile.y * STEP_Y) + 'px';
    b.style.zIndex = String(10 + tile.z * 10);
    b.dataset.tile = String(tile.id);
    b.innerHTML = tileFaceHTML(tile);
    b.addEventListener('click', function () { tileClick(tile.id); });
    tile.el = b;
    board.appendChild(b);
  });
  fitBoard();
}

function fitBoard() {
  const frame = el('mahjong-frame');
  const board = el('board');
  if (!frame || !board) return;
  const pad = 10;
  const available = Math.max(200, frame.clientWidth - pad * 2);
  const boardW = state.bounds.cols * STEP_X;
  const boardH = state.bounds.rows * STEP_Y;
  const scale = Math.min(1, available / boardW);
  board.style.transformOrigin = 'top left';
  board.style.transform = 'scale(' + scale + ')';
  board.style.position = 'absolute';
  board.style.left = '50%';
  board.style.marginLeft = (-(boardW * scale) / 2) + 'px';
  frame.style.height = Math.ceil(boardH * scale) + 'px';
}

function render() {
  if (!state) return;
  state.tiles.forEach(function (tile) {
    if (!tile.alive && tile.el) {
      tile.el.classList.add('gone');
    }
  });
  const remaining = aliveTiles().length;
  if (el('tiles')) el('tiles').textContent = String(remaining);
  if (el('moves')) el('moves').textContent = String(state.matched);
  if (el('time')) el('time').textContent = formatTime(state.elapsed);
  const best = getBest(state.diff);
  if (el('best')) el('best').textContent = best ? formatTime(best) : '—';
  updateHintText();
}

function updateHintText() {
  const hint = el('turn-hint');
  if (!hint) return;
  if (state.selected) hint.textContent = 'Pick a matching free tile…';
  else if (state.status === 'won') hint.textContent = 'Board cleared! 🎉';
  else hint.textContent = 'Tap two matching free tiles';
}

function clearHintClasses() {
  state.tiles.forEach(function (tile) { if (tile.el) tile.el.classList.remove('mj-hint'); });
}

function selectTile(tile) {
  if (state.selected === tile.id) {
    state.selected = null;
    if (tile.el) tile.el.classList.remove('mj-selected');
    updateHintText();
    return;
  }
  if (state.selected == null) {
    state.selected = tile.id;
    if (tile.el) {
      tile.el.classList.remove('mj-wrong');
      tile.el.classList.add('mj-selected');
    }
    updateHintText();
    return;
  }
  const first = state.tiles.find(function (t) { return t.id === state.selected; });
  if (!first || !first.alive) {
    state.selected = tile.id;
    render();
    return;
  }
  if (facesMatch(first.face, tile.face) && isFree(first) && isFree(tile)) {
    matchPair(first, tile);
    return;
  }
  if (tile.el) {
    tile.el.classList.add('mj-wrong');
    setTimeout(function () { if (tile.el) tile.el.classList.remove('mj-wrong'); }, 420);
  }
  if (first.el) {
    first.el.classList.remove('mj-selected');
    first.el.classList.add('mj-wrong');
    setTimeout(function () { if (first.el) first.el.classList.remove('mj-wrong'); }, 420);
  }
  state.selected = null;
  setMessage(isFree(first) && isFree(tile) ? 'Those two tiles do not match.' : 'One of those tiles is blocked.');
  updateHintText();
}

function matchPair(a, b) {
  clearHintClasses();
  state.selected = null;
  a.alive = false;
  b.alive = false;
  state.moves++;
  state.matched = state.moves;
  if (a.el) a.el.classList.remove('mj-selected');
  render();
  state.tiles.forEach(function (tile) {
    if (!tile.alive && tile.el) {
      tile.el.classList.add('gone');
      setTimeout(function () {
        if (tile.el && tile.el.parentNode) tile.el.parentNode.removeChild(tile.el);
      }, 260);
    }
  });
  if (aliveTiles().length === 0) {
    winGame();
    return;
  }
  setMessage('Pair cleared!' + (movesLeftNote()));
  scheduleNoMovesCheck();
}

function movesLeftNote() {
  const pair = findFreePair();
  return pair ? ' Keep going — ' + aliveTiles().length + ' tiles left.' : '';
}

function scheduleNoMovesCheck() {
  clearTimeout(state.idleTimer);
  state.idleTimer = setTimeout(function () {
    if (!state || state.status !== 'playing') return;
    if (aliveTiles().length > 0 && !findFreePair()) {
      setMessage('No free pairs left — shuffling the tiles for you!');
      shuffleRemaining();
    }
  }, 900);
}

function findHint() {
  const pair = findFreePair();
  if (!pair) return null;
  return pair;
}

function useHint() {
  if (!state || state.status !== 'playing') return;
  const pair = findHint();
  clearHintClasses();
  if (!pair) {
    setMessage('No free pair right now — shuffle!');
    return;
  }
  pair.forEach(function (tile) {
    if (tile.el) tile.el.classList.add('mj-hint');
  });
  setMessage('Hint: try these two tiles.');
  state.hints++;
  setTimeout(clearHintClasses, 2600);
}

function shuffleRemaining() {
  if (!state || state.status !== 'playing') return;
  const alive = aliveTiles();
  if (alive.length < 2) return;
  alive.forEach(function (tile) { tile.face = null; });
  assignSolvableFaces(alive, state.pairPool);
  alive.forEach(applyFaceToElement);
  state.selected = null;
  state.shuffles++;
  clearHintClasses();
  if (state.tiles.length) state.tiles.forEach(function (tile) { if (tile.el) tile.el.classList.remove('mj-selected'); });
  render();
  setMessage('Tiles shuffled! ' + state.shuffles + ' shuffle' + (state.shuffles === 1 ? '' : 's') + ' used.');
  scheduleNoMovesCheck();
}

function winGame() {
  state.status = 'won';
  clearInterval(timer);
  timer = 0;
  state.elapsed = Math.floor((Date.now() - state.startTime) / 1000);
  const best = recordBest(state.diff, state.elapsed);
  render();
  setMessage('🎉 Board cleared in ' + formatTime(state.elapsed) + (best ? ' — new best!' : '!'));
  if (window.burstConfetti) window.burstConfetti(80);
  if (window.showModal) {
    window.showModal('🎉 Board Cleared!', 'You matched every tile in ' + formatTime(state.elapsed) + ' with ' + state.shuffles + ' shuffle' + (state.shuffles === 1 ? '' : 's') + '. Best time for this layout: ' + formatTime(getBest(state.diff)) + '.', 'Play Again', function () { init(state.diff); });
  }
}

function tick() {
  if (!state || state.status !== 'playing') return;
  state.elapsed = Math.floor((Date.now() - state.startTime) / 1000);
  if (el('time')) el('time').textContent = formatTime(state.elapsed);
}

function tileClick(id) {
  if (!state || state.status !== 'playing') return;
  const tile = state.tiles.find(function (t) { return t.id === id; });
  if (!tile || !tile.alive) return;
  if (!isFree(tile)) {
    if (tile.el) {
      tile.el.classList.add('mj-wrong');
      setTimeout(function () { if (tile.el) tile.el.classList.remove('mj-wrong'); }, 420);
    }
    setMessage('That tile is blocked — free it from above or the sides first.');
    return;
  }
  selectTile(tile);
}

function init(diff) {
  if (timer) clearInterval(timer);
  if (state && state.idleTimer) clearTimeout(state.idleTimer);
  const key = diff in DIFFS ? diff : 'medium';
  const cfg = DIFFS[key];
  const layout = LAYOUTS[cfg.layout];
  const bounds = layoutBounds(layout);
  const tiles = buildPositions(layout);
  const pairPool = makePairPool();
  const pairsNeeded = Math.floor(tiles.length / 2);
  const selectedPairs = pairPool.slice(0, pairsNeeded);
  assignSolvableFaces(tiles, selectedPairs);
  state = {
    diff: key,
    layout: cfg.layout,
    bounds: bounds,
    tiles: tiles,
    pairPool: pairPool,
    selected: null,
    moves: 0,
    matched: 0,
    shuffles: 0,
    hints: 0,
    elapsed: 0,
    startTime: Date.now(),
    status: 'playing',
    idleTimer: 0
  };
  buildBoard();
  render();
  setMessage('Tap two matching free tiles — clear every one!');
  updateHintText();
  timer = setInterval(tick, 1000);
  const hint = el('hint-btn');
  if (hint && !hint._bound) {
    hint._bound = true;
    hint.addEventListener('click', useHint);
  }
  const shuffle = el('shuffle-btn');
  if (shuffle && !shuffle._bound) {
    shuffle._bound = true;
    shuffle.addEventListener('click', shuffleRemaining);
  }
  if (!window._fitBoardBound) {
    window._fitBoardBound = true;
    window.addEventListener('resize', fitBoard);
  }
}

initGameFrame({
  title: 'Mahjong Solitaire',
  emoji: '🀄',
  difficulties: [
    { value: 'easy', label: 'Easy' },
    { value: 'medium', label: 'Medium' },
    { value: 'hard', label: 'Hard' }
  ],
  defaultDifficulty: 'easy',
  onDifficulty: function (diff) { init(diff); },
  onRestart: function () { init(state ? state.diff : 'medium'); }
});

init('easy');
