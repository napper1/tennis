// A comet trail behind the ball that shows the last shot's power: longer and thicker the faster it was hit.
import * as THREE from 'three';

// Long, because the camera looks along most shots and foreshortens the trail.
const MAX_SEGMENTS = 90;
const SPACING = 0.08;
const MAX_LENGTH = 7;
const HISTORY = 60;
// Launch speeds (m/s) that map to no trail and to a full trail.
const WEAK_SPEED = 13;
const STRONG_SPEED = 28;
const FADE_AFTER_BOUNCE = 0.5;
const COLORS = { flat: '#fbf6ea', topspin: '#ff9f43', slice: '#5ec8ff', drop: '#5ec8ff', power: '#ff4fa3', paint: '#ffc933' };

export class PowerTrail {
  constructor(scene, ballRadius) {
    this.radius = ballRadius * 0.85;
    this.material = new THREE.MeshBasicMaterial({ color: COLORS.flat });
    this.mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), this.material, MAX_SEGMENTS);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    scene.add(this.mesh);
    this.matrix = new THREE.Matrix4();
    this.points = [];
    this.strength = 0;
    this.lastHitId = -1;
    this.bounceAge = null;
    this.pendingShot = null;
  }

  // Called from the hit event: remembers the shot so the next frame can read its launch speed.
  onHit(event) {
    this.pendingShot = event;
  }

  onBounce() {
    this.bounceAge ??= 0;
  }

  update(game, bx, by, bz, dt) {
    if (game.phase !== 'rally') {
      this.mesh.count = 0;
      this.points.length = 0;
      return;
    }
    if (game.rally.hitId !== this.lastHitId) this.startShot(game);
    if (this.bounceAge !== null) this.bounceAge += dt;

    this.points.unshift({ x: bx, y: by, z: bz });
    if (this.points.length > HISTORY) this.points.pop();

    const fade = this.bounceAge === null ? 1 : Math.max(0, 1 - this.bounceAge / FADE_AFTER_BOUNCE);
    this.layOut(this.strength * fade);
  }

  startShot(game) {
    this.lastHitId = game.rally.hitId;
    const shot = this.pendingShot ?? {};
    const { vx, vz } = game.ball;
    const speed = Math.hypot(vx, vz);
    this.strength = THREE.MathUtils.clamp((speed - WEAK_SPEED) / (STRONG_SPEED - WEAK_SPEED), 0, 1);
    const powerShot = shot.shot !== 'paint' && (shot.power >= 0.8 || (shot.rating === 'perfect' && this.strength > 0.6));
    this.material.color.set(powerShot ? COLORS.power : COLORS[shot.shot] ?? COLORS.flat);
    this.points.length = 0;
    this.bounceAge = null;
    this.pendingShot = null;
  }

  // Places spheres at even spacing back along the ball's recent path, tapering to a point.
  layOut(strength) {
    const length = MAX_LENGTH * strength;
    const count = Math.min(MAX_SEGMENTS, Math.floor(length / SPACING));
    let placed = 0;
    let travelled = 0;
    for (let i = 1; i < this.points.length && placed < count; i++) {
      const a = this.points[i - 1];
      const b = this.points[i];
      const segment = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
      if (segment === 0) continue;
      while (placed < count && (placed + 1) * SPACING <= travelled + segment) {
        const t = ((placed + 1) * SPACING - travelled) / segment;
        const size = this.radius * (0.7 + 0.8 * strength) * (1 - placed / count);
        this.matrix.makeScale(size, size, size).setPosition(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t);
        this.mesh.setMatrixAt(placed, this.matrix);
        placed++;
      }
      travelled += segment;
    }
    this.mesh.count = placed;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
