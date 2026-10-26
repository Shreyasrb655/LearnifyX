import MoodFace from './MoodFace';

const OUTER = '#F97316';
const MID = '#FB923C';
const CORE = '#FDE68A';

/** Ember: a lively little flame sprite sitting on a log, always flickering. */
export default function EmberArt({ mood }) {
  return (
    <>
      <ellipse className="steve-shadow" cx="60" cy="114" rx="26" ry="4.5" />
      <g className="steve-body">
        {/* log */}
        <rect x="40" y="100" width="40" height="8" rx="4" fill="#78350F" />
        <circle cx="76" cy="104" r="3" fill="#A16207" />

        {/* flame arms */}
        <g className="steve-arm steve-arm-l">
          <path d="M40 76 Q30 78 24 70" fill="none" stroke={OUTER} strokeWidth="5" strokeLinecap="round" />
          <path d="M24 62 Q30 68 24 74 Q18 68 24 62 Z" fill={CORE} />
        </g>
        <g className="steve-arm steve-arm-r">
          <path d="M80 76 Q90 78 96 70" fill="none" stroke={OUTER} strokeWidth="5" strokeLinecap="round" />
          <path d="M96 62 Q102 68 96 74 Q90 68 96 62 Z" fill={CORE} />
        </g>

        <g className="steve-flame">
          <path d="M60 14 Q74 36 84 56 Q96 84 72 101 Q60 106 48 101 Q24 84 36 56 Q46 36 60 14 Z" fill={OUTER} />
          <path className="steve-flick" d="M40 52 Q32 38 38 24 Q46 40 46 50 Z" fill={MID} />
          <path className="steve-flick steve-flick-2" d="M80 50 Q90 40 86 28 Q78 40 76 48 Z" fill={MID} />
          <path d="M60 40 Q72 56 76 72 Q80 94 60 99 Q40 94 44 72 Q48 56 60 40 Z" fill={MID} />
          <path d="M60 58 Q68 68 70 78 Q72 94 60 96 Q48 94 50 78 Q52 68 60 58 Z" fill={CORE} />
        </g>
        <MoodFace mood={mood} eyes={[[52, 74], [68, 74]]} rx={3.6} ry={5} ink="#431407" mouth={{ x: 60, y: 84, w: 5 }} />
      </g>
    </>
  );
}
