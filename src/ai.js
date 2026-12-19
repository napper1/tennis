// AI controller. Predicts with the same integrator as the game and moves under the same speed cap.
import { simulate } from './physics.js';
import { sideDir, sideOfZ } from './court.js';

const LATERAL_OFFSET = 0.7;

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
      return this.moveTo(me, this.homeX(game), sideDir(this.side) * (game.cfg.court.halfLength + 1.2));
    }
    if (this.plannedHitId !== game.rally.hitId && game.time - game.rally.hitTime >= this.params.reaction) {
      this.plannedHitId = game.rally.hitId;
      this.plan = this.makePlan(game, me);
    }
    if (!this.plan) return this.moveTo(me, me.x + me.vx * 0.1, me.z + me.vz * 0.1);

    const command = this.moveTo(me, this.plan.x, this.plan.z);
    if (game.time >= this.plan.swingAt) {
      command.swing = this.chooseShot(game);
      this.plan = null;
    }
    return command;
  }

  updateServe(game, me) {
    const idle = { moveX: 0, moveZ: 0, swing: null, charging: false };
    if (game.score.server !== this.side) {
      return game.phase === 'toss' ? idle : this.moveTo(me, game.receiverSpot.x, game.receiverSpot.z);
    }
    if (game.phase === 'serve') {
      this.serveAt ??= game.time + game.cfg.match.aiServeDelay;
      if (game.time >= this.serveAt) {
        this.serveAt = null;
        return { ...idle, swing: { type: 'flat' } };
      }
      return idle;
    }
    if (this.swingAtToss === null) {
      const apex = game.cfg.serve.tossSpeed / game.cfg.ball.gravity;
      this.swingAtToss = apex + this.rng.gauss(this.params.timingSd);
    }
    if (game.tossTime >= this.swingAtToss) {
      this.swingAtToss = null;
      const { xMin, xMax } = game.cfg.serve;
      const roll = this.rng.next();
      const type = roll < this.params.variety * 0.5 ? 'topspin' : roll < this.params.variety ? 'slice' : 'flat';
      const targetX = game.serveLayout.boxSign * this.rng.range(xMin + 0.3, xMax - 0.3);
      return { ...idle, swing: { type, aim: { targetX, errorSd: this.params.serveError } } };
    }
    return idle;
  }

  homeX(game) {
    return game.ball.x * 0.25;
  }

  // Picks where to stand and when to swing, from a prediction of the incoming ball.
  makePlan(game, me) {
    const cfg = game.cfg;
    const mustBounce = game.rally.isServe;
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
      if (s.y < 0.35 || s.y > 1.9) continue;
      const standX = s.x - LATERAL_OFFSET * (s.x >= me.x ? 1 : -1);
      const needed = Math.hypot(standX - me.x, s.z - me.z) / maxSpeed + 0.12;
      const slack = s.t - needed;
      const score = Math.abs(s.y - 1.0) + (s.bounced ? 0 : 0.8) + Math.max(0, Math.abs(s.z) - cfg.court.halfLength - 1.5) * 0.3;
      const candidate = { x: standX, z: s.z, t: s.t, score, slack };
      if (slack >= 0 && (!best || score < best.score)) best = candidate;
      if (!fallback || slack > fallback.slack) fallback = candidate;
    }
    const pick = best || fallback;
    if (!pick) return null;
    return { x: pick.x, z: pick.z, swingAt: game.time + pick.t + this.rng.gauss(this.params.timingSd) };
  }

  chooseShot(game) {
    const roll = this.rng.next();
    const type = roll < this.params.variety * 0.6 ? 'topspin' : roll < this.params.variety ? 'slice' : 'flat';
    const opponent = game.players[1 - this.side];
    let targetX;
    if (this.rng.next() < this.params.openCourt) {
      const awaySign = opponent.x > 0.3 ? -1 : opponent.x < -0.3 ? 1 : this.rng.pick([-1, 1]);
      targetX = awaySign * this.rng.range(2.0, 3.2);
    } else {
      targetX = this.rng.range(-2.4, 2.4);
    }
    return { type, aim: { targetX, errorSd: this.params.aimError } };
  }

  moveTo(me, x, z) {
    const dx = x - me.x;
    const dz = z - me.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.04) return { moveX: 0, moveZ: 0, swing: null, charging: false };
    const strength = Math.min(1, dist / 0.4);
    return { moveX: (dx / dist) * strength, moveZ: (dz / dist) * strength, swing: null, charging: false };
  }
}
