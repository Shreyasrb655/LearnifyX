import { motion } from 'framer-motion';
import { Heart } from 'lucide-react';
import { ToolButton } from './sceneUi';
import { sc, tint } from './sceneColors';

// Relational model ch2 "ER model": a small ER diagram drawn live. Rectangles are entities, the
// diamond a relationship, ovals attributes; cardinality letters sit on the connecting lines; the
// weak entity gets a double border once marked.

const tapCls = (on) => `transition-colors cursor-pointer ${on ? 'stroke-scene-frontier' : 'stroke-current'}`;

function ErBuildScene({ state, derived, dispatch }) {
  const tap = (shape) => dispatch({ type: 'tapShape', shape });
  const markWeak = (shape) => dispatch({ type: 'markWeak', shape });
  const on = (id) => state.tapped === id;
  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-scene-line bg-scene-panel p-2 sm:p-4 text-scene-ink">
        <svg viewBox="0 0 640 300" className="w-full" role="img" aria-label="ER diagram: Student enrols in Course">
          {/* connecting lines */}
          <line x1="150" y1="110" x2="285" y2="110" stroke="currentColor" strokeOpacity="0.45" />
          <line x1="355" y1="110" x2="500" y2="110" stroke="currentColor" strokeOpacity="0.45" />
          <line x1="95" y1="85" x2="70" y2="52" stroke="currentColor" strokeOpacity="0.45" />
          <line x1="548" y1="85" x2="572" y2="52" stroke="currentColor" strokeOpacity="0.45" />
          {state.likesAdded && <path d="M 110 135 C 200 215 440 215 530 135" fill="none" stroke={sc('special')} strokeOpacity="0.7" strokeDasharray="5 4" />}

          {/* Student */}
          <g data-scene-id="shape-student" onClick={() => tap('shape-student')} className="cursor-pointer">
            <rect x="40" y="85" width="110" height="50" rx="8" fill={tint('active', 15)} strokeWidth="2.5" className={tapCls(on('shape-student'))} stroke={sc('active')} />
            <text x="95" y="115" textAnchor="middle" fontSize="16" fontWeight="700" className="fill-current">Student</text>
          </g>
          {/* Course */}
          <g data-scene-id="shape-course" onClick={() => tap('shape-course')} className="cursor-pointer">
            <rect x="500" y="85" width="100" height="50" rx="8" fill={tint('active', 15)} strokeWidth="2.5" className={tapCls(on('shape-course'))} stroke={sc('active')} />
            <text x="550" y="115" textAnchor="middle" fontSize="16" fontWeight="700" className="fill-current">Course</text>
          </g>
          {/* Enrols diamond */}
          <g data-scene-id="shape-enrols" onClick={() => tap('shape-enrols')} className="cursor-pointer">
            <polygon points="320,75 390,110 320,145 250,110" fill={tint('special', 18)} strokeWidth="2.5" className={tapCls(on('shape-enrols'))} stroke={sc('special')} />
            <text x="320" y="115" textAnchor="middle" fontSize="15" fontWeight="700" className="fill-current">Enrols</text>
          </g>
          {/* attributes */}
          <g data-scene-id="shape-name" onClick={() => tap('shape-name')} className="cursor-pointer">
            <ellipse cx="60" cy="38" rx="42" ry="18" fill={tint('done', 12)} strokeWidth="2" className={tapCls(on('shape-name'))} stroke={sc('done')} />
            <text x="60" y="43" textAnchor="middle" fontSize="13" className="fill-current">name</text>
          </g>
          <g data-scene-id="shape-credits" onClick={() => tap('shape-credits')} className="cursor-pointer">
            <ellipse cx="582" cy="38" rx="42" ry="18" fill={tint('done', 12)} strokeWidth="2" className={tapCls(on('shape-credits'))} stroke={sc('done')} />
            <text x="582" y="43" textAnchor="middle" fontSize="13" className="fill-current">credits</text>
          </g>
          {/* cardinality letters */}
          <text x="200" y="100" textAnchor="middle" fontSize="18" fontWeight="800" className="fill-current" data-scene-id="card-left-letter">{state.cardLeft ?? '?'}</text>
          <text x="440" y="100" textAnchor="middle" fontSize="18" fontWeight="800" className="fill-current" data-scene-id="card-right-letter">{state.cardRight ?? '?'}</text>
          {state.likesAdded && <text x="320" y="225" textAnchor="middle" fontSize="13" fontWeight="700" fill={sc('special-ink')}>Likes</text>}

          {/* weak entity twist */}
          {state.weakShown && (
            <>
              <line x1="95" y1="135" x2="95" y2="215" stroke="currentColor" strokeOpacity="0.45" />
              <polygon points="95,195 150,222 95,249 40,222" fill={tint('frontier', 12)} stroke={sc('frontier')} strokeWidth="2" />
              <polygon points="95,201 138,222 95,243 52,222" fill="none" stroke={sc('frontier')} strokeWidth="1.5" />
              <text x="95" y="226" textAnchor="middle" fontSize="11" fontWeight="700" className="fill-current">Pays</text>
              <g data-scene-id="shape-loan" onClick={() => markWeak('shape-loan')} className="cursor-pointer">
                <rect x="250" y="197" width="100" height="50" rx="8" fill={tint('active', 15)} stroke={sc('active')} strokeWidth="2.5" />
                <text x="300" y="222" textAnchor="middle" fontSize="15" fontWeight="700" className="fill-current">Loan</text>
                <text x="300" y="238" textAnchor="middle" fontSize="10" className="fill-current opacity-70">loan_no</text>
              </g>
              <line x1="150" y1="222" x2="250" y2="222" stroke="currentColor" strokeOpacity="0.45" />
              <g data-scene-id="shape-installment" onClick={() => markWeak('shape-installment')} className="cursor-pointer">
                <rect x="430" y="197" width="130" height="50" rx="8" fill={tint('frontier', 10)} stroke={sc('frontier')} strokeWidth="2.5" />
                {state.weakMarked && <motion.rect initial={{ opacity: 0 }} animate={{ opacity: 1 }} x="436" y="203" width="118" height="38" rx="6" fill="none" stroke={sc('frontier')} strokeWidth="2" />}
                <text x="495" y="222" textAnchor="middle" fontSize="15" fontWeight="700" className="fill-current">Installment</text>
                <text x="495" y="238" textAnchor="middle" fontSize="10" className="fill-current opacity-70">seq_no (partial key)</text>
              </g>
              <line x1="350" y1="222" x2="430" y2="222" stroke="currentColor" strokeOpacity="0.45" />
            </>
          )}
        </svg>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1.5">
          <span className="text-xs font-semibold text-scene-ink-soft">Student side:</span>
          {['1', 'M'].map((v) => (
            <ToolButton key={v} id={`card-left-${v}`} active={state.cardLeft === v} onClick={() => dispatch({ type: 'setCard', side: 'left', value: v })} className="!px-3 !py-1">{v}</ToolButton>
          ))}
        </div>
        <div className="flex items-center gap-1.5">
          <span className="text-xs font-semibold text-scene-ink-soft">Course side:</span>
          {['1', 'N'].map((v) => (
            <ToolButton key={v} id={`card-right-${v}`} active={state.cardRight === v} onClick={() => dispatch({ type: 'setCard', side: 'right', value: v })} className="!px-3 !py-1">{v}</ToolButton>
          ))}
        </div>
        {derived.mn && <span className="text-sm font-semibold text-scene-accent-ink" data-scene-id="mn-note">M:N — a student takes many courses, a course holds many students.</span>}
        <ToolButton id="add-likes" active={state.likesAdded} onClick={() => dispatch({ type: 'addLikes' })}>
          <Heart className="h-4 w-4" /> Add a Likes relationship
        </ToolButton>
      </div>
    </div>
  );
}

export default ErBuildScene;
