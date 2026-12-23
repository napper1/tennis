// DOM overlay: HUD, screens, orientation handling and settings persistence.
import { pointLabels } from './scoring.js';
import { GEAR_SLOTS, applyResult, levelProgress, loadoutFor, lookFor, restoreProgress } from './progression.js';

const STORAGE = { difficulty: 'rallypop.difficulty', muted: 'rallypop.muted', progress: 'rallypop.progress' };
const QUICK_OPPONENT_NAME = 'Bolt';
const RATING_TEXT = { perfect: 'Nice!', smash: 'Smash!', paint: 'Painter!', early: 'Early', late: 'Late', dive: 'Dive!', miss: 'Miss' };
const RATING_DURATION = 0.7;
const REASON_TEXT = { out: 'Out', net: 'Net', ace: 'Ace!', 'double-fault': 'Double fault', winner: '', forced: '' };

const $ = (id) => document.getElementById(id);

export class UI {
  constructor({ game, sfx, input, view }) {
    this.game = game;
    this.sfx = sfx;
    this.input = input;
    this.view = view;
    this.lastScore = null;
    this.callTimer = 0;
    this.el = {
      rating: $('rating'),
      hint: $('hint'),
      call: $('call'),
      scoreboard: $('scoreboard'),
      pointsNear: $('points-near'),
      pointsFar: $('points-far'),
      gamesNear: $('games-near'),
      gamesFar: $('games-far'),
      rowNear: document.querySelector('#scoreboard .near'),
      rowFar: document.querySelector('#scoreboard .far'),
    };
    this.hintVisible = false;
    this.scoreHidden = false;
    this.ratingTimer = 0;
    this.difficulty = readSetting(STORAGE.difficulty, 'normal');
    if (!['easy', 'normal', 'hard'].includes(this.difficulty)) this.difficulty = 'normal';
    this.muted = readSetting(STORAGE.muted, 'false') === 'true';
    // 'quick' is a one-off match at a chosen difficulty; 'tour' plays the ladder with gear and earns XP.
    this.mode = 'quick';
    this.opponentName = QUICK_OPPONENT_NAME;
    this.progress = restoreProgress(readSetting(STORAGE.progress, ''), game.cfg);
    this.rung = this.nextRung();
    this.sfx.setMuted(this.muted);
    this.game.setDifficulty(this.difficulty);
    this.bind();
    this.refreshDifficulty();
    this.refreshMute();
    this.refreshTour();
    this.checkOrientation();
  }

