// On-court aids: landing ring, hitting-spot marker and reach ring for reading the AI's shots, and the player's aim marker.
// A floater shows both on every difficulty, in the smash colour, with the spot at smash height.
// A high-bouncing topspin shot gets a bigger landing ring and a hitting spot, in the kicker colour.
import * as THREE from 'three';
import { predictBallPath } from '../physics.js';
import { aimTarget, canPaint } from '../player.js';
import { sideDir } from '../court.js';

const FADE_IN = 0.15;
const COLORS = { landing: '#ff7a4d', contact: '#d4f03c', sitter: '#ff4fa3', kicker: '#ffd23c', reach: '#ffffff', inReach: '#7dff6a', aim: '#ffffff', paint: '#ffc933' };
// Height (m) the smash spot marks: comfortably above smash height, on the way down.
const SMASH_SPOT_HEIGHT = 2.2;

function flatMesh(geometry, color, scene) {
  const material = new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false });
  const mesh = new THREE.Mesh(geometry.rotateX(-Math.PI / 2), material);
  mesh.renderOrder = 2;
  mesh.visible = false;
  scene.add(mesh);
  return mesh;
}

export class ShotAids {
  constructor(scene, cfg) {
    this.cfg = cfg;
    this.landing = flatMesh(new THREE.RingGeometry(0.22, 0.34, 28), COLORS.landing, scene);
    this.contact = flatMesh(new THREE.CircleGeometry(0.32, 24), COLORS.contact, scene);
    const reach = cfg.player.human.reach;
    this.reach = flatMesh(new THREE.RingGeometry(reach - 0.07, reach, 56), COLORS.reach, scene);
    this.aim = flatMesh(new THREE.RingGeometry(0.42, 0.6, 4), COLORS.aim, scene);
    this.sitter = false;
    this.kicker = false;
    this.predictedHitId = -1;
    this.path = { landing: null, contact: null };
    this.age = 0;
  }

  update(game, dt) {
    const assist = this.cfg.assist[game.difficulty];
    const rally = game.rally;
    const aiShotIncoming = game.phase === 'rally' && rally.lastHitter === 1;

    if (aiShotIncoming && rally.hitId !== this.predictedHitId) {
      this.predictedHitId = rally.hitId;
      this.sitter = rally.shotType === 'float';
      this.kicker = rally.shotType === 'topspin' && assist.landing;
      // A smash is taken coming down; anything else is easiest as it comes up off the bounce.
      this.path = this.sitter
        ? predictBallPath(game.ball, this.cfg, SMASH_SPOT_HEIGHT)
        : predictBallPath(game.ball, this.cfg, this.cfg.assist.contactHeight, { rising: true });
      this.age = 0;
      this.landing.material.color.set(this.sitter ? COLORS.sitter : this.kicker ? COLORS.kicker : COLORS.landing);
      this.contact.material.color.set(this.sitter ? COLORS.sitter : this.kicker ? COLORS.kicker : COLORS.contact);
      this.landing.scale.setScalar(this.kicker ? 1.6 : 1);
    }
    this.age += dt;
    const fade = Math.min(1, this.age / FADE_IN);
    const { landing, contact } = this.path;

    this.landing.visible = (assist.landing || this.sitter) && aiShotIncoming && rally.bounces === 0 && !!landing;
    if (this.landing.visible) {
      this.landing.position.set(landing.x, 0.025, landing.z);
      this.landing.material.opacity = fade * (0.75 + 0.2 * Math.sin(this.age * 10));
    }

    const highBall = this.sitter || this.kicker;
    this.contact.visible = (assist.contact || highBall) && aiShotIncoming && !!contact;
    if (this.contact.visible) {
      this.contact.position.set(contact.x, 0.022, contact.z);
      this.contact.material.opacity = fade * (highBall ? 0.6 + 0.25 * Math.sin(this.age * 10) : 0.4);
    }

    // Where the stick is aiming the next shot, on every difficulty.
    this.aim.visible = aiShotIncoming && !game.controllers[0];
    if (this.aim.visible) {
      const player = game.players[0];
      // Turns gold on the sideline when a perfect release would paint it.
      const power = player.bufferedSwing?.power ?? player.charge;
      const paint = canPaint(player.aimX, power, game.players[1], this.cfg);
      const target = paint
        ? aimTarget(player, Math.sign(player.aimX), this.cfg.shots.paint, this.cfg)
        : aimTarget(player, player.aimX, this.cfg.shots.flat, this.cfg);
      this.aim.material.color.set(paint ? COLORS.paint : COLORS.aim);
      this.aim.position.set(target.x, 0.024, sideDir(1) * target.depth);
      this.aim.material.opacity = fade * 0.7;
    }

    // Turns green once the ball's hitting spot is inside the player's reach.
    const spot = contact || landing;
    this.reach.visible = assist.reach && aiShotIncoming && !!spot;
    if (this.reach.visible) {
      const player = game.players[0];
      const inReach = Math.hypot(spot.x - player.x, spot.z - player.z) <= this.cfg.player.human.reach;
      this.reach.position.set(player.x, 0.02, player.z);
      this.reach.material.color.set(inReach ? COLORS.inReach : COLORS.reach);
      this.reach.material.opacity = fade * (inReach ? 0.7 : 0.3);
    }
  }
}
