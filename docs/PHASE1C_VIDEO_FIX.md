# Phase 1C: one more place that must know about beginners

For Claude Code. 24 Dec 2026, found by Claude while testing `396d30b`. Everything else in Phase 1C passed; change nothing else.

## The fault

`learnerFor()` in `backend/src/services/videoService.js` (line 103) is the third caller of `selectApproach()`. It does not pass `beginner`. So for a student on beginner access:

- The lesson says "Worked examples", and the video panel on the same page says "Discovery". The dashboard's "Video for you" does the same.
- It is wrong on all 11 topics until the lesson has been opened once. On 3 of them (Introduction to DBMS, Problem Solving and Search, Informed Search) another video comes first.
- The first video watched from the dashboard is saved in `video_feedback` with the wrong approach.
- The other way round: after an accepted evaluation, a stored `beginner` choice keeps the video panel on worked examples until the lesson is opened again.

No score, level or access is affected.

## The fix

Export `onBeginnerAccess` from `personaliseService.js` and use it in `learnerFor()`:

```js
// Phase 1C: like the lesson itself. A stored beginner choice ends with the beginner access.
const beginner = !c || c.rule === 'beginner' ? await onBeginnerAccess(userId, profile) : false;
const stored = c && (c.rule !== 'beginner' || beginner);
const picked = stored ? { approach: c.approach, variant: c.rule === 'weak_guided' ? 'guided' : null }
  : selectApproach(profile, { beginner, available: signals.topic.available });
```

`approachStored` becomes `Boolean(stored)`. A student who is through the gate gets no extra query. Tried in a copy: the panel and the lesson agree on all 11 topics, and the api and beginner tests pass.

## Tests, failing first

1. Beginner, no lesson opened yet: for every current topic, `GET /students/me/videos?topicId=` gives the same approach as the lesson's `recommended`.
2. The same after the lesson was opened.
3. After an accepted evaluation, on a topic it did not assess (for example 44): the panel goes back to what the lesson would use, also before the lesson is opened.
4. A new student who is not a beginner, and one with a stored choice of their own: as before.
5. In the browser: a beginner's first visit to a lesson shows one approach on the whole page.

Then search once more for every use of `selectApproach`, `ruleFor`, `approach_choices` and the `reason` of the gate, in the backend and the frontend, and name each one in the report with what a beginner gets there.

## Finish

- Run unit, db, api and the beginner browser tests here. Push once. Two green GitHub runs on the same commit. If a run is red only because of error 8133 in GitHub's test database, run it again and say so, as before.
- Add a short section to `docs/PHASE1C_REPORT.md`.
- Do not deploy, merge, or touch master, TiDB or the live site. Final message under 150 words.
