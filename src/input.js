// Touch, mouse and keyboard mapped to one input state: { moveX, moveY, charging } plus swing events.
import { clamp, clampLength } from './utils.js';
const JOYSTICK_RADIUS = 55;
const SWIPE_DISTANCE = 30;
const HOLD_DELAY = 0.18;
const AIM_SWIPE = 90;
const STICK_DEAD_ZONE = 0.1;
const STICK_CURVE = 1.5;

const MOVE_KEYS = {
  KeyW: [0, -1], ArrowUp: [0, -1],
  KeyS: [0, 1], ArrowDown: [0, 1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0],
  KeyD: [1, 0], ArrowRight: [1, 0],
};
const SWING_KEYS = { KeyJ: 'flat', KeyQ: 'topspin', KeyE: 'slice', KeyF: 'drop' };

export class InputManager {
  // onChange(partial) receives { moveX, moveY, charging } updates and { swing } events.
  constructor(element, onChange, joystickView) {
    this.element = element;
    this.onChange = onChange;
    this.joystickView = joystickView;
    this.stick = null;
    this.swingTouch = null;
    this.keys = new Set();
    this.stickVector = [0, 0];
    this.keyCharging = false;
    this.enabled = true;
    this.bind();
  }

  bind() {
    const el = this.element;
    el.addEventListener('pointerdown', (e) => this.onPointerDown(e));
    el.addEventListener('pointermove', (e) => this.onPointerMove(e));
    el.addEventListener('pointerup', (e) => this.onPointerUp(e));
    el.addEventListener('pointercancel', (e) => this.onPointerUp(e, true));
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    for (const type of ['touchstart', 'touchmove', 'touchend']) {
      el.addEventListener(type, (e) => e.preventDefault(), { passive: false });
    }
    window.addEventListener('keydown', (e) => this.onKey(e, true));
    window.addEventListener('keyup', (e) => this.onKey(e, false));
    window.addEventListener('blur', () => this.reset());
  }

  reset() {
    this.stick = null;
    this.swingTouch = null;
    this.keys.clear();
    this.stickVector = [0, 0];
    this.keyCharging = false;
    this.joystickView.classList.add('hidden');
    this.onChange({ moveX: 0, moveY: 0, charging: false });
  }

  onPointerDown(e) {
    if (!this.enabled) return;
    e.preventDefault();
    this.element.setPointerCapture?.(e.pointerId);
    const isMouse = e.pointerType === 'mouse';
    if (!isMouse && e.clientX < window.innerWidth / 2) {
      if (this.stick) return;
      this.stick = { id: e.pointerId, x0: e.clientX, y0: e.clientY };
      this.showJoystick(e.clientX, e.clientY);
      return;
    }
    if (isMouse && e.button !== 0) return;
    if (this.swingTouch) return;
    const touch = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, pressedAt: e.timeStamp, decided: false, charging: false };
    touch.timer = setTimeout(() => {
      if (this.swingTouch !== touch || touch.decided) return;
      touch.charging = true;
      this.emitCharging();
    }, HOLD_DELAY * 1000);
    this.swingTouch = touch;
  }

  onPointerMove(e) {
    if (this.stick?.id === e.pointerId) {
      const knob = clampLength((e.clientX - this.stick.x0) / JOYSTICK_RADIUS, (e.clientY - this.stick.y0) / JOYSTICK_RADIUS);
      this.stickVector = easeStick(...knob);
      this.moveKnob(...knob);
      this.emitMove();
      return;
    }
    const touch = this.swingTouch;
    if (touch?.id !== e.pointerId) return;
    touch.x = e.clientX;
    touch.y = e.clientY;
    if (touch.decided || touch.charging) return;
    const dx = touch.x - touch.x0;
    const dy = touch.y - touch.y0;
    if (Math.hypot(dx, dy) < SWIPE_DISTANCE) return;
    touch.decided = true;
    clearTimeout(touch.timer);
    this.onChange({ swing: { type: swipeType(dx, dy), dx: aimFromSwipe(dx) } });
  }

  onPointerUp(e, cancelled = false) {
    if (this.stick?.id === e.pointerId) {
      this.stick = null;
      this.stickVector = [0, 0];
      this.joystickView.classList.add('hidden');
      this.emitMove();
      return;
    }
    const touch = this.swingTouch;
    if (touch?.id !== e.pointerId) return;
    clearTimeout(touch.timer);
    this.swingTouch = null;
    if (!cancelled && !touch.decided) {
      const dx = touch.x - touch.x0;
      const dy = touch.y - touch.y0;
      const swiped = Math.hypot(dx, dy) >= SWIPE_DISTANCE;
      const type = swiped ? swipeType(dx, dy) : 'flat';
      // A tap only fires on release, so its timing is judged from the press.
      const lead = touch.charging || swiped ? 0 : Math.min((e.timeStamp - touch.pressedAt) / 1000, HOLD_DELAY);
      this.onChange({ swing: { type, dx: swiped ? aimFromSwipe(dx) : 0, charged: touch.charging, lead } });
    }
    if (touch.charging) this.emitCharging();
  }

  onKey(e, down) {
    if (!this.enabled && down) return;
    if (MOVE_KEYS[e.code]) {
      e.preventDefault();
      if (down) this.keys.add(e.code);
      else this.keys.delete(e.code);
      this.emitMove();
      return;
    }
    if (e.repeat) return;
    if (down && SWING_KEYS[e.code]) {
      this.onChange({ swing: { type: SWING_KEYS[e.code] } });
      return;
    }
    if (e.code === 'Space') {
      e.preventDefault();
      if (down && !this.keyCharging) {
        this.keyCharging = true;
        this.emitCharging();
      } else if (!down && this.keyCharging) {
        this.keyCharging = false;
        this.onChange({ swing: { type: 'flat', charged: true } });
        this.emitCharging();
      }
    }
  }

  emitMove() {
    let [x, y] = this.stickVector;
    for (const code of this.keys) {
      x += MOVE_KEYS[code][0];
      y += MOVE_KEYS[code][1];
    }
    const [moveX, moveY] = clampLength(x, y);
    this.onChange({ moveX, moveY });
  }

  emitCharging() {
    this.onChange({ charging: !!this.swingTouch?.charging || this.keyCharging });
  }

  showJoystick(x, y) {
    const view = this.joystickView;
    view.classList.remove('hidden');
    view.style.left = `${x}px`;
    view.style.top = `${y}px`;
    this.moveKnob(0, 0);
  }

  moveKnob(dx, dy) {
    this.joystickView.firstElementChild.style.transform = `translate(${dx * JOYSTICK_RADIUS * 0.6}px, ${dy * JOYSTICK_RADIUS * 0.6}px)`;
  }
}

function swipeType(dx, dy) {
  if (Math.abs(dy) < Math.abs(dx) * 0.7) return 'flat';
  return dy < 0 ? 'topspin' : 'slice';
}

function aimFromSwipe(dx) {
  return clamp(dx / AIM_SWIPE, -1, 1);
}

// Ignores a resting thumb and eases small deflections, for fine steps near the ball; full deflection is still full speed.
function easeStick(x, y) {
  const length = Math.hypot(x, y);
  if (length <= STICK_DEAD_ZONE) return [0, 0];
  const eased = ((length - STICK_DEAD_ZONE) / (1 - STICK_DEAD_ZONE)) ** STICK_CURVE;
  return [(x / length) * eased, (y / length) * eased];
}
