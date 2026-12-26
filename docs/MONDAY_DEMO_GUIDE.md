# Monday demonstration guide

**Which version this is for:** `phase3-adaptive-teaching`, after it has been reviewed, deployed and its content loaded
(`backend/scripts/load_content.mjs`). If the live site still runs Phase 2, use `docs/DEMO_SCRIPT.md`: the parts marked
**(Phase 3)** below will not be there. No password is written here. Use new student accounts made for the demonstration,
never a real student's account.

## Before Monday

- Make three new student accounts on the live site: **Beginner**, **Developing** and **Confident**. Also check the teacher account signs in.
- **Beginner**: take the evaluation and answer every question with "I don't know this yet". It is not accepted. Take it again the same way. The second time, the account gets beginner access to the lessons.
- **Developing** and **Confident**: take the evaluation. Answer about two thirds right (Developing) or nearly all right (Confident).
- Open each account's dashboard and note the knowledge estimate on SQL and Relational Algebra and on Informed Search and Heuristics. The lesson's approach follows that number (see "Why this approach"). If an estimate falls in another band, the approach bar can switch the lesson. Say that plainly in the demonstration rather than hiding it.
- Each account in a browser of its own (two Chrome profiles and Edge). The free server sleeps: open the site 15 minutes before and keep the tabs open.
- Go through this guide twice with a clock, and record the second time as the backup. The clicks and Steve's lines are taken from the code and the lesson content; this exact script has not been played from start to end yet, so do the first run-through early.

## 1. From signup (1 minute)

1. Open `/register`, choose **Student**, fill in the form, press **Continue**, check the subjects shown, then press **Create Account**.
2. Press **Start your evaluation**. Show that a question can be answered with **I don't know this yet**, and that this is not counted as wrong.
3. Say: "From these answers the app estimates what the student already knows in each topic. It never makes up knowledge for a new student."

## 2. Beginner learner journey (2 minutes)

Use the **Beginner** account (beginner access).

1. Dashboard, then open **SQL and Relational Algebra**.
2. Point at the approach bar: **Worked examples**, with the reason "...you're starting from the basics, so Steve shows each example in full first".
3. **(Phase 3)** Point at the line under the mission: **Goal:** and the chapter's objective. Steve says it at the first step.
4. Steve plays the first worked example. Press **Your turn** when it ends.
5. On your own step, the place to act is lit. Make one mistake: Steve adds the hint at once, because full support hints after one miss.

## 3. Developing learner journey (2 minutes)

Use the **Developing** account, with knowledge 62 to 79 on the topic.

1. Open **Informed Search and Heuristics**. The approach bar says **Discovery**: "...so you explore the scene yourself".
2. Play the first mission. Then show the approach bar's switcher, where the rules' pick is marked as recommended.
3. If the knowledge is 45 to 61 instead, the bar says **Guided worked examples**. Steve starts each example and the student finishes it, and nothing is lit. **(Phase 3)** Show the difference: the full student sees the place lit, the guided student finds it, and the hint comes only after two misses.

## 4. Confident learner journey (2 minutes)

Use the **Confident** account, with knowledge 80 or more.

1. Open **SQL and Relational Algebra**. The approach bar says **Problem first**.
2. The challenge comes first, with nothing lit. Show **Teach me first**: a confident student can always ask for help.
3. Miss twice on the challenge. Steve says "Two misses. Let's build the theory first, then come back to this challenge." The theory steps open, then the same challenge returns.

## 5. DBMS interaction: SQL, the order of clauses (2 minutes)

Chapter **Logical order & ORDER BY**, any account on Worked examples.

