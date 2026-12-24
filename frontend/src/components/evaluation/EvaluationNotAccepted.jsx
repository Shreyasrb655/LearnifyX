import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight, Info, Loader2, RotateCw } from 'lucide-react';
import { ONCE_MORE } from './evaluationGatePaths';

/**
 * After an evaluation that was not accepted. Phase 1C: what the student may do next is what the server says now, never
 * worked out here: "Start learning" appears only when the refreshed gate says 'beginner'. When the server cannot be
 * asked, the page offers to check again and does not say the lessons are closed.
 */
export default function EvaluationNotAccepted({ result, notice, refreshGate, onRetake }) {
  const [gate, setGate] = useState('checking'); // 'checking' | 'unknown' | the status
  const ask = useCallback(() => refreshGate().then((s) => setGate(s ?? 'unknown')), [refreshGate]);
  useEffect(() => { ask(); }, [ask]);

  const { answered_count: attempted, unsure_count: unsure = 0, needed_count: needed, total_questions: total } = result;
  const open = gate !== 'checking' && gate !== 'unknown' && !gate.required;
  const beginner = open && gate.reason === 'beginner'; // anyone else with open lessons had them before this
  const byTeacher = Boolean(result.ended_by_teacher);
  const missing = needed - attempted - unsure;

  const title = beginner && result.qualifies ? "Let's start from the basics."
    : open ? 'Your lessons are open.'
      : result.qualifies ? 'Your answers are saved.' : byTeacher ? 'This test does not count.' : result.message;
  const text = beginner && result.qualifies ? "You can begin learning now and take the evaluation again whenever you're ready."
    : open ? "This evaluation does not count, and that changes nothing: keep learning and take it again whenever you're ready."
      : byTeacher ? 'Your teacher ended it, so it does not count for or against you. You can take a new one.'
        : result.qualifies ? (gate === 'unknown' ? null : ONCE_MORE)
          : !total ? null
            : unsure ? `To hand it in, deal with at least ${needed} questions: ${missing} more. Answer them, or choose "I don't know this yet".`
              : 'If you haven\'t learned something yet, choose "I don\'t know this yet" for it.';

  const retakeFirst = !open;
  return (
    <div className="scene-card edge-result p-6 sm:p-8" data-testid="eval-not-accepted" data-gate={typeof gate === 'string' ? gate : gate.reason} role="status">
      {notice && <p className="text-sm font-semibold text-scene-ink-soft">{notice}</p>}
      <p className="mt-1 flex items-start gap-2 text-lg font-extrabold text-scene-ink" data-testid="eval-rejected-title">
        <Info className="h-6 w-6 shrink-0 text-accent-ink" aria-hidden="true" /> {title}
      </p>
      {text && <p className="mt-2 text-scene-ink" data-testid="eval-next-step">{text}</p>}
      {total > 0 && (
        <p className="mt-2 text-scene-ink-soft" data-testid="eval-attempted">
          {attempted} of {total} questions attempted{unsure ? `, ${unsure} marked "I don't know this yet"` : ''}; {needed} {unsure ? 'attempted ' : ''}are needed to complete the evaluation.
          {' '}A question counts once it is a real attempt, even if the answer is wrong. This attempt was saved.
        </p>
      )}
      {gate === 'checking' && (
        <p className="mt-4 flex items-center gap-2 text-sm font-semibold text-scene-ink-soft" data-testid="gate-checking"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Checking what is open for you…</p>
      )}
      {gate === 'unknown' && (
        <p className="mt-4 text-sm font-semibold text-scene-ink" data-testid="gate-unknown">We couldn&apos;t check which lessons are open for you. Your answers are saved.</p>
      )}
      <div className="mt-6 flex flex-wrap gap-3">
        {open && (
          <Link to="/dashboard" data-testid="start-learning" className="scene-primary inline-flex min-h-11 items-center gap-2 px-6 py-2.5">
            {beginner ? 'Start learning' : 'Continue learning'} <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        )}
        {gate === 'unknown' && (
          <button type="button" data-testid="gate-check-again" onClick={() => { setGate('checking'); ask(); }} className="scene-primary inline-flex min-h-11 items-center gap-2 px-6 py-2.5">
            Check again
          </button>
        )}
        {gate !== 'checking' && (
          <button type="button" data-testid="eval-retake" onClick={onRetake}
            className={`${retakeFirst && gate !== 'unknown' ? 'scene-primary' : 'scene-tool tone-topic'} inline-flex min-h-11 items-center gap-2 px-6 py-2.5`}>
            <RotateCw className="h-4 w-4" aria-hidden="true" /> Try the evaluation again
          </button>
        )}
      </div>
    </div>
  );
}
