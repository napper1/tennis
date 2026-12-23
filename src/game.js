// Match state machine and fixed-step loop. No rendering or DOM code lives here.
import { CONFIG } from './config.js';
import { createRng } from './rng.js';
import { createBall, cloneBall, stepBall } from './physics.js';
import { isInCourt, isInServiceBox, serveLayout, sideDir } from './court.js';
import { newScore, awardPoint, isDeuceCourt } from './scoring.js';
import {
  createPlayer, placePlayer, movePlayer, contactPull, contactInfo, rateContact, rateTiming, canDive, startDive, isSmash, canPaint, computeShot, computeServe, tossApexTime,
} from './player.js';
import { AIController } from './ai.js';
import { applyGear } from './progression.js';
import { clamp } from './utils.js';

export class Game {
  constructor({ seed = 1, difficulty = 'normal', config = CONFIG, autoplay = false, nearParams = null } = {}) {
    this.cfg = config;
    this.humanCfg = {
      ...config,
      player: { ...config.player, ...config.player.human },
      timing: { ...config.timing, ...config.timing.human },
    };
    this.opponent = null;
    this.sideCfgs = [];
    this.setGear(0, null);
    this.setGear(1, null);
    this.rng = createRng(seed);
    this.difficulty = difficulty;
    this.autoplay = autoplay;
    this.nearParams = nearParams;
    this.ball = createBall();
    this.prevBall = cloneBall(this.ball);
    this.players = [createPlayer(0), createPlayer(1)];
    this.prevPlayers = this.players.map((p) => ({ x: p.x, z: p.z }));
    this.input = { moveX: 0, moveY: 0, charging: false };
    this.swingQueue = [];
    this.events = [];
    this.phase = 'idle';
    this.paused = false;
    this.timeScale = 1;
    this.slowmo = 0;
    this.accumulator = 0;
    this.time = 0;
    this.score = newScore(config.match.gamesToWin, 0);
    this.stats = createStats();
    this.buildControllers();
  }

  buildControllers() {
    const nearParams = this.nearParams || this.cfg.competent;
    this.controllers = [
      this.autoplay ? new AIController(0, nearParams, this.rng) : null,
      new AIController(1, this.opponent?.ai || this.cfg.difficulty[this.difficulty], this.rng),
    ];
  }

  setDifficulty(level) {
    this.difficulty = level;
    this.opponent = null;
    this.buildControllers();
  }

  // Plays a ladder opponent ({ ai, assist }) instead of a plain difficulty.
  setOpponent(opponent) {
    this.opponent = opponent;
    this.difficulty = opponent.assist;
    this.buildControllers();
  }

  // Gear multipliers for one side (see applyGear); null plays with the base stats.
  setGear(side, gear) {
    this.sideCfgs[side] = { ai: applyGear(this.cfg, gear), human: applyGear(this.humanCfg, gear) };
  }

  // The config a side plays under: its gear, plus the human's forgiveness when it is on touch input.
  cfgFor(side) {
    return this.controllers[side] ? this.sideCfgs[side].ai : this.sideCfgs[side].human;
  }

  setAutoplay(enabled) {
    this.autoplay = enabled;
    this.buildControllers();
  }

  // Replaces one side's controller (any object with update(game) and reset()); null means touch input.
  setController(side, controller) {
    this.controllers[side] = controller;
  }

  setSeed(seed) {
    this.rng.reseed(seed);
  }

  get inMatch() {
    return this.phase !== 'idle' && this.phase !== 'matchOver';
  }

  // True while `side` is serving and the serve has not been struck yet.
  isServing(side) {
    return (this.phase === 'serve' || this.phase === 'toss') && side === this.score.server;
  }

  startMatch({ keepStats = false } = {}) {
    this.score = newScore(this.cfg.match.gamesToWin, 0);
    if (!keepStats) this.stats = createStats();
    this.paused = false;
    this.swingQueue = [];
    this.setupPoint(true);
  }

  quit() {
    this.phase = 'idle';
    this.paused = false;
  }

