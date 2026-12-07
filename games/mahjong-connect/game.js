'use strict';

/* Mahjong Connect — match identical tiles with a path of at most two turns. */

const BEST_KEY = 'best-mahjong-connect';
const DIFFS = {
  easy: { cols: 8, rows: 6, hints: 4 },
  medium: { cols: 10, rows: 8, hints: 3 },
  hard: { cols: 12, rows: 8, hints: 2 }
};

const SUITS = {
  tong: { label: '筒', color: '#2f6db3' },
  tiao: { label: '条', color: '#2e8b57' },
  wan: { label: '萬', color: '#c0392b' },
  wind: { color: '#6b5bd2' },
  dragon: { color: '#d4881f' }
};

const WINDS = ['東', '南', '西', '北'];
const DRAGONS = ['中', '發', '白'];

const KINDS = (function () {
  const list = [];
  ['tong', 'tiao', 'wan'].forEach(function (suit) {
    for (let rank = 1; rank <= 9; rank++) list.push({ id: suit + rank, suit: suit, rank: rank });
  });
  WINDS.forEach(function (ch) { list.push({ id: 'wind' + ch, suit: 'wind', glyph: ch }); });
  DRAGONS.forEach(function (ch) { list.push({ id: 'dragon' + ch, suit: 'dragon', glyph: ch }); });
  return list;
})();

const KIND_MAP = {};
KINDS.forEach(function (k) { KIND_MAP[k.id] = k; });

let state = null;
let els = null;
let layoutUnit = 0;

function init(diff) {
  const cfg = DIFFS[diff] || DIFFS.medium;
  const pairs = Math.floor((cfg.cols * cfg.rows) / 2);
  const deck = buildDeck(pairs);

  state = {
    diff: diff in DIFFS ? diff : 'medium',
    cfg: cfg,
    cols: cfg.cols,
    rows: cfg.rows,
    C: cfg.cols + 2,
    R: cfg.rows + 2,
    grid: [],
    tiles: [],
    selected: null,
    score: 0,
    hints: cfg.hints,
    best: Number(localStorage.getItem(BEST_KEY)) || 0,
    status: 'playing',
    left: cfg.cols * cfg.rows,
    startedAt: Date.now()
  };

  for (let r = 0; r < state.R; r++) state.grid.push(new Array(state.C).fill(null));
  let index = 0;
  for (let r = 1; r <= state.rows; r++) {
    for (let c = 1; c <= state.cols; c++) {
      const kindId = deck[index++];
      const tile = { id: index, kind: kindId, r: r, c: c, el: null, gone: false };
      state.grid[r][c] = tile;
      state.tiles.push(tile);
    }
  }

  buildBoard();
  layout();
  updateStats();
  setMessage('Find two identical tiles and link them!');
  initGameFrame({
    title: '🀄 Mahjong Connect',
    difficulty: [
      { value: 'easy', label: 'Easy 8×6', default: true },
      { value: 'medium', label: 'Medium 10×8' },
      { value: 'hard', label: 'Hard 12×8' }
    ],
    onRestart: function () { init(state.diff); },
    onDifficulty: function (d) { init(d); }
  });
}

function buildDeck(pairs) {
  const kinds = KINDS.slice();
  for (let i = kinds.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = kinds[i];
    kinds[i] = kinds[j];
    kinds[j] = tmp;
  }
  const deck = [];
  for (let i = 0; i < pairs; i++) {
    const kind = kinds[i % kinds.length];
    deck.push(kind.id, kind.id);
  }
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = deck[i];
    deck[i] = deck[j];
    deck[j] = tmp;
  }
  return deck;
}

function buildBoard() {
  const stage = document.querySelector('.mahjong-connect-stage');
  const board = document.getElementById('board');
  if (!stage || !board) return;

  board.innerHTML = '';
  els = { stage: stage, board: board, message: document.getElementById('message') };

  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'mjc-lines');
  svg.setAttribute('viewBox', '0 0 ' + state.C + ' ' + state.R);
  svg.setAttribute('preserveAspectRatio', 'none');
  board.appendChild(svg);
  els.svg = svg;

  state.tiles.forEach(function (tile) {
    const btn = document.createElement('button');
    btn.className = 'mjc-tile';
    btn.type = 'button';
    btn.dataset.tile = String(tile.id);
    btn.innerHTML = tileFace(tile.kind);
    btn.addEventListener('click', function () { selectTile(tile); });
    board.appendChild(btn);
    tile.el = btn;
  });

  window.addEventListener('resize', debounce(layout, 120));
}

function debounce(fn, wait) {
  let timer = 0;
  return function () {
    clearTimeout(timer);
    timer = setTimeout(fn, wait);
  };
}

function tileFace(kindId) {
  const kind = KIND_MAP[kindId];
  const suit = SUITS[kind.suit];
  const main = kind.glyph || String(kind.rank);
  const sub = kind.glyph ? suit.label || '' : suit.label;
  return '<span class="mjc-face" style="color:' + suit.color + '">' +
    '<span class="mjc-rank">' + main + '</span>' +
    (sub ? '<span class="mjc-suit">' + sub + '</span>' : '') +
    '</span>';
}

