// Transiciones de pantalla: se dibujan sobre el lienzo y el cambio de mapa o de
// escena se hace a mitad, cuando la pantalla ya está tapada. Dos estilos:
//   · "fade":  fundido a negro y vuelta, al cruzar una puerta o una escalera.
//   · "battle": destello blanco, fundido a negro y cortinillas que se abren
//     sobre el combate.
// El tiempo lo pone el bucle (`update`), no `requestAnimationFrame` propio.
const smooth = t => t * t * (3 - 2 * t);
const clamp01 = t => Math.min(1, Math.max(0, t));

export const FX = {
  cur: null,
  // Hay una transición en curso: el mundo no debe aceptar teclas.
  active() { return !!this.cur; },
  // Empieza la transición y devuelve una promesa que se cumple al terminar.
  // `onMid` es el momento de cambiar de mapa o de escena.
  play(kind, { close = 160, open = 220, onMid = null } = {}) {
    if (this.cur) { const old = this.cur; this.cur = null; old.resolve?.(); }
    return new Promise(resolve => {
      this.cur = { kind, close, open, onMid, phase: "close", t: 0, resolve };
    });
  },
  update(dt) {
    const f = this.cur;
    if (!f) return;
    f.t += dt;
    if (f.phase === "close" && f.t >= f.close) {
      f.phase = "open";
      f.t = 0;
      // El cambio de escena va aquí: la pantalla está del todo tapada.
      try { f.onMid?.(); } catch (err) { console.error("Transición", err); }
    }
    if (this.cur === f && f.phase === "open" && f.t >= f.open) {
      this.cur = null;
      f.resolve?.();
    }
  },
  draw(ctx, W, H) {
    const f = this.cur;
    if (!f) return;
    const p = clamp01(f.t / (f.phase === "close" ? f.close : f.open));
    ctx.save();
    if (f.kind === "battle") {
      if (f.phase === "close") {
        // Destello de encuentro (pico pronto) y negro que cierra detrás.
        const flash = Math.sin(Math.PI * clamp01(p / 0.34)) * 0.85;
        ctx.fillStyle = `rgba(0,0,0,${smooth(clamp01((p - 0.18) / 0.82))})`;
        ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = `rgba(255,255,255,${flash})`;
        ctx.fillRect(0, 0, W, H);
      } else {
        // Cortinillas: dos franjas negras que se retiran hacia los bordes.
        const bar = (H / 2) * (1 - smooth(p));
        ctx.fillStyle = "#000";
        ctx.fillRect(0, 0, W, bar);
        ctx.fillRect(0, H - bar, W, bar);
      }
    } else {
      const a = f.phase === "close" ? smooth(p) : 1 - smooth(p);
      ctx.fillStyle = `rgba(0,0,0,${a})`;
      ctx.fillRect(0, 0, W, H);
    }
    ctx.restore();
  }
};
