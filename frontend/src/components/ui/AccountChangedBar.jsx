import { useEffect, useState } from 'react';
import { ACCOUNT_CHANGED, someoneElse, tabAccount } from '../../services/session.js';

/** Shown while somebody else than this tab's account is signed in in this browser. It only says so: a running test or a draft stays as it is. */
export default function AccountChangedBar() {
  const [changed, setChanged] = useState(false);
  useEffect(() => {
    const look = () => setChanged(someoneElse(tabAccount()));
    look();
    window.addEventListener('storage', look); // another tab signed in or out
    window.addEventListener('focus', look);
    return () => { window.removeEventListener('storage', look); window.removeEventListener('focus', look); };
  }, []);
  if (!changed) return null;
  return (
    <div role="status" aria-live="polite" data-testid="account-changed"
      className="pointer-events-none fixed inset-x-0 top-0 z-[161] bg-amber-500 px-4 py-2 text-center text-sm font-bold text-slate-900 shadow">
      {ACCOUNT_CHANGED}
    </div>
  );
}
