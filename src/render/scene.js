// Static scene: walled arena, one-colour floor, court lines, net and stands. Merged where possible to keep draw calls low.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createRng } from '../rng.js';
import { vertexColored } from './geometry.js';
import { toon, outline } from './toon.js';

const COLORS = {
  floor: '#3e9aa8',
  line: '#fbf6ea',
  stand: '#f4ecd8',
  standTop: '#e0533f',
  wall: '#3fb56b',
  wallDark: '#2f9a58',
  wallTrim: '#fbf6ea',
};

// Arena walls sit just behind the stands.
const WALL = { back: -27.4, side: 19.4, front: 30, backHeight: 8, sideHeight: 5 };

const TEX_PX_PER_M = 48;
const AREA = { w: 21, l: 40 };

export function buildEnvironment(scene, courtCfg) {
  scene.background = new THREE.Color(COLORS.wallDark);

  scene.add(new THREE.HemisphereLight('#e8f6ff', '#4a8a90', 2.2));
  const sun = new THREE.DirectionalLight('#fff0d6', 2.2);
  sun.position.set(6, 14, 9);
  scene.add(sun);

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(140, 140), toon({ color: COLORS.floor }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.02;
  scene.add(ground);

  const court = new THREE.Mesh(
    new THREE.PlaneGeometry(AREA.w, AREA.l),
    toon({ map: courtTexture(courtCfg) }),
  );
  court.rotation.x = -Math.PI / 2;
  scene.add(court);

  scene.add(buildNet(courtCfg));
  scene.add(buildNetFrame(courtCfg));
  scene.add(buildStands());
  scene.add(buildWalls());
}

// Painted wall panels: vertical stripes, a trim line along the top and the game's name on the back wall.
function wallTexture(width, height, label) {
  const scale = 32;
  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  for (let x = 0; x < width; x += 2) {
    ctx.fillStyle = (x / 2) % 2 ? COLORS.wallDark : COLORS.wall;
    ctx.fillRect(x * scale, 0, 2 * scale, canvas.height);
  }
  ctx.fillStyle = COLORS.wallTrim;
  ctx.fillRect(0, 0.6 * scale, canvas.width, 0.25 * scale);
  if (label) {
    ctx.font = `900 ${2.2 * scale}px ui-rounded, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 0.35 * scale;
    ctx.strokeStyle = '#14284b';
    ctx.strokeText(label, canvas.width / 2, 2.6 * scale);
    ctx.fillStyle = '#d4f03c';
    ctx.fillText(label, canvas.width / 2, 2.6 * scale);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function buildWalls() {
  const group = new THREE.Group();
  const backWidth = WALL.side * 2;
  const back = new THREE.Mesh(
    new THREE.PlaneGeometry(backWidth, WALL.backHeight),
    toon({ map: wallTexture(backWidth, WALL.backHeight, 'RALLY POP') }),
  );
  back.position.set(0, WALL.backHeight / 2, WALL.back);
  group.add(back);

  const sideLength = WALL.front - WALL.back;
  const sideMaterial = toon({ map: wallTexture(sideLength, WALL.sideHeight) });
  for (const s of [-1, 1]) {
    const side = new THREE.Mesh(new THREE.PlaneGeometry(sideLength, WALL.sideHeight), sideMaterial);
    side.rotation.y = -s * Math.PI / 2;
    side.position.set(s * WALL.side, WALL.sideHeight / 2, (WALL.front + WALL.back) / 2);
    group.add(side);
  }
  return group;
}

function courtTexture(c) {
  const canvas = document.createElement('canvas');
  canvas.width = AREA.w * TEX_PX_PER_M;
  canvas.height = AREA.l * TEX_PX_PER_M;
  const ctx = canvas.getContext('2d');
  const px = (m) => m * TEX_PX_PER_M;
  const cx = (x) => px(x + AREA.w / 2);
  const cz = (z) => px(z + AREA.l / 2);

  ctx.fillStyle = COLORS.floor;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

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
  ctx.fillStyle = 'rgba(20,30,45,0.35)';
  ctx.fillRect(0, 0, 256, 32);
  ctx.strokeStyle = 'rgba(20,30,45,0.95)';
  ctx.lineWidth = 3;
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
  texture.repeat.set(4, 1);
  const net = new THREE.Mesh(
    new THREE.PlaneGeometry(c.netHalfWidth * 2, c.netHeight),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, side: THREE.DoubleSide, depthWrite: false }),
  );
  net.position.y = c.netHeight / 2;
  return net;
}

function buildNetFrame(c) {
  // Chunky tape and posts so the net reads at a distance; its height stays the real 0.914 m.
  const tape = new THREE.BoxGeometry(c.netHalfWidth * 2, 0.16, 0.08).translate(0, c.netHeight - 0.08, 0);
  const posts = [-1, 1].map((s) => new THREE.CylinderGeometry(0.11, 0.11, 1.2, 10).translate(s * (c.netHalfWidth + 0.1), 0.6, 0));
  return outline(new THREE.Mesh(mergeGeometries([tape, ...posts]), toon({ color: '#f4f1e8' })), 0.025);
}

// Low tiered stands with a blocky crowd, merged into one vertex-coloured mesh.
function buildStands() {
  const rng = createRng(99);
  const parts = [];
  const colored = (geometry, color) => parts.push(vertexColored(geometry, color));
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
  return new THREE.Mesh(mergeGeometries(parts), toon({ vertexColors: true }));
}
