# The new design

GPT's design (LearnifyX_Complete, 1 January 2027), connected to the real app. Off by default: set `VITE_NEW_DESIGN=on` in `frontend/.env.local` and restart the frontend.

## What changes when it is on

| Page | What is new |
|---|---|
| Home | the floating campus, night and day sky, how it works, a look at all 11 topics, the study crew |
| Sign-in, sign-up, forgotten password | the new frame around the **same forms**. The crew follows the pointer and covers its eyes while a password is typed |
| Student pages | a bar at the top in place of the sidebar, light colours |
| Dashboard | the next lesson with its animation, a question to think about, the story lesson, the learning path, levels from the evaluation |
| Subjects, Progress, Profile, Settings, lessons | the same pages in the new colours |
| Teacher pages | not changed |

Nothing changes in the backend, the login rules, the scores or the database.

## What was not taken over from the preview

- The sample data: names, scores, streaks, 71 and 35 topics, the three-question check. The app shows its own 5 DBMS and 6 AI topics and the student's real data.
- Pages that need data the app does not have yet: Practice, Resources, Roadmap as a page of its own, and the teacher preview.
- "Pick a look for Steve" before signing in. Looks are earned with XP (Profile), so on these pages a tap only says hello.

## Animations

`frontend/src/newdesign/rive/`: `scenes.py` makes the 11 topic scenes, `campus.py` the campus. Both need only Python: `python3 scenes.py`. `crew.riv` is GPT's file.

Changed from the preview: every topic scene now shows its idea instead of only floating. Two scenes are new: Normalization (one wide table becomes two linked tables) and Uncertainty (a die is rolled and the bars move). In Logic, one true input is not enough for the lamp; two are. In Search, BFS and DFS light up the tree in their own order.

Animations stop when they are not on the screen, and stand still for people who asked their computer for less motion.

## Tests

`tests/e2e/new-design.spec.mjs` runs with the switch on or off: home, a refused and a real sign-in, sign-out, the dashboard for every AI topic, four more pages, text contrast (WCAG AA), nothing over the side at 390 and 1366 px.
