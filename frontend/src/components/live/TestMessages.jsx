import { useEffect, useRef, useState } from 'react';
import { ChevronDown, MessageSquare } from 'lucide-react';
import { fmtIstTime } from '../../utils/ist';

/**
 * logic-fixes 3.4: messages from the teacher during a test. A solid banner in the page flow (so it
 * never covers the task or the timer) for the oldest unread one, and a small history below it.
 * It never takes focus and opens no dialog, so it can't count as leaving the window.
 * The text is rendered as plain text (React escapes it).
 */
export default function TestMessages({ messages, onSeen }) {
  const [open, setOpen] = useState(false);
  const banner = useRef(null);
  const unread = messages.filter((m) => !m.seen_at);
  const current = unread[0] ?? null;
  const currentId = current?.id;
  useEffect(() => {
    if (currentId) banner.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [currentId]);
  if (!messages.length) return null;
  return (
    <div className="space-y-2" data-testid="test-messages">
      {current && (
        <div ref={banner} role="status" aria-live="assertive" data-testid="teacher-message" data-id={current.id}
          className="flex flex-col gap-3 rounded-2xl border-2 border-b-4 border-amber-600 bg-amber-100 p-4 text-slate-900 sm:flex-row sm:items-center">
          <MessageSquare className="hidden h-6 w-6 shrink-0 text-amber-800 sm:block" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-extrabold uppercase tracking-wider text-amber-900">
              Message from your teacher{unread.length > 1 ? ` (1 of ${unread.length})` : ''}
            </p>
            <p className="mt-1 whitespace-pre-wrap break-words font-semibold">{current.body}</p>
          </div>
          <button type="button" onClick={() => onSeen([current.id])} data-testid="message-ok"
            className="min-h-11 shrink-0 rounded-xl border-b-4 border-amber-900 bg-amber-700 px-5 font-extrabold text-white">
            Got it
          </button>
        </div>
      )}
      <div>
        <button type="button" onClick={() => { setOpen((o) => !o); if (!open) onSeen(unread.map((m) => m.id)); }} aria-expanded={open} data-testid="message-history-toggle"
          className="inline-flex min-h-11 items-center gap-1.5 rounded-full text-sm font-bold text-text-main">
          <MessageSquare className="h-4 w-4" aria-hidden="true" /> Messages ({messages.length})
          <ChevronDown className={`h-4 w-4 ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>
        {open && (
          <ol className="max-h-48 space-y-2 overflow-y-auto rounded-xl border-2 border-slate-300 bg-white p-3 text-sm text-slate-900" data-testid="message-history">
            {messages.map((m) => (
              <li key={m.id} className="flex gap-2">
                <span className="shrink-0 tabular-nums text-slate-500">{fmtIstTime(m.at)}</span>
                <span className="min-w-0 whitespace-pre-wrap break-words">{m.body}</span>
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}
