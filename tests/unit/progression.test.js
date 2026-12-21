import { describe, it, expect } from 'vitest';
import { Game, createStats } from '../../src/game.js';
import { CONFIG } from '../../src/config.js';
import { applyGear, applyResult, levelFor, levelProgress, loadoutFor, lookFor, matchXp, newProgress, restoreProgress } from '../../src/progression.js';

function statsWith({ pointsWon = 0, perfects = 0, aces = 0 } = {}) {
  const stats = createStats();
  stats.pointsWon[0] = pointsWon;
  stats.perfects[0] = perfects;
  for (let i = 0; i < aces; i++) stats.log.push({ winner: 0, reason: 'ace', shots: 1, server: 0 });
  return stats;
}

// Steps a fresh match with the near player running right, and returns how far they got.
function distanceRun(gear) {
  const game = new Game({ seed: 1 });
  game.setGear(0, gear);
  game.startMatch();
  game.score = { ...game.score, server: 1 };
  game.setupPoint(true);
  const startX = game.players[0].x;
  game.setInput({ moveX: 1 });
  for (let i = 0; i < 60; i++) game.step();
  return game.players[0].x - startX;
}

describe('levels', () => {
  it('starts at level 1 and rises at each XP threshold', () => {
    expect(levelFor(0, CONFIG)).toBe(1);
    expect(levelFor(119, CONFIG)).toBe(1);
    expect(levelFor(120, CONFIG)).toBe(2);
    expect(levelFor(99999, CONFIG)).toBe(CONFIG.progression.levelXp.length);
  });

  it('reports progress into the current level, and no span at the top', () => {
    expect(levelProgress(150, CONFIG)).toEqual({ level: 2, into: 30, span: 180 });
    expect(levelProgress(99999, CONFIG).span).toBe(0);
  });
});

describe('match XP', () => {
  it('pays for the result plus points, perfect hits and aces by the player', () => {
    const X = CONFIG.progression.xp;
    const stats = statsWith({ pointsWon: 10, perfects: 4, aces: 2 });
    stats.log.push({ winner: 1, reason: 'ace', shots: 1, server: 1 });
    const skill = 10 * X.point + 4 * X.perfect + 2 * X.ace;
    expect(matchXp(stats, false, 2, CONFIG)).toBe(X.loss + skill);
    expect(matchXp(stats, true, 2, CONFIG)).toBe(X.win + 2 * X.rungBonus + skill);
  });

  it('opens the next opponent only for a win over the highest unlocked one', () => {
    const progress = { ...newProgress(), rung: 2 };
    const stats = statsWith();
    expect(applyResult(progress, { stats, won: true, rung: 2 }, CONFIG).progress.rung).toBe(3);
    expect(applyResult(progress, { stats, won: true, rung: 0 }, CONFIG).progress.rung).toBe(2);
    expect(applyResult(progress, { stats, won: false, rung: 2 }, CONFIG).progress.rung).toBe(2);
  });

  it('reports a level-up and the gear it unlocks', () => {
    const progress = { ...newProgress(), xp: 110 };
    const result = applyResult(progress, { stats: statsWith(), won: false, rung: 0 }, CONFIG);
    expect(result.leveledUp).toBe(true);
    expect(result.level).toBe(2);
    expect(result.unlocked.map((item) => item.name)).toEqual(['Pop 300']);
  });
});

describe('saved progress', () => {
  it('survives a round trip', () => {
    const progress = { xp: 1000, rung: 3, racquet: 2, shoes: 1, strings: 1 };
    expect(restoreProgress(JSON.stringify(progress), CONFIG)).toEqual(progress);
  });

  it('falls back to a fresh start on missing or broken data', () => {
    expect(restoreProgress('', CONFIG)).toEqual(newProgress());
    expect(restoreProgress('{oops', CONFIG)).toEqual(newProgress());
    expect(restoreProgress('null', CONFIG)).toEqual(newProgress());
  });

  it('drops gear the saved level has not unlocked', () => {
    const restored = restoreProgress(JSON.stringify({ xp: 0, rung: 99, racquet: 2, shoes: 7, strings: 1 }), CONFIG);
    expect(restored).toEqual({ xp: 0, rung: CONFIG.ladder.length, racquet: 0, shoes: 0, strings: 0 });
  });
});

