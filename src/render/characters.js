// Two original low-poly characters built from primitives, with procedural animation.
import * as THREE from 'three';
import { vertexColored, mergeColored } from './geometry.js';
import { toon, outline } from './toon.js';

export const LOOKS = {
  zip: { scale: 0.95, shirt: '#ff8a3d', shorts: '#1f6f78', skin: '#f2c29b', hair: '#3b2416', band: '#d4f03c', shoes: '#f4f1e8', legLength: 0.6, armLength: 0.5, hairStyle: 'spikes' },
  bolt: { scale: 1.12, shirt: '#8b5cf6', shorts: '#f4f1e8', skin: '#a8714f', hair: '#14110f', band: '#ff5f8f', shoes: '#ff5f8f', legLength: 0.72, armLength: 0.58, hairStyle: 'flattop' },
};

// Oversized heads, hands and shoes give the chunky cartoon proportions.
const HEAD_SCALE = 1.5;
const HAND_RADIUS = 0.1;

const toonColored = () => toon({ vertexColors: true });
const part = (geometry, material) => outline(new THREE.Mesh(geometry, material));

function legGeometry(look) {
  const leg = vertexColored(new THREE.BoxGeometry(0.17, look.legLength, 0.19).translate(0, -look.legLength / 2, 0), look.skin);
  const shoe = vertexColored(new THREE.BoxGeometry(0.24, 0.14, 0.34).translate(0, -look.legLength + 0.02, 0.06), look.shoes);
  return mergeColored([leg, shoe]);
}

function armGeometry(look) {
  const sleeve = vertexColored(new THREE.BoxGeometry(0.16, 0.2, 0.16).translate(0, -0.08, 0), look.shirt);
  const arm = vertexColored(new THREE.BoxGeometry(0.12, look.armLength, 0.12).translate(0, -look.armLength / 2, 0), look.skin);
  const hand = vertexColored(new THREE.IcosahedronGeometry(HAND_RADIUS, 1).translate(0, -look.armLength, 0), '#fbf6ea');
  return mergeColored([sleeve, arm, hand]);
}

function racketGeometry() {
  const handle = vertexColored(new THREE.CylinderGeometry(0.025, 0.03, 0.26, 6).translate(0, -0.13, 0), '#2b2b2b');
  const frame = vertexColored(new THREE.TorusGeometry(0.15, 0.022, 5, 14).scale(1, 1.25, 1).translate(0, -0.46, 0), '#f25f5c');
  const strings = vertexColored(new THREE.CircleGeometry(0.14, 12).scale(1, 1.25, 1).translate(0, -0.46, 0), '#f4f1e8');
  return mergeColored([handle, frame, strings]);
}

export function createCharacter(key) {
  const look = LOOKS[key];
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.scale.setScalar(look.scale);
  root.add(body);

  const legGeo = legGeometry(look);
  const limbMat = toonColored();
  const legs = [-1, 1].map((s) => {
    const pivot = new THREE.Group();
    pivot.position.set(s * 0.12, look.legLength, 0);
    pivot.add(part(legGeo, limbMat));
    body.add(pivot);
    return pivot;
  });

  const torso = new THREE.Group();
  torso.position.y = look.legLength;
  body.add(torso);
  const shorts = vertexColored(new THREE.BoxGeometry(0.44, 0.22, 0.3).translate(0, 0.05, 0), look.shorts);
  const shirt = vertexColored(new THREE.BoxGeometry(0.48, 0.5, 0.32).translate(0, 0.38, 0), look.shirt);
  torso.add(part(mergeColored([shorts, shirt]), limbMat));

  const head = new THREE.Group();
  head.position.y = 0.92;
  head.scale.setScalar(HEAD_SCALE);
  torso.add(head);
  head.add(part(new THREE.IcosahedronGeometry(0.2, 2), toon({ color: look.skin })));
  head.add(new THREE.Mesh(hairGeometry(look), toonColored()));

  const armGeo = armGeometry(look);
  const arms = [-1, 1].map((s) => {
    const pivot = new THREE.Group();
    pivot.rotation.order = 'YXZ';
    pivot.position.set(s * 0.31, 0.6, 0);
    pivot.add(part(armGeo, limbMat));
    torso.add(pivot);
    return pivot;
  });
  // Racket in the right hand. The character faces +z, so its right side is -x.
  const racketArm = arms[0];
  const racket = new THREE.Mesh(racketGeometry(), toon({ vertexColors: true, side: THREE.DoubleSide }));
  racket.position.y = -look.armLength;
  racket.rotation.x = -0.4;
  racketArm.add(racket);

  // Everything but the ink outlines throws a shadow.
  root.traverse((object) => {
    if (object.isMesh && object.material.side !== THREE.BackSide) object.castShadow = true;
  });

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
    // Joints eased toward their pose each frame; the legs come first and follow faster.
    joints: [...legs, torso, head, ...arms],
    shown: null,
    yaw: null,
    lunge: { x: 0, z: 0, time: 99 },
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
  return mergeColored(parts);
}

