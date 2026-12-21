// Small pure helpers shared by game logic and input.

export function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

// Scales (x, y) down to unit length if it is longer than 1.
export function clampLength(x, y) {
  const length = Math.sqrt(x * x + y * y);
  return length > 1 ? [x / length, y / length] : [x, y];
}

// Eases 0..1 in and out; clamps outside that range.
export function smoothstep(amount) {
  const t = clamp(amount, 0, 1);
  return t * t * (3 - 2 * t);
}
