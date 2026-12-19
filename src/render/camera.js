import * as THREE from 'three';
import { clamp } from '../utils.js';

// A long lens from well back, so the far half of the court stays wide; the downward angle is fitted to the screen shape on resize.
// Wide phone screens get a shallower angle so the court is shorter on screen and can be drawn bigger.
const WIDE = { aspect: 2.1, pitch: THREE.MathUtils.degToRad(17) };
const SQUARE = { aspect: 1.3, pitch: THREE.MathUtils.degToRad(30) };
const FOV = 18;
const TAN_HALF_FOV = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
// The overview (title screen) shows both baselines, the doubles alleys and the far player's head.
const OVERVIEW_POINTS = [
  { x: -6, y: 0, z: 14.8 }, { x: 6, y: 0, z: 14.8 },
  { x: -5.8, y: 2.5, z: -13.6 }, { x: 5.8, y: 2.5, z: -13.6 },
];
// Screen limits in normalised device coordinates; the top leaves room for the scoreboard, or less once it is hidden.
const TOP = 0.72;
const TOP_CLEAR = 0.92;
const BOTTOM = -0.95;
const SIDE = 0.94;

// In play the camera gets this much closer than the overview when the action is near the human.
const CLOSEST = 0.7;
// Where spare screen height goes: 0 keeps the tracked points at the bottom, 1 at the top.
const TRACK_BIAS = 0.03;
const MAX_PAN_X = 2.6;
// Once the AI's shot is past this z the AI drops out of frame and the camera closes in on the human.
const INCOMING_Z = -3;
// The human can move this far (m) from where the camera last settled before the framing changes.
const DEAD_ZONE = 0.5;
// Space always kept above the ball, so ordinary bounces don't move the camera; only lobs do.
const HEADROOM = 2.3;
const AI_FADE_TIME = 0.6;
// Spring settle times (s). Zooming out is quicker so the ball never leaves the screen.
const PAN_TIME = 0.3;
const ZOOM_IN_TIME = 0.45;
const ZOOM_OUT_TIME = 0.2;

function pitchFor(aspect) {
  const t = clamp((aspect - SQUARE.aspect) / (WIDE.aspect - SQUARE.aspect), 0, 1);
  return THREE.MathUtils.lerp(SQUARE.pitch, WIDE.pitch, t);
}

// Range of aim z that keeps every point between BOTTOM and TOP at this distance (closed form for a pitched camera).
function aimRange(points, distance, lens, top) {
  const { sin, cos } = lens;
  let low = -Infinity;
  let high = Infinity;
  for (const p of points) {
    const depth = distance - p.y * sin;
    const offsetAt = (ndc) => (ndc * TAN_HALF_FOV * depth - p.y * cos) / (ndc * TAN_HALF_FOV * cos - sin);
    low = Math.max(low, p.z - offsetAt(BOTTOM));
    high = Math.min(high, p.z - offsetAt(top));
  }
  return { low, high };
}

function fitsSideways(points, x, z, distance, lens) {
  return points.every((p) => {
    const depth = distance - p.y * lens.sin - (p.z - z) * lens.cos;
    return Math.abs(p.x - x) <= SIDE * TAN_HALF_FOV * lens.aspect * depth;
  });
}

// Aim z for these points at this distance, or null if they don't all fit on screen.
function aimAt(points, x, distance, lens, bias, top) {
  const { low, high } = aimRange(points, distance, lens, top);
  if (low > high) return null;
  const z = low + (high - low) * bias;
  return fitsSideways(points, x, z, distance, lens) ? z : null;
}

// Closest framing (between minDistance and maxDistance) that keeps every point on screen.
export function frame(points, x, lens, minDistance, maxDistance, bias, top = TOP) {
  const closeZ = aimAt(points, x, minDistance, lens, bias, top);
  if (closeZ !== null) return { x, z: closeZ, distance: minDistance };
  if (aimAt(points, x, maxDistance, lens, bias, top) === null) {
    const { low, high } = aimRange(points, maxDistance, lens, top);
    return { x, z: (low + high) / 2, distance: maxDistance };
  }
  let near = minDistance;
  let far = maxDistance;
  for (let i = 0; i < 18; i++) {
    const mid = (near + far) / 2;
    if (aimAt(points, x, mid, lens, bias, top) === null) near = mid;
    else far = mid;
  }
  return { x, z: aimAt(points, x, far, lens, bias, top), distance: far };
}

export function createTracker() {
  return { anchor: null, aiWeight: 1 };
}

