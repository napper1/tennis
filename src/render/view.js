// Ties the renderer, scene and entity visuals to the game state.
import * as THREE from 'three';
import { buildEnvironment } from './scene.js';
import { createCamera, resizeCamera, updateCamera } from './camera.js';
import { createCharacter, animateCharacter } from './characters.js';
import { Shadows, Particles, createChargeRing, createBounceMarker } from './effects.js';

export class View {
  constructor(canvas, cfg) {
    this.cfg = cfg;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.scene = new THREE.Scene();
    this.camera = createCamera();
    buildEnvironment(this.scene, cfg.court);

    this.characters = ['zip', 'bolt'].map((key) => {
      const c = createCharacter(key);
      this.scene.add(c.root);
      return c;
    });
    this.ball = new THREE.Mesh(
      new THREE.IcosahedronGeometry(cfg.ball.visualRadius, 1),
      new THREE.MeshLambertMaterial({ color: '#e4ff3a', emissive: '#4a5500' }),
    );
    this.scene.add(this.ball);
    this.shadows = new Shadows(this.scene, 3);
    this.particles = new Particles(this.scene);
    this.chargeRing = createChargeRing(this.scene);
    this.marker = createBounceMarker(this.scene);
    this.time = 0;
    this.tmp = new THREE.Vector3();
    this.resize();
  }

  resize() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    this.renderer.setSize(width, height, false);
    resizeCamera(this.camera, width, height);
  }

  handleEvents(events) {
    for (const e of events) {
      if (e.type === 'hit') {
        const perfect = e.rating === 'perfect';
        this.particles.burst(e.x, e.y, e.z, perfect ? 26 : 7, perfect ? '#d4f03c' : '#fbf6ea', perfect ? 4.5 : 2.5);
      } else if (e.type === 'bounce' && e.phase === 'rally') {
        this.marker.position.set(e.x, 0.02, e.z);
        this.marker.userData.life = 0.8;
        this.marker.visible = true;
      }
    }
  }

  render(game, alpha, dt) {
    this.time += dt;
    const lerp = (a, b) => a + (b - a) * alpha;
    const b = game.ball;
    const pb = game.prevBall;
    const bx = lerp(pb.x, b.x);
    const by = lerp(pb.y, b.y);
    const bz = lerp(pb.z, b.z);
    this.ball.position.set(bx, by, bz);
    this.ball.visible = game.phase !== 'idle';
    this.shadows.set(2, bx, bz, game.phase === 'idle' ? 0 : 0.34 / (1 + by * 0.25));

    game.players.forEach((player, side) => {
      const prev = game.prevPlayers[side];
      const x = lerp(prev.x, player.x);
      const z = lerp(prev.z, player.z);
      animateCharacter(this.characters[side], player, {
        x, z, facing: side === 0 ? -1 : 1, ballX: bx, phase: game.phase,
        isServer: game.score.server === side, time: this.time, dt,
      });
      this.shadows.set(side, x, z, 1.1);
    });

    const human = game.players[0];
    const ring = this.chargeRing;
    ring.visible = human.charging || human.charge > 0.02;
    ring.position.set(this.characters[0].root.position.x, 0.03, this.characters[0].root.position.z);
    ring.material.uniforms.progress.value = human.charge;
    ring.material.uniforms.full.value = human.charge >= 1 ? 1 : 0;

    if (this.marker.userData.life > 0) {
      this.marker.userData.life -= dt;
      this.marker.material.opacity = Math.max(0, this.marker.userData.life / 0.8);
      this.marker.visible = this.marker.userData.life > 0;
    }
    this.particles.update(dt);
    updateCamera(this.camera, game.phase === 'idle' ? 0 : bx, dt);
    this.renderer.render(this.scene, this.camera);
  }

  // Screen position (CSS px) of a world point, for DOM pop-ups.
  project(x, y, z) {
    this.tmp.set(x, y, z).project(this.camera);
    return { x: (this.tmp.x + 1) * 0.5 * window.innerWidth, y: (1 - this.tmp.y) * 0.5 * window.innerHeight };
  }

  stats() {
    const info = this.renderer.info.render;
    return { drawCalls: info.calls, triangles: info.triangles };
  }
}
