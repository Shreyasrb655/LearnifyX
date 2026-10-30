import { useEffect, useRef, useState } from 'react';
import { Loader2, RotateCw, Send, X } from 'lucide-react';
import Markdown from '../common/Markdown';
import { skinFor } from './steveSkins';
import SteveCharacter from './SteveCharacter';
import { useSteve, useSteveChat } from './steveContext';

const TOPIC_STARTERS = ['Quiz me on this topic', 'Explain this topic simply', 'What should I study next?'];
const GENERAL_STARTERS = ['What should I study next?', 'Give me a study tip', "I'm feeling stuck"];

/**
 * Multi-turn Steve chat. With topicId it's grounded in that topic's lesson (POST /steve/chat with
 * topic_id); without, Steve is a general study buddy. The conversation lives in SteveProvider, so
 * the in-page panel and the floating companion's panel show the same one.
 * variant: 'inline' (in a page) or 'floating' (the companion's expanded panel, with a close button).
 */
export default function SteveChatPanel({ topicId = null, topicName = null, variant = 'inline', onClose }) {
  const steve = useSteve();
  const { messages, thinking, error, ask } = useSteveChat(topicId);
  const [draft, setDraft] = useState('');
  const scroller = useRef(null);
  const input = useRef(null);
  // The skin changes Steve's look and accents only; he is always "Steve".
  const { look } = skinFor(steve?.skin?.key);
  const grounded = Boolean(topicId);
  const floating = variant === 'floating';

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' });
  }, [messages, thinking]);
  useEffect(() => {
    if (floating) input.current?.focus();
  }, [floating]);

  const send = (text) => {
    if (!text.trim() || thinking) return;
    setDraft('');
    ask(text);
  };
  const onSubmit = (e) => {
    e.preventDefault();
    send(draft);
  };

  const shell = floating
    ? 'h-full shadow-2xl shadow-black/40'
    : 'h-[32rem] lg:h-[calc(100vh-10rem)] lg:max-h-[44rem]';

  return (
    <section className={`bg-card-bg border border-card-border rounded-2xl flex flex-col ${shell}`} aria-label="Chat with Steve">
      <header className="px-4 py-3 border-b border-card-border flex items-center gap-3">
        <SteveCharacter mood={steve?.mood ?? 'idle'} size={40} className="shrink-0" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-text-main truncate">Steve</p>
          <p className="text-xs text-text-muted truncate">
            {grounded ? `Ask anything about ${topicName ?? 'this topic'}. I answer from this lesson.` : 'Study-buddy mode. Open a topic for lesson help.'}
          </p>
        </div>
        {onClose && (
          <button type="button" onClick={onClose} aria-label="Close chat"
            className="p-1.5 rounded-full text-text-muted hover:text-text-main hover:bg-app-bg">
            <X className="h-4 w-4" />
          </button>
        )}
      </header>

      <div ref={scroller} className="flex-1 overflow-y-auto px-5 py-4 space-y-4 custom-scrollbar" aria-live="polite">
        {messages.length === 0 && !thinking && (
          <div className="space-y-3">
            <p className="text-sm text-text-muted">
              {grounded
                ? steve?.openers?.[topicId] ?? "Hi! I'm Steve. Pick a starter or ask your own question."
                : "Hey, I'm Steve! Want a plan, a pep talk, or a study tip?"}
            </p>
            <div className="flex flex-wrap gap-2">
              {(grounded ? TOPIC_STARTERS : GENERAL_STARTERS).map((s) => (
                <button key={s} type="button" onClick={() => send(s)}
                  className={`px-3 py-1.5 rounded-full border text-xs font-medium ${look.chip}`}>
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m, i) =>
          m.role === 'user' ? (
            <div key={i} className="flex justify-end">
              <p className={`max-w-[85%] rounded-2xl rounded-br-sm px-4 py-2 text-sm whitespace-pre-wrap ${look.bubble}`}>{m.text}</p>
            </div>
          ) : (
            <div key={i} className="max-w-[92%] rounded-2xl rounded-bl-sm bg-app-bg border border-card-border px-4 py-3 text-sm text-text-main">
              <Markdown>{m.text}</Markdown>
            </div>
          )
        )}

        {thinking && (
          <p className="flex items-center gap-2 text-sm text-text-muted">
            <Loader2 className={`h-4 w-4 animate-spin ${look.icon}`} /> Steve is thinking…
          </p>
        )}

        {error && (
          <div className="rounded-xl border border-yellow-500/30 bg-yellow-500/10 px-4 py-3 text-sm" role="alert">
            <p className="text-yellow-300">{error.message}</p>
            <button type="button" onClick={() => send(error.retryText)} className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-accent-ink hover:underline">
              <RotateCw className="h-3.5 w-3.5" /> Try again
            </button>
          </div>
        )}
      </div>

      <form onSubmit={onSubmit} className="p-3 border-t border-card-border flex gap-2">
        <input ref={input} value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={2000} aria-label="Message Steve"
          placeholder={grounded ? 'Ask Steve about this topic…' : 'Say hi to Steve…'}
          className="flex-1 rounded-full border border-card-border bg-app-bg px-4 py-2 text-sm text-text-main placeholder:text-text-muted/70 focus:border-sage-accent focus:outline-none" />
        <button type="submit" disabled={thinking || !draft.trim()} aria-label="Send"
          className={`inline-flex items-center justify-center h-9 w-9 rounded-full disabled:opacity-40 ${look.bubble}`}>
          <Send className="h-4 w-4" />
        </button>
      </form>
    </section>
  );
}
