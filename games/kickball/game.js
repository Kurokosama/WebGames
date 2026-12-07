/* Kickball — time the kick, aim between fielders and score runs. */
(function () {
  'use strict';

  const canvas = document.getElementById('game-canvas');
  const ctx = canvas ? canvas.getContext('2d') : null;
  const W = 900;
  const H = 560;
  const BEST_KEY = 'best-kickball';

  const HOME = { x: 450, y: 476 };
  const MOUND = { x: 450, y: 250 };
  const PERFECT_Y = 468;
  const KICK_MIN = 414;
  const KICK_MAX = 516;

  const DIFFS = {
    easy: { kicks: 8, roll: 205, window: 74, mult: 1.0 },
    medium: { kicks: 8, roll: 255, window: 60, mult: 1.15 },
    hard: { kicks: 8, roll: 300, window: 48, mult: 1.3 }
  };

  const state = {
    cfg: DIFFS.easy,
    diff: 'easy',
    phase: 'ready', // ready | roll | fly | result | over
    kickIdx: 0,
    runs: 0,
    perfects: 0,
    best: 0,
    ballY: MOUND.y,
    ballX: MOUND.x,
    rollSpeed: 0,
    aim: 0,
    landX: 0,
    flyT: 0,
    flyFrom: null,
    flyTo: null,
    fielders: [],
    caughtBy: -1,
    msg: '',
    msgColor: '#fff',
    msgTimer: 0,
    resultText: '',
    resultPts: 0,
    resultTimer: 0,
    shake: 0,
    floats: [],
    confetti: [],
    modal: null,
    result: null
  };

  function el(id) { return document.getElementById(id); }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function roundRect(c, x, y, w, h, r) {
    c.beginPath();
    c.roundRect(x, y, w, h, r);
  }

  function loadBest() {
    try {
      const v = parseInt(localStorage.getItem(BEST_KEY), 10);
      state.best = Number.isFinite(v) ? v : 0;
    } catch (e) { state.best = 0; }
    syncStats();
  }

  function aimLabel() {
    if (state.aim < -0.25) return 'Left';
    if (state.aim > 0.25) return 'Right';
    return 'Center';
  }

  function syncStats() {
    const k = el('stat-kick'); if (k) k.textContent = String(Math.min(state.cfg.kicks, state.kickIdx + 1));
    const r = el('stat-runs'); if (r) r.textContent = String(state.runs);
    const a = el('stat-aim'); if (a) a.textContent = aimLabel();
    const b = el('stat-best'); if (b) b.textContent = String(state.best);
  }

  function say(text, color, dur) {
    state.msg = text;
    state.msgColor = color || '#fff';
    state.msgTimer = dur || 1.2;
  }

  function showModal(shown, title, text) {
    state.modal = shown ? { title: title, text: text } : null;
    const modal = el('modal');
    if (!modal) return;
    if (shown) {
      const t = el('modal-title'); if (t) t.textContent = title;
      const p = el('modal-text'); if (p) p.textContent = text;
      modal.classList.remove('hidden');
    } else {
      modal.classList.add('hidden');
    }
  }

  function newGame(diff) {
    state.diff = DIFFS[diff] ? diff : 'easy';
    state.cfg = DIFFS[state.diff];
    state.phase = 'ready';
    state.kickIdx = 0;
    state.runs = 0;
    state.perfects = 0;
    state.aim = 0;
    state.caughtBy = -1;
    state.msg = '';
    state.msgTimer = 0;
    state.resultText = '';
    state.resultPts = 0;
    state.resultTimer = 0;
    state.shake = 0;
    state.floats = [];
    state.confetti = [];
    state.result = null;
    showModal(false);
    startPitch();
  }

  function makeFielders() {
    const bases = [150, 330, 560, 760];
    const xs = bases.map((x) => clamp(x + rand(-55, 55), 70, 840));
    return xs.map((x) => ({ x: x, y: rand(212, 286), bob: rand(0, Math.PI * 2) }));
  }

  function startPitch() {
    state.phase = 'roll';
    state.ballX = MOUND.x + rand(-30, 30);
    state.ballY = MOUND.y;
    state.rollSpeed = state.cfg.roll * rand(0.92, 1.08);
    state.fielders = makeFielders();
    state.caughtBy = -1;
    state.aim = clamp(state.aim, -1, 1);
    state.resultText = '';
    state.resultPts = 0;
    syncStats();
  }

  function finish(won) {
    if (state.phase === 'over') return;
    state.phase = 'over';
    const finalScore = Math.round((state.runs * 100 + state.perfects * 25) * state.cfg.mult);
    if (finalScore > state.best) {
      state.best = finalScore;
      try { localStorage.setItem(BEST_KEY, String(state.best)); } catch (e) {}
    }
    let title = '⚽ Rookie Season!';
    if (finalScore >= 2000) title = '🏆 Home Run Hero!';
    else if (finalScore >= 1200) title = '✨ Slugger!';
    const text = 'You scored ' + state.runs + ' runs on ' + state.cfg.kicks + ' kicks' +
      ' with ' + state.perfects + ' perfect connections. Best: ' + state.best + '.';
    state.result = { score: finalScore, runs: state.runs, perfects: state.perfects, won: !!won };
    showModal(true, title, text);
    syncStats();
    return state.result;
  }

  function nextKick() {
    state.kickIdx += 1;
    if (state.kickIdx >= state.cfg.kicks) {
      finish(true);
      return;
    }
    startPitch();
  }

  function kick() {
    if (state.phase !== 'roll') return null;
    const btn = el('kick-btn');
    if (btn) btn.classList.add('pressed');
    setTimeout(() => { if (btn) btn.classList.remove('pressed'); }, 120);

    if (state.ballY < KICK_MIN) {
      state.resultText = '⏰ Too early — foul ball!';
      state.resultPts = 0;
      state.phase = 'result';
      state.resultTimer = 1.0;
      say('Too early! Wait for the plate.', '#ff9b7a', 1.0);
      syncStats();
      return { runs: 0, caught: false, early: true };
    }

    const quality = clamp(1 - Math.abs(state.ballY - PERFECT_Y) / state.cfg.window, 0, 1);
    if (quality > 0.9) state.perfects += 1;

    const landX = clamp(HOME.x + state.aim * 300 + rand(-22, 22), 70, 830);
    let minDist = Infinity;
    let caughtIdx = -1;
    state.fielders.forEach((f, i) => {
      const d = Math.abs(f.x - landX);
      if (d < minDist) { minDist = d; caughtIdx = i; }
    });

    let runs = 0;
    let text = '';
    const caught = minDist < 46;
    if (caught) {
      runs = 0;
      state.caughtBy = caughtIdx;
      text = '🧤 Caught by the fielder — out!';
      state.shake = 0.35;
    } else if (minDist > 320) {
      runs = 4;
      text = '🏆 HOME RUN! +4 runs!';
    } else {
      runs = 1 + Math.min(3, Math.floor(minDist / 150));
      text = runs === 1 ? '⚽ Base hit! +1 run'
        : runs === 2 ? '⚽⚽ Gap shot! +2 runs'
          : '⚽⚽⚽ Deep gap! +3 runs!';
    }

    state.runs += runs;
    state.resultPts = runs;
    state.resultText = text;
    state.phase = 'fly';
    state.flyT = 0;
    state.flyFrom = { x: HOME.x, y: HOME.y - 30 };
    state.flyTo = { x: landX, y: 250 };
    state.landX = landX;
    if (runs > 0) {
      for (let i = 0; i < 16; i++) {
        state.confetti.push({
          x: HOME.x, y: HOME.y - 40,
          vx: rand(-180, 180), vy: rand(-320, -120),
          life: rand(0.6, 1.1), color: ['#ffe066', '#7bdff2', '#ff8fa3'][i % 3], r: rand(2, 5)
        });
      }
    }
    syncStats();
    return { runs: runs, caught: caught, landX: landX };
  }

  function update(dt) {
    if (state.phase === 'over') return;
    if (dt > 0.05) dt = 0.05;
    state.msgTimer = Math.max(0, state.msgTimer - dt);
    state.shake = Math.max(0, state.shake - dt);

    for (let i = state.confetti.length - 1; i >= 0; i--) {
      const c = state.confetti[i];
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.vy += 300 * dt;
      c.life -= dt;
      if (c.life <= 0) state.confetti.splice(i, 1);
    }
    for (let i = state.floats.length - 1; i >= 0; i--) {
      const f = state.floats[i];
      f.y -= 34 * dt;
      f.life -= dt;
      if (f.life <= 0) state.floats.splice(i, 1);
    }

    if (state.phase === 'roll') {
      state.ballY += state.rollSpeed * dt;
      state.ballX += Math.sin(state.ballY * 0.03) * 6 * dt;
      if (state.ballY > KICK_MAX) {
        state.phase = 'result';
        state.resultText = '😅 Missed the kick!';
        state.resultPts = 0;
        state.resultTimer = 0.95;
        say('The ball rolled past — kick earlier!', '#ff9b7a', 1.1);
      }
    } else if (state.phase === 'fly') {
      state.flyT += dt;
      const t = Math.min(1, state.flyT / 0.85);
      state.ballX = state.flyFrom.x + (state.flyTo.x - state.flyFrom.x) * t;
      state.ballY = state.flyFrom.y + (state.flyTo.y - state.flyFrom.y) * t - Math.sin(t * Math.PI) * 120;
      if (t >= 1) {
        state.phase = 'result';
        state.resultTimer = 1.0;
        if (state.resultPts > 0) {
          state.floats.push({ text: '+' + state.resultPts, x: state.landX, y: 250, color: '#ffe066', life: 1.1 });
        }
      }
    } else if (state.phase === 'result') {
      state.resultTimer -= dt;
      if (state.resultTimer <= 0) nextKick();
    }
  }

  // ---------- drawing ----------
  function drawField() {
    const sky = ctx.createLinearGradient(0, 0, 0, 260);
    sky.addColorStop(0, '#8fd3f0');
    sky.addColorStop(1, '#cdeef7');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, 250);

    // distant treeline
    ctx.fillStyle = '#2f6e45';
    ctx.beginPath();
    ctx.moveTo(0, 236);
    for (let x = 0; x <= W; x += 60) {
      ctx.quadraticCurveTo(x + 30, 200 + ((x / 60) % 3) * 10, x + 60, 236);
    }
    ctx.lineTo(W, 250);
    ctx.lineTo(0, 250);
    ctx.closePath();
    ctx.fill();

    // outfield grass
    const grass = ctx.createLinearGradient(0, 240, 0, H);
    grass.addColorStop(0, '#4caf50');
    grass.addColorStop(1, '#2e7d32');
    ctx.fillStyle = grass;
    ctx.fillRect(0, 240, W, H - 240);

    // mowing stripes
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    for (let i = 0; i < 6; i++) {
      ctx.fillRect(i * 150, 240, 75, H - 240);
    }

    // outfield wall arc
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(450, 560, 380, Math.PI * 1.08, Math.PI * 1.92);
    ctx.stroke();

    // infield dirt diamond
    ctx.fillStyle = '#d3a05a';
    ctx.beginPath();
    ctx.moveTo(450, 560);
    ctx.lineTo(690, 400);
    ctx.lineTo(450, 268);
    ctx.lineTo(210, 400);
    ctx.closePath();
    ctx.fill();
    // grass square inside the diamond
    ctx.fillStyle = '#3f9a45';
    ctx.beginPath();
    ctx.moveTo(450, 520);
    ctx.lineTo(622, 400);
    ctx.lineTo(450, 306);
    ctx.lineTo(278, 400);
    ctx.closePath();
    ctx.fill();

    // base paths
    ctx.fillStyle = '#fff2d2';
    for (const b of [[622, 400], [450, 306], [278, 400]]) {
      ctx.beginPath();
      ctx.roundRect(b[0] - 12, b[1] - 12, 24, 24, 4);
      ctx.fill();
    }


    // home plate
    ctx.fillStyle = '#f7f3e8';
    ctx.beginPath();
    ctx.moveTo(450, 470);
    ctx.lineTo(470, 486);
    ctx.lineTo(462, 502);
    ctx.lineTo(438, 502);
    ctx.lineTo(430, 486);
    ctx.closePath();
    ctx.fill();
  }

  function drawFielder(f, i) {
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath();
    ctx.ellipse(f.x, f.y + 26, 18, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    // legs
    ctx.strokeStyle = '#244b8a';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(f.x - 6, f.y + 18);
    ctx.lineTo(f.x - 9, f.y + 28);
    ctx.moveTo(f.x + 6, f.y + 18);
    ctx.lineTo(f.x + 9, f.y + 28);
    ctx.stroke();
    // body
    ctx.fillStyle = i === state.caughtBy ? '#ffe066' : '#2f6fb2';
    ctx.beginPath();
    ctx.roundRect(f.x - 14, f.y - 6, 28, 26, 9);
    ctx.fill();
    // head + cap
    ctx.fillStyle = '#e8a17b';
    ctx.beginPath();
    ctx.arc(f.x, f.y - 18, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#c62828';
    ctx.beginPath();
    ctx.arc(f.x, f.y - 21, 11, Math.PI, 0);
    ctx.fill();
    ctx.fillRect(f.x, f.y - 22, 14, 4);
    // glove
    ctx.fillStyle = '#8a5a2b';
    ctx.beginPath();
    ctx.arc(f.x + 16, f.y + 4, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawPitcher() {
    const x = MOUND.x;
    const y = MOUND.y;
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath();
    ctx.ellipse(x, y + 24, 22, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    // legs
    ctx.strokeStyle = '#244b8a';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(x - 7, y + 16); ctx.lineTo(x - 11, y + 26);
    ctx.moveTo(x + 7, y + 16); ctx.lineTo(x + 11, y + 26);
    ctx.stroke();
    // body
    ctx.fillStyle = '#3d7fc4';
    ctx.beginPath();
    ctx.roundRect(x - 16, y - 8, 32, 30, 10);
    ctx.fill();
    // glove arm
    ctx.strokeStyle = '#3d7fc4';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(x + 14, y - 2);
    ctx.lineTo(x + 26, y - 12);
    ctx.stroke();
    ctx.fillStyle = '#8a5a2b';
    ctx.beginPath();
    ctx.arc(x + 28, y - 14, 7, 0, Math.PI * 2);
    ctx.fill();
    // head + cap
    ctx.fillStyle = '#e8a17b';
    ctx.beginPath();
    ctx.arc(x, y - 20, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#c62828';
    ctx.beginPath();
    ctx.arc(x, y - 23, 12, Math.PI, 0);
    ctx.fill();
    ctx.fillRect(x - 13, y - 24, 26, 4);
    ctx.restore();
  }

  function drawBatter() {
    // batter stands beside home plate
    const x = 505;
    const y = HOME.y - 6;
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath();
    ctx.ellipse(x, y + 20, 26, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#1f3f6e';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(x - 8, y + 2);
    ctx.lineTo(x - 14, y + 22);
    ctx.moveTo(x + 8, y + 2);
    ctx.lineTo(x + 16, y + 22);
    ctx.stroke();
    ctx.fillStyle = '#ff8f3c';
    ctx.beginPath();
    ctx.roundRect(x - 18, y - 34, 36, 40, 12);
    ctx.fill();
    ctx.fillStyle = '#e8a17b';
    ctx.beginPath();
    ctx.arc(x, y - 48, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2e7d32';
    ctx.beginPath();
    ctx.arc(x, y - 52, 13, Math.PI, 0);
    ctx.fill();
    // bat
    ctx.strokeStyle = '#b07b4f';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x + 14, y - 24);
    ctx.lineTo(x + 44, y - 62);
    ctx.stroke();
    ctx.restore();
  }

  function drawAim() {
    if (state.phase !== 'roll' && state.phase !== 'ready') return;
    const ax = HOME.x + state.aim * 300;
    ctx.save();
    ctx.globalAlpha = 0.55;
    ctx.strokeStyle = '#ffe066';
    ctx.lineWidth = 4;
    ctx.setLineDash([10, 10]);
    ctx.beginPath();
    ctx.moveTo(HOME.x, HOME.y - 60);
    ctx.lineTo(ax, 235);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(ax - 12, 243);
    ctx.lineTo(ax + 12, 243);
    ctx.lineTo(ax, 262);
    ctx.closePath();
    ctx.fillStyle = '#ffe066';
    ctx.fill();
    ctx.restore();
  }

  function drawBall() {
    if (state.phase === 'result' && state.resultPts === 0) {
      // ball stays near the landing spot
    }
    const bx = state.ballX;
    const by = state.ballY;
    const r = state.phase === 'roll' ? 12 : 10;
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath();
    ctx.ellipse(bx, by + 10, r * 0.9, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#c62828';
    ctx.beginPath();
    ctx.arc(bx, by, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(bx - 2, by, r - 3, -1.2, 1.2);
    ctx.stroke();
    ctx.restore();
  }

  function drawTimingMeter() {
    if (state.phase !== 'roll' && state.phase !== 'ready') return;
    const mx = W - 78;
    const my = 120;
    const mh = 320;
    ctx.save();
    ctx.fillStyle = 'rgba(10, 25, 15, 0.55)';
    roundRect(ctx, mx - 26, my - 26, 52, mh + 52, 18);
    ctx.fill();
    // zone
    const zoneTop = my + ((KICK_MIN - MOUND.y) / (KICK_MAX - MOUND.y)) * mh;
    const zoneBot = my + ((KICK_MAX - MOUND.y) / (KICK_MAX - MOUND.y)) * mh;
    ctx.fillStyle = 'rgba(150, 255, 120, 0.35)';
    ctx.fillRect(mx - 12, zoneTop, 24, zoneBot - zoneTop);
    // perfect line
    const py = my + ((PERFECT_Y - MOUND.y) / (KICK_MAX - MOUND.y)) * mh;
    ctx.strokeStyle = '#d6ff9e';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(mx - 16, py);
    ctx.lineTo(mx + 16, py);
    ctx.stroke();
    // ball marker
    const ballPos = clamp((state.ballY - MOUND.y) / (KICK_MAX - MOUND.y), 0, 1);
    ctx.fillStyle = '#ff6b6b';
    ctx.beginPath();
    ctx.arc(mx, my + ballPos * mh, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.font = '700 12px "Nunito", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('TIMING', mx, my - 8);
    ctx.restore();
  }

  function drawHud() {
    // scoreboard
    ctx.fillStyle = 'rgba(10, 25, 15, 0.6)';
    roundRect(ctx, 24, 24, 210, 62, 16);
    ctx.fill();
    ctx.fillStyle = '#ffe066';
    ctx.font = '900 23px "Nunito", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('RUNS ' + state.runs, 42, 55);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = '700 13px "Nunito", sans-serif';
    ctx.fillText('KICK ' + Math.min(state.cfg.kicks, state.kickIdx + 1) + ' / ' + state.cfg.kicks, 42, 76);

    // aim pill
    ctx.fillStyle = 'rgba(10, 25, 15, 0.6)';
    roundRect(ctx, 24, 96, 150, 40, 20);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = '800 16px "Nunito", sans-serif';
    ctx.fillText('AIM: ' + aimLabel(), 40, 122);

    // message
    if (state.msgTimer > 0 && state.msg) {
      ctx.globalAlpha = Math.min(1, state.msgTimer / 0.3);
      ctx.fillStyle = 'rgba(10, 25, 15, 0.8)';
      const tw = Math.min(620, ctx.measureText(state.msg).width + 70);
      roundRect(ctx, W / 2 - tw / 2, 300, tw, 46, 23);
      ctx.fill();
      ctx.fillStyle = state.msgColor;
      ctx.font = '900 21px "Nunito", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(state.msg, W / 2, 330);
      ctx.globalAlpha = 1;
    }

    // result banner
    if (state.phase === 'result' && state.resultText) {
      ctx.fillStyle = 'rgba(10, 25, 15, 0.78)';
      roundRect(ctx, W / 2 - 260, 362, 520, 64, 26);
      ctx.fill();
      ctx.fillStyle = state.resultPts > 0 ? '#b6ff7a' : '#ffb3a0';
      ctx.font = '900 26px "Nunito", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(state.resultText, W / 2, 402);
    }

    for (const c of state.confetti) {
      ctx.globalAlpha = Math.max(0, c.life);
      ctx.fillStyle = c.color;
      ctx.beginPath();
      ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    for (const f of state.floats) {
      ctx.globalAlpha = Math.max(0, Math.min(1, f.life));
      ctx.fillStyle = f.color;
      ctx.font = '900 26px "Nunito", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;
  }

  function draw() {
    if (!ctx) return;
    ctx.clearRect(0, 0, W, H);
    drawField();
    for (const f of state.fielders) drawFielder(f, state.fielders.indexOf(f));
    drawPitcher();
    drawAim();
    drawBatter();
    drawBall();
    drawTimingMeter();
    drawHud();
  }

  // ---------- input ----------
  function setAim(delta) {
    state.aim = clamp(state.aim + delta, -1, 1);
    syncStats();
  }

  function bind() {
    const btn = el('kick-btn');
    if (btn) btn.addEventListener('click', kick);

    const aimL = el('aim-left');
    if (aimL) aimL.addEventListener('click', () => { if (state.phase === 'roll') setAim(-0.5); });
    const aimR = el('aim-right');
    if (aimR) aimR.addEventListener('click', () => { if (state.phase === 'roll') setAim(0.5); });

    if (canvas) {
      canvas.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        const r = canvas.getBoundingClientRect();
        const x = ((e.clientX - r.left) / r.width) * W;
        if (x < W * 0.28) setAim(-0.5);
        else if (x > W * 0.72) setAim(0.5);
        else kick();
      });
    }

    window.addEventListener('keydown', (e) => {
      if (e.code === 'ArrowLeft') { e.preventDefault(); setAim(-0.35); }
      else if (e.code === 'ArrowRight') { e.preventDefault(); setAim(0.35); }
      else if (e.code === 'Space' || e.code === 'ArrowUp') { e.preventDefault(); kick(); }
    });

    const modalBtn = el('modal-btn');
    if (modalBtn) modalBtn.addEventListener('click', () => newGame(state.diff));

    if (typeof window.initGameFrame === 'function') {
      window.initGameFrame({
        title: 'Kickball',
        emoji: '⚽',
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

  window.__kick = {
    state: state,
    init: init,
    newGame: newGame,
    update: update,
    draw: draw,
    kick: kick,
    setAim: setAim,
    startPitch: startPitch,
    finish: finish,
    cfg: DIFFS,
    W: W,
    H: H,
    HOME: HOME,
    MOUND: MOUND,
    KICK_MIN: KICK_MIN,
    KICK_MAX: KICK_MAX,
    PERFECT_Y: PERFECT_Y
  };

  init();
})();
