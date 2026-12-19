// On-court aids for reading the AI's shots: landing ring and hitting-spot marker.
// A floater shows both on every difficulty, in the smash colour, with the spot at smash height.
import * as THREE from 'three';
import { predictBallPath } from '../physics.js';

const FADE_IN = 0.15;
const COLORS = { landing: '#ff7a4d', contact: '#d4f03c', sitter: '#ff4fa3' };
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
    this.sitter = false;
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
      this.path = predictBallPath(game.ball, this.cfg, this.sitter ? SMASH_SPOT_HEIGHT : this.cfg.assist.contactHeight);
      this.age = 0;
      this.landing.material.color.set(this.sitter ? COLORS.sitter : COLORS.landing);
      this.contact.material.color.set(this.sitter ? COLORS.sitter : COLORS.contact);
    }
    this.age += dt;
    const fade = Math.min(1, this.age / FADE_IN);
    const { landing, contact } = this.path;

    this.landing.visible = (assist.landing || this.sitter) && aiShotIncoming && rally.bounces === 0 && !!landing;
    if (this.landing.visible) {
      this.landing.position.set(landing.x, 0.025, landing.z);
      this.landing.material.opacity = fade * (0.75 + 0.2 * Math.sin(this.age * 10));
    }

    this.contact.visible = (assist.contact || this.sitter) && aiShotIncoming && !!contact;
    if (this.contact.visible) {
      this.contact.position.set(contact.x, 0.022, contact.z);
      this.contact.material.opacity = fade * (this.sitter ? 0.6 + 0.25 * Math.sin(this.age * 10) : 0.4);
    }
  }
}
