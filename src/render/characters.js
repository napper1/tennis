// The two players: box figures from the shared rig, with procedural animation.
import * as THREE from 'three';
import { buildFigure, buildRacket } from './rig.js';

export const LOOKS = {
  zip: {
    skin: '#f0c29b', hair: 'short', hairColor: '#5b3a29', mood: 'smile', accessory: 'visor', accessoryColor: '#d8f04a',
    top: '#f28c38', topKind: 'polo', collar: '#fbf4de', sleeveLength: 22, band: '#d8f04a', back: { name: 'ZIP', number: '7' },
    bottom: '#1f5a66', shortLength: 22, shortStripe: '#ffffff', sockStripe: '#f28c38', shoe: '#ffffff', sole: '#f28c38',
    racket: { frame: '#e8553f', grip: '#2b2a3a' },
  },
  bolt: {
    skin: '#8a5a3c', hair: 'hightop', hairColor: '#1d1620', mood: 'smile', cheek: '#d4607a',
    accessory: 'headband', accessoryColor: '#f27bb5', accessoryStripe: '#ffffff',
    top: '#7c4ddb', topKind: 'tank', sideStripe: '#ffffff', sleeveLength: 8, band: '#f27bb5',
    skirt: { color: '#ffffff', length: 26, trim: '#7c4ddb' }, sockStripe: '#7c4ddb', shoe: '#f27bb5', sole: '#ffffff',
    racket: { frame: '#7c4ddb', grip: '#2b2a3a' },
  },
};

// `overrides` replaces parts of the base look: gear for the player, a ladder opponent's outfit for the far side.
export function createCharacter(key, overrides = null) {
  const look = { ...LOOKS[key], ...overrides };
  const figure = buildFigure(look);
  // Racket in the right hand, tipped forward off the line of the forearm.
  const racket = buildRacket({ ...look.racket, strings: look.strings });
  racket.rotation.x = -0.4;
  figure.elbows[0].add(racket);
  return {
    ...figure,
    racketArm: figure.arms[0],
    tossArm: figure.arms[1],
    // Joints eased toward their pose each frame; the legs come first and follow faster.
    joints: [...figure.legs, figure.torso, figure.head, ...figure.arms, ...figure.elbows],
    shown: null,
    yaw: null,
    lunge: { x: 0, z: 0, time: 99 },
    runPhase: 0,
    lastSwingCount: 0,
    swingSide: 1,
  };
}

// World position of a ball held in the off hand.
export function heldBallPosition(c, target) {
  c.root.updateMatrixWorld(true);
  return c.elbows[1].localToWorld(target.set(0, -0.46, 0.03));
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
  c.body.position.y = -crouch;
  c.torso.rotation.set(0.12, 0, 0);
  c.head.rotation.set(0, 0, 0);
  c.legs[0].rotation.set(0, 0, -0.1);
  c.legs[1].rotation.set(0, 0, 0.1);
  c.racketArm.rotation.set(-0.2, 0, -0.45);
  c.tossArm.rotation.set(-0.3, 0, 0.3);
  bendElbows(c, -2.1, -0.6);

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
    bendElbows(c, 0, -0.2);
    return;
  }

  if (player.pose === 'celebrate' && phase === 'pointOver') return poseCelebrate(c, player.poseTime);
  if (player.pose === 'sad' && phase === 'pointOver') return poseSad(c);

  if (serving) return poseServe(c, phase === 'toss');

  if (swinging) return poseSwing(c, player.swingTime / SWING_DURATION, player.swingType);

  if (player.charging) {
    c.racketArm.rotation.set(-1.0, -1.6 * c.swingSide, 0);
    bendElbows(c, -0.4, -0.6);
    c.torso.rotation.y = 0.5 * c.swingSide;
    return;
  }
  // Racket drawn back as the ball arrives, so the swing starts from a wind-up.
  if (preparing) {
    c.racketArm.rotation.set(-1.35, c.swingSide > 0 ? -2.7 : 2.6, 0);
    bendElbows(c, -0.5, -0.6);
    c.torso.rotation.y = -0.6 * c.swingSide;
  }
}

// Elbow bends for the racket arm and the off arm; 0 is a straight arm.
function bendElbows(c, racket, off) {
  c.elbows[0].rotation.set(racket, 0, 0);
  c.elbows[1].rotation.set(off, 0, 0);
}

function poseSwing(c, t, type) {
  bendElbows(c, -0.25, -0.6);
  const full = 1 - (1 - t) ** 2;
  const overhead = type === 'serve' || type === 'smash';
  const ease = overhead ? full : CONTACT_POINT + (1 - CONTACT_POINT) * full;
  if (overhead) {
    c.racketArm.rotation.set(-2.9 + ease * 3.6, 0, 0);
    c.torso.rotation.x = 0.1 + ease * 0.3;
    return;
  }
  const side = c.swingSide;
  const pitch = type === 'topspin' ? -0.6 - ease * 1.2 : type === 'slice' || type === 'drop' ? -1.9 + ease * 1.0 : -1.35;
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
    bendElbows(c, -2.2, 0);
    c.torso.rotation.x = -0.15;
  } else {
    c.tossArm.rotation.set(-0.9, 0, 0.2);
    c.racketArm.rotation.set(-0.7, -0.5, 0);
    bendElbows(c, -0.6, -0.5);
  }
}

function poseCelebrate(c, t) {
  bendElbows(c, -0.15, -0.15);
  c.arms.forEach((arm, i) => arm.rotation.set(-2.9 + Math.sin(t * 12) * 0.15, 0, (i === 0 ? -1 : 1) * 0.35));
  c.body.position.y += Math.abs(Math.sin(t * 7)) * 0.28;
  c.head.rotation.x = -0.25;
}

function poseSad(c) {
  bendElbows(c, -0.1, -0.1);
  c.torso.rotation.x = 0.4;
  c.head.rotation.x = 0.5;
  c.arms.forEach((arm, i) => arm.rotation.set(0.1, 0, (i === 0 ? -1 : 1) * 0.05));
}
