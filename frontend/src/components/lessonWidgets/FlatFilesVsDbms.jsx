import { useState } from 'react';
import { ControlRow, Toggle } from './primitives';
import { useNarration, WidgetFrame } from './WidgetFrame';
import { flatStart, PHONE, staleViews, VIEWS } from './logic';

const CHECK = {
  prompt: "With the DBMS on, how many stored copies of Asha's phone are there?",
  options: [{ text: '1', correct: true }, { text: '2' }, { text: '3' }],
  hint: 'Three screens show the phone. Ask how many places actually store it. Try editing one and watch the others.',
  praise: 'Yes. One stored fact, three views of it. That is controlled redundancy.',
};

export default function FlatFilesVsDbms({ topicId, hideCheck = false }) {
  const [dbms, setDbms] = useState(false);
  const [phones, setPhones] = useState(flatStart);
  const [edited, setEdited] = useState(null);
  const [shared, setShared] = useState(PHONE);

  const stale = dbms ? [] : staleViews(phones, edited);
  const valueOf = (view) => (dbms ? shared : phones[view]);
  const edit = (view, value) => {
    if (dbms) {
      setShared(value);
      return;
    }
    setPhones((p) => ({ ...p, [view]: value }));
    setEdited(view);
  };
  const reset = () => {
    setPhones(flatStart());
    setEdited(null);
    setShared(PHONE);
  };

  useNarration(`${dbms}:${stale.length}`, dbms
    ? 'One source of truth now. Edit it anywhere and all three screens follow.'
    : stale.length ? "Inconsistent! Each office keeps its own copy, so the others still have Asha's old number." : 'All three copies match again.',
  stale.length ? 'encourage' : 'happy');

  return (
    <WidgetFrame title="Flat Files vs DBMS" topicId={topicId} hideCheck={hideCheck} onReset={() => { reset(); setDbms(false); }} check={CHECK}
      intro="The library, exam cell and hostel all need Asha's phone number. Edit one and see what happens."
      describe={() => `mode is ${dbms ? 'DBMS' : 'flat files'}, and the phone shows ${VIEWS.map((v) => `${v}: ${valueOf(v)}`).join(', ')}.`}>
      <ControlRow>
        <Toggle label="Use a DBMS" checked={dbms} onChange={(v) => { setDbms(v); reset(); }} />
      </ControlRow>
      <div className="grid gap-3 sm:grid-cols-3">
        {VIEWS.map((view) => {
          const isStale = stale.includes(view);
          return (
            <label key={view} className={`rounded-xl border p-3 text-sm transition-colors duration-300 ${isStale ? 'border-red-400/50 bg-red-500/10' : 'border-card-border'}`}>
              <span className="block text-xs font-semibold uppercase tracking-wide text-text-muted">{view}</span>
              <span className="block text-text-main font-medium mt-1">Asha</span>
              <input aria-label={`${view} phone`} value={valueOf(view)} onChange={(e) => edit(view, e.target.value)}
                className={`mt-1 w-full rounded-md border border-card-border bg-app-bg px-2 py-1 tabular-nums focus:border-sage-accent focus:outline-none ${isStale ? 'text-red-400' : 'text-text-main'}`} />
              {isStale && <span className="block mt-1 text-xs text-red-400">Stale copy</span>}
            </label>
          );
        })}
      </div>
      <p data-testid="flat-status" role="status" className={`mt-3 text-sm font-semibold ${stale.length ? 'text-red-400' : 'text-text-main'}`}>
        {dbms ? 'One stored value, three views.' : stale.length ? `${stale.length} of 3 copies are out of date.` : 'Three separate copies, all matching for now.'}
      </p>
    </WidgetFrame>
  );
}
