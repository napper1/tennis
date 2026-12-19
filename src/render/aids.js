// On-court aids for reading the AI's shots: landing ring, hitting-spot marker and a drop line under the ball.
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
    this.dropLine = new THREE.Mesh(
      new THREE.BoxGeometry(0.03, 1, 0.03).translate(0, 0.5, 0),
      new THREE.MeshBasicMaterial({ color: '#10161c', transparent: true, opacity: 0.45, depthWrite: false }),
    );
    this.dropLine.visible = false;
    scene.add(this.dropLine);
    this.predictedHitId = -1;
    this.path = { landing: null, contact: null };
    this.age = 0;
  }

  update(game, bx, by, bz, dt) {
    const assist = this.cfg.assist[game.difficulty];
    const rally = game.rally;
    const inRally = game.phase === 'rally';
    const aiShotIncoming = inRally && rally.lastHitter === 1;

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

    this.dropLine.visible = assist.dropLine && inRally && by > 0.3;
    if (this.dropLine.visible) {
      this.dropLine.position.set(bx, 0, bz);
      this.dropLine.scale.y = by;
    }
  }
}
