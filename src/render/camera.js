import * as THREE from 'three';
import { clamp } from '../utils.js';

// The lens is fixed; the downward angle is fitted to the screen shape on resize.
// Wide phone screens get a shallower angle so the court is shorter on screen and can be drawn bigger.
const WIDE = { aspect: 2.1, pitch: THREE.MathUtils.degToRad(27) };
const SQUARE = { aspect: 1.3, pitch: THREE.MathUtils.degToRad(32) };
const FOV = 40;
const TAN_HALF_FOV = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
// The overview (title screen) shows both baselines, the doubles alleys and the far player's head.
const OVERVIEW_POINTS = [
  { x: -6, y: 0, z: 14.8 }, { x: 6, y: 0, z: 14.8 },
  { x: -5.8, y: 2.3, z: -13.6 }, { x: 5.8, y: 2.3, z: -13.6 },
];
// Screen limits in normalised device coordinates; the top leaves room for the scoreboard.
const TOP = 0.72;
const BOTTOM = -0.95;
const SIDE = 0.94;

// In play the camera gets this much closer than the overview when the action is near the human.
const CLOSEST = 0.46;
// Where spare screen height goes: 0 keeps the tracked points at the bottom, 1 at the top.
const TRACK_BIAS = 0.03;
const MAX_PAN_X = 2.6;
// How far ahead (s) the camera looks along the ball's flight.
const LEAD_TIME = 0.35;
// Once the AI's shot is past this z the AI drops out of frame and the camera closes in on the human.
const INCOMING_Z = -3;
const PAN_RATE = 6;
const ZOOM_IN_RATE = 3.2;
const ZOOM_OUT_RATE = 6;

function pitchFor(aspect) {
  const t = clamp((aspect - SQUARE.aspect) / (WIDE.aspect - SQUARE.aspect), 0, 1);
  return THREE.MathUtils.lerp(SQUARE.pitch, WIDE.pitch, t);
}

// Range of aim z that keeps every point between BOTTOM and TOP at this distance (closed form for a pitched camera).
function aimRange(points, distance, lens) {
  const { sin, cos } = lens;
  let low = -Infinity;
  let high = Infinity;
  for (const p of points) {
    const depth = distance - p.y * sin;
    const offsetAt = (ndc) => (ndc * TAN_HALF_FOV * depth - p.y * cos) / (ndc * TAN_HALF_FOV * cos - sin);
    low = Math.max(low, p.z - offsetAt(BOTTOM));
    high = Math.min(high, p.z - offsetAt(TOP));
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
function aimAt(points, x, distance, lens, bias) {
  const { low, high } = aimRange(points, distance, lens);
  if (low > high) return null;
  const z = low + (high - low) * bias;
  return fitsSideways(points, x, z, distance, lens) ? z : null;
}

// Closest framing (between minDistance and maxDistance) that keeps every point on screen.
export function frame(points, x, lens, minDistance, maxDistance, bias) {
  const closeZ = aimAt(points, x, minDistance, lens, bias);
  if (closeZ !== null) return { x, z: closeZ, distance: minDistance };
  if (aimAt(points, x, maxDistance, lens, bias) === null) {
    const { low, high } = aimRange(points, maxDistance, lens);
    return { x, z: (low + high) / 2, distance: maxDistance };
  }
  let near = minDistance;
  let far = maxDistance;
  for (let i = 0; i < 18; i++) {
    const mid = (near + far) / 2;
    if (aimAt(points, x, mid, lens, bias) === null) near = mid;
    else far = mid;
  }
  return { x, z: aimAt(points, x, far, lens, bias), distance: far };
}

// What the camera must keep in view: the human always, the ball and where it's heading, and the AI unless its shot is on its way to the human.
export function trackedPoints(game, ball) {
  const human = game.players[0];
  const ai = game.players[1];
  const points = [
    { x: human.x, y: 0, z: human.z + 0.6 },
    { x: human.x, y: 2.1, z: human.z },
  ];
  const ballX = clamp(ball.x, -9, 9);
  const ballZ = clamp(ball.z, -16, 17);
  points.push({ x: ballX, y: Math.min(ball.y, 6), z: ballZ }, { x: ballX, y: 0, z: ballZ });
  if (game.phase === 'rally') {
    points.push({
      x: clamp(ball.x + ball.vx * LEAD_TIME, -9, 9),
      y: 0,
      z: clamp(ball.z + ball.vz * LEAD_TIME, -16, 17),
    });
  }
  const incoming = game.phase === 'rally' && game.rally.lastHitter === 1 && ball.z > INCOMING_Z;
  if (!incoming) points.push({ x: ai.x, y: 0, z: ai.z }, { x: ai.x, y: 2.3, z: ai.z });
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
  const camera = new THREE.PerspectiveCamera(FOV, 16 / 9, 0.5, 200);
  resizeCamera(camera, 16, 9);
  Object.assign(camera.userData, camera.userData.overview);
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
  camera.userData.overview = frame(OVERVIEW_POINTS, 0, lens, 5, 80, 0.5);
  if (camera.userData.distance === undefined) Object.assign(camera.userData, camera.userData.overview);
  place(camera);
}

// Pans and zooms toward the closest framing of the points (null = overview), easing so it never jumps.
export function updateCamera(camera, points, dt) {
  const data = camera.userData;
  const { overview, lens } = data;
  const goal = points
    ? frame(points, panFor(points), lens, overview.distance * CLOSEST, overview.distance * 1.15, TRACK_BIAS)
    : overview;
  const pan = 1 - Math.exp(-PAN_RATE * dt);
  const zoom = 1 - Math.exp(-(goal.distance > data.distance ? ZOOM_OUT_RATE : ZOOM_IN_RATE) * dt);
  data.x += (goal.x - data.x) * pan;
  data.z += (goal.z - data.z) * pan;
  data.distance += (goal.distance - data.distance) * zoom;
  place(camera);
}
