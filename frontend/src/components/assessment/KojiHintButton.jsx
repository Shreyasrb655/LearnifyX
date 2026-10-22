import { useState } from 'react';
import { Lightbulb, Loader2, Sparkles } from 'lucide-react';
import { kojiService } from '../../services/kojiService';

// Koji replies in light markdown: render paragraphs, **bold** and *italic* without an HTML parser.
function renderInline(text) {
  return text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g).map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**')) return <strong key={i}>{part.slice(2, -2)}</strong>;
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) return <em key={i}>{part.slice(1, -1)}</em>;
    return part;
  });
}

/**
 * Per-question "Ask Koji" hint. The hint endpoint never sends the answer key to the model,
 * so nothing here can reveal the answer. Remount with key={questionId} to reset per question.
 * topicId is kept for analytics / future topic-scoped prompts; the API only needs questionId.
 */
export default function KojiHintButton({ topicId, questionId }) {
  const [hint, setHint] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const askKoji = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await kojiService.hint(questionId);
      setHint(res.data.hint);
    } catch (err) {
      setError(err.response?.data?.message ?? 'Koji is resting - try again in a moment');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mt-6" data-topic-id={topicId}>
      {!hint && (
        <button type="button" onClick={askKoji} disabled={loading}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-full border border-sage-accent/40 text-sm font-medium text-sage-accent hover:bg-sage-accent/10 disabled:opacity-60 transition-colors">
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Lightbulb className="h-4 w-4" />}
          {loading ? 'Koji is thinking…' : 'Ask Koji for a hint'}
        </button>
      )}
      {error && <p className="mt-2 text-sm text-red-400">{error}</p>}
      {hint && (
        <div className="rounded-2xl border border-sage-accent/30 bg-sage-accent/10 p-4" aria-live="polite">
          <p className="flex items-center gap-2 text-sm font-semibold text-sage-accent mb-2">
            <Sparkles className="h-4 w-4" /> Koji's hint
          </p>
          <div className="space-y-2 text-sm leading-relaxed text-text-main">
            {hint.split(/\n{2,}/).map((para, i) => <p key={i}>{renderInline(para.trim())}</p>)}
          </div>
        </div>
      )}
    </div>
  );
}