// What the camera must keep in view: the area around the human, the ball, and the AI unless its shot is on its way to the human.
// Every point moves continuously, so the framing never jumps mid-rally.
export function trackedPoints(tracker, game, dt) {
  const human = game.players[0];
  const ai = game.players[1];
  const ball = game.ball;

  tracker.anchor ??= { x: human.x, z: human.z };
  const anchor = tracker.anchor;
  anchor.x = clamp(anchor.x, human.x - DEAD_ZONE, human.x + DEAD_ZONE);
  anchor.z = clamp(anchor.z, human.z - DEAD_ZONE, human.z + DEAD_ZONE);
  const points = [];
  for (const x of [anchor.x - DEAD_ZONE, anchor.x + DEAD_ZONE]) {
    points.push({ x, y: 0, z: anchor.z + DEAD_ZONE + 0.6 }, { x, y: 2.3, z: anchor.z - DEAD_ZONE });
  }

  const ballX = clamp(ball.x, -9, 9);
  const ballZ = clamp(ball.z, -16, 17);
  points.push({ x: ballX, y: clamp(ball.y, HEADROOM, 6), z: ballZ }, { x: ballX, y: 0, z: ballZ });

  // The AI fades out of the framing by sliding its points onto the ball's.
  const incoming = game.phase === 'rally' && game.rally.lastHitter === 1 && ball.z > INCOMING_Z;
  tracker.aiWeight = clamp(tracker.aiWeight + (incoming ? -dt : dt) / AI_FADE_TIME, 0, 1);
  const weight = THREE.MathUtils.smoothstep(tracker.aiWeight, 0, 1);
  const aiX = THREE.MathUtils.lerp(ballX, ai.x, weight);
  const aiZ = THREE.MathUtils.lerp(ballZ, ai.z, weight);
  points.push({ x: aiX, y: 0, z: aiZ }, { x: aiX, y: HEADROOM, z: aiZ });
  return points;
}

function panFor(points) {
  const xs = points.map((p) => p.x);
  return clamp((Math.min(...xs) + Math.max(...xs)) / 2, -MAX_PAN_X, MAX_PAN_X);
}

function place(camera) {
  const { x, z, distance, lens } = camera.userData;
  camera.position.set(x, distance * lens.sin, z + distance * lens.cos);
  camera.lookAt(x, 0, z);
  camera.updateMatrixWorld();
}

export function createCamera() {
  const camera = new THREE.PerspectiveCamera(FOV, 16 / 9, 0.5, 500);
  resizeCamera(camera, 16, 9);
  Object.assign(camera.userData, camera.userData.overview, { speedX: 0, speedZ: 0, speedDistance: 0 });
  place(camera);
  return camera;
}

// Fits the overview to this screen shape; play framings are fitted each frame from it.
export function resizeCamera(camera, width, height) {
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  const pitch = pitchFor(camera.aspect);
  const lens = { sin: Math.sin(pitch), cos: Math.cos(pitch), aspect: camera.aspect };
  camera.userData.lens = lens;
  camera.userData.overview = frame(OVERVIEW_POINTS, 0, lens, 5, 250, 0.5);
  if (camera.userData.distance === undefined) Object.assign(camera.userData, camera.userData.overview);
  place(camera);
}

// Critically damped spring: reaches the target in about `time` seconds without overshoot or sudden speed changes.
function spring(data, key, speedKey, target, time, dt) {
  const omega = 2 / time;
  const x = omega * dt;
  const decay = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const offset = data[key] - target;
  const push = (data[speedKey] + omega * offset) * dt;
  data[speedKey] = (data[speedKey] - omega * push) * decay;
  data[key] = target + (offset + push) * decay;
}

// Pans and zooms toward the closest framing of the points (null = overview). `clear` uses the scoreboard's space too.
export function updateCamera(camera, points, dt, clear = false) {
  const data = camera.userData;
  const { overview, lens } = data;
  const goal = points
    ? frame(points, panFor(points), lens, overview.distance * CLOSEST, overview.distance * 1.15, TRACK_BIAS, clear ? TOP_CLEAR : TOP)
    : overview;
  spring(data, 'x', 'speedX', goal.x, PAN_TIME, dt);
  spring(data, 'z', 'speedZ', goal.z, PAN_TIME, dt);
  spring(data, 'distance', 'speedDistance', goal.distance, goal.distance > data.distance ? ZOOM_OUT_TIME : ZOOM_IN_TIME, dt);
  place(camera);
}
