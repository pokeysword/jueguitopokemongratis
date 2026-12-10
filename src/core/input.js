// Entrada unificada: teclado + botones táctiles.
const KEYMAP = {
  ArrowUp: "up", KeyW: "up", ArrowDown: "down", KeyS: "down",
  ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right",
  KeyC: "a", Enter: "a", NumpadEnter: "a",
  // X abre el menú (como antes), Esc y Retroceso son B (volver) y Z corre lo
  // mismo que Shift.
  KeyX: "menu",
  Escape: "b", Backspace: "b",
  KeyZ: "shift", ShiftLeft: "shift", ShiftRight: "shift"
};

class InputManager {
  constructor() {
    this.down = new Set();
    this.pressed = new Set();
    this.released = new Set();
    this.listeners = new Set();
    this.blocked = false;
    this.touchMap = new Map();
    this._bind();
  }
  _bind() {
    window.addEventListener("keydown", e => {
      const k = KEYMAP[e.code];
      if (!k) return;
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) e.preventDefault();
      if (this.blocked) return;
      if (!this.down.has(k)) this.pressed.add(k);
      this.down.add(k);
      this.listeners.forEach(fn => fn(k, e));
    });
    window.addEventListener("keyup", e => {
      const k = KEYMAP[e.code]; if (!k) return;
      this.down.delete(k); this.released.add(k);
    });
    window.addEventListener("blur", () => { this.down.clear(); });
    document.querySelectorAll("#touch [data-key]").forEach(btn => {
      const k = KEYMAP[btn.dataset.key] || btn.dataset.key;
      const press = ev => { ev.preventDefault(); if (!this.down.has(k)) this.pressed.add(k); this.down.add(k); this.listeners.forEach(fn => fn(k, ev)); };
      const release = ev => { ev.preventDefault(); this.down.delete(k); this.released.add(k); };
      btn.addEventListener("pointerdown", press);
      btn.addEventListener("pointerup", release);
      btn.addEventListener("pointerleave", release);
      btn.addEventListener("pointercancel", release);
    });
  }
  onKey(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  isDown(k) { return this.down.has(k); }
  consume(k) { const had = this.pressed.has(k); this.pressed.delete(k); return had; }
  get axis() {
    return {
      x: (this.down.has("right") ? 1 : 0) - (this.down.has("left") ? 1 : 0),
      y: (this.down.has("down") ? 1 : 0) - (this.down.has("up") ? 1 : 0)
    };
  }
  endFrame() { this.pressed.clear(); this.released.clear(); }
}
export const Input = new InputManager();
