// DOM overlay: HUD, screens, orientation handling and settings persistence.
import { pointLabels } from './scoring.js';

const STORAGE = { difficulty: 'rallypop.difficulty', muted: 'rallypop.muted' };
const RATING_TEXT = { perfect: 'Nice!', early: 'Early', late: 'Late', miss: 'Miss' };
const REASON_TEXT = { out: 'Out', net: 'Net', ace: 'Ace!', 'double-fault': 'Double fault', winner: '', forced: '' };

const $ = (id) => document.getElementById(id);

export class UI {
  constructor({ game, sfx, input, view }) {
    this.game = game;
    this.sfx = sfx;
    this.input = input;
    this.view = view;
    this.lastScoreKey = '';
    this.callTimer = 0;
    this.hintShownPoints = 0;
    this.difficulty = readSetting(STORAGE.difficulty, 'normal');
    if (!['easy', 'normal', 'hard'].includes(this.difficulty)) this.difficulty = 'normal';
    this.muted = readSetting(STORAGE.muted, 'false') === 'true';
    this.sfx.setMuted(this.muted);
    this.game.setDifficulty(this.difficulty);
    this.bind();
    this.refreshDifficulty();
    this.refreshMute();
    this.checkOrientation();
  }

  bind() {
    const click = (id, handler) => $(id).addEventListener('click', (e) => {
      e.stopPropagation();
      this.sfx.unlock();
      this.sfx.play('click');
      handler();
    });
    document.querySelectorAll('.difficulty button').forEach((button) => {
      button.addEventListener('click', () => {
        this.sfx.unlock();
        this.sfx.play('click');
        this.difficulty = button.dataset.level;
        writeSetting(STORAGE.difficulty, this.difficulty);
        this.game.setDifficulty(this.difficulty);
        this.refreshDifficulty();
      });
    });
    click('start-btn', () => this.start());
    click('again-btn', () => this.start());
    click('menu-btn', () => this.showTitle());
    click('pause-btn', () => this.pause());
    click('resume-btn', () => this.resume());
    click('restart-btn', () => this.start());
    click('quit-btn', () => this.showTitle());
    click('mute-btn', () => this.toggleMute());
    click('title-mute-btn', () => this.toggleMute());
    // Unlock audio on the first touch anywhere.
    window.addEventListener('pointerdown', () => this.sfx.unlock(), { once: false, passive: true });
    window.addEventListener('resize', () => this.checkOrientation());
    window.addEventListener('orientationchange', () => this.checkOrientation());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.pause();
    });
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Escape' || e.code === 'KeyP') this.game.paused ? this.resume() : this.pause();
    });
  }

  start() {
    this.game.setDifficulty(this.difficulty);
    this.game.startMatch();
    this.input.reset();
    this.input.enabled = true;
    this.hintShownPoints = 0;
    this.show('hud');
    this.hide('title-screen', 'pause-screen', 'over-screen');
    this.checkOrientation();
  }

  showTitle() {
    this.game.quit();
    this.input.reset();
    this.hide('hud', 'pause-screen', 'over-screen');
    this.show('title-screen');
  }

  pause() {
    if (this.game.phase === 'idle' || this.game.phase === 'matchOver' || this.game.paused) return;
    this.game.pause();
    this.input.reset();
    this.show('pause-screen');
  }

  resume() {
    if (this.isPortrait()) return;
    this.game.swingQueue.length = 0;
    this.game.resume();
    this.hide('pause-screen');
  }

  toggleMute() {
    this.muted = !this.muted;
    writeSetting(STORAGE.muted, String(this.muted));
    this.sfx.setMuted(this.muted);
    this.refreshMute();
  }

  refreshMute() {
    $('mute-btn').classList.toggle('muted', this.muted);
    $('mute-btn').setAttribute('aria-label', this.muted ? 'Unmute' : 'Mute');
    $('title-mute-btn').textContent = `Sound: ${this.muted ? 'Off' : 'On'}`;
  }

  refreshDifficulty() {
    document.querySelectorAll('.difficulty button').forEach((b) => {
      b.classList.toggle('active', b.dataset.level === this.difficulty);
      b.setAttribute('aria-checked', String(b.dataset.level === this.difficulty));
    });
  }

  isPortrait() {
    return window.innerHeight > window.innerWidth;
  }

  checkOrientation() {
    const portrait = this.isPortrait();
    $('rotate-screen').classList.toggle('hidden', !portrait);
    if (portrait) this.pause();
  }

  handleEvents(events) {
    for (const e of events) {
      switch (e.type) {
        case 'hit':
          this.sfx.play(e.rating === 'perfect' ? 'perfect' : 'hit', 0.6 + (e.power || 0) * 0.4);
          if (e.rating === 'perfect' && e.side === 0) navigator.vibrate?.(25);
          break;
        case 'rating':
          if (e.side === 0) this.popRating(e.rating);
          break;
        case 'toss':
          this.sfx.play('toss');
          break;
        case 'bounce':
          this.sfx.play('bounce', e.impactSpeed / 8);
          break;
        case 'net':
          this.sfx.play('net');
          break;
        case 'fault':
          this.sfx.play('fault');
          this.call(e.reason === 'net' ? 'Net · Fault' : 'Fault');
          break;
        case 'point':
          this.sfx.play(e.winner === 0 ? 'point' : 'lose');
          this.call(e.gameWon ? `Game ${e.winner === 0 ? 'Zip' : 'Bolt'}` : REASON_TEXT[e.reason] || '');
          break;
        case 'match':
          this.sfx.play(e.winner === 0 ? 'win' : 'lose');
          this.showMatchOver(e.winner);
          break;
        default:
          break;
      }
    }
  }

  showMatchOver(winner) {
    const { games } = this.game.score;
    $('over-title').textContent = winner === 0 ? 'You win!' : 'Bolt wins';
    $('over-score').textContent = `Games ${games[0]} – ${games[1]}`;
    this.show('over-screen');
  }

  call(text) {
    if (!text) return;
    const el = $('call');
    el.textContent = text;
    el.classList.add('show');
    this.callTimer = 1.3;
  }

  popRating(rating) {
    const el = $('rating');
    el.textContent = RATING_TEXT[rating];
    el.className = '';
    void el.offsetWidth;
    el.className = `pop ${rating}`;
  }

  update(dt) {
    const game = this.game;
    const { score } = game;
    const key = `${score.points}|${score.games}|${score.server}`;
    if (key !== this.lastScoreKey) {
      this.lastScoreKey = key;
      const labels = pointLabels(score);
      $('points-near').textContent = labels.near;
      $('points-far').textContent = labels.far;
      $('games-near').textContent = score.games[0];
      $('games-far').textContent = score.games[1];
      document.querySelector('#scoreboard .near').classList.toggle('serving', score.server === 0);
      document.querySelector('#scoreboard .far').classList.toggle('serving', score.server === 1);
      if (labels.call && game.phase !== 'idle') this.call(labels.call);
    }

    if (this.callTimer > 0) {
      this.callTimer -= dt;
      if (this.callTimer <= 0) $('call').classList.remove('show');
    }

    const p = game.players[0];
    const pos = this.view.project(p.x, 2.3, p.z);
    const rating = $('rating');
    rating.style.left = `${pos.x}px`;
    rating.style.top = `${pos.y}px`;

    this.updateHint();
  }

  updateHint() {
    const game = this.game;
    let text = '';
    const early = game.stats.points < 2;
    if (game.score.server === 0 && game.phase === 'serve') text = 'Tap the right side to toss';
    else if (game.score.server === 0 && game.phase === 'toss') text = 'Tap again at the top to serve';
    else if (early && game.phase === 'serve') text = 'Drag on the left side to move';
    else if (early && game.phase === 'rally') text = 'Tap the right side as the ball arrives';
    const hint = $('hint');
    if (hint.textContent !== text) hint.textContent = text;
    hint.classList.toggle('show', !!text && !game.paused);
  }

  show(...ids) {
    ids.forEach((id) => $(id).classList.remove('hidden'));
  }

  hide(...ids) {
    ids.forEach((id) => $(id).classList.add('hidden'));
  }
}

function readSetting(key, fallback) {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}

function writeSetting(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Storage can be unavailable (private mode); settings just won't persist.
  }
}
