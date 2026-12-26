// AI controller. Predicts with the same integrator as the game and moves under the same speed cap.
import { simulate } from './physics.js';
import { sideDir, sideOfZ } from './court.js';
import { tossApexTime } from './player.js';
import { clamp } from './utils.js';

const LATERAL_OFFSET = 0.7;

export function idleCommand() {
  return { moveX: 0, moveZ: 0, swing: null, charging: false };
}

// 0 when there was time to spare and the ball is slow, 1 when stretched (no spare time) or overpowered, 2 when both.
export function shotStrain(slack, ballSpeed, cfg) {
  const P = cfg.pressure;
  const stretch = clamp((P.comfortSlack - slack) / P.slackRange, 0, 1);
  const pace = clamp((ballSpeed - P.paceFrom) / (P.paceTo - P.paceFrom), 0, 1);
  return stretch + pace;
}

// How hard a sideways run (m) for the ball is: 0 for a few steps, 1 for a full stretch across the court.
export function runEffort(distance, cfg) {
  const { runFrom, runTo } = cfg.effort;
  return clamp((distance - runFrom) / (runTo - runFrom), 0, 1);
}

export class AIController {
  constructor(side, params, rng) {
    this.side = side;
    this.params = params;
    this.rng = rng;
    this.reset();
  }

  reset() {
    this.plan = null;
    this.plannedHitId = -1;
    this.serveAt = null;
    this.swingAtToss = null;
    this.recoverySpeed = 1;
  }

  get speedScale() {
    return this.params.speed;
  }

  // Returns a command: { moveX, moveZ, swing, charging }.
  update(game) {
    const me = game.players[this.side];
    if (game.phase === 'serve' || game.phase === 'toss') return this.updateServe(game, me);
    this.serveAt = null;
    this.swingAtToss = null;

    const incoming = game.phase === 'rally' && game.rally.lastHitter !== this.side;
    if (!incoming) {
      this.plan = null;
      const home = this.moveTo(me, game.ball.x * 0.25, sideDir(this.side) * (game.cfg.court.halfLength + game.cfg.player.homeBehind));
      return { ...home, moveX: home.moveX * this.recoverySpeed, moveZ: home.moveZ * this.recoverySpeed };
    }
    const painted = game.rally.shotType === 'paint';
    const reaction = this.params.reaction + (painted ? game.cfg.paint.freeze : 0);
    if (this.plannedHitId !== game.rally.hitId && game.time - game.rally.hitTime >= reaction) {
      this.plannedHitId = game.rally.hitId;
      this.plan = this.makePlan(game, me);
    }
    if (!this.plan) return this.moveTo(me, me.x + me.vx * 0.1, me.z + me.vz * 0.1);

    const command = this.moveTo(me, this.plan.x, this.plan.z);
    if (game.time >= this.plan.swingAt) {
      const strain = shotStrain(this.plan.slack, Math.hypot(game.ball.vx, game.ball.vz), game.cfg);
      // Serves never force an error, and an AI already swinging late has made its one.
      const exempt = game.rally.isServe || this.plan.beaten;
      const error = exempt ? null : painted ? this.pickPaintError(game) : this.pickForcedError(game, strain);
      if (error === 'whiff') {
        this.plan.beaten = true;
        this.plan.swingAt += game.cfg.forcedError.whiffDelay;
        return command;
      }
      command.swing = this.chooseShot(game, strain, error, this.plan.effort);
      this.recoverySpeed = 1 - this.params.recoverySlow * this.plan.effort;
      this.plan = null;
    }
    return command;
  }

  updateServe(game, me) {
    if (!game.isServing(this.side)) {
      return game.phase === 'toss' ? idleCommand() : this.moveTo(me, game.receiverSpot.x, game.receiverSpot.z);
    }
    if (game.phase === 'serve') {
      this.serveAt ??= game.time + game.cfg.match.aiServeDelay;
      if (game.time < this.serveAt) return idleCommand();
      this.serveAt = null;
      return { ...idleCommand(), swing: { type: 'flat' } };
    }
    this.swingAtToss ??= tossApexTime(game.cfg) + this.rng.gauss(this.params.timingSd);
    if (game.tossTime < this.swingAtToss) return idleCommand();
    this.swingAtToss = null;
    const { xMin, xMax } = game.cfg.serve;
    const type = this.pickShotType(0.5);
    const targetX = game.serveLayout.boxSign * this.rng.range(xMin + 0.3, xMax - 0.3);
    return { ...idleCommand(), swing: { type, aim: { targetX, errorSd: this.params.serveError } } };
  }

  // Non-flat shots appear with probability `variety`; topspinShare of the range goes to topspin.
  pickShotType(topspinShare) {
    const roll = this.rng.next();
    if (roll < this.params.variety * topspinShare) return 'topspin';
    return roll < this.params.variety ? 'slice' : 'flat';
  }

