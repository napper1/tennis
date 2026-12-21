// Box-figure rig shared by the whole cast. Sizes are in the design's units (a figure is about 190 tall).
import * as THREE from 'three';
import { vertexColored, mergeColored } from './geometry.js';
import { toon } from './toon.js';

export const UNIT = 0.01;
export const MATERIAL = toon({ vertexColors: true });

const HEAD = { w: 64, h: 62, d: 58 };
const TORSO = { w: 56, h: 66, d: 32 };
const HIP = { x: 14, y: 53 };
const SHOULDER = { x: 36, y: 56 };
const ARM = 16;
const UPPER_ARM = 28;
const HAND_Y = -34;
const EYE = '#2a1c1a';
const CHEEK = '#f2928a';
const WHITE = '#ffffff';

const shade = (color, amount) => `#${new THREE.Color(color).multiplyScalar(1 - amount).getHexString()}`;
const mix = (from, to, amount) => `#${new THREE.Color(from).lerp(new THREE.Color(to), amount).getHexString()}`;

// Adds a box centred on (x, y, z), optionally tipped forward by `tilt`.
export function box(parts, w, h, d, x, y, z, color, tilt = 0) {
  const geometry = new THREE.BoxGeometry(w * UNIT, h * UNIT, d * UNIT);
  if (tilt) geometry.rotateX(tilt);
  parts.push(vertexColored(geometry.translate(x * UNIT, y * UNIT, z * UNIT), color));
}

// Adds a flat front-facing polygon at depth z.
function poly(parts, points, z, color) {
  const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x * UNIT, y * UNIT)));
  parts.push(vertexColored(new THREE.ShapeGeometry(shape).translate(0, 0, z * UNIT), color));
}

export const toMesh = (parts) => new THREE.Mesh(mergeColored(parts), MATERIAL);

const MOUTHS = {
  smile(parts, color, z) {
    box(parts, 14, 2.6, 1.2, 0, 11.5, z, color);
    for (const side of [-1, 1]) box(parts, 3, 3, 1.2, side * 8.5, 13.5, z, color);
  },
  open(parts, color, z) {
    box(parts, 22, 5, 1.2, 0, 14.5, z, '#7a2b2b');
    box(parts, 14, 5, 1.2, 0, 9.5, z, '#7a2b2b');
    box(parts, 16, 3, 1.2, 0, 15.5, z + 0.5, WHITE);
  },
  flat(parts, color, z) {
    box(parts, 16, 2.6, 1.2, 0, 13.7, z, color);
  },
};

const HAIR = {
  short: { w: 68, h: 17, y: 62.5 },
  hightop: { w: 72, h: 42, y: 73 },
};

function hairParts(parts, look, front) {
  const hair = HAIR[look.hair];
  const color = look.hairColor;
  box(parts, hair.w, hair.h, HEAD.d + 4, 0, hair.y, 0, color);
  box(parts, 68, 46, 4, 0, 39, -HEAD.d / 2 - 1, color);
  for (const side of [-1, 1]) {
    box(parts, 2.5, 24, HEAD.d + 4, side * 33, 46, 0, color);
    box(parts, 5, 24, 1.2, side * 29.5, 46, front, color);
  }
  if (look.bun) box(parts, 18, 15, 18, 0, 76.5, -5, color);
}

const ACCESSORIES = {
  headband(parts, look) {
    box(parts, 69.5, 8, HEAD.d + 5, 0, 49, 0, look.accessoryColor);
    box(parts, 70.2, 2, HEAD.d + 5.7, 0, 49, 0, look.accessoryStripe);
  },
  visor(parts, look) {
    const color = look.accessoryColor;
    box(parts, 69.5, 10, HEAD.d + 5, 0, 58, 0, color);
    box(parts, 84, 3, 22, 0, 51, 38, shade(color, 0.12), 0.35);
    box(parts, 12, 11, 1.5, 0, 58, -HEAD.d / 2 - 3, shade(color, 0.2));
  },
  cap(parts, look) {
    const color = look.accessoryColor;
    box(parts, 70, 22, 64, 0, 63, 0, color);
    box(parts, 78, 3, 15, 0, 53, 36, shade(color, 0.14), 0.3);
    box(parts, 12, 9, 1.2, 0, 63.5, 32.4, look.accessoryStripe);
  },
};

