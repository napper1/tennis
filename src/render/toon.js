// Cartoon look: banded toon shading and dark ink outlines (inverted hulls).
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

const INK = '#14110f';

function bandTexture() {
  const texture = new THREE.DataTexture(new Uint8Array([110, 190, 255]), 3, 1, THREE.RedFormat);
  texture.minFilter = THREE.NearestFilter;
  texture.magFilter = THREE.NearestFilter;
  texture.needsUpdate = true;
  return texture;
}

const bands = bandTexture();

export function toon(params) {
  return new THREE.MeshToonMaterial({ gradientMap: bands, ...params });
}

// Back faces pushed out along smoothed normals, so boxes get an unbroken outline at the corners.
const outlineMaterials = new Map();
function outlineMaterial(thickness) {
  if (!outlineMaterials.has(thickness)) {
    const material = new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide });
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `vec3 transformed = position + normalize(normal) * ${thickness.toFixed(3)};`,
      );
    };
    material.customProgramCacheKey = () => `outline-${thickness}`;
    outlineMaterials.set(thickness, material);
  }
  return outlineMaterials.get(thickness);
}

function hullGeometry(geometry) {
  const hull = new THREE.BufferGeometry();
  hull.setAttribute('position', geometry.attributes.position.clone());
  if (geometry.index) hull.setIndex(geometry.index.clone());
  const merged = mergeVertices(hull);
  merged.computeVertexNormals();
  return merged;
}

// Adds an outline to a mesh, as a child so it follows the mesh's pose.
export function outline(mesh, thickness = 0.05) {
  mesh.add(new THREE.Mesh(hullGeometry(mesh.geometry), outlineMaterial(thickness)));
  return mesh;
}