  // Picks where to stand and when to swing, from a prediction of the incoming ball.
  makePlan(game, me) {
    const cfg = game.cfg;
    const mustBounce = game.rally.isServe;
    // Only a floater is worth taking high, as a smash; otherwise stay below smash height.
    const sitter = game.rally.shotType === 'float';
    const maxHeight = sitter ? cfg.player.maxHitHeight - 0.1 : cfg.smash.minHeight - 0.05;
    const samples = [];
    let bounces = game.rally.bounces;
    simulate(game.ball, cfg, 3, (b, t, event) => {
      if (event?.type === 'net') return true;
      if (event?.type === 'bounce') {
        bounces++;
        if (bounces >= 2) return true;
      }
      if (sideOfZ(b.z) === this.side && (bounces >= 1 || (!mustBounce && Math.abs(b.z) < 7))) {
        samples.push({ t, x: b.x, y: b.y, z: b.z, vy: b.vy, bounced: bounces >= 1 });
      }
      return false;
    });

    const maxSpeed = cfg.player.maxSpeed * this.params.speed;
    let best = null;
    let fallback = null;
    for (const s of samples) {
      if (s.y < 0.35 || s.y > maxHeight) continue;
      const standX = s.x - LATERAL_OFFSET * (s.x >= me.x ? 1 : -1);
      const needed = Math.hypot(standX - me.x, s.z - me.z) / maxSpeed + 0.12;
      const slack = s.t - needed;
      const score = sitter
        ? Math.abs(s.y - 2.2) + (Math.abs(s.z) > cfg.smash.maxDepth ? 2 : 0)
        : Math.abs(s.y - 1.0) + (s.bounced ? 0 : 0.8) + Math.max(0, Math.abs(s.z) - cfg.court.halfLength - 1.5) * 0.3;
      const candidate = { x: standX, z: s.z, t: s.t, score, slack };
      if (slack >= 0 && (!best || score < best.score)) best = candidate;
      if (!fallback || slack > fallback.slack) fallback = candidate;
    }
    const pick = best || fallback;
    if (!pick) return null;
    return { x: pick.x, z: pick.z, slack: pick.slack, effort: runEffort(Math.abs(pick.x - me.x), cfg), swingAt: game.time + pick.t + this.rng.gauss(this.params.timingSd) };
  }

  // How likely (0 to 1) a ball that is both fast and wide is to beat the AI.
  overwhelm(strain) {
    return clamp(strain - 1, 0, 1) * this.params.forcedError;
  }

  // The error an overwhelming ball draws: 'whiff', 'net', 'wide', 'long', or null when the AI gets it back.
  pickForcedError(game, strain) {
    if (this.rng.next() >= this.overwhelm(strain)) return null;
    const { whiff, net, wide, long } = game.cfg.forcedError;
    let roll = this.rng.range(0, whiff + net + wide + long);
    if ((roll -= whiff) < 0) return 'whiff';
    if ((roll -= net) < 0) return 'net';
    return roll < wide ? 'wide' : 'long';
  }

  // A painted line almost always goes past the AI's racket.
  pickPaintError(game) {
    return this.rng.next() < game.cfg.paint.returnChance ? null : 'whiff';
  }

  // Comfortable shots are placed well; under pressure they scatter, or float up short and high.
  // A forced `error` goes into the net, wide or long.
  chooseShot(game, strain, error = null, effort = 0) {
    const F = game.cfg.forcedError;
    if (error === 'net') return { type: 'flat', aim: { targetX: 0, errorSd: 0, crossHeight: F.netCrossHeight } };
    if (error === 'long') return { type: 'flat', aim: { targetX: 0, errorSd: 0, lift: F.longLift } };
    if (error === 'wide') return { type: 'flat', aim: { targetX: 0, errorSd: 0, drift: F.wideDrift * this.rng.pick([-1, 1]) } };
    const P = game.cfg.pressure;
    const pressure = Math.max(Math.min(strain, 1), effort);
    const sitterChance = Math.max(this.params.sitterChance, this.overwhelm(strain));
    const sitterOdds = sitterChance * clamp((pressure - P.sitterFrom) / (1 - P.sitterFrom), 0, 1);
    if (this.rng.next() < sitterOdds) return { type: 'float', aim: { targetX: this.rng.range(-1.5, 1.5), errorSd: P.sitterError } };
    const type = this.pickShotType(0.6);
    const opponent = game.players[1 - this.side];
    let targetX;
    if (this.rng.next() < this.params.openCourt) {
      const awaySign = opponent.x > 0.3 ? -1 : opponent.x < -0.3 ? 1 : this.rng.pick([-1, 1]);
      targetX = awaySign * this.rng.range(2.0, 3.2);
    } else {
      targetX = this.rng.range(-2.4, 2.4);
    }
    return { type, aim: { targetX, errorSd: this.params.aimError + pressure * this.params.pressureError } };
  }

  moveTo(me, x, z) {
    const dx = x - me.x;
    const dz = z - me.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.04) return idleCommand();
    const strength = Math.min(1, dist / 0.4);
    return { ...idleCommand(), moveX: (dx / dist) * strength, moveZ: (dz / dist) * strength };
  }
}
