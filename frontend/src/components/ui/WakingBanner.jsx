import { useEffect, useState } from 'react';
import { isWaking } from '../../services/api';

/** logic-fixes 3.5: shown while a read is being retried because the (sleeping) server is not answering. */
export default function WakingBanner() {
  const [waking, setWaking] = useState(isWaking);
  useEffect(() => {
    const on = (e) => setWaking(Boolean(e.detail));
    window.addEventListener('learnifyx:waking', on);
    return () => window.removeEventListener('learnifyx:waking', on);
  }, []);
  if (!waking) return null;
  return (
    <div role="status" aria-live="polite" data-testid="waking-banner"
      className="fixed inset-x-0 top-0 z-[160] bg-amber-500 px-4 py-2 text-center text-sm font-bold text-slate-900 shadow">
      Waking the server... this can take up to a minute. Hold on, we will keep trying.
    </div>
  );
}
