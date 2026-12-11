# PART 0 REPORT: plan for approval

## Branch and DB state
- `logic-fixes` created off **master a9265f2**. master already contains class-fix Parts 1, 4 and 2 (INTERVAL fix, tab-switch policy, toasts).
- **class-fix is 2 commits ahead of master**: `12e9ac8` (numeric / short-answer / descriptive teacher-marked questions, migration 28) and `848c182` (SQL-query question with a node:sqlite sandbox). Those question types are exactly what you now ban, so I will **not** build on class-fix. I would only copy `sqlSandbox.js` (the killable SQLite child process) for server-side SQL grading, with your OK.
- DB backup: `C:\Users\Shreyas\learnifyx_db_backup_20261211_084625.sql` (+ .sha256).

## Things to flag
1. **tidb_28 clash.** class-fix already has `tidb_28_problem_solving_questions.sql` (and local `28_...sql`). master has no 28. If class-fix is never merged, `tidb_28_logic_fixes.sql` is fine. If you may merge it, I propose **tidb_29_logic_fixes.sql**. Default: tidb_29 (safe either way) unless you say otherwise.
2. **Folder.** Migrations live in `database/migrations/`, not `backend/migrations/`. I will put the file there.
3. **Evaluation pool is separate from the test banks** (`is_evaluation`), so "2 new evaluation tasks per topic" are 8 tasks *in addition to* 3 test tasks per topic: **20 new tasks** (4 topics × (3 test + 2 evaluation)).
4. **The 7 "other" topics' only scene question is mostly not interactive by your rule** (see 0.3): 5 of 7 are a number entry or a slider. Decision needed below.
5. **sql.js** is not installed. Node 24 on Render has built-in `node:sqlite`. Proposal: sql.js in the browser for Run (WASM, ~1 MB, lazy-loaded), and the server re-runs the student's query with `node:sqlite` in the killable child process (2 s timeout, SELECT only) on the same fixed schema/data. Both are SQLite, so result sets match. If you want strictly sql.js on the server too, say so (cannot be killed on timeout).
6. Ten civil topics (51-60, Strength of Materials, Surveying) have only old text questions and no evaluation pool. They will be hidden from class tests and visual tests, and their students already pass the gate as "no content".

## 0.2 Existing scene interactions for the 4 topics (reuse)
| Topic | Reusable | Gap |
|---|---|---|
| 45 Intelligent Agents | `AgentWorldScene` (robot room, reflex/random/model programs, deterministic runner in `AgentWorldScene.logic.js`), `AgentPeasScene` | Student-driven stepping with action buttons graded against the rule trace; new task wrapper |
| 46 Search | `SearchMapScene`, `SearchRunScene` (+ `searchGraph.js`, `SearchMapSvg.jsx`: frontier, expansion) | Student taps expansion order, frontier panel live, then final path; UCS costs |
| 42 SQL | `SqlTables/Filter/Join/Aggregate/Order` scenes on fixed employees/departments (`sqlData.js`) | **No SQL editor / Run**; sql.js + result table + grader |
| 43 Normalisation | `NfAtomic/NfPartial/NfTransitive` (tap-style) | **No drag-columns-into-tables builder**, no FD closure / candidate-key / lossless checker |

## Proposed 3 test tasks per topic (fixed instances) + 2 evaluation tasks
**Agents.** A1 reflex vacuum, 1x3 room, start A facing east, A clean, B and C dirty (rule: Suck if dirty else Forward): student presses Forward/Suck/Turn each step; key = Forward, Suck, Forward, Suck. A2 reflex robot in a walled room (rule "if bumped turn right"), 8 steps. A3 model-based robot (remembers visited squares) in a 2x3 room with one obstacle, stops when nothing unseen. Eval E1/E2: other start squares/dirt and one obstacle layout for A1/A2 styles. Marks = correct steps up to first mistake.
**Search.** S1 BFS on a 7-node tree (tap expansion order, then the path). S2 DFS on S→M,K; M→Q,P; K→R (key S,M,Q,P,K,R). S3 UCS on a weighted 6-node graph (frontier shows costs). Eval: BFS and DFS on different graphs (tie rule alphabetical). Marks: per correct expansion up to first mistake, plus path.
**SQL.** Q1 filter + ORDER BY on `employees`; Q2 join employees/departments with a condition; Q3 GROUP BY + HAVING. Student writes and Runs against in-browser sample DB; graded by re-running server-side and comparing result sets (order-insensitive unless ORDER BY asked). Eval: one filter and one join on a different sample table. Marks: all-or-nothing per query, with a "columns right / rows right" rubric line.
**Normalisation.** N1 R(A,B,C,D) with partial FD → 2NF; N2 transitive FD → 3NF; N3 BCNF violation with FDs. Student drags columns into new tables; checker = FD closure, candidate keys, normal form of each table, lossless-join (chase) and attribute coverage. Eval: one 2NF and one 3NF instance. Marks: valid decomposition, in target NF, lossless (rubric lines).

All keys come from solvers, not typed in: agent rule runner, BFS/DFS/UCS, SQLite result, FD/NF checker; `verify_task_keys.mjs` recomputes them (including your two sanity cases).

## 0.3 Other 7 topics: evaluation questions today
Each topic has 3 evaluation questions: 2 text ones (banned types) + 1 scene question.
| Topic | Text questions (banned) | Scene question | Interactive? |
|---|---|---|---|
| 40 Intro to DBMS | mcq, multi | tap_rows ("which rows...") | **yes** (tap rows) |
| 41 Relational/ER | mcq, fill_blank | count_entry (number of tables) | **no, number entry** |
| 44 Transactions | mcq, fill_blank | count_entry | **no, number entry** |
| 47 Informed search | mcq, fill_blank | having_slider (A* f(n) drag bar) | borderline (answer is a number) |
| 48 Logic | mcq, numeric | count_entry (truth-table rows) | **no, number entry** |
| 49 Uncertainty | mcq, fill_blank | count_entry (probability) | **no, number entry** |
| 50 ML | mcq, multi | having_slider (threshold bar) | borderline |
For the 4 built topics the existing evaluation items are the same mix (text + tap_rows/count_entry/slider) and are replaced.
Test-bank (non-evaluation) visual items of all 11 topics also include `count_entry`, `venn_region` (single choice = MCQ-like), `clause_order` (drag a list into order) and `having_slider`; all of these become unselectable for new tests. Old attempts stay readable.

## Decisions I need from you with "approved"
1. **Other 7 topics' evaluation:** only topic 40 has a truly interactive question. Recommended: keep tap_rows (40) and the two sliders (47, 50, drag-on-a-visual counts as interaction), **drop** count_entry for 41, 44, 48, 49 so those topics are "Not assessed" until after the demo. Alternative: keep the count_entry ones as is. (If neither is acceptable I can build one tap task each, but that is outside the 4-topic scope.)
2. tidb_29 (default) or tidb_28 for the SQL file.
3. server-side SQL via node:sqlite child process (default) or sql.js.
4. Time: 20 tasks + 3 parts before Saturday is tight. Suggested order if time runs out: Part 1 → 2 → 3.1/3.3/3.4/3.5 → 3.2 (device lock) last. Tell me if you want a different cut.

## Not built yet
Nothing beyond AUDIT.md, PART0_REPORT.md and PROGRESS.md. Stopping for "approved".