1. **(Phase 3)** The goal line: "Put a query's clauses in the order SQL runs them, and sort with ORDER BY."
2. At the last step (after the worked example and the first try), the prediction "Highest average first: which direction?" offers **DESC**, **ASC** and **Not sure yet**. Press **Not sure yet**. Steve says "That's honest. Watch closely and you'll see." Nothing counts as wrong.
3. In the scene, tap **ASC**: Steve says "ASC puts the lowest average first. The report wants the highest first." DESC is lit.
4. Make the same mistake again: tap **DESC**, then **ASC**. **(Phase 3)** Steve gives the reason, "ASC sorts from the lowest value up; DESC from the highest down...", and opens the mini-lesson **Mini-lesson: same rows, new order**. It ends with "Fixed! Back to where you were.", at the same step.
5. Make it a third time (DESC, then ASC). **(Phase 3)** Steve asks "How do you want to go on?" with **Show me every step**, **Try another way**, **Leave it for now** and **I'll try again**. On another approach than the full worked example, press **Show me every step**: the same idea opens as a worked example, with **Back to your lesson** in the header. Press it: the student is back at the same step. (On the full worked example the first button is **Show me again**, which starts the chapter again.) Then do it right: DESC, then **Use avg_salary in ORDER BY**.

## 6. AI interaction: A* on a new board (2 minutes)

**Informed Search and Heuristics**, first chapter **f = g + h**, on Worked examples or Problem first.

1. **(Phase 3)** At the end of the chapter comes a new board: G has moved and a wall sits right of S. The prediction "Which neighbour will A* take first?" has **The one nearer G**, **The one further from G** and **Not sure yet**.
2. Inspect the neighbour of S that is further from G (the wrong one). Steve: "That one has f = 1 + 9 = 10. The cell nearer G has f = 1 + 7 = 8, and A* takes the lowest f." The right cell is lit.
3. Inspect the neighbour nearer G: done. Say: "The same idea on a case the student has not seen: that is how we check it transferred."
4. Optional: chapter three, **When the guess lies**. On a new mud patch it asks "Will A* still find the cheapest path?" Let h overestimate and read the cost: 17 instead of 13.

## Example mistakes to demonstrate

| Where | Mistake | What Steve does |
|---|---|---|
| SQL, last step of "Logical order & ORDER BY" | ASC instead of DESC | 1st: the line, DESC lit. 2nd: the reason and the mini-lesson. 3rd: the choice. |
| SQL topic test, then the lesson | A join with no ON | The result names joins as the idea to practise (Phase 2). |
| Informed search, the new board | The cell further from G | The f values of both cells, and the right one lit. |
| Logic, "Statements light up", the new objects | Making b green | "True, but b is green now. Tap b until it's blue again, then change something else." The size tool is lit. |
| Any step without a misconception | The same wrong move twice | **(Phase 3)** The hint as the reason, then Steve's hand shows the move once. The student still makes it. |

## Why the system selected each approach

The reason on the approach bar is the rule, in words. From `profileRules.js`:

- Knowledge below 45, or a beginner not yet assessed: **Worked examples**. Steve shows each example in full.
- 45 to 61: **Guided worked examples**. Steve starts each example and the student finishes it.
- 62 to 79: **Discovery**. The student explores the scene.
- 80 and above: **Problem first**. The challenge first, with the theory on request or after two misses.
- Before these: a disengaged student gets the story, a rushing student the recap drill. An approach that did not help a student in two topics is replaced by the next one.

Say: "These are rules on purpose, so every choice can be explained. The machine learning is in the knowledge estimate and the
risk model, not in this choice."

## Resume and account isolation (1 minute)

1. As **Developing**, play part of a chapter, then sign out.
2. Sign in as **Confident**: that lesson starts at its own place, with no progress from the other account.
3. Sign in as **Developing** again and open the topic: it opens at the chapter that student had. From "What to do next", a link to the last chapter finishes that chapter only, not the topic (P2-01).

## Known limitations (say them if asked)

- 11 chapters have no changed example yet: Introduction to DBMS, ER, Normalization, the PEAS chapter in agents and overfitting in ML. They come after this demonstration.
- The DBMS scenes have one fixed set of tables, so their changed examples are new cases on the same tables.
- Three SQL chapters have no mistake tied to a misconception: tables, selection and sets. The ladder still gives the reason and shows the move.
- Four topics have a full topic test. The other seven have **Check yourself**.
- The help ladder counts mistakes for one visit. A reload starts it again.

## Backup plan

- If the site does not wake within two minutes, play the recording and talk over it.
- If one part breaks, reload once. If it stays broken, say "I'll show you the recording of this part" and go on. Do not debug in front of the panel.
- If Steve's chat does not answer (the AI service), the lesson itself still works: Steve's lesson lines are written in the content and need no AI.
