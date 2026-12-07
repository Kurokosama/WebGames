/* ============================================================
   Sandbox — falling-sand play box for Kids Game Land
   ============================================================ */
(function () {
  'use strict';

  const BEST_KEY = 'best-sandbox';
  const EMPTY = 0;
  const SAND = 1;
  const WATER = 2;
  const STONE = 3;
  const PLANT = 4;
  const ERASER = 5;

  const COLS = 180;
  const ROWS = 108;
  const CELL = 5;

  const MATERIALS = [
    { id: SAND, name: 'Sand', emoji: '🏖️', color: [232, 195, 106] },
    { id: WATER, name: 'Water', emoji: '💧', color: [74, 159, 232] },
    { id: STONE, name: 'Stone', emoji: '🪨', color: [136, 143, 153] },
    { id: PLANT, name: 'Plant', emoji: '🌱', color: [77, 175, 74] },
    { id: ERASER, name: 'Erase', emoji: '🧽', color: [29, 26, 36] }
  ];

  const DIFFS = {
    easy:   { time: 90, mult: 1.0,  grow: 0.02, label: 'Easy' },
    medium: { time: 80, mult: 1.15, grow: 0.032, label: 'Medium' },
    hard:   { time: 70, mult: 1.3,  grow: 0.045, label: 'Hard' }
  };

  const $ = (id) => document.getElementById(id);
  const els = {
    canvas: $('game-canvas'),
    palette: $('palette'),
    time: $('stat-time'),
    grains: $('stat-grains'),
    score: $('stat-score'),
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
    cells: new Uint8Array(COLS * ROWS),
    moved: new Uint8Array(COLS * ROWS),
    material: SAND,
    brush: 4,
    placed: 0,
    score: 0,
    best: 0,
    timeLeft: 90,
    acc: 0,
    painting: false,
    raf: 0,
    lastTs: 0,
    toolBtns: []
  };

  let ctx = null;
  let off = null;
  let offCtx = null;
  let img = null;

  function readBest() {
    try { return parseInt(localStorage.getItem(BEST_KEY) || '0', 10) || 0; } catch (err) { return 0; }
  }
  function saveBest() {
    try { localStorage.setItem(BEST_KEY, String(state.best)); } catch (err) { /* ignore */ }
  }

  function updateHud() {
    if (els.time) els.time.textContent = `${Math.max(0, Math.ceil(state.timeLeft))}s`;
    if (els.grains) els.grains.textContent = String(state.placed);
    if (els.score) els.score.textContent = String(state.score);
    if (els.best) els.best.textContent = String(state.best);
  }

  function inBounds(x, y) {
    return x >= 0 && x < COLS && y >= 0 && y < ROWS;
  }

  function idx(x, y) {
    return y * COLS + x;
  }

  function placeAt(cx, cy) {
    if (state.status !== 'running') return 0;
    const r = state.brush;
    let changed = 0;
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (dx * dx + dy * dy > r * r) continue;
        const x = cx + dx;
        const y = cy + dy;
        if (!inBounds(x, y)) continue;
        const i = idx(x, y);
        const val = state.material === ERASER ? EMPTY : state.material;
        if (state.cells[i] === val) continue;
        state.cells[i] = val;
        if (state.material !== ERASER) changed += 1;
      }
    }
    if (changed > 0) {
      state.placed += changed;
      state.score += changed;
      updateHud();
    }
    return changed;
  }

  function hasWaterNear(x, y) {
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];
    for (let k = 0; k < dirs.length; k++) {
      const nx = x + dirs[k][0];
      const ny = y + dirs[k][1];
      if (inBounds(nx, ny) && state.cells[idx(nx, ny)] === WATER) return true;
    }
    return false;
  }

  function findWaterNear(x, y) {
    const dirs = [[0, 1], [1, 0], [-1, 0], [0, -1], [1, 1], [-1, 1]];
    for (let k = 0; k < dirs.length; k++) {
      const nx = x + dirs[k][0];
      const ny = y + dirs[k][1];
      if (inBounds(nx, ny) && state.cells[idx(nx, ny)] === WATER) return idx(nx, ny);
    }
    return -1;
  }

  function moveCell(i, nx, ny, value, moved) {
    const j = idx(nx, ny);
    const dest = state.cells[j];
    state.cells[i] = dest === EMPTY ? EMPTY : (value === SAND && dest === WATER ? WATER : EMPTY);
    state.cells[j] = value;
    moved[j] = 1;
    return true;
  }

  function step() {
    const moved = state.moved;
    moved.fill(0);
    const growChance = state.cfg.grow;
    for (let y = ROWS - 1; y >= 0; y--) {
      const dir = Math.random() < 0.5 ? 1 : -1;
      for (let k = 0; k < COLS; k++) {
        const x = dir === 1 ? k : COLS - 1 - k;
        const i = idx(x, y);
        if (moved[i]) continue;
        const m = state.cells[i];
        if (m === EMPTY || m === STONE) continue;

        if (m === SAND) {
          if (y + 1 < ROWS) {
            const below = state.cells[idx(x, y + 1)];
            if (below === EMPTY || below === WATER) { moveCell(i, x, y + 1, SAND, moved); continue; }
          }
          const d1 = Math.random() < 0.5 ? -1 : 1;
          let done = false;
          for (let s = 0; s < 2 && !done; s++) {
            const dx = s === 0 ? d1 : -d1;
            const nx = x + dx;
            if (nx < 0 || nx >= COLS || y + 1 >= ROWS) continue;
            const j = idx(nx, y + 1);
            if (state.cells[j] === EMPTY && !moved[j]) { moveCell(i, nx, y + 1, SAND, moved); done = true; }
          }
        } else if (m === WATER) {
          if (y + 1 < ROWS) {
            const j = idx(x, y + 1);
            if (state.cells[j] === EMPTY) { moveCell(i, x, y + 1, WATER, moved); continue; }
          }
          let done = false;
          for (let s = 0; s < 2 && !done; s++) {
            const dx = s === 0 ? dir : -dir;
            const nx = x + dx;
            if (nx < 0 || nx >= COLS) continue;
            const j = idx(nx, y);
            if (state.cells[j] === EMPTY && !moved[j]) { moveCell(i, nx, y, WATER, moved); done = true; }
          }
        } else if (m === PLANT) {
          if (y > 0 && Math.random() < growChance) {
            const above = idx(x, y - 1);
            if (state.cells[above] === EMPTY && hasWaterNear(x, y)) {
              state.cells[above] = PLANT;
              const w = findWaterNear(x, y);
              if (w >= 0) state.cells[w] = EMPTY;
            }
          }
        }
      }
    }
  }

  function paintFromEvent(ev) {
    if (!els.canvas) return;
    const rect = els.canvas.getBoundingClientRect();
    if (!rect || !rect.width) return;
    const x = Math.floor(((ev.clientX - rect.left) / rect.width) * COLS);
    const y = Math.floor(((ev.clientY - rect.top) / rect.height) * ROWS);
    placeAt(x, y);
  }

  function buildPalette() {
    if (!els.palette) return;
    els.palette.innerHTML = '';
    state.toolBtns = [];
    MATERIALS.forEach((mat) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = `${mat.emoji} ${mat.name}`;
      btn.dataset.material = String(mat.id);
      if (mat.id === state.material) btn.classList.add('active');
      btn.addEventListener('click', () => setMaterial(mat.id));
      els.palette.appendChild(btn);
      state.toolBtns.push(btn);
    });
  }

  function setMaterial(id) {
    const mat = MATERIALS.find((m) => m.id === id);
    if (!mat) return;
    state.material = id;
    state.toolBtns.forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.material) === id);
    });
  }

  function setBrush(size) {
    state.brush = Math.max(1, Math.min(9, size));
  }

  function clearBoard() {
    state.cells.fill(0);
  }

  function start() {
    state.status = 'running';
    state.placed = 0;
    state.score = 0;
    state.timeLeft = state.cfg.time;
    state.acc = 0;
    state.painting = false;
    clearBoard();
    if (window.hideModal) { try { window.hideModal(); } catch (e) { /* ignore */ } }
    if (els.hint) els.hint.textContent = 'Pick a material and draw! Sand tumbles, water flows and plants grow — shape the whole box your way.';
    buildPalette();
    updateHud();
  }

  function init(difficulty) {
    state.difficulty = DIFFS[difficulty] ? difficulty : 'easy';
    state.cfg = DIFFS[state.difficulty];
    state.best = Math.max(readBest(), state.best);
    start();
  }

  function finish() {
    if (state.status !== 'running') return;
    state.status = 'over';
    state.score = Math.round(state.score * state.cfg.mult);
    if (state.score > state.best) {
      state.best = state.score;
      saveBest();
    }
    updateHud();
    const title = state.score >= 3000 ? '🏆 Sandbox Legend!' : state.score >= 1200 ? '🏖️ Brilliant Builder!' : '🌱 Nice Play!';
    const text = `You placed ${state.placed} grains of fun and scored ${state.score} points!`;
    if (els.modalTitle) els.modalTitle.textContent = title;
    if (els.modalText) els.modalText.textContent = text;
    if (window.showModal) { try { window.showModal(title, text, 'Play Again', () => init(state.difficulty)); } catch (e) { /* ignore */ } }
    if (state.score >= 1200 && window.burstConfetti) { try { window.burstConfetti(); } catch (e) { /* ignore */ } }
    state.painting = false;
  }

  function update(dt) {
    if (state.status !== 'running') return;
    state.timeLeft -= dt;
    if (state.timeLeft <= 0) {
      state.timeLeft = 0;
      updateHud();
      finish();
      return;
    }
    state.acc += dt;
    let guard = 0;
    while (state.acc >= 0.025 && guard < 5) {
      state.acc -= 0.025;
      step();
      guard += 1;
    }
    updateHud();
  }

  function makeImage() {
    const data = img.data;
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const m = state.cells[y * COLS + x];
        const o = (y * COLS + x) * 4;
        if (m === EMPTY) {
          const shade = 19 + ((x * 13 + y * 7) % 3);
          data[o] = 26 + shade;
          data[o + 1] = 22 + shade;
          data[o + 2] = 34 + shade;
          data[o + 3] = 255;
        } else {
          const base = MATERIALS.find((mat) => mat.id === m) || MATERIALS[0];
          const tint = ((x * 5 + y * 11) % 18) - 9;
          data[o] = Math.max(0, Math.min(255, base.color[0] + tint));
          data[o + 1] = Math.max(0, Math.min(255, base.color[1] + tint));
          data[o + 2] = Math.max(0, Math.min(255, base.color[2] + tint));
          data[o + 3] = 255;
        }
      }
    }
    offCtx.putImageData(img, 0, 0);
  }

  function draw() {
    if (!ctx || !off) return;
    makeImage();
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, els.canvas.width, els.canvas.height);
    ctx.drawImage(off, 0, 0, els.canvas.width, els.canvas.height);
  }

  function loop(ts) {
    if (!state.lastTs) state.lastTs = ts;
    const dt = Math.min(0.1, (ts - state.lastTs) / 1000);
    state.lastTs = ts;
    update(dt);
    if (state.status === 'running' || state.status === 'over') draw();
    state.raf = requestAnimationFrame(loop);
  }

  function setupCanvas() {
    if (!els.canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cssW = els.canvas.clientWidth || 900;
    const cssH = Math.round(cssW * (ROWS / COLS));
    els.canvas.width = Math.floor(cssW * dpr);
    els.canvas.height = Math.floor(cssH * dpr);
    els.canvas.style.height = cssH + 'px';
    ctx = els.canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    off = document.createElement('canvas');
    off.width = COLS;
    off.height = ROWS;
    offCtx = off.getContext('2d');
    img = offCtx.createImageData(COLS, ROWS);
    ctx.imageSmoothingEnabled = false;
  }

  function bindInput() {
    const canvas = els.canvas;
    if (!canvas) return;
    canvas.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      state.painting = true;
      if (canvas.setPointerCapture) { try { canvas.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ } }
      paintFromEvent(ev);
    });
    canvas.addEventListener('pointermove', (ev) => {
      if (!state.painting) return;
      ev.preventDefault();
      paintFromEvent(ev);
    });
    canvas.addEventListener('pointerup', () => { state.painting = false; });
    canvas.addEventListener('pointercancel', () => { state.painting = false; });
    canvas.addEventListener('pointerleave', () => { state.painting = false; });
  }

  function setup() {
    state.best = readBest();
    setupCanvas();
    bindInput();
    buildPalette();
    updateHud();
    initGameFrame({
      title: 'Sandbox',
      emoji: '🏖️',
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

  window.__sb = {
    state: state, init: init, start: start, update: update, finish: finish,
    placeAt: placeAt, step: step, setMaterial: setMaterial, setBrush: setBrush,
    clearBoard: clearBoard, buildPalette: buildPalette,
    cfg: DIFFS, MATERIALS: MATERIALS, COLS: COLS, ROWS: ROWS,
    EMPTY: EMPTY, SAND: SAND, WATER: WATER, STONE: STONE, PLANT: PLANT, ERASER: ERASER
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', setup);
  } else {
    setup();
  }
})();
