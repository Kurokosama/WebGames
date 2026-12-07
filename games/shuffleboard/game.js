/* Shuffleboard — charge, slide and settle the pucks in the scoring zones */
(function () {
  'use strict';

  const W = 900;
  const H = 560;
  const BEST_KEY = 'best-shuffleboard';
  const LANE_LEFT = 280;
  const LANE_RIGHT = 620;
  const LAUNCH_Y = 506;
  const PUCK_R = 26;

  const DIFFS = {
    easy: {
      rolls: 8, decel: 235, mult: 1.0,
      zones: [
        { pts: 3, y0: 70, y1: 135, color: '#ff7b7b' },
        { pts: 2, y0: 135, y1: 205, color: '#ffd166' },
        { pts: 1, y0: 205, y1: 275, color: '#7ec8ff' }
      ]
    },
    medium: {
      rolls: 8, decel: 260, mult: 1.2,
      zones: [
        { pts: 3, y0: 72, y1: 122, color: '#ff7b7b' },
        { pts: 2, y0: 122, y1: 182, color: '#ffd166' },
        { pts: 1, y0: 182, y1: 246, color: '#7ec8ff' }
      ]
    },
    hard: {
      rolls: 8, decel: 285, mult: 1.5,
      zones: [
        { pts: 3, y0: 75, y1: 115, color: '#ff7b7b' },
        { pts: 2, y0: 115, y1: 170, color: '#ffd166' },
        { pts: 1, y0: 170, y1: 232, color: '#7ec8ff' }
      ]
    }
  };

  const canvas = document.getElementById('game-canvas');
  const ctx = canvas ? canvas.getContext('2d') : null;
  const els = {};

  const state = {
    status: 'idle',
    difficulty: 'easy',
    cfg: DIFFS.easy,
    pucksLeft: 8,
    rollIndex: 0,
    score: 0,
    best: 0,
    lastGain: null,
    aimX: W / 2,
    charging: false,
    power: 0,
    pucks: [],
    floats: [],
    msg: '',
    msgColor: '#fff',
    msgTime: 0,
    raf: 0,
    lastTs: 0
  };

  function $(id) { return document.getElementById(id); }
  function cacheEls() {
    els.pucks = $('stat-pucks');
    els.score = $('stat-score');
    els.best = $('stat-best');
    els.last = $('stat-last');
    els.hint = $('hint');
    els.modal = $('modal');
  }

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function round(v) { return Math.round(v); }
  function rand(min, max) { return min + Math.random() * (max - min); }

  function readBest() {
    try { return Number(localStorage.getItem(BEST_KEY)) || 0; } catch (e) { return 0; }
  }
  function saveBest() {
    try { localStorage.setItem(BEST_KEY, String(state.best)); } catch (e) { /* ignore */ }
  }

  function setMsg(text, color, seconds) {
    state.msg = text;
    state.msgColor = color || '#fff';
    state.msgTime = seconds || 1.1;
  }

  function addFloat(x, y, text, color) {
    state.floats.push({ x: x, y: y, text: text, color: color, life: 1.0 });
  }

  function newGame(difficulty) {
    state.difficulty = difficulty || 'easy';
    state.cfg = DIFFS[state.difficulty] || DIFFS.easy;
    state.status = 'playing';
    state.pucksLeft = state.cfg.rolls;
    state.rollIndex = 0;
    state.score = 0;
    state.best = readBest();
    state.lastGain = null;
    state.aimX = W / 2;
    state.charging = false;
    state.power = 0;
    state.pucks = [];
    state.floats = [];
    state.msg = '';
    state.msgTime = 0;
    if (typeof hideModal === 'function') hideModal();
    else if (els.modal) els.modal.classList.add('hidden');
    syncStats();
    startLoop();
  }

  function syncStats() {
    if (els.pucks) els.pucks.textContent = String(state.pucksLeft);
    if (els.score) els.score.textContent = String(state.score);
    if (els.best) els.best.textContent = String(state.best);
    if (els.last) els.last.textContent = state.lastGain === null ? '—' : (state.lastGain ? '+' + state.lastGain : 'miss');
  }

  function setAim(x) {
    state.aimX = clamp(x, LANE_LEFT + PUCK_R + 6, LANE_RIGHT - PUCK_R - 6);
  }

  function chargeStart() {
    if (state.status !== 'playing' || state.charging || state.pucksLeft <= 0) return;
    state.charging = true;
    state.power = 0;
  }

  function launchSpeed(power) {
    return 300 + power * 220;
  }

  function chargeEnd() {
    if (!state.charging || state.status !== 'playing') return null;
    const power = clamp(state.power, 0, 1);
    state.charging = false;
    state.power = 0;
    if (state.pucksLeft <= 0) return null;
    const gold = state.rollIndex > 0 && state.rollIndex % 4 === 0;
    const puck = {
      x: state.aimX,
      y: LAUNCH_Y,
      vy: -launchSpeed(power),
      r: gold ? PUCK_R + 2 : PUCK_R,
      gold: gold,
      settled: false,
      color: gold ? '#ffd93b' : (state.rollIndex % 2 === 0 ? '#e05c5c' : '#4f8fe8')
    };
    state.pucks.push(puck);
    state.pucksLeft -= 1;
    state.rollIndex += 1;
    syncStats();
    return puck;
  }

  function zoneForY(y) {
    const zones = state.cfg.zones;
    for (let i = 0; i < zones.length; i++) {
      if (y >= zones[i].y0 && y <= zones[i].y1) return zones[i];
    }
    return null;
  }

  function settlePuck(puck) {
    if (!puck || puck.settled) return 0;
    puck.settled = true;
    const zone = zoneForY(puck.y);
    let gain = 0;
    if (zone) {
      gain = round(zone.pts * 10 * state.cfg.mult * (puck.gold ? 2 : 1));
      setMsg(zone.pts === 3 ? 'PERFECT 3!' : 'Zone ' + zone.pts + '!', zone.color, 1.0);
      addFloat(puck.x, puck.y - 30, '+' + gain, zone.color);
    } else if (puck.y < state.cfg.zones[0].y0) {
      setMsg('Off the table!', '#ff9f9f', 1.0);
      addFloat(puck.x, puck.y - 30, 'off', '#ff9f9f');
    } else {
      setMsg('Too soft…', '#c9b189', 1.0);
      addFloat(puck.x, puck.y - 30, 'short', '#c9b189');
    }
    state.score += gain;
    state.lastGain = gain;
    if (state.pucksLeft === 0 && state.pucks.every(function (p) { return p.settled; })) {
      finish();
    }
    syncStats();
    return gain;
  }

  function update(dt) {
    if (state.status !== 'playing') return;
    if (state.msgTime > 0) state.msgTime = Math.max(0, state.msgTime - dt);

    if (state.charging) state.power = Math.min(1, state.power + 1.8 * dt);

    for (let i = 0; i < state.pucks.length; i++) {
      const p = state.pucks[i];
      if (p.settled) continue;
      p.y += p.vy * dt;
      p.vy += state.cfg.decel * dt;
      if (p.vy >= 0) {
        p.vy = 0;
        settlePuck(p);
      }
    }

    for (let i = state.floats.length - 1; i >= 0; i--) {
      state.floats[i].y -= 30 * dt;
      state.floats[i].life -= dt;
      if (state.floats[i].life <= 0) state.floats.splice(i, 1);
    }
    if (state.pucksLeft === 0 && state.pucks.every(function (p) { return p.settled; })) finish();
    syncStats();
  }

  function finish() {
    if (state.status === 'over') return;
    state.status = 'over';
    if (state.score > state.best) {
      state.best = state.score;
      saveBest();
    }
    const mult = state.cfg.mult;
    let title = '🥏 Good Push!';
    if (state.score >= round(180 * mult)) title = '🏆 Shuffle Master!';
    else if (state.score >= round(90 * mult)) title = '🎉 Nice Slide!';
    const text = 'You scored ' + state.score + ' with ' + state.cfg.rolls + ' pucks (best ' + state.best + ').';
    if (typeof showModal === 'function') showModal(title, text, 'Play Again', function () { init(state.difficulty); });
    else if (els.modal) {
      els.modal.classList.remove('hidden');
      const mt = $('modal-title');
      const mx = $('modal-text');
      if (mt) mt.textContent = title;
      if (mx) mx.textContent = text;
    }
    syncStats();
  }

  function drawTable() {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#c79a5b');
    g.addColorStop(0.5, '#b9894d');
    g.addColorStop(1, '#a3743d');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // Wooden grain lines.
    ctx.strokeStyle = 'rgba(92, 58, 22, 0.16)';
    ctx.lineWidth = 1.5;
    for (let y = 24; y < H; y += 18) {
      ctx.beginPath();
      ctx.moveTo(0, y + Math.sin(y) * 3);
      ctx.lineTo(W, y + Math.cos(y) * 3);
      ctx.stroke();
    }

    // Side rails.
    ctx.fillStyle = '#6b4a26';
    ctx.fillRect(LANE_LEFT - 18, 0, 18, H);
    ctx.fillRect(LANE_RIGHT, 0, 18, H);

    // Scoring zones.
    const zones = state.cfg.zones;
    for (let i = 0; i < zones.length; i++) {
      const z = zones[i];
      ctx.fillStyle = z.color;
      ctx.globalAlpha = 0.82;
      ctx.fillRect(LANE_LEFT, z.y0, LANE_RIGHT - LANE_LEFT, z.y1 - z.y0);
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#3a2410';
      ctx.font = 'bold 22px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(String(z.pts), (LANE_LEFT + LANE_RIGHT) / 2, (z.y0 + z.y1) / 2 + 8);
      ctx.strokeStyle = 'rgba(58, 36, 16, 0.35)';
      ctx.lineWidth = 2;
      ctx.strokeRect(LANE_LEFT, z.y0, LANE_RIGHT - LANE_LEFT, z.y1 - z.y0);
    }

    // Foul line / launch area.
    ctx.strokeStyle = 'rgba(58, 36, 16, 0.45)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(LANE_LEFT, 320);
    ctx.lineTo(LANE_RIGHT, 320);
    ctx.stroke();

    // Launch pad.
    ctx.fillStyle = 'rgba(58, 36, 16, 0.3)';
    ctx.beginPath();
    ctx.roundRect(LANE_LEFT, 452, LANE_RIGHT - LANE_LEFT, 62, 10);
    ctx.fill();
  }

  function drawPucks() {
    // Launcher ghost.
    if (state.status === 'playing' && state.pucksLeft > 0) {
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 8]);
      ctx.beginPath();
      ctx.moveTo(state.aimX, LAUNCH_Y - PUCK_R);
      ctx.lineTo(state.aimX, 60);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(255, 209, 102, 0.85)';
      ctx.beginPath();
      ctx.arc(state.aimX, LAUNCH_Y, PUCK_R, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#8a5a14';
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    for (let i = 0; i < state.pucks.length; i++) {
      const p = state.pucks[i];
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.35)';
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 4;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.beginPath();
      ctx.arc(p.x - p.r * 0.3, p.y - p.r * 0.3, p.r * 0.32, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = p.gold ? '#9c7410' : 'rgba(0,0,0,0.35)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.stroke();
      if (p.gold) {
        ctx.fillStyle = '#7a5a08';
        ctx.font = 'bold 16px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('★', p.x, p.y + 6);
      }
    }

    for (let i = 0; i < state.floats.length; i++) {
      const f = state.floats[i];
      ctx.globalAlpha = Math.max(0, f.life * 1.3);
      ctx.fillStyle = f.color;
      ctx.font = 'bold 24px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;
  }

  function drawHud() {
    // Power meter.
    const bx = 24;
    const by = H - 44;
    const bw = 250;
    const bh = 20;
    ctx.fillStyle = 'rgba(30, 18, 8, 0.65)';
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, bh, 10);
    ctx.fill();
    const pct = state.charging ? state.power : 0;
    const pg = ctx.createLinearGradient(bx, 0, bx + bw, 0);
    pg.addColorStop(0, '#7ee8a2');
    pg.addColorStop(0.6, '#ffd166');
    pg.addColorStop(1, '#ff6b6b');
    ctx.fillStyle = pg;
    if (pct > 0) {
      ctx.beginPath();
      ctx.roundRect(bx + 3, by + 3, Math.max(0, (bw - 6) * pct), bh - 6, 8);
      ctx.fill();
    }
    ctx.fillStyle = '#fff6e2';
    ctx.font = 'bold 14px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('POWER', bx + 10, by + 15);

    if (state.msgTime > 0 && state.msg) {
      ctx.font = 'bold 26px system-ui, sans-serif';
      ctx.textAlign = 'center';
      const w = ctx.measureText(state.msg).width + 48;
      ctx.fillStyle = 'rgba(30, 18, 8, 0.8)';
      ctx.beginPath();
      ctx.roundRect(W / 2 - w / 2, 16, w, 46, 14);
      ctx.fill();
      ctx.fillStyle = state.msgColor;
      ctx.fillText(state.msg, W / 2, 48);
    }
  }

  function draw() {
    if (!ctx) return;
    drawTable();
    drawPucks();
    drawHud();
    if (state.status === 'over') {
      ctx.save();
      ctx.globalAlpha = 0.4;
      ctx.fillStyle = '#1b130b';
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
  }

  function loop(ts) {
    if (!state.lastTs) state.lastTs = ts;
    let dt = (ts - state.lastTs) / 1000;
    state.lastTs = ts;
    if (dt > 0.05) dt = 0.05;
    update(dt);
    draw();
    state.raf = requestAnimationFrame(loop);
  }

  function startLoop() {
    if (state.raf) cancelAnimationFrame(state.raf);
    state.lastTs = 0;
    state.raf = requestAnimationFrame(loop);
  }

  function pointerX(ev) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = W / Math.max(rect.width, 1);
    return (ev.clientX - rect.left) * scaleX;
  }

  function setupInput() {
    if (!canvas) return;
    canvas.addEventListener('pointermove', function (ev) {
      if (state.status !== 'playing') return;
      setAim(pointerX(ev));
    });
    canvas.addEventListener('pointerdown', function (ev) {
      if (state.status !== 'playing') return;
      setAim(pointerX(ev));
      chargeStart();
      ev.preventDefault();
    });
    window.addEventListener('pointerup', function () {
      if (state.charging) chargeEnd();
    });
    window.addEventListener('keydown', function (ev) {
      if (ev.key === ' ' && !ev.repeat) {
        if (state.status === 'playing') { chargeStart(); ev.preventDefault(); }
      }
    });
    window.addEventListener('keyup', function (ev) {
      if (ev.key === ' ') {
        if (state.charging) { chargeEnd(); ev.preventDefault(); }
      }
    });
  }

  function init(difficulty) {
    cacheEls();
    state.difficulty = difficulty || 'easy';
    newGame(state.difficulty);
    setupInput();
  }

  if (typeof initGameFrame === 'function') {
    initGameFrame({
      title: 'Shuffleboard',
      emoji: '🥏',
      difficulties: [
        { value: 'easy', label: 'Easy' },
        { value: 'medium', label: 'Medium' },
        { value: 'hard', label: 'Hard' }
      ],
      defaultDifficulty: 'easy',
      onDifficulty: function (diff) { init(diff); },
      onRestart: function () { init(state.difficulty); }
    });
  }

  window.__sh = {
    state: state,
    init: init,
    newGame: newGame,
    update: update,
    draw: draw,
    setAim: setAim,
    chargeStart: chargeStart,
    chargeEnd: chargeEnd,
    settlePuck: settlePuck,
    zoneForY: zoneForY,
    finish: finish,
    cfg: DIFFS,
    W: W,
    H: H,
    LANE_LEFT: LANE_LEFT,
    LANE_RIGHT: LANE_RIGHT,
    LAUNCH_Y: LAUNCH_Y
  };

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', function () { init('easy'); });
    } else {
      init('easy');
    }
  }
})();
