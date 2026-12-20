// Ball integrator. Pure functions; the same stepBall is used for play, prediction and shot solving.

export function createBall() {
  return { x: 0, y: 1, z: 0, vx: 0, vy: 0, vz: 0, spin: 0, curve: 0 };
}

export function cloneBall(ball) {
  return { ...ball };
}

// Advances the ball by dt. Returns a 'bounce' or 'net' event, or null.
export function stepBall(ball, dt, ballCfg, courtCfg) {
  const speed = Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy + ball.vz * ball.vz);
  const drag = ballCfg.drag * speed;
  const spinAccel = ball.spin > 0 ? -ballCfg.topspinDown * ball.spin : -ballCfg.sliceLift * ball.spin;
  const airborne = ball.y > ballCfg.radius + 1e-4 || ball.vy > 0;

  if (airborne) {
    ball.vx += (-drag * ball.vx + ballCfg.curveAccel * ball.curve) * dt;
    ball.vy += (-ballCfg.gravity + spinAccel - drag * ball.vy) * dt;
    ball.vz += -drag * ball.vz * dt;
  } else {
    // Rolling: simple friction.
    const decay = Math.max(0, 1 - 1.5 * dt);
    ball.vx *= decay;
    ball.vz *= decay;
  }

  const prevZ = ball.z;
  const prevY = ball.y;
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  ball.z += ball.vz * dt;

  if (prevZ !== ball.z && Math.sign(prevZ) !== Math.sign(ball.z) && prevZ !== 0) {
    const t = prevZ / (prevZ - ball.z);
    const crossY = prevY + (ball.y - prevY) * t;
    if (crossY - ballCfg.radius < courtCfg.netHeight && Math.abs(ball.x) < courtCfg.netHalfWidth) {
      ball.z = Math.sign(prevZ) * 0.05;
      ball.vz *= -0.12;
      ball.vx *= 0.3;
      ball.vy = Math.min(ball.vy, 0);
      return { type: 'net', x: ball.x, y: crossY };
    }
  }

  if (ball.y < ballCfg.radius && ball.vy < 0) {
    ball.y = ballCfg.radius;
    // Topspin kicks higher and skids faster; slice sits down and slows. Scaled by spin amount.
    const amount = Math.abs(ball.spin);
    const [kickDelta, spinFriction] = ball.spin > 0
      ? [ballCfg.topspinKick, ballCfg.frictionTopspin]
      : [ballCfg.sliceBounce - 1, ballCfg.frictionSlice];
    const bounceMul = 1 + kickDelta * amount;
    const friction = ballCfg.frictionFlat + (spinFriction - ballCfg.frictionFlat) * amount;
    const impactSpeed = -ball.vy;
    ball.vy = impactSpeed * ballCfg.restitution * bounceMul;
    ball.vx *= friction;
    ball.vz *= friction;
    ball.spin *= ballCfg.spinDecayOnBounce;
    ball.curve *= ballCfg.spinDecayOnBounce;
    if (ball.vy < ballCfg.rollSpeed) ball.vy = 0;
    return { type: 'bounce', x: ball.x, z: ball.z, impactSpeed };
  }
  return null;
}

// Steps a copy of the ball until onStep returns true or maxTime passes.
export function simulate(ball, cfg, maxTime, onStep) {
  const b = cloneBall(ball);
  const steps = Math.ceil(maxTime / cfg.dt);
  for (let i = 1; i <= steps; i++) {
    const event = stepBall(b, cfg.dt, cfg.ball, cfg.court);
    if (onStep(b, i * cfg.dt, event)) return b;
  }
  return b;
}

// Where and when the ball first bounces, plus how it crossed the net.
export function predictLanding(ball, cfg, maxTime = 4) {
  let result = null;
  let netClearance = null;
  let prevZ = ball.z;
  simulate(ball, cfg, maxTime, (b, t, event) => {
    if (netClearance === null && Math.sign(prevZ) !== Math.sign(b.z)) {
      netClearance = b.y - cfg.ball.radius - cfg.court.netHeight;
    }
    prevZ = b.z;
    if (event?.type === 'net') {
      result = { x: b.x, z: b.z, t, net: true, netClearance: -1 };
      return true;
    }
    if (event?.type === 'bounce') {
      result = { x: event.x, z: event.z, t, net: false, netClearance };
      return true;
    }
    return false;
  });
  return result;
}

// Where the ball will first bounce, and where it will next be at a comfortable hitting height:
// coming down through `contactHeight` after the bounce (or coming up to it, with `rising`), or at its apex if it never gets that high.
// Either is null if the ball hits the net or is never reached in time.
export function predictBallPath(ball, cfg, contactHeight, { rising = false, maxTime = 4 } = {}) {
  let landing = null;
  let contact = null;
  simulate(ball, cfg, maxTime, (b, t, event) => {
    if (event?.type === 'net') return true;
    if (event?.type === 'bounce') {
      if (landing) return true;
      landing = { x: event.x, z: event.z };
      return false;
    }
    const waiting = rising ? b.vy > 0 && b.y < contactHeight : b.vy > 0 || b.y > contactHeight;
    if (!landing || waiting) return false;
    contact = { x: b.x, y: b.y, z: b.z };
    return true;
  });
  return { landing, contact };
}

// Finds a launch velocity from `ball`'s position that first bounces at target.
// Lowers speed until the trajectory clears the net. Returns {vx, vy, vz}.
export function solveShot(ball, target, speed, spin, curve, cfg) {
  const crossesNet = Math.sign(ball.z) !== Math.sign(target.z);
  let horizontalSpeed = speed;
  let solution = null;
  for (let attempt = 0; attempt < 10; attempt++) {
    let aimX = target.x;
    for (let iter = 0; iter < 3; iter++) {
      solution = solveVertical(ball, { x: aimX, z: target.z }, horizontalSpeed, spin, curve, cfg);
      if (!solution.landing) break;
      aimX += target.x - solution.landing.x;
    }
    const landing = solution.landing;
    if (!crossesNet) break;
    if (landing && !landing.net && landing.netClearance !== null && landing.netClearance >= cfg.shots.minNetClearance) break;
    horizontalSpeed *= 0.9;
  }
  return solution.velocity;
}

function solveVertical(ball, aim, horizontalSpeed, spin, curve, cfg) {
  const dx = aim.x - ball.x;
  const dz = aim.z - ball.z;
  const distance = Math.hypot(dx, dz);
  const dirX = dx / distance;
  const dirZ = dz / distance;
  let lo = -10;
  let hi = 22;
  let velocity = null;
  let landing = null;
  for (let i = 0; i < 18; i++) {
    const vy = (lo + hi) / 2;
    velocity = { vx: dirX * horizontalSpeed, vy, vz: dirZ * horizontalSpeed };
    landing = predictLanding({ ...ball, ...velocity, spin, curve }, cfg);
    const travelled = landing ? (landing.x - ball.x) * dirX + (landing.z - ball.z) * dirZ : Infinity;
    if (landing?.net || travelled < distance) lo = vy;
    else hi = vy;
  }
  return { velocity, landing };
}
