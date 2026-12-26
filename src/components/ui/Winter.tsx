import React, { useEffect, useRef } from 'react';

/* Quiet snowfall behind every screen. Still for reduced motion, paused by the browser in hidden tabs. */
export const Snowfall: React.FC = () => {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current, g = c?.getContext('2d');
    if (!c || !g) return;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const flakes = Array.from({ length: innerWidth < 600 ? 45 : 90 }, () => ({ x: Math.random(), y: Math.random(), r: 1 + Math.random() * 2.2 }));
    let frame = 0;
    const draw = (t: number) => {
      if (c.width !== innerWidth || c.height !== innerHeight) { c.width = innerWidth; c.height = innerHeight; }
      g.clearRect(0, 0, c.width, c.height);
      g.fillStyle = 'rgba(255,255,255,.85)';
      flakes.forEach((f, i) => {
        if (!still) f.y = (f.y + f.r * 0.00035) % 1;
        g.beginPath();
        g.arc(f.x * c.width + Math.sin(t / 1800 + i) * 8, f.y * c.height, f.r, 0, 7);
        g.fill();
      });
      if (!still) frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, []);
  return <canvas ref={ref} aria-hidden="true" className="fixed inset-0 -z-10 pointer-events-none" />;
};

/* Marquee bulbs that light one after another */
export const Bulbs: React.FC = () => (
  <div aria-hidden="true" className="rc-marquee">
    {Array.from({ length: 14 }, (_, i) => <i key={i} style={{ animationDelay: `${i * 75}ms` }} />)}
  </div>
);
