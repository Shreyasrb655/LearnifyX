import { useEffect, useRef } from 'react';
import { Medal, Sparkles, Target, X } from 'lucide-react';
import SteveCharacter from './SteveCharacter';
import { useSteve } from './steveContext';

const CONFETTI_COLORS = ['var(--color-pub-blue-bright)', 'var(--color-pub-violet-bright)', '#FACC15', 'var(--color-positive)', '#F472B6', '#FB923C'];
// Fixed positions so renders are stable: [left %, delay s, colour index, drift px, spin deg].
const CONFETTI = Array.from({ length: 28 }, (_, i) => [
  (i * 37) % 100, ((i * 7) % 10) / 10, i % CONFETTI_COLORS.length, ((i * 53) % 120) - 60, ((i * 97) % 720) - 360,
]);

const TYPE_LABEL = { level: 'Level up', skin: 'New look unlocked', quest: 'Quest complete', badge: 'Badge earned' };

function RevealItem({ item }) {
  if (item.type === 'skin') {
    return (
      <div className="h-28 w-28 rounded-3xl bg-app-bg/60 border border-card-border flex items-center justify-center">
        <SteveCharacter skin={item.skin} mood="wave" size={92} />
      </div>
    );
  }
  if (item.type === 'level') {
    return (
      <div className="h-24 w-24 rounded-full bg-gradient-to-br from-sage-accent to-accent-2 flex flex-col items-center justify-center text-white shadow-lg shadow-accent-2/30">
        <span className="text-xs font-semibold uppercase tracking-wide opacity-90">Level</span>
        <span className="text-4xl font-extrabold leading-none tabular-nums">{item.level}</span>
      </div>
    );
  }
  const Icon = item.type === 'badge' ? Medal : Target;
  const tone = item.type === 'badge' ? 'bg-yellow-500/15 text-yellow-400 border-yellow-500/40' : 'bg-positive/10 text-positive border-positive/40';
  return (
    <div className={`h-24 w-24 rounded-full border-2 flex items-center justify-center ${tone}`}>
      <Icon className="h-11 w-11" />
    </div>
  );
}

/**
 * The unlock reveal: when a level, skin, quest or badge unlocks, Steve (in the equipped skin)
 * celebrates over confetti with the new item. Reveals queue in SteveProvider and play one at a time.
 */
export default function SteveRevealModal() {
  const steve = useSteve();
  const button = useRef(null);
  const item = steve?.reveal;
  const next = steve?.nextReveal;

  useEffect(() => {
    if (!item) return undefined;
    button.current?.focus();
    const onKey = (e) => {
      if (e.key === 'Escape') next();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [item, next]);

  if (!item) return null;
  const remaining = steve.revealCount - 1;

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="steve-reveal-title">
      <div className="steve-reveal-confetti pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        {CONFETTI.map(([left, delay, color, drift, spin], i) => (
          <span key={`${item.id}-${i}`}
            style={{ left: `${left}%`, animationDelay: `${delay}s`, background: CONFETTI_COLORS[color], '--drift': `${drift}px`, '--spin': `${spin}deg` }} />
        ))}
      </div>

      <div key={item.id} className="steve-reveal-card relative w-full max-w-sm rounded-3xl border border-card-border bg-card-bg p-6 pt-5 text-center shadow-2xl shadow-black/50">
        <button type="button" onClick={next} aria-label="Close" className="absolute top-3 right-3 p-1.5 rounded-full text-text-muted hover:text-text-main hover:bg-app-bg">
          <X className="h-4 w-4" />
        </button>
        <p className="flex items-center justify-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-accent-ink">
          <Sparkles className="h-3.5 w-3.5" /> {TYPE_LABEL[item.type]}
        </p>

        <div className="mt-4 flex items-end justify-center gap-4">
          <SteveCharacter mood="celebrate" size={item.type === 'skin' ? 84 : 104} />
          <RevealItem item={item} />
        </div>

        <h2 id="steve-reveal-title" className="mt-4 text-2xl font-extrabold text-text-main">{item.title}</h2>
        <p className="text-sm font-medium text-text-main/90">{item.subtitle}</p>
        {item.detail && <p className="mt-1 text-sm text-text-muted">{item.detail}</p>}

        <button ref={button} type="button" onClick={next}
          className="btn-gradient mt-6 w-full rounded-full py-2.5 font-semibold text-white">
          {remaining > 0 ? `Nice! Next (${remaining} more)` : 'Awesome!'}
        </button>
      </div>
    </div>
  );
}
