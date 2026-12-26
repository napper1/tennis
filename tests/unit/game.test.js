import { describe, it, expect } from 'vitest';
import { Game } from '../../src/game.js';
import { CONFIG } from '../../src/config.js';
import { createBall, solveShot, simulate, predictLanding } from '../../src/physics.js';
import { AIController, idleCommand, runEffort, shotStrain } from '../../src/ai.js';
import { createRng } from '../../src/rng.js';
import { createPlayer, contactInfo, computeShot, rateContact, aimTarget, tossApexTime } from '../../src/player.js';

function stepUntil(game, predicate, maxSteps = 120 * 20) {
  for (let i = 0; i < maxSteps; i++) {
    if (predicate()) return true;
    game.step();
  }
  return predicate();
}

// Human (near side) serves a fixed, perfectly timed serve into the deuce box.
function serveFixed(game, targetX = -2.2) {
  game.setInput({ swing: 'flat' });
  game.step();
  stepUntil(game, () => game.tossTime >= tossApexTime(CONFIG));
  game.setInput({ swing: { type: 'flat', aim: { targetX, errorSd: 0 } } });
  game.step();
}

// Sends the ball from its current spot to a target as if `side` hit it.
function launchTo(game, side, target, isServe = false) {
  const v = solveShot(game.ball, target, 20, 0, 0, CONFIG);
  game.launch({ ...v, spin: 0, curve: 0 }, side, isServe);
}

function countReturns(difficulty, serves) {
  let returns = 0;
  for (let seed = 1; seed <= serves; seed++) {
    const game = new Game({ seed, difficulty });
    game.startMatch();
    serveFixed(game);
    stepUntil(game, () => game.phase !== 'rally' || (game.rally.lastHitter === 1 && game.rally.bounces === 1));
    if (game.rally.lastHitter === 1 && game.rally.bounces === 1) returns++;
  }
  return returns;
}

describe('AI', () => {
  it('returns a fixed serve most of the time on Normal and less often on Easy', () => {
    const normal = countReturns('normal', 30);
    const easy = countReturns('easy', 30);
    expect(normal).toBeGreaterThanOrEqual(18);
    expect(easy).toBeLessThan(normal);
  });

  it('is deterministic for a given seed', () => {
    const run = () => {
      const game = new Game({ seed: 7, autoplay: true });
      game.startMatch();
      for (let i = 0; i < 120 * 30; i++) game.step();
      return JSON.stringify(game.getState());
    };
    expect(run()).toBe(run());
  });
});

