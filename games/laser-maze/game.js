/* Laser Maze — rotate mirrors to route the beam to the target */
(function () {
  'use strict';

  const W = 900;
  const H = 560;
  const BEST_KEY = 'best-laser-maze';
  const RUN_TIME = 90;
  const CELL = 64;
  const GRID_X = (W - 0) / 2;

  const DIFFS = {
    easy: { n: 6, mirrors: 3, blocks: 8, time: 90, mult: 1.0 },
    medium: { n: 7, mirrors: 4, blocks: 12, time: 80, mult: 1.15 },
    hard: { n: 8, mirrors: 5, blocks: 16, time: 70, mult: 1.35 }
  };

  const DIRS = {
    right: { dx: 1, dy: 0 },
    left: { dx: -1, dy: 0 },
    up: { dx: 0, dy: -1 },
    down: { dx: 0, dy: 1 }
  };

  const SLASH = { right: 'up', up: 'right', left: 'down', down: 'left' };
  const BACKSLASH = { right: 'down', down: 'right', left: 'up', up: 'left' };

  const els = {};
  const state = {
    status: 'idle',
    difficulty: 'easy',
    cfg: null,
    level: 1,
    moves: 0,
    score: 0,
    best: 0,
    timeLeft: RUN_TIME,
    grid: [],
    n: 6,
    cell: CELL,
    x0: 0,
    y0: 0,
    emitter: null,
    target: null,
    beam: [],
    solved: false,
    solvedTimer: 0,
    msg: '',
    msgColor: '#9fd4ff',
    msgTime: 0,
    raf: 0,
    lastTs: 0,
    lastHudTime: -1,
    pulse: 0
  };

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const round = Math.round;
  const rand = (a, b) => a + Math.random() * (b - a);
  const randInt = (a, b) => Math.floor(rand(a, b + 1));
  const pick = (arr) => arr[randInt(0, arr.length - 1)];

  function readBest() {
    try {
      return parseInt(localStorage.getItem(BEST_KEY) || '0', 10) || 0;
    } catch (e) {
      return 0;
    }
  }

  function saveBest(value) {
    try {
      if (value > readBest()) localStorage.setItem(BEST_KEY, String(value));
    } catch (e) {
      /* ignore */
    }
  }

  function cacheEls() {
    els.canvas = document.getElementById('game-canvas');
    els.ctx = els.canvas.getContext('2d');
    els.hint = document.getElementById('hint');
    els.level = document.getElementById('stat-level');
    els.moves = document.getElementById('stat-moves');
    els.time = document.getElementById('stat-time');
    els.score = document.getElementById('stat-score');
    els.best = document.getElementById('stat-best');
    els.modal = document.getElementById('modal');
    els.modalTitle = document.getElementById('modal-title');
    els.modalText = document.getElementById('modal-text');
    els.modalBtn = document.getElementById('modal-btn');
  }

  function setupCanvas() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    els.canvas.width = W * dpr;
    els.canvas.height = H * dpr;
    els.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function setMsg(text, color) {
    state.msg = text || '';
    state.msgColor = color || '#9fd4ff';
    state.msgTime = 2.4;
  }

  function updateHud() {
    els.level.textContent = state.level;
    els.moves.textContent = state.moves;
    els.time.textContent = Math.max(0, round(state.timeLeft));
    els.score.textContent = round(state.score);
    els.best.textContent = state.best;
    if (state.status === 'solved') els.hint.textContent = 'Solved! Next puzzle coming up…';
    else if (state.status === 'over') els.hint.textContent = 'Time is up — play again to chase your best score!';
    else els.hint.textContent = 'Click any mirror to rotate it — the laser updates live. Light up the target!';
  }

  // Build a guaranteed-solvable staircase puzzle, then scramble the mirrors.
  // The intended path runs right along the emitter row, then zig-zags down/up
  // through pairs of mirrors before exiting right along the target row.
  function buildPuzzle(level) {
    const cfg = state.cfg;
    const n = cfg.n;
    const cell = clamp(Math.floor(480 / n), 48, 76);
    state.n = n;
    state.cell = cell;
    state.x0 = (W - n * cell) / 2;
    state.y0 = (H - n * cell) / 2 - 16;

    const grid = [];
    for (let y = 0; y < n; y++) {
      const row = [];
      for (let x = 0; x < n; x++) row.push({ type: 'empty' });
      grid.push(row);
    }

    const er = randInt(1, n - 2);
    const tr = randInt(1, n - 2);
    const sections = Math.max(1, Math.round(cfg.mirrors / 2));

    // Pick ascending mirror columns inside the board.
    const avail = [];
    for (let c = 1; c <= n - 2; c++) avail.push(c);
    for (let i = avail.length - 1; i > 0; i--) {
      const j = randInt(0, i);
      const t = avail[i]; avail[i] = avail[j]; avail[j] = t;
    }
    avail.sort((a, b) => a - b);
    const cols = avail.slice(0, sections);

    // Rows the beam travels on: start row, middle rows, then the target row.
    const rows = [er];
    const used = new Set([er, tr]);
    while (rows.length < sections) {
      const r = randInt(1, n - 2);
      if (!used.has(r)) { used.add(r); rows.push(r); }
    }
    rows.push(tr);

    // Place solution mirrors (two per vertical section).
    const solution = [];
    const mirrors = [];
    for (let i = 0; i < sections; i++) {
      const c = cols[i];
      const rA = rows[i];
      const rB = rows[i + 1];
      const down = rB > rA;
      const orient = down ? '\\' : '/';
      grid[rA][c] = { type: 'mirror', orient: orient };
      grid[rB][c] = { type: 'mirror', orient: orient };
      solution.push({ x: c, y: rA, orient: orient }, { x: c, y: rB, orient: orient });
      mirrors.push({ x: c, y: rA }, { x: c, y: rB });
    }

    // Keep entire path rows and columns clear of blocks.
    const safe = new Set();
    for (let i = 0; i < rows.length; i++) {
      for (let x = 0; x < n; x++) safe.add(x + ',' + rows[i]);
    }
    for (let i = 0; i < sections; i++) {
      for (let y = 0; y < n; y++) safe.add(cols[i] + ',' + y);
    }
    const emRow = rows[0];
    for (let x = 0; x < Math.max(1, cols[0]); x++) safe.add(x + ',' + emRow);
    safe.add((n - 1) + ',' + tr);

    let blocksPlaced = 0;
    let guard = 0;
    while (blocksPlaced < cfg.blocks && guard++ < 400) {
      const x = randInt(0, n - 1);
      const y = randInt(0, n - 1);
      if (safe.has(x + ',' + y) || grid[y][x].type !== 'empty') continue;
      grid[y][x] = { type: 'block' };
      blocksPlaced++;
    }

    // Scramble: flip at least one mirror so the puzzle starts unsolved.
    let flipped = 0;
    for (let i = 0; i < mirrors.length; i++) {
      grid[mirrors[i].y][mirrors[i].x] = {
        type: 'mirror',
        orient: Math.random() < 0.5 ? '/' : '\\'
      };
    }
    const first = mirrors[0];
    const firstSolution = solution.find((m) => m.x === first.x && m.y === first.y);
    if (grid[first.y][first.x].orient === firstSolution.orient) {
      grid[first.y][first.x].orient = firstSolution.orient === '/' ? '\\' : '/';
      flipped = 1;
    }

    state.grid = grid;
    state.emitter = { row: emRow, x: -1, y: emRow };
    state.target = { row: tr, x: n - 1, y: tr };
    state.solutionOrients = solution;
    state.sections = sections;
  }

  function cellCenter(x, y) {
    return { x: state.x0 + x * state.cell + state.cell / 2, y: state.y0 + y * state.cell + state.cell / 2 };
  }

  function mirrorHit(mirror, dir) {
    return mirror.orient === '/' ? SLASH[dir] : BACKSLASH[dir];
  }

  function traceBeam() {
    const points = [];
    let x = -1;
    let y = state.emitter.row;
    let dir = 'right';
    let guard = 0;
    const start = { x: state.x0, y: cellCenter(0, y).y };
    points.push(start);
    let current = start;
    while (guard++ < 400) {
      const nx = x + DIRS[dir].dx;
      const ny = y + DIRS[dir].dy;
      if (nx < 0 || nx >= state.n || ny < 0 || ny >= state.n) break;
      const cell = state.grid[ny][nx];
      if (cell.type === 'block') {
        current = { x: state.x0 + (nx + 0.5) * state.cell, y: state.y0 + (ny + 0.5) * state.cell };
        points.push(current);
        break;
      }
      if (cell.type === 'mirror') {
        const c = cellCenter(nx, ny);
        points.push(c);
        current = c;
        dir = mirrorHit(cell, dir);
        x = nx;
        y = ny;
        continue;
      }
      // target check
      if (state.target && nx === state.target.x && ny === state.target.y) {
        const c = cellCenter(nx, ny);
        points.push(c);
        current = c;
        points.solved = true;
        break;
      }
      const c = cellCenter(nx, ny);
      points.push(c);
      current = c;
      x = nx;
      y = ny;
    }
    points.push(current ? { x: current.x + 12, y: current.y } : start);
    state.beam = points;
    state.beamSolved = !!points.solved;
  }

  function rotateMirror(x, y) {
    const cell = state.grid[y] && state.grid[y][x];
    if (!cell || cell.type !== 'mirror' || state.status !== 'playing') return false;
    cell.orient = cell.orient === '/' ? '\\' : '/';
    state.moves++;
    traceBeam();
    updateHud();
    if (state.beamSolved && !state.solved) {
      state.solved = true;
      state.status = 'solved';
      state.solvedTimer = 1.0;
      const timeBonus = Math.round(state.timeLeft * 4);
      const moveBonus = Math.max(0, 320 - state.moves * 25);
      const gain = Math.round((200 + timeBonus + moveBonus) * state.cfg.mult);
      state.score += gain;
      setMsg('Target locked! +' + gain, '#7ef0b2');
      updateHud();
      traceBeam();
    }
    return true;
  }

  function newGame(difficulty) {
    state.difficulty = difficulty || state.difficulty;
    state.cfg = DIFFS[state.difficulty];
    state.level = 1;
    state.score = 0;
    state.best = readBest();
    state.timeLeft = state.cfg.time;
    state.status = 'playing';
    state.solved = false;
    state.moves = 0;
    hideModal();
    buildPuzzle(1);
    traceBeam();
    updateHud();
    if (els.hint) els.hint.textContent = 'Click any mirror to rotate it — the laser updates live. Light up the target!';
  }

  function nextPuzzle() {
    state.level++;
    state.moves = 0;
    state.solved = false;
    state.status = 'playing';
    buildPuzzle(state.level);
    traceBeam();
    updateHud();
  }

  function finish() {
    state.status = 'over';
    state.best = readBest();
    saveBest(Math.round(state.score));
    state.best = readBest();
    updateHud();
    showModal(
      state.score >= 2500 ? '🏆 Laser Master!' : state.score >= 1200 ? '🎉 Bright Spark!' : '🔋 Nice Lighting!',
      'You scored ' + Math.round(state.score) + ' points across ' + state.level + ' puzzles. Best: ' + state.best
    );
    if (state.score >= 1200) burstConfetti();
  }

  function update(dt) {
    if (state.status === 'solved') {
      state.solvedTimer -= dt;
      if (state.solvedTimer <= 0) nextPuzzle();
      return;
    }
    if (state.status !== 'playing') return;
    state.timeLeft -= dt;
    if (state.msgTime > 0) state.msgTime -= dt;
    if (state.timeLeft <= 0) {
      state.timeLeft = 0;
      finish();
    }
    if (Math.abs(state.timeLeft - state.lastHudTime) >= 0.5) {
      state.lastHudTime = state.timeLeft;
      updateHud();
    }
  }

  function roundRect(c, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + rr, y);
    c.arcTo(x + w, y, x + w, y + h, rr);
    c.arcTo(x + w, y + h, x, y + h, rr);
    c.arcTo(x, y + h, x, y, rr);
    c.arcTo(x, y, x + w, y, rr);
    c.closePath();
  }

  function drawBackground() {
    const c = els.ctx;
    const g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#141a30');
    g.addColorStop(1, '#0b0e18');
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
    // faint circuit lines
    c.strokeStyle = 'rgba(90, 130, 210, 0.09)';
    c.lineWidth = 2;
    for (let i = 0; i < 12; i++) {
      c.beginPath();
      c.moveTo(0, 40 + i * 46);
      c.lineTo(W, 40 + i * 46);
      c.stroke();
    }
    for (let i = 0; i < 16; i++) {
      c.beginPath();
      c.moveTo(30 + i * 56, 0);
      c.lineTo(30 + i * 56, H);
      c.stroke();
    }
  }

  function drawGrid() {
    const c = els.ctx;
    const n = state.n;
    const cell = state.cell;
    const x0 = state.x0;
    const y0 = state.y0;
    const size = n * cell;

    // board plate
    c.fillStyle = 'rgba(18, 26, 46, 0.92)';
    roundRect(c, x0 - 10, y0 - 10, size + 20, size + 20, 18);
    c.fill();
    c.strokeStyle = 'rgba(90, 130, 210, 0.5)';
    c.lineWidth = 2;
    roundRect(c, x0 - 10, y0 - 10, size + 20, size + 20, 18);
    c.stroke();

    // grid lines
    c.strokeStyle = 'rgba(70, 100, 170, 0.28)';
    c.lineWidth = 1;
    for (let i = 0; i <= n; i++) {
      c.beginPath();
      c.moveTo(x0 + i * cell, y0);
      c.lineTo(x0 + i * cell, y0 + size);
      c.stroke();
      c.beginPath();
      c.moveTo(x0, y0 + i * cell);
      c.lineTo(x0 + size, y0 + i * cell);
      c.stroke();
    }

    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const cellData = state.grid[y][x];
        const cx = x0 + x * cell + cell / 2;
        const cy = y0 + y * cell + cell / 2;
        if (cellData.type === 'block') {
          c.fillStyle = '#2b3554';
          roundRect(c, x0 + x * cell + 4, y0 + y * cell + 4, cell - 8, cell - 8, 8);
          c.fill();
          c.strokeStyle = 'rgba(120, 150, 220, 0.35)';
          c.lineWidth = 2;
          roundRect(c, x0 + x * cell + 4, y0 + y * cell + 4, cell - 8, cell - 8, 8);
          c.stroke();
          c.fillStyle = 'rgba(140, 170, 240, 0.18)';
          c.fillRect(x0 + x * cell + 12, y0 + y * cell + 12, cell - 24, 6);
        } else if (cellData.type === 'mirror') {
          const len = cell * 0.62;
          c.save();
          c.translate(cx, cy);
          c.rotate(cellData.orient === '/' ? -Math.PI / 4 : Math.PI / 4);
          c.fillStyle = 'rgba(190, 220, 255, 0.16)';
          c.fillRect(-len / 2, -7, len, 14);
          const grad = c.createLinearGradient(-len / 2, 0, len / 2, 0);
          grad.addColorStop(0, '#8fd0ff');
          grad.addColorStop(0.5, '#e8f7ff');
          grad.addColorStop(1, '#7fb8ff');
          c.fillStyle = grad;
          c.fillRect(-len / 2, -4, len, 8);
          c.restore();
          c.strokeStyle = 'rgba(140, 210, 255, 0.4)';
          c.lineWidth = 2;
          c.strokeRect(x0 + x * cell + 8, y0 + y * cell + 8, cell - 16, cell - 16);
        }
      }
    }
  }

  function drawEmitterAndTarget() {
    const c = els.ctx;
    const em = state.emitter;
    if (em) {
      const p = cellCenter(0, em.row);
      const ex = state.x0 - 26;
      c.save();
      c.translate(ex, p.y);
      c.fillStyle = '#22304f';
      roundRect(c, -18, -18, 36, 36, 8);
      c.fill();
      c.strokeStyle = '#7ea8ff';
      c.lineWidth = 2;
      roundRect(c, -18, -18, 36, 36, 8);
      c.stroke();
      c.fillStyle = '#ff6b7a';
      c.beginPath();
      c.arc(0, 0, 7, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = 'rgba(255, 107, 122, 0.22)';
      c.beginPath();
      c.arc(0, 0, 15, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }
    const tg = state.target;
    if (tg) {
      const p = cellCenter(tg.x, tg.y);
      const pulse = 0.5 + Math.sin(state.pulse * 3) * 0.5;
      c.save();
      c.translate(p.x, p.y);
      c.strokeStyle = state.beamSolved ? '#7ef0b2' : 'rgba(255, 214, 120, 0.85)';
      c.lineWidth = 4;
      c.beginPath();
      c.arc(0, 0, 20 + pulse * 3, 0, Math.PI * 2);
      c.stroke();
      c.strokeStyle = 'rgba(255, 235, 170, 0.3)';
      c.lineWidth = 2;
      c.beginPath();
      c.arc(0, 0, 29 + pulse * 4, 0, Math.PI * 2);
      c.stroke();
      c.fillStyle = state.beamSolved ? 'rgba(126, 240, 178, 0.9)' : 'rgba(255, 214, 120, 0.9)';
      c.beginPath();
      c.arc(0, 0, 9, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }
  }

  function drawBeam() {
    const c = els.ctx;
    const pts = state.beam;
    if (!pts || pts.length < 2) return;
    const color = state.beamSolved ? 'rgba(126, 240, 178, ' : 'rgba(255, 92, 108, ';
    c.save();
    c.lineCap = 'round';
    c.lineJoin = 'round';
    // outer glow
    c.strokeStyle = color + '0.18)';
    c.lineWidth = 16;
    c.beginPath();
    c.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) c.lineTo(pts[i].x, pts[i].y);
    c.stroke();
    // mid glow
    c.strokeStyle = color + '0.4)';
    c.lineWidth = 8;
    c.beginPath();
    c.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) c.lineTo(pts[i].x, pts[i].y);
    c.stroke();
    // core
    c.strokeStyle = state.beamSolved ? '#c8ffe0' : '#ffe3e6';
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) c.lineTo(pts[i].x, pts[i].y);
    c.stroke();
    // impact glow
    const last = pts[pts.length - 1];
    c.fillStyle = color + '0.35)';
    c.beginPath();
    c.arc(last.x, last.y, 14, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }

  function drawMessage() {
    if (state.msgTime <= 0 || !state.msg) return;
    const c = els.ctx;
    const alpha = clamp(state.msgTime / 0.4, 0, 1);
    c.save();
    c.globalAlpha = alpha;
    c.font = 'bold 22px system-ui, -apple-system, "Segoe UI", sans-serif';
    const tw = c.measureText(state.msg).width;
    const bx = W / 2 - tw / 2 - 22;
    c.fillStyle = 'rgba(12, 18, 34, 0.9)';
    roundRect(c, bx, 496, tw + 44, 44, 22);
    c.fill();
    c.strokeStyle = 'rgba(140, 180, 255, 0.4)';
    c.lineWidth = 1.5;
    roundRect(c, bx, 496, tw + 44, 44, 22);
    c.stroke();
    c.fillStyle = state.msgColor;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(state.msg, W / 2, 518);
    c.restore();
  }

  function draw() {
    const c = els.ctx;
    c.clearRect(0, 0, W, H);
    drawBackground();
    drawGrid();
    drawEmitterAndTarget();
    drawBeam();
    drawMessage();
  }

  function pointerToCell(ev) {
    const rect = els.canvas.getBoundingClientRect();
    const x = ((ev.clientX - rect.left) / rect.width) * W;
    const y = ((ev.clientY - rect.top) / rect.height) * H;
    const gx = Math.floor((x - state.x0) / state.cell);
    const gy = Math.floor((y - state.y0) / state.cell);
    if (gx < 0 || gx >= state.n || gy < 0 || gy >= state.n) return null;
    return { x: gx, y: gy };
  }

  function onClick(ev) {
    if (state.status !== 'playing') return;
    const cell = pointerToCell(ev);
    if (!cell) return;
    rotateMirror(cell.x, cell.y);
  }

  function loop(ts) {
    if (!state.lastTs) state.lastTs = ts;
    let dt = (ts - state.lastTs) / 1000;
    state.lastTs = ts;
    // Pause freezes the countdown instead of letting it run behind the header
    // button: keep the frame clock aligned so resuming does not dump the whole
    // paused stretch into a single tick.
    if (document.body.dataset.paused === '1') {
      state.raf = requestAnimationFrame(loop);
      return;
    }
    dt = clamp(dt, 0, 0.05);
    state.pulse += dt;
    update(dt);
    draw();
    state.raf = requestAnimationFrame(loop);
  }

  function init(difficulty) {
    state.difficulty = difficulty || state.difficulty || 'easy';
    state.cfg = DIFFS[state.difficulty];
    state.best = readBest();
    newGame(state.difficulty);
    cancelAnimationFrame(state.raf);
    state.lastTs = 0;
    state.raf = requestAnimationFrame(loop);
  }

  function boot() {
    cacheEls();
    setupCanvas();
    els.canvas.addEventListener('pointerdown', onClick);
    if (els.modalBtn) els.modalBtn.addEventListener('click', () => init(state.difficulty));
    initGameFrame({
      title: 'Laser Maze',
      emoji: '🔋',
      difficulties: [
        { value: 'easy', label: 'Easy' },
        { value: 'medium', label: 'Medium' },
        { value: 'hard', label: 'Hard' }
      ],
      defaultDifficulty: 'easy',
      onDifficulty: (d) => init(d),
      onRestart: () => init(state.difficulty),
      pausable: true
    });
    init('easy');
  }

  window.__lm = {
    state,
    init,
    newGame,
    buildPuzzle,
    traceBeam,
    rotateMirror,
    cellCenter,
    mirrorHit,
    update,
    finish,
    nextPuzzle,
    draw,
    DIFFS,
    CELL,
    W,
    H,
    DIRS
  };

  boot();
})();
