# Phase 1C proposal: "I don't know" and beginner access

Design only. Nothing here is built: no button, gate change, migration or unlocked account.
Written 22 December 2026 against branch `phase1-fair-start`.

## Summary

- **"I don't know" is a third state**, stored next to the answer in a new nullable column. `response` and
  `is_correct` stay NULL, so nothing that reads answers today can mistake it for one.
- **Two rejected evaluations open the lessons** when, in each one, the student dealt with at least the
  required number of questions (7 of 11). A question is dealt with if it has a real attempt or an "I don't know".
- **Access is worked out from the attempts, not stored on the user.** `evaluation_cleared_at` stays NULL
  until a real pass, so a later pass is recorded and rewarded as it is today.
- **No score is invented.** Unassessed topics stay "Not assessed". There is no XP, badge or streak.

## 1. "I don't know"

### What the student sees

- Each evaluation question gets a quiet "I don't know this yet" button. Pressing it again, or giving a
  real answer, takes it back. It can be changed until the test is handed in.
- The question's dot shows its own state, separate from untouched, in progress and counted.
- Helper text: "That's fine. It isn't marked wrong, but it doesn't count toward the 7 you need."
- If a draft exists when the button is pressed, keep the draft locally so changing back loses nothing.

### How it is stored

| Option | Verdict |
|---|---|
| Put a marker in `response`, such as `{"unsure":true}` | **No.** Every `response IS NOT NULL` reader would count it as an answer: result reload, evaluation starts, personalisation, `kt/starts.py`. |
| Set `is_correct = 0` | **No.** Knowledge tracing would read it as a wrong answer. |
| Put it in the `rubric` JSON | Possible without a migration, but it hides a fact in a grading field. |
| New nullable column `self_report` | **Recommended.** Readers that don't know it are unaffected. |

An "I don't know" row in `assessment_answers` would hold: `response` NULL, `is_correct` NULL,
`partial_score` 0, `rubric` NULL, `time_taken` NULL, `answered_at` NULL, `self_report` `'unsure'`.
`time_taken` must be NULL because `atrisk/features.py` reads it without checking the response.

If a question arrives with both a real attempt and "I don't know", the server keeps the real attempt.

### The teacher-ended path

`endTest()` submits what is in `test_live_answers`, not what is in the student's browser. The live
table needs the same column, and the page must send "I don't know" over the socket, or it is lost
when a teacher ends the test. `test_live_answers` rows are deleted once a test ends, so they cannot be used
later as evidence.

## 2. Which rejected attempts count toward the two

### What can be told apart today

A rejected attempt is always `status = 'abandoned'`, `ended_reason = 'not_accepted'`, however it ended.

| Case | Can it be told apart? | From what |
|---|---|---|
| Teacher ended it | Yes | `ended_by` is set, plus an `ended_by_admin` event |
| Timer ran out | Only by inference | `time_taken >= time_limit_seconds + extra_seconds`. A student who presses Submit in the last second looks the same. |
| Handed in late, after returning | Only by inference | Same check, more than 120 s over. The `late` mark is not written on a rejected attempt. |
| Student pressed Submit | Only by elimination | None of the above |
| Interrupted (tab closed, still open) | Yes | Still `in_progress`. It is resumed and is not a hand-in. |
| Blank or only fragments | Not from each other | Since 1A both are stored as untouched. Both differ from "I don't know" once `self_report` exists. |

### Proposed rule

A rejected evaluation **qualifies** when all of these hold:

1. `kind = 'evaluation'`, `status = 'abandoned'`, `ended_reason = 'not_accepted'`.
2. `ended_by IS NULL`. A teacher ending the test is not the student's choice.
3. Real attempts plus "I don't know" is at least `neededAnswers(total_questions)`.

Beginner access opens at **two distinct qualifying attempts**.

| Case | Counts? | Why |
|---|---|---|
| Submitted with 3 real attempts and 5 "I don't know" | Yes | Dealt with 8 of 11 |
| Every question "I don't know" | Yes | An honest beginner |
| Timer ran out with 7 or more dealt with | Yes | The student did the work, so how it ended does not matter |
| Timer ran out with fewer than 7 dealt with | No | We can't tell a slow start from walking away |
| Submitted blank, or only fragments | No | Two empty submits must not skip the evaluation |
| Ended by a teacher | No | Not the student's decision |
| Interrupted, then resumed | Once, when finally handed in | It is the same attempt id |
| Rejected before 1C existed | No | It has fewer than 7 real attempts and no "I don't know", so no old account is unlocked by surprise |

The rule needs no guess about the timer. It also avoids permanent lockout: a student who can't answer
always has the "I don't know" route, and the rejection page should say so.

**Accepted cost:** a student can press "I don't know" on everything twice and get in within a minute or two.
They gain no rewards and no level, only beginner lessons. The guided retry between the two attempts is the brake.

### Concurrency and refresh

- Starting is already one at a time per student (the `users` row is locked), and an open evaluation is resumed,
  so two open evaluations can't both count.
- Handing in locks the attempt row, and a second submit gets 409. One attempt can count only once.
- Refreshing a result page only reads, so it changes nothing.
- **One gap to close:** `endTest()` sets `ended_by` in a separate statement *after* the hand-in commits.
  For a moment a teacher-ended attempt looks like the student's own. Pass `ended_by` into
  `submitAttempt()` and write it in the same transaction.

## 3. Gate states