describe('gear', () => {
  it('merges the equipped racquet and shoes into one loadout', () => {
    const loadout = loadoutFor({ ...newProgress(), racquet: 1, shoes: 2 }, CONFIG);
    expect(loadout.power).toBe(1.05);
    expect(loadout.speed).toBe(1.1);
    expect(loadout.diveRecovery).toBe(0.85);
  });

  it('multiplies a stat that two equipped items both change', () => {
    const loadout = loadoutFor({ ...newProgress(), racquet: 2, strings: 2 }, CONFIG);
    expect(loadout.power).toBeCloseTo(1.1 * 0.97);
    expect(loadout.sweetSpot).toBe(1.2);
  });

  it('collects the look of every equipped item', () => {
    const look = lookFor({ ...newProgress(), racquet: 1, shoes: 1, strings: 1 }, CONFIG);
    expect(look).toEqual({ ...CONFIG.gear.racquet[1].look, ...CONFIG.gear.shoes[1].look, ...CONFIG.gear.strings[1].look });
    expect(lookFor(newProgress(), CONFIG)).toEqual({});
  });

  it('scales spin and the perfect-timing windows for strings', () => {
    const geared = applyGear(CONFIG, { spin: 1.2, sweetSpot: 0.9 });
    expect(geared.shots.topspin.spin).toBeCloseTo(1.2);
    expect(geared.shots.slice.spin).toBeCloseTo(-1.2);
    expect(geared.shots.flat.spin).toBeCloseTo(0);
    expect(geared.timing.perfectWindow).toBeCloseTo(CONFIG.timing.perfectWindow * 0.9);
    expect(geared.timing.perfectWindowCharged).toBeCloseTo(CONFIG.timing.perfectWindowCharged * 0.9);
    expect(geared.serve.perfectWindow).toBeCloseTo(CONFIG.serve.perfectWindow * 0.9);
  });

  it('gives every item above the first tier a look, so gear shows on court', () => {
    const upgrades = Object.values(CONFIG.gear).flatMap((items) => items.slice(1));
    expect(upgrades.every((item) => item.look)).toBe(true);
  });

  it('scales a copy of the config and leaves the original alone', () => {
    const geared = applyGear(CONFIG, { power: 1.1, aimError: 0.9, speed: 1.1, accel: 1.2, diveRecovery: 0.85 });
    expect(geared.shots.flat.speed).toBeCloseTo(CONFIG.shots.flat.speed * 1.1);
    expect(geared.shots.smash.speed).toBeCloseTo(CONFIG.shots.smash.speed * 1.1);
    expect(geared.serve.speeds.flat).toBeCloseTo(CONFIG.serve.speeds.flat * 1.1);
    expect(geared.timing.baseAimError).toBeCloseTo(CONFIG.timing.baseAimError * 0.9);
    expect(geared.player.maxSpeed).toBeCloseTo(CONFIG.player.maxSpeed * 1.1);
    expect(geared.player.diveRecovery).toBeCloseTo(CONFIG.player.diveRecovery * 0.85);
    expect(geared.shots.float).toBe(CONFIG.shots.float);
    expect(CONFIG.shots.flat.speed).toBe(22);
  });

  it('keeps every gear stat within 20% of standard', () => {
    const items = Object.values(CONFIG.gear).flat();
    const multipliers = items.flatMap((item) => Object.values(item).filter((value) => typeof value === 'number' && value !== item.level));
    for (const multiplier of multipliers) {
      expect(multiplier).toBeGreaterThanOrEqual(0.8);
      expect(multiplier).toBeLessThanOrEqual(1.2);
    }
  });

  it('makes the player with better shoes cover more ground', () => {
    const top = CONFIG.gear.shoes[CONFIG.gear.shoes.length - 1];
    expect(distanceRun(top)).toBeGreaterThan(distanceRun(null) * 1.05);
  });

  it('serves faster with a better racquet', () => {
    const speeds = [null, { power: 1.1 }].map((gear) => {
      const game = new Game({ seed: 1 });
      game.setGear(0, gear);
      game.startMatch();
      game.setInput({ swing: 'flat' });
      for (let i = 0; i < 400 && game.phase !== 'rally'; i++) {
        if (game.phase === 'toss' && game.ball.vy <= 0) game.setInput({ swing: { type: 'flat', aim: { errorSd: 0 } } });
        game.step();
      }
      return Math.hypot(game.ball.vx, game.ball.vy, game.ball.vz);
    });
    expect(speeds[1]).toBeGreaterThan(speeds[0] * 1.05);
  });
});

describe('ladder', () => {
  it('gets harder with every rung', () => {
    const reactions = CONFIG.ladder.map((opponent) => opponent.ai.reaction);
    expect(reactions).toEqual([...reactions].sort((a, b) => b - a));
  });

  it('plays the chosen opponent, and a plain difficulty clears it', () => {
    const game = new Game({ seed: 1 });
    const champion = CONFIG.ladder[CONFIG.ladder.length - 1];
    game.setOpponent(champion);
    expect(game.controllers[1].params).toBe(champion.ai);
    expect(game.difficulty).toBe(champion.assist);
    game.setDifficulty('easy');
    expect(game.controllers[1].params).toBe(CONFIG.difficulty.easy);
  });
});