describe('match flow', () => {
  it('a serve that lands in the box starts a rally', () => {
    const game = new Game({ seed: 3 });
    game.startMatch();
    serveFixed(game);
    expect(game.phase).toBe('rally');
    expect(game.rally.isServe).toBe(true);
    stepUntil(game, () => game.rally.bounces === 1 || game.phase !== 'rally');
    expect(game.rally.bounces).toBe(1);
    expect(game.score.points).toEqual([0, 0]);
  });

  it('gives a second serve after a fault and the point to the receiver after a double fault', () => {
    const game = new Game({ seed: 1 });
    game.startMatch();
    launchTo(game, 0, { x: 2, z: -5 }, true);
    stepUntil(game, () => game.phase !== 'rally');
    expect(game.phase).toBe('faultPause');
    expect(game.faults).toBe(1);
    stepUntil(game, () => game.phase === 'serve');
    expect(game.faults).toBe(1);
    launchTo(game, 0, { x: -2, z: -8 }, true);
    stepUntil(game, () => game.phase !== 'rally');
    expect(game.score.points).toEqual([0, 1]);
    expect(game.stats.doubleFaults).toBe(1);
  });

  it('a serve into the net is a fault', () => {
    const game = new Game({ seed: 1 });
    game.startMatch();
    Object.assign(game.ball, { y: 0.4 });
    game.launch({ vx: 0, vy: 0, vz: -25, spin: 0, curve: 0 }, 0, true);
    stepUntil(game, () => game.phase !== 'rally');
    expect(game.phase).toBe('faultPause');
  });

  it('a rally ball that lands out loses the point for the hitter', () => {
    const game = new Game({ seed: 1 });
    game.startMatch();
    Object.assign(game.ball, { x: 0, y: 1, z: 8 });
    launchTo(game, 0, { x: 5.5, z: -8 });
    stepUntil(game, () => game.phase !== 'rally');
    expect(game.score.points).toEqual([0, 1]);
  });

  it('a rally ball into the net loses the point for the hitter', () => {
    const game = new Game({ seed: 1 });
    game.startMatch();
    Object.assign(game.ball, { x: 0, y: 0.4, z: 4 });
    game.launch({ vx: 0, vy: 0, vz: -20, spin: 0, curve: 0 }, 0, false);
    stepUntil(game, () => game.phase !== 'rally');
    expect(game.stats.netFaults).toBe(1);
    expect(game.score.points).toEqual([0, 1]);
  });

  it('a second bounce wins the point for the hitter', () => {
    const game = new Game({ seed: 1 });
    game.startMatch();
    game.players[1].x = 6;
    game.setController(1, { update: idleCommand, reset() {} });
    Object.assign(game.ball, { x: 0, y: 1, z: 8 });
    launchTo(game, 0, { x: -3, z: -9 });
    stepUntil(game, () => game.phase !== 'rally');
    expect(game.score.points).toEqual([1, 0]);
    expect(game.stats.log[0].reason).toBe('winner');
  });

  it('forcePoint finishes a match and reaches matchOver', () => {
    const game = new Game({ seed: 1 });
    game.startMatch();
    for (let i = 0; i < 12; i++) game.forcePoint(0);
    expect(game.score.winner).toBe(0);
    expect(game.phase).toBe('matchOver');
  });

  it('serves alternate between players each game', () => {
    const game = new Game({ seed: 1 });
    game.startMatch();
    expect(game.score.server).toBe(0);
    for (let i = 0; i < 4; i++) game.forcePoint(1);
    expect(game.score.server).toBe(1);
    expect(game.players[1].z).toBeLessThan(-CONFIG.court.halfLength);
  });

  it('charged shots fly faster than plain ones', () => {
    const player = { ...createPlayer(0), x: -0.7, z: 10 };
    const ball = { ...createBall(), x: 0, y: 1, z: 10 };
    const contact = contactInfo(player, ball);
    const speeds = [0, 1].map((power) => {
      const shot = computeShot(player, ball, { type: 'flat', power }, contact, 'perfect', CONFIG, createRng(2), { targetX: 0, errorSd: 0 });
      return Math.hypot(shot.vx, shot.vz);
    });
    expect(speeds[1]).toBeGreaterThan(speeds[0] * 1.2);
  });
});

describe('tap timing', () => {
  it('judges a tap from when the finger went down, not when it lifted', () => {
    const lateByTapLength = { dist: 0.7, tca: -0.08, offsetX: 0.7, height: 1 };
    expect(rateContact(lateByTapLength, 0, CONFIG)).toBe('late');
    expect(rateContact(lateByTapLength, 0, CONFIG, 0.08)).toBe('perfect');
  });
});

