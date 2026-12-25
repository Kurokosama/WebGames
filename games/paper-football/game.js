(() => {
  'use strict';

  const W = 900;
  const H = 560;
  const BALL_START_X = 140;
  const BEST_KEY = 'best-paper-football';
  const TOTAL_KICKS = 8;

  const DIFFS = {
    easy: { postsX: 742, gap: 96, power: 3.15, maxPower: 640, wind: 42, mult: 1.0 },
    medium: { postsX: 754, gap: 84, power: 3.0, maxPower: 680, wind: 58, mult: 1.15 },
    hard: { postsX: 766, gap: 72, power: 2.9, maxPower: 720, wind: 74, mult: 1.3 }
  };

  const state = {
    cfg: DIFFS.easy,
    diff: 'easy',
    phase: 'aim',
    kicksLeft: TOTAL_KICKS,
    kickIdx: 0,
    score: 0,
    best: 0,
    ball: { x: BALL_START_X, y: 400, vx: 0, vy: 0, rot: 0 },
    goalCenter: 260,
    gap: 96,
    wind: 0,
    dragging: false,
    dragNow: null,
    trail: [],
    resultTimer: 0,
    lastResult: 0,
    msg: '',
    msgTimer: 0,
    floats: [],
    shake: 0,
    result: null,
    modal: null
  };

  const el = (id) => document.getElementById(id);
  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function loadBest() {
    try {
      const saved = Number(localStorage.getItem(BEST_KEY) || 0);
      state.best = Number.isFinite(saved) ? saved : 0;
    } catch (e) {
      state.best = 0;
    }
  }

  function setText(id, value) {
    const node = el(id);
    if (node) node.textContent = String(value);
  }

  function syncStats() {
    setText('stat-kicks', state.kicksLeft);
    setText('stat-score', state.score);
    setText('stat-wind', (state.wind >= 0 ? '→ ' : '← ') + Math.abs(Math.round(state.wind)));
    setText('stat-best', state.best);
  }

  function showModal(show, title, text) {
    if (show) state.modal = { title: title, text: text, shown: true };
    const modal = el('modal');
    if (!modal) return;
    const titleNode = el('modal-title');
    const textNode = el('modal-text');
    if (title && titleNode) titleNode.textContent = title;
    if (text && textNode) textNode.textContent = text;
    if (show) modal.classList.remove('hidden');
    else modal.classList.add('hidden');
  }

  function say(text, seconds) {
    state.msg = text;
    state.msgTimer = seconds || 1.4;
  }

  function floatText(text, x, y, color) {
    state.floats.push({ text: text, x: x, y: y, life: 1.2, color: color || '#ffe066' });
  }

  function gapFor(idx) {
    return Math.max(58, state.cfg.gap - idx * 3);
  }

  function newGame(diffKey) {
    const key = DIFFS[diffKey] ? diffKey : 'easy';
    state.diff = key;
    state.cfg = DIFFS[key];
    loadBest();
    state.phase = 'aim';
    state.kicksLeft = TOTAL_KICKS;
    state.kickIdx = 0;
    state.score = 0;
    state.dragging = false;
    state.dragNow = null;
    state.trail = [];
    state.resultTimer = 0;
    state.lastResult = 0;
    state.msg = '';
    state.msgTimer = 0;
    state.floats = [];
    state.shake = 0;
    state.result = null;
    showModal(false);
    resetKick();
    syncStats();
  }

  function resetKick() {
    state.ball = { x: BALL_START_X, y: rand(340, 470), vx: 0, vy: 0, rot: 0 };
    state.goalCenter = rand(205, 330);
    state.gap = gapFor(state.kickIdx);
    state.wind = rand(-state.cfg.wind, state.cfg.wind);
    state.dragging = false;
    state.dragNow = null;
    state.trail = [];
    state.phase = 'aim';
    syncStats();
  }

  function startDrag(x, y) {
    if (state.phase !== 'aim') return false;
    state.dragging = true;
    state.dragNow = { x: x, y: y };
    return true;
  }

  function moveDrag(x, y) {
    if (!state.dragging) return false;
    state.dragNow = { x: x, y: y };
    return true;
  }

  function endDrag(x, y) {
    if (!state.dragging) return false;
    state.dragging = false;
    const px = x == null ? (state.dragNow ? state.dragNow.x : state.ball.x) : x;
    const py = y == null ? (state.dragNow ? state.dragNow.y : state.ball.y) : y;
    state.dragNow = null;
    const dx = px - state.ball.x;
    const dy = py - state.ball.y;
    const len = Math.hypot(dx, dy);
    if (len < 18) {
      say('Flick further — drag toward the posts!', 1.1);
      return false;
    }
    const speed = Math.min(state.cfg.maxPower, len * state.cfg.power);
    const vx = (dx / len) * speed;
    const vy = (dy / len) * speed;
    return kick(vx, vy);
  }

  function kick(vx, vy) {
    if (state.phase !== 'aim') return false;
    if (!Number.isFinite(vx) || !Number.isFinite(vy)) return false;
    state.ball.vx = vx;
    state.ball.vy = vy;
    state.ball.rot = Math.atan2(vy, vx);
    state.phase = 'fly';
    state.trail = [];
    state.kicksLeft = Math.max(0, state.kicksLeft - 1);
    syncStats();
    return true;
  }

  function evaluateCrossing(yCross) {
    const half = state.gap / 2;
    const d = Math.abs(yCross - state.goalCenter);
    if (d <= half - 8) {
      if (d <= state.gap / 4) floatText('PERFECT +3', state.cfg.postsX - 60, state.goalCenter - 30, '#b6ff5c');
      return { pts: 3, kind: 'goal' };
    }
    if (Math.abs(d - half) <= 14) {
      return { pts: 1, kind: 'post' };
    }
    return { pts: 0, kind: 'miss' };
  }

  function resolveKick(result) {
    state.phase = 'result';
    state.resultTimer = 1.15;
    state.lastResult = result.pts;
    state.score += result.pts;
    if (result.pts === 3) {
      say('🎯 Through the uprights! +3 points', 1.3);
      state.shake = 0.22;
      floatText('+3', state.cfg.postsX - 40, state.ball.y - 30, '#b6ff5c');
    } else if (result.pts === 1) {
      say('🔔 Off the post! +1 point', 1.3);
      state.shake = 0.3;
      floatText('+1', state.cfg.postsX - 40, state.ball.y - 30, '#ffd166');
    } else {
      say('❌ Wide! No points this kick.', 1.3);
      floatText('MISS', state.cfg.postsX - 40, state.ball.y - 30, '#ff8f8f');
    }
    syncStats();
  }

  function finish(won) {
    if (state.phase === 'over') return;
    state.phase = 'over';
    const finalScore = Math.round(state.score * state.cfg.mult);
    if (finalScore > state.best) {
      state.best = finalScore;
      try { localStorage.setItem(BEST_KEY, String(state.best)); } catch (e) {}
    }
    let title = '🏈 Nice Kick!';
    if (finalScore >= 18) title = '🏆 Paper Football Champ!';
    else if (finalScore >= 10) title = '✨ Field Goal Artist!';
    const text = 'You scored ' + finalScore + ' points over ' + TOTAL_KICKS + ' kicks' +
      (won ? '.' : ' before time ran out.') + ' Best: ' + state.best + '.';
    state.result = { score: finalScore, won: !!won };
    showModal(true, title, text);
    syncStats();
  }

  function update(dt) {
    if (state.phase === 'over') return;
    if (dt > 0.05) dt = 0.05;

    state.msgTimer = Math.max(0, state.msgTimer - dt);
    state.shake = Math.max(0, state.shake - dt);
    for (let i = state.floats.length - 1; i >= 0; i--) {
      const f = state.floats[i];
      f.y -= 38 * dt;
      f.life -= dt;
      if (f.life <= 0) state.floats.splice(i, 1);
    }

    if (state.phase === 'aim') return;

    if (state.phase === 'result') {
      state.resultTimer -= dt;
      if (state.resultTimer <= 0) {
        if (state.kickIdx + 1 >= TOTAL_KICKS) {
          finish(true);
        } else {
          state.kickIdx += 1;
          resetKick();
          say('Kick ' + (state.kickIdx + 1) + ' of ' + TOTAL_KICKS + ' — watch the wind!', 1.2);
        }
      }
      return;
    }

    if (state.phase !== 'fly') return;

    const b = state.ball;
    const prevX = b.x;
    const prevY = b.y;

    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.vy += state.wind * dt * 0.55;

    const drag = 1 - 0.6 * dt;
    b.vx *= drag;
    b.vy *= drag;

    b.rot = Math.atan2(b.vy, b.vx);
    state.trail.push({ x: b.x, y: b.y, life: 0.45 });
    if (state.trail.length > 26) state.trail.shift();
    for (const t of state.trail) t.life -= dt;

    const postsX = state.cfg.postsX;
    if (prevX < postsX && b.x >= postsX) {
      const t = (postsX - prevX) / (b.x - prevX || 0.0001);
      const yCross = prevY + (b.y - prevY) * t;
      b.x = postsX;
      b.y = yCross;
      resolveKick(evaluateCrossing(yCross));
      return;
    }

    if (b.x > W + 40 || b.y < -60 || b.y > H + 60 || Math.hypot(b.vx, b.vy) < 22) {
      resolveKick({ pts: 0, kind: 'miss' });
    }
  }

  // ---------- drawing ----------
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
  }

  function drawField(ctx) {
    const top = 44;
    const bottom = H - 24;
    // stands / sky
    ctx.fillStyle = '#0c2013';
    ctx.fillRect(0, 0, W, top);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
    for (let x = 0; x < W; x += 46) ctx.fillRect(x + 6, 8, 30, top - 16);

    // grass with mowing stripes
    for (let i = 0; i < 10; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#2f7d43' : '#2a703c';
      ctx.fillRect((i * W) / 10, top, W / 10 + 1, bottom - top);
    }

    // yard lines
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.6)';
    ctx.lineWidth = 3;
    for (let x = 60; x < W - 20; x += 84) {
      ctx.beginPath();
      ctx.moveTo(x, top + 8);
      ctx.lineTo(x, bottom - 8);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.font = '700 14px "Nunito", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(String(Math.round((x - 60) / 84) * 10), x, bottom - 14);
    }

    // end zone
    ctx.fillStyle = 'rgba(14, 60, 28, 0.75)';
    ctx.fillRect(W - 130, top, 130, bottom - top);
    ctx.save();
    ctx.translate(W - 64, (top + bottom) / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.font = '900 30px "Nunito", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('END ZONE', 0, 0);
    ctx.restore();

    // goal posts
    const postsX = state.cfg.postsX;
    const half = state.gap / 2;
    const postTop = state.goalCenter - half;
    const postBottom = state.goalCenter + half;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
    ctx.fillRect(postsX - 8, postTop - 8, 16, state.gap + 16);
    for (const py of [postTop, postBottom]) {
      ctx.fillStyle = '#ffd93d';
      roundRect(ctx, postsX - 8, py - 9, 16, 74, 8);
      ctx.fill();
      ctx.strokeStyle = '#a67c00';
      ctx.lineWidth = 2;
      ctx.stroke();
      // flag
      ctx.fillStyle = '#ff6b6b';
      ctx.beginPath();
      ctx.moveTo(postsX + 8, py - 9);
      ctx.lineTo(postsX + 30, py - 2);
      ctx.lineTo(postsX + 8, py + 5);
      ctx.closePath();
      ctx.fill();
    }
    // goal gap glow
    ctx.fillStyle = 'rgba(150, 255, 120, 0.14)';
    ctx.fillRect(postsX - 8, postTop + 65, 16, state.gap - 130 > 0 ? state.gap - 130 : 0);

    // ball position marker when aiming
    ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.beginPath();
    ctx.ellipse(BALL_START_X, state.ball.y, 40, 14, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawTrail(ctx) {
    for (const t of state.trail) {
      ctx.globalAlpha = Math.max(0, t.life * 1.4);
      ctx.fillStyle = '#fffdf2';
      ctx.beginPath();
      ctx.arc(t.x - 14, t.y, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawBall(ctx) {
    const b = state.ball;
    ctx.save();
    ctx.translate(b.x, b.y);
    // shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
    ctx.beginPath();
    ctx.ellipse(6, 12, 24, 8, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.rotate(b.rot);
    const fold = ctx.createLinearGradient(-24, -20, 24, 20);
    fold.addColorStop(0, '#ffffff');
    fold.addColorStop(1, '#e8e2d0');
    ctx.fillStyle = fold;
    ctx.beginPath();
    ctx.moveTo(24, 0);
    ctx.lineTo(-22, -20);
    ctx.lineTo(-22, 20);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#b9b39f';
    ctx.lineWidth = 2;
    ctx.stroke();
    // folded crease
    ctx.strokeStyle = 'rgba(150, 145, 125, 0.7)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(24, 0);
    ctx.lineTo(-22, 0);
    ctx.stroke();
    // yard line drawn on the paper
    ctx.strokeStyle = 'rgba(180, 60, 60, 0.55)';
    ctx.beginPath();
    ctx.moveTo(2, -12);
    ctx.lineTo(10, 12);
    ctx.stroke();
    ctx.restore();
  }

  function drawAim(ctx) {
    if (!state.dragging || !state.dragNow) return;
    const b = state.ball;
    const dx = state.dragNow.x - b.x;
    const dy = state.dragNow.y - b.y;
    const len = Math.hypot(dx, dy) || 1;
    const power = Math.min(1, len / 260);
    ctx.save();
    ctx.setLineDash([12, 9]);
    ctx.lineWidth = 4;
    ctx.strokeStyle = power > 0.85 ? 'rgba(255, 120, 120, 0.85)' : power > 0.5 ? 'rgba(255, 224, 102, 0.85)' : 'rgba(180, 255, 150, 0.8)';
    ctx.beginPath();
    ctx.moveTo(b.x, b.y);
    const tipX = b.x + (dx / len) * (140 + 220 * power);
    const tipY = b.y + (dy / len) * (140 + 220 * power);
    ctx.lineTo(tipX, tipY);
    ctx.stroke();
    ctx.setLineDash([]);
    // arrow head
    const ang = Math.atan2(dy, dx);
    ctx.fillStyle = ctx.strokeStyle;
    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(tipX - 16 * Math.cos(ang - 0.4), tipY - 16 * Math.sin(ang - 0.4));
    ctx.lineTo(tipX - 16 * Math.cos(ang + 0.4), tipY - 16 * Math.sin(ang + 0.4));
    ctx.closePath();
    ctx.fill();
    // power bar near the ball
    ctx.fillStyle = 'rgba(6, 18, 10, 0.72)';
    roundRect(ctx, b.x - 44, b.y + 34, 88, 12, 6);
    ctx.fill();
    ctx.fillStyle = power > 0.85 ? '#ff7b7b' : power > 0.5 ? '#ffe066' : '#9fe8a6';
    roundRect(ctx, b.x - 42, b.y + 36, 84 * power, 8, 4);
    ctx.fill();
    ctx.restore();
  }

  function drawHud(ctx) {
    // wind arrow
    ctx.fillStyle = 'rgba(6, 20, 12, 0.6)';
    roundRect(ctx, 22, 20, 186, 44, 22);
    ctx.fill();
    ctx.fillStyle = '#d7f5c9';
    ctx.font = '800 15px "Nunito", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('WIND', 38, 47);
    const strength = Math.min(1, Math.abs(state.wind) / 90);
    ctx.fillStyle = state.wind >= 0 ? '#9fe8a6' : '#ff9f9f';
    ctx.beginPath();
    const ax = 90 + 40 * strength;
    ctx.moveTo(ax, 40);
    ctx.lineTo(ax + (state.wind >= 0 ? 26 : -26), 40);
    ctx.lineTo(ax + (state.wind >= 0 ? 14 : -14), 33);
    ctx.lineTo(ax + (state.wind >= 0 ? 14 : -14), 47);
    ctx.closePath();
    ctx.fill();

    // kicks left
    ctx.fillStyle = 'rgba(6, 20, 12, 0.6)';
    roundRect(ctx, W - 230, 20, 208, 44, 22);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = '800 16px "Nunito", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('KICKS LEFT', W - 212, 47);
    for (let i = 0; i < TOTAL_KICKS; i++) {
      ctx.fillStyle = i < state.kicksLeft ? '#ffe066' : 'rgba(255, 255, 255, 0.22)';
      ctx.beginPath();
      ctx.arc(W - 124 + i * 14, 38, 5, 0, Math.PI * 2);
      ctx.fill();
    }

    // score
    ctx.fillStyle = 'rgba(6, 20, 12, 0.6)';
    roundRect(ctx, 22, 76, 120, 40, 20);
    ctx.fill();
    ctx.fillStyle = '#ffe066';
    ctx.font = '900 20px "Nunito", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('⭐ ' + state.score, 40, 103);

    // message
    if (state.msgTimer > 0) {
      ctx.globalAlpha = Math.min(1, state.msgTimer * 2);
      ctx.fillStyle = 'rgba(8, 26, 14, 0.9)';
      roundRect(ctx, 250, 80, 400, 44, 22);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = '800 16px "Nunito", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(state.msg, 450, 108);
      ctx.globalAlpha = 1;
    }

    // floats
    ctx.font = '800 20px "Nunito", sans-serif';
    ctx.textAlign = 'center';
    for (const f of state.floats) {
      ctx.globalAlpha = Math.max(0, Math.min(1, f.life * 1.5));
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;
  }

  function draw() {
    const canvas = el('game-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.save();
    const shake = state.shake > 0 ? Math.sin(state.shake * 80) * state.shake * 10 : 0;
    ctx.translate(shake, 0);
    drawField(ctx);
    drawTrail(ctx);
    drawBall(ctx);
    drawAim(ctx);
    ctx.restore();
    drawHud(ctx);
  }

  // ---------- input ----------
  function canvasPoint(event) {
    const canvas = el('game-canvas');
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * W,
      y: ((event.clientY - rect.top) / rect.height) * H
    };
  }

  function bind() {
    const canvas = el('game-canvas');
    if (canvas) {
      canvas.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        const p = canvasPoint(event);
        startDrag(p.x, p.y);
        if (canvas.setPointerCapture && event.pointerId != null) {
          try { canvas.setPointerCapture(event.pointerId); } catch (e) {}
        }
      });
      canvas.addEventListener('pointermove', (event) => {
        if (!state.dragging) return;
        event.preventDefault();
        const p = canvasPoint(event);
        moveDrag(p.x, p.y);
      });
      canvas.addEventListener('pointerup', (event) => {
        event.preventDefault();
        const p = canvasPoint(event);
        endDrag(p.x, p.y);
      });
      canvas.addEventListener('pointercancel', () => {
        state.dragging = false;
        state.dragNow = null;
      });
    }

    if (typeof window.initGameFrame === 'function') {
      window.initGameFrame({
        title: 'Paper Football',
        emoji: '🏈',
        difficulties: [
          { value: 'easy', label: 'Easy' },
          { value: 'medium', label: 'Medium' },
          { value: 'hard', label: 'Hard' }
        ],
        defaultDifficulty: 'easy',
        onDifficulty: function (key) { newGame(key); },
        onRestart: function () { newGame(state.diff); }
      });
    }
  }

  function init() {
    loadBest();
    bind();
    newGame('easy');
    let last = 0;
    function loop(now) {
      if (!last) last = now;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      update(dt);
      draw();
      requestAnimationFrame(loop);
    }
    requestAnimationFrame(loop);
  }

  window.__foot = {
    state: state,
    init: init,
    newGame: newGame,
    update: update,
    draw: draw,
    startDrag: startDrag,
    moveDrag: moveDrag,
    endDrag: endDrag,
    kick: kick,
    finish: finish,
    evaluateCrossing: evaluateCrossing,
    cfg: DIFFS,
    W: W,
    H: H,
    BALL_START_X: BALL_START_X,
    TOTAL_KICKS: TOTAL_KICKS
  };

  init();
})();
