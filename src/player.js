// Player entity: movement, contact rating and shot generation. Renderer-independent.
import { sideDir } from './court.js';
import { simulate, solveShot } from './physics.js';
import { clamp, clampLength, smoothstep } from './utils.js';

const NO_PULL = { x: 0, z: 0, set: false };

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
    // Left/right stick, -1 to 1, read when the ball is struck to aim the shot.
    aimX: 0,
    // Forward/back stick, -1 to 1: positive is away from the net.
    aimBack: 0,
    queuedSwing: null,
    queueTime: 0,
    bufferedSwing: null,
    bufferTime: 0,
    diveTime: 99,
    diveX: 0,
    diveZ: 0,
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
  const swingFactor = P.swingSpeedFactor + (1 - P.swingSpeedFactor) * smoothstep(player.swingTime / P.swingSlowTime);
  // A diving player ignores the stick and slides to a stop.
  const diving = isDiving(player, cfg);
  const maxSpeed = diving ? 0 : P.maxSpeed * speedScale * (player.charging ? P.chargeSpeedFactor : 1) * swingFactor;
  // Stopping is quicker than starting, so the player doesn't slide past the spot.
  const rate = diving ? P.diveFriction : mx === 0 && mz === 0 ? P.brake : P.accel;
  const blend = Math.min(1, rate * dt);
  player.vx += (mx * maxSpeed - player.vx) * blend;
  player.vz += (mz * maxSpeed - player.vz) * blend;
  player.x = clamp(player.x + player.vx * dt, -P.maxX, P.maxX);
  const dir = sideDir(player.side);
  player.z = dir * clamp((player.z + player.vz * dt) * dir, P.netGap, P.maxDepth);
}

// A stick-like nudge ({ x, z }, at most `strength` long) towards the ideal hitting distance from where the incoming
// ball will pass closest. It moves the player along the line to the ball, so the side they chose to hit from is kept.
// `set` is true once that pass is within reach and about to happen, when the stick should aim instead of move.
export function contactPull(player, ball, rally, cfg, swinging = false) {
  const P = cfg.player;
  const A = P.assist;
  let bounces = rally.bounces;
  let nearest = null;
  simulate(ball, cfg, A.lookahead, (b, t, event) => {
    if (event?.type === 'net') return true;
    if (event?.type === 'bounce' && ++bounces >= 2) return true;
    const hittable = b.y >= P.minHitHeight && b.y <= P.maxHitHeight && !(rally.isServe && bounces === 0);
    if (!hittable || Math.sign(b.z) !== sideDir(player.side)) return false;
    const dx = b.x - player.x;
    const dz = b.z - player.z;
    const dist = Math.hypot(dx, dz);
    if (!nearest || dist < nearest.dist) nearest = { dx, dz, dist, t };
    return false;
  });
  if (!nearest || nearest.dist > A.range || nearest.dist < 0.05) return NO_PULL;
  const set = nearest.dist <= P.reach && (swinging || nearest.t <= A.aimTime);
  const limit = A.strength * (set ? A.swingBoost : 1);
  const strength = clamp((nearest.dist - P.idealDistance) * A.gain, -limit, limit);
  return { x: (nearest.dx / nearest.dist) * strength, z: (nearest.dz / nearest.dist) * strength, set };
}

export function isDiving(player, cfg) {
  return player.diveTime < cfg.player.diveRecovery;
}

// True when a swing can only reach the ball with a dive: it has gone by or is passing beyond normal reach, low enough and close enough.
export function canDive(contact, cfg) {
  const P = cfg.player;
  const outOfReach = contact.dist > P.reach && ((P.lateDive && contact.tca <= 0) || contact.passDist > P.reach);
  return outOfReach && contact.dist <= P.diveReach && contact.height >= P.minHitHeight && contact.height <= P.diveMaxHeight;
}

// Throws the player at the ball, fast enough to slide to a stop beside it, and keeps them down for the recovery time.
export function startDive(player, contact, cfg) {
  const P = cfg.player;
  const speed = (contact.dist - P.idealDistance) * P.diveFriction;
  player.diveTime = 0;
  player.diveX = contact.offsetX / contact.dist;
  player.diveZ = contact.offsetZ / contact.dist;
  player.vx = player.diveX * speed;
  player.vz = player.diveZ * speed;
  player.cooldown = P.diveRecovery;
}

// Geometry of the ball relative to the player. tca > 0: ball still coming (early), < 0: passed (late).
export function contactInfo(player, ball) {
  const dx = ball.x - player.x;
  const dz = ball.z - player.z;
  const speedSq = ball.vx * ball.vx + ball.vz * ball.vz;
  const dist = Math.hypot(dx, dz);
  const tca = speedSq > 1e-6 ? -(dx * ball.vx + dz * ball.vz) / speedSq : 0;
  return {
    dist,
    tca,
    // How close the ball gets if the player stays put.
    passDist: Math.sqrt(Math.max(0, dist * dist - tca * tca * speedSq)),
    offsetX: dx,
    offsetZ: dz,
    height: ball.y,
  };
}

