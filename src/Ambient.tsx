import { useEffect, useRef } from 'react';

interface Petal {
  x: number;
  y: number;
  size: number;
  rot: number;
  spin: number;
  vy: number;
  vx: number;
  sway: number;
  swaySpeed: number;
  phase: number;
  alpha: number;
  color: string;
}

interface Mote {
  x: number;
  y: number;
  r: number;
  vy: number;
  vx: number;
  phase: number;
  twinkle: number;
  alpha: number;
  rgb: string;
}

const PETAL_RGB = ['255, 168, 202', '255, 118, 164', '255, 214, 232'];
const MOTE_RGB = ['255, 122, 174', '126, 214, 255', '168, 138, 255'];

const rand = (min: number, max: number) => min + Math.random() * (max - min);

function makePetal(width: number, height: number, initial: boolean): Petal {
  const depth = rand(0.35, 1);
  return {
    x: rand(-40, width + 40),
    y: initial ? rand(-20, height) : rand(-80, -10),
    size: rand(3.2, 8.5) * (0.6 + depth * 0.7),
    rot: rand(0, Math.PI * 2),
    spin: rand(-0.55, 0.55),
    vy: rand(13, 30) * (0.45 + depth * 0.8),
    vx: rand(-18, -5) * depth,
    sway: rand(10, 28),
    swaySpeed: rand(0.35, 0.85),
    phase: rand(0, Math.PI * 2),
    alpha: rand(0.16, 0.48) * (0.5 + depth * 0.6),
    color: PETAL_RGB[Math.floor(rand(0, PETAL_RGB.length))],
  };
}

function makeMote(width: number, height: number, initial: boolean): Mote {
  return {
    x: rand(0, width),
    y: initial ? rand(0, height) : rand(height * 0.6, height + 20),
    r: rand(0.7, 2),
    vy: rand(-18, -5),
    vx: rand(-7, 7),
    phase: rand(0, Math.PI * 2),
    twinkle: rand(0.5, 1.8),
    alpha: rand(0.25, 0.7),
    rgb: MOTE_RGB[Math.floor(rand(0, MOTE_RGB.length))],
  };
}

/** Lightweight ambient layer: drifting sakura petals and glowing motes behind the UI. */
export function Ambient() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reduce =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let width = 0;
    let height = 0;
    let raf = 0;
    let last = performance.now();
    let petals: Petal[] = [];
    let motes: Mote[] = [];

    const seed = () => {
      const area = width * height;
      const petalCount = Math.max(9, Math.min(22, Math.round(area / 78000)));
      const moteCount = Math.max(14, Math.min(34, Math.round(area / 48000)));
      petals = Array.from({ length: petalCount }, () => makePetal(width, height, true));
      motes = Array.from({ length: moteCount }, () => makeMote(width, height, true));
    };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (!petals.length) seed();
    };

    const drawPetal = (p: Petal) => {
      const flutter = Math.cos(p.phase * 1.7);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.scale(1, Math.max(0.28, Math.abs(flutter)));
      ctx.globalAlpha = p.alpha;
      const gradient = ctx.createLinearGradient(-p.size, -p.size, p.size, p.size);
      gradient.addColorStop(0, `rgba(${p.color}, 1)`);
      gradient.addColorStop(1, `rgba(${p.color}, 0.55)`);
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.moveTo(0, -p.size);
      ctx.bezierCurveTo(p.size * 0.92, -p.size * 0.62, p.size * 0.78, p.size * 0.58, 0, p.size);
      ctx.bezierCurveTo(-p.size * 0.78, p.size * 0.58, -p.size * 0.92, -p.size * 0.62, 0, -p.size);
      ctx.fill();
      ctx.restore();
    };

    const drawMote = (m: Mote) => {
      const glow = 0.55 + Math.sin(m.phase) * 0.45;
      const a = m.alpha * glow;
      const gradient = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, m.r * 5);
      gradient.addColorStop(0, `rgba(${m.rgb}, ${(a * 0.9).toFixed(3)})`);
      gradient.addColorStop(0.35, `rgba(${m.rgb}, ${(a * 0.28).toFixed(3)})`);
      gradient.addColorStop(1, `rgba(${m.rgb}, 0)`);
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r * 5, 0, Math.PI * 2);
      ctx.fill();
    };

    const step = (dt: number) => {
      for (const m of motes) {
        m.phase += dt * m.twinkle;
        m.x += m.vx * dt + Math.sin(m.phase * 0.7) * 4 * dt;
        m.y += m.vy * dt;
        if (m.y < -16) {
          m.y = height + 12;
          m.x = rand(0, width);
        }
        if (m.x < -20) m.x = width + 10;
        else if (m.x > width + 20) m.x = -10;
      }
      for (const p of petals) {
        p.phase += dt * p.swaySpeed;
        p.rot += p.spin * dt;
        p.x += (p.vx + Math.sin(p.phase) * p.sway) * dt;
        p.y += p.vy * dt;
        if (p.y > height + 30 || p.x < -50) {
          const fresh = makePetal(width, height, false);
          Object.assign(p, fresh, { y: initialY() });
        }
      }
    };

    const initialY = () => rand(-70, -10);

    const render = () => {
      ctx.clearRect(0, 0, width, height);
      for (const m of motes) drawMote(m);
      for (const p of petals) drawPetal(p);
    };

    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      step(dt);
      render();
      raf = window.requestAnimationFrame(loop);
    };

    resize();
    window.addEventListener('resize', resize);

    if (reduce) {
      render();
    } else {
      raf = window.requestAnimationFrame(loop);
      const onVisibility = () => {
        if (document.hidden) {
          window.cancelAnimationFrame(raf);
          raf = 0;
        } else if (!raf) {
          last = performance.now();
          raf = window.requestAnimationFrame(loop);
        }
      };
      document.addEventListener('visibilitychange', onVisibility);
      return () => {
        window.cancelAnimationFrame(raf);
        window.removeEventListener('resize', resize);
        document.removeEventListener('visibilitychange', onVisibility);
      };
    }

    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return <canvas ref={canvasRef} className="ambient-canvas" aria-hidden="true" />;
}