  setupPoint(resetFaults) {
    if (resetFaults) this.faults = 0;
    const server = this.score.server;
    const receiver = 1 - server;
    const deuce = isDeuceCourt(this.score);
    this.serveLayout = serveLayout(server, deuce);
    const { serverX, behindBaseline, receiverX, receiverBehind } = this.cfg.serve;
    const halfLength = this.cfg.court.halfLength;
    placePlayer(this.players[server], this.serveLayout.serverXSign * serverX, sideDir(server) * (halfLength + behindBaseline));
    this.receiverSpot = { x: this.serveLayout.boxSign * receiverX, z: sideDir(receiver) * (halfLength + receiverBehind) };
    placePlayer(this.players[receiver], this.receiverSpot.x, this.receiverSpot.z);
    for (const p of this.players) {
      p.pose = 'idle';
      p.charge = 0;
      p.charging = false;
      p.cooldown = 0;
      p.diveTime = 99;
      p.queuedSwing = null;
      p.bufferedSwing = null;
    }
    this.controllers.forEach((c) => c?.reset());
    this.rally = { lastHitter: -1, bounces: 0, isServe: false, shots: 0, hitId: 0, hitTime: 0, shotType: null };
    this.tossTime = 0;
    this.phaseTimer = 0;
    this.phase = 'serve';
    this.holdBallForServe();
    this.snapshotPrev();
  }

  holdBallForServe() {
    const server = this.players[this.score.server];
    // Held on the server's left, the side of the toss hand.
    Object.assign(this.ball, { x: server.x - sideDir(this.score.server) * 0.25, y: 1.0, z: server.z, vx: 0, vy: 0, vz: 0, spin: 0, curve: 0 });
  }

  // Advances by real elapsed seconds using a fixed-step accumulator. Returns the interpolation alpha.
  advance(realDt) {
    if (this.paused) return 1;
    let scale = this.timeScale;
    if (this.slowmo > 0) {
      scale *= this.cfg.timing.slowmoScale;
      this.slowmo -= realDt;
    }
    const dt = this.cfg.dt;
    this.accumulator += Math.min(realDt, 0.1) * scale;
    const maxSteps = this.cfg.maxStepsPerFrame * Math.max(1, this.timeScale);
    let steps = 0;
    while (this.accumulator >= dt && steps < maxSteps) {
      this.step();
      this.accumulator -= dt;
      steps++;
    }
    if (steps >= maxSteps) this.accumulator = 0;
    return this.accumulator / dt;
  }

  snapshotPrev() {
    Object.assign(this.prevBall, this.ball);
    this.players.forEach((p, i) => Object.assign(this.prevPlayers[i], { x: p.x, z: p.z }));
  }

  step() {
    if (this.paused || !this.inMatch) return;
    const dt = this.cfg.dt;
    this.time += dt;
    this.snapshotPrev();

    // Both sides decide before either moves, so neither reacts to the other's move this step.
    const nearCommand = this.commandFor(0);
    const farCommand = this.commandFor(1);
    this.updatePlayer(this.players[0], 0, nearCommand, dt);
    this.updatePlayer(this.players[1], 1, farCommand, dt);
    this.updateBall(dt);
    this.updatePhaseTimers(dt);
  }

  commandFor(side) {
    const controller = this.controllers[side];
    if (controller) return controller.update(this);
    return {
      moveX: this.input.moveX,
      moveZ: this.input.moveY,
      swing: this.swingQueue.shift() || null,
      charging: this.input.charging,
    };
  }

  updatePlayer(p, side, command, dt) {
    const serving = this.isServing(side);
    const speedScale = this.controllers[side]?.speedScale ?? 1;
    const cfg = this.cfgFor(side);
    p.aimX = command.moveX;
    p.aimBack = command.moveZ * sideDir(side);
    p.charging = !!command.charging && this.phase !== 'pointOver';
    if (p.charging) p.charge = Math.min(1, p.charge + dt / this.cfg.player.chargeTime);
    if (serving) this.moveServer(p, side, command, speedScale, dt);
    else {
      const pull = this.assistPull(p, side, cfg);
      // While set for the ball the stick only aims; while charging its left/right only aims.
      const stickX = pull.set || (p.charging && cfg.player.chargeAims) ? 0 : command.moveX;
      const stickZ = pull.set ? 0 : command.moveZ;
      movePlayer(p, stickX + pull.x, stickZ + pull.z, speedScale, dt, cfg);
    }
    p.cooldown -= dt;
    p.swingTime += dt;
    p.diveTime += dt;
    p.poseTime += dt;
    if (command.swing) {
      p.queuedSwing = command.swing;
      p.queueTime = cfg.player.inputBuffer ?? 0;
    }
    if (p.queuedSwing && p.cooldown <= 0) this.handleSwing(p, side, p.queuedSwing);
    else if (p.bufferedSwing) this.retrySwing(p, side, dt);
    p.queueTime -= dt;
    if (p.queueTime < 0) p.queuedSwing = null;
  }

