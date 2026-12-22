# Fix every known fault before Phase 1C

Approved by Shreyas, 23 Dec 2026. The causes below were read in the code at `4b6caa7`; confirm each one first.

## Working rules

- Shreyas will deploy once, from `phase1-polish`, after all seven items are fixed and reviewed. Leave
  `phase1-fair-start` at `4b6caa7` as a known good point. Do not commit to it.
- Create branch `phase1-polish` from `4b6caa7`. One commit per item, each with a test that fails first.
- CLAUDE.md applies. Push once at the end, then wait with `gh run watch`.
- **When finished, leave `phase1-polish` checked out with a clean tree.** `deploy.ps1` deploys the branch that is
  checked out, and `master` must still be able to fast-forward to it.
- No schema, scoring rubric, level limit, ML model or saved data change. No new dependency, no redesign.
- Do not deploy, merge, touch master, TiDB or the live site, or start Phase 1C.

## 1. Dashboard waits about 17 s when the ML service hangs

**Cause.** `DashboardPage.jsx` waits for `loadMyKnowledge()` (up to 8 s) before it mounts the part that calls
`myRecommendations()` in `useDashboardData.js`, which waits up to 8 s again.

**Fix.**
- Start the recommendation request at the same time as mastery and knowledge.
- When knowledge comes back as `stale`, show the page's own ranking (`buildUpNext` with `reco: null`) at once, and add the
  model's reasons when they arrive.
- **Do not swap the lesson under the student.** Once "today's lesson" is visible, a late answer may change
  reasons and the rest of the list, but not that lesson, until the next load.
- In the API, let overlapping requests for the same student's knowledge state share one ML call. Share only
  while it is in flight, never across students, and never return a state older than the student's last hand-in.
- Load `/assessments/mastery` once per dashboard visit. `SteveProvider.jsx` asks for it too.

**Target.** Lesson visible within 10 s when the ML service hangs, no slower than now when it is warm (about 2 s) or
off (about 1 s). Measure all the cases of report section 4b again, before and after.

## 2. Classic lessons are cut off on phones (all 10 civil lessons)

**Likely cause.** `TopicLearnPage.jsx`, the classic layout: `grid gap-6 lg:grid-cols-3` has no column size below `lg`, so
the single column grows to its widest content, and the `article` and chat columns have no `min-w-0`.

**Fix.** Give the column a zero minimum (for example `grid-cols-[minmax(0,1fr)]`) and `min-w-0` on its children. A wide
formula, table or code block scrolls inside its own box. The Send button must be fully on screen.

**Test.** All 10 lessons at 360 and 390 px, looking inside the scrolling container, since the page itself does not grow.
Add the same check to the shared page test, and include the 11 ISE lessons.

## 3. White square beside Steve's speech bubble

**Cause.** `sceneTheme.css` line 135 draws a pointer on every `.steve-bubble::after`. It is meant for the lesson scenes, which
also have `steve-bubble-down` or `steve-bubble-left` to place it. The companion in `SteveCompanion.jsx` uses
the same class without either, so the pointer appears as a loose square.

**Fix.** Draw the pointer only for bubbles that have one of those two classes. Scene bubbles must look the same as now,
including the vibrant and nudge colours.

## 4. Steve's sentence appears twice on phones

**Cause.** In `SteveBar`, opening the bubble leaves the same text in the bar under it.

**Fix.** While the bubble is open, the bar shows a short neutral control such as "Hide message". A screen reader must hear
the message once. Keep `aria-expanded`, keyboard use and the bar's height.

## 5. Steve can name topics from an old semester

**Cause.** `getKnowledgeState()` in `steveController.js` passes the whole ML state to `knowledgeToContext()` and
`knowledgeToBrief()`, including topics from an earlier branch or semester.

**Fix.** Keep only the topics from `eligibleTopics()` in the weak, developing and strong lists, and work out the overall
figure from those. If the student opened an old lesson by its link, its own level may still be used. If the
lookup fails, Steve answers without student context, as he does now when the ML service fails.

## 6. Class average can be 0.01 too low

**Cause.** `classTestService.js` line 285 adds decimal percentages. 0 and 2.53 give 1.26 instead of 1.27.

**Fix.** Add whole hundredths and round once. Test it against an integer reference. Check any other average shown on the
teacher's pages for the same fault, and fix only those shown to be wrong.

## 7. Seed scripts still use one-click answers

**Cause.** `seed_demo_student.mjs` and `seed_personas.mjs` use wrong answers that no longer count, so restoring
demo.student could give a rejected evaluation just before a demo.

**Fix.** Use real wrong attempts. Prove on the disposable database that each account ends with an accepted evaluation
and the same levels as before. Never run them on TiDB.

## Tests and report

Run unit, db, api, content, ml, live-tests and e2e, and do not loosen, skip or retry any check. After the push, run the same
commit twice on GitHub; both must be green. If one is red, report the cause before pushing again.

Take screenshots at 360 and 390 px of the dashboard, one civil lesson and Steve's open bubble, before and after.

Save `docs/PHASE1_POLISH_REPORT.md`: for each item the cause, the fix, the commit and the before and after result; the
dashboard timing table; test counts; the run numbers; anything still wrong. Then stop.
