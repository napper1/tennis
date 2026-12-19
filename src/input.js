// Touch, mouse and keyboard mapped to one input state: { moveX, moveY, charging } plus swing events.
const JOYSTICK_RADIUS = 55;
const SWIPE_DISTANCE = 30;
const HOLD_DELAY = 0.18;
const AIM_SWIPE = 90;

const MOVE_KEYS = {
  KeyW: [0, -1], ArrowUp: [0, -1],
  KeyS: [0, 1], ArrowDown: [0, 1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0],
  KeyD: [1, 0], ArrowRight: [1, 0],
};
const SWING_KEYS = { KeyJ: 'flat', KeyQ: 'topspin', KeyE: 'slice' };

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
      this.showJoystick(e.clientX, e.clientY, 0, 0);
      return;
    }
    if (isMouse && e.button !== 0) return;
    if (this.swingTouch) return;
    const touch = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, decided: false, charging: false };
    touch.timer = setTimeout(() => {
      if (this.swingTouch !== touch || touch.decided) return;
      touch.charging = true;
      this.emitCharging();
    }, HOLD_DELAY * 1000);
    this.swingTouch = touch;
  }

  onPointerMove(e) {
    if (this.stick?.id === e.pointerId) {
      let dx = (e.clientX - this.stick.x0) / JOYSTICK_RADIUS;
      let dy = (e.clientY - this.stick.y0) / JOYSTICK_RADIUS;
      const length = Math.hypot(dx, dy);
      if (length > 1) {
        dx /= length;
        dy /= length;
      }
      this.stickVector = [dx, dy];
      this.showJoystick(this.stick.x0, this.stick.y0, dx, dy);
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
      this.onChange({ swing: { type, dx: swiped ? aimFromSwipe(dx) : 0, charged: touch.charging } });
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
      this.onChange({ swing: { type: SWING_KEYS[e.code], dx: this.keyAim() } });
      return;
    }
    if (e.code === 'Space') {
      e.preventDefault();
      if (down && !this.keyCharging) {
        this.keyCharging = true;
        this.emitCharging();
      } else if (!down && this.keyCharging) {
        this.keyCharging = false;
        this.onChange({ swing: { type: 'flat', dx: this.keyAim(), charged: true } });
        this.emitCharging();
      }
    }
  }

  keyAim() {
    return this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? -0.6 : this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 0.6 : 0;
  }

  emitMove() {
    let [x, y] = this.stickVector;
    for (const code of this.keys) {
      x += MOVE_KEYS[code][0];
      y += MOVE_KEYS[code][1];
    }
    const length = Math.hypot(x, y);
    if (length > 1) {
      x /= length;
      y /= length;
    }
    this.onChange({ moveX: x, moveY: y });
  }

  emitCharging() {
    this.onChange({ charging: !!this.swingTouch?.charging || this.keyCharging });
  }

  showJoystick(x, y, dx, dy) {
    const view = this.joystickView;
    view.classList.remove('hidden');
    view.style.left = `${x}px`;
    view.style.top = `${y}px`;
    view.firstElementChild.style.transform = `translate(${dx * JOYSTICK_RADIUS * 0.6}px, ${dy * JOYSTICK_RADIUS * 0.6}px)`;
  }
}

function swipeType(dx, dy) {
  if (Math.abs(dy) < Math.abs(dx) * 0.7) return 'flat';
  return dy < 0 ? 'topspin' : 'slice';
}

function aimFromSwipe(dx) {
  return Math.max(-1, Math.min(1, dx / AIM_SWIPE));
}
