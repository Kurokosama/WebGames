/* ============================================================
   Bejeweled — match-3 gem swapping for Kids Game Land
   ============================================================ */
(function () {
  'use strict';

  const BEST_KEY = 'best-bejeweled';

  const GEMS = [
    { id: 0, emoji: '🍎', name: 'Apple' },
    { id: 1, emoji: '🍇', name: 'Grape' },
    { id: 2, emoji: '🍋', name: 'Lemon' },
    { id: 3, emoji: '🍊', name: 'Orange' },
    { id: 4, emoji: '🫐', name: 'Berry' },
    { id: 5, emoji: '🍒', name: 'Cherry' }
  ];

  const DIFFS = {
    easy:   { time: 90, types: 5, mult: 1.0,  label: 'Easy' },
    medium: { time: 80, types: 6, mult: 1.15, label: 'Medium' },
    hard:   { time: 70, types: 6, mult: 1.3,  label: 'Hard' }
  };

  const $ = (id) => document.getElementById(id);
  const els = {
    canvas: null,
    board: $('board'),
    score: $('stat-score'),
    gems: $('stat-gems'),
    time: $('stat-time'),
    best: $('stat-best'),
    hint: $('hint'),
    modal: $('modal'),
    modalTitle: $('modal-title'),
    modalText: $('modal-text'),
    modalBtn: $('modal-btn'),
    restartBtn: $('restart-btn')
  };

  const state = {
    status: 'idle',
    difficulty: 'easy',
    cfg: DIFFS.easy,
    size: 8,
    board: [],
    score: 0,
    best: 0,
    timeLeft: 90,
    selected: -1,
    busy: false,
    gemsCleared: 0,
    combo: 0,
    raf: 0,
    lastTs: 0,
    cells: []
  };

  function readBest() {
    try { return parseInt(localStorage.getItem(BEST_KEY) || '0', 10) || 0; } catch (err) { return 0; }
  }
  function saveBest() {
    try { localStorage.setItem(BEST_KEY, String(state.best)); } catch (err) { /* ignore */ }
  }

  function randomGem() {
    return Math.floor(Math.random() * state.cfg.types);
  }

  const idx = (r, c) => r * state.size + c;
  const rowOf = (i) => Math.floor(i / state.size);
  const colOf = (i) => i % state.size;

  function runOfThree(b, r, c, dr, dc) {
    const v = b[idx(r, c)];
    if (v < 0) return false;
    for (let k = 1; k <= 2; k++) {
      const rr = r + dr * k;
      const cc = c + dc * k;
      if (rr < 0 || rr >= state.size || cc < 0 || cc >= state.size) return false;
      if (b[idx(rr, cc)] !== v) return false;
    }
    return true;
  }

  function buildBoard() {
    const size = state.size;
    let tries = 0;
    do {
      const b = new Array(size * size).fill(-1);
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
          let gem;
          let guard = 0;
          do {
            gem = randomGem();
            guard += 1;
          } while (guard < 20 && ((c >= 2 && b[idx(r, c - 1)] === gem && b[idx(r, c - 2)] === gem) ||
            (r >= 2 && b[idx(r - 1, c)] === gem && b[idx(r - 2, c)] === gem)));
          b[idx(r, c)] = gem;
        }
      }
      state.board = b;
      tries += 1;
    } while (tries < 12 && !hasPossibleMove());
  }

  function hasPossibleMove() {
    const size = state.size;
    const swapCheck = (a, b) => {
      const tmp = state.board[a];
      state.board[a] = state.board[b];
      state.board[b] = tmp;
      const found = findMatches().size > 0;
      state.board[b] = state.board[a];
      state.board[a] = tmp;
      return found;
    };
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const i = idx(r, c);
        if (c + 1 < size && swapCheck(i, idx(r, c + 1))) return true;
        if (r + 1 < size && swapCheck(i, idx(r + 1, c))) return true;
      }
    }
    return false;
  }

  function findMatches() {
    const size = state.size;
    const b = state.board;
    const matches = new Set();
    for (let r = 0; r < size; r++) {
      let run = 1;
      for (let c = 1; c <= size; c++) {
        const same = c < size && b[idx(r, c)] >= 0 && b[idx(r, c)] === b[idx(r, c - 1)];
        if (same) run += 1;
        else {
          if (run >= 3) for (let k = c - run; k < c; k++) matches.add(idx(r, k));
          run = 1;
        }
      }
    }
    for (let c = 0; c < size; c++) {
      let run = 1;
      for (let r = 1; r <= size; r++) {
        const same = r < size && b[idx(r, c)] >= 0 && b[idx(r, c)] === b[idx(r - 1, c)];
        if (same) run += 1;
        else {
          if (run >= 3) for (let k = r - run; k < r; k++) matches.add(idx(k, c));
          run = 1;
        }
      }
    }
    return matches;
  }

  function collapseBoard() {
    const size = state.size;
    for (let c = 0; c < size; c++) {
      const kept = [];
      for (let r = size - 1; r >= 0; r--) {
        const v = state.board[idx(r, c)];
        if (v >= 0) kept.push(v);
      }
      for (let r = size - 1; r >= 0; r--) {
        const k = size - 1 - r;
        state.board[idx(r, c)] = k < kept.length ? kept[k] : randomGem();
      }
    }
  }

  function resolveBoard() {
    let cascades = 0;
    for (let pass = 0; pass < 30; pass++) {
      const matches = findMatches();
      if (matches.size === 0) break;
      cascades += 1;
      state.combo = cascades;
      const gained = Math.round(matches.size * 10 * cascades * state.cfg.mult);
      state.score += gained;
      state.gemsCleared += matches.size;
      matches.forEach((i) => { state.board[i] = -1; });
      collapseBoard();
      render();
      flash(Math.min(cascades, 4));
    }
    state.combo = 0;
    return cascades;
  }

  function flash(n) {
    if (els.hint && n > 1) {
      els.hint.textContent = `Cascade x${n}! +${n * 10}% bonus`;
      setTimeout(() => { if (els.hint) els.hint.textContent = 'Tap a gem, then tap a neighbour to swap. Line up 3 or more of the same colour!'; }, 700);
    }
  }

  function flashCell(i) {
    const cell = state.cells[i];
    if (!cell) return;
    cell.classList.add('pop');
    setTimeout(() => { try { cell.classList.remove('pop'); } catch (e) { /* ignore */ } }, 160);
  }

  function render() {
    const boardEl = els.board;
    if (!boardEl) return;
    boardEl.innerHTML = '';
    state.cells = [];
    const frag = document.createDocumentFragment();
    for (let i = 0; i < state.board.length; i++) {
      const gem = GEMS[Math.max(0, state.board[i])];
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = 'gem-cell' + (state.selected === i ? ' sel' : '');
      cell.dataset.index = String(i);
      cell.setAttribute('aria-label', `Gem ${i + 1}`);
      cell.textContent = gem ? gem.emoji : '💎';
      cell.addEventListener('click', () => onCellClick(i));
      frag.appendChild(cell);
      state.cells.push(cell);
    }
    boardEl.appendChild(frag);
  }

  function updateHud() {
    if (els.score) els.score.textContent = String(state.score);
    if (els.gems) els.gems.textContent = String(state.gemsCleared);
    if (els.time) els.time.textContent = `${Math.max(0, Math.ceil(state.timeLeft))}s`;
    if (els.best) els.best.textContent = String(state.best);
  }

  function adjacent(a, b) {
    const dr = Math.abs(rowOf(a) - rowOf(b));
    const dc = Math.abs(colOf(a) - colOf(b));
    return (dr === 1 && dc === 0) || (dr === 0 && dc === 1);
  }

  function trySwap(a, b) {
    if (state.status !== 'playing' || state.busy || !adjacent(a, b)) return false;
    const b0 = state.board[a];
    const b1 = state.board[b];
    state.board[a] = b1;
    state.board[b] = b0;
    state.busy = true;
    if (findMatches().size <= 0) {
      state.board[b] = b1;
      state.board[a] = b0;
      state.busy = false;
      render();
      return false;
    }
    state.selected = -1;
    resolveBoard();
    state.busy = false;
    updateHud();
    render();
    if (!hasPossibleMove()) reshuffle();
    return true;
  }

  function onCellClick(i) {
    if (state.status !== 'playing' || state.busy) return;
    if (state.selected < 0) {
      state.selected = i;
      render();
      return;
    }
    if (state.selected === i) {
      state.selected = -1;
      render();
      return;
    }
    if (adjacent(state.selected, i)) {
      trySwap(state.selected, i);
    } else {
      state.selected = i;
      render();
    }
  }

  function reshuffle() {
    const size = state.size;
    let guard = 0;
    do {
      for (let i = state.board.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const t = state.board[i];
        state.board[i] = state.board[j];
        state.board[j] = t;
      }
      guard += 1;
    } while (guard < 10 && (findMatches().size > 0 || !hasPossibleMove()));
    render();
  }

  function finish() {
    if (state.status !== 'playing') return;
    state.status = 'over';
    if (state.score > state.best) {
      state.best = state.score;
      saveBest();
    }
    updateHud();
    if (state.score >= 900) {
      if (window.burstConfetti) { try { window.burstConfetti(); } catch (e) { /* ignore */ } }
    }
    const title = state.score >= 900 ? '🏆 Jewel Master!' : state.score >= 450 ? '🎉 Brilliant Match!' : '💎 Nice Sparkle!';
    const text = `You scored ${state.score} points and matched ${state.gemsCleared} gems!`;
    if (els.modalTitle) els.modalTitle.textContent = title;
    if (els.modalText) els.modalText.textContent = text;
    if (window.showModal) {
      try { window.showModal(title, text, 'Play Again', () => init(state.difficulty)); } catch (e) { /* ignore */ }
    }
    render();
    updateHud();
  }

  function start() {
    state.status = 'playing';
    state.score = 0;
    state.gemsCleared = 0;
    state.timeLeft = state.cfg.time;
    state.selected = -1;
    state.busy = false;
    if (window.hideModal) { try { window.hideModal(); } catch (e) { /* ignore */ } }
    buildBoard();
    render();
    updateHud();
    if (els.hint) els.hint.textContent = 'Tap a gem, then tap a neighbour to swap. Line up 3 or more of the same colour!';
  }

  function init(difficulty) {
    state.difficulty = DIFFS[difficulty] ? difficulty : 'easy';
    state.cfg = DIFFS[state.difficulty];
    state.size = 8;
    state.best = Math.max(readBest(), state.best);
    start();
  }

  function update(dt) {
    if (state.status !== 'playing') return;
    state.timeLeft -= dt;
    if (state.timeLeft <= 0) {
      state.timeLeft = 0;
      updateHud();
      finish();
      return;
    }
    updateHud();
  }

  function loop(ts) {
    if (!state.lastTs) state.lastTs = ts;
    const dt = Math.min(0.1, (ts - state.lastTs) / 1000);
    state.lastTs = ts;
    update(dt);
    state.raf = requestAnimationFrame(loop);
  }

  function setup() {
    state.best = readBest();
    render();
    updateHud();
    initGameFrame({
      title: 'Bejeweled',
      emoji: '💎',
      difficulties: [
        { value: 'easy', label: 'Easy' },
        { value: 'medium', label: 'Medium' },
        { value: 'hard', label: 'Hard' }
      ],
      defaultDifficulty: 'easy',
      onDifficulty: init,
      onRestart: () => init(state.difficulty)
    });
    if (els.modalBtn) els.modalBtn.addEventListener('click', () => init(state.difficulty));
    init('easy');
    state.lastTs = 0;
    state.raf = requestAnimationFrame(loop);
  }

  window.__bj = {
    state: state, init: init, start: start, update: update, finish: finish,
    trySwap: trySwap, onCellClick: onCellClick, findMatches: findMatches,
    resolveBoard: resolveBoard, hasPossibleMove: hasPossibleMove, buildBoard: buildBoard,
    collapseBoard: collapseBoard, reshuffle: reshuffle,
    cfg: DIFFS, GEMS: GEMS, size: state.size
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', setup);
  } else {
    setup();
  }
})();
