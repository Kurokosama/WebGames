(() => {
  'use strict';

  const W = 900, H = 560;
  const BEST_KEY = 'best-dress-up-studio';

  const DIFFS = {
    easy: { mult: 1.0, label: 'Easy' },
    medium: { mult: 1.15, label: 'Medium' },
    hard: { mult: 1.3, label: 'Hard' }
  };

  const PALETTE = [
    { name: 'red', hex: '#ef5350' },
    { name: 'yellow', hex: '#ffd54f' },
    { name: 'mint', hex: '#4dd0a3' },
    { name: 'sky', hex: '#4fa8f0' },
    { name: 'violet', hex: '#a06cf0' },
    { name: 'rose', hex: '#f062b0' },
    { name: 'tangerine', hex: '#ff9a4d' },
    { name: 'ink', hex: '#3b3b52' }
  ];

  const CATS = [
    { key: 'top', label: 'Tops' },
    { key: 'bottom', label: 'Bottoms' },
    { key: 'shoes', label: 'Shoes' },
    { key: 'hat', label: 'Hats' },
    { key: 'extra', label: 'Extras' }
  ];

  const ITEMS = {
    top: [
      { id: 'tee', name: 'Tee', hex: '#ef5350' },
      { id: 'tank', name: 'Tank', hex: '#4fa8f0' },
      { id: 'jacket', name: 'Jacket', hex: '#3b3b52' }
    ],
    bottom: [
      { id: 'jeans', name: 'Jeans', hex: '#4a6ab0' },
      { id: 'skirt', name: 'Skirt', hex: '#f062b0' },
      { id: 'shorts', name: 'Shorts', hex: '#4dd0a3' }
    ],
    shoes: [
      { id: 'sneakers', name: 'Sneakers', hex: '#eeeeee' },
      { id: 'boots', name: 'Boots', hex: '#6b4a2f' },
      { id: 'sandals', name: 'Sandals', hex: '#ffd54f' }
    ],
    hat: [
      { id: 'cap', name: 'Cap', hex: '#4dd0a3' },
      { id: 'sunhat', name: 'Sun Hat', hex: '#ffd54f' },
      { id: 'beanie', name: 'Beanie', hex: '#ef5350' }
    ],
    extra: [
      { id: 'glasses', name: 'Glasses', hex: '#3b3b52' },
      { id: 'necklace', name: 'Necklace', hex: '#ffd54f' },
      { id: 'none', name: 'None', hex: null }
    ]
  };

  // Each challenge wants three pieces; the color is a bonus if it matches.
  const CHALLENGES = [
    {
      title: 'Beach Day',
      wants: [
        { slot: 'hat', id: 'sunhat', hex: '#ffd54f' },
        { slot: 'top', id: 'tank', hex: '#4fa8f0' },
        { slot: 'shoes', id: 'sandals', hex: '#ffd54f' }
      ]
    },
    {
      title: 'Cozy Winter',
      wants: [
        { slot: 'hat', id: 'beanie', hex: '#ef5350' },
        { slot: 'top', id: 'jacket', hex: '#3b3b52' },
        { slot: 'shoes', id: 'boots', hex: '#6b4a2f' }
      ]
    },
    {
      title: 'Party Time',
      wants: [
        { slot: 'extra', id: 'necklace', hex: '#ffd54f' },
        { slot: 'top', id: 'tee', hex: '#f062b0' },
        { slot: 'shoes', id: 'sneakers', hex: '#eeeeee' }
      ]
    }
  ];

  // Layout
  const STUDIO = { cx: 400, floor: 500 };
  const PANEL = { x: 548, y: 64, w: 330, h: 400 };
  const SHOW_BTN = { x: 548, y: 478, w: 150, h: 54 };
  const PAL_X = 580, PAL_Y = 388, PAL_R = 11, PAL_GAP = 28;

  const state = {
    cfg: DIFFS.easy,
    phase: 'dress',
    challengeIdx: 0,
    outfit: { top: null, bottom: null, shoes: null, hat: null, extra: null },
    activeCat: 'top',
    lastSlot: 'top',
    score: 0,
    best: 0,
    msg: 'Read the challenge and build the look!',
    msgColor: '#ffe9a6',
    floats: [],
    particles: [],
    resultTimer: 0,
    result: null
  };

  const el = (id) => {
    const d = document.getElementById(id);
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
      phase: 'dress',
      challengeIdx: 0,
      outfit: { top: null, bottom: null, shoes: null, hat: null, extra: null },
      activeCat: 'top',
      lastSlot: 'top',
      score: 0,
      msg: 'Read the challenge and build the look!',
      msgColor: '#ffe9a6',
      floats: [],
      particles: [],
      resultTimer: 0,
      result: null
    });
    state.best = loadBest();
    sync();
    return state;
  }

  function challenge() {
    return CHALLENGES[Math.min(state.challengeIdx, CHALLENGES.length - 1)];
  }

  function findItem(slot, id) {
    const list = ITEMS[slot] || [];
    for (const it of list) if (it.id === id) return it;
    return null;
  }

  function colorName(hex) {
    const found = PALETTE.find((p) => p.hex.toLowerCase() === String(hex).toLowerCase());
    return found ? found.name : 'any color';
  }

  function equip(slot, id) {
    if (!state || state.phase !== 'dress') return;
    const item = findItem(slot, id);
    if (!item) return;
    if (item.id === 'none') {
      state.outfit[slot] = null;
      state.lastSlot = slot;
      setMsg('Removed the ' + (slot === 'extra' ? 'accessory' : slot) + '.', '#d9d2f0');
      sync();
      return;
    }
    const prev = state.outfit[slot];
    state.outfit[slot] = { id: item.id, hex: prev && prev.id === item.id && prev.custom ? prev.hex : item.hex, custom: false };
    state.lastSlot = slot;
    setMsg('Put on the ' + item.name + '.', '#d9d2f0');
    sync();
  }

  function setColor(hex) {
    if (!state || state.phase !== 'dress') return;
    const slot = state.lastSlot;
    if (!state.outfit[slot]) {
      setMsg('Equip a piece first, then recolor it.', '#ffb0a0');
      return;
    }
    state.outfit[slot] = Object.assign({}, state.outfit[slot], { hex, custom: true });
    setMsg('Recolored it ' + colorName(hex) + '.', '#d9d2f0');
    sync();
  }

  function setCat(key) {
    if (!state || state.phase !== 'dress') return;
    state.activeCat = key;
    sync();
  }

  function slotsForWants() {
    return challenge().wants;
  }

  function submit() {
    if (!state || state.phase !== 'dress') return;
    const wants = slotsForWants();
    let gained = 0;
    let hits = 0;
    for (const want of wants) {
      const piece = state.outfit[want.slot];
      if (!piece) continue;
      if (piece.id !== want.id) continue;
      hits += 1;
      gained += 100;
      if (piece.hex && piece.hex.toLowerCase() === String(want.hex || '').toLowerCase()) gained += 60;
    }
    if (hits === wants.length) gained += 150;
    gained = Math.round(gained * state.cfg.mult);
    state.score += gained;
    state.result = { gained, hits, total: wants.length, all: hits === wants.length };
    state.phase = 'result';
    state.resultTimer = 1.6;
    state.floats.push({ text: '+' + gained, x: STUDIO.cx, y: 190, t: 1.3, color: '#ffe07a' });
    for (let i = 0; i < 18; i++) {
      state.particles.push({
        x: STUDIO.cx + (Math.random() - 0.5) * 140,
        y: 210 + (Math.random() - 0.5) * 80,
        vx: (Math.random() - 0.5) * 130,
        vy: -Math.random() * 160,
        life: 0.9, color: PALETTE[i % PALETTE.length].hex
      });
    }
    if (state.result.all) setMsg('Perfect match! Beautiful!', '#9dffc7');
    else setMsg(hits + '/' + wants.length + ' pieces matched — ' + (hits === 0 ? 'try the next one!' : 'nice try!'), '#ffe9a6');
    saveBestOnly(state.score);
    sync();
  }

  function nextChallenge() {
    state.result = null;
    if (state.challengeIdx >= CHALLENGES.length - 1) {
      finish();
      return;
    }
    state.challengeIdx += 1;
    state.phase = 'dress';
    state.outfit = { top: null, bottom: null, shoes: null, hat: null, extra: null };
    state.activeCat = CHALLENGES[state.challengeIdx].wants[0].slot;
    state.lastSlot = state.activeCat;
    setMsg('Next up: ' + challenge().title + '!', '#c9e7ff');
    sync();
  }

  function finish() {
    state.phase = 'over';
    const best = saveBest(state.score);
    state.best = best;
    const title = state.score >= 1500 ? '⭐ Fashion Legend!' : state.score >= 1000 ? '✨ Styling Star!' : '🎀 Nice Try!';
    setMsg('Final look complete!', '#ffe9a6');
    showModal(title, 'You scored ' + state.score + ' style points. Best: ' + best + '. Ready to style another set?', 'Style Again', () => newGame(state.cfg === DIFFS.hard ? 'hard' : state.cfg === DIFFS.medium ? 'medium' : 'easy'));
    sync();
  }

  function setMsg(text, color) {
    state.msg = text;
    state.msgColor = color || '#ffffff';
  }

  function sync() {
    const sc = el('stat-score'), b = el('stat-best'), ch = el('stat-challenge');
    if (sc) sc.textContent = String(state.score);
    if (b) b.textContent = String(Math.max(state.best, state.score));
    if (ch) ch.textContent = String(Math.min(state.challengeIdx + 1, CHALLENGES.length)) + '/' + CHALLENGES.length;
  }

  /* ---------------- Update ---------------- */
  function update(dt) {
    if (!state) return;
    if (state.phase === 'result') {
      state.resultTimer -= dt;
      if (state.resultTimer <= 0) nextChallenge();
    }
    for (let i = state.floats.length - 1; i >= 0; i--) {
      const f = state.floats[i];
      f.t -= dt;
      f.y -= 32 * dt;
      if (f.t <= 0) state.floats.splice(i, 1);
    }
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 320 * dt;
      if (p.life <= 0) state.particles.splice(i, 1);
    }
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

  function drawBackground(g) {
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#3a2a52');
    grad.addColorStop(1, '#1a1228');
    g.fillStyle = grad;
    g.fillRect(0, 0, W, H);
    // spotlights
    for (let i = 0; i < 3; i++) {
      g.fillStyle = 'rgba(255, 231, 176, ' + (0.05 - i * 0.01) + ')';
      g.beginPath();
      g.ellipse(300 + i * 24, 60, 240 - i * 30, 340, 0, 0, Math.PI * 2);
      g.fill();
    }
    // floor
    g.fillStyle = '#171021';
    g.fillRect(0, STUDIO.floor, W, H - STUDIO.floor);
    g.strokeStyle = 'rgba(255,255,255,.08)';
    g.lineWidth = 2;
    for (let x = -200; x < W + 200; x += 70) {
      g.beginPath();
      g.moveTo(x, STUDIO.floor);
      g.lineTo(x + 140, H);
      g.stroke();
    }
    // stage shadow
    g.fillStyle = 'rgba(0,0,0,.35)';
    g.beginPath();
    g.ellipse(STUDIO.cx, STUDIO.floor + 10, 130, 20, 0, 0, Math.PI * 2);
    g.fill();
  }

  function drawMannequin(g) {
    const cx = STUDIO.cx;
    const headY = 128;
    const skin = '#f2c9a0';
    const o = state.outfit;

    // legs
    g.fillStyle = skin;
    roundRect(g, cx - 34, 300, 26, 130, 12); g.fill();
    roundRect(g, cx + 8, 300, 26, 130, 12); g.fill();

    // trousers / skirt over legs
    if (o.bottom) {
      g.fillStyle = o.bottom.hex;
      if (o.bottom.id === 'skirt') {
        g.beginPath();
        g.moveTo(cx - 42, 292); g.lineTo(cx + 42, 292); g.lineTo(cx + 56, 366); g.lineTo(cx - 56, 366);
        g.closePath(); g.fill();
      } else {
        roundRect(g, cx - 40, 292, 36, o.bottom.id === 'jeans' ? 132 : 88, 10); g.fill();
        roundRect(g, cx + 4, 292, 36, o.bottom.id === 'jeans' ? 132 : 88, 10); g.fill();
      }
    }

    // arms
    g.fillStyle = skin;
    roundRect(g, cx - 62, 196, 20, 108, 10); g.fill();
    roundRect(g, cx + 42, 196, 20, 108, 10); g.fill();

    // torso
    g.fillStyle = skin;
    g.beginPath();
    g.moveTo(cx - 38, 186); g.lineTo(cx + 38, 186);
    g.lineTo(cx + 30, 296); g.lineTo(cx - 30, 296);
    g.closePath(); g.fill();

    // top
    if (o.top) {
      g.fillStyle = o.top.hex;
      if (o.top.id === 'jacket') {
        g.beginPath();
        g.moveTo(cx - 44, 184); g.lineTo(cx + 44, 184);
        g.lineTo(cx + 40, 300); g.lineTo(cx - 40, 300);
        g.closePath(); g.fill();
        g.fillStyle = 'rgba(255,255,255,.18)';
        g.fillRect(cx - 6, 186, 12, 112);
      } else if (o.top.id === 'tank') {
        g.beginPath();
        g.moveTo(cx - 30, 188); g.lineTo(cx + 30, 188);
        g.lineTo(cx + 26, 296); g.lineTo(cx - 26, 296);
        g.closePath(); g.fill();
        g.fillStyle = skin;
        g.beginPath(); g.arc(cx - 34, 194, 14, 0, Math.PI); g.fill();
        g.beginPath(); g.arc(cx + 34, 194, 14, 0, Math.PI); g.fill();
      } else {
        roundRect(g, cx - 40, 184, 80, 116, 20); g.fill();
        g.fillStyle = 'rgba(255,255,255,.15)';
        g.fillRect(cx - 40, 220, 80, 10);
      }
    }

    // shoes
    if (o.shoes) {
      g.fillStyle = o.shoes.hex;
      roundRect(g, cx - 46, 424, 34, 22, 8); g.fill();
      roundRect(g, cx + 12, 424, 34, 22, 8); g.fill();
      g.fillStyle = 'rgba(0,0,0,.2)';
      g.fillRect(cx - 46, 440, 34, 6);
      g.fillRect(cx + 12, 440, 34, 6);
    }

    // neck + head
    g.fillStyle = skin;
    roundRect(g, cx - 12, 160, 24, 30, 8); g.fill();
    g.beginPath(); g.arc(cx, headY, 40, 0, Math.PI * 2); g.fill();
    // hair
    g.fillStyle = '#5a3a2a';
    g.beginPath();
    g.arc(cx, headY - 6, 42, Math.PI * 0.95, Math.PI * 2.05);
    g.fill();
    g.beginPath();
    g.ellipse(cx - 40, headY + 14, 10, 26, 0.2, 0, Math.PI * 2); g.fill();
    g.beginPath();
    g.ellipse(cx + 40, headY + 14, 10, 26, -0.2, 0, Math.PI * 2); g.fill();
    // face
    g.fillStyle = '#3b2430';
    g.beginPath(); g.arc(cx - 14, headY + 2, 4.5, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(cx + 14, headY + 2, 4.5, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#b2504f';
    g.lineWidth = 3;
    g.beginPath(); g.arc(cx, headY + 14, 10, 0.2, Math.PI - 0.2); g.stroke();

    // hat
    if (o.hat) {
      if (o.hat.id === 'sunhat') {
        g.fillStyle = o.hat.hex;
        g.beginPath(); g.ellipse(cx, headY - 30, 70, 16, 0, 0, Math.PI * 2); g.fill();
        roundRect(g, cx - 30, headY - 60, 60, 34, 12); g.fill();
        g.fillStyle = '#f062b0';
        g.fillRect(cx - 30, headY - 36, 60, 7);
      } else if (o.hat.id === 'beanie') {
        g.fillStyle = o.hat.hex;
        g.beginPath(); g.arc(cx, headY - 24, 40, Math.PI, Math.PI * 2); g.fill();
        g.fillRect(cx - 40, headY - 26, 80, 14);
        g.fillStyle = 'rgba(255,255,255,.25)';
        g.beginPath(); g.arc(cx, headY - 62, 8, 0, Math.PI * 2); g.fill();
      } else {
        g.fillStyle = o.hat.hex;
        g.beginPath(); g.arc(cx, headY - 26, 34, Math.PI, Math.PI * 2); g.fill();
        g.fillRect(cx - 34, headY - 28, 68, 10);
        g.fillRect(cx + 30, headY - 26, 30, 9);
      }
    }

    // accessory
    if (o.extra) {
      if (o.extra.id === 'glasses') {
        g.strokeStyle = o.extra.hex;
        g.lineWidth = 4;
        g.beginPath(); g.arc(cx - 14, headY + 2, 11, 0, Math.PI * 2); g.stroke();
        g.beginPath(); g.arc(cx + 14, headY + 2, 11, 0, Math.PI * 2); g.stroke();
        g.beginPath(); g.moveTo(cx - 3, headY + 2); g.lineTo(cx + 3, headY + 2); g.stroke();
      } else if (o.extra.id === 'necklace') {
        g.strokeStyle = o.extra.hex;
        g.lineWidth = 4;
        g.beginPath(); g.arc(cx, 196, 20, 0.2, Math.PI - 0.2); g.stroke();
        g.fillStyle = '#ffe07a';
        g.beginPath(); g.arc(cx, 214, 6, 0, Math.PI * 2); g.fill();
      }
    }

    // mannequin label — sits clear of the brief card and the bottom hint bar
    g.fillStyle = 'rgba(10,6,18,.72)';
    roundRect(g, cx - 84, 18, 168, 28, 14);
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,.22)';
    g.lineWidth = 1;
    roundRect(g, cx - 84, 18, 168, 28, 14);
    g.stroke();
    g.fillStyle = '#f6eeff';
    g.font = 'bold 12px system-ui, sans-serif';
    g.textAlign = 'center';
    g.fillText('STUDIO MANNEQUIN', cx, 36);
    g.textAlign = 'left';
  }

  function drawChallenge(g) {
    const ch = challenge();
    g.fillStyle = 'rgba(14,9,24,.68)';
    roundRect(g, 12, 16, 292, 152, 18);
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,.18)';
    g.lineWidth = 1.5;
    roundRect(g, 12, 16, 292, 152, 18);
    g.stroke();
    g.fillStyle = '#ffe9a6';
    g.font = 'bold 16px system-ui, sans-serif';
    g.fillText('CHALLENGE ' + (Math.min(state.challengeIdx + 1, CHALLENGES.length)) + '/' + CHALLENGES.length + '  ·  ' + ch.title, 30, 42);

    g.font = '14px system-ui, sans-serif';
    const wants = ch.wants;
    for (let i = 0; i < wants.length; i++) {
      const want = wants[i];
      const item = findItem(want.slot, want.id);
      g.fillStyle = '#f5eeff';
      g.fillText('• ' + (item ? item.name : want.id) + ' in ' + colorName(want.hex) + '  (' + want.slot + ')', 32, 70 + i * 23);
    }
    g.fillStyle = '#d9c9f5';
    g.font = '12px system-ui, sans-serif';
    g.fillText('100 pts per correct piece · +60 color match', 32, 140);
    g.fillText('+150 perfect set', 32, 156);
  }

  function drawPanel(g) {
    g.fillStyle = 'rgba(20,12,32,.72)';
    roundRect(g, PANEL.x, PANEL.y, PANEL.w, PANEL.h, 18);
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,.09)';
    g.lineWidth = 2;
    roundRect(g, PANEL.x, PANEL.y, PANEL.w, PANEL.h, 18);
    g.stroke();

    // category tabs
    const tabW = 60;
    for (let i = 0; i < CATS.length; i++) {
      const cat = CATS[i];
      const tx = PANEL.x + 14 + i * (tabW + 4);
      const active = cat.key === state.activeCat;
      g.fillStyle = active ? 'rgba(255,214,120,.22)' : 'rgba(255,255,255,.05)';
      roundRect(g, tx, PANEL.y + 12, tabW, 30, 10); g.fill();
      g.fillStyle = active ? '#ffe07a' : '#a99ac9';
      g.font = 'bold 11px system-ui, sans-serif';
      g.textAlign = 'center';
      g.fillText(cat.label, tx + tabW / 2, PANEL.y + 32);
      g.textAlign = 'left';
    }

    // item cards for active category
    const list = ITEMS[state.activeCat] || [];
    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      const bx = PANEL.x + 14 + (i % 2) * 152;
      const by = PANEL.y + 60 + Math.floor(i / 2) * 78;
      const equipped = state.outfit[state.activeCat] && state.outfit[state.activeCat].id === item.id;
      g.fillStyle = equipped ? 'rgba(255,214,120,.18)' : 'rgba(255,255,255,.05)';
      roundRect(g, bx, by, 140, 64, 12); g.fill();
      g.strokeStyle = equipped ? '#ffd54f' : 'rgba(255,255,255,.08)';
      g.lineWidth = equipped ? 2.5 : 1.5;
      roundRect(g, bx, by, 140, 64, 12); g.stroke();

      // item icon
      const iconCx = bx + 26, iconCy = by + 32;
      g.fillStyle = item.hex || '#6c5f80';
      g.beginPath(); g.arc(iconCx, iconCy, 13, 0, Math.PI * 2); g.fill();
      g.strokeStyle = 'rgba(255,255,255,.3)';
      g.lineWidth = 1.5;
      g.beginPath(); g.arc(iconCx, iconCy, 13, 0, Math.PI * 2); g.stroke();

      g.fillStyle = '#ece4ff';
      g.font = 'bold 13px system-ui, sans-serif';
      g.fillText(item.name, bx + 48, by + 28);
      g.fillStyle = '#9c8ab8';
      g.font = '11px system-ui, sans-serif';
      g.fillText(equipped ? 'worn' : 'click to wear', bx + 48, by + 46);
    }

    // palette
    g.fillStyle = '#b9a9dd';
    g.font = 'bold 12px system-ui, sans-serif';
    g.fillText('RECOLOR LAST PIECE', PANEL.x + 14, 356);
    for (let i = 0; i < PALETTE.length; i++) {
      const p = PALETTE[i];
      const px = PAL_X + i * PAL_GAP, py = PAL_Y;
      g.fillStyle = p.hex;
      g.beginPath(); g.arc(px, py, PAL_R, 0, Math.PI * 2); g.fill();
      g.strokeStyle = 'rgba(255,255,255,.35)';
      g.lineWidth = 1.5;
      g.beginPath(); g.arc(px, py, PAL_R, 0, Math.PI * 2); g.stroke();
    }

    // show off button
    const hoverPulse = 0.6 + Math.sin(Date.now() / 300) * 0.25;
    g.fillStyle = 'rgba(255,214,120,' + hoverPulse + ')';
    roundRect(g, SHOW_BTN.x, SHOW_BTN.y, SHOW_BTN.w, SHOW_BTN.h, 14); g.fill();
    g.fillStyle = '#241a10';
    g.font = 'bold 18px system-ui, sans-serif';
    g.textAlign = 'center';
    g.fillText('SHOW OFF!', SHOW_BTN.x + SHOW_BTN.w / 2, SHOW_BTN.y + 34);
    g.textAlign = 'left';
    g.fillStyle = 'rgba(255,255,255,.5)';
    g.font = '11px system-ui, sans-serif';
    g.fillText('or press Space', SHOW_BTN.x + 6, SHOW_BTN.y + 70);
  }

  function drawResultBanner(g) {
    if (!state.result) return;
    const r = state.result;
    const cx = STUDIO.cx;
    g.fillStyle = 'rgba(10,6,16,.8)';
    roundRect(g, cx - 170, 470, 340, 64, 14); g.fill();
    g.fillStyle = r.all ? '#9dffc7' : '#ffe9a6';
    g.font = 'bold 20px system-ui, sans-serif';
    g.textAlign = 'center';
    g.fillText((r.all ? 'PERFECT SET! ' : r.hits + '/' + r.total + ' matched  ') + '+' + r.gained, cx, 500);
    g.fillStyle = '#cbbde6';
    g.font = '13px system-ui, sans-serif';
    g.fillText(state.challengeIdx < CHALLENGES.length - 1 ? 'Next look coming up…' : 'Final look!', cx, 522);
    g.textAlign = 'left';
  }

  function drawHero(g) {
    // message
    g.fillStyle = 'rgba(10,6,16,.66)';
    roundRect(g, 20, H - 74, 510, 46, 22); g.fill();
    g.fillStyle = state.msgColor;
    g.font = 'bold 15px system-ui, sans-serif';
    g.textAlign = 'center';
    g.fillText(state.msg, 275, H - 45);
    g.textAlign = 'left';
  }

  function draw() {
    const canvas = el('game-canvas');
    if (!canvas) return;
    const g = canvas.getContext && canvas.getContext('2d');
    if (!g) return;
    drawBackground(g);
    drawMannequin(g);
    drawChallenge(g);
    drawPanel(g);
    drawResultBanner(g);
    drawHero(g);

    // float score texts
    for (const f of state.floats) {
      g.globalAlpha = Math.max(0, Math.min(1, f.t / 0.5));
      g.fillStyle = f.color;
      g.font = 'bold 26px system-ui, sans-serif';
      g.textAlign = 'center';
      g.fillText(f.text, f.x, f.y);
      g.textAlign = 'left';
      g.globalAlpha = 1;
    }
    // confetti
    for (const p of state.particles) {
      g.globalAlpha = Math.max(0, Math.min(1, p.life / 0.9));
      g.fillStyle = p.color;
      g.fillRect(p.x, p.y, 7, 7);
    }
    g.globalAlpha = 1;

    if (state.phase === 'over') {
      g.fillStyle = 'rgba(8,5,12,.42)';
      g.fillRect(0, 0, W, H);
      g.fillStyle = '#fff';
      g.font = 'bold 30px system-ui, sans-serif';
      g.textAlign = 'center';
      g.fillText('Look complete!', STUDIO.cx, 260);
      g.font = 'bold 46px system-ui, sans-serif';
      g.fillStyle = '#ffe07a';
      g.fillText(String(state.score), STUDIO.cx, 318);
      g.font = '15px system-ui, sans-serif';
      g.fillStyle = '#d9cdf0';
      g.fillText('style points', STUDIO.cx, 344);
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
      if (!state) return;
      const rect = canvas.getBoundingClientRect();
      const x = (ev.clientX - rect.left) * (W / rect.width);
      const y = (ev.clientY - rect.top) * (H / rect.height);

      if (state.phase !== 'dress') return;

      // show off button
      if (x >= SHOW_BTN.x && x <= SHOW_BTN.x + SHOW_BTN.w && y >= SHOW_BTN.y && y <= SHOW_BTN.y + SHOW_BTN.h) {
        submit();
        return;
      }
      // palette
      for (let i = 0; i < PALETTE.length; i++) {
        const px = PAL_X + i * PAL_GAP, py = PAL_Y;
        if ((x - px) * (x - px) + (y - py) * (y - py) <= (PAL_R + 6) * (PAL_R + 6)) {
          setColor(PALETTE[i].hex);
          return;
        }
      }
      // category tabs
      for (let i = 0; i < CATS.length; i++) {
        const tx = PANEL.x + 14 + i * 64;
        if (x >= tx && x <= tx + 60 && y >= PANEL.y + 12 && y <= PANEL.y + 42) {
          setCat(CATS[i].key);
          return;
        }
      }
      // item cards
      const list = ITEMS[state.activeCat] || [];
      for (let i = 0; i < list.length; i++) {
        const bx = PANEL.x + 14 + (i % 2) * 152;
        const by = PANEL.y + 60 + Math.floor(i / 2) * 78;
        if (x >= bx && x <= bx + 140 && y >= by && y <= by + 64) {
          equip(state.activeCat, list[i].id);
          return;
        }
      }
    });

    document.addEventListener('keydown', (ev) => {
      if (!state) return;
      if (ev.code === 'Space' || ev.key === 'Enter') {
        ev.preventDefault();
        if (state.phase === 'dress') submit();
      }
      if (ev.key === 'ArrowRight') {
        const idx = CATS.findIndex((c) => c.key === state.activeCat);
        setCat(CATS[(idx + 1) % CATS.length].key);
      }
      if (ev.key === 'ArrowLeft') {
        const idx = CATS.findIndex((c) => c.key === state.activeCat);
        setCat(CATS[(idx + CATS.length - 1) % CATS.length].key);
      }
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
      title: 'Dress-Up Studio',
      emoji: '👗',
      difficulties: [{ key: 'easy', label: 'Easy', value: 'easy' }, { key: 'medium', label: 'Medium', value: 'medium' }, { key: 'hard', label: 'Hard', value: 'hard' }],
      onDifficulty: (key) => newGame(key),
      onReset: () => newGame()
    });
  } else if (typeof document !== 'undefined') {
    newGame('easy');
  }

  const canvas = el('game-canvas');
  if (canvas) setupInput(canvas);
  if (canvas) {
    const rb = el('restart-btn');
    if (rb) {
      const orig = rb.onclick;
      rb.addEventListener('click', () => {
        if (orig) orig();
        newGame();
      });
    }
  }

  requestAnimationFrame(loop);

  window.__dress = {
    state,
    init: newGame,
    newGame,
    equip,
    setColor,
    setCat,
    submit,
    nextChallenge,
    finish,
    update,
    draw,
    cfg: DIFFS,
    W, H,
    CHALLENGES,
    ITEMS,
    findItem
  };
})();
