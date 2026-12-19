// Bootstrap: renderer, game loop, input, UI and the dev-only debug hook.
import { CONFIG } from './config.js';
import { Game } from './game.js';
import { View } from './render/view.js';
import { InputManager } from './input.js';
import { Sfx } from './audio.js';
import { UI } from './ui.js';

const canvas = document.getElementById('scene');
const game = new Game({ seed: (Date.now() & 0x7fffffff) || 1 });
const view = new View(canvas, CONFIG);
const sfx = new Sfx();
const input = new InputManager(canvas, (partial) => game.setInput(partial), document.getElementById('joystick'));
const ui = new UI({ game, sfx, input, view });

const perf = { frames: 0, total: 0 };
let last = performance.now();

function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  const alpha = game.advance(dt);
  const events = game.drainEvents();
  view.handleEvents(events, game);
  ui.handleEvents(events);
  view.render(game, alpha, dt);
  ui.update(dt);
  perf.frames++;
  perf.total += dt;
  requestAnimationFrame(frame);
}

window.addEventListener('resize', () => view.resize());
requestAnimationFrame(frame);

if (import.meta.env.DEV) {
  window.__game = {
    getState: () => game.getState(),
    step: (n = 1) => {
      for (let i = 0; i < n; i++) game.step();
      return game.getState();
    },
    setSeed: (n) => game.setSeed(n),
    setInput: (partial) => game.setInput(partial),
    forcePoint: (winner) => game.forcePoint(winner),
    setDifficulty: (level) => game.setDifficulty(level),
    setTimeScale: (x) => { game.timeScale = x; },
    setAutoplay: (enabled) => game.setAutoplay(enabled),
    getRenderStats: () => view.stats(),
    getPerf: () => {
      const result = { frames: perf.frames, avgFrameMs: (perf.total / Math.max(1, perf.frames)) * 1000 };
      perf.frames = 0;
      perf.total = 0;
      return result;
    },
    start: () => ui.start(),
  };
}
