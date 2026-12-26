import React, { useEffect, useState } from 'react';

/* Snowy marquee scene: the tree sheds its snow, the bulbs run, day turns to night. Tap to replay. */
const GLYPHS = [
  'M5 45 L28 25 V135',
  'M92 25 C130 25 130 135 92 135 C54 135 54 25 92 25Z',
  'M188 25 C226 25 226 135 188 135 C150 135 150 25 188 25Z',
  'M316 27 L260 133 M262 26 a15 15 0 1 0 .1 0 M314 104 a15 15 0 1 0 .1 0',
];
const line = (d: string, stroke: string, width: number, dash?: string) => (
  <path d={d} fill="none" stroke={stroke} strokeWidth={width} strokeDasharray={dash} strokeLinecap="round" strokeLinejoin="round" />
);

export const Scene: React.FC = () => {
  const [lit, setLit] = useState(false);
  useEffect(() => { const t = setTimeout(() => setLit(true), 1100); return () => clearTimeout(t); }, []);
  useEffect(() => {
    document.documentElement.classList.toggle('rc-night', lit);
    return () => document.documentElement.classList.remove('rc-night');
  }, [lit]);

  return (
    <button type="button" onClick={() => setLit((v) => !v)} aria-pressed={lit} aria-label="100%" className={`rc-scene ${lit ? 'lit' : ''}`}>
      <svg viewBox="0 0 400 230" className="w-full h-auto" aria-hidden="true">
        {[8, 40, 140, 262, 338, 372].map((x, i) => <path key={x} d={`M${x} 205 l${16 + (i % 3) * 4} -${55 + (i % 3) * 18} l${16 + (i % 3) * 4} ${55 + (i % 3) * 18}Z`} fill="#7d97bd" opacity=".45" />)}
        <g transform="translate(116 48) scale(.84)">
          {GLYPHS.map((d, i) => (
            <g key={d}>
              {line(d, '#f4f1ea', 36)}
              {line(d, '#b57f4c', 25)}
              {line(d, '#d7a76f', 25, '2 11')}
              <g className="bulbs" style={{ transitionDelay: `${i * 160}ms` }}>{line(d, 'currentColor', 10, '0 21')}</g>
              {line(d, '#fff', 4, i === 3 ? '0 60 30 200' : '0 8 26 500')}
            </g>
          ))}
        </g>
        <path d="M0 200 C70 178 130 212 205 196 S340 184 400 198 V230 H0Z" fill="#fff" />
        <rect x="74" y="180" width="12" height="26" fill="#5a3d28" />
        {[[30, 70, 0], [68, 60, 36], [108, 48, 70], [144, 36, 102]].map(([y, w]) => null)}
        {[[188, 64], [152, 52], [118, 40], [88, 29]].map(([y, w]) => (
          <g key={y}>
            <path d={`M80 ${y - 58} L${80 + w} ${y} Q80 ${y - 12} ${80 - w} ${y}Z`} fill="#1f4f47" />
            <g className="clump"><path d={`M80 ${y - 58} L${80 + w * 0.7} ${y - 16} q-12 8 -22 -2 q-12 14 -24 2 q-12 10 -22 0 q-10 8 -${w * 0.3} 0Z`} fill="#fff" /></g>
          </g>
        ))}
        <path className="star" d="M80 14 l5 11 12 1 -9 8 3 12 -11 -6 -11 6 3 -12 -9 -8 12 -1Z" />
        {[[55, 180], [108, 176], [70, 150], [98, 140], [60, 122], [92, 108], [72, 80], [86, 65], [125, 184], [36, 184]].map(([x, y], i) => (
          <circle key={i} className="light" cx={x} cy={y} r="4" fill={['#ffc56e', '#ff5a3c', '#ffd79a'][i % 3]} style={{ transitionDelay: `${300 + i * 75}ms` }} />
        ))}
        <path d="M0 214 C90 200 180 226 270 212 S370 206 400 214 V230 H0Z" fill="#e8eef8" />
      </svg>
    </button>
  );
};
