# Phase 1C: an old page must not take the place of newer work

For Claude Code. 24 Dec 2026, against `bbd0e83`. Answers GPT's findings 1C-01 (blocker) and 1C-02 (improvement). Claude reproduced both in real browsers, found that the cause of
1C-01 reaches further, and built and tested the fix in a copy. The patch is `docs/PHASE1C_STALE_PAGE.patch`.

## What happens at `bbd0e83`

A student uses two devices. The page left open on the first one (A) puts its old state over what the second one (B) saved since. All reproduced:

| A comes back by | A's old state | What is lost |
|---|---|---|
| Reconnecting | "I don't know" taken back, saved as blank (GPT's case) | B's newer answer |
| Reconnecting | An unfinished answer | B's newer answer |
| Reconnecting | An older real answer | B's newer answer, or B's newer "I don't know" |
| The timer running out, A open and online all the time | Untouched | **All 7 of B's answers: 0 handed in, evaluation rejected** |
| Being loaded again | Any state the server had confirmed | B's newer answer |

**Class tests lose answers the same way**, on reconnecting and by the timer. The part about class tests, the timer and older answers was there before Phase 1C.

**Cause:** the page sends again, or hands in, what the server had already confirmed, and nothing says that it is old.

## The rule

**When the page shows exactly what the server last confirmed for a question, it has nothing new. What the server holds counts.**

1. **Reconnecting.** The page remembers per question what the server confirmed (`saved`). Sent again unchanged, a message is marked `replay`, and a replay never replaces anything. All monitored tests.
2. **Unsaved blank or unfinished answers.** `mayReplace()`: a page that sends `replaces` may put a blank or a fragment over a real answer only if it knew that answer. A page from before
   Phase 1C sends no list and works as before.
3. **Timer.** The hand-in carries `use_saved`: the questions with nothing new. For those the server takes its own saved answer. If this hand-in fails (503), the next press does the same.
4. **Loading again.** The draft keeps `saved`. A draft that the server had confirmed gives way to what the server holds now. Older drafts have no `saved` and work as before.
5. **The student's own hand-in is unchanged:** what that page shows counts.
6. **1C-02:** the beginner text and "Start learning" only for `reason === 'beginner'`; every other student with open lessons gets "Continue learning".

A confirmation counts only if it belongs to the question's latest message, because a slow SQL check can confirm an older one late.

## What to do

1. Read the patch critically before applying it. If something in it is wrong, say so and fix it.
2. **Failing tests first.** Apply only the two test files, run `tests/e2e/stale-page.spec.mjs` on the old code and keep the output, then apply the rest: `git apply docs/PHASE1C_STALE_PAGE.patch`.
3. Add the tests the patch does not have:
   - Unit: new rows for `mayReplace()` (blank and fragment over a real answer: known, not known, no list), `savedAtStart`, `nothingNew`, `settledIds`, `startingAnswers`, `startingState`, with old drafts too.
   - Database: `replay` against the same, another, a cleared and a missing row, for an evaluation and a class test; two replays at once.
   - API: `use_saved` with wrong types (400), questions not served, twice, and of another student; SQL not available (503) at the timer's hand-in, then the retry.
   - A confirmation that arrives late for an older message.
   - GPT's exact case with numbers: 7 answers, 63.64%, accepted, mastery, XP once, eligibility. It must be the same after A comes back once, twice and three times, by "End test" and by the timer.
   - 1C-02 also for `exempt`, `no_content` and a failed refresh.
4. `second-device.spec.mjs`, "its own draft wins": the old test let the server confirm the change and then rewrote the database. Now the connection is really cut. Every check is the same, and the
   new version also passes on the old code.
5. Raise the counts in `tests/lib/expected-tests.mjs`.

## Listed, not changed

- A student who presses "Submit" on the old page hands in what that page shows.
- Both devices have changes the server never confirmed: the last real answer to arrive counts.
- An answer cleared on one device can come back when the other device, still holding it, is loaded again. Nothing is lost.

## Finish

- No migration, no scoring change, no change to the SQL retry rule.
- Full suite here. Then one push and two green GitHub runs on the same commit, in Chromium and WebKit. Error 8133 alone: run again and say so.
- Add a short section to `docs/PHASE1C_REPORT.md` with before and after. Do not commit the `.patch` file.
- Do not deploy, merge, or touch master, TiDB or the live site. Final message under 300 words, with anything in the patch you had to correct.
