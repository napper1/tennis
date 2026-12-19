import * as THREE from 'three';

// The lens is fixed; the downward angle, distance and aim are fitted to the screen shape on resize.
// Wide phone screens get a shallower angle so the court is shorter on screen and can be drawn bigger.
const WIDE = { aspect: 2.1, pitch: THREE.MathUtils.degToRad(27) };
const SQUARE = { aspect: 1.3, pitch: THREE.MathUtils.degToRad(32) };
const FOV = 40;
// What must stay in view: behind the near baseline at ground level, and the far player's head.
const NEAR_POINTS = [new THREE.Vector3(-6, 0, 14.8), new THREE.Vector3(6, 0, 14.8)];
const FAR_POINTS = [new THREE.Vector3(-5.8, 2.3, -13.6), new THREE.Vector3(5.8, 2.3, -13.6)];
// Screen limits in normalised device coordinates; the top leaves room for the scoreboard.
const TOP = 0.72;
const BOTTOM = -0.95;
const SIDE = 0.94;

const point = new THREE.Vector3();

function pitchFor(aspect) {
  const t = THREE.MathUtils.clamp((aspect - SQUARE.aspect) / (WIDE.aspect - SQUARE.aspect), 0, 1);
  return THREE.MathUtils.lerp(SQUARE.pitch, WIDE.pitch, t);
}

function place(camera, distance, targetZ, offsetX = 0) {
  const pitch = camera.userData.pitch;
  camera.position.set(offsetX, distance * Math.sin(pitch), targetZ + distance * Math.cos(pitch));
  camera.lookAt(offsetX * 0.6, 0, targetZ);
  camera.updateMatrixWorld();
}

function project(camera, p) {
  return point.copy(p).project(camera);
}

// Slack left at the top and bottom of the screen for a given camera placement.
function verticalSlack(camera, distance, targetZ) {
  place(camera, distance, targetZ);
  const top = Math.max(...FAR_POINTS.map((p) => project(camera, p).y));
  const bottom = Math.min(...NEAR_POINTS.map((p) => project(camera, p).y));
  return { top: TOP - top, bottom: bottom - BOTTOM };
}

// Aims so the top and bottom have equal slack, then reports whether everything fits.
function fitsAt(camera, distance) {
  let low = -12;
  let high = 16;
  for (let i = 0; i < 30; i++) {
    const mid = (low + high) / 2;
    const { top, bottom } = verticalSlack(camera, distance, mid);
    // Too little room at the top: aim further away (smaller z) to move the court down the screen.
    if (top < bottom) high = mid;
    else low = mid;
  }
  const targetZ = (low + high) / 2;
  const { top, bottom } = verticalSlack(camera, distance, targetZ);
  const side = Math.max(...[...NEAR_POINTS, ...FAR_POINTS].map((p) => Math.abs(project(camera, p).x)));
  return { targetZ, fits: top >= 0 && bottom >= 0 && side <= SIDE };
}

export function createCamera() {
  const camera = new THREE.PerspectiveCamera(FOV, 16 / 9, 0.5, 200);
  camera.userData.followX = 0;
  resizeCamera(camera, 16, 9);
  return camera;
}

// Moves the camera as close as possible while the whole court still fits on this screen shape.
export function resizeCamera(camera, width, height) {
  camera.aspect = width / height;
  camera.userData.pitch = pitchFor(camera.aspect);
  camera.updateProjectionMatrix();
  let near = 5;
  let far = 80;
  for (let i = 0; i < 30; i++) {
    const mid = (near + far) / 2;
    if (fitsAt(camera, mid).fits) far = mid;
    else near = mid;
  }
  camera.userData.distance = far;
  camera.userData.targetZ = fitsAt(camera, far).targetZ;
  place(camera, far, camera.userData.targetZ, camera.userData.followX);
}

// Gentle sideways follow of the ball so the view feels alive.
export function updateCamera(camera, ballX, dt) {
  const goal = THREE.MathUtils.clamp(ballX * 0.18, -1.1, 1.1);
  camera.userData.followX += (goal - camera.userData.followX) * Math.min(1, dt * 2.5);
  place(camera, camera.userData.distance, camera.userData.targetZ, camera.userData.followX);
}
