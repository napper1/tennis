// Tour progress: XP, levels, the opponent ladder and equipped gear. Pure functions, no DOM or storage.
import { clamp } from './utils.js';

export const GEAR_SLOTS = ['racquet', 'shoes', 'strings'];
const GEAR_STATS = ['power', 'aimError', 'speed', 'accel', 'diveRecovery', 'spin', 'sweetSpot'];

export function newProgress() {
  return { xp: 0, rung: 0, racquet: 0, shoes: 0, strings: 0 };
}

// Rebuilds progress from stored JSON, dropping anything missing, malformed or not yet unlocked.
export function restoreProgress(json, cfg) {
  const progress = newProgress();
  let saved;
  try {
    saved = JSON.parse(json) || {};
  } catch {
    return progress;
  }
  progress.xp = Math.max(0, Math.floor(Number(saved.xp) || 0));
  progress.rung = clamp(Math.floor(Number(saved.rung) || 0), 0, cfg.ladder.length);
  const level = levelFor(progress.xp, cfg);
  for (const slot of GEAR_SLOTS) {
    const tier = Math.floor(Number(saved[slot]) || 0);
    if (cfg.gear[slot][tier]?.level <= level) progress[slot] = tier;
  }
  return progress;
}

export function levelFor(xp, cfg) {
  return cfg.progression.levelXp.filter((needed) => xp >= needed).length;
}

// XP into the current level and the size of that level; `span` is 0 at the top level.
export function levelProgress(xp, cfg) {
  const { levelXp } = cfg.progression;
  const level = levelFor(xp, cfg);
  const floor = levelXp[level - 1];
  const next = levelXp[level] ?? floor;
  return { level, into: xp - floor, span: next - floor };
}

// XP for one finished match, from the near player's side of the stats.
export function matchXp(stats, won, rung, cfg) {
  const X = cfg.progression.xp;
  const aces = stats.log.filter((point) => point.winner === 0 && point.reason === 'ace').length;
  const result = won ? X.win + X.rungBonus * rung : X.loss;
  return result + stats.pointsWon[0] * X.point + stats.perfects[0] * X.perfect + aces * X.ace;
}

// Banks a match: adds XP, and a win over the highest unlocked opponent opens the next one.
export function applyResult(progress, { stats, won, rung }, cfg) {
  const gained = matchXp(stats, won, rung, cfg);
  const before = levelFor(progress.xp, cfg);
  const next = { ...progress, xp: progress.xp + gained };
  if (won && rung === progress.rung) next.rung = Math.min(progress.rung + 1, cfg.ladder.length);
  const level = levelFor(next.xp, cfg);
  const unlocked = GEAR_SLOTS.flatMap((slot) => cfg.gear[slot].filter((item) => item.level > before && item.level <= level));
  return { progress: next, gained, level, leveledUp: level > before, unlocked };
}

function equippedItems(progress, cfg) {
  return GEAR_SLOTS.map((slot) => cfg.gear[slot][progress[slot]]);
}

// The equipped items' multipliers, multiplied together into one gear object for applyGear.
export function loadoutFor(progress, cfg) {
  const items = equippedItems(progress, cfg);
  return Object.fromEntries(GEAR_STATS.map((stat) => [stat, items.reduce((total, item) => total * (item[stat] ?? 1), 1)]));
}

// Look overrides from the equipped items, for the player's character.
export function lookFor(progress, cfg) {
  return Object.assign({}, ...equippedItems(progress, cfg).map((item) => item.look));
}

// A copy of cfg with gear multipliers applied. `power` scales shot and serve pace, `aimError` the base scatter,
// `speed` top running speed, `accel` starting and stopping, `diveRecovery` time on the ground after a dive,
// `spin` how hard topspin and slice bite, `sweetSpot` the width of the perfect-timing windows.
export function applyGear(cfg, gear) {
  if (!gear) return cfg;
  const { power = 1, aimError = 1, speed = 1, accel = 1, diveRecovery = 1, spin = 1, sweetSpot = 1 } = gear;
  const scaleShot = (shot) => ({ ...shot, speed: shot.speed * power, spin: shot.spin * spin });
  const { flat, topspin, slice, smash, paint } = cfg.shots;
  const serveSpeeds = Object.fromEntries(Object.entries(cfg.serve.speeds).map(([type, value]) => [type, value * power]));
  return {
    ...cfg,
    shots: { ...cfg.shots, flat: scaleShot(flat), topspin: scaleShot(topspin), slice: scaleShot(slice), smash: scaleShot(smash), paint: scaleShot(paint) },
    serve: { ...cfg.serve, speeds: serveSpeeds, perfectWindow: cfg.serve.perfectWindow * sweetSpot },
    timing: {
      ...cfg.timing,
      baseAimError: cfg.timing.baseAimError * aimError,
      perfectWindow: cfg.timing.perfectWindow * sweetSpot,
      perfectWindowCharged: cfg.timing.perfectWindowCharged * sweetSpot,
    },
    player: {
      ...cfg.player,
      maxSpeed: cfg.player.maxSpeed * speed,
      accel: cfg.player.accel * accel,
      brake: cfg.player.brake * accel,
      diveRecovery: cfg.player.diveRecovery * diveRecovery,
    },
  };
}