describe('diving shot', () => {
  it('returns a ball passing just out of reach, then keeps the player down', () => {
    const game = new Game({ seed: 1 });
    game.startMatch();
    const human = game.players[0];
    Object.assign(game.ball, { x: human.x + 2.5, y: 0.8, z: human.z });
    game.launch({ vx: 0, vy: 0, vz: 8, spin: 0, curve: 0 }, 1, false);
    const startX = human.x;

    game.setInput({ swing: 'flat' });
    game.step();
    expect(game.rally.lastHitter).toBe(0);
    expect(game.stats.ratings.dive).toBe(1);

    game.setInput({ moveX: -1 });
    stepUntil(game, () => false, 60);
    expect(human.x).toBeGreaterThan(startX + 1.5);
    expect(human.x).toBeLessThan(startX + 2.5);
    stepUntil(game, () => false, 120);
    expect(human.x).toBeLessThan(startX + 1.5);
  });

  it('misses a ball beyond diving range', () => {
    const game = new Game({ seed: 1 });
    game.startMatch();
    const human = game.players[0];
    Object.assign(game.ball, { x: human.x + 3.5, y: 0.8, z: human.z });
    game.launch({ vx: 0, vy: 0, vz: 8, spin: 0, curve: 0 }, 1, false);
    game.setInput({ swing: 'flat' });
    game.step();
    expect(game.rally.lastHitter).toBe(1);
    expect(human.hitCount).toBe(0);
  });
});

describe('review fixes', () => {
  it('forcePoint during the end-of-point pause still awards the point', () => {
    const game = new Game({ seed: 1 });
    game.startMatch();
    game.endPoint(0, 'winner');
    expect(game.phase).toBe('pointOver');
    game.forcePoint(1);
    expect(game.score.points).toEqual([1, 1]);
  });

  it('a ball rolling after a good bounce ends the point for the hitter', () => {
    const game = new Game({ seed: 1 });
    game.startMatch();
    game.setController(1, { update: idleCommand, reset() {} });
    game.players[1].x = 6;
    Object.assign(game.ball, { x: 0, y: 0.06, z: -5 });
    game.launch({ vx: 0, vy: -0.5, vz: -3, spin: 0, curve: 0 }, 0, false);
    stepUntil(game, () => game.phase !== 'rally', 600);
    expect(game.score.points).toEqual([1, 0]);
  });
});

describe('server movement', () => {
  it('slides only sideways, stays inside the serving zone, and freezes once the ball is tossed', () => {
    const game = new Game({ seed: 1 });
    game.startMatch();
    const server = game.players[0];
    const startZ = server.z;
    const { zoneInner, zoneOuter } = CONFIG.serve;

    game.setInput({ moveX: 1, moveY: -1 });
    stepUntil(game, () => false, 240);
    expect(server.z).toBe(startZ);
    expect(server.x).toBeCloseTo(zoneOuter, 5);

    game.setInput({ moveX: -1, moveY: 0 });
    stepUntil(game, () => false, 240);
    expect(server.x).toBeCloseTo(zoneInner, 5);
    expect(game.ball.x).toBeCloseTo(server.x - 0.25, 5);

    game.setInput({ swing: 'flat', moveX: 1 });
    game.step();
    expect(game.phase).toBe('toss');
    const tossX = server.x;
    stepUntil(game, () => false, 30);
    expect(server.x).toBeCloseTo(tossX, 2);
  });

  it('keeps the server on the ad-court side for odd points', () => {
    const game = new Game({ seed: 1 });
    game.startMatch();
    game.forcePoint(0);
    game.setInput({ moveX: 1 });
    stepUntil(game, () => false, 240);
    expect(game.players[0].x).toBeCloseTo(-CONFIG.serve.zoneInner, 5);
  });
});

