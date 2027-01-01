# Story lessons: JOIN, BFS and DFS, bubble sort

Demo for the guide on Monday 4 January 2027. Branch `demo/story-lessons`, made from the live version `53c9277`.

## Switch

Off by default. Students see nothing of it. On for the laptop only:

1. In `frontend/.env.local` add the line `VITE_STORY_LESSONS=on` (this file is never committed).
2. `cd frontend`, `npm install` (two new packages: the Rive player and the font), then start the app as usual.
3. Sign in as a student. The dashboard shows "Lessons you can play". The address is `/story/join`, `/story/search` or `/story/sort`; `?level=0`, `1` or `2` sets the level.

To remove it again: delete the line and restart.

Backup without internet and without the app: `LearnifyX_Story_Lessons_Offline.html`. It has the same three lessons.

## What was corrected after the review

| Review | Now |
|---|---|
| 01 Goal test | BFS checks a child when it is found, before it gets a ticket (notes, Figure 3.11). DFS checks a node when it is taken from the stack, because Figure 3.16 takes 12 steps to reach M. For the same goal M, BFS opens 6 houses and DFS 12. For the same goal C it is 1 and 9. |
| 02 Answer cues | No matching door, no house and no "taller player" is shown before the answer. The beginner arrow points at the queue or the stack only. |
| 03 Controls | The player owns the buttons, Steve owns only his bubble. Hint and other taps can not remove a button. All three reported cases are tested. |
| 04 JOIN | An employee can match several departments. Strong level: 5 employees, 4 departments and NULL, INNER 4, LEFT 6. Shortened badges are explained. |
| 05 Search | Frontier, explored list and solution path are separate. Second road, no second ticket, empty frontier and failure are part of the lesson. |
| 06-07 Levels | Beginner, Average and Strong get different tasks. Strong starts at Do it. |
| 08 Mistakes | First the result, then where to look, then Steve shows it. After that a new task must be solved alone. |
| 09 Bubble sort | 4 passes, 10 comparisons, 9 swaps, tested. Ties and early stop at the Strong level. |
| 10 Checks | 6, 6 and 4 new questions, built by the student, no multiple choice. The level is shown, nothing is saved. |
| 11 Code | The line of the code lights up in the same moment as the step in the picture. |

## Second review (SL-01 to SL-05)

| Point | Now |
|---|---|
| SL-01 | If Steve has to make the decision (another pass or stop, in both directions), he explains it and the student gets different numbers. "Sorted alone" comes only after an own solution. |
| SL-02 | A new window size does not restart anything. In the check the question, the answers and the picture are kept and drawn again for the new size. In the other steps the picture stays and the next picture has the new size. |
| SL-03 | Every employee keeps a different number. Giving a number twice is refused, with the reason: an Ssn belongs to one employee only. |
| SL-04 | Predict uses the same star for BFS and DFS. The demo text is corrected. |
| SL-05 | Every check question has "I don't know yet". If nobody was moved in bubble sort, the lesson asks for a second press to confirm. |

## Not in this branch

Saved marks, the new evaluation, Gemini voice, other topics, the new front-end design. Steve is the only Rive file. If Rive can not start, a plain drawing of Steve stays and the lesson works.

## Demo, about 10 minutes

1. JOIN, "Doesn't know it yet": one guess, Watch (Next), then Predict.
2. Change "Taught for" to Strong: the lesson starts at a harder Do it. Make one mistake on purpose.
3. BFS and DFS at the level Average, step Predict. The star is in M for both methods: BFS opens 6 houses, DFS 12. Say why: DFS searches everything under B first. Also, BFS checks a house when it is found, DFS when it is taken from the stack. Never compare BFS for M with DFS for C.
4. Bubble sort: one pass, with the code.
5. One knowledge check and the level it gives.