  // Auto-positioning for a side whose config has it: none unless a ball is on its way to that side.
  assistPull(p, side, cfg) {
    const incoming = this.phase === 'rally' && this.rally.lastHitter !== side;
    if (!cfg.player.assist || !incoming) return { x: 0, z: 0, set: false };
    return contactPull(p, this.ball, this.rally, cfg, !!p.bufferedSwing);
  }

  // A swing made ahead of the ball waits, racket back, for it to arrive.
  retrySwing(p, side, dt) {
    p.bufferTime -= dt;
    if (this.phase !== 'rally') p.bufferedSwing = null;
    else this.hitRally(p, side, p.bufferedSwing, true);
  }

  // Before the toss the server can only slide along the baseline, inside their half's serving zone.
  // Once the ball is tossed they stay put so the ball comes down where they are.
  moveServer(p, side, command, speedScale, dt) {
    if (this.phase !== 'serve') {
      p.vx = 0;
      p.vz = 0;
      return;
    }
    movePlayer(p, command.moveX, 0, speedScale, dt, this.cfgFor(side));
    const { zoneInner, zoneOuter } = this.cfg.serve;
    const sign = this.serveLayout.serverXSign;
    const x = clamp(p.x * sign, zoneInner, zoneOuter) * sign;
    if (x !== p.x) p.vx = 0;
    p.x = x;
  }

  handleSwing(p, side, swing) {
    const power = swing.charged ? p.charge : swing.power || 0;
    const resolved = { ...swing, power };
    p.queuedSwing = null;
    if (this.phase === 'serve' && side === this.score.server) {
      this.phase = 'toss';
      this.tossTime = 0;
      Object.assign(this.ball, { vx: 0, vy: this.cfg.serve.tossSpeed, vz: 0, y: this.cfg.serve.tossHeight });
      this.emit({ type: 'toss', side });
      return;
    }
    const serving = this.phase === 'toss' && side === this.score.server;
    p.swingTime = 0;
    p.swingType = serving ? 'serve' : swing.type;
    p.swingCount++;
    p.cooldown = this.cfg.player.swingRecovery;
    p.charge = 0;
    p.bufferedSwing = null;
    if (serving) return this.hitServe(p, side, resolved);
    if (this.phase === 'rally') return this.hitRally(p, side, resolved);
  }

  hitServe(p, side, swing) {
    const V = this.cfgFor(side).serve;
    const offset = this.tossTime - (swing.lead || 0) - tossApexTime(this.cfg);
    if (Math.abs(offset) > V.hitWindow) {
      this.emitRating(side, 'miss');
      return;
    }
    const window = V.perfectWindow * (1 - 0.5 * swing.power);
    const rating = Math.abs(offset) <= window ? 'perfect' : offset < 0 ? 'early' : 'late';
    const shot = computeServe(p, this.ball, { ...swing, dx: swing.dx || p.aimX }, rating, this.serveLayout.boxSign, this.cfgFor(side), this.rng, swing.aim);
    this.launch(shot, side, true, swing.type);
    this.emitHit(p, side, swing, rating);
  }

  hitRally(p, side, swing, buffered = false) {
    const cfg = this.cfgFor(side);
    const contact = contactInfo(p, this.ball);
    const incoming = this.rally.lastHitter !== side;
    const ballIsMine = incoming && Math.sign(this.ball.z) === sideDir(side);
    const legal = ballIsMine && !(this.rally.isServe && this.rally.bounces === 0);
    if (!buffered) p.bufferTime = cfg.player.swingBuffer ?? 0;
    // A swing ahead of the ball holds off until the ball is alongside, so it meets it cleanly.
    // Its timing is judged from the tap, and the swing animation waits with it.
    if (incoming && contact.tca > 0 && p.bufferTime > 0) {
      p.bufferedSwing = buffered ? swing : { ...swing, timing: rateTiming(contact.tca, swing.power, cfg, swing.lead) };
      p.swingTime = 99;
      return;
    }
    let rating = legal ? rateContact(contact, swing.power, cfg, swing.lead) : 'miss';
    if (rating !== 'miss' && swing.timing) rating = swing.timing;
    if (legal && rating === 'miss' && canDive(contact, cfg)) {
      rating = 'dive';
      startDive(p, contact, cfg);
    }
    if (rating === 'miss') {
      p.bufferedSwing = null;
      p.swingTime = 0;
      if (ballIsMine && contact.dist < 5) this.emitRating(side, 'miss');
      return;
    }
    p.bufferedSwing = null;
    p.swingTime = 0;
    const dropped = swing.type === 'slice' && p.aimBack >= cfg.shots.dropStick;
    // The stick aims the shot as it is struck; a swipe's own direction comes first.
    const dx = swing.dx || p.aimX;
    const drive = swing.type === 'flat' || swing.type === 'topspin';
    const painted = drive && rating === 'perfect' && canPaint(dx, swing.power, this.players[1 - side], cfg);
    const type = rating !== 'dive' && isSmash(p, contact, cfg) ? 'smash' : painted ? 'paint' : dropped ? 'drop' : swing.type;
    const stroke = { ...swing, type, dx: type === 'paint' ? Math.sign(dx) : dx };
    p.swingType = type;
    const shot = computeShot(p, this.ball, stroke, contact, rating, cfg, this.rng, swing.aim);
    this.launch(shot, side, false, type);
    this.emitHit(p, side, stroke, rating);
  }