describe('attack loop', () => {
  it('rates a slow ball with time to spare as no strain, a late or fast one as 1, and both as 2', () => {
    expect(shotStrain(0.6, 12, CONFIG)).toBe(0);
    expect(shotStrain(-0.3, 12, CONFIG)).toBe(1);
    expect(shotStrain(0.6, 22, CONFIG)).toBe(1);
    expect(shotStrain(-0.3, 22, CONFIG)).toBe(2);
  });

  it('scatters the AI shot more under pressure', () => {
    const game = new Game({ seed: 1 });
    const ai = new AIController(1, { ...CONFIG.difficulty.normal, sitterChance: 0 }, createRng(1));
    const calmShot = ai.chooseShot(game, 0);
    const pressuredShot = ai.chooseShot(game, 1);
    expect(pressuredShot.aim.errorSd).toBeGreaterThan(calmShot.aim.errorSd + 1);
  });

  it('floats a ball when stretched, but never when comfortable', () => {
    const game = new Game({ seed: 1 });
    const ai = new AIController(1, { ...CONFIG.difficulty.normal, sitterChance: 1 }, createRng(1));
    expect(ai.chooseShot(game, 1).type).toBe('float');
    expect(ai.chooseShot(game, 0).type).not.toBe('float');
  });

  it('puts pressure on a long run, however much time there was, but not on a few steps', () => {
    const game = new Game({ seed: 1 });
    const ai = new AIController(1, { ...CONFIG.difficulty.normal, sitterChance: 0 }, createRng(1));
    const errorAfter = (distance) => ai.chooseShot(game, 0, null, runEffort(distance, CONFIG)).aim.errorSd;
    expect(errorAfter(1)).toBe(CONFIG.difficulty.normal.aimError);
    expect(errorAfter(5)).toBeGreaterThan(errorAfter(2.5));
    expect(errorAfter(2.5)).toBeGreaterThan(errorAfter(1));
  });

  it('leaves the AI further from the middle after a wide ball than one with full recovery', () => {
    const [slowed, unslowed] = [0.8, 0].map((recoverySlow) => {
      const game = new Game({ seed: 1 });
      game.startMatch();
      game.setController(1, new AIController(1, { ...CONFIG.difficulty.normal, sitterChance: 0, recoverySlow }, createRng(1)));
      Object.assign(game.players[1], { x: -1, z: -13 });
      Object.assign(game.ball, { x: 0, y: 1, z: 12 });
      launchTo(game, 0, { x: 3.6, z: -9 });
      expect(stepUntil(game, () => game.rally.lastHitter === 1)).toBe(true);
      for (let i = 0; i < 90; i++) game.step();
      return game.players[1].x;
    });
    expect(slowed).toBeGreaterThan(unslowed + 0.5);
  });

  it('is overwhelmed only by a ball that is both fast and wide', () => {
    const ai = new AIController(1, { ...CONFIG.difficulty.hard, forcedError: 1 }, createRng(1));
    expect(ai.pickForcedError(new Game({ seed: 1 }), 1)).toBe(null);
    expect(ai.pickForcedError(new Game({ seed: 1 }), 2)).not.toBe(null);
  });

  it.each([['net', 'net'], ['wide', 'out'], ['long', 'out']])('a forced %s error loses the point', (error, reason) => {
    const game = new Game({ seed: 1 });
    game.startMatch();
    const ai = new AIController(1, CONFIG.difficulty.hard, createRng(1));
    Object.assign(game.players[1], { x: 0, z: -12 });
    Object.assign(game.ball, { x: 0.7, y: 1, z: -12 });
    game.launch({ vx: 0, vy: 0, vz: -20, spin: 0, curve: 0 }, 0, false);
    game.rally.bounces = 1;
    game.hitRally(game.players[1], 1, { power: 0, ...ai.chooseShot(game, 2, error) });
    stepUntil(game, () => game.phase !== 'rally');
    expect(game.stats.log.at(-1)).toMatchObject({ winner: 0, reason });
  });

  it('a hard, angled smash usually beats even the hard AI', () => {
    let solidReturns = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const game = new Game({ seed, difficulty: 'hard' });
      game.startMatch();
      Object.assign(game.players[0], { x: 0, z: 6 });
      Object.assign(game.players[1], { x: 0, z: -13 });
      Object.assign(game.ball, { x: 0.7, y: 2.3, z: 6 });
      game.launch({ vx: 0, vy: -1, vz: 0, spin: 0, curve: 0 }, 1, false, 'float');
      game.setInput({ swing: { type: 'flat', dx: 1 } });
      game.step();
      stepUntil(game, () => game.phase !== 'rally' || (game.rally.lastHitter === 1 && game.rally.bounces === 1));
      if (game.phase === 'rally' && game.rally.shotType !== 'float') solidReturns++;
    }
    expect(solidReturns).toBeLessThan(15);
  });

  it('a floater lands short and sits up above smash height', () => {
    const player = { ...createPlayer(1), x: 0, z: -12 };
    const ball = { ...createBall(), x: 1.4, y: 0.8, z: -12 };
    const contact = contactInfo(player, ball);
    const shot = computeShot(player, ball, { type: 'float' }, contact, 'late', CONFIG, createRng(1), { targetX: 0, errorSd: 0 });
    let landingZ = null;
    let highestAfterBounce = 0;
    simulate({ ...ball, ...shot }, CONFIG, 5, (b, t, event) => {
      if (event?.type === 'bounce') {
        if (landingZ !== null) return true;
        landingZ = b.z;
      } else if (landingZ !== null) {
        highestAfterBounce = Math.max(highestAfterBounce, b.y);
      }
      return false;
    });
    expect(landingZ).toBeGreaterThan(3);
    expect(landingZ).toBeLessThan(CONFIG.court.serviceLine);
    expect(highestAfterBounce).toBeGreaterThan(CONFIG.smash.minHeight + 0.3);
  });

  it('a swing at a high ball inside the court is a fast smash', () => {
    const game = new Game({ seed: 1 });
    game.startMatch();
    const human = game.players[0];
    Object.assign(human, { x: 0, z: 7 });
    Object.assign(game.ball, { x: 0.7, y: 2.3, z: 7 });
    game.launch({ vx: 0, vy: -1, vz: 0, spin: 0, curve: 0 }, 1, false, 'float');

    game.setInput({ swing: 'flat' });
    game.step();
    const hit = game.drainEvents().find((e) => e.type === 'hit');
    expect(hit.shot).toBe('smash');
    expect(game.rally.shotType).toBe('smash');
    expect(Math.hypot(game.ball.vx, game.ball.vz)).toBeGreaterThan(CONFIG.shots.flat.speed * 1.2);
  });

  it('the same high ball from behind the baseline is an ordinary shot', () => {
    const game = new Game({ seed: 1 });
    game.startMatch();
    const human = game.players[0];
    Object.assign(human, { x: 0, z: 12.5 });
    Object.assign(game.ball, { x: 0.7, y: 2.3, z: 12.5 });
    game.launch({ vx: 0, vy: -1, vz: 0, spin: 0, curve: 0 }, 1, false);

    game.setInput({ swing: 'flat' });
    game.step();
    expect(game.rally.shotType).toBe('flat');
  });

  it('counts a smash nobody returns as a smash winner', () => {
    const game = new Game({ seed: 1 });
    game.startMatch();
    game.setController(1, { update: idleCommand, reset() {} });
    game.players[1].x = 6;
    Object.assign(game.ball, { x: 0, y: 2.3, z: 6 });
    const v = solveShot(game.ball, { x: -2, z: -8 }, CONFIG.shots.smash.speed, 0, 0, CONFIG);
    game.launch({ ...v, spin: 0, curve: 0 }, 0, false, 'smash');
    stepUntil(game, () => game.phase !== 'rally');
    const point = game.drainEvents().find((e) => e.type === 'point');
    expect(point.smash).toBe(true);
    expect(game.stats.smashWinners).toBe(1);
  });
});

