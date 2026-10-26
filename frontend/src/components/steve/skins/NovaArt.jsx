import MoodFace from './MoodFace';

const GOLD = '#FDE047';
const GOLD_EDGE = '#FACC15';
// Five-point star around (60, 62): outer radius 40, inner 21.
const STAR = 'M60 22 L72.3 45 L98 49.6 L80 68.5 L83.5 94.4 L60 83 L36.5 94.4 L40 68.5 L22 49.6 L47.7 45 Z';

/** Nova: a beaming star with a comet tail, who floats instead of walking. */
export default function NovaArt({ mood }) {
  return (
    <>
      <ellipse className="steve-shadow" cx="60" cy="116" rx="18" ry="3.5" />
      <g className="steve-body">
        {/* comet tail */}
        <g className="steve-tail">
          <path d="M40 80 Q18 98 -6 104 Q14 92 30 74 Z" fill="#F472B6" opacity=".75" />
          <path d="M44 88 Q28 104 6 114 Q22 100 36 84 Z" fill="#A78BFA" opacity=".7" />
          <path d="M36 70 Q14 80 -8 82 Q12 76 30 64 Z" fill="#60A5FA" opacity=".65" />
        </g>

        {/* sparkle hands */}
        <g className="steve-arm steve-arm-l">
          <path d="M26 66 Q18 70 14 78" fill="none" stroke={GOLD_EDGE} strokeWidth="3.5" strokeLinecap="round" />
          <path d="M14 72 L15.5 76.5 L20 78 L15.5 79.5 L14 84 L12.5 79.5 L8 78 L12.5 76.5 Z" fill={GOLD} />
        </g>
        <g className="steve-arm steve-arm-r">
          <path d="M94 66 Q102 70 106 78" fill="none" stroke={GOLD_EDGE} strokeWidth="3.5" strokeLinecap="round" />
          <path d="M106 72 L107.5 76.5 L112 78 L107.5 79.5 L106 84 L104.5 79.5 L100 78 L104.5 76.5 Z" fill={GOLD} />
        </g>

        <path className="steve-star" d={STAR} fill={GOLD} stroke={GOLD_EDGE} strokeWidth="6" strokeLinejoin="round" />
        <path d="M60 30 L66 44" stroke="#FEF9C3" strokeWidth="3" strokeLinecap="round" opacity=".8" />
        <ellipse cx="45" cy="70" rx="4.5" ry="2.8" fill="#FB7185" opacity=".55" />
        <ellipse cx="75" cy="70" rx="4.5" ry="2.8" fill="#FB7185" opacity=".55" />
        <MoodFace mood={mood} eyes={[[51, 60], [69, 60]]} rx={3.8} ry={5} ink="#3B0764" mouth={{ x: 60, y: 69, w: 6 }} />
      </g>
    </>
  );
}
