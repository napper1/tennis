// Ties the renderer, scene and entity visuals to the game state.
import * as THREE from 'three';
import { buildEnvironment } from './scene.js';
import { createCamera, resizeCamera, updateCamera, createTracker, trackedPoints } from './camera.js';
import { createCharacter, animateCharacter, startLunge, heldBallPosition } from './characters.js';
import { createLineJudge, callOut, animateLineJudge, buildPresenter } from './cast.js';
import { BallShadow, HitFlash, Particles, createChargeRing, createBounceMarker, MARKER_LIFE } from './effects.js';
import { ShotAids } from './aids.js';
import { PowerTrail } from './trail.js';
import { toon, outline } from './toon.js';
import { sideDir } from '../court.js';
import { contactInfo } from '../player.js';

const { lerp } = THREE.MathUtils;
// How long before the ball arrives (s) a player draws the racket back.
const PREPARE_TIME = 0.45;
// Base look for each side: near, far.
const CHARACTER_KEYS = ['zip', 'bolt'];
// Camera shake amplitude (m) at the start of a smash's shake.
const SHAKE_SIZE = 0.6;
const PAINT_COLOR = '#ffc933';

export class View {
  constructor(canvas, cfg) {
    this.cfg = cfg;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.scene = new THREE.Scene();
    this.camera = createCamera();
    this.tracker = createTracker();
    buildEnvironment(this.scene, cfg.court);

    this.characters = [];
    this.setLook(0, null);
    this.setLook(1, null);
    this.lineJudge = createLineJudge(cfg.court);
    this.scene.add(this.lineJudge.root);
    this.presenter = buildPresenter();
    this.presenter.position.set(2.6, 0, 3);
    this.scene.add(this.presenter);
    this.ball = outline(new THREE.Mesh(
      new THREE.IcosahedronGeometry(cfg.ball.visualRadius, 2),
      toon({ color: '#e4ff3a', emissive: '#4a5500' }),
    ), 0.03);
    this.scene.add(this.ball);
    this.ballShadow = new BallShadow(this.scene, cfg.ball.visualRadius);
    // Lifts the oversized drawn ball so it sits on the court instead of sinking into it.
    this.ballLift = cfg.ball.visualRadius - cfg.ball.radius;
    this.particles = new Particles(this.scene);
    this.flash = new HitFlash(this.scene);
    this.chargeRing = createChargeRing(this.scene);
    this.marker = createBounceMarker(this.scene);
    this.aids = new ShotAids(this.scene, cfg);
    this.trail = new PowerTrail(this.scene, cfg.ball.visualRadius);
    this.time = 0;
    this.shake = 0;
    this.tmp = new THREE.Vector3();
    this.animContext = {};
    this.resize();
  }