describe('painting the line', () => {
  // The human strikes a ball alongside them from the baseline, against an opponent at opponentX.
  function strike({ seed = 1, difficulty = 'hard', opponentX = -1.5, moveX = 1, power = 1, tca = 0 } = {}) {
    const game = new Game({ seed, difficulty });
    game.startMatch();
    Object.assign(game.players[0], { x: 0, z: 12 });
    Object.assign(game.players[1], { x: opponentX, z: -13 });
    Object.assign(game.ball, { x: 0.7, y: 1, z: 12 - tca * 15 });
    game.launch({ vx: 0, vy: 0, vz: 15, spin: 0, curve: 0 }, 1, false);
    game.rally.bounces = 1;
    game.setInput({ moveX, swing: { type: 'flat', power } });
    stepUntil(game, () => game.rally.lastHitter === 0, 60);
    return game;
  }

  it.each([-1, 1])('lands on the line and beats even the hard AI, aiming %i', (moveX) => {
    let winners = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const game = strike({ seed, moveX, opponentX: -1.5 * moveX });
      expect(game.rally.shotType).toBe('paint');
      expect(Math.abs(predictLanding(game.ball, CONFIG).x - moveX * CONFIG.court.halfWidthSingles)).toBeLessThan(0.2);
      stepUntil(game, () => game.phase !== 'rally' || game.rally.lastHitter === 1);
      winners += game.stats.paintWinners;
    }
    expect(winners).toBeGreaterThanOrEqual(52);
  });

  it.each([
    ['without charge', { power: 0.3 }],
    ['without full aim', { moveX: 0.4 }],
    ['at a covered side', { opponentX: 2.5 }],
    ['against a centred opponent', { opponentX: 0 }],
    ['when mistimed', { tca: 0.15 }],
  ])('is an ordinary shot %s', (_, options) => {
    expect(strike(options).rally.shotType).toBe('flat');
  });
});

