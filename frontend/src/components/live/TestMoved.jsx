import { useState } from 'react';
import { Loader2, MonitorSmartphone, Play } from 'lucide-react';
import { formatSeconds } from '../../hooks/useElapsedTimer';
import { finishedElsewhere } from './movedTest';

/**
 * Phase 1C: what a test page shows while the same test is open on another page (one page at a time, useLiveTest `moved`).
 * onContinue opens the test here again; from then on the other page shows this.
 */
export default function TestMoved({ attemptId, remainingSeconds, vibrant = false, onContinue, onComplete }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const here = async () => {
    setBusy(true);
    setError('');
    try {
      await onContinue();
    } catch (err) {
      if (err.response?.status === 409) { await finishedElsewhere(attemptId, onComplete); return; } // it is over
      setError(err.response?.data?.message ?? 'Could not open the test here. Check your connection and try again.');
      setBusy(false);
    }
  };
  return (
    <div className={vibrant ? 'scene-card edge-result p-6 sm:p-8' : 'rounded-2xl border border-card-border bg-card-bg p-6 sm:p-8'} role="alert" data-testid="test-moved" data-steve-avoid>
      <p className={`flex items-center gap-2 text-lg font-extrabold ${vibrant ? 'text-scene-ink' : 'text-text-main'}`}><MonitorSmartphone className="h-5 w-5 shrink-0" aria-hidden="true" /> This test is open somewhere else</p>
      <p className={`mt-2 leading-relaxed ${vibrant ? 'text-scene-ink-soft' : 'text-text-muted'}`}>
        You opened it in another window or on another device, so this page is paused. Everything that was saved is kept. If you answered something here without a connection, it is not saved yet: press Continue here. A test can be used on one page at a time.
        {remainingSeconds > 0 && <> The timer keeps running: <span className="font-bold tabular-nums">{formatSeconds(remainingSeconds)}</span> left.</>}
      </p>
      {remainingSeconds === 0 && <p className={`mt-3 text-sm font-bold ${vibrant ? 'text-scene-ink' : 'text-text-main'}`} role="status">Time&apos;s up. Your saved answers are being handed in.</p>}
      {error && <p className="mt-3 text-sm font-semibold text-red-500" role="alert">{error}</p>}
      <button type="button" onClick={here} disabled={busy} data-testid="continue-here"
        className="scene-primary mt-6 inline-flex min-h-11 items-center gap-2 rounded-full bg-sage-accent px-6 py-2.5 font-medium text-btn-primary-text disabled:opacity-60">
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />} Continue here
      </button>
    </div>
  );
}
