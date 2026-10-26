import MoodFace from './MoodFace';

/** Steve (default): a friendly open book, brand blue and violet. */
export default function SteveArt({ mood }) {
  return (
    <>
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
        <path className="steve-ribbon" d="M64 93 V108 L67.5 104.5 L71 108 V91" fill="var(--color-pub-violet-bright)" />
        {/* pages */}
        <path className="steve-page-l" d="M16 40 Q37 31 58.5 39.5 L58.5 91 Q37 82 16 91 Z" fill="#F5F7FF" />
        <path className="steve-page-r" d="M104 40 Q83 31 61.5 39.5 L61.5 91 Q83 82 104 91 Z" fill="#EEF1FF" />
        <path d="M22 79 Q34 75 50 78 M22 85 Q34 81 46 84 M70 78 Q86 75 98 79 M74 84 Q86 81 98 85"
          fill="none" stroke="var(--color-brand-200)" strokeWidth="2" strokeLinecap="round" />
        {/* spine */}
        <path d="M60 38 V94" stroke="var(--color-pub-blue)" strokeWidth="3" strokeLinecap="round" />

        <ellipse cx="29" cy="66" rx="5" ry="3" fill="#F9A8D4" opacity=".55" />
        <ellipse cx="91" cy="66" rx="5" ry="3" fill="#F9A8D4" opacity=".55" />
        <MoodFace mood={mood} eyes={[[39, 55], [81, 55]]} mouth={{ x: 60, y: 66, w: 10 }} />
      </g>
    </>
  );
}
