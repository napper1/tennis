// Court geometry and in/out helpers. Side 0 is the near half (z > 0), side 1 the far half (z < 0).

export function sideOfZ(z) {
  return z >= 0 ? 0 : 1;
}

// +1 for the near side, -1 for the far side: multiply by a depth to get world z.
export function sideDir(side) {
  return side === 0 ? 1 : -1;
}

export function isInCourt(x, z, side, courtCfg, ballRadius = 0) {
  return (
    sideOfZ(z) === side &&
    Math.abs(x) <= courtCfg.halfWidthSingles + ballRadius &&
    Math.abs(z) <= courtCfg.halfLength + ballRadius
  );
}

// boxSign: which half of the receiver's service area (sign of world x).
export function isInServiceBox(x, z, side, boxSign, courtCfg, ballRadius = 0) {
  const inX = x * boxSign >= -ballRadius && Math.abs(x) <= courtCfg.halfWidthSingles + ballRadius;
  return sideOfZ(z) === side && inX && Math.abs(z) <= courtCfg.serviceLine + ballRadius;
}

// Serve geometry for a point: where the server stands and which box is the target.
export function serveLayout(server, deuceCourt) {
  const serverXSign = (deuceCourt ? 1 : -1) * (server === 0 ? 1 : -1);
  return { serverXSign, boxSign: -serverXSign };
}