  bind() {
    const onTap = (element, handler) => element.addEventListener('click', (e) => {
      e.stopPropagation();
      this.sfx.unlock();
      this.sfx.play('click');
      handler();
    });
    const click = (id, handler) => onTap($(id), handler);
    document.querySelectorAll('.difficulty button').forEach((button) => onTap(button, () => {
      this.difficulty = button.dataset.level;
      writeSetting(STORAGE.difficulty, this.difficulty);
      this.game.setDifficulty(this.difficulty);
      this.refreshDifficulty();
    }));
    const { ladder, gear } = this.game.cfg;
    ladder.forEach((opponent, rung) => onTap(addOption($('ladder'), opponent.name), () => {
      this.rung = rung;
      this.refreshTour();
    }));
    for (const slot of GEAR_SLOTS) {
      gear[slot].forEach((item, tier) => onTap(addOption($(`gear-${slot}`), item.name), () => {
        this.progress = { ...this.progress, [slot]: tier };
        this.saveProgress();
        this.refreshTour();
      }));
    }
    click('start-btn', () => this.start('quick'));
    click('tour-btn', () => this.showTour());
    click('tour-play-btn', () => this.start('tour'));
    click('tour-back-btn', () => this.showTitle());
    click('again-btn', () => this.start());
    click('menu-btn', () => this.showMenu());
    click('pause-btn', () => this.pause());
    click('resume-btn', () => this.resume());
    click('restart-btn', () => this.start());
    click('quit-btn', () => this.showMenu());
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

  start(mode = this.mode) {
    this.mode = mode;
    const { cfg } = this.game;
    const opponent = mode === 'tour' ? cfg.ladder[this.rung] : null;
    if (opponent) this.game.setOpponent(opponent);
    else this.game.setDifficulty(this.difficulty);
    this.game.setGear(0, opponent ? loadoutFor(this.progress, cfg) : null);
    this.opponentName = opponent?.name ?? QUICK_OPPONENT_NAME;
    $('name-far').textContent = this.opponentName;
    $('dot-far').style.background = opponent?.look?.top ?? '';
    this.view.setLook(0, opponent ? lookFor(this.progress, cfg) : null);
    this.view.setLook(1, opponent?.look ?? null);
    this.game.startMatch();
    this.input.reset();
    this.input.enabled = true;
    this.show('hud');
    this.hide('title-screen', 'tour-screen', 'pause-screen', 'over-screen');
    this.checkOrientation();
  }

  showTitle() {
    this.leaveMatch();
    this.show('title-screen');
  }

  showTour() {
    this.leaveMatch();
    this.refreshTour();
    this.show('tour-screen');
  }

  // Back to wherever the match was started from.
  showMenu() {
    if (this.mode === 'tour') this.showTour();
    else this.showTitle();
  }

  leaveMatch() {
    this.game.quit();
    this.input.reset();
    this.hide('hud', 'title-screen', 'tour-screen', 'pause-screen', 'over-screen');
  }

  // The first opponent not yet beaten, or the champion once the ladder is cleared.
  nextRung() {
    return Math.min(this.progress.rung, this.game.cfg.ladder.length - 1);
  }

  saveProgress() {
    writeSetting(STORAGE.progress, JSON.stringify(this.progress));
  }

  refreshTour() {
    const { cfg } = this.game;
    const { level, into, span } = levelProgress(this.progress.xp, cfg);
    $('tour-btn').textContent = `Tour · Lv ${level}`;
    $('tour-level').textContent = `Level ${level}`;
    $('tour-xp').textContent = span ? `${into} / ${span} XP` : 'Max level';
    $('xp-fill').style.width = `${span ? (into / span) * 100 : 100}%`;
    [...$('ladder').children].forEach((button, rung) => {
      const locked = rung > this.progress.rung;
      const note = locked ? 'Locked' : rung < this.progress.rung ? 'Beaten' : cfg.ladder[rung].blurb;
      setOption(button, { note, locked, active: rung === this.rung });
    });
    for (const slot of GEAR_SLOTS) {
      [...$(`gear-${slot}`).children].forEach((button, tier) => {
        const item = cfg.gear[slot][tier];
        const locked = item.level > level;
        setOption(button, { note: locked ? `Level ${item.level}` : item.perk, locked, active: tier === this.progress[slot] });
      });
    }
  }

  pause() {
    if (!this.game.inMatch || this.game.paused) return;
    this.game.pause();
    this.input.reset();
    this.show('pause-screen');
  }

  resume() {
    if (this.isPortrait()) return;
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
          if (e.shot === 'smash' || e.shot === 'paint') {
            this.sfx.play('smash');
            if (e.side === 0) navigator.vibrate?.(45);
          } else {
            this.sfx.play(e.rating === 'perfect' ? 'perfect' : 'hit', 0.6 + (e.power || 0) * 0.4);
            if (e.rating === 'perfect' && e.side === 0) navigator.vibrate?.(25);
          }
          if (e.shot === 'float' && e.side === 1) this.call('Floater!');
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
        case 'painted':
          this.call('On the line!');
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
          if (e.smash || e.paint) this.sfx.play('cheer');
          this.call(e.gameWon ? `Game ${e.winner === 0 ? 'Zip' : this.opponentName}` : e.smash ? 'Put away!' : e.paint ? 'What a shot!' : REASON_TEXT[e.reason] || '');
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
    $('over-title').textContent = winner === 0 ? 'You win!' : `${this.opponentName} wins`;
    $('over-score').textContent = `Games ${games[0]} – ${games[1]}`;
    const advanced = this.mode === 'tour' && this.bankResult(winner === 0);
    $('over-reward').classList.toggle('hidden', this.mode !== 'tour');
    $('again-btn').textContent = advanced ? 'Next opponent' : 'Play again';
    this.show('over-screen');
  }

  // Adds the match's XP to the saved progress. Returns true when the win opened a new opponent.
  bankResult(won) {
    const { cfg, stats } = this.game;
    const result = applyResult(this.progress, { stats, won, rung: this.rung }, cfg);
    const advanced = result.progress.rung > this.progress.rung && result.progress.rung < cfg.ladder.length;
    this.progress = result.progress;
    this.saveProgress();
    if (advanced) this.rung = this.nextRung();
    const lines = [`+${result.gained} XP`];
    if (result.leveledUp) lines.push(`Level ${result.level}!`);
    lines.push(...result.unlocked.map((item) => `Unlocked ${item.name}`));
    if (advanced) lines.push(`${cfg.ladder[this.rung].name} is waiting`);
    $('over-reward').textContent = lines.join(' · ');
    return advanced;
  }

  call(text) {
    if (!text) return;
    const el = this.el.call;
    el.textContent = text;
    el.dataset.text = text;
    // Restart the pop animation even if a call is already showing.
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
    this.callTimer = 1.3;
  }

  popRating(rating) {
    const el = this.el.rating;
    el.textContent = RATING_TEXT[rating];
    el.className = '';
    void el.offsetWidth;
    el.className = `pop ${rating}`;
    this.ratingTimer = RATING_DURATION;
  }

  update(dt) {
    const game = this.game;
    const { score } = game;
    // Scoring returns a new object on every change, so identity tells us when to redraw.
    if (score !== this.lastScore) {
      this.lastScore = score;
      const labels = pointLabels(score);
      const el = this.el;
      el.pointsNear.textContent = labels.near;
      el.pointsFar.textContent = labels.far;
      el.gamesNear.textContent = score.games[0];
      el.gamesFar.textContent = score.games[1];
      el.rowNear.classList.toggle('serving', score.server === 0);
      el.rowFar.classList.toggle('serving', score.server === 1);
      if (labels.call && game.phase !== 'idle') this.call(labels.call);
    }

    // The score can't change mid-point, so it stays out of the way while the ball is live.
    const live = game.phase === 'toss' || game.phase === 'rally';
    if (live !== this.scoreHidden) {
      this.scoreHidden = live;
      this.el.scoreboard.classList.toggle('live', live);
    }

    if (this.callTimer > 0) {
      this.callTimer -= dt;
      if (this.callTimer <= 0) this.el.call.classList.remove('show');
    }

    // The rating pop follows the player's head only while it is showing.
    if (this.ratingTimer > 0) {
      this.ratingTimer -= dt;
      const p = game.players[0];
      const pos = this.view.project(p.x, 2.3, p.z);
      this.el.rating.style.left = `${pos.x}px`;
      this.el.rating.style.top = `${pos.y}px`;
    }

    this.updateHint();
  }

  updateHint() {
    const game = this.game;
    let text = '';
    const early = game.stats.points < 2;
    const floaterIncoming = game.phase === 'rally' && game.rally.shotType === 'float' && game.rally.lastHitter === 1;
    if (floaterIncoming && game.stats.smashes < 3) text = 'Move under it and tap to smash';
    else if (game.players[0].charging && game.phase === 'rally' && game.stats.paintWinners < 2) text = 'Aim fully at the open side: gold = paint the line';
    else if (game.isServing(0)) text = game.phase === 'toss' ? 'Tap again at the top to serve' : 'Tap the right side to toss';
    else if (early && game.phase === 'serve') text = 'Drag on the left side to move';
    else if (early && game.phase === 'rally') text = 'Tap the right side as the ball arrives';
    const hint = this.el.hint;
    if (hint.textContent !== text) hint.textContent = text;
    const visible = !!text && !game.paused;
    if (visible === this.hintVisible) return;
    this.hintVisible = visible;
    hint.classList.toggle('show', visible);
  }

  show(...ids) {
    ids.forEach((id) => $(id).classList.remove('hidden'));
  }

  hide(...ids) {
    ids.forEach((id) => $(id).classList.add('hidden'));
  }
}

// A radio-style button with a name and a note line under it.
function addOption(parent, name) {
  const button = document.createElement('button');
  button.setAttribute('role', 'radio');
  button.append(Object.assign(document.createElement('b'), { textContent: name }), document.createElement('span'));
  parent.append(button);
  return button;
}

function setOption(button, { note, locked, active }) {
  button.lastChild.textContent = note;
  button.disabled = locked;
  button.classList.toggle('active', active);
  button.setAttribute('aria-checked', String(active));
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