const SWING_DURATION = 0.34;
// Fraction of the stroke already done at contact: the swing is triggered at contact, so it starts there.
const CONTACT_POINT = 0.15;
const LUNGE_DURATION = 0.32;
const LUNGE_PEAK = 0.2;
const ARM_REACH = 0.75;
const MAX_LUNGE = 1.0;
// Ground covered (m) by one full run cycle, so the feet keep pace with the court.
const CYCLE_LENGTH = 2.6;
const POSE_RATE = 16;
const SNAP_RATE = 70;
const SNAP_TIME = 0.07;
const LEG_RATE = 40;
const TURN_RATE = 12;
const MAX_TURN = 1.0;
const DIVE_PITCH = 1.4;
const DIVE_DROP = 0.12;
const DIVE_RISE = 0.25;

// Makes the character step out to a ball it hit from beyond arm's length, then recover.
export function startLunge(c, player, ballX, ballZ) {
  const dx = ballX - player.x;
  const dz = ballZ - player.z;
  const distance = Math.hypot(dx, dz);
  const step = THREE.MathUtils.clamp(distance - ARM_REACH, 0, MAX_LUNGE) / (distance || 1);
  c.lunge = { x: dx * step, z: dz * step, time: 0 };
}

function lungeAmount(time) {
  const t = time / LUNGE_DURATION;
  if (t >= 1) return 0;
  if (t < LUNGE_PEAK) return t / LUNGE_PEAK;
  return 1 - THREE.MathUtils.smoothstep(t, LUNGE_PEAK, 1);
}

// 1 while stretched out on the ground, easing in as the dive starts and out as the player gets up.
function diveAmount(time, recovery) {
  if (time >= recovery) return 0;
  const { smoothstep } = THREE.MathUtils;
  return smoothstep(time, 0, DIVE_DROP) * (1 - smoothstep(time, recovery - DIVE_RISE, recovery));
}

// Poses the character for this frame. `facing` is +1 when facing +z (far player), -1 when facing -z.
export function animateCharacter(c, player, ctx) {
  const { x, z, facing, dt } = ctx;
  c.lunge.time += dt;
  const reach = lungeAmount(c.lunge.time);
  c.root.position.set(x + c.lunge.x * reach, 0, z + c.lunge.z * reach);

  // Turn into the run, up to MAX_TURN, and backpedal instead of turning away from the net.
  const speed = Math.hypot(player.vx, player.vz);
  const forward = player.vz * facing;
  const sideways = player.vx * facing;
  const turn = THREE.MathUtils.clamp(Math.atan2(sideways, Math.abs(forward) + 2), -MAX_TURN, MAX_TURN) * Math.min(1, speed / 3);
  c.yaw ??= turn;
  c.yaw += (turn - c.yaw) * (1 - Math.exp(-TURN_RATE * dt));
  // A dive points the whole body at the ball straight away.
  const dive = diveAmount(player.diveTime, ctx.diveRecovery);
  if (dive > 0 && player.diveTime < DIVE_DROP) c.yaw = Math.atan2(player.diveX * facing, player.diveZ * facing);
  c.body.rotation.x = DIVE_PITCH * dive;
  c.root.rotation.y = (facing > 0 ? 0 : Math.PI) + c.yaw;
  const backpedal = forward < -Math.abs(sideways);
  c.runPhase += dt * speed * ((Math.PI * 2) / CYCLE_LENGTH) * (backpedal ? -1 : 1);

  poseCharacter(c, player, ctx, speed, dive);
  blendPose(c, player.swingTime < SNAP_TIME ? SNAP_RATE : POSE_RATE, dt);
}

