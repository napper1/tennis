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
    // A swing plants the feet, then they ease back up to speed over swingSlowTime (s).
    swingSpeedFactor: 0.45,
    swingSlowTime: 0.28,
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
    // a swing ahead of an incoming ball stays live for swingBuffer (s) and connects when the ball is alongside,
    // and a swing tapped during recovery fires when it ends, if that is within inputBuffer (s).
    human: {
      reach: 2.1,
      maxHitHeight: 3.2,
      lateDive: true,
      swingBuffer: 0.35,
      inputBuffer: 0.2,
      // While power is held, the stick's left/right aims the shot instead of moving the player.
      chargeAims: true,
      // Auto-positioning: when the ball will pass within `range` (m) in the next `lookahead` (s), the player drifts
      // to the ideal hitting distance from it. `strength` caps the drift as a share of full stick, so the stick always wins;
      // `gain` is stick per metre of error; `swingBoost` scales the cap while a swing is waiting on the ball.
      // Once a ball will pass within reach in aimTime (s) the player is set: the stick only aims, and the drift does the footwork.
      assist: { range: 2.5, lookahead: 0.8, gain: 1.6, strength: 0.5, swingBoost: 1.7, aimTime: 0.3 },
    },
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
    // Wider perfect windows for the human only.
    human: { perfectWindow: 0.075, perfectWindowCharged: 0.04 },
  },

  shots: {
    flat: { speed: 22, spin: 0, depth: 9.2 },
    topspin: { speed: 20, spin: 1, depth: 9.6 },
    slice: { speed: 15.5, spin: -1, depth: 8.4 },
    // A soft, sliced touch shot that dies just over the net. `soft` shots ignore charge.
    drop: { speed: 10, spin: -1, depth: 2.4, soft: true },
    // A slice struck with the stick pulled back at least this far is a drop shot.
    dropStick: 0.5,
    // A stretched player's weak, high return that lands short and sits up. Its speed is set by flightTime (s).
    float: { flightTime: 1.9, spin: 0, depth: 5 },
    // errorScale tightens the scatter: a smash is struck from above, close in.
    smash: { speed: 33, spin: 0, depth: 8.2, errorScale: 0.5, maxAimX: 2.8 },
    // A charged winner struck onto the sideline itself (see `paint` below).
    paint: { speed: 25, spin: 0, depth: 9.4, errorScale: 0.08, maxAimX: 4.08 },
    chargeSpeedBonus: 9,
    // Full stick (or a full swipe) aims maxAimX (m) from the centre line.
    maxAimX: 3.6,
    // Angles open up at the net: from `far` (m from the net) in to `near` the widest aim grows to maxAimX here,
    // and a fully angled shot lands up to depthCut (m) shorter.
    netAngle: { near: 2.5, far: 7, maxAimX: 3.85, depthCut: 3.2 },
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

  // A perfectly timed flat or topspin shot with at least minPower charge and minAim stick paints the line,
  // if the opponent is openCourt (m) or more from that sideline: a little more than from the centre, so they must be
  // pulled the other way first. It wrong-foots the AI for freeze (s), and it rarely gets one back.
  paint: { minPower: 0.6, minAim: 0.7, openCourt: 4.3, freeze: 0.15, returnChance: 0.04, slowmoDuration: 0.35 },

  // How hard a shot is for the AI to return, 0 (comfortable) to 1 (stretched or overpowered).
  // Stretch comes from the spare time (s) its plan left to reach the ball; pace from the ball's speed (m/s) at contact.
  pressure: { comfortSlack: 0.35, slackRange: 0.6, paceFrom: 13, paceTo: 20, sitterFrom: 0.4, sitterError: 0.5 },

  // Moving the AI around pays off: over a sideways run of runFrom to runTo (m) the pressure on its shot grows to 1,
  // and it gets back to the middle ever slower (by up to its recoverySlow), leaving the other side open for the next shot.
  effort: { runFrom: 1.5, runTo: 4 },

  // A ball both fast and wide enough to push stretch + pace past 1 overwhelms the AI and can force an error.
  // whiff, net, wide and long are relative odds; the rest is how far each error strays (m, longLift in m/s).
  forcedError: { whiff: 0.45, net: 0.25, wide: 0.15, long: 0.15, whiffDelay: 0.25, netCrossHeight: 0.5, longLift: 4, wideDrift: 5 },

  match: {
    gamesToWin: 3,
    pointPause: 1.6,
    faultPause: 0.9,
    aiServeDelay: 0.7,
  },

  // AI tuning. `speed` scales player.maxSpeed; aimError is target scatter (m, sd) when comfortable,
  // growing by pressureError at full pressure; sitterChance is how often full pressure gives a floater instead;
  // forcedError is how often a fully overwhelming ball draws an error;
  // recoverySlow is the share of speed it loses getting back after a long run (see `effort`).
  difficulty: {
    easy: { reaction: 0.34, speed: 0.78, aimError: 0.7, pressureError: 1.9, sitterChance: 0.6, forcedError: 1, timingSd: 0.075, variety: 0.2, openCourt: 0.15, serveError: 0.9, recoverySlow: 0.8 },
    normal: { reaction: 0.22, speed: 0.9, aimError: 0.45, pressureError: 2.0, sitterChance: 0.45, forcedError: 0.95, timingSd: 0.05, variety: 0.45, openCourt: 0.4, serveError: 0.75, recoverySlow: 0.8 },
    hard: { reaction: 0.13, speed: 1.0, aimError: 0.35, pressureError: 1.8, sitterChance: 0.35, forcedError: 0.85, timingSd: 0.03, variety: 0.75, openCourt: 0.7, serveError: 0.45, recoverySlow: 0.6 },
  },
  // On-court aids for reading the AI's shots. contactHeight is the comfortable hitting height (m).
  assist: {
    contactHeight: 1.0,
    easy: { landing: true, contact: true, reach: true },
    normal: { landing: true, contact: false, reach: true },
    hard: { landing: false, contact: false, reach: false },
  },
  // Tour opponents, weakest first. `ai` has the same shape as a difficulty; `assist` picks the on-court aids;
  // `look` overrides the far character's default look (see render/characters.js).
  ladder: [
    {
      name: 'Pip', blurb: 'Club rookie', assist: 'easy',
      ai: { reaction: 0.34, speed: 0.78, aimError: 0.7, pressureError: 1.9, sitterChance: 0.6, forcedError: 1, timingSd: 0.075, variety: 0.2, openCourt: 0.15, serveError: 0.9, recoverySlow: 0.8 },
      look: {
        skin: '#f0c29b', hair: 'short', hairColor: '#c9772e', cheek: null, accessory: 'cap', accessoryColor: '#3fae6a', accessoryStripe: '#ffffff',
        top: '#3fae6a', topKind: 'polo', collar: '#ffffff', sideStripe: null, sleeveLength: 22, band: null,
        skirt: null, bottom: '#ffffff', shortLength: 22, shortStripe: '#3fae6a', sockStripe: '#3fae6a', shoe: '#ffffff', sole: '#3fae6a',
        racket: { frame: '#3fae6a', grip: '#2b2a3a' },
      },
    },
    {
      name: 'Dash', blurb: 'Chases everything', assist: 'normal',
      ai: { reaction: 0.26, speed: 0.98, aimError: 0.6, pressureError: 1.9, sitterChance: 0.4, forcedError: 0.9, timingSd: 0.06, variety: 0.3, openCourt: 0.2, serveError: 0.85, recoverySlow: 0.4 },
      look: {
        skin: '#c98f62', hair: 'short', hairColor: '#1d1620', cheek: null, accessoryColor: '#ffffff', accessoryStripe: '#27b3a7',
        top: '#27b3a7', band: '#ffffff',
        skirt: null, bottom: '#1f1f2a', shortLength: 18, shortStripe: '#27b3a7', sockStripe: '#27b3a7', shoe: '#ffffff', sole: '#27b3a7',
        racket: { frame: '#27b3a7', grip: '#2b2a3a' },
      },
    },
    {
      name: 'Ace', blurb: 'Big server', assist: 'normal',
      ai: { reaction: 0.22, speed: 0.9, aimError: 0.45, pressureError: 2.0, sitterChance: 0.45, forcedError: 0.95, timingSd: 0.04, variety: 0.5, openCourt: 0.45, serveError: 0.4, recoverySlow: 0.8 },
      look: {
        skin: '#f0c29b', hair: 'short', hairColor: '#e8c35a', accessory: 'visor', accessoryColor: '#ffffff',
        top: '#e2503e', topKind: 'polo', collar: '#ffffff', sideStripe: null, sleeveLength: 22, band: '#ffffff',
        skirt: { color: '#ffffff', length: 26, trim: '#e2503e' }, sockStripe: '#e2503e', shoe: '#ffffff', sole: '#e2503e',
        racket: { frame: '#e2503e', grip: '#2b2a3a' },
      },
    },
    {
      name: 'Volt', blurb: 'Hits the corners', assist: 'normal',
      ai: { reaction: 0.13, speed: 1.0, aimError: 0.35, pressureError: 1.8, sitterChance: 0.35, forcedError: 0.85, timingSd: 0.03, variety: 0.75, openCourt: 0.7, serveError: 0.45, recoverySlow: 0.6 },
      look: {
        skin: '#b07a57', hair: 'short', hairColor: '#1d1620', cheek: null, accessoryColor: '#1f1f2a', accessoryStripe: '#f5d349',
        top: '#f5d349', sideStripe: '#1f1f2a', band: '#1f1f2a',
        skirt: null, bottom: '#1f1f2a', shortLength: 22, shortStripe: '#f5d349', sockStripe: '#1f1f2a', shoe: '#1f1f2a', sole: '#f5d349',
        racket: { frame: '#f5d349', grip: '#1f1f2a' },
      },
    },
    {
      name: 'Bolt', blurb: 'Tour champion', assist: 'hard',
      ai: { reaction: 0.11, speed: 1.06, aimError: 0.3, pressureError: 1.6, sitterChance: 0.28, forcedError: 0.8, timingSd: 0.025, variety: 0.8, openCourt: 0.8, serveError: 0.4, recoverySlow: 0.5 },
    },
  ],
  // Gear tiers, unlocked at `level`. Numbers other than `level` are multipliers on the stat they name (see applyGear);
  // `look` recolours the player's character.
  gear: {
    racquet: [
      { name: 'Club Classic', level: 1, perk: 'Standard' },
      { name: 'Pop 300', level: 2, perk: '+5% power', power: 1.05, aimError: 0.95, look: { racket: { frame: '#3fb8e8', grip: '#2b2a3a' } } },
      { name: 'Thunder Pro', level: 5, perk: '+10% power, tighter aim', power: 1.1, aimError: 0.88, look: { racket: { frame: '#f5c63d', grip: '#1f1f2a' } } },
    ],
    shoes: [
      { name: 'Court Basics', level: 1, perk: 'Standard' },
      { name: 'Quicksteps', level: 3, perk: '+5% speed', speed: 1.05, accel: 1.1, look: { shoe: '#d8f04a', sole: '#1f5a66' } },
      { name: 'Jetstreams', level: 6, perk: '+10% speed, quick recovery', speed: 1.1, accel: 1.2, diveRecovery: 0.85, look: { shoe: '#ff4fa3', sole: '#ffffff' } },
    ],
    // Sidegrades: each gives something up.
    strings: [
      { name: 'Synthetic', level: 1, perk: 'Standard' },
      { name: 'Spin Bite', level: 4, perk: '+15% spin, tighter timing', spin: 1.15, sweetSpot: 0.85, look: { strings: '#d8f04a' } },
      { name: 'Feather Touch', level: 7, perk: 'Easier timing, -3% power', sweetSpot: 1.2, power: 0.97, look: { strings: '#8fe3ff' } },
    ],
  },
  // levelXp[i] is the total XP needed for level i + 1. rungBonus is per ladder rung, on a win only.
  progression: {
    levelXp: [0, 120, 300, 550, 900, 1300, 1800],
    xp: { win: 50, loss: 15, rungBonus: 15, point: 3, perfect: 2, ace: 8 },
  },
  // Scripted "competent" human stand-in used by tests and the simulation.
  competent: { reaction: 0.2, speed: 1.0, aimError: 1.2, pressureError: 0, sitterChance: 0, forcedError: 0, timingSd: 0.05, variety: 0.4, openCourt: 0.4, serveError: 0.75, recoverySlow: 0 },
};
