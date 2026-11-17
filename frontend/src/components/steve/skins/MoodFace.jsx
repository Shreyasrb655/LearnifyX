/**
 * Eyes + mouth that follow Steve's mood, shared by every skin. Each skin passes where its face sits.
 * eyes: [[x, y], [x, y]] centres; mouth: { x, y, w } (w = half width).
 */
export default function MoodFace({ mood, eyes, rx = 5, ry = 6.5, ink = '#10162F', shine = '#fff', mouth, mouthInk = ink }) {
  const { x: mx, y: my, w } = mouth;
  const stroke = Math.max(2, w / 3.6);
  // Phase 9 "oops": eyes widen for a moment (the small O mouth is below).
  const oops = mood === 'oops';
  const erx = oops ? rx * 1.18 : rx;
  const ery = oops ? ry * 1.22 : ry;
  return (
    <g className="steve-face">
      {mood === 'rest' ? (
        <path d={eyes.map(([x, y]) => `M${x - rx - 1} ${y} Q${x} ${y + ry * 0.8} ${x + rx + 1} ${y}`).join(' ')}
          fill="none" stroke={ink} strokeWidth={stroke} strokeLinecap="round" />
      ) : (
        <g className="steve-eyes">
          {eyes.map(([x, y]) => (
            <g key={x} className="steve-eye">
              <ellipse cx={x} cy={y} rx={erx} ry={ery} fill={ink} />
              {shine && <circle cx={x + erx * 0.4} cy={y - ery * 0.4} r={Math.max(1.2, erx * 0.36)} fill={shine} />}
            </g>
          ))}
        </g>
      )}
      {mood === 'wave' || mood === 'celebrate' || mood === 'happy' ? (
        <path d={`M${mx - w} ${my} Q${mx} ${my + w * 1.5} ${mx + w} ${my} Z`} fill={mouthInk} stroke={mouthInk} strokeWidth="2" strokeLinejoin="round" />
      ) : mood === 'oops' ? (
        <ellipse cx={mx} cy={my + 3} rx={w * 0.32} ry={w * 0.38} fill={mouthInk} />
      ) : mood === 'cheerup' ? (
        <path d={`M${mx - w * 1.1} ${my - 1} Q${mx} ${my + w * 1.25} ${mx + w * 1.1} ${my - 1}`} fill="none" stroke={mouthInk} strokeWidth={stroke * 1.05} strokeLinecap="round" />
      ) : mood === 'think' ? (
        <ellipse cx={mx + 2} cy={my + 3} rx={w * 0.35} ry={w * 0.4} fill={mouthInk} />
      ) : mood === 'rest' ? (
        <path d={`M${mx - w * 0.6} ${my + 3} Q${mx} ${my + 5} ${mx + w * 0.6} ${my + 3}`} fill="none" stroke={mouthInk} strokeWidth={stroke * 0.85} strokeLinecap="round" />
      ) : (
        <path d={`M${mx - w} ${my} Q${mx} ${my + w * 0.9} ${mx + w} ${my}`} fill="none" stroke={mouthInk} strokeWidth={stroke} strokeLinecap="round" />
      )}
    </g>
  );
}