  launch(shot, side, isServe, shotType = 'flat') {
    Object.assign(this.ball, { vx: shot.vx, vy: shot.vy, vz: shot.vz, spin: shot.spin, curve: shot.curve });
    this.phase = 'rally';
    this.rally.lastHitter = side;
    this.rally.bounces = 0;
    this.rally.isServe = isServe;
    this.rally.shots++;
    this.rally.hitId++;
    this.rally.hitTime = this.time;
    this.rally.shotType = shotType;
    if (shotType === 'float') this.stats.sitters++;
    if (shotType === 'smash') this.stats.smashes++;
  }

  emitHit(p, side, swing, rating) {
    p.hitCount++;
    this.stats.ratings[rating] = (this.stats.ratings[rating] || 0) + 1;
    if (rating === 'perfect') this.stats.perfects[side]++;
    const smash = swing.type === 'smash';
    if (side === 0 && !this.autoplay && (smash || rating === 'perfect')) {
      this.slowmo = smash ? this.cfg.smash.slowmoDuration : this.cfg.timing.slowmoDuration;
    }
    this.emit({ type: 'hit', side, rating, shot: swing.type, power: swing.power, x: this.ball.x, y: this.ball.y, z: this.ball.z });
    this.emitRating(side, rating === 'perfect' && (smash || swing.type === 'paint') ? swing.type : rating);
  }

  emitRating(side, rating) {
    this.emit({ type: 'rating', side, rating });
  }

  updateBall(dt) {
    if (this.phase === 'serve') {
      this.holdBallForServe();
      return;
    }
    const event = stepBall(this.ball, dt, this.cfg.ball, this.cfg.court);
    if (this.phase === 'toss') {
      this.tossTime += dt;
      if (this.ball.vy < 0 && this.ball.y < this.cfg.serve.minTossHeight) {
        this.phase = 'serve';
        this.holdBallForServe();
      }
      return;
    }
    // A ball that bounced in and is now rolling will never bounce again: treat it as the second bounce.
    const rolling = this.ball.vy === 0 && this.ball.y <= this.cfg.ball.radius;
    if (this.phase === 'rally' && this.rally.bounces >= 1 && rolling) return this.endPoint(this.rally.lastHitter, 'winner');
    if (!event) return;
    this.emit({ ...event, phase: this.phase });
    if (this.phase !== 'rally') return;
    if (event.type === 'net') return this.rally.isServe ? this.fault('net') : this.endPoint(1 - this.rally.lastHitter, 'net');
    this.handleBounce(event);
  }

  handleBounce(event) {
    const { court, ball } = this.cfg;
    const hitter = this.rally.lastHitter;
    const receiver = 1 - hitter;
    if (this.rally.bounces === 0) {
      const inside = this.rally.isServe
        ? isInServiceBox(event.x, event.z, receiver, this.serveLayout.boxSign, court, ball.radius)
        : isInCourt(event.x, event.z, receiver, court, ball.radius);
      if (!inside) {
        this.emit({ type: 'call', text: 'Out' });
        return this.rally.isServe ? this.fault('out') : this.endPoint(receiver, 'out');
      }
      this.rally.bounces = 1;
      if (this.rally.shotType === 'paint') {
        if (hitter === 0 && !this.autoplay) this.slowmo = this.cfg.paint.slowmoDuration;
        this.emit({ type: 'painted', side: hitter, x: event.x, z: event.z });
      }
      return;
    }
    const ace = this.rally.isServe && hitter === this.score.server;
    this.endPoint(hitter, ace ? 'ace' : 'winner');
  }

  fault(reason) {
    this.faults++;
    if (this.faults >= 2) {
      this.stats.doubleFaults++;
      return this.endPoint(1 - this.score.server, 'double-fault');
    }
    this.stats.faults++;
    this.emit({ type: 'fault', reason });
    this.phase = 'faultPause';
    this.phaseTimer = this.cfg.match.faultPause;
  }