// Eases every joint from where it was drawn last frame toward this frame's pose.
function blendPose(c, rate, dt) {
  c.shown ??= c.joints.map((joint) => joint.rotation.clone());
  const blend = 1 - Math.exp(-rate * dt);
  const legBlend = 1 - Math.exp(-LEG_RATE * dt);
  c.joints.forEach((joint, i) => {
    const shown = c.shown[i];
    const amount = i < c.legs.length ? legBlend : blend;
    shown.x += (joint.rotation.x - shown.x) * amount;
    shown.y += (joint.rotation.y - shown.y) * amount;
    shown.z += (joint.rotation.z - shown.z) * amount;
    joint.rotation.set(shown.x, shown.y, shown.z);
  });
}

function poseCharacter(c, player, ctx, speed, dive) {
  const { x, facing, ballX, phase, serving, time, preparing } = ctx;
  const swinging = player.swingTime < SWING_DURATION;
  const justSwung = player.swingCount !== c.lastSwingCount;
  c.lastSwingCount = player.swingCount;
  // Forehand when the ball is on the character's right-hand side. Fixed once the swing starts.
  if (justSwung || (!swinging && (preparing || player.charging) && Math.abs(ballX - x) > 0.2)) {
    c.swingSide = (facing < 0 ? ballX >= x : ballX <= x) ? 1 : -1;
  }

  // Reset to a ready stance.
  const crouch = player.charging ? 0.12 : 0.05;
  c.body.position.y = -crouch * c.look.scale;
  c.torso.rotation.set(0.12, 0, 0);
  c.head.rotation.set(0, 0, 0);
  c.legs[0].rotation.set(0, 0, 0);
  c.legs[1].rotation.set(0, 0, 0);
  c.arms[0].rotation.set(-0.5, 0, -0.25);
  c.arms[1].rotation.set(-0.5, 0, 0.25);

  if (speed > 0.3) {
    const amount = Math.min(1, speed / 4);
    const swing = Math.sin(c.runPhase) * 0.9 * amount;
    c.legs[0].rotation.x = swing;
    c.legs[1].rotation.x = -swing;
    c.tossArm.rotation.x = -0.4 + swing * 0.8;
    c.body.position.y += Math.abs(Math.cos(c.runPhase)) * 0.06 * amount;
  } else {
    c.body.position.y += Math.sin(time * 3.2) * 0.015;
  }

  if (dive > 0) {
    c.body.position.y = 0.2 * dive;
    c.torso.rotation.set(0, 0, 0);
    c.head.rotation.x = -0.6;
    c.legs[0].rotation.x = 0.25;
    c.legs[1].rotation.x = -0.15;
    c.racketArm.rotation.set(-2.9, 0, -0.1);
    c.tossArm.rotation.set(-2.5, 0, 0.5);
    return;
  }

  if (player.pose === 'celebrate' && phase === 'pointOver') return poseCelebrate(c, player.poseTime);
  if (player.pose === 'sad' && phase === 'pointOver') return poseSad(c);

  if (serving) return poseServe(c, phase === 'toss');

  if (swinging) return poseSwing(c, player.swingTime / SWING_DURATION, player.swingType);

  if (player.charging) {
    c.racketArm.rotation.set(-1.0, -1.6 * c.swingSide, 0);
    c.torso.rotation.y = 0.5 * c.swingSide;
    return;
  }
  // Racket drawn back as the ball arrives, so the swing starts from a wind-up.
  if (preparing) {
    c.racketArm.rotation.set(-1.35, c.swingSide > 0 ? -2.7 : 2.6, 0);
    c.torso.rotation.y = -0.6 * c.swingSide;
  }
}

function poseSwing(c, t, type) {
  const full = 1 - (1 - t) ** 2;
  const overhead = type === 'serve' || type === 'smash';
  const ease = overhead ? full : CONTACT_POINT + (1 - CONTACT_POINT) * full;
  if (overhead) {
    c.racketArm.rotation.set(-2.9 + ease * 3.6, 0, 0);
    c.torso.rotation.x = 0.1 + ease * 0.3;
    return;
  }
  const side = c.swingSide;
  const pitch = type === 'topspin' ? -0.6 - ease * 1.2 : type === 'slice' ? -1.9 + ease * 1.0 : -1.35;
  const yaw = side > 0 ? -2.1 + ease * 3.4 : 2.0 - ease * 3.2;
  c.racketArm.rotation.set(pitch, yaw, 0);
  c.torso.rotation.y = -side * (0.6 - ease * 1.2);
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