describe('stick aim', () => {
  it('sends the shot to the side the stick is held as the ball is struck', () => {
    const targets = [-1, 1].map((moveX) => {
      const game = new Game({ seed: 1 });
      game.startMatch();
      const human = game.players[0];
      Object.assign(game.ball, { x: human.x + 0.7, y: 1.2, z: human.z });
      game.launch({ vx: 0, vy: 0, vz: 15, spin: 0, curve: 0 }, 1, false);
      game.setInput({ moveX, swing: 'flat' });
      stepUntil(game, () => game.rally.lastHitter === 0, 10);
      return predictLanding(game.ball, CONFIG).x;
    });
    expect(targets[0]).toBeLessThan(-2.5);
    expect(targets[1]).toBeGreaterThan(2.5);
  });

  it('goes down the middle with the stick at rest, whichever side the ball is on', () => {
    const game = new Game({ seed: 1 });
    game.startMatch();
    const human = game.players[0];
    Object.assign(human, { x: 0 });
    Object.assign(game.ball, { x: 1.2, y: 1.2, z: human.z });
    game.launch({ vx: 0, vy: 0, vz: 15, spin: 0, curve: 0 }, 1, false);
    game.setInput({ swing: 'flat' });
    stepUntil(game, () => game.rally.lastHitter === 0, 10);
    expect(Math.abs(predictLanding(game.ball, CONFIG).x)).toBeLessThan(1);
  });

  it('stops the stick moving a player who is set for the ball, so it only aims', () => {
    const game = new Game({ seed: 1 });
    game.startMatch();
    const human = game.players[0];
    const startX = human.x;
    Object.assign(game.ball, { x: human.x + 0.7, y: 1.2, z: human.z - 3 });
    game.launch({ vx: 0, vy: 0, vz: 15, spin: 0, curve: 0 }, 1, false);

    game.setInput({ moveX: -1 });
    stepUntil(game, () => game.ball.z >= human.z);
    expect(Math.abs(human.x - startX)).toBeLessThan(0.1);
  });

  it('aims instead of moving sideways while power is held, but still moves forward and back', () => {
    const game = new Game({ seed: 1 });
    game.startMatch();
    game.launch({ vx: 0, vy: 0, vz: -15, spin: 0, curve: 0 }, 0, false);
    const human = game.players[0];
    const startX = human.x;
    const startZ = human.z;

    game.setInput({ moveX: 1, moveY: -1, charging: true });
    stepUntil(game, () => false, 30);
    expect(human.x).toBe(startX);
    expect(human.z).toBeLessThan(startZ - 0.1);
    expect(human.aimX).toBe(1);
  });

  it('aims wider and shorter from the net than from the baseline', () => {
    const baseline = aimTarget({ side: 0, z: 12 }, 1, CONFIG.shots.flat, CONFIG);
    const net = aimTarget({ side: 0, z: 2 }, 1, CONFIG.shots.flat, CONFIG);
    expect(net.x).toBeGreaterThan(baseline.x);
    expect(net.depth).toBeLessThan(baseline.depth - 2);
  });
});