function layout() {
  if (!state || !els) return;
  const board = els.board;
  const stage = els.stage;
  const width = Math.max(240, board.clientWidth || stage.clientWidth - 20);
  const unit = width / state.C;
  layoutUnit = unit;
  board.style.height = (unit * state.R) + 'px';
  els.svg.setAttribute('viewBox', '0 0 ' + state.C + ' ' + state.R);

  state.tiles.forEach(function (tile) {
    if (tile.gone) return;
    const el = tile.el;
    const pad = unit * 0.05;
    el.style.left = ((tile.c) * unit + pad) + 'px';
    el.style.top = ((tile.r) * unit + pad) + 'px';
    el.style.width = (unit - pad * 2) + 'px';
    el.style.height = (unit - pad * 2) + 'px';
    el.style.fontSize = Math.max(8, unit * 0.42) + 'px';
  });
}

function selectTile(tile) {
  if (!state || state.status !== 'playing' || tile.gone) return;
  const prev = state.selected;

  if (prev === tile) {
    tile.el.classList.remove('mjc-selected');
    state.selected = null;
    return;
  }

  if (!prev) {
    state.selected = tile;
    tile.el.classList.add('mjc-selected');
    return;
  }

  prev.el.classList.remove('mjc-selected');
  state.selected = null;

  if (prev.kind !== tile.kind) {
    shake(tile);
    setMessage('Those tiles do not match — look for the same face!');
    tile.el.classList.add('mjc-selected');
    state.selected = tile;
    return;
  }

  const path = findPath(prev, tile);
  if (!path) {
    shake(tile);
    setMessage('No link — a path can only bend twice. Try another pair!');
    return;
  }

  linkTiles(prev, tile, path);
}

function linkTiles(a, b, path) {
  drawPath(path);
  a.gone = true;
  b.gone = true;
  state.grid[a.r][a.c] = null;
  state.grid[b.r][b.c] = null;
  state.left -= 2;
  state.score += 10;
  a.el.classList.add('mjc-matched');
  b.el.classList.add('mjc-matched');
  const left = a.el;
  const right = b.el;
  setTimeout(function () {
    left.remove();
    right.remove();
  }, 300);

  recordBest();
  updateStats();
  setMessage('Nice link! +10');

  if (state.left === 0) {
    win();
  } else if (!hasMove()) {
    setMessage('No moves left — shuffling the tiles…');
    setTimeout(function () {
      if (state && state.status === 'playing') shuffleTiles(true);
    }, 650);
  }
}

function win() {
  state.status = 'won';
  const bonus = 100 + state.hints * 15;
  state.score += bonus;
  recordBest();
  updateStats();
  burstConfetti();
  const seconds = Math.round((Date.now() - state.startedAt) / 1000);
  setMessage('Board cleared! +' + bonus + ' bonus');
  showModal('🀄 Board Cleared!', 'You matched every tile in ' + seconds + 's with a score of ' + state.score + '. Best ' + state.best + '!');
}

function shake(tile) {
  const el = tile.el;
  el.classList.remove('mjc-shake');
  void el.offsetWidth;
  el.classList.add('mjc-shake');
  setTimeout(function () { el.classList.remove('mjc-shake'); }, 420);
}

function isFree(r, c) {
  if (r < 0 || c < 0 || r >= state.R || c >= state.C) return false;
  return state.grid[r][c] === null;
}

function rowClear(r, from, to) {
  const step = from < to ? 1 : -1;
  for (let c = from + step; c !== to; c += step) {
    if (!isFree(r, c)) return false;
  }
  return true;
}

function colClear(c, from, to) {
  const step = from < to ? 1 : -1;
  for (let r = from + step; r !== to; r += step) {
    if (!isFree(r, c)) return false;
  }
  return true;
}

