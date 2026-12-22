// Marks for a task that is one run of steps (search_order, agent_run). Pure, shared (see agentRun.js).
//
// steps:  the expected steps in order, [{ label, ok, got }]
// extras: what the student entered beyond the expected steps, [{ label, got }]
//
//   some expected step is missing or wrong   right steps before the first mistake / expected steps
//   every expected step is right, but extras expected steps / (expected steps + extras)
//   exactly the expected steps               1
//
// Extras cost marks only in the second case: after a wrong turn the list is often longer, and that mistake
// has already cost its marks. So only an exact answer can get 1.
/** A direct request can hold thousands of extras: the rubric lists this many, then one line for the rest. */
const LISTED = 50;

export const extrasOf = (got, expected, label) => got.slice(expected).map((g, i) => ({ label: `${label} ${expected + i + 1}`, got: g ?? null }));

export function gradeSteps(steps, extras) {
  let good = 0;
  while (good < steps.length && steps[good].ok) good++;
  if (good < steps.length) return { is_correct: false, partial_score: good / steps.length, rubric: { steps, first_mistake: good + 1, counted: good, of: steps.length } };
  if (!extras.length) return { is_correct: true, partial_score: 1, rubric: { steps, first_mistake: null, counted: good, of: good } };
  const listed = extras.slice(0, LISTED).map((e) => ({ label: `${e.label} (not needed)`, ok: false, got: e.got }));
  if (extras.length > LISTED) listed.push({ label: `${extras.length - LISTED} more extra entries (not needed)`, ok: false, got: null });
  const of = good + extras.length;
  return { is_correct: false, partial_score: good / of, rubric: { steps: [...steps, ...listed], first_mistake: good + 1, counted: good, of } };
}
