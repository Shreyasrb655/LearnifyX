import './steve.css';
import { skinFor } from './steveSkins';
import { useSteve } from './steveContext';

const CONFETTI = [
  { x: 10, c: 'var(--color-pub-blue-bright)', d: '0s', r: -40 },
  { x: 28, c: 'var(--color-pub-violet-bright)', d: '.08s', r: 25 },
  { x: 46, c: '#FACC15', d: '.16s', r: -15 },
  { x: 64, c: 'var(--color-positive)', d: '.04s', r: 40 },
  { x: 82, c: '#F472B6', d: '.12s', r: -30 },
  { x: 100, c: 'var(--color-pub-blue-bright)', d: '.2s', r: 15 },
  { x: 20, c: '#FACC15', d: '.28s', r: 35 },
  { x: 92, c: 'var(--color-pub-violet-bright)', d: '.32s', r: -20 },
];

/**
 * Steve, drawn by hand in SVG in whichever skin is equipped (the skin's Art supplies the character
 * for each mood). Animation lives in steve.css and is picked by data-mood, with per-skin extras on
 * data-skin: idle, wave, think, happy, celebrate (+ confetti), encourage and rest (+ zzz).
 * skin: a skin key; defaults to the student's equipped skin.
 */
export default function SteveCharacter({ mood = 'idle', skin, size = 88, className = '' }) {
  const equipped = useSteve()?.skin?.key;
  const { key, Art } = skinFor(skin ?? equipped);
  return (
    <svg viewBox="-10 -24 140 148" width={size} height={size * (148 / 140)} role="img" aria-label={`Steve (${mood})`}
      className={`steve ${className}`} data-mood={mood} data-skin={key}>
      <Art mood={mood} />

      {mood === 'think' && (
        <g className="steve-think-dots" fill="var(--color-pub-blue-bright)">
          <circle cx="86" cy="22" r="3.5" />
          <circle cx="98" cy="12" r="4.5" />
          <circle cx="112" cy="0" r="5.5" />
        </g>
      )}
      {mood === 'rest' && (
        <g className="steve-zzz" fill="var(--color-pub-violet-bright)" fontFamily="Inter, system-ui, sans-serif" fontWeight="800">
          <text x="88" y="22" fontSize="14">z</text>
          <text x="98" y="8" fontSize="18">z</text>
          <text x="110" y="-8" fontSize="22">Z</text>
        </g>
      )}
      {mood === 'celebrate' && (
        <g className="steve-confetti">
          {CONFETTI.map((p, i) => (
            <rect key={i} x={p.x} y="-6" width="6" height="9" rx="1.5" fill={p.c}
              style={{ animationDelay: p.d, '--steve-spin': `${p.r * 6}deg` }} />
          ))}
        </g>
      )}
    </svg>
  );
}
