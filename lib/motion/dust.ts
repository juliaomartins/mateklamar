import gsap from "gsap";
import { atmosphereOpacity, color } from "@/lib/design/tokens";

/**
 * The dust layer: small motes drifting on one `<canvas>` (design.md
 * "Atmosphere layers"). Every mote moves inside a single `gsap.ticker`
 * callback, never through per-mote tweens (Req 17.14), and the callback exists
 * only between `start()` and `stop()`, so a paused layer costs no frame work
 * (Req 17.6, 17.7).
 *
 * Positions are kept as fractions of the viewport, so a resize keeps every
 * mote where it was relative to the screen, and a stop/start resumes from the
 * same positions. Randomness is drawn only when motes are created, which the
 * caller does from an effect, never during render.
 */

/** One mote. `x` and `y` are fractions of the canvas size. */
interface Mote {
  x: number;
  y: number;
  /** Radius in CSS pixels. */
  radius: number;
  /** Velocity in canvas fractions per second. */
  vx: number;
  vy: number;
  /** Multiplier on `atmosphereOpacity.mote`, so motes vary in depth. */
  alpha: number;
}

/** The part of `gsap.ticker` the field uses; injectable for tests. */
export interface DustTicker {
  add(callback: gsap.TickerCallback): unknown;
  remove(callback: gsap.TickerCallback): void;
}

export interface DustFieldOptions {
  /** Mote count, from the current intensity tier's `dustDensity`. */
  density: number;
  /** Uniform random number in [min, max). Defaults to `gsap.utils.random`. */
  random?: (min: number, max: number) => number;
  /** Defaults to `gsap.ticker`. */
  ticker?: DustTicker;
  /** Defaults to the global `window`, for size, pixel ratio, and resize. */
  window?: Window;
}

export interface DustField {
  /** Whether the ticker callback is registered. */
  readonly running: boolean;
  /** Current mote count. */
  readonly density: number;
  /** Registers the ticker callback. No-op without a 2D context or when running. */
  start(): void;
  /** Removes the ticker callback; motes keep their positions. */
  stop(): void;
  /** Adds or removes motes to reach `count`, keeping the existing ones, then redraws once. */
  setDensity(count: number): void;
  /** Draws the current motes once, with no motion. */
  render(): void;
  /** Stops, removes the resize listener, and clears the canvas. */
  destroy(): void;
}

/** Mote radius range in CSS pixels. */
const RADIUS = { min: 0.6, max: 1.8 } as const;
/** Drift speed range in viewport fractions per second; dust sinks slowly. */
const SPEED = {
  vxMin: -0.006,
  vxMax: 0.006,
  vyMin: -0.002,
  vyMax: 0.01,
} as const;
/** Per-mote alpha multiplier range on the mote opacity token. */
const DEPTH = { min: 0.3, max: 1 } as const;
/** Device pixel ratio cap: sharper than 2x buys nothing for blurry dust. */
const MAX_PIXEL_RATIO = 2;
/** Longest step one frame may move a mote, so a long frame never teleports dust. */
const MAX_STEP_MS = 50;

/** Wraps a fraction into [0, 1). */
function wrap(value: number): number {
  return value - Math.floor(value);
}

export function createDustField(
  canvas: HTMLCanvasElement,
  options: DustFieldOptions,
): DustField {
  const random =
    options.random ??
    ((min: number, max: number) => gsap.utils.random(min, max));
  const ticker = options.ticker ?? gsap.ticker;
  const win = options.window ?? window;
  const context = canvas.getContext("2d");
  const motes: Mote[] = [];
  let width = 0;
  let height = 0;
  let running = false;
  let destroyed = false;

  const createMote = (): Mote => ({
    x: random(0, 1),
    y: random(0, 1),
    radius: random(RADIUS.min, RADIUS.max),
    vx: random(SPEED.vxMin, SPEED.vxMax),
    vy: random(SPEED.vyMin, SPEED.vyMax),
    alpha: random(DEPTH.min, DEPTH.max),
  });

  const resizeCanvas = () => {
    // The canvas is laid out full-viewport in CSS; fall back to the window
    // size before layout (and in environments without layout).
    width = canvas.clientWidth || win.innerWidth;
    height = canvas.clientHeight || win.innerHeight;
    const ratio = Math.min(win.devicePixelRatio || 1, MAX_PIXEL_RATIO);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    context?.setTransform(ratio, 0, 0, ratio, 0, 0);
  };

  const draw = () => {
    if (context === null) return;
    context.clearRect(0, 0, width, height);
    context.fillStyle = color.bone;
    for (const mote of motes) {
      context.globalAlpha = atmosphereOpacity.mote * mote.alpha;
      const size = mote.radius * 2;
      context.fillRect(
        mote.x * width - mote.radius,
        mote.y * height - mote.radius,
        size,
        size,
      );
    }
    context.globalAlpha = 1;
  };

  const tick: gsap.TickerCallback = (_time, deltaTime) => {
    const seconds = Math.min(deltaTime, MAX_STEP_MS) / 1000;
    for (const mote of motes) {
      mote.x = wrap(mote.x + mote.vx * seconds);
      mote.y = wrap(mote.y + mote.vy * seconds);
    }
    draw();
  };

  const setCount = (count: number) => {
    const target = Math.max(0, Math.floor(count));
    while (motes.length < target) motes.push(createMote());
    motes.length = target;
  };

  const onResize = () => {
    resizeCanvas();
    draw();
  };

  const stop = () => {
    if (!running) return;
    running = false;
    ticker.remove(tick);
  };

  resizeCanvas();
  setCount(options.density);
  win.addEventListener("resize", onResize);

  return {
    get running() {
      return running;
    },
    get density() {
      return motes.length;
    },
    start() {
      if (running || destroyed || context === null) return;
      running = true;
      ticker.add(tick);
    },
    stop,
    setDensity(count) {
      if (destroyed) return;
      setCount(count);
      draw();
    },
    render() {
      if (!destroyed) draw();
    },
    destroy() {
      if (destroyed) return;
      stop();
      destroyed = true;
      win.removeEventListener("resize", onResize);
      context?.clearRect(0, 0, width, height);
    },
  };
}