describe('drop shot', () => {
  it('lands far shorter than a slice and bounces twice before the baseline', () => {
    const landings = ['slice', 'drop'].map((type) => {
      const game = new Game({ seed: 1 });
      game.startMatch();
      const human = game.players[0];
      Object.assign(game.ball, { x: human.x + 0.7, y: 1.2, z: human.z });
      game.launch({ vx: 0, vy: 0, vz: 15, spin: 0, curve: 0 }, 1, false);
      game.setInput({ swing: type });
      stepUntil(game, () => game.rally.lastHitter === 0, 10);
      return predictLanding(game.ball, CONFIG).z;
    });
    expect(landings[0]).toBeLessThan(-7);
    expect(landings[1]).toBeGreaterThan(-4);
    expect(landings[1]).toBeLessThan(0);
  });

  it('turns a slice into a drop shot when the stick is pulled back as the ball is struck', () => {
    const game = new Game({ seed: 1 });
    game.startMatch();
    const human = game.players[0];
    Object.assign(game.ball, { x: human.x + 0.7, y: 1.2, z: human.z - 3 });
    game.launch({ vx: 0, vy: 0, vz: 15, spin: 0, curve: 0 }, 1, false);

    game.setInput({ moveY: 1, swing: 'slice' });
    stepUntil(game, () => game.rally.lastHitter === 0, 60);
    expect(game.rally.shotType).toBe('drop');
  });

  it('gains no pace from a charged swing', () => {
    const player = { ...createPlayer(0), x: 0, z: 8 };
    const ball = { ...createBall(), x: 0.7, y: 1, z: 8 };
    const contact = contactInfo(player, ball);
    const speeds = [0, 1].map((power) => {
      const shot = computeShot(player, ball, { type: 'drop', power }, contact, 'late', CONFIG, createRng(1));
      return Math.hypot(shot.vx, shot.vz);
    });
    expect(speeds[1]).toBeCloseTo(speeds[0], 5);
  });
});