| State | `required` | `reason` | `evaluation_cleared_at` | In the `cleared` set | Learning pages |
|---|---|---|---|---|---|
| Completed evaluation | false | `done` | set, `'evaluation'` | yes | open |
| Historical exemption | false | `exempt` | set, `'history'` | yes | open |
| No evaluation content yet | false | `no_content` | NULL | no | open, with a notice |
| **Beginner (new)** | **false** | **`beginner`** | **NULL** | **no** | **open, with a retake offer** |
| Missing branch or semester | true | `profile_incomplete` | NULL | no | closed |
| Not done yet | true | `required` | NULL | no | closed |

- Check the beginner state last, just before returning `required`. A real pass, an exemption, a missing
  profile and missing content all keep their present meaning.
- An evaluation in progress must not take beginner access away, or starting a retake would lock the lessons.
- `requireEvaluation` tests only `required`, so every protected route works without change. That includes class
  tests; see decision 4.

### Why not set `evaluation_cleared_at`

- `evaluationGateStatus()` would report `done`, which claims a pass that did not happen.
- `markEvaluationCleared()` writes only when the column is NULL, so the later real pass would never be recorded.
- The in-memory `cleared` set never forgets a student while the server runs, so an entry there can't be corrected.

## 4. Derived state or stored reason

| | Derived from attempts (**recommended**) | Stored on the user |
|---|---|---|
| Source of truth | The finished attempts, which don't change | A second copy that can drift from them |
| Schema on `users` | None | New columns, or a new `evaluation_cleared_by` value with the problems above |
| Later real pass | Works as today | Needs code to replace the reason |
| Rollback | Revert the code; students return to the gate | Also needs data cleaned up |
| Changing the rule later | Applies to everyone, and could close access already given | Existing access is kept |
| Cost | One extra query per gated request, for beginners only | None |

**Recommendation: derive it.** The explicit reason is still returned by the API as `reason: 'beginner'`,
with `provisional: true` and `since` set to when the second qualifying attempt was handed in.

The one real advantage of storing is that a later, stricter rule can't lock someone out again. If the rule is ever
tightened, add a cutoff date so it applies only to newer attempts.

### Cache

Start with no cache. The query reads one student's evaluation attempts and their answers. If it proves slow, use
a separate short cache (about 60 seconds) that `submitAttempt()` clears. Never use the `cleared` set.

## 5. Learning as a beginner

- **Dashboard.** `useDashboardData.js` derives `evalDone` from the completed count and the gate reason. Do
  not add `beginner` to it, because `evalDone` also means "has taken it". Add `canLearn = evalDone || reason === 'beginner'`
  for the path and Up next, and keep `evalDone` false so the retake offer stays visible.
- **Order.** With no evidence every topic is Not assessed, and 1B's ranking then offers topics by id. A
  reviewed teaching order would be better, but that is later work.
- **Teaching.** Choose the full worked example for a topic **only while it has no evidence**. Pass it as a support
  choice ("Starting from the basics, because we don't know your level yet"), not as a knowledge score. The first
  topic test on that topic replaces it.
- **At-risk and monitoring.** 1A already keeps rejected evaluations out of "Tests abandoned". Teacher pages
  should show "Beginner access, not evaluated" so nobody reads it as a pass.

## 6. A later valid evaluation

- It completes normally, and `evaluation_cleared_at` is written for the first time.
- The 50 XP and the First Steps badge are paid once. XP counts *completed* evaluations, so the rejected ones do not use it up.
- Stronger evidence is kept. An evaluation start applies only to a topic with no topic-test answers
  (`evaluationStartsFor` skips the rest), and mastery comes only from the best topic test.
- One thing to test: evaluation answers also enter the knowledge-tracing history. For a topic already studied they
  add new evidence, which can move the estimate up or down.
- The page explains the change: "Your lessons now follow your evaluation. Topics you have already tested keep those results."

## 7. Proposed migration (design only, not written or run)

```sql
ALTER TABLE assessment_answers ADD COLUMN IF NOT EXISTS self_report VARCHAR(20) NULL;
ALTER TABLE test_live_answers  ADD COLUMN IF NOT EXISTS self_report VARCHAR(20) NULL;
```

- Additive and nullable, with no backfill. Existing rows stay NULL.
- Deploy the migration before the code, on local MySQL and TiDB. Old code ignores the column.
- **Rollback:** revert the code and leave the columns. Beginners return to the evaluation page, and their topic tests
  and progress stay saved.

## 8. Tests to write first

1. "I don't know" on every question: 0 counted, rejected, and every reader still reports no answers.
2. "I don't know" changed to a real answer and back, then a reload, then a teacher ending the test.
3. One qualifying attempt keeps the gate closed; a second opens it with reason `beginner`.
4. Two blank hand-ins, two teacher-ended ones, or one of each never open it.
5. Timer expiry with 6 and with 7 questions dealt with.
6. A double submit, and two tabs, count once.
7. Beginner access gives no XP, badge, streak or mastery row, and never enters the `cleared` set.
8. A retake in progress keeps lessons open.
9. A later pass writes `evaluation_cleared_at`, pays 50 XP once and keeps topic-test results.
10. `done`, `exempt`, `no_content` and `profile_incomplete` behave exactly as before.
11. An account with old rejected attempts stays gated.

## 9. Decisions for Shreyas

1. **Does "I don't know" on every question count as a qualifying attempt?** Recommended: yes.
2. **Should a timer expiry with fewer than 7 dealt with count?** Recommended: no.
3. **Two attempts, or one for a student who marks everything "I don't know"?** Recommended: two, as the brief says.
4. **May beginners join class tests?** Recommended: yes. Class tests never change knowledge, and the teacher decides who takes them.
5. **Should teachers see which students have beginner access?** Recommended: yes, as a label on the student list.
