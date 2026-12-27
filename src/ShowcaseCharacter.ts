import { CuteRigPlayer } from 'banana-live2d-player';
import type { CharacterPack } from './types';
import type { Mood } from './persona';

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

/** Part PNGs in these packs use site-relative "./characters/..." paths; keep them relative to the page. */
function resolvePageAssetUrl(src: string): string {
  if (!src || /^(?:https?:|data:|blob:)/i.test(src)) return src;
  try {
    return new URL(src, document.baseURI).toString();
  } catch {
    return src;
  }
}

const MOUTH_FORM: Record<Mood, number> = {
  default: 0.22,
  happy: 0.6,
  focused: 0.3,
  amused: 0.5,
  sleepy: 0.18,
  shy: 0.15,
  surprised: 0.32,
  smug: 0.48,
};

export type Framing = 'portrait' | 'close';

/** Static-head stage controls for one portrait: cursor eyes, auto blink, talking mouth. */
export class ShowcaseCharacter {
  private readonly canvas: HTMLCanvasElement;
  private readonly pack: CharacterPack;
  private framing: Framing = 'portrait';
  private player: CuteRigPlayer | null = null;
  private rafId = 0;
  private lastMs = 0;
  private disposed = false;
  private ready = false;
  private rigAspect = 0.667;
  private readonly resizeObserver: ResizeObserver | null = null;

  private gazeTargetX = 0;
  private gazeTargetY = 0;
  private gazeX = 0;
  private gazeY = 0;

  private mood: Mood = 'default';
  private mouthForm = MOUTH_FORM.default;
  private mouthOpen = 0;
  private liveMouth: number | null = null;
  private talkStart = 0;
  private talkUntil = 0;

