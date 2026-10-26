import './steve.css';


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
 * Steve, a friendly open-book sprite, drawn by hand in SVG. Animation lives in steve.css and is
 * picked by data-mood: idle (bob + blink), wave, think, celebrate (bounce + confetti),
 * encourage (gentle wobble + thumbs up) and rest (eyes shut + zzz).
 */
export default function SteveCharacter({ mood = 'idle', size = 88, title = 'Steve', className = '' }) {
  const asleep = mood === 'rest';
  const cheering = mood === 'celebrate';
  return (
    <svg viewBox="-10 -24 140 148" width={size} height={size * (148 / 140)} role="img" aria-label={`${title} (${mood})`}
      className={`steve ${className}`} data-mood={mood}>
      <ellipse className="steve-shadow" cx="60" cy="116" rx="28" ry="4.5" />

      <g className="steve-body">
        {/* feet */}
        <path d="M47 96 v6 M73 96 v6" stroke="var(--color-pub-blue)" strokeWidth="4" strokeLinecap="round" />
        <ellipse cx="45" cy="104" rx="8" ry="4.5" fill="var(--color-pub-blue)" />
        <ellipse cx="75" cy="104" rx="8" ry="4.5" fill="var(--color-pub-blue)" />

        {/* arms (behind the cover) */}
        <g className="steve-arm steve-arm-l">
          <path d="M16 64 Q6 70 4 80" fill="none" stroke="var(--color-pub-blue)" strokeWidth="4.5" strokeLinecap="round" />
          <circle cx="4" cy="81" r="4.5" fill="var(--color-pub-blue-bright)" />
        </g>
        <g className="steve-arm steve-arm-r">
          <path d="M104 64 Q114 70 116 80" fill="none" stroke="var(--color-pub-blue)" strokeWidth="4.5" strokeLinecap="round" />
          <circle cx="116" cy="81" r="4.5" fill="var(--color-pub-blue-bright)" />
        </g>

        {/* cover */}
        <path d="M12 41 Q36 30 60 39 L60 97 Q36 87 12 98 Z" fill="var(--color-pub-violet)" />
        <path d="M108 41 Q84 30 60 39 L60 97 Q84 87 108 98 Z" fill="var(--color-pub-violet)" />
        {/* bookmark ribbon */}
        <path d="M64 93 V108 L67.5 104.5 L71 108 V91" fill="var(--color-pub-violet-bright)" />
        {/* pages */}
        <path d="M16 40 Q37 31 58.5 39.5 L58.5 91 Q37 82 16 91 Z" fill="#F5F7FF" />
        <path d="M104 40 Q83 31 61.5 39.5 L61.5 91 Q83 82 104 91 Z" fill="#EEF1FF" />
        <path d="M22 79 Q34 75 50 78 M22 85 Q34 81 46 84 M70 78 Q86 75 98 79 M74 84 Q86 81 98 85"
          fill="none" stroke="var(--color-brand-200)" strokeWidth="2" strokeLinecap="round" />
        {/* spine */}
        <path d="M60 38 V94" stroke="var(--color-pub-blue)" strokeWidth="3" strokeLinecap="round" />

        {/* face */}
        <g className="steve-face">
          {asleep ? (
            <path d="M33 56 Q39 61 45 56 M75 56 Q81 61 87 56" fill="none" stroke="#10162F" strokeWidth="3" strokeLinecap="round" />
          ) : (
            <g className="steve-eyes">
              <g className="steve-eye">
                <ellipse cx="39" cy="55" rx="5" ry="6.5" fill="#10162F" />
                <circle cx="41" cy="52.5" r="1.8" fill="#fff" />
              </g>
              <g className="steve-eye">
                <ellipse cx="81" cy="55" rx="5" ry="6.5" fill="#10162F" />
                <circle cx="83" cy="52.5" r="1.8" fill="#fff" />
              </g>
            </g>
          )}
          <ellipse cx="29" cy="66" rx="5" ry="3" fill="#F9A8D4" opacity=".55" />
          <ellipse cx="91" cy="66" rx="5" ry="3" fill="#F9A8D4" opacity=".55" />
          {cheering || mood === 'wave' ? (
            <path d="M49 65 Q60 80 71 65 Z" fill="#10162F" stroke="#10162F" strokeWidth="2" strokeLinejoin="round" />
          ) : mood === 'think' ? (
            <ellipse cx="62" cy="69" rx="3.5" ry="4" fill="#10162F" />
          ) : asleep ? (
            <path d="M54 69 Q60 71 66 69" fill="none" stroke="#10162F" strokeWidth="2.5" strokeLinecap="round" />
          ) : (
            <path d="M50 66 Q60 75 70 66" fill="none" stroke="#10162F" strokeWidth="3" strokeLinecap="round" />
          )}
        </g>
      </g>

      {/* mood extras */}
      {mood === 'think' && (
        <g className="steve-think-dots" fill="var(--color-pub-blue-bright)">
          <circle cx="86" cy="22" r="3.5" />
          <circle cx="98" cy="12" r="4.5" />
          <circle cx="112" cy="0" r="5.5" />
        </g>
      )}
      {asleep && (
        <g className="steve-zzz" fill="var(--color-pub-violet-bright)" fontFamily="Inter, system-ui, sans-serif" fontWeight="800">
          <text x="88" y="22" fontSize="14">z</text>
          <text x="98" y="8" fontSize="18">z</text>
          <text x="110" y="-8" fontSize="22">Z</text>
        </g>
      )}
      {cheering && (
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