function headParts(look) {
  const parts = [];
  const front = HEAD.d / 2 + 0.4;
  box(parts, HEAD.w, HEAD.h, HEAD.d, 0, HEAD.h / 2, 0, look.skin);
  for (const side of [-1, 1]) {
    box(parts, 4, 12, 10, side * 33, 28, 0, shade(look.skin, 0.1));
    box(parts, 8, 11, 1.2, side * 15, 30.5, front, EYE);
    box(parts, 3, 3, 1.2, side * 15 - 1.5, 32.5, front + 0.5, WHITE);
    box(parts, 12, 3, 1.2, side * 15, 41.5, front, look.hairColor);
    box(parts, 8, 5, 1.2, side * 24, 19.5, front, mix(look.skin, look.cheek ?? CHEEK, 0.55));
  }
  box(parts, 4, 4, 3, 0, 23, front, shade(look.skin, 0.12));
  MOUTHS[look.mood](parts, shade(look.skin, 0.55), front);
  hairParts(parts, look, front);
  ACCESSORIES[look.accessory]?.(parts, look);
  return parts;
}

const TOPS = {
  polo(parts, look, front) {
    poly(parts, [[-14, 64], [14, 64], [0, 48]], front + 0.4, look.collar);
    box(parts, 2, 18, 0.8, 0, 39, front, shade(look.top, 0.25));
    box(parts, 32, 5, 1, 0, 61.5, -front - 0.2, look.collar);
  },
  tank(parts, look, front) {
    poly(parts, [[-16, 64], [16, 64], [10, 48], [-10, 48]], front + 0.4, look.skin);
    box(parts, 28, 14, 0.8, 0, 57, -front, look.skin);
  },
  blazer(parts, look, front) {
    poly(parts, [[-12, 64], [12, 64], [0, 26]], front + 0.4, look.shirt);
    poly(parts, [[-12, 64], [-20, 64], [-20, 42], [-3, 18]], front + 0.8, shade(look.top, 0.22));
    poly(parts, [[12, 64], [20, 64], [20, 42], [3, 18]], front + 0.8, shade(look.top, 0.3));
    if (look.tie) poly(parts, [[-4, 62], [4, 62], [5, 34], [0, 28], [-5, 34]], front + 1.2, look.tie);
    box(parts, 4, 4, 1.6, 10, 22, front, look.button);
    box(parts, 4, 4, 1.6, 6, 10, front, look.button);
    box(parts, 13, 3, 1.2, -15.5, 30.5, front, look.pocket);
    box(parts, 9, 9, 1.2, 16.5, 31.5, front, look.badge);
  },
};

function skirtParts(parts, { color, length, trim }) {
  box(parts, 64, length, 38, 0, 4 - length / 2, 0, color);
  for (let pleat = 1; pleat <= 6; pleat++) box(parts, 1.2, length - 6, 38.8, pleat * 9.1 - 32, 5 - length / 2, 0, shade(color, 0.15));
  if (trim) box(parts, 64.6, 4, 38.6, 0, 6 - length, 0, trim);
}

const GLYPHS = {
  Z: ['1111', '0010', '0100', '1000', '1111'],
  I: ['111', '010', '010', '010', '111'],
  P: ['1110', '1001', '1110', '1000', '1000'],
  7: ['11111', '00001', '00010', '00100', '00100', '01000', '01000'],
};

// Blocky lettering across the back of the shirt, read from behind.
function backText(parts, text, pixel, bottom, color) {
  const glyphs = [...text].map((letter) => GLYPHS[letter]);
  const columns = glyphs.reduce((total, rows) => total + rows[0].length + 1, -1);
  let column = 0;
  for (const rows of glyphs) {
    rows.forEach((row, r) => [...row].forEach((lit, c) => {
      if (lit !== '1') return;
      const x = ((columns - 1) / 2 - column - c) * pixel;
      box(parts, pixel, pixel, 1, x, bottom + (rows.length - r - 0.5) * pixel, -TORSO.d / 2 - 0.4, color);
    }));
    column += rows[0].length + 1;
  }
}

function torsoParts(look) {
  const parts = [];
  box(parts, TORSO.w, TORSO.h, TORSO.d, 0, 31, 0, look.top);
  if (look.sideStripe) for (const side of [-1, 1]) box(parts, 5.4, TORSO.h + 0.4, TORSO.d + 0.8, side * 25.7, 31, 0, look.sideStripe);
  TOPS[look.topKind](parts, look, TORSO.d / 2);
  if (look.skirt) skirtParts(parts, look.skirt);
  if (look.back) {
    backText(parts, look.back.name, 1.8, 40, look.collar);
    backText(parts, look.back.number, 3.4, 9, look.collar);
  }
  return parts;
}

