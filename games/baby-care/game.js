(() => {
  'use strict';

  const W = 900, H = 560;
  const BEST_KEY = 'best-baby-care';

  const DIFFS = {
    easy: { shift: 60, decay: 0.045, mult: 1.0, label: 'Easy' },
    medium: { shift: 55, decay: 0.06, mult: 1.15, label: 'Medium' },
    hard: { shift: 50, decay: 0.075, mult: 1.3, label: 'Hard' }
  };

  const state = {
    cfg: DIFFS.easy,
    status: 'playing',
    timeLeft: 60,
    happiness: 100,
    food: 0.85,
    rest: 0.8,
    clean: 0.9,
    score: 0,
    best: 0,
    action: null,
    msg: 'Keep every need above the red line!',
    msgColor: '#e9f7ec',
    msgTime: 0,
    floats: [],
    hearts: [],
    bubble: 0,
    shake: 0,
    cooldown: 0
  };

  const el = (id) => {
    const d = document.getElementById ? document.getElementById(id) : null;
    return d || null;
  };

  function loadBest() {
    try {
      const v = localStorage.getItem(BEST_KEY);
      return v ? Number(v) : 0;
    } catch (e) {
      return 0;
    }
  }

  function saveBest(score) {
    const best = Math.max(loadBest(), Math.round(score));
    try { localStorage.setItem(BEST_KEY, String(best)); } catch (e) { /* ignore */ }
    return best;
  }

  function saveBestOnly(score) {
    try {
      if (Math.round(score) > loadBest()) localStorage.setItem(BEST_KEY, String(Math.round(score)));
    } catch (e) { /* ignore */ }
  }

  function newGame(difficulty) {
    const cfg = DIFFS[difficulty || 'easy'];
    Object.assign(state, {
      cfg,
      status: 'playing',
      timeLeft: cfg.shift,
      happiness: 100,
      food: 0.85,
      rest: 0.8,
      clean: 0.9,
      score: 0,
      action: null,
      msg: 'Keep every need above the red line!',
      msgColor: '#e9f7ec',
      msgTime: 0,
      floats: [],
      hearts: [],
      bubble: 0,
      shake: 0,
      cooldown: 0
    });
    state.best = loadBest();
    sync();
    return state;
  }

  function setMsg(text, color, time) {
    state.msg = text;
    state.msgColor = color || '#e9f7ec';
    state.msgTime = time || 1.5;
  }

  function sync() {
    const t = el('stat-time'), h = el('stat-happy'), b = el('stat-best');
    if (t) t.textContent = String(Math.max(0, Math.ceil(state.timeLeft)));
    if (h) h.textContent = String(Math.round(state.happiness));
    if (b) b.textContent = String(Math.max(state.best, Math.round(state.happiness * state.cfg.mult)));
  }

  function bump(stat, amount) {
    if (!state || state.status !== 'playing') return;
    const needs = { food: 'food', rest: 'rest', clean: 'clean' };
    if (state[stat] >= 0.95 && needs[stat]) {
      state.happiness = Math.max(0, state.happiness - 2);
      setMsg('Already full — try a different kind of care!', '#ffd0a0');
      sync();
      return false;
    }
    state[stat] = Math.min(1, state[stat] + amount);
    state.bubble = 0.5;
    return true;
  }

  function addFloat(text, x, y, color) {
    state.floats.push({ text, x, y, t: 1.2, color: color || '#c9ffd8' });
  }

  function feed() {
    if (!state || state.status !== 'playing') return;
    if (bump('food', 0.42)) {
      const gain = Math.round(4 * state.cfg.mult);
      state.happiness = Math.min(100, state.happiness + gain);
      state.score += 10;
      addFloat('+' + gain + ' happy', 640, 300, '#ffd88a');
      setMsg('Yum! The baby finishes the bottle.', '#ffe7b0');
      state.action = 'feed';
      sync();
    }
  }

  function nap() {
    if (!state || state.status !== 'playing') return;
    if (bump('rest', 0.4)) {
      const gain = Math.round(4 * state.cfg.mult);
      state.happiness = Math.min(100, state.happiness + gain);
      state.score += 10;
      addFloat('+' + gain + ' happy', 640, 300, '#a8c8ff');
      setMsg('Shhh… the baby drifts off to sleep.', '#cfe1ff');
      state.action = 'nap';
      sync();
    }
  }

  function bathe() {
    if (!state || state.status !== 'playing') return;
    if (bump('clean', 0.44)) {
      const gain = Math.round(4 * state.cfg.mult);
      state.happiness = Math.min(100, state.happiness + gain);
      state.score += 10;
      addFloat('+' + gain + ' happy', 640, 300, '#b6f0ff');
      setMsg('Splish splash! All fresh and clean.', '#c8f6ff');
      state.action = 'bathe';
      sync();
    }
  }

  function play() {
    if (!state || state.status !== 'playing') return;
    state.food = Math.min(1, state.food + 0.05);
    state.rest = Math.min(1, state.rest + 0.05);
    state.clean = Math.min(1, state.clean + 0.05);
    state.happiness = Math.min(100, state.happiness + 2);
    state.score += 5;
    addFloat('+2 happy', 640, 300, '#fff1b8');
    setMsg('Peek-a-boo! The baby giggles.', '#fff3c4');
    state.action = 'play';
    sync();
  }

  function starveCheck(dt) {
    const low = state.food <= 0 || state.rest <= 0 || state.clean <= 0;
    if (!low) return;
    state.happiness = Math.max(0, state.happiness - 7 * dt);
    state.shake = Math.min(1, state.shake + dt * 3);
    if (!state.cryMsgShown) {
      state.cryMsgShown = true;
      setMsg('WAAH! A need is empty — fix it quick!', '#ff9a9a');
    }
  }

  function finish() {
    if (!state || state.status !== 'playing') return;
    state.status = 'over';
    const score = Math.max(0, Math.round(state.happiness * state.cfg.mult));
    state.score = score;
    const best = saveBest(score);
    state.best = best;
    const title = score >= 90 ? '🏆 Super Nanny!' : score >= 65 ? '🎉 Loving Sitter!' : '🍼 Good Try!';
    setMsg('Shift complete!', '#ffe9a6');
    showModal(title, 'The baby ended the shift with ' + score + ' happiness points. Best: ' + best + '.', 'Sit Again', () => newGame(state.cfg === DIFFS.hard ? 'hard' : state.cfg === DIFFS.medium ? 'medium' : 'easy'));
    sync();
  }

  /* ---------------- Update ---------------- */
  function update(dt) {
    if (!state || state.status !== 'playing') return;
    state.timeLeft -= dt;
    if (state.timeLeft <= 0) {
      state.timeLeft = 0;
      finish();
      return;
    }
    const decay = state.cfg.decay;
    // Needs drain; naps do not restore rest automatically, but rest drains slower.
    state.food = Math.max(0, state.food - decay * dt);
    state.rest = Math.max(0, state.rest - decay * 0.7 * dt);
    state.clean = Math.max(0, state.clean - decay * 0.9 * dt);

    starveCheck(dt);

    if (state.msgTime > 0) {
      state.msgTime -= dt;
      if (state.msgTime <= 0) state.cryMsgShown = false;
    }
    state.shake = Math.max(0, state.shake - dt * 1.6);
    state.bubble = Math.max(0, state.bubble - dt * 2);
    state.cooldown = Math.max(0, state.cooldown - dt);

    for (let i = state.floats.length - 1; i >= 0; i--) {
      const f = state.floats[i];
      f.t -= dt;
      f.y -= 28 * dt;
      if (f.t <= 0) state.floats.splice(i, 1);
    }
    // sparkle hearts while very happy
    if (state.happiness > 85 && Math.random() < dt * 2.2) {
      state.hearts.push({ x: 450 + (Math.random() - 0.5) * 160, y: 300, vy: -40 - Math.random() * 30, t: 1.2, s: 10 + Math.random() * 8 });
    }
    for (let i = state.hearts.length - 1; i >= 0; i--) {
      const h = state.hearts[i];
      h.t -= dt;
      h.y += h.vy * dt;
      if (h.t <= 0) state.hearts.splice(i, 1);
    }
    sync();
  }

  /* ---------------- Drawing ---------------- */
  function roundRect(g, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    g.beginPath();
    g.moveTo(x + rr, y);
    g.arcTo(x + w, y, x + w, y + h, rr);
    g.arcTo(x + w, y + h, x, y + h, rr);
    g.arcTo(x, y + h, x, y, rr);
    g.arcTo(x, y, x + w, y, rr);
    g.closePath();
  }

  function drawRoom(g) {
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#2c4a3a');
    grad.addColorStop(1, '#12211a');
    g.fillStyle = grad;
    g.fillRect(0, 0, W, H);

    // rug
    g.fillStyle = 'rgba(255, 224, 170, .07)';
    g.beginPath(); g.ellipse(450, 470, 300, 60, 0, 0, Math.PI * 2); g.fill();

    // window
    g.fillStyle = '#9fc7e8';
    roundRect(g, 700, 180, 130, 110, 12); g.fill();
    g.fillStyle = '#d9ecff';
    roundRect(g, 708, 188, 54, 44, 8); g.fill();
    roundRect(g, 708, 238, 54, 44, 8); g.fill();
    g.fillStyle = '#1a2a1e';
    roundRect(g, 758, 180, 8, 110, 2); g.fill();
    g.fillRect(765, 232, 65, 6);
    // stars in window
    g.fillStyle = '#69809a';
    g.beginPath(); g.arc(795, 210, 3, 0, Math.PI * 2); g.fill();

    // dresser with toys
    g.fillStyle = '#4a3423';
    roundRect(g, 60, 330, 150, 150, 10); g.fill();
    g.fillStyle = '#5d432e';
    roundRect(g, 72, 344, 126, 52, 8); g.fill();
    roundRect(g, 72, 404, 126, 52, 8); g.fill();
    g.fillStyle = '#2d1f14';
    g.beginPath(); g.arc(135, 370, 6, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(135, 430, 6, 0, Math.PI * 2); g.fill();
    // teddy on dresser
    g.fillStyle = '#c9a06a';
    g.beginPath(); g.arc(105, 320, 16, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(93, 310, 7, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(117, 310, 7, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#3b2a1a';
    g.beginPath(); g.arc(100, 321, 2, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(110, 321, 2, 0, Math.PI * 2); g.fill();

    // wall art
    g.fillStyle = 'rgba(255,255,255,.08)';
    roundRect(g, 330, 70, 130, 90, 10); g.fill();
    g.fillStyle = 'rgba(255,255,255,.15)';
    g.beginPath(); g.arc(395, 105, 22, 0, Math.PI * 2); g.fill();

    // floor
    g.fillStyle = '#1b2b20';
    g.fillRect(0, 500, W, 60);
    g.strokeStyle = 'rgba(255,255,255,.05)';
    g.lineWidth = 2;
    for (let x = 0; x < W; x += 90) {
      g.beginPath(); g.moveTo(x, 500); g.lineTo(x + 30, H); g.stroke();
    }
  }

  function drawCrib(g) {
    const cx = 450, top = 300;
    // crib body
    g.fillStyle = '#8a6642';
    roundRect(g, cx - 150, top + 58, 300, 150, 16); g.fill();
    g.fillStyle = '#a67d52';
    roundRect(g, cx - 150, top + 52, 300, 26, 12); g.fill();
    // bars
    g.fillStyle = '#6f4e31';
    for (let i = 0; i < 9; i++) {
      g.fillRect(cx - 132 + i * 33, top + 78, 10, 96);
    }
    // mattress + blanket
    g.fillStyle = '#f1efe6';
    roundRect(g, cx - 132, top + 120, 264, 52, 10); g.fill();
    g.fillStyle = '#7ec8e0';
    roundRect(g, cx - 132, top + 152, 264, 26, 10); g.fill();
    // pillow tufts
    g.fillStyle = '#ffffff';
    g.beginPath(); g.arc(cx - 108, top + 132, 6, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(cx + 104, top + 132, 6, 0, Math.PI * 2); g.fill();
  }

  function mood() {
    if (state.food <= 0 || state.rest <= 0 || state.clean <= 0) return 'crying';
    if (state.rest < 0.3) return 'sleepy';
    if (state.clean < 0.3) return 'dirty';
    return 'happy';
  }

  function drawBaby(g) {
    const cx = 450, cy = 250;
    const m = mood();
    // head
    g.fillStyle = '#ffd8b8';
    g.beginPath(); g.arc(cx, cy, 62, 0, Math.PI * 2); g.fill();
    // ears
    g.beginPath(); g.arc(cx - 60, cy + 6, 12, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(cx + 60, cy + 6, 12, 0, Math.PI * 2); g.fill();
    // hair curl
    g.strokeStyle = '#7a4a26';
    g.lineWidth = 6;
    g.beginPath(); g.arc(cx, cy - 60, 16, Math.PI * 1.1, Math.PI * 1.9); g.stroke();
    // eyes
    g.fillStyle = '#3b2a24';
    if (m === 'sleepy') {
      g.lineWidth = 4;
      g.strokeStyle = '#3b2a24';
      g.beginPath(); g.arc(cx - 22, cy + 2, 10, 0.15, Math.PI - 0.15); g.stroke();
      g.beginPath(); g.arc(cx + 22, cy + 2, 10, 0.15, Math.PI - 0.15); g.stroke();
    } else if (m === 'crying') {
      g.beginPath(); g.arc(cx - 22, cy + 4, 7, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(cx + 22, cy + 4, 7, 0, Math.PI * 2); g.fill();
      // tears
      g.fillStyle = '#7fd4ff';
      g.beginPath(); g.ellipse(cx - 26, cy + 22, 5, 9, 0, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.ellipse(cx + 26, cy + 20, 5, 9, 0, 0, Math.PI * 2); g.fill();
    } else {
      g.beginPath(); g.arc(cx - 22, cy + 2, 6.5, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(cx + 22, cy + 2, 6.5, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#ffffff';
      g.beginPath(); g.arc(cx - 24, cy, 2, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(cx + 20, cy, 2, 0, Math.PI * 2); g.fill();
    }
    // cheeks
    g.fillStyle = 'rgba(255, 130, 130, .35)';
    g.beginPath(); g.arc(cx - 40, cy + 26, 12, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(cx + 40, cy + 26, 12, 0, Math.PI * 2); g.fill();
    // mouth
    g.strokeStyle = '#a3604f';
    g.lineWidth = 4;
    g.beginPath();
    if (m === 'crying') {
      g.arc(cx, cy + 38, 14, Math.PI * 0.15, Math.PI * 0.85);
    } else if (m === 'dirty') {
      g.arc(cx, cy + 34, 10, 0.05, Math.PI - 0.05);
    } else {
      g.arc(cx, cy + 32, 12, 0.2, Math.PI - 0.2);
    }
    g.stroke();
    // dirty smudges
    if (m === 'dirty') {
      g.fillStyle = 'rgba(110, 84, 52, .5)';
      g.beginPath(); g.arc(cx - 44, cy + 46, 7, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(cx + 30, cy + 54, 5, 0, Math.PI * 2); g.fill();
    }
    // zzz
    if (m === 'sleepy') {
      g.fillStyle = 'rgba(200, 225, 255, .8)';
      g.font = 'bold 20px system-ui, sans-serif';
      g.fillText('z', cx + 74, cy - 34);
      g.font = 'bold 14px system-ui, sans-serif';
      g.fillText('z', cx + 88, cy - 52);
    }
  }

  function drawNeedBar(g, x, y, w, value, color, icon) {
    g.fillStyle = 'rgba(255,255,255,.1)';
    roundRect(g, x, y, w, 22, 11); g.fill();
    g.fillStyle = value > 0.35 ? color : '#ff6b6b';
    roundRect(g, x, y, Math.max(0, w * value), 22, 11); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.12)';
    g.lineWidth = 1.5;
    roundRect(g, x, y, w, 22, 11); g.stroke();
    g.fillStyle = '#e9f7ec';
    g.font = 'bold 13px system-ui, sans-serif';
    g.fillText(icon, x - 26, y + 16);
  }

  function drawHud(g) {
    // needs
    drawNeedBar(g, 140, 86, 200, state.food, '#ffcf6b', '🍼');
    drawNeedBar(g, 140, 122, 200, state.rest, '#8fb8ff', '🌙');
    drawNeedBar(g, 140, 158, 200, state.clean, '#8fe6c8', '🛁');
    // happiness
    g.fillStyle = 'rgba(255,255,255,.1)';
    roundRect(g, 140, 198, 200, 18, 9); g.fill();
    g.fillStyle = '#ff9fc4';
    roundRect(g, 140, 198, Math.max(0, 200 * (state.happiness / 100)), 18, 9); g.fill();
    g.fillStyle = '#ffd8e8';
    g.font = 'bold 13px system-ui, sans-serif';
    g.fillText('HAPPY', 350, 214);
    g.fillStyle = '#cfe9d4';
    g.font = 'bold 12px system-ui, sans-serif';
    g.fillText('FOOD', 60, 100);
    g.fillText('REST', 60, 136);
    g.fillText('CLEAN', 60, 172);

    // timer
    g.fillStyle = 'rgba(0,0,0,.35)';
    roundRect(g, 600, 72, 210, 58, 14); g.fill();
    g.fillStyle = state.timeLeft < 12 ? '#ff9a9a' : '#e9f7ec';
    g.font = 'bold 26px system-ui, sans-serif';
    g.textAlign = 'center';
    g.fillText(Math.ceil(state.timeLeft) + 's', 705, 110);
    g.fillStyle = '#9fc4a8';
    g.font = '12px system-ui, sans-serif';
    g.fillText('SHIFT TIME', 705, 90);
    g.textAlign = 'left';
  }

  function drawButtons(g) {
    const buttons = [
      { label: 'FEED', icon: '🍼', color: '#ffcf6b', action: 'feed', x: 40 },
      { label: 'NAP', icon: '🌙', color: '#8fb8ff', action: 'nap', x: 250 },
      { label: 'BATH', icon: '🛁', color: '#8fe6c8', action: 'bathe', x: 460 },
      { label: 'PLAY', icon: '🧸', color: '#ff9fc4', action: 'play', x: 670 }
    ];
    for (const b of buttons) {
      const active = state.action === b.action && state.bubble > 0;
      g.fillStyle = active ? b.color : 'rgba(255,255,255,.08)';
      roundRect(g, b.x, 470, 190, 58, 16); g.fill();
      g.strokeStyle = b.color;
      g.lineWidth = 2;
      roundRect(g, b.x, 470, 190, 58, 16); g.stroke();
      g.fillStyle = active ? '#14241a' : '#e9f7ec';
      g.font = 'bold 16px system-ui, sans-serif';
      g.textAlign = 'center';
      g.fillText(b.icon + '  ' + b.label, b.x + 95, 506);
      g.textAlign = 'left';
    }
  }

  function draw() {
    const canvas = el('game-canvas');
    if (!canvas) return;
    const g = canvas.getContext && canvas.getContext('2d');
    if (!g) return;
    drawRoom(g);
    drawCrib(g);
    drawBaby(g);
    drawHud(g);
    drawButtons(g);

    // message
    g.fillStyle = 'rgba(8, 20, 12, .7)';
    roundRect(g, 210, 20, 480, 42, 21); g.fill();
    g.fillStyle = state.msgColor;
    g.font = 'bold 15px system-ui, sans-serif';
    g.textAlign = 'center';
    g.fillText(state.msg, 450, 47);
    g.textAlign = 'left';

    for (const f of state.floats) {
      g.globalAlpha = Math.max(0, Math.min(1, f.t / 0.5));
      g.fillStyle = f.color;
      g.font = 'bold 18px system-ui, sans-serif';
      g.textAlign = 'center';
      g.fillText(f.text, f.x, f.y);
      g.textAlign = 'left';
      g.globalAlpha = 1;
    }
    for (const h of state.hearts) {
      g.globalAlpha = Math.max(0, Math.min(1, h.t / 1.2));
      g.fillStyle = '#ff9fc4';
      g.font = (h.s || 12) + 'px system-ui, sans-serif';
      g.fillText('♥', h.x, h.y);
      g.globalAlpha = 1;
    }

    if (state.status === 'over') {
      g.fillStyle = 'rgba(8, 20, 12, .5)';
      g.fillRect(0, 0, W, H);
      g.fillStyle = '#fff';
      g.font = 'bold 28px system-ui, sans-serif';
      g.textAlign = 'center';
      g.fillText('Shift complete!', 450, 250);
      g.fillStyle = '#ffd8e8';
      g.font = 'bold 44px system-ui, sans-serif';
      g.fillText(String(state.score), 450, 306);
      g.fillStyle = '#cfe9d4';
      g.font = '15px system-ui, sans-serif';
      g.fillText('happiness points', 450, 332);
      g.textAlign = 'left';
    }
  }

  /* ---------------- Modal ---------------- */
  function showModal(title, text, button, onClose) {
    if (typeof window !== 'undefined' && typeof window.showModal === 'function') {
      window.showModal(title, text, button, onClose);
      return;
    }
    const modal = el('modal');
    if (!modal) return;
    const t = el('modal-title'), p = el('modal-text'), b = el('modal-btn');
    if (t) t.textContent = title;
    if (p) p.textContent = text;
    if (b) b.textContent = button;
    modal.classList.remove('hidden');
    const btn = el('modal-btn');
    if (btn) {
      btn.onclick = () => {
        modal.classList.add('hidden');
        if (onClose) onClose();
      };
    }
  }

  /* ---------------- Input ---------------- */
  function setupInput(canvas) {
    canvas.addEventListener('pointerdown', (ev) => {
      if (!state || state.status !== 'playing') return;
      const rect = canvas.getBoundingClientRect();
      const x = (ev.clientX - rect.left) * (W / rect.width);
      const y = (ev.clientY - rect.top) * (H / rect.height);
      if (y < 460) return;
      const buttons = [
        { x: 40, fn: feed },
        { x: 250, fn: nap },
        { x: 460, fn: bathe },
        { x: 670, fn: play }
      ];
      for (const b of buttons) {
        if (x >= b.x && x <= b.x + 190) { b.fn(); return; }
      }
    });
    document.addEventListener('keydown', (ev) => {
      if (!state || state.status !== 'playing') return;
      if (ev.key === '1') feed();
      if (ev.key === '2') nap();
      if (ev.key === '3') bathe();
      if (ev.key === '4') play();
    });
  }

  /* ---------------- Init ---------------- */
  let lastNow = 0;
  function loop(now) {
    const dt = lastNow ? Math.min(0.05, (now - lastNow) / 1000) : 0.016;
    lastNow = now;
    update(dt);
    draw();
    requestAnimationFrame(loop);
  }

  if (typeof window.initGameFrame === 'function') {
    window.initGameFrame({
      title: 'Baby Care',
      emoji: '🍼',
      difficulties: [{ key: 'easy', label: 'Easy', value: 'easy' }, { key: 'medium', label: 'Medium', value: 'medium' }, { key: 'hard', label: 'Hard', value: 'hard' }],
      onDifficulty: (key) => newGame(key),
      onReset: () => newGame()
    });
  } else if (typeof document !== 'undefined') {
    newGame('easy');
  }

  const canvas = el('game-canvas');
  if (canvas) setupInput(canvas);
  const rb = el('restart-btn');
  if (rb) rb.addEventListener('click', () => newGame());

  requestAnimationFrame(loop);

  window.__baby = {
    state,
    init: newGame,
    newGame,
    update,
    draw,
    feed,
    nap,
    bathe,
    play,
    finish,
    cfg: DIFFS,
    W, H
  };
})();
