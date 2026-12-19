// Static scene: walled arena, two-tone floor, court lines, net, stands and courtside furniture. Merged where possible to keep draw calls low.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createRng } from '../rng.js';
import { vertexColored, mergeColored } from './geometry.js';
import { toon, outline } from './toon.js';
import { buildOfficials } from './cast.js';

const COLORS = {
  court: '#2f6db0',
  apron: '#1e73d2',
  line: '#fbf6ea',
  stand: '#f4ecd8',
  standTop: '#e0533f',
  wall: '#3fb56b',
  wallDark: '#2f9a58',
  wallTrim: '#fbf6ea',
  furniture: '#f4f1e8',
  ink: '#14110f',
};

// Far away along its direction so the whole arena sits inside the shadow camera's depth range.
const SUN = new THREE.Vector3(18, 42, 27);
const SHADOW_HALF_SIZE = 28;

// Arena walls sit just behind the stands.
const WALL = { back: -27.4, side: 19.4, front: 30, backHeight: 8, sideHeight: 5 };

const TEX_PX_PER_M = 48;
const AREA = { w: 21, l: 40 };

export function buildEnvironment(scene, courtCfg) {
  scene.background = new THREE.Color(COLORS.wallDark);

  scene.add(new THREE.HemisphereLight('#e8f6ff', '#4a8a90', 2.2));
  const sun = new THREE.DirectionalLight('#fff0d6', 2.2);
  sun.position.copy(SUN);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.radius = 3;
  sun.shadow.bias = -0.0005;
  Object.assign(sun.shadow.camera, { left: -SHADOW_HALF_SIZE, right: SHADOW_HALF_SIZE, top: SHADOW_HALF_SIZE, bottom: -SHADOW_HALF_SIZE, near: 10, far: 110 });
  sun.shadow.camera.updateProjectionMatrix();
  scene.add(sun);

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(140, 140), toon({ color: COLORS.apron }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.02;
  ground.receiveShadow = true;
  scene.add(ground);

  const court = new THREE.Mesh(
    new THREE.PlaneGeometry(AREA.w, AREA.l),
    toon({ map: courtTexture(courtCfg) }),
  );
  court.rotation.x = -Math.PI / 2;
  court.receiveShadow = true;
  scene.add(court);

  scene.add(buildNet(courtCfg));
  scene.add(buildNetShadow(courtCfg));
  scene.add(buildNetFrame(courtCfg));
  scene.add(buildCourtside(courtCfg));
  scene.add(buildOfficials(courtCfg, chairX(courtCfg), CHAIR_SEAT));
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

  const L = c.halfLength;
  ctx.fillStyle = COLORS.apron;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = COLORS.court;
  ctx.fillRect(cx(-c.halfWidthDoubles), cz(-L), px(c.halfWidthDoubles * 2), px(L * 2));

  ctx.fillStyle = COLORS.line;
  const lineW = px(0.08);
  const hLine = (z, x0, x1) => ctx.fillRect(cx(x0), cz(z) - lineW / 2, px(x1 - x0), lineW);
  const vLine = (x, z0, z1) => ctx.fillRect(cx(x) - lineW / 2, cz(z0), lineW, px(z1 - z0));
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
  const frame = outline(new THREE.Mesh(mergeGeometries([tape, ...posts]), toon({ color: COLORS.furniture })), 0.025);
  frame.castShadow = true;
  return frame;
}

// The mesh of the net is see-through, so its shadow is a faint quad laid where the sun would throw it.
function buildNetShadow(c) {
  const w = c.netHalfWidth;
  const dx = -SUN.x / SUN.y * c.netHeight;
  const dz = -SUN.z / SUN.y * c.netHeight;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-w, 0, 0, w, 0, 0, w + dx, 0, dz, -w + dx, 0, dz], 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  const shadow = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: COLORS.ink, transparent: true, opacity: 0.16, depthWrite: false }));
  shadow.position.y = 0.012;
  shadow.renderOrder = 1;
  return shadow;
}

const CHAIR_SEAT = 1.76;
const chairX = (c) => -(c.netHalfWidth + 2.2);

// Umpire chair and player benches beside the net, merged into one outlined mesh.
function buildCourtside(c) {
  const parts = [];
  const box = (w, h, d, x, y, z, color) => parts.push(vertexColored(new THREE.BoxGeometry(w, h, d).translate(x, y, z), color));

  const x = chairX(c);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(0.1, 1.7, 0.1, x + sx * 0.4, 0.85, sz * 0.4, COLORS.furniture);
  box(1, 0.12, 1, x, CHAIR_SEAT - 0.06, 0, '#f5d349');
  box(0.12, 0.8, 1, x - 0.44, 2.15, 0, COLORS.standTop);
  box(0.46, 0.06, 0.8, x + 0.63, 1.28, 0, COLORS.furniture);
  // Ladder up the side.
  for (const sx of [-1, 1]) box(0.05, 1.7, 0.05, x + sx * 0.16, 0.85, 0.6, COLORS.furniture);
  for (let y = 0.3; y < 1.6; y += 0.3) box(0.3, 0.05, 0.05, x, y, 0.6, COLORS.furniture);

  const benchX = c.netHalfWidth + 2.4;
  for (const sz of [-1, 1]) {
    const z = sz * 3.2;
    box(0.5, 0.1, 2, benchX, 0.45, z, COLORS.furniture);
    for (const dz of [-0.8, 0.8]) box(0.4, 0.45, 0.1, benchX, 0.225, z + dz, COLORS.furniture);
    box(0.1, 0.5, 2, benchX + 0.25, 0.8, z, COLORS.standTop);
    box(0.35, 0.3, 0.6, benchX - 0.05, 0.65, z + sz * 0.4, '#8b5cf6');
  }

  const furniture = outline(new THREE.Mesh(mergeColored(parts), toon({ vertexColors: true })), 0.03);
  furniture.castShadow = true;
  return furniture;
}

// Low tiered stands with a blocky crowd and hoardings in front, merged into one vertex-coloured mesh.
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

  const boardColors = ['#ff8a3d', '#fbf6ea', '#8b5cf6', '#d4f03c'];
  const hoarding = (cx, cz, length, rotY) => {
    const panels = Math.round(length / 4);
    const panelLength = length / panels;
    for (let i = 0; i < panels; i++) {
      const g = new THREE.BoxGeometry(panelLength, 0.9, 0.2).translate(-length / 2 + (i + 0.5) * panelLength, 0.45, 0);
      g.rotateY(rotY).translate(cx, 0, cz);
      colored(g, boardColors[i % boardColors.length]);
    }
  };
  hoarding(0, -19, 25.4, 0);
  hoarding(-12.6, 0, 38, Math.PI / 2);
  hoarding(12.6, 0, 38, Math.PI / 2);

  const stands = new THREE.Mesh(mergeGeometries(parts), toon({ vertexColors: true }));
  stands.castShadow = true;
  return stands;
}
