import { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';

const SHOW_MS = 12000;

/** Phase 13 C: "Your teacher added N minutes", shown for a few seconds after an admin adds time. */
export function LiveTestNotice({ added }) {
  const [visible, setVisible] = useState(null);
  useEffect(() => {
    if (!added) return undefined;
    const show = setTimeout(() => setVisible(added), 0);
    const hide = setTimeout(() => setVisible(null), SHOW_MS);
    return () => { clearTimeout(show); clearTimeout(hide); };
  }, [added]);
  if (!visible) return null;
  return (
    <p role="status" data-testid="time-added" className="mt-3 flex items-center gap-2 rounded-xl bg-scene-special-fill px-3 py-2 text-sm font-bold text-scene-ink">
      <Clock className="h-4 w-4" /> Your teacher added {visible.minutes} minute{visible.minutes === 1 ? '' : 's'} to this test.
    </p>
  );
}