function legParts(look, side) {
  const parts = [];
  if (look.trousers) {
    box(parts, 24, 46, 24, 0, -20, 0, look.bottom);
  } else {
    box(parts, 21, 44, 21, 0, -20, 0, look.skin);
    box(parts, 22, 16, 22, 0, -34, 0, WHITE);
    if (look.sockStripe) box(parts, 22.8, 3, 22.8, 0, -31.5, 0, look.sockStripe);
  }
  if (look.shortLength) {
    const length = look.shortLength;
    box(parts, 26, length, 25, 0, 3 - length / 2, 0, look.bottom);
    box(parts, 6.6, length + 0.8, 25.8, side * 10.3, 3 - length / 2, 0, look.shortStripe);
  }
  box(parts, 27, 12, 36, 0, -47, 5, look.shoe);
  box(parts, 27.8, 4, 36.8, 0, -51, 5, look.sole);
  return parts;
}

function upperArmParts(look) {
  const parts = [];
  const sleeve = Math.min(look.sleeveLength, UPPER_ARM) + 2;
  box(parts, ARM, 33, ARM, 0, -12.5, 0, look.skin);
  box(parts, ARM + 2, sleeve, ARM + 2, 0, 5 - sleeve / 2, 0, look.top);
  return parts;
}

function forearmParts(look) {
  const parts = [];
  const cuff = look.sleeveLength - UPPER_ARM + 3;
  box(parts, ARM - 1, 31, ARM - 1, 0, -12.5, 0, look.skin);
  if (cuff > 3) box(parts, ARM + 1, cuff, ARM + 1, 0, 4 - cuff / 2, 0, look.top);
  if (look.band) box(parts, ARM + 1, 6, ARM + 1, 0, -18, 0, look.band);
  box(parts, 16, 14, 16, 0, -32, 0, look.skin);
  return parts;
}

// A racket held at the hand, pointing on down the forearm.
export function buildRacket({ frame, grip, strings = WHITE }) {
  const parts = [];
  const head = { x: 17, y: 22, centre: -58 };
  box(parts, 6.4, 30, 6.4, 0, -7, 0, grip);
  box(parts, 7, 3, 7, 0, -15.5, 0, mix(grip, WHITE, 0.35));
  for (const side of [-1, 1]) {
    const throat = new THREE.BoxGeometry(3.4 * UNIT, 20 * UNIT, 3.4 * UNIT).rotateZ(side * 0.41);
    parts.push(vertexColored(throat.translate(side * 6.5 * UNIT, -31.2 * UNIT, 0), frame));
  }
  const rim = new THREE.TorusGeometry(head.x * UNIT, 2.3 * UNIT, 5, 16).scale(1, head.y / head.x, 1);
  parts.push(vertexColored(rim.translate(0, head.centre * UNIT, 0), frame));
  for (let i = -2; i <= 2; i++) {
    const x = i * 5.6;
    box(parts, 1.4, 2 * head.y * Math.sqrt(1 - (x / head.x) ** 2), 1, x, head.centre, 0, strings);
  }
  for (let j = -3; j <= 3; j++) {
    const y = j * 5.5;
    box(parts, 2 * head.x * Math.sqrt(1 - (y / head.y) ** 2), 1.4, 1, 0, head.centre + y, 0, strings);
  }
  const racket = toMesh(parts);
  racket.position.y = HAND_Y * UNIT;
  racket.castShadow = true;
  return racket;
}

function joint(parent, x, y, parts) {
  const pivot = new THREE.Group();
  pivot.position.set(x * UNIT, y * UNIT, 0);
  const mesh = toMesh(parts);
  mesh.castShadow = true;
  pivot.add(mesh);
  parent.add(pivot);
  return pivot;
}

// Builds a figure facing +z, so its right side is -x. Index 0 of each pair is the right limb.
export function buildFigure(look) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.scale.setScalar(look.scale ?? 1);
  root.add(body);
  const legs = look.seated ? [] : [-1, 1].map((side) => joint(body, side * HIP.x, HIP.y, legParts(look, side)));
  const torso = joint(body, 0, HIP.y, torsoParts(look));
  const head = joint(torso, 0, TORSO.h - 2, headParts(look));
  const arms = [-1, 1].map((side) => joint(torso, side * SHOULDER.x, SHOULDER.y, upperArmParts(look)));
  const elbows = arms.map((arm) => joint(arm, 0, -UPPER_ARM, forearmParts(look)));
  for (const arm of arms) arm.rotation.order = 'YXZ';
  return { root, body, torso, head, legs, arms, elbows };
}
