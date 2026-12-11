import { useState } from 'react';
import { Info } from 'lucide-react';
import { KNOWLEDGE_TIP } from './knowledgeUtils';

/** logic-fixes 2.4: what the "Knowledge" number means. Tap (or hover) the i. */
export default function KnowledgeTip({ light = false }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="relative inline-flex">
      <button type="button" onClick={(e) => { e.preventDefault(); e.stopPropagation(); setOpen((o) => !o); }} onBlur={() => setOpen(false)}
        aria-label="What does Knowledge mean?" aria-expanded={open} title={KNOWLEDGE_TIP} data-testid="knowledge-tip"
        className={`grid h-11 w-11 -my-2 place-items-center rounded-full ${light ? 'text-white' : 'text-text-muted'}`}>
        <Info className="h-4 w-4" aria-hidden="true" />
      </button>
      {open && (
        <span role="tooltip" className="absolute left-1/2 top-full z-30 w-56 -translate-x-1/2 rounded-xl border border-slate-300 bg-white p-3 text-left text-xs font-medium normal-case text-slate-800 shadow-lg">
          {KNOWLEDGE_TIP}
        </span>
      )}
    </span>
  );
}
