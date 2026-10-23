import { useEffect, useRef, useState } from 'react';
import { Loader2, RotateCw, Send, Sparkles } from 'lucide-react';
import { kojiService } from '../../services/kojiService';
import Markdown from '../common/Markdown';
import { rewardService } from '../../services/rewardService';
import { skinStyle } from '../rewards/kojiSkins';

const STARTERS = ['Explain this topic simply', 'Walk me through the worked example', 'What should I remember most?'];

/**
 * Multi-turn Koji chat grounded in one topic's lesson (POST /koji/chat with topic_id).
 * History is sent as [{ role: 'user' | 'assistant', text }]; the server keeps the last 10 turns.
 */
export default function KojiChatPanel({ topicId, topicName }) {
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [thinking, setThinking] = useState(false);
  const [error, setError] = useState(null); // { message, retryText }
  const scroller = useRef(null);
  const [skin, setSkin] = useState({ key: 'default', name: 'Koji' }); // the student's selected Koji skin

  useEffect(() => {
    let cancelled = false;
    rewardService.get()
      .then((r) => {
        const s = r.skins.find((x) => x.selected);
        if (!cancelled && s) setSkin(s);
      })
      .catch(() => {}); // keep the default look
    return () => {
      cancelled = true;
    };
  }, []);
  const look = skinStyle(skin.key);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' });
  }, [messages, thinking]);

  const ask = async (text) => {
    const question = text.trim();
    if (!question || thinking) return;
    const history = messages.map(({ role, text: t }) => ({ role, text: t }));
    setMessages((m) => [...m, { role: 'user', text: question }]);
    setDraft('');
    setError(null);
    setThinking(true);
    try {
      const res = await kojiService.chat(topicId, question, history);
      setMessages((m) => [...m, { role: 'assistant', text: res.data.reply }]);
    } catch (err) {
      // Drop the unanswered question so a retry doesn't send it twice.
      setMessages((m) => m.slice(0, -1));
      setError({ message: err.response?.data?.message ?? 'Koji is resting - try again in a moment', retryText: question });
    } finally {
      setThinking(false);
    }
  };

  const onSubmit = (e) => {
    e.preventDefault();
    ask(draft);
  };

  return (
    <section className="bg-card-bg border border-card-border rounded-2xl flex flex-col h-[32rem] lg:h-[calc(100vh-10rem)] lg:max-h-[44rem]" aria-label="Chat with Koji">
      <header className="px-5 py-4 border-b border-card-border">
        <p className="flex items-center gap-2 font-semibold text-text-main">
          <Sparkles className={`h-4 w-4 ${look.icon}`} /> {skin.name}
        </p>
        <p className="text-xs text-text-muted">Ask anything about {topicName}. Koji answers from this lesson.</p>
      </header>

      <div ref={scroller} className="flex-1 overflow-y-auto px-5 py-4 space-y-4 custom-scrollbar" aria-live="polite">
        {messages.length === 0 && !thinking && (
          <div className="space-y-3">
            <p className="text-sm text-text-muted">Hi! I'm Koji. Pick a starter or ask your own question.</p>
            <div className="flex flex-wrap gap-2">
              {STARTERS.map((s) => (
                <button key={s} type="button" onClick={() => ask(s)}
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
            <Loader2 className={`h-4 w-4 animate-spin ${look.icon}`} /> Koji is thinking…
          </p>
        )}

        {error && (
          <div className="rounded-xl border border-yellow-500/30 bg-yellow-500/10 px-4 py-3 text-sm" role="alert">
            <p className="text-yellow-300">{error.message}</p>
            <button type="button" onClick={() => ask(error.retryText)} className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-sage-accent hover:underline">
              <RotateCw className="h-3.5 w-3.5" /> Try again
            </button>
          </div>
        )}
      </div>

      <form onSubmit={onSubmit} className="p-3 border-t border-card-border flex gap-2">
        <input value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={2000} aria-label="Message Koji"
          placeholder="Ask Koji about this topic…"
          className="flex-1 rounded-full border border-card-border bg-app-bg px-4 py-2 text-sm text-text-main placeholder:text-text-muted/70 focus:border-sage-accent focus:outline-none" />
        <button type="submit" disabled={thinking || !draft.trim()} aria-label="Send"
          className={`inline-flex items-center justify-center h-9 w-9 rounded-full disabled:opacity-40 ${look.bubble}`}>
          <Send className="h-4 w-4" />
        </button>
      </form>
    </section>
  );
}
