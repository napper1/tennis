import { describe, it, expect } from 'vitest';
import { CONFIG } from '../../src/config.js';
import { createBall, stepBall, predictLanding, predictBallPath, solveShot, simulate } from '../../src/physics.js';
import { isInCourt, isInServiceBox, serveLayout } from '../../src/court.js';

const launch = (overrides) => ({ ...createBall(), x: 0, y: 1, z: 11, ...overrides });

function firstBounce(ball) {
  const b = { ...ball };
  for (let i = 0; i < 1200; i++) {
    const speedBefore = Math.hypot(b.vx, b.vz);
    const event = stepBall(b, CONFIG.dt, CONFIG.ball, CONFIG.court);
    if (event) return { event, ball: b, t: (i + 1) * CONFIG.dt, speedBefore };
  }
  return null;
}

function bounceThenApex(ball) {
  const result = firstBounce(ball);
  let apex = 0;
  const b = { ...result.ball };
  for (let i = 0; i < 600 && b.vy >= 0; i++) {
    stepBall(b, CONFIG.dt, CONFIG.ball, CONFIG.court);
    apex = Math.max(apex, b.y);
  }
  const keep = Math.hypot(result.ball.vx, result.ball.vz) / result.speedBefore;
  return { ...result, apex, keep, kick: result.ball.vy / result.event.impactSpeed };
}

describe('physics', () => {
  it('lands where predictLanding says it will', () => {
    const ball = launch({ vx: 1.2, vy: 4, vz: -20 });
    const predicted = predictLanding(ball, CONFIG);
    const actual = firstBounce(ball);
    expect(actual.event.type).toBe('bounce');
    expect(actual.event.x).toBeCloseTo(predicted.x, 6);
    expect(actual.event.z).toBeCloseTo(predicted.z, 6);
  });

  it('solveShot hits the requested target', () => {
    for (const [spin, curve] of [[0, 0], [1, 0], [-1, 0.6]]) {
      const ball = launch({ x: 1, y: 0.9 });
      const target = { x: -2, z: -9 };
      const v = solveShot(ball, target, 20, spin, curve, CONFIG);
      const landing = predictLanding({ ...ball, ...v, spin, curve }, CONFIG);
      expect(landing.net).toBe(false);
      expect(landing.x).toBeCloseTo(target.x, 0);
      expect(landing.z).toBeCloseTo(target.z, 0);
      expect(landing.netClearance).toBeGreaterThan(CONFIG.shots.minNetClearance - 0.01);
    }
  });

  it('topspin dips in flight and kicks higher and faster off the bounce', () => {
    const base = launch({ vy: 7, vz: -18 });
    const flat = bounceThenApex({ ...base, spin: 0 });
    const top = bounceThenApex({ ...base, spin: 1 });
    expect(top.event.z).toBeGreaterThan(flat.event.z);
    expect(top.kick).toBeGreaterThan(flat.kick);
    expect(top.keep).toBeGreaterThan(flat.keep);
  });

  it('topspin still comes up at a returnable height after one bounce', () => {
    const ball = launch({ z: -12.5 });
    Object.assign(ball, solveShot(ball, { x: 0, z: CONFIG.shots.topspin.depth }, CONFIG.shots.topspin.speed, 1, 0, CONFIG), { spin: 1 });
    const { apex } = bounceThenApex(ball);
    expect(apex).toBeGreaterThan(1.2);
    expect(apex).toBeLessThan(CONFIG.smash.minHeight);
  });

  it('slice floats in flight, stays low after the bounce and curves sideways', () => {
    const base = launch({ vy: 7, vz: -18 });
    const flat = bounceThenApex({ ...base, spin: 0 });
    const slice = bounceThenApex({ ...base, spin: -1, curve: 1 });
    expect(slice.event.z).toBeLessThan(flat.event.z);
    expect(slice.kick).toBeLessThan(flat.kick);
    expect(slice.keep).toBeLessThan(flat.keep);
    expect(slice.event.x).toBeGreaterThan(0.2);
  });

  it('detects a net fault when the ball crosses below the net', () => {
    const low = launch({ z: 3, y: 0.5, vy: 0, vz: -25 });
    expect(predictLanding(low, CONFIG).net).toBe(true);
    const high = launch({ z: 3, y: 1.2, vy: 1, vz: -25 });
    expect(predictLanding(high, CONFIG).net).toBe(false);
  });

  it('sees a ball pass over the net without a net event', () => {
    let netEvents = 0;
    simulate(launch({ vy: 6, vz: -15 }), CONFIG, 3, (b, t, event) => {
      if (event?.type === 'net') netEvents++;
      return false;
    });
    expect(netEvents).toBe(0);
  });

  it('classifies in and out at the lines (ball touching the line is in)', () => {
    const c = CONFIG.court;
    const r = CONFIG.ball.radius;
    expect(isInCourt(c.halfWidthSingles + r * 0.9, -5, 1, c, r)).toBe(true);
    expect(isInCourt(c.halfWidthSingles + r * 1.1, -5, 1, c, r)).toBe(false);
    expect(isInCourt(0, -(c.halfLength + r * 0.5), 1, c, r)).toBe(true);
    expect(isInCourt(0, -(c.halfLength + r * 2), 1, c, r)).toBe(false);
    expect(isInCourt(0, 5, 1, c, r)).toBe(false);
  });

  it('classifies service boxes diagonally', () => {
    const c = CONFIG.court;
    const { serverXSign, boxSign } = serveLayout(0, true);
    expect(serverXSign).toBe(1);
    expect(boxSign).toBe(-1);
    expect(isInServiceBox(-2, -5, 1, -1, c)).toBe(true);
    expect(isInServiceBox(2, -5, 1, -1, c)).toBe(false);
    expect(isInServiceBox(-2, -6.6, 1, -1, c)).toBe(false);
    expect(isInServiceBox(-2, -6.42, 1, -1, c, 0.05)).toBe(true);
    expect(serveLayout(1, true).boxSign).toBe(1);
  });
});

