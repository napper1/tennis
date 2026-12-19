import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { createCamera, resizeCamera, updateCamera } from '../../src/render/camera.js';

function settledCamera(width, height, points) {
  const camera = createCamera();
  resizeCamera(camera, width, height);
  for (let i = 0; i < 600; i++) updateCamera(camera, points, 1 / 60);
  return camera;
}

function screenPosition(camera, p) {
  return new THREE.Vector3(p.x, p.y, p.z).project(camera);
}

describe('follow camera', () => {
  const humanAtBaseline = [{ x: 2, y: 0, z: 13.2 }, { x: 2, y: 2.1, z: 12 }];
  const ballNearHuman = [{ x: 1, y: 1, z: 9 }, { x: 1, y: 0, z: 9 }];
  const aiAtFarBaseline = [{ x: -1, y: 0, z: -13 }, { x: -1, y: 2.3, z: -13 }];

  for (const [width, height] of [[844, 390], [390, 844], [1000, 760]]) {
    it(`keeps every tracked point on a ${width}x${height} screen`, () => {
      const points = [...humanAtBaseline, ...ballNearHuman, ...aiAtFarBaseline];
      const camera = settledCamera(width, height, points);
      for (const p of points) {
        const ndc = screenPosition(camera, p);
        expect(Math.abs(ndc.x)).toBeLessThanOrEqual(0.95);
        expect(ndc.y).toBeGreaterThanOrEqual(-0.96);
        expect(ndc.y).toBeLessThanOrEqual(0.73);
      }
    });
  }

  it('moves in close when the ball is coming to the human', () => {
    const wide = settledCamera(844, 390, [...humanAtBaseline, ...ballNearHuman, ...aiAtFarBaseline]);
    const close = settledCamera(844, 390, [...humanAtBaseline, ...ballNearHuman]);
    expect(close.userData.distance).toBeLessThan(wide.userData.distance * 0.9);
  });

  it('shows the whole court when nothing is tracked', () => {
    const camera = settledCamera(844, 390, null);
    expect(camera.userData.distance).toBeCloseTo(camera.userData.overview.distance);
  });
});
