# Monday demo guide (4 January 2027)

## Before you leave home

1. Branch: `demo/evaluation-design-final`.
2. Switches:
   - `backend/.env`: `SUBJECT_EVALUATION=on`
   - `frontend/.env.local`: `VITE_NEW_DESIGN=on` and `VITE_STORY_LESSONS=on`
3. Start in this order: MySQL (XAMPP), the ML service (port 8000), the backend (`npm run dev`, port 5000), the frontend (`npm run dev`, port 5173).
4. Open http://localhost:5173. You should see the floating campus.
5. Go through the whole demo once with a new demo account. Make one finished student account the evening before as a spare.
6. Put the folder `LearnifyX_Monday_Demo_Backup` on a USB stick too.

The commands for each window are in `MONDAY_START_AND_RECOVERY.md`.

## Demo accounts

Make a new student during the demo: any name, an email such as `demo1@example.test`, a USN that is not used yet, **ISE, semester 4**. Use made-up data only. For every rehearsal take a new email and USN (`demo2`, `demo3`): nothing has to be deleted.

## The demo (about 10 minutes)

1. **Home.** Day and night sky. Explore topics, DBMS and AI. Press "Start with this subject" at DBMS.
2. **Sign up.** Click the password field: the crew covers its eyes.
3. **DBMS test.** DBMS is marked "You chose this subject". To show all three levels:
   - Topic 1: press "I don't know this". Level: Doesn't know it yet.
   - Topic 2: answer all three right. Level: Strong.
   - Topic 3: answer two right and one wrong. Level: Average.
   - Then "End the test now". The last two topics start from the beginning.
4. **Levels.** Press "Play INNER and LEFT JOIN". "Taught for" at the top says Average.
5. **Dashboard.** Open Normalization, press "Open this lesson": Steve shows every step, because the topic is new. Open "The Relational Model and ER Modelling": it starts with the harder problem.
6. **AI.** "Open the tests", AI. Good ones to show: the search tree, the Wumpus cave, the nearest neighbours. End the test when you like.
7. **AI dashboard.** Choose Search, press BFS and DFS: the tree lights up in each order. Play the BFS and DFS lesson.

## "Does the test change the marks?"

No. Open Progress after the test: no score, 0 tests, 0 XP. The levels only decide how a lesson starts. A topic test in a topic gives the first score, and from then on that score decides.

## If something goes wrong

- **"Waking the server..." at the top of the page:** the backend is not running. Start it again and wait: the page goes on by itself after a few seconds. Nothing is lost.
- **"The server did not answer. Your answer is still here. Try again." under a question:** the same. Start the backend, then press the button again. On a phone this line can be hidden below the buttons: scroll down.
- **"Your evaluation could not be loaded":** the backend answered with an error. Look at its window, start it again, press "Try again".
- **Page reloaded in the test:** press "Go on with the test". It continues at the same question.
- **"Opening your lessons takes longer than usual":** the result is saved. Press "Try again".
- **Nothing works:** open `docs\LearnifyX_Story_Lessons_Offline.html` in Chrome. The three story lessons run without internet and without any server. This file has only the lessons (INNER and LEFT JOIN, BFS and DFS, Bubble sort): no sign-in, no evaluation test, no dashboard, and nothing is saved.

## Reset a demo student (only on the laptop's own database)

**Better: make a new account** with a new email and USN. To take the test again with the same account, press "Take it again": the new levels replace the old ones, and marks, XP and mastery stay.

Only if you really need the same account to be asked for the evaluation again, as on the first day:

1. Run this in phpMyAdmin on `learnifyx_db`, with the address of the demo student in both places. It works only for addresses like `demo1@example.test`, so it can not touch a real student.

```sql
USE learnifyx_db;
DELETE FROM subject_evaluations WHERE user_id = (SELECT id FROM users WHERE email = 'demo1@example.test' AND email LIKE 'demo%@example.test' AND role = 'STUDENT');
UPDATE users SET evaluation_cleared_at = NULL, evaluation_cleared_by = NULL WHERE email = 'demo1@example.test' AND email LIKE 'demo%@example.test' AND role = 'STUDENT';
```

2. **Restart the backend.** It remembers who has finished the evaluation until it is restarted.
3. Sign out, and sign in again with the demo student.

This does not remove topic tests, XP or opened lessons of that account. If it has any, take a new account.

## Back to the previous design

Put `#` in front of `VITE_NEW_DESIGN=on` and restart the frontend. The same works for the other two switches. Nothing in the database has to change.
