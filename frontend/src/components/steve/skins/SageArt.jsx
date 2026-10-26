import MoodFace from './MoodFace';

const FEATHER = '#7C5A3A';
const WING = '#5B4129';
const BELLY = '#EADBC4';
const AMBER = '#F59E0B';

/** Sage: a wise, round owl with big amber-ringed eyes and ear tufts. Wings are the arms. */
export default function SageArt({ mood }) {
  return (
    <>
      <ellipse className="steve-shadow" cx="60" cy="115" rx="26" ry="4.5" />
      <g className="steve-body">
        {/* feet */}
        <path d="M50 104 l-4 5 M52 105 v6 M54 104 l4 5 M66 104 l-4 5 M68 105 v6 M70 104 l4 5"
          stroke={AMBER} strokeWidth="2.5" strokeLinecap="round" />

        {/* wings */}
        <g className="steve-arm steve-arm-l">
          <path d="M34 58 Q16 74 24 98 Q32 90 36 76 Z" fill={WING} />
        </g>
        <g className="steve-arm steve-arm-r">
          <path d="M86 58 Q104 74 96 98 Q88 90 84 76 Z" fill={WING} />
        </g>

        {/* ear tufts */}
        <g className="steve-ear steve-ear-l"><path d="M34 40 L28 18 L48 32 Z" fill={FEATHER} /></g>
        <g className="steve-ear steve-ear-r"><path d="M86 40 L92 18 L72 32 Z" fill={FEATHER} /></g>

        {/* body */}
        <ellipse cx="60" cy="68" rx="30" ry="38" fill={FEATHER} />
        <ellipse cx="60" cy="82" rx="18" ry="20" fill={BELLY} />
        <path d="M52 78 l3 3 l3 -3 M62 78 l3 3 l3 -3 M56 88 l3 3 l3 -3 M48 88 l2.5 2.5 M70 88 l-2.5 2.5"
          fill="none" stroke="#B8A486" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />

        {/* eye discs */}
        <circle cx="47" cy="54" r="12" fill="#FFFBEB" stroke={AMBER} strokeWidth="3" />
        <circle cx="73" cy="54" r="12" fill="#FFFBEB" stroke={AMBER} strokeWidth="3" />
        <MoodFace mood={mood} eyes={[[47, 54], [73, 54]]} rx={5} ry={5.5} ink="#1F1408"
          mouth={{ x: 60, y: 76, w: 4 }} mouthInk="#9A3412" />
        {/* beak, over the mouth line so the owl reads as an owl */}
        <path d="M55 63 L65 63 L60 72 Z" fill={AMBER} />
      </g>
    </>
  );
}
