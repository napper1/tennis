// Two original low-poly characters built from primitives, with procedural animation.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const LOOKS = {
  zip: { scale: 0.92, shirt: '#ff8a3d', shorts: '#1f6f78', skin: '#f2c29b', hair: '#3b2416', band: '#d4f03c', legLength: 0.7, armLength: 0.56, hairStyle: 'spikes' },
  bolt: { scale: 1.12, shirt: '#8b5cf6', shorts: '#f4f1e8', skin: '#a8714f', hair: '#14110f', band: '#ff5f8f', legLength: 0.86, armLength: 0.66, hairStyle: 'flattop' },
};

const lambert = (color) => new THREE.MeshLambertMaterial({ color, flatShading: true });

function vertexColored(geometry, color) {
  const c = new THREE.Color(color);
  const colors = new Float32Array(geometry.attributes.position.count * 3);
  for (let i = 0; i < colors.length; i += 3) c.toArray(colors, i);
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

function racketGeometry() {
  const handle = vertexColored(new THREE.CylinderGeometry(0.025, 0.03, 0.26, 6).translate(0, -0.13, 0), '#2b2b2b');
  const frame = vertexColored(new THREE.TorusGeometry(0.15, 0.022, 5, 14).scale(1, 1.25, 1).translate(0, -0.46, 0), '#f25f5c');
  const strings = vertexColored(new THREE.CircleGeometry(0.14, 12).scale(1, 1.25, 1).translate(0, -0.46, 0), '#f4f1e8');
  return mergeGeometries([handle, frame, strings].map((g) => (g.index ? g.toNonIndexed() : g)));
}

export function createCharacter(key) {
  const look = LOOKS[key];
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.scale.setScalar(look.scale);
  root.add(body);

  const legGeo = new THREE.BoxGeometry(0.16, look.legLength, 0.18).translate(0, -look.legLength / 2, 0);
  const legMat = lambert(look.skin);
  const legs = [-1, 1].map((s) => {
    const pivot = new THREE.Group();
    pivot.position.set(s * 0.12, look.legLength, 0);
    pivot.add(new THREE.Mesh(legGeo, legMat));
    body.add(pivot);
    return pivot;
  });

  const torso = new THREE.Group();
  torso.position.y = look.legLength;
  body.add(torso);
  const shorts = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.22, 0.28).translate(0, 0.05, 0), lambert(look.shorts));
  const shirt = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.5, 0.3).translate(0, 0.38, 0), lambert(look.shirt));
  torso.add(shorts, shirt);

  const head = new THREE.Group();
  head.position.y = 0.82;
  torso.add(head);
  head.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.2, 1), lambert(look.skin)));
  head.add(new THREE.Mesh(hairGeometry(look), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })));

  const armGeo = new THREE.BoxGeometry(0.12, look.armLength, 0.12).translate(0, -look.armLength / 2, 0);
  const armMat = lambert(look.skin);
  const arms = [-1, 1].map((s) => {
    const pivot = new THREE.Group();
    pivot.rotation.order = 'YXZ';
    pivot.position.set(s * 0.3, 0.6, 0);
    pivot.add(new THREE.Mesh(armGeo, armMat));
    torso.add(pivot);
    return pivot;
  });
  // Racket in the right hand. The character faces +z, so its right side is -x.
  const racketArm = arms[0];
  const racket = new THREE.Mesh(racketGeometry(), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  racket.position.y = -look.armLength;
  racket.rotation.x = -0.4;
  racketArm.add(racket);

  return {
    root,
    body,
    torso,
    head,
    legs,
    arms,
    racketArm,
    tossArm: arms[1],
    look,
    runPhase: 0,
    lastSwingCount: 0,
    swingSide: 1,
  };
}

function hairGeometry(look) {
  const parts = [];
  if (look.hairStyle === 'spikes') {
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const cone = new THREE.ConeGeometry(0.07, 0.2, 4);
      cone.rotateX(-0.6).rotateY(a).translate(Math.sin(a) * 0.1, 0.2, Math.cos(a) * 0.1 - 0.03);
      parts.push(vertexColored(cone, look.hair));
    }
  } else {
    parts.push(vertexColored(new THREE.BoxGeometry(0.36, 0.2, 0.34).translate(0, 0.22, -0.02), look.hair));
  }
  parts.push(vertexColored(new THREE.CylinderGeometry(0.205, 0.205, 0.06, 10).translate(0, 0.07, 0), look.band));
  // Eyes on the front (+z) of the head.
  for (const s of [-1, 1]) parts.push(vertexColored(new THREE.BoxGeometry(0.045, 0.07, 0.02).translate(s * 0.075, 0.0, 0.19), '#14110f'));
  return mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)));
}