describe('forgiving swings', () => {
  it('connects an early swing once the ball arrives', () => {
    const game = new Game({ seed: 1 });
    game.startMatch();
    const human = game.players[0];
    Object.assign(game.ball, { x: human.x + 0.7, y: 1.2, z: human.z - 3.5 });
    game.launch({ vx: 0, vy: 0, vz: 15, spin: 0, curve: 0 }, 1, false);

    game.setInput({ swing: 'flat' });
    game.step();
    expect(game.rally.lastHitter).toBe(1);
    stepUntil(game, () => game.rally.lastHitter === 0, 40);
    expect(game.stats.ratings.early).toBe(1);
  });

  it('misses when the swing is too early to stay live', () => {
    const game = new Game({ seed: 1 });
    game.startMatch();
    const human = game.players[0];
    Object.assign(game.ball, { x: human.x + 0.7, y: 1.2, z: human.z - 9 });
    game.launch({ vx: 0, vy: 2, vz: 15, spin: 0, curve: 0 }, 1, false);

    game.setInput({ swing: 'flat' });
    stepUntil(game, () => false, 60);
    expect(human.hitCount).toBe(0);
  });

  it('holds a well-timed tap until the ball is alongside and still rates it perfect', () => {
    const game = new Game({ seed: 1 });
    game.startMatch();
    const human = game.players[0];
    Object.assign(game.ball, { x: human.x + 0.7, y: 1.2, z: human.z - 0.9 });
    game.launch({ vx: 0, vy: 0, vz: 15, spin: 0, curve: 0 }, 1, false);

    game.setInput({ swing: 'flat' });
    game.step();
    expect(game.rally.lastHitter).toBe(1);
    stepUntil(game, () => game.rally.lastHitter === 0, 40);
    expect(game.stats.ratings.perfect).toBe(1);
    expect(Math.abs(game.ball.z - human.z)).toBeLessThan(0.2);
  });

  it('fires a swing tapped during recovery once the recovery ends', () => {
    const game = new Game({ seed: 1 });
    game.startMatch();
    const human = game.players[0];
    human.cooldown = 0.1;
    Object.assign(game.ball, { x: human.x + 0.7, y: 1.2, z: human.z - 1.5 });
    game.launch({ vx: 0, vy: 0, vz: 15, spin: 0, curve: 0 }, 1, false);

    game.setInput({ swing: 'flat' });
    stepUntil(game, () => game.rally.lastHitter === 0, 40);
    expect(human.hitCount).toBe(1);
  });

  it('drops a swing tapped too long before the recovery ends', () => {
    const game = new Game({ seed: 1 });
    game.startMatch();
    const human = game.players[0];
    human.cooldown = 0.5;
    Object.assign(game.ball, { x: human.x + 0.7, y: 1.2, z: human.z - 9 });
    game.launch({ vx: 0, vy: 2, vz: 15, spin: 0, curve: 0 }, 1, false);

    game.setInput({ swing: 'flat' });
    stepUntil(game, () => false, 90);
    expect(human.swingCount).toBe(0);
  });

  it('drifts an idle player to the ideal hitting distance from a ball passing nearby', () => {
    const game = new Game({ seed: 1 });
    game.startMatch();
    const human = game.players[0];
    Object.assign(game.ball, { x: human.x + 1.8, y: 1.2, z: human.z - 8 });
    game.launch({ vx: 0, vy: 2, vz: 15, spin: 0, curve: 0 }, 1, false);

    stepUntil(game, () => game.ball.z >= human.z);
    expect(game.ball.x - human.x).toBeCloseTo(CONFIG.player.idealDistance, 1);
  });

  it('lets a held stick overrule the drift', () => {
    const game = new Game({ seed: 1 });
    game.startMatch();
    const human = game.players[0];
    const startX = human.x;
    Object.assign(game.ball, { x: human.x + 1.8, y: 1.2, z: human.z - 8 });
    game.launch({ vx: 0, vy: 2, vz: 15, spin: 0, curve: 0 }, 1, false);

    game.setInput({ moveX: -1 });
    stepUntil(game, () => game.ball.z >= human.z);
    expect(human.x).toBeLessThan(startX - 1);
  });

  it('leaves the AI to position itself', () => {
    const game = new Game({ seed: 1, autoplay: true });
    game.startMatch();
    game.setController(0, { update: idleCommand, reset: () => {} });
    const near = game.players[0];
    const startX = near.x;
    Object.assign(game.ball, { x: near.x + 1.8, y: 1.2, z: near.z - 8 });
    game.launch({ vx: 0, vy: 2, vz: 15, spin: 0, curve: 0 }, 1, false);

    stepUntil(game, () => game.ball.z >= near.z);
    expect(near.x).toBe(startX);
  });

  it('lunges at a ball that has just gone by', () => {
    const game = new Game({ seed: 1 });
    game.startMatch();
    const human = game.players[0];
    Object.assign(game.ball, { x: human.x + 1, y: 0.8, z: human.z + 2.3 });
    game.launch({ vx: 0, vy: 0, vz: 8, spin: 0, curve: 0 }, 1, false);

    game.setInput({ swing: 'flat' });
    game.step();
    expect(game.stats.ratings.dive).toBe(1);
  });
});
