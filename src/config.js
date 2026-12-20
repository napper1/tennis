// All tunable constants. Units: metres, seconds, m/s.
export const CONFIG = {
  dt: 1 / 120,
  maxStepsPerFrame: 12,

  court: {
    halfLength: 11.885,
    halfWidthSingles: 4.115,
    halfWidthDoubles: 5.485,
    serviceLine: 6.4,
    netHeight: 0.914,
    netHalfWidth: 6.4,
  },

  ball: {
    radius: 0.05,
    // Drawn larger than real so it reads on a phone screen; physics use `radius`.
    visualRadius: 0.18,
    gravity: 9.81,
    drag: 0.008,
    topspinDown: 4.0,
    sliceLift: 3.0,
    curveAccel: 1.6,
    restitution: 0.75,
    topspinKick: 0.02,
    sliceBounce: 0.72,
    frictionFlat: 0.74,
    frictionTopspin: 0.8,
    frictionSlice: 0.62,
    spinDecayOnBounce: 0.5,
    rollSpeed: 0.6,
  },

  player: {
    maxSpeed: 6.5,
    accel: 30,
    brake: 45,
    // A swing plants the feet for a moment.
    swingSpeedFactor: 0.45,
    swingSlowTime: 0.18,
    // A swing at a ball beyond `reach` but within `diveReach` is a dive: a weak return, then time on the ground.
    diveReach: 3.0,
    diveMaxHeight: 1.4,
    diveRecovery: 0.75,
    diveFriction: 9,
    chargeSpeedFactor: 0.4,
    chargeTime: 0.9,
    swingRecovery: 0.25,
    reach: 1.75,
    // Forgiveness for the human only: a longer reach, a lunge at a ball that has gone by,
    // and a swing just ahead of an incoming ball stays live for swingBuffer (s) instead of missing.
    human: { reach: 2.1, maxHitHeight: 3.2, lateDive: true, swingBuffer: 0.25 },
    idealDistance: 0.7,
    minHitHeight: 0.08,
    maxHitHeight: 2.9,
    netGap: 0.6,
    maxX: 7.5,
    maxDepth: 15.5,
    homeBehind: 1.2,
  },

  timing: {
    perfectWindow: 0.05,
    perfectWindowCharged: 0.025,
    perfectSpeed: 1.1,
    offSpeed: 0.85,
    diveSpeed: 0.85,
    offDrift: 1.4,
    baseAimError: 0.3,
    offAimError: 0.6,
    qualityAimError: 0.9,
    slowmoDuration: 0.08,
    slowmoScale: 0.25,
  },

  shots: {
    flat: { speed: 22, spin: 0, depth: 9.2 },
    topspin: { speed: 20, spin: 1, depth: 9.6 },
    slice: { speed: 15.5, spin: -1, depth: 8.4 },
    // A stretched player's weak, high return that lands short and sits up. Its speed is set by flightTime (s).
    float: { flightTime: 1.9, spin: 0, depth: 5 },
    // errorScale tightens the scatter: a smash is struck from above, close in.
    smash: { speed: 33, spin: 0, depth: 8.2, errorScale: 0.5, maxAimX: 2.8 },
    chargeSpeedBonus: 9,
    aimGain: 2.4,
    swipeGain: 2.6,
    maxAimX: 3.6,
    minNetClearance: 0.12,
    launchHeightError: 0.5,
  },

  serve: {
    tossHeight: 1.4,
    tossSpeed: 5.6,
    perfectWindow: 0.07,
    hitWindow: 0.38,
    minTossHeight: 1.1,
    speeds: { flat: 25, topspin: 20, slice: 19 },
    depth: 5.1,
    xMin: 0.6,
    xMax: 3.3,
    serverX: 1.0,
    // Before the toss the server may slide sideways between the centre mark and the singles sideline.
    zoneInner: 0.3,
    zoneOuter: 3.9,
    behindBaseline: 0.4,
    receiverX: 2.4,
    receiverBehind: 1.2,
  },

  // Any rally swing at a ball this high, from inside this depth (m from the net), is a smash.
  smash: { minHeight: 1.9, maxDepth: 10.5, slowmoDuration: 0.3, shake: 0.25 },

  // How hard a shot is for the AI to return, 0 (comfortable) to 1 (stretched or overpowered).
  // Stretch comes from the spare time (s) its plan left to reach the ball; pace from the ball's speed (m/s) at contact.
  pressure: { comfortSlack: 0.35, slackRange: 0.6, paceFrom: 13, paceTo: 20, sitterFrom: 0.4, sitterError: 0.5 },

  match: {
    gamesToWin: 3,
    pointPause: 1.6,
    faultPause: 0.9,
    aiServeDelay: 0.7,
  },

  // AI tuning. `speed` scales player.maxSpeed; aimError is target scatter (m, sd) when comfortable,
  // growing by pressureError at full pressure; sitterChance is how often full pressure gives a floater instead.
  difficulty: {
    easy: { reaction: 0.34, speed: 0.78, aimError: 0.7, pressureError: 1.9, sitterChance: 0.6, timingSd: 0.075, variety: 0.2, openCourt: 0.15, serveError: 0.9 },
    normal: { reaction: 0.22, speed: 0.9, aimError: 0.45, pressureError: 2.0, sitterChance: 0.45, timingSd: 0.05, variety: 0.45, openCourt: 0.4, serveError: 0.75 },
    hard: { reaction: 0.13, speed: 1.0, aimError: 0.35, pressureError: 1.8, sitterChance: 0.35, timingSd: 0.03, variety: 0.75, openCourt: 0.7, serveError: 0.45 },
  },
  // On-court aids for reading the AI's shots. contactHeight is the comfortable hitting height (m).
  assist: {
    contactHeight: 1.0,
    easy: { landing: true, contact: true, reach: true },
    normal: { landing: true, contact: false, reach: true },
    hard: { landing: false, contact: false, reach: false },
  },
  // Scripted "competent" human stand-in used by tests and the simulation.
  competent: { reaction: 0.2, speed: 1.0, aimError: 1.2, pressureError: 0, sitterChance: 0, timingSd: 0.05, variety: 0.4, openCourt: 0.4, serveError: 0.75 },
};
