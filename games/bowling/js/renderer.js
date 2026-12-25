import {
  MAX_POWER,
  POWER_BAR_WIDTH,
  POWER_BAR_HEIGHT,
  TITLE_FADE_DURATION,
  SHAKE_AMOUNT,
  RELEASE_FLASH_DURATION,
} from './config.js';

// High-contrast palette: light-blue wall, deep maple lane, navy gutters,
// cream pins with dark ink outlines and a deep indigo ball with a gold rim.
const PALETTE = {
  wall: '#d7e6f4',
  gutter: '#1d3a57',
  lane: '#a8672f',
  laneStripeLight: 'rgba(255, 226, 178, 0.26)',
  laneStripeDark: 'rgba(58, 28, 6, 0.24)',
  laneEdge: '#3f2412',
  foulLine: '#fff7e0',
  pinFill: '#fffdf2',
  pinStripe: '#c81e3a',
  pinDownFill: '#9db3c7',
  ink: '#1d2c3f',
  pinCheek: '#e8576a',
  pinSmile: '#b3263c',
  ballFill: '#2a1a5e',
  ballRim: '#ffd166',
  ballShine: 'rgba(255, 255, 255, 0.72)',
  ballHeart: '#ffd6e2',
  powerTrack: '#fdf7e7',
};

