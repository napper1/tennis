// Cheap effects: blob shadows (one instanced mesh), hit particles, charge ring, bounce marker.
import * as THREE from 'three';

export const MARKER_LIFE = 0.8;

function radialTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(0,0,0,0.55)');
  g.addColorStop(0.6, 'rgba(0,0,0,0.3)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

export class Shadows {
  constructor(scene, count) {
    const geometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const material = new THREE.MeshBasicMaterial({ map: radialTexture(), transparent: true, depthWrite: false });
    this.mesh = new THREE.InstancedMesh(geometry, material, count);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this.matrix = new THREE.Matrix4();
    scene.add(this.mesh);
  }

  set(index, x, z, size) {
    this.matrix.makeScale(size, 1, size).setPosition(x, 0.015, z);
    this.mesh.setMatrixAt(index, this.matrix);
  }

  // Uploads all matrices set this frame in one go.
  commit() {
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

// A solid, crisp-edged disc under the ball so its landing spot is easy to read at any height.
export class BallShadow {
  constructor(scene, ballRadius) {
    this.baseSize = ballRadius * 3.5;
    const geometry = new THREE.CircleGeometry(0.5, 24).rotateX(-Math.PI / 2);
    this.material = new THREE.MeshBasicMaterial({ color: 0x10161c, transparent: true, depthWrite: false });
    this.mesh = new THREE.Mesh(geometry, this.material);
    this.mesh.renderOrder = 2;
    scene.add(this.mesh);
  }

  // Shrinks and fades a little with height but never disappears.
  set(x, height, z, visible, scale = 1) {
    this.mesh.visible = visible;
    const lift = Math.min(1, height / 6);
    const size = this.baseSize * scale * (1 - 0.4 * lift);
    // Stretched along z so it still reads as a round blob from the low camera.
    this.mesh.scale.set(size, 1, size * 1.5);
    this.mesh.position.set(x, 0.02, z);
    this.material.opacity = 0.85 - 0.3 * lift;
  }
}

export class Particles {
  constructor(scene, max = 80) {
    this.max = max;
    this.positions = new Float32Array(max * 3);
    this.colors = new Float32Array(max * 3);
    this.velocities = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    this.points = new THREE.Points(geometry, new THREE.PointsMaterial({ size: 0.16, vertexColors: true, transparent: true, depthWrite: false }));
    this.points.frustumCulled = false;
    this.next = 0;
    this.alive = 0;
    this.color = new THREE.Color();
    this.positions.fill(-100);
    scene.add(this.points);
  }

  burst(x, y, z, count, color, speed) {
    const c = this.color.set(color);
    for (let n = 0; n < count; n++) {
      const i = this.next;
      const j = i * 3;
      this.next = (this.next + 1) % this.max;
      this.positions[j] = x;
      this.positions[j + 1] = y;
      this.positions[j + 2] = z;
      const a = Math.random() * Math.PI * 2;
      const up = Math.random();
      const outward = speed * (1 - up * 0.5);
      this.velocities[j] = Math.cos(a) * outward;
      this.velocities[j + 1] = up * speed;
      this.velocities[j + 2] = Math.sin(a) * outward;
      c.toArray(this.colors, j);
      this.life[i] = 0.45 + Math.random() * 0.2;
    }
    this.alive = this.max;
    this.points.geometry.attributes.color.needsUpdate = true;
  }

  update(dt) {
    if (this.alive === 0) return;
    let alive = 0;
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) continue;
      alive++;
      this.life[i] -= dt;
      const j = i * 3;
      this.velocities[j + 1] -= 9 * dt;
      this.positions[j] += this.velocities[j] * dt;
      this.positions[j + 1] += this.velocities[j + 1] * dt;
      this.positions[j + 2] += this.velocities[j + 2] * dt;
      if (this.life[i] <= 0) this.positions[j + 1] = -100;
    }
    this.alive = alive;
    this.points.geometry.attributes.position.needsUpdate = true;
  }
}

// Ground ring that fills clockwise while charging.
export function createChargeRing(scene) {
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { progress: { value: 0 }, full: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `
      varying vec2 vUv; uniform float progress; uniform float full;
      void main(){
        vec2 p = vUv - 0.5; float r = length(p) * 2.0;
        if (r < 0.78 || r > 1.0) discard;
        float a = atan(p.x, p.y) / 6.28318 + 0.5;
        vec3 base = vec3(0.08, 0.16, 0.29);
        vec3 fill = mix(vec3(1.0, 0.95, 0.85), vec3(0.83, 0.94, 0.24), full);
        gl_FragColor = a <= progress ? vec4(fill, 0.95) : vec4(base, 0.45);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.6).rotateX(-Math.PI / 2), material);
  mesh.renderOrder = 2;
  mesh.visible = false;
  scene.add(mesh);
  return mesh;
}

export function createBounceMarker(scene) {
  const mesh = new THREE.Mesh(
    new THREE.RingGeometry(0.12, 0.2, 16).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: '#fbf6ea', transparent: true, depthWrite: false }),
  );
  mesh.position.y = 0.02;
  mesh.userData.life = 0;
  mesh.visible = false;
  scene.add(mesh);
  return mesh;
}
