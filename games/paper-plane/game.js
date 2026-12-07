(() => {
  'use strict';

  const W = 900, H = 560;
  const GROUND = 476;
  const START_X = 112, START_Y = 430;
  const BEST_KEY = 'best-paper-plane';
  const TOTAL_THROWS = 8;
  const ALLOWED_ANGLE = [10, 60];

  const DESIGNS = [
    { id: 'dart', name: 'Dart', emoji: '🎯', speed: 1.06, gravity: 600, lift: 0, desc: 'Fast and flat' },
    { id: 'glider', name: 'Glider', emoji: '🪁', speed: 1.0, gravity: 470, lift: 0.14, desc: 'Floats far' },
    { id: 'wide', name: 'Wide Wing', emoji: '📐', speed: 0.9, gravity: 700, lift: 0.03, desc: 'Needs more power' }
  ];

  const TARGETS = [
    { x: 420, r: 44, pts: 25, label: '25' },
    { x: 610, r: 30, pts: 50, label: '50' },
    { x: 780, r: 16, pts: 100, label: '100' }
  ];

  const state = {
    phase: 'aim', // aim | fly | result | over
    designIdx: 0,
    throwsLeft: TOTAL_THROWS,
    score: 0,
    best: 0,
    angle: 32,
    power: 0,
    charging: false,
    plane: null,
    result: null,
    resultTimer: 0,
    msg: 'Hold to charge — release to throw!',
    msgColor: '#1f6fb2',
    floats: [],
    gust: 0,
    clouds: [
      { x: 150, y: 88, s: 0.9 },
      { x: 380, y: 58, s: 0.6 },
      { x: 640, y: 96, s: 1.1 },
      { x: 810, y: 54, s: 0.7 }
    ],
    sessionThrows: []
  };

  const el = (id) => {
    const d = document.getElementById ? document.getElementById(id) : null;
    return d || null;
  };

  function loadBest() {
    try {
      return parseInt(localStorage.getItem(BEST_KEY) || '0', 10) || 0;
    } catch (e) {
      return 0;
    }
  }

  function saveBest() {
    try {
      if (state.score > state.best) {
        state.best = state.score;
        localStorage.setItem(BEST_KEY, String(state.best));
      }
    } catch (e) { /* storage unavailable */ }
  }

  function design() {
    return DESIGNS[state.designIdx] || DESIGNS[0];
  }

  function scoreLanding(landX) {
    for (let i = 0; i < TARGETS.length; i++) {
      const t = TARGETS[i];
      const d = Math.abs(landX - t.x);
      if (d <= t.r) return { pts: t.pts, ring: t.label, full: true };
      if (d <= t.r + 22) return { pts: Math.floor(t.pts / 2), ring: t.label, full: false };
    }
    return { pts: 0, ring: '', full: false };
  }

  function simulateThrow(power, angleDeg, designIdx) {
    const d = DESIGNS[designIdx] || DESIGNS[0];
    const p = Math.max(0.05, Math.min(1, power));
    const a = angleDeg * Math.PI / 180;
    const v = (300 + 380 * p) * d.speed;
    const g = d.gravity * (1 - d.lift);
    let x = START_X, y = START_Y;
    let vx = v * Math.cos(a);
    let vy = -v * Math.sin(a);
    let t = 0;
    const dt = 1 / 60;
    while (t < 10) {
      vy += g * dt;
      x += vx * dt;
      y += vy * dt;
      t += dt;
      if (vy > 0 && y >= GROUND) break;
      if (x > W + 120) break;
    }
    const onScreen = x <= W + 120;
    const res = scoreLanding(x);
    return { landX: Math.round(x * 10) / 10, flightTime: Math.round(t * 100) / 100, pts: res.pts, ring: res.ring, full: res.full, out: !onScreen };
  }

  function setDesign(idx) {
    if (state.phase !== 'aim' && state.phase !== 'result') return;
    state.designIdx = ((idx % DESIGNS.length) + DESIGNS.length) % DESIGNS.length;
    updateDesignButtons();
  }

  function adjustAngle(delta) {
    if (state.phase !== 'aim') return;
    state.angle = Math.max(ALLOWED_ANGLE[0], Math.min(ALLOWED_ANGLE[1], state.angle + delta));
    syncStats();
  }

  function startCharge() {
    if (state.phase !== 'aim') return;
    state.charging = true;
    state.power = 0;
    state.msg = 'Charging power…';
    state.msgColor = '#f28a19';
  }

  function releaseThrow() {
    if (state.phase !== 'aim' || !state.charging) return;
    state.charging = false;
    throwPlane(Math.max(0.06, state.power), state.angle, state.designIdx);
  }

  function throwPlane(power, angleDeg, designIdx) {
    const d = DESIGNS[designIdx] || DESIGNS[0];
    const p = Math.max(0.05, Math.min(1, power));
    const a = angleDeg * Math.PI / 180;
    const v = (300 + 380 * p) * d.speed;
    state.plane = {
      x: START_X, y: START_Y,
      vx: v * Math.cos(a),
      vy: -v * Math.sin(a),
      g: d.gravity * (1 - d.lift),
      spin: 0
    };
    state.trail = [{ x: START_X, y: START_Y }];
    state.throwsLeft = Math.max(0, state.throwsLeft - 1);
    state.power = p;
    state.phase = 'fly';
    state.result = null;
    state.msg = d.id === 'dart' ? 'Dart away!' : (d.id === 'glider' ? 'Catch that glide!' : 'Heave it!');
    state.msgColor = '#1f6fb2';
    syncStats();
  }

  function land() {
    const p = state.plane;
    const res = scoreLanding(p.x);
    state.result = { x: p.x, y: GROUND - 6, pts: res.pts, ring: res.ring, full: res.full };
    state.score += res.pts;
    state.floats.push({
      x: Math.min(W - 60, Math.max(60, p.x)),
      y: GROUND - 40,
      text: res.pts > 0 ? '+' + res.pts + (res.full ? ' 🎯' : '') : 'miss',
      life: 1.1,
      color: res.pts >= 100 ? '#d81b60' : res.pts > 0 ? '#1f6fb2' : '#7a8a99'
    });
    if (p.x > W + 60) {
      state.msg = 'Whoa — way past the runway!';
      state.msgColor = '#b23c3c';
    } else if (res.pts >= 100) {
      state.msg = 'BULLSEYE! 100 points!';
      state.msgColor = '#c2185b';
    } else if (res.pts > 0) {
      state.msg = '+' + res.pts + ' points — nice landing!';
      state.msgColor = '#1f6fb2';
    } else {
      state.msg = 'Just grass — line up the rings!';
      state.msgColor = '#5f7080';
    }
    state.sessionThrows.push({ x: Math.round(p.x), pts: res.pts });
    state.phase = 'result';
    state.resultTimer = 1.2;
    syncStats();
  }

  function update(dt) {
    if (state.phase === 'aim') {
      if (state.charging) {
        state.power = Math.min(1, state.power + dt * 1.05);
        if (state.power >= 1) {
          state.power = 1;
          state.msg = 'Full power! Release!';
          state.msgColor = '#d81b60';
        }
      }
      return;
    }

    if (state.phase === 'fly') {
      const p = state.plane;
      if (!p) return;
      const steps = Math.max(1, Math.round(dt / (1 / 60)));
      const stepDt = dt / steps;
      for (let s = 0; s < steps; s++) {
        p.vy += p.g * stepDt;
        p.x += p.vx * stepDt;
        p.y += p.vy * stepDt;
        p.spin += stepDt * 2.4;
        if (p.x < W + 120 && Math.floor(state.trail.length) < 90) {
          const last = state.trail[state.trail.length - 1];
          if (!last || last.x < p.x - 12) state.trail.push({ x: p.x, y: p.y });
        }
        if (p.vy > 0 && p.y >= GROUND) { p.y = GROUND; land(); return; }
        if (p.x > W + 120) { land(); return; }
        if (p.y > H + 80) { land(); return; }
      }
      return;
    }

    if (state.phase === 'result') {
      state.resultTimer -= dt;
      if (state.resultTimer <= 0) {
        if (state.throwsLeft <= 0) finish();
        else {
          state.phase = 'aim';
          state.power = 0;
          state.plane = null;
          state.trail = [];
          state.msg = 'Line up throw ' + (TOTAL_THROWS - state.throwsLeft + 1) + ' of ' + TOTAL_THROWS + '!';
          state.msgColor = '#1f6fb2';
        }
      }
    }

    for (let i = state.floats.length - 1; i >= 0; i--) {
      const f = state.floats[i];
      f.life -= dt / 1.1;
      f.y -= 32 * dt;
      if (f.life <= 0) state.floats.splice(i, 1);
    }
  }

  function finish() {
    saveBest();
    state.phase = 'over';
    syncStats();
    let title, text;
    if (state.score >= 700) {
      title = '🏆 Paper Ace!';
      text = 'Legendary folds and pinpoint landings — the sky is yours!';
    } else if (state.score >= 400) {
      title = '✨ Smooth Flyer!';
      text = 'Beautiful glides! A few more bullseyes and you will top the leaderboard.';
    } else {
      title = '✈️ Keep Practicing!';
      text = 'Every great pilot folds and throws again. Try a different plane design!';
    }
    state.modal = { title, text };
    if (typeof window.showModal === 'function') window.showModal(title, text, 'Fly Again', () => newGame());
  }

  function newGame(diff) {
    state.phase = 'aim';
    state.designIdx = 1;
    state.throwsLeft = TOTAL_THROWS;
    state.score = 0;
    state.best = loadBest();
    state.angle = 32;
    state.power = 0;
    state.charging = false;
    state.plane = null;
    state.result = null;
    state.resultTimer = 0;
    state.msg = 'Hold to charge — release to throw!';
    state.msgColor = '#1f6fb2';
    state.floats = [];
    state.trail = [];
    state.sessionThrows = [];
    state.modal = null;
    updateDesignButtons();
    syncStats();
    if (typeof window.hideModal === 'function') window.hideModal();
  }

  // ---------- DOM sync ----------
  function syncStats() {
    const t = el('stat-throws');
    if (t) t.textContent = state.phase === 'over' ? '0' : String(state.throwsLeft);
    const s = el('stat-score');
    if (s) s.textContent = String(state.score);
    const b = el('stat-best');
    if (b) b.textContent = String(state.best);
    const a = el('stat-angle');
    if (a) a.textContent = state.angle + '°';
    const ar = el('angle-read');
    if (ar) ar.textContent = state.angle + '°';
    const hint = el('hint');
    if (hint) hint.textContent = state.msg;
  }

  function updateDesignButtons() {
    const btns = document.querySelectorAll ? document.querySelectorAll('.design-btn') : [];
    for (let i = 0; i < btns.length; i++) {
      btns[i].classList.toggle('active', parseInt(btns[i].getAttribute('data-idx'), 10) === state.designIdx);
    }
  }

  // ---------- Drawing ----------
  let ctx = null;

  function drawSky() {
    const sky = ctx.createLinearGradient(0, 0, 0, GROUND);
    sky.addColorStop(0, '#7db9ea');
    sky.addColorStop(0.65, '#b9ddf6');
    sky.addColorStop(1, '#e8f5ff');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, GROUND);

    ctx.fillStyle = 'rgba(255, 244, 180, 0.95)';
    ctx.beginPath();
    ctx.arc(795, 82, 40, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.beginPath();
    ctx.arc(795, 82, 58, 0, Math.PI * 2);
    ctx.fill();

    for (let i = 0; i < state.clouds.length; i++) {
      const c = state.clouds[i];
      ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.beginPath();
      ctx.arc(c.x, c.y, 24 * c.s, 0, Math.PI * 2);
      ctx.arc(c.x + 26 * c.s, c.y + 6 * c.s, 18 * c.s, 0, Math.PI * 2);
      ctx.arc(c.x - 26 * c.s, c.y + 6 * c.s, 17 * c.s, 0, Math.PI * 2);
      ctx.fill();
    }

    // distant hills
    ctx.fillStyle = '#a8d5b4';
    ctx.beginPath();
    ctx.moveTo(0, GROUND);
    ctx.quadraticCurveTo(160, 320, 360, GROUND);
    ctx.quadraticCurveTo(470, 360, 620, GROUND);
    ctx.quadraticCurveTo(760, 320, 900, GROUND);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#8fcba1';
    ctx.beginPath();
    ctx.moveTo(360, GROUND);
    ctx.quadraticCurveTo(520, 340, 700, GROUND);
    ctx.closePath();
    ctx.fill();
  }

  function drawRunway() {
    const g = ctx.createLinearGradient(0, GROUND, 0, H);
    g.addColorStop(0, '#bfe3a8');
    g.addColorStop(1, '#8fc56f');
    ctx.fillStyle = g;
    ctx.fillRect(0, GROUND, W, H - GROUND);

    // runway strip
    ctx.fillStyle = '#d8dde2';
    ctx.fillRect(0, GROUND + 4, W, 26);
    ctx.fillStyle = '#b9c2ca';
    for (let x = 30; x < W; x += 60) ctx.fillRect(x, GROUND + 15, 30, 3);

    // distance markers
    ctx.fillStyle = 'rgba(70, 110, 60, 0.35)';
    for (let x = 160; x < W; x += 120) {
      ctx.fillRect(x, GROUND + 32, 2, 16);
    }

    // targets
    for (let i = 0; i < TARGETS.length; i++) {
      const t = TARGETS[i];
      ctx.save();
      ctx.translate(t.x, GROUND + 34);
      ctx.scale(1, 0.42);
      ctx.lineWidth = 7 / 0.42;
      ctx.strokeStyle = t.pts === 100 ? '#d81b60' : t.pts === 50 ? '#f28a19' : '#1f6fb2';
      ctx.fillStyle = t.pts === 100 ? 'rgba(216, 27, 96, 0.18)' : t.pts === 50 ? 'rgba(242, 138, 25, 0.16)' : 'rgba(31, 111, 178, 0.16)';
      ctx.beginPath(); ctx.arc(0, 0, t.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.lineWidth = 3 / 0.42;
      ctx.beginPath(); ctx.arc(0, 0, t.r * 0.62, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, t.r * 0.28, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();

      ctx.fillStyle = t.pts === 100 ? '#d81b60' : t.pts === 50 ? '#f28a19' : '#1f6fb2';
      ctx.font = '700 15px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(t.pts + ' pts', t.x, GROUND + 62);
    }
  }

  function drawMarker() {
    ctx.fillStyle = 'rgba(31, 111, 178, 0.9)';
    ctx.fillRect(START_X - 22, GROUND + 4, 44, 6);
    ctx.fillStyle = 'rgba(31, 111, 178, 0.55)';
    ctx.font = '600 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('THROW LINE', START_X + 4, GROUND + 30);
  }

  function drawTrajectoryPreview() {
    if (state.phase !== 'aim' && state.phase !== 'result') return;
    const p = state.charging ? Math.max(0.08, state.power) : 0.5;
    const d = design();
    const a = state.angle * Math.PI / 180;
    const v = (300 + 380 * p) * d.speed;
    const g = d.gravity * (1 - d.lift);
    let x = START_X, y = START_Y, vx = v * Math.cos(a), vy = -v * Math.sin(a);
    ctx.save();
    ctx.setLineDash([4, 9]);
    ctx.strokeStyle = 'rgba(31, 111, 178, 0.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    const dt = 1 / 60;
    for (let i = 0; i < 260; i++) {
      vy += g * dt;
      x += vx * dt; y += vy * dt;
      if (y >= GROUND) { ctx.lineTo(x, GROUND); break; }
      if (i % 3 === 0) ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.restore();

    // landing marker
    let lx = x;
    ctx.save();
    ctx.translate(Math.min(W - 20, lx), GROUND + 34);
    ctx.scale(1, 0.42);
    ctx.strokeStyle = 'rgba(31, 111, 178, 0.8)';
    ctx.lineWidth = 3 / 0.42;
    ctx.beginPath(); ctx.arc(0, 0, 12, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }

  function drawHand() {
    ctx.save();
    ctx.translate(START_X, START_Y);
    // arm
    ctx.strokeStyle = '#e0a97a';
    ctx.lineWidth = 12;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-20, 44);
    ctx.lineTo(0, 8);
    ctx.stroke();
    // paper plane in hand
    ctx.translate(6, -2);
    ctx.rotate(-0.35);
    drawPlaneShape(1);
    ctx.restore();

    // angle arc
    ctx.save();
    ctx.translate(START_X, START_Y);
    ctx.strokeStyle = 'rgba(31, 111, 178, 0.65)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 64, -state.angle * Math.PI / 180, 0);
    ctx.stroke();
    ctx.fillStyle = '#1f6fb2';
    ctx.font = '700 14px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(state.angle + '°', 70, -8 + 14);
    ctx.restore();
  }

  function drawPlaneShape(scale) {
    ctx.save();
    ctx.scale(scale, scale);
    // body
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#5a8fbd';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-26, 0);
    ctx.lineTo(18, -10);
    ctx.lineTo(10, 0);
    ctx.lineTo(18, 10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // fold line
    ctx.strokeStyle = '#9cc3e4';
    ctx.beginPath();
    ctx.moveTo(-20, 0);
    ctx.lineTo(12, 0);
    ctx.stroke();
    ctx.restore();
  }

  function drawFlyingPlane() {
    const p = state.plane;
    if (!p) return;
    // trail
    if (state.trail.length > 1) {
      ctx.save();
      ctx.setLineDash([3, 8]);
      ctx.strokeStyle = 'rgba(90, 143, 189, 0.5)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(state.trail[0].x, state.trail[0].y);
      for (let i = 1; i < state.trail.length; i++) ctx.lineTo(state.trail[i].x, state.trail[i].y);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
      ctx.restore();
    }
    const ang = Math.atan2(p.vy, p.vx);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(ang);
    drawPlaneShape(0.85);
    ctx.restore();
  }

  function drawPowerMeter() {
    const bx = 34, by = H - 150, bw = 34, bh = 118;
    ctx.save();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.strokeStyle = 'rgba(31, 111, 178, 0.55)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, bh, 12);
    ctx.fill();
    ctx.stroke();

    const h = Math.max(0, Math.min(1, state.power)) * (bh - 12);
    const grad = ctx.createLinearGradient(0, by + bh, 0, by);
    grad.addColorStop(0, '#63c76a');
    grad.addColorStop(0.6, '#ffb84d');
    grad.addColorStop(1, '#e53935');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(bx + 6, by + bh - 6 - h, bw - 12, h, 7);
    ctx.fill();

    ctx.fillStyle = '#1f6fb2';
    ctx.font = '700 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('POWER', bx + bw / 2, by - 10);
    ctx.font = '700 12px system-ui, sans-serif';
    ctx.fillText(Math.round(state.power * 100) + '%', bx + bw / 2, by + bh + 20);
    ctx.restore();
  }

  function drawHud() {
    ctx.save();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
    ctx.strokeStyle = 'rgba(31, 111, 178, 0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(W - 224, 20, 204, 78, 14);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#1f6fb2';
    ctx.font = '700 15px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('✈️ ' + design().emoji + ' ' + design().name, W - 206, 44);
    ctx.fillStyle = '#456b88';
    ctx.font = '600 12px system-ui, sans-serif';
    ctx.fillText('Throws left: ' + state.throwsLeft + '   Score: ' + state.score, W - 206, 66);
    ctx.fillText(design().desc, W - 206, 86);
    ctx.restore();
  }

  function drawResultBanner() {
    if (state.phase !== 'result' || !state.result) return;
    const r = state.result;
    ctx.save();
    const alpha = Math.max(0, Math.min(1, state.resultTimer / 0.4));
    ctx.globalAlpha = alpha;
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.strokeStyle = r.pts >= 100 ? '#d81b60' : r.pts > 0 ? '#1f6fb2' : '#9aa7b2';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(68, 92, 240, 52, 14);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = r.pts >= 100 ? '#d81b60' : r.pts > 0 ? '#1f6fb2' : '#6b7a86';
    ctx.font = '800 20px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(r.pts > 0 ? '+' + r.pts + ' points!' : 'No points…', 90, 125);
    if (r.ring) {
      ctx.font = '600 13px system-ui, sans-serif';
      ctx.fillText(r.full ? 'Bullseye ring' : 'Close to the ' + r.ring + ' ring', 90, 160);
    }
    ctx.restore();
  }

  function drawFloats() {
    for (let i = 0; i < state.floats.length; i++) {
      const f = state.floats[i];
      ctx.save();
      ctx.globalAlpha = Math.max(0, f.life);
      ctx.fillStyle = f.color;
      ctx.font = '800 22px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(f.text, f.x, f.y);
      ctx.restore();
    }
  }

  function drawMessage() {
    ctx.save();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
    ctx.strokeStyle = 'rgba(31, 111, 178, 0.25)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(290, 20, 320, 44, 22);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = state.msgColor;
    ctx.font = '700 16px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(state.msg, 450, 49);
    ctx.restore();
  }

  function draw() {
    if (!ctx) return;
    drawSky();
    drawRunway();
    drawMarker();
    drawTrajectoryPreview();
    drawFlyingPlane();
    if (state.phase !== 'fly') drawHand();
    drawPowerMeter();
    drawHud();
    drawResultBanner();
    drawFloats();
    drawMessage();
  }

  // ---------- Input ----------
  function setupInput(canvas) {
    canvas.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      canvas.setPointerCapture && canvas.setPointerCapture(e.pointerId);
      startCharge();
    });
    canvas.addEventListener('pointerup', (e) => {
      e.preventDefault();
      releaseThrow();
    });
    canvas.addEventListener('pointercancel', () => releaseThrow());

    const throwBtn = el('throw-btn');
    if (throwBtn) {
      throwBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); startCharge(); throwBtn.classList.add('charging'); });
      throwBtn.addEventListener('pointerup', (e) => { e.preventDefault(); releaseThrow(); throwBtn.classList.remove('charging'); });
      throwBtn.addEventListener('pointercancel', () => { releaseThrow(); throwBtn.classList.remove('charging'); });
      throwBtn.addEventListener('lostpointercapture', () => throwBtn.classList.remove('charging'));
    }

    const up = el('angle-up'), down = el('angle-down');
    if (up) up.addEventListener('click', () => adjustAngle(2));
    if (down) down.addEventListener('click', () => adjustAngle(-2));

    const btns = document.querySelectorAll ? document.querySelectorAll('.design-btn') : [];
    for (let i = 0; i < btns.length; i++) {
      btns[i].addEventListener('click', () => setDesign(parseInt(btns[i].getAttribute('data-idx'), 10)));
    }

    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space' || e.key === ' ') {
        e.preventDefault();
        if (state.phase === 'over') { newGame(); return; }
        if (!e.repeat) startCharge();
      } else if (e.key === 'ArrowUp') { e.preventDefault(); adjustAngle(2); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); adjustAngle(-2); }
      else if (e.key === 'ArrowLeft' || e.key === 'a') { setDesign(state.designIdx - 1); }
      else if (e.key === 'ArrowRight' || e.key === 'd') { setDesign(state.designIdx + 1); }
    });
    window.addEventListener('keyup', (e) => {
      if (e.code === 'Space' || e.key === ' ') { e.preventDefault(); releaseThrow(); }
    });
  }

  // ---------- Boot ----------
  if (typeof window.initGameFrame === 'function') {
    window.initGameFrame({
      title: 'Paper Plane Toss',
      emoji: '✈️',
      difficulties: [{ key: 'easy', label: 'Easy', value: 'easy' }],
      defaultDifficulty: 'easy',
      onDifficulty: () => newGame(),
      onRestart: () => newGame()
    });
  }

  const canvas = el('game-canvas');
  if (canvas && canvas.getContext) {
    ctx = canvas.getContext('2d');
    setupInput(canvas);
  }
  const rb = el('restart-btn');
  if (rb) rb.addEventListener('click', () => newGame());

  newGame();

  let lastNow = 0;
  function loop(now) {
    if (!lastNow) lastNow = now;
    const dt = Math.min(0.05, (now - lastNow) / 1000);
    lastNow = now;
    update(dt);
    draw();
    requestAnimationFrame(loop);
  }
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(loop);

  window.__plane = {
    state,
    init: newGame,
    newGame,
    update,
    draw,
    setDesign,
    adjustAngle,
    startCharge,
    releaseThrow,
    throwPlane,
    simulateThrow,
    scoreLanding,
    finish,
    cfg: { DESIGNS, TARGETS, TOTAL_THROWS, W, H, GROUND },
    W, H
  };
})();
