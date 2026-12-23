/** Phase 1C: this student is in the lessons without an accepted evaluation yet. A fact about access, not a level. */
export default function BeginnerLabel() {
  return (
    <span data-testid="beginner-label" className="mt-1 block w-fit rounded-lg bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700 dark:bg-slate-700 dark:text-slate-200">
      Beginner access · Evaluation pending
    </span>
  );
}
