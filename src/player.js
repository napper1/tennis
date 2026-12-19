// Player entity: movement, contact rating and shot generation. Renderer-independent.
import { sideDir } from './court.js';
import { solveShot } from './physics.js';
import { clamp, clampLength } from './utils.js';

export function createPlayer(side) {
  return {
    side,
    x: 0,
    z: sideDir(side) * 13,
    vx: 0,
    vz: 0,
    charge: 0,
    charging: false,
    cooldown: 0,
    swingTime: 99,
    swingType: 'flat',
    swingCount: 0,
    hitCount: 0,
    pose: 'idle',
    poseTime: 0,
  };
}

export function placePlayer(player, x, z) {
  player.x = x;
  player.z = z;
  player.vx = 0;
  player.vz = 0;
}

// Seconds from the toss to its highest point, where a serve is timed.
export function tossApexTime(cfg) {
  return cfg.serve.tossSpeed / cfg.ball.gravity;
}

export function movePlayer(player, moveX, moveZ, speedScale, dt, cfg) {
  const P = cfg.player;
  const [mx, mz] = clampLength(moveX, moveZ);
  const swingFactor = player.swingTime < P.swingSlowTime ? P.swingSpeedFactor : 1;
  const maxSpeed = P.maxSpeed * speedScale * (player.charging ? P.chargeSpeedFactor : 1) * swingFactor;
  // Stopping is quicker than starting, so the player doesn't slide past the spot.
  const blend = Math.min(1, (mx === 0 && mz === 0 ? P.brake : P.accel) * dt);
  player.vx += (mx * maxSpeed - player.vx) * blend;
  player.vz += (mz * maxSpeed - player.vz) * blend;
  player.x = clamp(player.x + player.vx * dt, -P.maxX, P.maxX);
  const dir = sideDir(player.side);
  player.z = dir * clamp((player.z + player.vz * dt) * dir, P.netGap, P.maxDepth);
}

// Geometry of the ball relative to the player. tca > 0: ball still coming (early), < 0: passed (late).
export function contactInfo(player, ball) {
  const dx = ball.x - player.x;
  const dz = ball.z - player.z;
  const speedSq = ball.vx * ball.vx + ball.vz * ball.vz;
  return {
    dist: Math.hypot(dx, dz),
    tca: speedSq > 1e-6 ? -(dx * ball.vx + dz * ball.vz) / speedSq : 0,
    offsetX: dx,
    height: ball.y,
  };
}

// `lead` (s) is how long ago the player committed to the swing, so a tap is judged from when the finger went down.
export function rateContact(contact, power, cfg, lead = 0) {
  const P = cfg.player;
  if (contact.dist > P.reach || contact.height < P.minHitHeight || contact.height > P.maxHitHeight) return 'miss';
  const T = cfg.timing;
  const window = T.perfectWindow + (T.perfectWindowCharged - T.perfectWindow) * power;
  const tca = contact.tca + lead;
  if (Math.abs(tca) <= window) return 'perfect';
  return tca > 0 ? 'early' : 'late';
}

// 1 at the ideal contact distance, falling towards 0 at the edge of reach (or when jammed).
export function contactQuality(contact, cfg) {
  const { reach, idealDistance } = cfg.player;
  const off = contact.dist < idealDistance
    ? ((idealDistance - contact.dist) / idealDistance) * 0.5
    : (contact.dist - idealDistance) / (reach - idealDistance);
  return 1 - clamp(off, 0, 1);
}

// Builds the outgoing ball velocity for a rally shot.
// aim.targetX overrides positional aiming (used by the AI); aim.errorSd adds scatter.
export function computeShot(player, ball, swing, contact, rating, cfg, rng, aim = {}) {
  const S = cfg.shots;
  const T = cfg.timing;
  const shot = S[swing.type];
  const power = swing.power || 0;
  const quality = contactQuality(contact, cfg);
  const towards = sideDir(1 - player.side);

  const { speed, errorSd } = applyRating(
    (shot.speed + S.chargeSpeedBonus * power) * (0.75 + 0.25 * quality),
    (aim.errorSd ?? T.baseAimError) + (1 - quality) * T.qualityAimError,
    rating,
    power,
    T,
  );
  let targetX = aim.targetX ?? contact.offsetX * S.aimGain + (swing.dx || 0) * S.swipeGain;
  if (rating !== 'perfect') {
    const leftSign = -sideDir(player.side);
    targetX += (rating === 'early' ? leftSign : -leftSign) * T.offDrift;
  }

  targetX = clamp(targetX, -S.maxAimX, S.maxAimX) + rng.gauss(errorSd);
  const depth = shot.depth + power * 1.2 + rng.gauss(errorSd);
  const curve = shot.spin < 0 ? -Math.sign(targetX - ball.x || 1) * 0.6 : 0;
  const velocity = solveShot(ball, { x: targetX, z: towards * depth }, speed, shot.spin, curve, cfg);
  velocity.vy += rng.gauss(S.launchHeightError * errorSd);
  return { ...velocity, spin: shot.spin, curve, target: { x: targetX, z: towards * depth } };
}

export function computeServe(player, ball, swing, rating, boxSign, cfg, rng, aim = {}) {
  const V = cfg.serve;
  const type = swing.type;
  const power = swing.power || 0;
  const towards = sideDir(1 - player.side);
  const mid = (V.xMin + V.xMax) / 2;
  let targetX = aim.targetX ?? boxSign * mid + (swing.dx || 0) * 1.4;
  targetX = boxSign * clamp(targetX * boxSign, V.xMin, V.xMax);

  const { speed, errorSd } = applyRating(
    V.speeds[type] + cfg.shots.chargeSpeedBonus * 0.6 * power,
    aim.errorSd ?? cfg.timing.baseAimError,
    rating,
    power,
    cfg.timing,
  );
  targetX += rng.gauss(errorSd);
  const depth = V.depth + rng.gauss(errorSd * 0.9);
  const spin = cfg.shots[type].spin;
  const curve = spin < 0 ? boxSign * 0.8 : 0;
  const velocity = solveShot(ball, { x: targetX, z: towards * depth }, speed, spin, curve, cfg);
  velocity.vy += rng.gauss(cfg.shots.launchHeightError * errorSd * 0.5);
  return { ...velocity, spin, curve, target: { x: targetX, z: towards * depth } };
}

// Perfect contact is faster and tighter; Early/Late is slower and looser, more so when charged.
function applyRating(speed, errorSd, rating, power, T) {
  if (rating === 'perfect') return { speed: speed * T.perfectSpeed, errorSd: errorSd * 0.5 };
  return { speed: speed * T.offSpeed, errorSd: (errorSd + T.offAimError) * (1 + power * 0.6) };
}