  constructor(canvas: HTMLCanvasElement, pack: CharacterPack) {
    this.canvas = canvas;
    this.pack = pack;
    window.addEventListener('pointermove', this.handlePointerMove, { passive: true });
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.applyView());
      this.resizeObserver.observe(canvas);
    }
  }

  public setFraming(framing: Framing): void {
    if (this.framing === framing) return;
    this.framing = framing;
    this.applyView();
  }

  private applyView(): void {
    const player = this.player;
    if (!player || !this.ready) return;
    const rect = this.canvas.getBoundingClientRect();
    const boxAspect = rect.width > 0 && rect.height > 0 ? rect.width / rect.height : 0.6;
    const close = this.framing === 'close';
    if (this.rigAspect < 0.55) {
      // Tall full-body rig (casual outfit): crop to a waist-up portrait that matches the uniform bust.
      player.setView({
        zoom: close ? 2.15 : 1.8,
        panX: 0,
        panY: close ? -0.98 : -0.62,
      });
      return;
    }
    // Keep the bust shot filling the stage, with an optional intimate close-up framing.
    const zoom = close
      ? clamp(1.5 * (this.rigAspect / boxAspect), 1.5, 1.95)
      : clamp(1.22 * (this.rigAspect / boxAspect), 1.22, 1.5);
    player.setView({ zoom, panX: 0, panY: close ? -0.35 : -0.18 });
  }

  public async load(): Promise<void> {
    const player = new CuteRigPlayer(this.canvas, {
      autoBlink: true,
      autoBreath: false,
      cursorFollow: false,
      resolveAssetUrl: resolvePageAssetUrl,
      physicsConfig: { breathEnabled: false, autoBlink: true, blinkInterval: 3.6 },
      renderOptions: {
        showMeshWireframe: false,
        showPivots: false,
        showBounds: false,
        backgroundStyle: 'transparent',
        zoom: 1,
        panX: 0,
        panY: 0,
      },
    });
    this.player = player;
    try {
      const manifest = await player.loadRigUrl(this.pack.rigUrl, {
        renderConfig: this.pack.render,
        resolveAssetUrl: resolvePageAssetUrl,
      });
      if (this.disposed) return;
      this.rigAspect = manifest.canvasWidth / manifest.canvasHeight;
      this.ready = true;
      this.applyView();
      this.lastMs = performance.now();
      this.loop(this.lastMs);
    } catch (err) {
      if (this.player === player) this.player = null;
      try {
        player.destroy();
      } catch {
        // Ignore cleanup failures after a failed load.
      }
      if (!this.disposed) throw err;
    }
  }

  public talk(mood: Mood, durationMs: number): void {
    this.mood = mood;
    const now = performance.now();
    this.talkStart = now;
    this.talkUntil = now + Math.max(320, durationMs);
  }

  public silence(): void {
    this.talkUntil = 0;
    this.liveMouth = null;
  }

  /** Feeds real audio amplitude (0..1) into ParamMouthOpenY; pass null to return to synthetic talk. */
  public setMouthLevel(level: number | null): void {
    this.liveMouth = level === null ? null : clamp(level, 0, 1);
  }

  public destroy(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('pointermove', this.handlePointerMove);
    this.resizeObserver?.disconnect();
    const player = this.player;
    this.player = null;
    try {
      player?.destroy();
    } catch {
      // Canvas may already be gone during page teardown.
    }
  }

  private readonly handlePointerMove = (event: PointerEvent): void => {
    if (!this.ready || this.disposed) return;
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.38;
    const rx = Math.max(rect.width * 0.9, 140);
    const ry = Math.max(rect.height * 0.55, 140);
    this.gazeTargetX = Math.tanh((event.clientX - cx) / rx);
    this.gazeTargetY = Math.tanh(-(event.clientY - cy) / ry);
  };

  private readonly loop = (nowMs: number): void => {
    if (this.disposed) return;
    const player = this.player;
    if (!player || !this.ready) return;
    this.rafId = requestAnimationFrame(this.loop);

    const dt = this.lastMs > 0 ? clamp((nowMs - this.lastMs) / 1000, 0, 0.05) : 1 / 60;
    this.lastMs = nowMs;

    const gazeAlpha = 1 - Math.exp(-7.5 * dt);
    this.gazeX += (this.gazeTargetX - this.gazeX) * gazeAlpha;
    this.gazeY += (this.gazeTargetY - this.gazeY) * gazeAlpha;
    player.setParam('ParamEyeBallX', clamp(this.gazeX * 0.82, -1, 1));
    player.setParam('ParamEyeBallY', clamp(this.gazeY * 0.66, -1, 1));

    // Keep the head and body perfectly still; only eyes, blink and mouth move.
    player.setParam('ParamAngleX', 0);
    player.setParam('ParamAngleY', 0);
    player.setParam('ParamAngleZ', 0);
    player.setParam('ParamBodyAngleX', 0);
    player.setParam('ParamBodyAngleY', 0);
    player.setParam('ParamBodyAngleZ', 0);

    let targetMouth = 0;
    if (this.liveMouth !== null) {
      targetMouth = this.liveMouth;
    } else if (nowMs < this.talkUntil) {
      const elapsed = Math.max(0, (nowMs - this.talkStart) / 1000);
      const remaining = Math.max(0, (this.talkUntil - nowMs) / 1000);
      const envelope = Math.min(1, elapsed / 0.1, remaining / 0.16);
      const syllable = 0.5 + 0.5 * Math.sin(elapsed * 19 + Math.sin(elapsed * 7.1) * 1.2);
      const accent = 0.5 + 0.5 * Math.sin(elapsed * 33.0);
      targetMouth = envelope * (0.14 + 0.64 * syllable * (0.72 + 0.28 * accent));
    }
    const mouthAlpha = 1 - Math.exp(-18 * dt);
    this.mouthOpen += (targetMouth - this.mouthOpen) * mouthAlpha;
    player.setParam('ParamMouthOpenY', clamp(this.mouthOpen, 0, 1));

    const formAlpha = 1 - Math.exp(-8 * dt);
    this.mouthForm += (MOUTH_FORM[this.mood] - this.mouthForm) * formAlpha;
    player.setParam('ParamMouthForm', this.mouthForm);

    player.step(dt, nowMs / 1000);
  };
}
