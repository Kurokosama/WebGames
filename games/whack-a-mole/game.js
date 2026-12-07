/* Whack-a-Mole — 60 seconds of popping moles, golden streaks and bombs. */
(() => {
  'use strict';

  const BEST_KEY = 'best-whack-a-mole';
  const HOLE_COUNT = 9;
  const RUN_TIME = 60;
  const GOLDEN_CHANCE = 0.14;

  const DIFFS = {
    easy: { upTime: 1200, gap: 640, bomb: 0.08, mult: 1.0 },
    medium: { upTime: 980, gap: 520, bomb: 0.16, mult: 1.15 },
    hard: { upTime: 760, gap: 420, bomb: 0.22, mult: 1.35 }
  };

  const els = {
    board: document.getElementById('board'),
    message: document.getElementById('message'),
    score: document.getElementById('stat-score'),
    combo: document.getElementById('stat-combo'),
    time: document.getElementById('stat-time'),
    best: document.getElementById('stat-best'),
    hint: document.getElementById('hint'),
    modal: document.getElementById('modal'),
    modalTitle: document.getElementById('modal-title'),
    modalText: document.getElementById('modal-text'),
    modalBtn: document.getElementById('modal-btn')
  };

  const state = {
    status: 'idle',
    difficulty: 'easy',
    cfg: DIFFS.easy,
    score: 0,
    best: readBest(),
    combo: 0,
    maxCombo: 0,
    hits: 0,
    misses: 0,
    escapes: 0,
    timeLeft: RUN_TIME,
    moles: new Array(HOLE_COUNT).fill(null),
    spawnTimer: 0.6,
    msgTimer: 0,
    raf: 0,
    lastTs: 0,
    domHoles: [],
    timers: []
  };

  function readBest() {
    const n = parseInt(localStorage.getItem(BEST_KEY), 10);
    return Number.isFinite(n) ? n : 0;
  }

  function saveBest() {
    if (state.score > state.best) {
      state.best = state.score;
      localStorage.setItem(BEST_KEY, String(state.best));
    }
  }

  function rand(min, max) {
    return min + Math.random() * (max - min);
  }

  function buildBoard() {
    if (!els.board) return;
    els.board.innerHTML = '';
    state.domHoles = [];
    for (let i = 0; i < HOLE_COUNT; i++) {
      const hole = document.createElement('button');
      hole.className = 'wm-hole free';
      hole.type = 'button';
      hole.setAttribute('aria-label', 'Mole hole ' + (i + 1));
      const mole = document.createElement('span');
      mole.className = 'wm-mole';
      mole.textContent = '🐹';
      hole.appendChild(mole);
      hole.addEventListener('click', () => whack(i));
      els.board.appendChild(hole);
      state.domHoles.push(hole);
    }
  }

  function renderHud() {
    if (els.score) els.score.textContent = state.score;
    if (els.combo) els.combo.textContent = 'x' + (1 + Math.min(state.combo, 8));
    if (els.time) els.time.textContent = Math.max(0, Math.ceil(state.timeLeft)) + 's';
    if (els.best) els.best.textContent = state.best;
  }

  function showMessage(text) {
    if (!els.message) return;
    els.message.textContent = text;
    els.message.classList.add('show');
    state.msgTimer = 1.1;
  }

  function updateHole(i) {
    const hole = state.domHoles[i];
    if (!hole) return;
    const m = state.moles[i];
    hole.classList.toggle('up', !!m);
    hole.classList.toggle('gold', !!(m && m.type === 'golden'));
    hole.classList.toggle('bomb', !!(m && m.type === 'bomb'));
    hole.classList.toggle('free', !m);
    const mole = hole.firstChild;
    if (mole) mole.textContent = m ? (m.type === 'golden' ? '🌟' : m.type === 'bomb' ? '💣' : '🐹') : '🐹';
  }

  function newGame(difficulty) {
    state.difficulty = difficulty || 'easy';
    state.cfg = DIFFS[state.difficulty];
    state.status = 'running';
    state.score = 0;
    state.combo = 0;
    state.maxCombo = 0;
    state.hits = 0;
    state.misses = 0;
    state.escapes = 0;
    state.timeLeft = RUN_TIME;
    state.moles = new Array(HOLE_COUNT).fill(null);
    state.spawnTimer = 0.6;
    state.msgTimer = 0;
    buildBoard();
    for (let i = 0; i < HOLE_COUNT; i++) updateHole(i);
    hideModal();
    renderHud();
    if (els.hint) els.hint.textContent = 'Tap a mole the moment it pops! Golden moles score big, and bombs cost you points — leave them alone.';
    startLoop();
  }

  function freeHoles() {
    const out = [];
    for (let i = 0; i < HOLE_COUNT; i++) if (!state.moles[i]) out.push(i);
    return out;
  }

  function spawnMole() {
    const free = freeHoles();
    if (!free.length) return null;
    const i = free[Math.floor(Math.random() * free.length)];
    const roll = Math.random();
    let type = 'mole';
    if (roll < state.cfg.bomb) type = 'bomb';
    else if (roll < state.cfg.bomb + GOLDEN_CHANCE) type = 'golden';
    state.moles[i] = { type, ttl: state.cfg.upTime / 1000, upAt: performance.now() };
    updateHole(i);
    return i;
  }

  function whack(i) {
    if (state.status !== 'running') return false;
    const m = state.moles[i];
    const hole = state.domHoles[i];
    if (!m) {
      state.misses += 1;
      state.combo = 0;
      if (hole) {
        hole.classList.remove('wrong');
        void hole.offsetWidth;
        hole.classList.add('wrong');
        setTimeout(() => hole.classList.remove('wrong'), 300);
      }
      showMessage('Missed!');
      renderHud();
      return false;
    }

    state.moles[i] = null;
    if (hole) hole.classList.add('hit');
    setTimeout(() => { if (hole) hole.classList.remove('hit'); }, 160);

    if (m.type === 'bomb') {
      state.score = Math.max(0, state.score - 75);
      state.combo = 0;
      showMessage('💥 Ouch! −75');
      updateHole(i);
      renderHud();
      return true;
    }

    state.hits += 1;
    state.combo += 1;
    state.maxCombo = Math.max(state.maxCombo, state.combo);
    const base = m.type === 'golden' ? 150 : 50;
    const comboMult = 1 + Math.min(state.combo - 1, 8) * 0.1;
    const points = Math.round(base * state.cfg.mult * comboMult);
    state.score += points;
    showMessage(m.type === 'golden' ? '🌟 Golden! +' + points : '🐹 Whack! +' + points);
    updateHole(i);
    renderHud();
    return true;
  }

  function update(dt) {
    if (state.msgTimer > 0) {
      state.msgTimer -= dt;
      if (state.msgTimer <= 0 && els.message) els.message.classList.remove('show');
    }
    if (state.status !== 'running') return;

    state.timeLeft -= dt;
    if (state.timeLeft <= 0) {
      state.timeLeft = 0;
      finish();
      return;
    }

    for (let i = 0; i < HOLE_COUNT; i++) {
      const m = state.moles[i];
      if (!m) continue;
      m.ttl -= dt;
      if (m.ttl <= 0) {
        state.moles[i] = null;
        if (m.type === 'mole' || m.type === 'golden') {
          state.escapes += 1;
          state.combo = 0;
        }
        updateHole(i);
      }
    }

    state.spawnTimer -= dt;
    if (state.spawnTimer <= 0) {
      spawnMole();
      state.spawnTimer = state.cfg.gap / 1000 * rand(0.78, 1.25);
    }
    renderHud();
  }

  function finish() {
    state.status = 'over';
    saveBest();
    for (let i = 0; i < HOLE_COUNT; i++) {
      state.moles[i] = null;
      updateHole(i);
    }
    renderHud();
    const score = state.score;
    let title = '🔨 Nice Whacking!';
    let text = 'You scored ' + score + ' points with a best combo of x' + (1 + Math.min(state.maxCombo, 8)) + '.';
    if (score >= 2500) {
      title = '🏆 Mole Master!';
      text = 'Incredible reflexes — ' + score + ' points! The moles never stood a chance.';
      if (typeof burstConfetti === 'function') burstConfetti();
    } else if (score >= 1200) {
      title = '🎉 Whack Pro!';
      text = 'Great swinging — ' + score + ' points. One more run for the record?';
      if (typeof burstConfetti === 'function') burstConfetti();
    }
    if (els.modalTitle) els.modalTitle.textContent = title;
    if (els.modalText) els.modalText.textContent = text;
    if (typeof showModal === 'function') showModal(title, text, 'Play Again', () => newGame(state.difficulty));
    if (els.hint) els.hint.textContent = 'Press Play Again to jump back in — the moles are waiting.';
  }

  function hideModal() {
    if (typeof window.hideModal === 'function') window.hideModal();
    if (els.modal) els.modal.classList.add('hidden');
  }

  function loop(ts) {
    if (!state.lastTs) state.lastTs = ts;
    let dt = (ts - state.lastTs) / 1000;
    state.lastTs = ts;
    if (dt > 0.05) dt = 0.05;
    update(dt);
    state.raf = requestAnimationFrame(loop);
  }

  function startLoop() {
    if (state.raf) cancelAnimationFrame(state.raf);
    state.lastTs = 0;
    state.raf = requestAnimationFrame(loop);
  }

  if (els.modalBtn) els.modalBtn.addEventListener('click', () => newGame(state.difficulty));

  if (typeof initGameFrame === 'function') {
    initGameFrame({
      title: 'Whack-a-Mole',
      emoji: '🔨',
      difficulties: [
        { value: 'easy', label: 'Easy' },
        { value: 'medium', label: 'Medium' },
        { value: 'hard', label: 'Hard' }
      ],
      defaultDifficulty: 'easy',
      onDifficulty: (diff) => newGame(diff),
      onRestart: () => newGame(state.difficulty)
    });
  }

  buildBoard();
  newGame('easy');

  window.__wm = {
    state,
    newGame,
    spawnMole,
    whack,
    update,
    finish,
    freeHoles,
    cfg: DIFFS,
    HOLE_COUNT,
    RUN_TIME
  };
})();