describe('predictBallPath', () => {
  const height = CONFIG.assist.contactHeight;

  it('lands where the ball first bounces and finds the hitting spot on the way down', () => {
    const ball = launch({ z: -11, vy: 7, vz: 16, spin: 1 });
    const { landing, contact } = predictBallPath(ball, CONFIG, height);
    const bounce = firstBounce(ball).event;
    expect(landing.x).toBeCloseTo(bounce.x, 6);
    expect(landing.z).toBeCloseTo(bounce.z, 6);
    expect(contact.z).toBeGreaterThan(landing.z);
    expect(contact.y).toBeLessThanOrEqual(height);
    expect(contact.y).toBeGreaterThan(height - 0.2);
  });

  it('finds the hitting spot on the way up when asked', () => {
    const ball = launch({ z: -11, vy: 7, vz: 16, spin: 1 });
    const falling = predictBallPath(ball, CONFIG, height).contact;
    const rising = predictBallPath(ball, CONFIG, height, { rising: true }).contact;
    expect(rising.y).toBeGreaterThanOrEqual(height);
    expect(rising.y).toBeLessThan(height + 0.2);
    expect(rising.z).toBeLessThan(falling.z);
  });

  it('uses the apex when the bounce never reaches hitting height', () => {
    const ball = launch({ z: -11, vy: 7, vz: 16, spin: 1 });
    const { contact } = predictBallPath(ball, CONFIG, 10);
    const { apex } = bounceThenApex(ball);
    expect(contact.y).toBeCloseTo(apex, 1);
  });

  it('returns nothing for a ball that hits the net', () => {
    const ball = launch({ z: -1, y: 0.5, vy: 0, vz: 10 });
    expect(predictBallPath(ball, CONFIG, height)).toEqual({ landing: null, contact: null });
  });
});