  resize() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    this.renderer.setSize(width, height, false);
    resizeCamera(this.camera, width, height);
  }

  handleEvents(events, game) {
    for (const e of events) {
      if (e.type === 'hit') {
        const perfect = e.rating === 'perfect';
        if (e.shot === 'smash') {
          this.particles.burst(e.x, e.y, e.z, 40, '#ff4fa3', 6);
          this.flash.pop(e.x, e.y, e.z, 3, '#ff4fa3');
          this.shake = this.cfg.smash.shake;
        } else if (e.shot === 'paint') {
          this.particles.burst(e.x, e.y, e.z, 34, PAINT_COLOR, 5);
          this.flash.pop(e.x, e.y, e.z, 2.8, PAINT_COLOR);
        } else {
          this.particles.burst(e.x, e.y, e.z, perfect ? 26 : 7, perfect ? '#d4f03c' : '#fbf6ea', perfect ? 4.5 : 2.5);
          this.flash.pop(e.x, e.y, e.z, perfect ? 2.2 : 1.3, perfect ? '#d4f03c' : '#fbf6ea');
        }
        this.trail.onHit(e);
        // A dive moves the player for real, so it needs no drawn step.
        if (e.rating !== 'dive') startLunge(this.characters[e.side], game.players[e.side], e.x, e.z);
      } else if (e.type === 'painted') {
        // Chalk flies up off the line.
        this.particles.burst(e.x, 0.05, e.z, 45, '#ffffff', 4.5);
        this.flash.pop(e.x, 0.3, e.z, 2.6, PAINT_COLOR);
        this.shake = this.cfg.smash.shake;
      } else if (e.type === 'call') {
        callOut(this.lineJudge);
      } else if (e.type === 'bounce' && e.phase === 'rally') {
        this.trail.onBounce();
        this.particles.burst(e.x, 0.05, e.z, 6, '#d9f1f4', 1.6);
        this.marker.position.set(e.x, 0.02, e.z);
        this.marker.userData.life = MARKER_LIFE;
        this.marker.visible = true;
      }
    }
  }

  // Rebuilds one side's character with look overrides (gear or an opponent's outfit); null restores the default.
  setLook(side, overrides) {
    const old = this.characters[side];
    if (old) {
      this.scene.remove(old.root);
      old.root.traverse((object) => object.geometry?.dispose());
    }
    this.characters[side] = createCharacter(CHARACTER_KEYS[side], overrides);
    this.scene.add(this.characters[side].root);
  }

  render(game, alpha, dt) {
    this.time += dt;
    const b = game.ball;
    const pb = game.prevBall;
    const bx = lerp(pb.x, b.x, alpha);
    const by = lerp(pb.y, b.y, alpha) + this.ballLift;
    const bz = lerp(pb.z, b.z, alpha);
    this.ball.position.set(bx, by, bz);
    this.ball.visible = game.phase !== 'idle';
    // The held ball needs no shadow, and the toss lands on the server, so it gets a small one.
    const tossed = game.phase === 'toss';
    this.ballShadow.set(bx, by, bz, game.phase !== 'idle' && game.phase !== 'serve', tossed ? 0.45 : 1);
    this.aids.update(game, dt);
    this.trail.update(game, bx, by, bz, dt);

    const ctx = this.animContext;
    Object.assign(ctx, { ballX: bx, phase: game.phase, time: this.time, dt: game.paused ? 0 : dt });
    for (let side = 0; side < 2; side++) {
      const player = game.players[side];
      const prev = game.prevPlayers[side];
      ctx.x = lerp(prev.x, player.x, alpha);
      ctx.z = lerp(prev.z, player.z, alpha);
      ctx.facing = -sideDir(side);
      ctx.serving = game.isServing(side);
      ctx.diveRecovery = game.cfgFor(side).player.diveRecovery;
      const timeToBall = contactInfo(player, game.ball).tca;
      ctx.preparing = game.phase === 'rally' && game.rally.lastHitter !== side && timeToBall > 0 && timeToBall < PREPARE_TIME;
      animateCharacter(this.characters[side], player, ctx);
    }

    if (game.phase === 'serve') heldBallPosition(this.characters[game.score.server], this.ball.position);
    animateLineJudge(this.lineJudge, ctx.dt);
    this.presenter.visible = game.phase === 'matchOver';

    const human = game.players[0];
    const ring = this.chargeRing;
    ring.visible = human.charging || human.charge > 0.02;
    ring.position.set(this.characters[0].root.position.x, 0.03, this.characters[0].root.position.z);
    ring.material.uniforms.progress.value = human.charge;
    ring.material.uniforms.full.value = human.charge >= 1 ? 1 : 0;

    if (this.marker.userData.life > 0) {
      this.marker.userData.life -= dt;
      this.marker.material.opacity = Math.max(0, this.marker.userData.life / MARKER_LIFE);
      this.marker.visible = this.marker.userData.life > 0;
    }
    this.particles.update(dt);
    this.flash.update(dt);
    const tracked = game.phase === 'idle' || game.phase === 'matchOver' ? null : trackedPoints(this.tracker, game, dt);
    // The scoreboard is hidden during a point, so the camera can move in.
    updateCamera(this.camera, tracked, dt, game.phase === 'toss' || game.phase === 'rally');
    this.shakeCamera(dt);
    this.renderer.render(this.scene, this.camera);
  }

  // Jolts the camera off its framing, fading out; the next frame's framing puts it back.
  shakeCamera(dt) {
    if (this.shake <= 0) return;
    const size = SHAKE_SIZE * (this.shake / this.cfg.smash.shake) ** 2;
    this.shake -= dt;
    this.camera.position.x += (Math.random() - 0.5) * size;
    this.camera.position.y += (Math.random() - 0.5) * size;
    this.camera.updateMatrixWorld();
  }

  // Screen position (CSS px) of a world point, for DOM pop-ups.
  project(x, y, z) {
    this.tmp.set(x, y, z).project(this.camera);
    return { x: (this.tmp.x + 1) * 0.5 * window.innerWidth, y: (1 - this.tmp.y) * 0.5 * window.innerHeight };
  }

  stats() {
    const info = this.renderer.info.render;
    return { drawCalls: info.calls, triangles: info.triangles };
  }
}