function findPath(a, b) {
  if (a.r === b.r && rowClear(a.r, a.c, b.c)) return [{ r: a.r, c: a.c }, { r: b.r, c: b.c }];
  if (a.c === b.c && colClear(a.c, a.r, b.r)) return [{ r: a.r, c: a.c }, { r: b.r, c: b.c }];

  const cornerA = { r: a.r, c: b.c };
  if (isFree(cornerA.r, cornerA.c) && rowClear(a.r, a.c, cornerA.c) && colClear(cornerA.c, cornerA.r, b.r)) {
    return [{ r: a.r, c: a.c }, cornerA, { r: b.r, c: b.c }];
  }
  const cornerB = { r: b.r, c: a.c };
  if (isFree(cornerB.r, cornerB.c) && colClear(a.c, a.r, cornerB.r) && rowClear(cornerB.r, cornerB.c, b.c)) {
    return [{ r: a.r, c: a.c }, cornerB, { r: b.r, c: b.c }];
  }

  for (let c = 0; c < state.C; c++) {
    const p1 = { r: a.r, c: c };
    const p2 = { r: b.r, c: c };
    if (!isFree(p1.r, p1.c) || !isFree(p2.r, p2.c)) continue;
    if (c === a.c || c === b.c) continue;
    if (rowClear(a.r, a.c, c) && colClear(c, a.r, b.r) && rowClear(b.r, c, b.c)) {
      return [{ r: a.r, c: a.c }, p1, p2, { r: b.r, c: b.c }];
    }
  }

  for (let r = 0; r < state.R; r++) {
    const p1 = { r: r, c: a.c };
    const p2 = { r: r, c: b.c };
    if (!isFree(p1.r, p1.c) || !isFree(p2.r, p2.c)) continue;
    if (r === a.r || r === b.r) continue;
    if (colClear(a.c, a.r, r) && rowClear(r, a.c, b.c) && colClear(b.c, r, b.r)) {
      return [{ r: a.r, c: a.c }, p1, p2, { r: b.r, c: b.c }];
    }
  }

  return null;
}

function drawPath(path) {
  if (!els || !els.svg) return;
  const pts = path.map(function (p) { return (p.c + 0.5) + ',' + (p.r + 0.5); }).join(' ');
  const poly = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
  poly.setAttribute('points', pts);
  poly.setAttribute('class', 'mjc-path');
  els.svg.appendChild(poly);
  path.forEach(function (p) {
    const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    dot.setAttribute('cx', p.c + 0.5);
    dot.setAttribute('cy', p.r + 0.5);
    dot.setAttribute('r', '0.34');
    dot.setAttribute('class', 'mjc-path-dot');
    els.svg.appendChild(dot);
  });
  setTimeout(function () {
    Array.prototype.slice.call(els.svg.querySelectorAll('.mjc-path, .mjc-path-dot')).forEach(function (n) {
      if (n.parentNode) n.parentNode.removeChild(n);
    });
  }, 700);
}

function tilesByKind() {
  const groups = {};
  state.tiles.forEach(function (tile) {
    if (tile.gone) return;
    if (!groups[tile.kind]) groups[tile.kind] = [];
    groups[tile.kind].push(tile);
  });
  return groups;
}

function findAnyPair() {
  const groups = tilesByKind();
  for (const kind in groups) {
    const list = groups[kind];
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        if (findPath(list[i], list[j])) return [list[i], list[j]];
      }
    }
  }
  return null;
}

function hasMove() { return findAnyPair() !== null; }

function hint() {
  if (!state || state.status !== 'playing') return;
  if (state.hints <= 0) {
    setMessage('No hints left — trust your eyes!');
    return;
  }
  const pair = findAnyPair();
  if (!pair) {
    setMessage('No moves — shuffling!');
    shuffleTiles(true);
    return;
  }
  state.hints -= 1;
  updateStats();
  pair.forEach(function (tile) {
    const el = tile.el;
    el.classList.add('mjc-hint');
    setTimeout(function () { el.classList.remove('mjc-hint'); }, 1700);
  });
  setMessage('Hint: these two tiles can link!');
}

function shuffleTiles(auto) {
  if (!state || state.status !== 'playing') return;
  const remaining = state.tiles.filter(function (tile) { return !tile.gone; });
  if (!remaining.length) return;
  const kinds = remaining.map(function (tile) { return tile.kind; });

  let tries = 0;
  do {
    for (let i = kinds.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = kinds[i];
      kinds[i] = kinds[j];
      kinds[j] = tmp;
    }
    remaining.forEach(function (tile, i) {
      tile.kind = kinds[i];
      tile.el.innerHTML = tileFace(tile.kind);
    });
    tries++;
  } while (!hasMove() && tries < 40);

  state.selected = null;
  remaining.forEach(function (tile) { tile.el.classList.remove('mjc-selected'); });
  setMessage(auto ? 'No moves — tiles shuffled, keep going!' : 'Tiles shuffled!');
}

function setMessage(text) {
  if (els && els.message) els.message.textContent = text;
}

function updateStats() {
  const score = document.getElementById('score');
  const left = document.getElementById('left');
  const hintsEl = document.getElementById('hints');
  const best = document.getElementById('best');
  if (score) score.textContent = state.score;
  if (left) left.textContent = state.left;
  if (hintsEl) hintsEl.textContent = state.hints;
  if (best) best.textContent = state.best > 0 ? state.best : '—';
}

function recordBest() {
  if (state.score > state.best) {
    state.best = state.score;
    localStorage.setItem(BEST_KEY, String(state.best));
  }
  updateStats();
}

function initGame() {
  const hintBtn = document.getElementById('hint-btn');
  const shuffleBtn = document.getElementById('shuffle-btn');
  if (hintBtn) hintBtn.addEventListener('click', hint);
  if (shuffleBtn) shuffleBtn.addEventListener('click', function () { shuffleTiles(false); });
  init('easy');
}

initGame();
