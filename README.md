# Rally Pop

A small arcade tennis game for mobile browsers, built with three.js. You play Zip (near side) against Bolt (AI) in a first-to-3-games match. All characters, art and sounds are original and generated in code.

## Run

```bash
npm install
npm run dev        # http://localhost:5173 (also on your LAN, for testing on a phone)
npm run build      # static build in dist/, works from any folder (relative base)
npm run preview    # serve the build locally
```

To try it on a phone, open the "Network" URL that `npm run dev` prints, with the phone on the same Wi-Fi, and hold the phone in landscape.

## Install and play offline

The build is a PWA: a service worker caches every file, so once installed it runs with no connection. `.github/workflows/deploy.yml` publishes `dist/` to GitHub Pages on every push to `main` (set the repo's Pages source to "GitHub Actions" once). Open the Pages URL on the device, then use Share → Add to Home Screen (iOS Safari) or Install app (Android Chrome). The service worker is only in the build, not in `npm run dev`.

## Controls

| Action | Touch | Desktop |
|---|---|---|
| Move | Drag on the left half (analog joystick) | WASD / arrow keys |
| Flat shot | Tap the right half | Click, or J |
| Topspin | Swipe up on the right half | Q |
| Slice | Swipe down on the right half | E |
| Drop shot | Swipe down with the joystick pulled back as the ball is struck | F (or E while holding S / down) |
| Power shot | Hold the right half, release (ring fills) | Hold Space, release |
| Aim | Hold the joystick left or right as the ball is struck (a white marker shows the target), or swipe sideways. While power is held, left/right only aims. Angles are sharper at the net | Holding A/D as the ball is struck |
| Paint the line | Hold power with the joystick fully towards the open side (the marker turns gold on the sideline), and release with perfect timing | Hold Space and A/D, release |
| Smash | Any swing at a ball above head height from inside the court | Same |
| Serve | Slide left/right along the baseline (between the centre mark and the sideline), tap to toss, tap again near the top | Same |
| Pause | Pause button (top right) | Esc or P |

### Reading the ball

- **Shadow:** the ball casts a solid, dark shadow so you can track it in the air (all difficulties).
- **Power trail:** after every hit the ball leaves a trail. The harder the shot, the longer and thicker it is; soft shots leave none. White is flat, orange topspin, blue slice, and pink a charged or perfect power shot.
- **Landing ring:** when the AI hits, an orange ring marks where the ball will bounce (Easy and Normal).
- **Hitting spot:** a lime disc marks where the ball will be at about waist height after the bounce, the place to be to hit it (Easy only).

### Attacking

Bolt places comfortable balls well but struggles under pressure: when it has to run hard to reach the ball, or the ball is coming fast (a charged shot, a smash), its shot scatters and is likely to go out. Under heavy pressure it may instead float back a weak, high ball that lands short. Moving it around builds an advantage: the further it has to run sideways, the weaker its shot and the slower it gets back to the middle, so aim at one side and then the other to open up the court. A ball that is both fast and wide, such as an angled smash, can beat it outright: it swings late and misses, or hits the net, wide or long. A smash straight at it is much easier to get back. A floater is called ("Floater!") and gets a pink landing ring and a pink spot showing where it will be at smash height, on every difficulty. Move in and swing at it above head height from inside the court to smash it: a fast, accurate overhead with slow motion, camera shake and a cheer if it wins the point.

**Painting the line** is the best shot in the game: a power shot, aimed fully at the side Bolt has left open and released with perfect timing, lands on the sideline and almost never comes back. Bolt covers both lines from the centre, so pull them to one side first. The aim marker jumps to the sideline and turns gold when it is on. Mistime it and it is an ordinary power shot.

## Test

```bash
npm test                 # Vitest unit tests: scoring, physics, court rules, AI and match flow
npm run test:e2e         # Playwright e2e (mobile landscape profile with touch), perf check, screenshots
npm run sim -- 800 --write   # headless AI-vs-AI simulation, writes docs/sim-report.md
```

The e2e tests start their own Vite server on port 5199. They use your installed **Google Chrome** (`channel: 'chrome'`), because Playwright's downloaded Chromium build can crash on recent macOS. To use Playwright's bundled Chromium instead, run `npx playwright install chromium` and then `PW_CHANNEL= npm run test:e2e`. On a machine with no GPU, set `PW_SOFTWARE_GL=1` to launch the browser with SwiftShader software WebGL, and `PERF_SKIP_FPS=1` to skip the 60 fps check (draw calls and triangles are still checked).

GitHub Actions (`.github/workflows/tests.yml`) runs the unit tests, simulation and build, then the e2e suite in Playwright's Chromium with both of those set, on every pull request and push to `main`. CI skips the full touch-only match test, which takes several minutes; run it locally before merging changes to input or match flow.

Outputs:

- `docs/sim-report.md`: rally length, ace, double-fault and net-fault rates, floaters and smash winners, and AI win rates by difficulty.
- `docs/perf-report.md`: average frame time, draw calls and triangles.
- `docs/screenshots/`: title, rally, pause and match-over screens at 844x390, and the portrait rotate prompt at 390x844.

## Tuning

Every gameplay constant is in [`src/config.js`](src/config.js):

- `ball`: gravity, drag, spin forces (`topspinDown`, `sliceLift`, `curveAccel`), bounce (`restitution`, `topspinKick`, `sliceBounce`, the `friction*` values).
- `player`: speed, acceleration, reach, swing recovery, charge time.
- `timing`: perfect windows, speed bonus or penalty, Early/Late drift, aim error, slow-motion.
- `shots`: speed, spin and target depth for flat, topspin, slice, the drop shot, the floater and the smash, charge bonus, aim range and the wider angles at the net.
- `smash`: the height and depth from which a swing becomes a smash, and its slow motion and camera shake.
- `paint`: the charge, aim and open court a line-painting winner needs, how long it wrong-foots the AI and how often the AI gets one back.
- `pressure`: how spare time and ball speed turn into AI pressure, and when floaters start.
- `effort`: how far a sideways run has to be to put pressure on the AI and slow its recovery.
- `forcedError`: how an overwhelming (fast and wide) ball beats the AI: the odds of a whiff, net, wide or long, and how far each strays.
- `serve`: toss, serve speeds and target area.
- `assist`: which ball-reading aids each difficulty shows, and the hitting height used for the hitting spot.
- `difficulty.easy|normal|hard`: AI reaction delay, speed (fraction of the player's), aim error when comfortable and extra error under pressure, chance of floating a ball under pressure, chance of a forced error, timing spread, shot variety, how often it aims at the open court and how much a long run slows its recovery.
- `competent`: the scripted "competent player" used by tests and the simulation.

After changing values, run `npm run sim -- 800` to check rally length and win rates, then `npm test`.

## Debug hook (dev builds only)

`window.__game` exists only under `npm run dev`:

| Function | Purpose |
|---|---|
| `getState()` | Plain snapshot of phase, score, ball, players, rally and stats |
| `step(n)` | Advance n fixed steps (1/120 s each); returns the state |
| `setSeed(n)` | Reseed the game's RNG |
| `setInput(partial)` | e.g. `{ moveX: 1 }`, `{ charging: true }`, `{ swing: 'topspin' }` or `{ swing: { type: 'flat', dx: 0.5 } }` |
| `forcePoint(winner)` | Award a point to 0 (Zip) or 1 (Bolt) |
| `setDifficulty(level)` | `'easy'`, `'normal'` or `'hard'` |
| `setTimeScale(x)` | 0 freezes real-time play (use `step`); 2 doubles the speed |
| `setAutoplay(bool)` | Let the AI play the near side too |
| `getRenderStats()`, `getPerf()` | Draw calls and triangles; average frame time since the last call |
| `start()` | Start a match (same as pressing Play) |

## Layout

```
src/
  main.js       bootstrap, render loop, debug hook
  config.js     all tunable constants
  game.js       state machine, fixed-step loop, match flow
  scoring.js    pure tennis scoring
  physics.js    ball integrator, landing prediction, shot solver
  court.js      court geometry and in/out helpers
  player.js     player movement, contact rating, shot generation
  ai.js         AI controller
  input.js      touch, mouse and keyboard to one input state
  ui.js         HUD, screens, orientation, settings
  audio.js      Web Audio synth
  rng.js        seeded RNG
  render/       scene, camera, characters, effects, view
tests/unit, tests/e2e, scripts/sim.js
```

Game logic (`game.js`, `physics.js`, `scoring.js`, `ai.js`, `player.js`, `court.js`) never imports three.js or touches the DOM, so it runs headless in Node for tests and the simulation.

Design choices are listed in [docs/decisions.md](docs/decisions.md).
