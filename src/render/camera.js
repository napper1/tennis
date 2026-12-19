import * as THREE from 'three';

const BASE = new THREE.Vector3(0, 7.8, 23.0);
const TARGET = new THREE.Vector3(0, 0, 3.4);

export function createCamera() {
  const camera = new THREE.PerspectiveCamera(44, 16 / 9, 0.5, 200);
  camera.position.copy(BASE);
  camera.lookAt(TARGET);
  camera.userData.followX = 0;
  return camera;
}

export function resizeCamera(camera, width, height) {
  camera.aspect = width / height;
  // Narrow screens need a wider vertical view to keep the court sidelines in frame.
  camera.fov = camera.aspect < 1.5 ? 54 : 44;
  camera.updateProjectionMatrix();
}

// Gentle follow of the ball's x so the view feels alive (stays within a couple of degrees).
export function updateCamera(camera, ballX, dt) {
  const goal = THREE.MathUtils.clamp(ballX * 0.18, -1.1, 1.1);
  camera.userData.followX += (goal - camera.userData.followX) * Math.min(1, dt * 2.5);
  const x = camera.userData.followX;
  camera.position.set(BASE.x + x, BASE.y, BASE.z);
  camera.lookAt(TARGET.x + x * 0.6, TARGET.y, TARGET.z);
}
