// Static scene: sky, ground, court, net and stands. Merged where possible to keep draw calls low.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createRng } from '../rng.js';

const COLORS = {
  court: '#3b7fc4',
  apron: '#2a9d72',
  line: '#fbf6ea',
  grass: '#3a8f5c',
  stand: '#1d3461',
  standTop: '#294a85',
};

const TEX_PX_PER_M = 48;
const AREA = { w: 21, l: 40 };

export function buildEnvironment(scene, courtCfg) {
  scene.background = skyTexture();
  scene.fog = new THREE.Fog('#a9d4f5', 60, 120);

  scene.add(new THREE.HemisphereLight('#dff0ff', '#3d6b4a', 2.2));
  const sun = new THREE.DirectionalLight('#fff0d6', 2.2);
  sun.position.set(6, 14, 9);
  scene.add(sun);

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(140, 140), new THREE.MeshLambertMaterial({ color: COLORS.grass }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.02;
  scene.add(ground);

  const court = new THREE.Mesh(
    new THREE.PlaneGeometry(AREA.w, AREA.l),
    new THREE.MeshLambertMaterial({ map: courtTexture(courtCfg) }),
  );
  court.rotation.x = -Math.PI / 2;
  scene.add(court);

  scene.add(buildNet(courtCfg));
  scene.add(buildNetFrame(courtCfg));
  scene.add(buildStands());
}

function skyTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 4;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createLinearGradient(0, 0, 0, 256);
  gradient.addColorStop(0, '#5aa8ee');
  gradient.addColorStop(0.6, '#a9d4f5');
  gradient.addColorStop(1, '#ffe7c2');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 4, 256);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function courtTexture(c) {
  const canvas = document.createElement('canvas');
  canvas.width = AREA.w * TEX_PX_PER_M;
  canvas.height = AREA.l * TEX_PX_PER_M;
  const ctx = canvas.getContext('2d');
  const px = (m) => m * TEX_PX_PER_M;
  const cx = (x) => px(x + AREA.w / 2);
  const cz = (z) => px(z + AREA.l / 2);

  ctx.fillStyle = COLORS.apron;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = COLORS.court;
  ctx.fillRect(cx(-c.halfWidthDoubles), cz(-c.halfLength), px(c.halfWidthDoubles * 2), px(c.halfLength * 2));

  ctx.fillStyle = COLORS.line;
  const lineW = px(0.08);
  const hLine = (z, x0, x1) => ctx.fillRect(cx(x0), cz(z) - lineW / 2, px(x1 - x0), lineW);
  const vLine = (x, z0, z1) => ctx.fillRect(cx(x) - lineW / 2, cz(z0), lineW, px(z1 - z0));
  const L = c.halfLength;
  hLine(-L, -c.halfWidthDoubles, c.halfWidthDoubles);
  hLine(L, -c.halfWidthDoubles, c.halfWidthDoubles);
  hLine(-c.serviceLine, -c.halfWidthSingles, c.halfWidthSingles);
  hLine(c.serviceLine, -c.halfWidthSingles, c.halfWidthSingles);
  for (const x of [-c.halfWidthDoubles, c.halfWidthDoubles, -c.halfWidthSingles, c.halfWidthSingles]) vLine(x, -L, L);
  vLine(0, -c.serviceLine, c.serviceLine);
  vLine(0, -L, -L + 0.2);
  vLine(0, L - 0.2, L);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function buildNet(c) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 32;
  const ctx = canvas.getContext('2d');
  ctx.strokeStyle = 'rgba(20,30,45,0.95)';
  ctx.lineWidth = 2;
  for (let x = 0; x <= 256; x += 8) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 32);
    ctx.stroke();
  }
  for (let y = 0; y <= 32; y += 8) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.repeat.set(6, 1);
  const net = new THREE.Mesh(
    new THREE.PlaneGeometry(c.netHalfWidth * 2, c.netHeight),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, side: THREE.DoubleSide, depthWrite: false }),
  );
  net.position.y = c.netHeight / 2;
  return net;
}

function buildNetFrame(c) {
  const tape = new THREE.BoxGeometry(c.netHalfWidth * 2, 0.07, 0.03).translate(0, c.netHeight, 0);
  const posts = [-1, 1].map((s) => new THREE.CylinderGeometry(0.05, 0.05, 1.07, 8).translate(s * (c.netHalfWidth + 0.05), 0.535, 0));
  return new THREE.Mesh(mergeGeometries([tape, ...posts]), new THREE.MeshLambertMaterial({ color: '#f4f1e8' }));
}

// Low tiered stands with a blocky crowd, merged into one vertex-coloured mesh.
function buildStands() {
  const rng = createRng(99);
  const parts = [];
  const colored = (geometry, color) => {
    const c = new THREE.Color(color);
    const count = geometry.attributes.position.count;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) c.toArray(colors, i * 3);
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    parts.push(geometry);
  };
  const crowdColors = ['#ff8a3d', '#ffd23f', '#f25f5c', '#fbf6ea', '#8b5cf6', '#4ecdc4', '#ff9ec7'];

  const stand = (cx, cz, length, rotY) => {
    for (let tier = 0; tier < 3; tier++) {
      const depth = 1.4;
      const height = 0.9 + tier * 0.9;
      const g = new THREE.BoxGeometry(length, height, depth).translate(0, height / 2, tier * depth);
      g.rotateY(rotY).translate(cx, 0, cz);
      colored(g, tier % 2 ? COLORS.standTop : COLORS.stand);
      for (let x = -length / 2 + 0.6; x < length / 2 - 0.4; x += 0.9 + rng.next() * 0.5) {
        if (rng.next() < 0.25) continue;
        const h = 0.45 + rng.next() * 0.2;
        const fan = new THREE.BoxGeometry(0.42, h, 0.4).translate(x, height + h / 2, tier * depth + 0.2);
        fan.rotateY(rotY).translate(cx, 0, cz);
        colored(fan, rng.pick(crowdColors));
      }
    }
  };
  stand(0, -22.5, 26, Math.PI);
  stand(-14.5, 0, 34, -Math.PI / 2);
  stand(14.5, 0, 34, Math.PI / 2);

  // Low advertising-style wall behind the near baseline (kept short so it never blocks the camera).
  const wall = new THREE.BoxGeometry(24, 0.5, 0.2).translate(0, 0.25, 19);
  colored(wall, '#ff8a3d');
  return new THREE.Mesh(mergeGeometries(parts), new THREE.MeshLambertMaterial({ vertexColors: true }));
}
