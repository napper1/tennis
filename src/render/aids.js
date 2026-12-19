// On-court aids for reading the AI's shots: landing ring and hitting-spot marker.
import * as THREE from 'three';
import { predictBallPath } from '../physics.js';

const FADE_IN = 0.15;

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
    this.landing = flatMesh(new THREE.RingGeometry(0.22, 0.34, 28), '#ff7a4d', scene);
    this.contact = flatMesh(new THREE.CircleGeometry(0.32, 24), '#d4f03c', scene);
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
      this.path = predictBallPath(game.ball, this.cfg, this.cfg.assist.contactHeight);
      this.age = 0;
    }
    this.age += dt;
    const fade = Math.min(1, this.age / FADE_IN);
    const { landing, contact } = this.path;

    this.landing.visible = assist.landing && aiShotIncoming && rally.bounces === 0 && !!landing;
    if (this.landing.visible) {
      this.landing.position.set(landing.x, 0.025, landing.z);
      this.landing.material.opacity = fade * (0.75 + 0.2 * Math.sin(this.age * 10));
    }

    this.contact.visible = assist.contact && aiShotIncoming && !!contact;
    if (this.contact.visible) {
      this.contact.position.set(contact.x, 0.022, contact.z);
      this.contact.material.opacity = fade * 0.4;
    }
  }
}
