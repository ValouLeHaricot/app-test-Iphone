// Entrées tactiles et clavier : un joystick qui apparaît sous le doigt pour
// se déplacer, et des gestes (toucher, glisser) pendant les combats.

export class Input {
  constructor(stage, stickEl) {
    this.stage = stage;
    this.stickEl = stickEl;
    this.stick = { x: 0, y: 0, on: false };
    this.mode = 'none'; // 'move' | 'gesture' | 'none'
    this.onGesture = null; // (g, timeMs, lag) => bool
    this.onTap = null; // tap simple en exploration (x, y)
    this.keys = new Set();
    let pt = null;
    let stickId = null;
    let ox = 0;
    let oy = 0;
    let downAt = 0;
    const blocked = (e) => e.target.closest('button, .panel, .hud-top, a, input');

    stage.addEventListener('pointerdown', (e) => {
      if (blocked(e)) return;
      if (this.mode === 'gesture') {
        pt = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), used: false };
        if (this.expect === 'tap') pt.used = !!this.onGesture?.('tap', performance.now(), 0);
        return;
      }
      if (this.mode === 'move') {
        stickId = e.pointerId;
        ox = e.clientX;
        oy = e.clientY;
        downAt = performance.now();
        const r = stage.getBoundingClientRect();
        stickEl.hidden = false;
        stickEl.style.left = ox - r.left + 'px';
        stickEl.style.top = oy - r.top + 'px';
        this.stick.on = true;
      }
    });
    stage.addEventListener('pointermove', (e) => {
      if (pt && pt.id === e.pointerId) {
        const now = performance.now();
        const dx = e.clientX - pt.x;
        const dy = e.clientY - pt.y;
        if (Math.hypot(dx, dy) > 24) {
          if (!pt.used && this.expect && this.expect !== 'tap') {
            const g = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up';
            if (this.onGesture?.(g, now, 0.025)) pt.used = true;
          }
          pt.x = e.clientX;
          pt.y = e.clientY;
          pt.t = now;
        } else if (now - pt.t > 90) {
          pt.x = e.clientX;
          pt.y = e.clientY;
          pt.t = now;
          if (Math.hypot(dx, dy) < 5) pt.used = false;
        }
        return;
      }
      if (stickId !== e.pointerId) return;
      let x = (e.clientX - ox) / 46;
      let y = (e.clientY - oy) / 46;
      const l = Math.hypot(x, y);
      if (l > 1) (x /= l), (y /= l);
      this.stick.x = x;
      this.stick.y = y;
      stickEl.firstElementChild.style.transform = `translate(${x * 34}px,${y * 34}px)`;
    });
    const up = (e) => {
      if (pt && e && pt.id === e.pointerId) {
        if (!pt.used && this.expect && this.expect !== 'tap' && this.mode === 'gesture') this.onGesture?.('tap', performance.now(), 0);
        pt = null;
      }
      if (stickId === e?.pointerId) {
        const short = performance.now() - downAt < 220 && Math.hypot(this.stick.x, this.stick.y) < 0.25;
        if (short && this.mode === 'move') this.onTap?.(e.clientX, e.clientY);
        stickId = null;
        this.stick.on = false;
        this.stick.x = this.stick.y = 0;
        stickEl.hidden = true;
        stickEl.firstElementChild.style.transform = '';
      }
    };
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);

    const dirs = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0], z: [0, -1], w: [0, -1], s: [0, 1], q: [-1, 0], a: [-1, 0], d: [1, 0] };
    const gk = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', ' ': 'tap', Enter: 'tap' };
    const sync = () => {
      let x = 0;
      let y = 0;
      this.keys.forEach((k) => {
        x += dirs[k][0];
        y += dirs[k][1];
      });
      if (this.mode === 'move') {
        this.stick.x = x;
        this.stick.y = y;
      }
    };
    addEventListener('keydown', (e) => {
      if (this.mode === 'gesture' && !e.repeat && gk[e.key]) {
        this.onGesture?.(gk[e.key], performance.now(), 0);
        e.preventDefault();
        return;
      }
      if (dirs[e.key] && this.mode === 'move') {
        this.keys.add(e.key);
        sync();
        e.preventDefault();
      }
    });
    addEventListener('keyup', (e) => {
      if (this.keys.delete(e.key)) sync();
    });
    document.addEventListener('gesturestart', (e) => e.preventDefault());
    document.addEventListener('dblclick', (e) => e.preventDefault());
  }

  setMode(m) {
    this.mode = m;
    this.keys.clear();
    this.stick.x = this.stick.y = 0;
    this.stick.on = false;
    this.stickEl.hidden = true;
  }
}
