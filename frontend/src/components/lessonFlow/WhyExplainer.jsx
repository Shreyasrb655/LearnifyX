import { useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { MessageCircle, RotateCcw, Sparkles } from 'lucide-react';
import Markdown from '../common/Markdown';
import SteveCharacter from '../steve/SteveCharacter';
import { useSteve } from '../steve/steveContext';
import { steveEvents } from '../steve/steveBus';
import { chunkExplanation, plainly, preview, simplerTake } from './explainChunks';

const pill = 'inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-sm font-medium';
const yesBtn = `${pill} bg-sage-accent text-btn-primary-text hover:bg-sage-accent/90`;
const noBtn = `${pill} border border-card-border text-text-main hover:bg-app-bg`;

/**
 * "Why?": Steve walks the step's own explanation (explanation_md / reveal_md) a chunk at a time,
 * asking "Make sense?" after each. Yes moves on; No gets a simpler take on that chunk (which part,
 * or a plainer restatement). Everything comes from the authored text, so no AI call is made.
 */
export default function WhyExplainer({ md, stepId }) {
  const chunks = useMemo(() => chunkExplanation(md), [md]);
  const reduceMotion = useReducedMotion();
  const openPanel = useSteve()?.openPanel;
  const [open, setOpen] = useState(false);
  // view: chunk | choose | part | stuck | done
  const [state, setState] = useState({ i: 0, view: 'chunk', text: null, parts: null });

  if (!chunks.length) return null;

  const start = () => {
    setOpen(true);
    setState({ i: 0, view: 'chunk', text: null, parts: null });
    steveEvents.onExplain('open');
  };
  const nextChunk = () => {
    steveEvents.onExplain('yes');
    setState((s) => (s.i + 1 >= chunks.length ? { ...s, view: 'done' } : { i: s.i + 1, view: 'chunk', text: null, parts: null }));
  };
  const no = () => {
    steveEvents.onExplain('no');
    setState((s) => {
      if (s.view !== 'chunk') return { ...s, view: 'stuck' };
      const take = simplerTake(chunks[s.i]);
      if (take.kind === 'choose') return { ...s, view: 'choose', parts: take.parts };
      if (take.kind === 'plain') return { ...s, view: 'part', text: take.text };
      return { ...s, view: 'stuck' };
    });
  };
  const pickPart = (part) => {
    steveEvents.onExplain('open');
    setState((s) => ({ ...s, view: 'part', text: plainly(part) ?? part }));
  };

  if (!open) {
    return (
      <button type="button" onClick={start} data-testid="why-open"
        className="mt-4 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-sage-accent/50 text-sm font-medium text-accent-ink hover:bg-sage-accent/10">
        <Sparkles className="h-4 w-4" /> Why? Explain it
      </button>
    );
  }

  const { i, view } = state;
  let said;
  let buttons;
  const sense = (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      <span className="text-sm text-text-muted mr-1">Make sense?</span>
      <button type="button" onClick={nextChunk} className={yesBtn} data-testid="why-yes">Yes</button>
      <button type="button" onClick={no} className={noBtn} data-testid="why-no">No</button>
    </div>
  );
  if (view === 'chunk') {
    said = <Markdown className="text-sm text-text-main/90">{chunks[i]}</Markdown>;
    buttons = sense;
  } else if (view === 'choose') {
    said = <p className="text-sm text-text-main/90">Okay. Which part is the tricky one?</p>;
    buttons = (
      <div className="mt-3 flex flex-col sm:flex-row flex-wrap gap-2">
        {state.parts.map((p) => (
          <button key={p} type="button" onClick={() => pickPart(p)} data-testid="why-part"
            className={`${noBtn} text-left justify-start`}>{preview(p)}</button>
        ))}
      </div>
    );
  } else if (view === 'part') {
    said = (
      <div className="text-sm text-text-main/90">
        <p className="text-xs font-semibold uppercase tracking-wide text-text-muted mb-1">Just this bit</p>
        <Markdown>{state.text}</Markdown>
      </div>
    );
    buttons = sense;
  } else if (view === 'stuck') {
    said = <p className="text-sm text-text-main/90">That's as simply as the card puts it. Want to talk it through with me, or keep going?</p>;
    buttons = (
      <div className="mt-3 flex flex-wrap gap-2">
        {openPanel && (
          <button type="button" onClick={openPanel} className={noBtn} data-testid="why-chat">
            <MessageCircle className="h-4 w-4" /> Ask Steve
          </button>
        )}
        <button type="button" onClick={nextChunk} className={yesBtn} data-testid="why-continue">Keep going</button>
      </div>
    );
  } else {
    said = <p className="text-sm text-text-main/90">That's the whole idea. Nice work sticking with it.</p>;
    buttons = (
      <div className="mt-3">
        <button type="button" onClick={start} className={noBtn} data-testid="why-restart">
          <RotateCcw className="h-4 w-4" /> Walk me through it again
        </button>
      </div>
    );
  }

  return (
    <div className="mt-4 rounded-xl border border-sage-accent/30 bg-sage-accent/5 p-4" data-testid="why-panel" data-why-step={stepId}>
      <div className="flex gap-3">
        <div className="shrink-0 -mt-1" aria-hidden>
          <SteveCharacter mood={view === 'done' ? 'happy' : view === 'chunk' ? 'idle' : 'encourage'} size={44} />
        </div>
        <div className="min-w-0 flex-1" role="status" aria-live="polite">
          <div className="flex items-center justify-between gap-2 mb-1">
            <p className="text-xs font-semibold uppercase tracking-wide text-accent-ink">Steve explains</p>
            {view !== 'done' && <span className="text-xs text-text-muted tabular-nums">{i + 1} / {chunks.length}</span>}
          </div>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={`${i}-${view}`} data-testid="why-said" data-why-view={view}
              initial={reduceMotion ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
              exit={reduceMotion ? undefined : { opacity: 0, y: -4 }} transition={{ duration: 0.18 }}>
              {said}
              {buttons}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
