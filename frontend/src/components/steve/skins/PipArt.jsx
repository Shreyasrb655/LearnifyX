import MoodFace from './MoodFace';

const FUR = '#F97316';
const CREAM = '#FFF7ED';
const DARK = '#1C1917';

/** Pip: a quick, curious fox with a bushy tail and twitchy ears. */
export default function PipArt({ mood }) {
  return (
    <>
      <ellipse className="steve-shadow" cx="60" cy="114" rx="26" ry="4.5" />
      <g className="steve-body">
        {/* tail, behind everything */}
        <g className="steve-tail">
          <path d="M76 96 Q104 98 108 72 Q110 56 98 48 Q100 66 88 76 Q80 84 72 88 Z" fill={FUR} />
          <path d="M98 48 Q110 56 108 72 Q102 62 96 58 Z" fill={CREAM} />
        </g>

        {/* feet */}
        <ellipse cx="50" cy="105" rx="7" ry="4" fill={DARK} />
        <ellipse cx="70" cy="105" rx="7" ry="4" fill={DARK} />

        {/* arms */}
        <g className="steve-arm steve-arm-l">
          <path d="M44 84 Q36 90 34 98" fill="none" stroke={FUR} strokeWidth="6" strokeLinecap="round" />
          <circle cx="34" cy="99" r="3.5" fill={DARK} />
        </g>
        <g className="steve-arm steve-arm-r">
          <path d="M76 84 Q84 90 86 98" fill="none" stroke={FUR} strokeWidth="6" strokeLinecap="round" />
          <circle cx="86" cy="99" r="3.5" fill={DARK} />
        </g>

        {/* body */}
        <ellipse cx="60" cy="90" rx="19" ry="15" fill={FUR} />
        <ellipse cx="60" cy="93" rx="11" ry="10" fill={CREAM} />

        {/* ears */}
        <g className="steve-ear steve-ear-l">
          <path d="M32 52 L28 18 L52 38 Z" fill={FUR} />
          <path d="M34 44 L32 26 L46 38 Z" fill={DARK} />
        </g>
        <g className="steve-ear steve-ear-r">
          <path d="M88 52 L92 18 L68 38 Z" fill={FUR} />
          <path d="M86 44 L88 26 L74 38 Z" fill={DARK} />
        </g>

        {/* head */}
        <path d="M26 50 Q60 26 94 50 Q90 72 60 82 Q30 72 26 50 Z" fill={FUR} />
        <path d="M30 56 Q44 64 60 81 Q38 76 30 56 Z" fill={CREAM} />
        <path d="M90 56 Q76 64 60 81 Q82 76 90 56 Z" fill={CREAM} />
        <ellipse cx="60" cy="70" rx="4.5" ry="3.2" fill={DARK} />
        <MoodFace mood={mood} eyes={[[46, 53], [74, 53]]} rx={4} ry={5.5} ink={DARK} mouth={{ x: 60, y: 74, w: 5 }} />
      </g>
    </>
  );
}
