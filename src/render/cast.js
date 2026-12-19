// Courtside cast: chair umpire, ball kids, line judge and the trophy presenter.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { vertexColored } from './geometry.js';
import { buildFigure, box, toMesh, MATERIAL, UNIT } from './rig.js';

const NAVY = '#243b6b';
const LIME = '#d8f04a';
const BLACK = '#1f1f2a';
const BALL = '#d9f050';
const GOLD = '#f5c63d';
const HEADSET = '#2b2a3a';

const LOOKS = {
  umpire: {
    seated: true, skin: '#e0a97f', hair: 'short', hairColor: '#3a2a22', mood: 'flat',
    top: NAVY, topKind: 'blazer', shirt: '#f8f4e8', tie: '#e2503e', button: '#f2c94c', pocket: '#ffffff', badge: '#f5d349', sleeveLength: 60,
    bottom: '#3a3d4f', shoe: BLACK,
  },
  lineJudge: {
    skin: '#b07a57', hair: 'short', hairColor: '#1a1a24', mood: 'open', accessory: 'cap', accessoryColor: NAVY, accessoryStripe: '#f5d349',
    top: NAVY, topKind: 'blazer', shirt: '#bfe0ec', button: '#e8e8f0', pocket: '#ffffff', badge: '#f5d349', sleeveLength: 60,
    trousers: true, bottom: '#6c7080', shoe: BLACK, sole: BLACK,
  },
  ballKid: {
    scale: 0.82, skin: '#d9a47e', hair: 'short', hairColor: '#3a2a22', mood: 'open', accessory: 'cap', accessoryColor: NAVY, accessoryStripe: LIME,
    top: LIME, topKind: 'polo', collar: NAVY, sleeveLength: 20,
    bottom: NAVY, shortLength: 20, shortStripe: LIME, sockStripe: NAVY, shoe: '#ffffff', sole: NAVY,
  },
  presenter: {
    skin: '#e0a97f', hair: 'short', bun: true, hairColor: '#a8452c', mood: 'smile',
    top: '#f3e7c4', topKind: 'blazer', shirt: '#ffffff', button: '#f28c38', pocket: '#f28c38', badge: '#f28c38', sleeveLength: 60,
    skirt: { color: NAVY, length: 34 }, shoe: NAVY, sole: '#ffffff',
  },
};

// Merges posed figures into one static mesh.
function bake(figures) {
  const parts = [];
  for (const { root } of figures) {
    root.updateMatrixWorld(true);
    root.traverse((object) => {
      if (object.isMesh) parts.push(object.geometry.clone().applyMatrix4(object.matrixWorld));
    });
  }
  const mesh = new THREE.Mesh(mergeGeometries(parts), MATERIAL);
  mesh.castShadow = true;
  return mesh;
}

function buildUmpire(chairX, seatTop) {
  const look = LOOKS.umpire;
  const umpire = buildFigure(look);
  const legs = [];
  for (const side of [-1, 1]) {
    box(legs, 24, 12, 74, side * 13, 57, 31, look.bottom);
    box(legs, 22, 46, 22, side * 13, 40, 57, look.bottom);
    box(legs, 28, 13, 34, side * 14, 12, 60, look.shoe);
  }
  umpire.body.add(toMesh(legs));
  const headset = [];
  box(headset, 72, 3, 8, 0, 72.5, 0, HEADSET);
  box(headset, 5, 20, 12, -35, 50, 0, HEADSET);
  box(headset, 2.5, 24, 2.5, -35.5, 30, 4, HEADSET);
  box(headset, 2.5, 2.5, 28, -35.5, 18, 18, HEADSET);
  box(headset, 7, 7, 7, -31, 17, 33, HEADSET);
  umpire.head.add(toMesh(headset));
  umpire.arms.forEach((arm, i) => arm.rotation.set(-0.25, 0, (i === 0 ? -1 : 1) * 0.1));
  for (const elbow of umpire.elbows) elbow.rotation.x = -0.95;
  umpire.root.position.set(chairX + 0.05, seatTop - 0.51, 0);
  umpire.root.rotation.y = Math.PI / 2;
  return umpire;
}

function buildBallKid(x, z, yaw) {
  const kid = buildFigure(LOOKS.ballKid);
  kid.arms[0].rotation.z = -2.1;
  kid.elbows[0].rotation.z = 0.44;
  kid.arms[1].rotation.z = 0.61;
  kid.elbows[1].rotation.z = 0.17;
  kid.legs.forEach((leg, i) => { leg.rotation.z = (i === 0 ? -1 : 1) * 0.17; });
  for (const elbow of kid.elbows) {
    elbow.add(new THREE.Mesh(vertexColored(new THREE.IcosahedronGeometry(7.5 * UNIT, 1).translate(0, -0.42, 0.04), BALL), MATERIAL));
  }
  kid.root.position.set(x, 0, z);
  kid.root.rotation.y = yaw;
  return kid;
}

// The umpire in the chair and a ball kid at each end of the net.
export function buildOfficials(c, chairX, seatTop) {
  const netEnd = c.netHalfWidth + 1.1;
  return bake([
    buildUmpire(chairX, seatTop),
    buildBallKid(netEnd, 0.9, -Math.PI / 2),
    buildBallKid(-netEnd, -1.6, Math.PI / 2),
  ]);
}

const CALL_HOLD = 1.3;
const CALL_RATE = 14;

// Stands at the far back of the court, looking down a sideline, and throws both arms out on an "Out" call.
export function createLineJudge(c) {
  const judge = buildFigure(LOOKS.lineJudge);
  judge.root.position.set(c.halfWidthSingles, 0, -c.halfLength - 6);
  judge.legs.forEach((leg, i) => { leg.rotation.z = (i === 0 ? -1 : 1) * 0.1; });
  return { ...judge, hold: 0, raised: 0 };
}

export function callOut(judge) {
  judge.hold = CALL_HOLD;
}

export function animateLineJudge(judge, dt) {
  judge.hold -= dt;
  judge.raised += ((judge.hold > 0 ? 1 : 0) - judge.raised) * (1 - Math.exp(-CALL_RATE * dt));
  judge.arms.forEach((arm, i) => { arm.rotation.z = (i === 0 ? -1 : 1) * (0.06 + 1.48 * judge.raised); });
}

// Holds the trophy out in both hands; shown once the match is over.
export function buildPresenter() {
  const presenter = buildFigure(LOOKS.presenter);
  presenter.arms.forEach((arm, i) => arm.rotation.set(-0.5, (i === 0 ? 1 : -1) * 0.45, 0));
  for (const elbow of presenter.elbows) elbow.rotation.x = -1.3;
  presenter.legs.forEach((leg, i) => { leg.rotation.z = (i === 0 ? -1 : 1) * 0.035; });
  const trophy = [];
  box(trophy, 26, 6, 16, 0, 14, 44, GOLD);
  box(trophy, 20, 5, 12, 0, 19.5, 44, GOLD);
  box(trophy, 7, 14, 7, 0, 29, 44, GOLD);
  box(trophy, 34, 24, 20, 0, 48, 44, GOLD);
  box(trophy, 37, 3, 22, 0, 60, 44, '#f9dc82');
  for (const side of [-1, 1]) box(trophy, 5, 12, 5, side * 20, 50, 44, GOLD);
  presenter.torso.add(toMesh(trophy));
  return bake([presenter]);
}
