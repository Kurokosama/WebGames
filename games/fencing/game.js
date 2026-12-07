'use strict';

/* Fencing — parry the bot's lunges and riposte for five touches. */
(function () {
  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');
  const W = 900;
  const H = 560;

  const BEST_KEY = 'best-fencing';
  const GROUND_Y = 470;
  const PLAYER_X = 300;
  const BOT_X = 610;
  const MAX_TOUCHES = 5;

  const DIFFS = {
    easy: { windup: 0.6, lunge: 0.46, recover: 0.72, idleMin: 1.5, idleMax: 2.5, parryWindow: 0.44, mult: 1.0, botParry: 0.12 },
    medium: { windup: 0.52, lunge: 0.4, recover: 0.62, idleMin: 1.2, idleMax: 2.1, parryWindow: 0.38, mult: 1.2, botParry: 0.2 },
    hard: { windup: 0.45, lunge: 0.34, recover: 0.52, idleMin: 0.95, idleMax: 1.7, parryWindow: 0.32, mult: 1.5, botParry: 0.28 }
  };

  const state = {
    status: 'playing',
    difficulty: 'easy',
    cfg: DIFFS.easy,
    playerTouches: 0,
    botTouches: 0,
    maxTouches: MAX_TOUCHES,
    round: 1,
    botPhase: 'idle',
    botTimer: 2.0,
    botLunge: 0,
    playerAction: 'idle',
    actionTimer: 0,
    parryActive: 0,
    parryCd: 0,
    thrustCd: 0,
    score: 0,
    best: 0,
    msg: '',
    msgColor: '#fff',
    msgTime: 0,
    shake: 0,
    flash: 0,
    particles: [],
    floats: []
  };

  let best = 0;
  try { best = parseInt(localStorage.getItem(BEST_KEY), 10) || 0; } catch (err) { best = 0; }
  state.best = best;

  const rand = (lo, hi) => lo + Math.random() * (hi - lo);
  function el(id) { return document.getElementById(id); }

  function setMsg(text, color, hold) {
    state.msg = text;
    state.msgColor = color || '#fff';
    state.msgTime = hold || 1.2;
  }

  function hideModal() {
    const m = el('modal');
    if (m) m.classList.add('hidden');
  }

  function showModal(title, text, btn, cb) {
    const m = el('modal');
    if (typeof window.showModal === 'function') { window.showModal(title, text, btn, cb); return; }
    if (!m) return;
    if (el('modal-title')) el('modal-title').textContent = title;
    if (el('modal-text')) el('modal-text').textContent = text;
    m.classList.remove('hidden');
  }

  function sync() {
    if (el('stat-you')) el('stat-you').textContent = state.playerTouches;
    if (el('stat-bot')) el('stat-bot').textContent = state.botTouches;
    if (el('stat-touches')) el('stat-touches').textContent = state.playerTouches + '/' + state.maxTouches;
    if (el('stat-score')) el('stat-score').textContent = state.score;
    if (el('stat-best')) el('stat-best').textContent = Math.max(state.best, state.score);
  }

  function init(difficulty) {
    state.difficulty = difficulty || state.difficulty || 'easy';
    state.cfg = DIFFS[state.difficulty] || DIFFS.easy;
    state.status = 'playing';
    state.playerTouches = 0;
    state.botTouches = 0;
    state.round = 1;
    state.botPhase = 'idle';
    state.botTimer = rand(1.4, 2.2);
    state.botLunge = 0;
    state.playerAction = 'idle';
    state.actionTimer = 0;
    state.parryActive = 0;
    state.parryCd = 0;
    state.thrustCd = 0;
    state.score = 0;
    state.msg = '';
    state.msgTime = 0;
    state.shake = 0;
    state.flash = 0;
    state.particles.length = 0;
    state.floats.length = 0;
    state.best = best;
    hideModal();
    sync();
  }

  function newGame(difficulty) {
    init(difficulty);
    setMsg('En garde! Parry his lunges, then riposte!', '#ffe8b3', 2.0);
  }

  function playerParry() {
    if (state.status !== 'playing') return;
    if (state.parryCd > 0) return;
    state.playerAction = 'parry';
    state.parryActive = state.cfg.parryWindow;
    state.parryCd = 0.95;
    state.actionTimer = 0;
    setMsg('Parry stance', '#9ad0ff', 0.5);
    sync();
  }

  function playerThrust() {
    if (state.status !== 'playing') return;
    if (state.thrustCd > 0 || state.parryActive > 0) return;
    state.playerAction = 'thrust';
    state.thrustCd = 0.75;
    state.actionTimer = 0.34;

    if (state.botPhase === 'lunge') {
      // Thrusting into a lunge gets countered.
      botTouch('Countered!');
      return;
    }
    if (state.botPhase === 'windup' && Math.random() < state.cfg.botParry) {
      setMsg('Bot parries!', '#ffb3b3', 1.0);
      state.shake = 0.5;
      state.botPhase = 'recover';
      state.botTimer = state.cfg.recover;
      sync();
      return;
    }
    playerTouch();
  }

  function playerTouch() {
    state.playerTouches += 1;
    state.flash = 0.35;
    state.floats.push({ x: BOT_X, y: 250, text: 'TOUCHÉ!', color: '#ffe066', life: 1.0 });
    for (let i = 0; i < 12; i += 1) {
      state.particles.push({ x: BOT_X, y: 340, vx: rand(-160, 40), vy: rand(-220, -40), life: rand(0.25, 0.6), color: '#ffe066' });
    }
    setMsg('Touché! +' + Math.round(100 * state.cfg.mult), '#b9ffcf', 1.1);
    state.botPhase = 'recover';
    state.botTimer = state.cfg.recover * 0.7;
    state.botLunge = 0;
    if (state.playerTouches >= state.maxTouches) finish(true);
    sync();
  }

  function botTouch(label) {
    state.botTouches += 1;
    state.shake = 1;
    state.flash = 0.35;
    for (let i = 0; i < 12; i += 1) {
      state.particles.push({ x: PLAYER_X, y: 340, vx: rand(-40, 160), vy: rand(-220, -40), life: rand(0.25, 0.6), color: '#ff8f8f' });
    }
    setMsg(label || 'Touched!', '#ff9c9c', 1.2);
    state.playerAction = 'idle';
    state.actionTimer = 0;
    if (state.botTouches >= state.maxTouches) finish(false);
    sync();
  }

  function finish(playerWon) {
    if (state.status === 'over') return;
    state.status = 'over';
    state.score = state.playerTouches * Math.round(100 * state.cfg.mult) + (playerWon ? 300 : 0);
    if (state.score > best) {
      best = state.score;
      try { localStorage.setItem(BEST_KEY, String(best)); } catch (err) { /* ignore */ }
    }
    state.best = best;
    const title = playerWon ? '🏆 Touché Master!' : '🤺 Good Bout!';
    const text = 'Final score ' + state.score + ' — ' + state.playerTouches + ' touches to ' + state.botTouches +
      ' (best ' + best + ').';
    showModal(title, text, 'Play Again', () => newGame());
    sync();
  }

  function update(dt) {
    if (state.status !== 'playing') return;
    if (dt > 0.05) dt = 0.05;

    if (state.msgTime > 0) state.msgTime -= dt;
    if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 3);
    if (state.flash > 0) state.flash = Math.max(0, state.flash - dt * 2.2);
    if (state.parryActive > 0) state.parryActive = Math.max(0, state.parryActive - dt);
    if (state.parryCd > 0) state.parryCd = Math.max(0, state.parryCd - dt);
    if (state.thrustCd > 0) state.thrustCd = Math.max(0, state.thrustCd - dt);
    if (state.actionTimer > 0) {
      state.actionTimer = Math.max(0, state.actionTimer - dt);
      if (state.actionTimer === 0) state.playerAction = 'idle';
    }

    state.botTimer -= dt;
    if (state.botPhase === 'idle') {
      if (state.botTimer <= 0) {
        state.botPhase = 'windup';
        state.botTimer = state.cfg.windup;
        state.botLunge = 0;
      }
    } else if (state.botPhase === 'windup') {
      state.botLunge = Math.min(0.5, Math.max(0, 1 - state.botTimer / state.cfg.windup) * 0.5);
      if (state.botTimer <= 0) {
        state.botPhase = 'lunge';
        state.botTimer = state.cfg.lunge;
      }
    } else if (state.botPhase === 'lunge') {
      state.botLunge = Math.min(1, Math.max(0, 1 - state.botTimer / state.cfg.lunge));
      if (state.botTimer <= 0) {
        if (state.parryActive > 0) {
          setMsg('Parried! Riposte now!', '#9ad0ff', 1.2);
          state.botPhase = 'recover';
          state.botTimer = state.cfg.recover;
          state.flash = 0.3;
          state.botLunge = 0;
          state.floats.push({ x: PLAYER_X + 40, y: 260, text: 'PARRY!', color: '#9ad0ff', life: 1.0 });
          sync();
        } else {
          state.botPhase = 'recover';
          state.botTimer = state.cfg.recover;
          botTouch('Touched!');
        }
        state.botLunge = 0;
      }
    } else if (state.botPhase === 'recover') {
      state.botLunge = Math.max(0, state.botLunge - dt * 4);
      if (state.botTimer <= 0) {
        state.botPhase = 'idle';
        state.botTimer = rand(state.cfg.idleMin, state.cfg.idleMax);
      }
    }

    for (const p of state.particles) {
      p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 900 * dt; p.life -= dt;
    }
    state.particles = state.particles.filter((p) => p.life > 0);
    for (const f of state.floats) { f.y -= 40 * dt; f.life -= dt; }
    state.floats = state.floats.filter((f) => f.life > 0);
    sync();
  }

  function drawFencer(x, facingRight, blue, lunge, parry) {
    ctx.save();
    ctx.translate(x, GROUND_Y);
    if (facingRight) ctx.scale(1, 1); else ctx.scale(-1, 1);
    const lean = lunge * 34;
    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.ellipse(0, 4, 30, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    // Back leg
    ctx.strokeStyle = blue ? '#2d4f7c' : '#7c3030';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-4, -60);
    ctx.lineTo(-30, -4);
    ctx.stroke();
    // Front leg (lunge forward)
    ctx.beginPath();
    ctx.moveTo(2, -60);
    ctx.lineTo(26 + lean, -4);
    ctx.stroke();
    // Body
    const body = ctx.createLinearGradient(0, -130, 0, -60);
    body.addColorStop(0, blue ? '#e7f0ff' : '#ffe7e7');
    body.addColorStop(1, blue ? '#b8c9e6' : '#e6b8b8');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.roundRect(-16 + lean * 0.5, -126, 34, 66, 14);
    ctx.fill();
    // Arm + foil
    ctx.strokeStyle = blue ? '#9fc0e8' : '#e8a0a0';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(14 + lean * 0.6, -104);
    ctx.lineTo(50 + lean, -96 - lunge * 18);
    ctx.stroke();
    ctx.strokeStyle = '#cfd8e6';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(50 + lean, -96 - lunge * 18);
    ctx.lineTo(96 + lean, -92 - lunge * 26);
    ctx.stroke();
    // Head + mask
    ctx.fillStyle = '#f2f4f8';
    ctx.beginPath();
    ctx.arc(lean * 0.3, -142, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3c4354';
    ctx.beginPath();
    ctx.arc(lean * 0.3, -146, 20, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#6d7689';
    ctx.lineWidth = 2;
    for (let i = -1; i <= 1; i += 1) {
      ctx.beginPath();
      ctx.moveTo(lean * 0.3 + i * 7, -138);
      ctx.lineTo(lean * 0.3 + i * 7, -126);
      ctx.stroke();
    }
    // Parry flash
    if (parry) {
      ctx.strokeStyle = '#9ad0ff';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(46, -100, 22, -Math.PI / 2, Math.PI / 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  function draw() {
    ctx.save();
    if (state.shake > 0) ctx.translate(rand(-6, 6) * state.shake, rand(-4, 4) * state.shake);

    // Hall background
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#232838');
    bg.addColorStop(1, '#11141c');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    // Lights
    for (let i = 0; i < 3; i += 1) {
      ctx.fillStyle = 'rgba(255,240,200,0.07)';
      ctx.beginPath();
      ctx.arc(150 + i * 300, 0, 150, 0, Math.PI * 2);
      ctx.fill();
    }
    // Piste
    ctx.fillStyle = '#2f6d5a';
    ctx.beginPath();
    ctx.moveTo(110, 470);
    ctx.lineTo(790, 470);
    ctx.lineTo(830, 520);
    ctx.lineTo(70, 520);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#27594a';
    ctx.fillRect(70, 490, 760, 30);
    // Piste center line
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(450, 470);
    ctx.lineTo(450, 520);
    ctx.stroke();
    // En garde lines
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(300, 470); ctx.lineTo(300, 520);
    ctx.moveTo(610, 470); ctx.lineTo(610, 520);
    ctx.stroke();

    // Fencers
    const playerParry = state.playerAction === 'parry' && state.parryActive > 0;
    const playerLunge = state.playerAction === 'thrust' ? Math.max(0, state.actionTimer || 0) * 1.4 : 0;
    const botLunge = state.botLunge;
    drawFencer(PLAYER_X - botLunge * 0, true, true, playerLunge, playerParry);
    drawFencer(BOT_X - botLunge * 90, false, false, botLunge * 1.4, false);

    // Touch lights
    function touchLights(x, count, color, alignLeft) {
      for (let i = 0; i < MAX_TOUCHES; i += 1) {
        const on = i < count;
        ctx.beginPath();
        ctx.arc(x + (alignLeft ? i * 26 : -i * 26), 70, 9, 0, Math.PI * 2);
        ctx.fillStyle = on ? color : 'rgba(255,255,255,0.12)';
        ctx.fill();
        if (on) {
          ctx.shadowColor = color;
          ctx.shadowBlur = 14;
          ctx.fill();
          ctx.shadowBlur = 0;
        }
      }
    }
    touchLights(90, state.playerTouches, '#4ea1ff', true);
    touchLights(810, state.botTouches, '#ff5c5c', false);
    ctx.fillStyle = '#9fb0c8';
    ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('YOU', 90, 44);
    ctx.textAlign = 'right';
    ctx.fillText('BOT', 810, 44);

    // Attack cue
    if (state.botPhase === 'windup') {
      ctx.fillStyle = '#ffb84d';
      ctx.font = 'bold 24px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('!', BOT_X, 300);
    } else if (state.botPhase === 'lunge') {
      ctx.fillStyle = '#ff5c5c';
      ctx.font = 'bold 26px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('LUNGE!', BOT_X - 40, 300);
    }

    // Flash
    if (state.flash > 0) {
      ctx.fillStyle = 'rgba(255,220,120,' + (0.16 * state.flash) + ')';
      ctx.fillRect(0, 0, W, H);
    }
    // Particles
    for (const p of state.particles) {
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life * 2.2));
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    for (const f of state.floats) {
      ctx.globalAlpha = Math.max(0, f.life);
      ctx.fillStyle = f.color;
      ctx.font = 'bold 28px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;

    // Message
    if (state.msgTime > 0) {
      ctx.fillStyle = state.msgColor;
      ctx.font = 'bold 22px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(state.msg, W / 2, 536);
    }

    // Hint buttons for touch
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    ctx.beginPath(); ctx.roundRect(40, 500, 130, 40, 12); ctx.fill();
    ctx.beginPath(); ctx.roundRect(730, 500, 130, 40, 12); ctx.fill();
    ctx.fillStyle = '#cdd7e6';
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('PARRY', 105, 526);
    ctx.fillText('THRUST', 795, 526);

    if (state.status === 'over') {
      ctx.fillStyle = 'rgba(8,10,16,0.6)';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 38px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Bout over!', W / 2, H / 2 - 8);
      ctx.font = '20px system-ui, sans-serif';
      ctx.fillStyle = '#ffd7a8';
      ctx.fillText('Final score: ' + state.score, W / 2, H / 2 + 36);
    }
    ctx.restore();
  }

  function initGameFrame(opts) {
    init(opts.difficulty || 'easy');
    if (opts.title) {
      const h = el('game-title');
      if (h) h.textContent = opts.emoji + ' ' + opts.title;
    }
  }

  if (typeof window.initGameFrame === 'function') {
    window.initGameFrame({
      title: 'Fencing',
      emoji: '🤺',
      difficulties: [{ key: 'easy', label: 'Easy' }, { key: 'medium', label: 'Medium' }, { key: 'hard', label: 'Hard' }],
      onDifficulty: (key) => newGame(key),
      onReset: () => newGame()
    });
  }

  function pointerPos(e) {
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const y = ((e.clientY - rect.top) / rect.height) * canvas.height;
    return { x, y };
  }
  if (typeof canvas.addEventListener === 'function') {
    canvas.addEventListener('pointerdown', (e) => {
      const p = pointerPos(e);
      if (p.x > 700 && p.y > 480) playerThrust();
      else if (p.x < 200 && p.y > 480) playerParry();
      else playerThrust();
    });
  }
  if (typeof window.addEventListener === 'function') {
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space' || e.key === ' ') { e.preventDefault(); playerThrust(); }
      if (e.code === 'ArrowDown' || e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') { e.preventDefault(); playerParry(); }
    });
  }
  if (typeof el('modal-btn').addEventListener === 'function') {
    el('modal-btn').addEventListener('click', () => newGame());
  }
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => newGame('easy'));
    else newGame('easy');
  }

  let lastNow = 0;
  function loop(now) {
    const dt = lastNow ? Math.min(0.05, (now - lastNow) / 1000) : 0.016;
    lastNow = now;
    update(dt);
    draw();
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  window.__fence = {
    state, init, newGame, update, draw, playerThrust, playerParry, finish, initGameFrame,
    cfg: DIFFS, W, H, PLAYER_X, BOT_X, MAX_TOUCHES
  };
})();