  endPoint(winner, reason) {
    const before = this.score;
    this.score = awardPoint(this.score, winner);
    const s = this.stats;
    s.points++;
    s.pointsWon[winner]++;
    s.rallyShots += this.rally.shots;
    if (reason === 'ace') s.aces++;
    if (reason === 'net') s.netFaults++;
    if (reason === 'out') s.outs++;
    const smashWinner = this.rally.shotType === 'smash' && winner === this.rally.lastHitter;
    if (smashWinner) s.smashWinners++;
    const paintWinner = this.rally.shotType === 'paint' && winner === this.rally.lastHitter;
    if (paintWinner) s.paintWinners++;
    s.log.push({ winner, reason, shots: this.rally.shots, server: before.server });
    this.players[winner].pose = 'celebrate';
    this.players[1 - winner].pose = 'sad';
    this.players.forEach((p) => { p.poseTime = 0; });
    this.emit({ type: 'point', winner, reason, smash: smashWinner, paint: paintWinner, gameWon: this.score.games[winner] !== before.games[winner] });
    this.phase = 'pointOver';
    this.phaseTimer = this.cfg.match.pointPause;
  }

  updatePhaseTimers(dt) {
    if (this.phase !== 'pointOver' && this.phase !== 'faultPause') return;
    this.phaseTimer -= dt;
    if (this.phaseTimer > 0) return;
    if (this.phase === 'faultPause') return this.setupPoint(false);
    if (this.score.winner !== null) {
      this.phase = 'matchOver';
      this.emit({ type: 'match', winner: this.score.winner });
      return;
    }
    this.setupPoint(true);
  }

  forcePoint(winner) {
    // Finish a point that is already over before awarding the forced one.
    if (this.phase === 'pointOver') {
      this.phaseTimer = 0;
      this.updatePhaseTimers(0);
    }
    if (!this.inMatch) return;
    this.endPoint(winner, 'forced');
    this.phaseTimer = 0;
    this.updatePhaseTimers(0);
  }

  setInput(partial) {
    const { swing, ...rest } = partial;
    Object.assign(this.input, rest);
    if (swing) this.swingQueue.push(typeof swing === 'string' ? { type: swing } : swing);
  }

  pause() {
    if (this.inMatch) this.paused = true;
  }

  // Taps made while paused are dropped.
  resume() {
    this.swingQueue.length = 0;
    this.paused = false;
  }

  emit(event) {
    this.events.push(event);
    if (this.events.length > 200) this.events.shift();
  }

  drainEvents() {
    const drained = this.events;
    this.events = [];
    return drained;
  }

  getState() {
    const round = (v) => Math.round(v * 1000) / 1000;
    return {
      phase: this.phase,
      paused: this.paused,
      difficulty: this.difficulty,
      time: round(this.time),
      score: { ...this.score, points: [...this.score.points], games: [...this.score.games] },
      ball: {
        x: round(this.ball.x), y: round(this.ball.y), z: round(this.ball.z),
        vx: round(this.ball.vx), vy: round(this.ball.vy), vz: round(this.ball.vz),
      },
      tossTime: round(this.tossTime || 0),
      players: this.players.map((p) => ({
        x: round(p.x), z: round(p.z), charge: round(p.charge), swingCount: p.swingCount, hitCount: p.hitCount, pose: p.pose,
      })),
      rally: { ...this.rally },
      faults: this.faults,
      stats: { ...this.stats, log: undefined },
    };
  }
}

export function createStats() {
  return {
    points: 0, pointsWon: [0, 0], perfects: [0, 0], rallyShots: 0, aces: 0, faults: 0, doubleFaults: 0, netFaults: 0, outs: 0,
    sitters: 0, smashes: 0, smashWinners: 0, paintWinners: 0, ratings: {}, log: [],
  };
}

// Adds two stats objects field by field (used to combine simulation runs).
export function mergeStats(a, b) {
  const merged = createStats();
  for (const key of Object.keys(merged)) {
    if (typeof merged[key] === 'number') merged[key] = a[key] + b[key];
  }
  merged.pointsWon = [a.pointsWon[0] + b.pointsWon[0], a.pointsWon[1] + b.pointsWon[1]];
  merged.perfects = [a.perfects[0] + b.perfects[0], a.perfects[1] + b.perfects[1]];
  for (const ratings of [a.ratings, b.ratings]) {
    for (const [rating, count] of Object.entries(ratings)) merged.ratings[rating] = (merged.ratings[rating] || 0) + count;
  }
  merged.log = [...a.log, ...b.log];
  return merged;
}
