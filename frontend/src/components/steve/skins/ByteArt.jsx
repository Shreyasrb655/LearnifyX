import MoodFace from './MoodFace';

const STEEL = '#CBD5E1';
const STEEL_DARK = '#64748B';
const CYAN = '#22D3EE';

/** Byte: a boxy little robot with a glowing visor, antenna and chest light. */
export default function ByteArt({ mood }) {
  return (
    <>
      <ellipse className="steve-shadow" cx="60" cy="114" rx="24" ry="4" />
      <g className="steve-body">
        {/* feet */}
        <rect x="42" y="100" width="14" height="8" rx="3" fill="#475569" />
        <rect x="64" y="100" width="14" height="8" rx="3" fill="#475569" />
        <rect x="50" y="94" width="5" height="8" fill={STEEL_DARK} />
        <rect x="65" y="94" width="5" height="8" fill={STEEL_DARK} />

        {/* arms: jointed, with pincer hands */}
        <g className="steve-arm steve-arm-l">
          <path d="M40 80 L30 86 L26 96" fill="none" stroke={STEEL_DARK} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M22 98 Q26 104 30 98" fill="none" stroke={CYAN} strokeWidth="3.5" strokeLinecap="round" />
        </g>
        <g className="steve-arm steve-arm-r">
          <path d="M80 80 L90 86 L94 96" fill="none" stroke={STEEL_DARK} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M90 98 Q94 104 98 98" fill="none" stroke={CYAN} strokeWidth="3.5" strokeLinecap="round" />
        </g>

        {/* torso */}
        <rect x="38" y="74" width="44" height="24" rx="6" fill="#94A3B8" />
        <circle className="steve-chest" cx="60" cy="86" r="5" fill={CYAN} />
        <path d="M44 80 h6 M44 86 h6 M70 80 h6" stroke={STEEL_DARK} strokeWidth="2" strokeLinecap="round" />

        {/* antenna */}
        <path d="M60 30 V16" stroke={STEEL_DARK} strokeWidth="3" strokeLinecap="round" />
        <circle className="steve-antenna" cx="60" cy="13" r="4.5" fill={CYAN} />

        {/* head */}
        <rect x="28" y="28" width="64" height="46" rx="11" fill={STEEL} />
        <circle cx="26" cy="51" r="5" fill={STEEL_DARK} />
        <circle cx="94" cy="51" r="5" fill={STEEL_DARK} />
        <rect x="35" y="36" width="50" height="30" rx="8" fill="#0F172A" />
        <MoodFace mood={mood} eyes={[[49, 48], [71, 48]]} rx={4.5} ry={5.5} ink={CYAN} shine="#ECFEFF"
          mouth={{ x: 60, y: 57, w: 7 }} />
      </g>
    </>
  );
}