function roundRectPath(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

// Rendering functions
export function drawTitleOverlay(ctx, canvas, ball, titleFadeTimer) {
  const overlayAlpha =
    ball.state === 'TITLE'
      ? 1
      : titleFadeTimer > 0
      ? titleFadeTimer / TITLE_FADE_DURATION
      : 0;
  if (overlayAlpha <= 0) return;

  // A compact title card in the empty middle of the lane — the pins, ball,
  // gutters and foul line stay visible behind it instead of being washed out.
  const cardW = 760;
  const cardH = 168;
  const cardX = (canvas.width - cardW) / 2;
  const cardY = 300;

  ctx.save();
  ctx.globalAlpha = overlayAlpha;
  ctx.fillStyle = 'rgba(18, 28, 48, 0.93)';
  roundRectPath(ctx, cardX, cardY, cardW, cardH, 24);
  ctx.fill();
  ctx.strokeStyle = '#ffd166';
  ctx.lineWidth = 4;
  roundRectPath(ctx, cardX, cardY, cardW, cardH, 24);
  ctx.stroke();

  ctx.fillStyle = '#fff8e6';
  ctx.textAlign = 'center';
  ctx.font = '44px "Press Start 2P"';
  ctx.fillText('Bowling Alley', canvas.width / 2, cardY + 82);
  ctx.fillStyle = '#ffd166';
  ctx.font = '18px "Press Start 2P"';
  ctx.fillText('Press Space to Bowl', canvas.width / 2, cardY + 132);
  ctx.restore();
}

export function render(
  ctx,
  canvas,
  ball,
  pins,
  visualEffects,
  laneX,
  laneY,
  laneW,
  laneH,
  gutterWidth,
  power,
  isCharging,
  chargePulseTime,
  releaseFlashTimer,
  shakeTimer
) {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingEnabled = false;

  const shakeX = shakeTimer > 0 ? (Math.random() * 2 - 1) * SHAKE_AMOUNT : 0;
  const shakeY = shakeTimer > 0 ? (Math.random() * 2 - 1) * (SHAKE_AMOUNT * 0.6) : 0;
  ctx.save();
  ctx.translate(shakeX, shakeY);

  // Background (alley wall)
  ctx.fillStyle = PALETTE.wall;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Gutters
  ctx.fillStyle = PALETTE.gutter;
  ctx.fillRect(laneX - gutterWidth, laneY, gutterWidth, laneH);
  ctx.fillRect(laneX + laneW, laneY, gutterWidth, laneH);

  // Lane
  ctx.fillStyle = PALETTE.lane;
  ctx.fillRect(laneX, laneY, laneW, laneH);

  // Lane planks (clipped to the lane so no plank band spills onto the wall)
  ctx.save();
  ctx.beginPath();
  ctx.rect(laneX, laneY, laneW, laneH);
  ctx.clip();
  const stripeCount = 6;
  const stripeHeight = laneH / (stripeCount * 1.2);
  for (let i = 0; i < stripeCount; i += 1) {
    ctx.fillStyle = i % 2 === 0 ? PALETTE.laneStripeLight : PALETTE.laneStripeDark;
    ctx.fillRect(laneX, laneY + i * stripeHeight * 1.4, laneW, stripeHeight);
  }
  ctx.restore();

  // Lane edges
  ctx.strokeStyle = PALETTE.laneEdge;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(laneX, laneY);
  ctx.lineTo(laneX, laneY + laneH);
  ctx.moveTo(laneX + laneW, laneY);
  ctx.lineTo(laneX + laneW, laneY + laneH);
  ctx.stroke();

  // Foul line
  const foulLineY = laneY + laneH - 90;
  ctx.strokeStyle = PALETTE.foulLine;
  ctx.lineWidth = 6;
  ctx.setLineDash([12, 8]);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(laneX + gutterWidth, foulLineY);
  ctx.lineTo(laneX + laneW - gutterWidth, foulLineY);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.lineCap = 'butt';

  // Pins
  pins.forEach((pin) => {
    // drop shadow on the lane
    ctx.fillStyle = 'rgba(35, 18, 4, 0.28)';
    ctx.beginPath();
    ctx.arc(pin.x + 2, pin.y + 3, pin.r, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(pin.x, pin.y, pin.r, 0, Math.PI * 2);
    ctx.fillStyle = pin.down ? PALETTE.pinDownFill : PALETTE.pinFill;
    ctx.fill();

    if (!pin.down) {
      // classic red bowling stripe across the top of the pin
      ctx.save();
      ctx.beginPath();
      ctx.arc(pin.x, pin.y, pin.r - 1.5, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = PALETTE.pinStripe;
      ctx.fillRect(pin.x - pin.r, pin.y - pin.r * 0.62, pin.r * 2, pin.r * 0.34);
      ctx.restore();
    }

    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = pin.down ? 3 : 4;
    ctx.beginPath();
    ctx.arc(pin.x, pin.y, pin.r, 0, Math.PI * 2);
    ctx.stroke();

    const eyeOffsetX = pin.r * 0.4;
    const eyeOffsetY = pin.r * 0.1;
    const pupilRadius = 1.8;
    ctx.fillStyle = PALETTE.ink;
    ctx.strokeStyle = PALETTE.ink;
    if (pin.down) {
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(pin.x - eyeOffsetX - 2, pin.y - eyeOffsetY - 2);
      ctx.lineTo(pin.x - eyeOffsetX + 2, pin.y - eyeOffsetY + 2);
      ctx.moveTo(pin.x - eyeOffsetX + 2, pin.y - eyeOffsetY - 2);
      ctx.lineTo(pin.x - eyeOffsetX - 2, pin.y - eyeOffsetY + 2);
      ctx.moveTo(pin.x + eyeOffsetX - 2, pin.y - eyeOffsetY - 2);
      ctx.lineTo(pin.x + eyeOffsetX + 2, pin.y - eyeOffsetY + 2);
      ctx.moveTo(pin.x + eyeOffsetX + 2, pin.y - eyeOffsetY - 2);
      ctx.lineTo(pin.x + eyeOffsetX - 2, pin.y - eyeOffsetY + 2);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(pin.x - eyeOffsetX, pin.y - eyeOffsetY, pupilRadius, 0, Math.PI * 2);
      ctx.arc(pin.x + eyeOffsetX, pin.y - eyeOffsetY, pupilRadius, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = PALETTE.pinCheek;
      ctx.beginPath();
      ctx.arc(pin.x - eyeOffsetX - 2, pin.y + 6, 2.4, 0, Math.PI * 2);
      ctx.arc(pin.x + eyeOffsetX + 2, pin.y + 6, 2.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = PALETTE.pinSmile;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(pin.x, pin.y + 4, pin.r * 0.4, 0, Math.PI, false);
      ctx.stroke();
    }
  });

  // Ball
  ctx.fillStyle = 'rgba(35, 18, 4, 0.3)';
  ctx.beginPath();
  ctx.arc(ball.x + 3, ball.y + 4, ball.radius + 1, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = PALETTE.ballFill;
  ctx.beginPath();
  ctx.arc(ball.x, ball.y, ball.radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = PALETTE.ballRim;
  ctx.lineWidth = 3.5;
  ctx.stroke();
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(ball.x, ball.y, ball.radius + 2.2, 0, Math.PI * 2);
  ctx.stroke();

  // Ball highlight
  ctx.fillStyle = PALETTE.ballShine;
  ctx.beginPath();
  ctx.arc(ball.x - ball.radius * 0.3, ball.y - ball.radius * 0.4, ball.radius * 0.32, 0, Math.PI * 2);
  ctx.fill();

  // Little heart on the ball
  ctx.fillStyle = PALETTE.ballHeart;
  ctx.beginPath();
  const heartX = ball.x + ball.radius * 0.26;
  const heartY = ball.y - ball.radius * 0.08;
  const heartRadius = ball.radius * 0.2;
  ctx.moveTo(heartX, heartY);
  ctx.arc(heartX - heartRadius / 2, heartY, heartRadius / 2, Math.PI, 0, true);
  ctx.arc(heartX + heartRadius / 2, heartY, heartRadius / 2, Math.PI, 0, true);
  ctx.lineTo(heartX, heartY + heartRadius * 1.1);
  ctx.closePath();
  ctx.fill();

  // Visual effects
  visualEffects.forEach((effect) => {
    if (effect.type !== 'spark') return;
    const progress = effect.t / effect.duration;
    const alpha = 1 - progress;
    const size = 12 + progress * 6;
    ctx.save();
    ctx.translate(effect.x, effect.y);
    ctx.rotate(progress * Math.PI * 2);
    ctx.fillStyle = `rgba(255, 236, 170, ${alpha})`;
    for (let i = 0; i < 4; i += 1) {
      ctx.fillRect(-size / 2, -1.5, size, 3);
      ctx.rotate(Math.PI / 2);
    }
    ctx.restore();
  });

  // Power bar
  const barX = (canvas.width - POWER_BAR_WIDTH) / 2;
  const barY = laneY + laneH + 18;
  ctx.fillStyle = PALETTE.powerTrack;
  ctx.fillRect(barX, barY, POWER_BAR_WIDTH, POWER_BAR_HEIGHT);
  const gradient = ctx.createLinearGradient(barX, 0, barX + POWER_BAR_WIDTH, 0);
  gradient.addColorStop(0, '#1f9d6b');
  gradient.addColorStop(0.5, '#f2b705');
  gradient.addColorStop(1, '#d7263d');
  ctx.fillStyle = gradient;
  const baseWidth = Math.max((power / MAX_POWER) * POWER_BAR_WIDTH, 0);
  const flashScale =
    releaseFlashTimer > 0
      ? 1 - 0.18 * (releaseFlashTimer / RELEASE_FLASH_DURATION)
      : 1;
  const displayWidth = Math.max(baseWidth * flashScale, 2);
  ctx.fillRect(barX, barY, displayWidth, POWER_BAR_HEIGHT);
  ctx.strokeStyle =
    releaseFlashTimer > 0 ? '#ffd166' : '#1d2c3f';
  ctx.lineWidth = isCharging
    ? 3 + Math.sin(chargePulseTime * 8) * 0.8
    : 3;
  ctx.strokeRect(barX, barY, POWER_BAR_WIDTH, POWER_BAR_HEIGHT);

  ctx.restore();
}