const SWING_DURATION = 0.34;

// Poses the character for this frame. `facing` is +1 when facing +z (far player), -1 when facing -z.
export function animateCharacter(c, player, ctx) {
  const { x, z, facing, ballX, phase, isServer, time, dt } = ctx;
  c.root.position.set(x, 0, z);
  const speed = Math.hypot(player.vx, player.vz);

  if (player.swingCount !== c.lastSwingCount) {
    c.lastSwingCount = player.swingCount;
    // Forehand when the ball is on the character's right-hand side.
    c.swingSide = (facing < 0 ? ballX >= x : ballX <= x) ? 1 : -1;
  }

  // Reset to a ready stance.
  const crouch = player.charging ? 0.12 : 0.05;
  c.body.position.y = -crouch * c.look.scale;
  c.body.rotation.set(0, 0, 0);
  c.torso.rotation.set(0.12, 0, 0);
  c.head.rotation.set(0, 0, 0);
  c.legs.forEach((leg) => leg.rotation.set(0, 0, 0));
  c.arms.forEach((arm, i) => arm.rotation.set(-0.5, 0, (i === 0 ? -1 : 1) * 0.25));

  const lateral = THREE.MathUtils.clamp((player.vx * facing) / 6, -1, 1);
  c.root.rotation.y = (facing > 0 ? 0 : Math.PI) + lateral * 0.5;

  if (speed > 0.3) {
    c.runPhase += dt * (4 + speed * 1.6);
    const amount = Math.min(1, speed / 4);
    const swing = Math.sin(c.runPhase) * 0.9 * amount;
    c.legs[0].rotation.x = swing;
    c.legs[1].rotation.x = -swing;
    c.tossArm.rotation.x = -0.4 + swing * 0.8;
    c.body.position.y += Math.abs(Math.cos(c.runPhase)) * 0.06 * amount;
  } else {
    c.body.position.y += Math.sin(time * 3.2) * 0.015;
  }

  if (player.pose === 'celebrate' && phase === 'pointOver') return poseCelebrate(c, player.poseTime);
  if (player.pose === 'sad' && phase === 'pointOver') return poseSad(c);

  if (isServer && (phase === 'serve' || phase === 'toss')) return poseServe(c, phase === 'toss');

  if (player.swingTime < SWING_DURATION) return poseSwing(c, player.swingTime / SWING_DURATION, player.swingType);

  if (player.charging) {
    c.racketArm.rotation.set(-1.0, -1.6 * c.swingSide, 0);
    c.torso.rotation.y = 0.5 * c.swingSide;
  }
}

function poseSwing(c, t, type) {
  const ease = 1 - (1 - t) ** 2;
  if (type === 'serve') {
    c.racketArm.rotation.set(-2.9 + ease * 3.6, 0, 0);
    c.torso.rotation.x = 0.1 + ease * 0.3;
    return;
  }
  const side = c.swingSide;
  const pitch = type === 'topspin' ? -0.6 - ease * 1.2 : type === 'slice' ? -1.9 + ease * 1.0 : -1.35;
  const yaw = side > 0 ? -2.1 + ease * 3.4 : 2.0 - ease * 3.2;
  c.racketArm.rotation.set(pitch, yaw, 0);
  c.torso.rotation.y = (side > 0 ? -0.6 + ease * 1.2 : 0.6 - ease * 1.2);
  c.legs[0].rotation.x = 0.25;
  c.legs[1].rotation.x = -0.25;
}

function poseServe(c, tossing) {
  if (tossing) {
    c.tossArm.rotation.set(-2.9, 0, 0.1);
    c.racketArm.rotation.set(-2.6, 0.3, -0.6);
    c.torso.rotation.x = -0.15;
  } else {
    c.tossArm.rotation.set(-0.9, 0, 0.2);
    c.racketArm.rotation.set(-0.7, -0.5, 0);
  }
}

function poseCelebrate(c, t) {
  c.arms.forEach((arm, i) => arm.rotation.set(-2.9 + Math.sin(t * 12) * 0.15, 0, (i === 0 ? -1 : 1) * 0.35));
  c.body.position.y += Math.abs(Math.sin(t * 7)) * 0.28;
  c.head.rotation.x = -0.25;
}

function poseSad(c) {
  c.torso.rotation.x = 0.4;
  c.head.rotation.x = 0.5;
  c.arms.forEach((arm, i) => arm.rotation.set(0.1, 0, (i === 0 ? -1 : 1) * 0.05));
}
