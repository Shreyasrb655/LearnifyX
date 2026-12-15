import { useIncludeSynthetic } from './useIncludeSynthetic';

/** "Include synthetic students" switch, shared by the hub's pages through the URL. */
export default function SyntheticToggle() {
  const [include, setInclude] = useIncludeSynthetic();
  return (
    <label className="inline-flex items-center gap-2.5 text-sm text-slate-600 dark:text-slate-300 cursor-pointer select-none">
      <span>Include synthetic students</span>
      <button
        type="button"
        role="switch"
        aria-checked={include}
        onClick={() => setInclude(!include)}
        className="relative inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center"
      >
        <span aria-hidden="true" className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${include ? 'bg-brand-600' : 'bg-slate-300 dark:bg-slate-600'}`}><span className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${include ? 'translate-x-4' : 'translate-x-0.5'}`} /></span>
      </button>
    </label>
  );
}