export function rateContact(contact, power, cfg, lead = 0) {
  const P = cfg.player;
  if (contact.dist > P.reach || contact.height < P.minHitHeight || contact.height > P.maxHitHeight) return 'miss';
  return rateTiming(contact.tca, power, cfg, lead);
}

// `lead` (s) is how long ago the player committed to the swing, so a tap is judged from when the finger went down.
export function rateTiming(timeToBall, power, cfg, lead = 0) {
  const T = cfg.timing;
  const window = T.perfectWindow + (T.perfectWindowCharged - T.perfectWindow) * power;
  const tca = timeToBall + lead;
  if (Math.abs(tca) <= window) return 'perfect';
  return tca > 0 ? 'early' : 'late';
}

// A rally swing at a high ball from inside the smash depth becomes an overhead.
export function isSmash(player, contact, cfg) {
  return contact.height >= cfg.smash.minHeight && Math.abs(player.z) <= cfg.smash.maxDepth;
}

// True when a charged, fully aimed shot has open court to paint the line into. Timing is judged separately.
export function canPaint(aimInput, power, opponent, cfg) {
  const { minPower, minAim, openCourt } = cfg.paint;
  const lineX = Math.sign(aimInput) * cfg.court.halfWidthSingles;
  return power >= minPower && Math.abs(aimInput) >= minAim && Math.abs(lineX - opponent.x) >= openCourt;
}

// 1 at the ideal contact distance, falling towards 0 at the edge of reach (or when jammed).
export function contactQuality(contact, cfg) {
  const { reach, idealDistance } = cfg.player;
  const off = contact.dist < idealDistance
    ? ((idealDistance - contact.dist) / idealDistance) * 0.5
    : (contact.dist - idealDistance) / (reach - idealDistance);
  return 1 - clamp(off, 0, 1);
}

// Where a rally shot is aimed, before timing drift and scatter. `aimInput` runs from -1 (left) to 1 (right).
export function aimTarget(player, aimInput, shot, cfg) {
  const S = cfg.shots;
  const N = S.netAngle;
  const closeness = clamp((N.far - Math.abs(player.z)) / (N.far - N.near), 0, 1);
  const maxAimX = shot.maxAimX ?? S.maxAimX + (N.maxAimX - S.maxAimX) * closeness;
  const amount = clamp(aimInput, -1, 1);
  return { x: amount * maxAimX, depth: shot.depth - N.depthCut * closeness * Math.abs(amount), maxAimX };
}

// Builds the outgoing ball velocity for a rally shot.
// swing.dx aims it (stick or swipe); aim.targetX overrides that (used by the AI); aim.errorSd adds scatter;
// for a forced error, aim.drift (m) pushes it sideways, aim.lift (m/s) up, and aim.crossHeight (m) sets how high it meets the net.
export function computeShot(player, ball, swing, contact, rating, cfg, rng, aim = {}) {
  const S = cfg.shots;
  const T = cfg.timing;
  const shot = S[swing.type];
  const power = shot.soft ? 0 : swing.power || 0;
  const quality = contactQuality(contact, cfg);
  const towards = sideDir(1 - player.side);

  const rated = applyRating(
    (shot.speed + S.chargeSpeedBonus * power) * (0.75 + 0.25 * quality),
    ((aim.errorSd ?? T.baseAimError) + (1 - quality) * T.qualityAimError) * (shot.errorScale ?? 1),
    rating,
    power,
    T,
  );
  const { errorSd } = rated;
  const aimed = aim.targetX === undefined
    ? aimTarget(player, swing.dx || 0, shot, cfg)
    : { x: aim.targetX, depth: shot.depth, maxAimX: shot.maxAimX ?? S.maxAimX };
  let targetX = aimed.x;
  if (rating === 'early' || rating === 'late') {
    const leftSign = -sideDir(player.side);
    targetX += (rating === 'early' ? leftSign : -leftSign) * T.offDrift;
  }

  targetX = clamp(targetX, -aimed.maxAimX, aimed.maxAimX) + (aim.drift ?? 0) + rng.gauss(errorSd);
  const depth = aimed.depth + power * 1.2 + rng.gauss(errorSd);
  const curve = shot.spin < 0 ? -Math.sign(targetX - ball.x || 1) * 0.6 : 0;
  // A floater always hangs in the air for the same time, however far it has to go.
  const speed = shot.flightTime ? Math.hypot(targetX - ball.x, towards * depth - ball.z) / shot.flightTime : rated.speed;
  const velocity = solveShot(ball, { x: targetX, z: towards * depth }, speed, shot.spin, curve, cfg);
  const timeToNet = Math.abs(ball.z / velocity.vz);
  if (aim.crossHeight !== undefined) velocity.vy = (aim.crossHeight - ball.y) / timeToNet + (cfg.ball.gravity * timeToNet) / 2;
  velocity.vy += (aim.lift ?? 0) + rng.gauss(S.launchHeightError * errorSd);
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
  if (rating === 'dive') return { speed: speed * T.diveSpeed, errorSd: errorSd + T.offAimError };
  return { speed: speed * T.offSpeed, errorSd: (errorSd + T.offAimError) * (1 + power * 0.6) };
}
