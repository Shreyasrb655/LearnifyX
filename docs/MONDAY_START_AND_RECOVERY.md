# Start and recovery on the laptop (Monday, 4 January 2027)

Project folder: `C:\Users\Shreyas\OneDrive\learnifyx`. Branch: `demo/evaluation-design-final`.

## Start

1. XAMPP Control Panel: start **MySQL**. Wait until it is green.
2. Window 1, the ML service:
   ```
   cd C:\Users\Shreyas\OneDrive\learnifyx\ml-service
   .venv\Scripts\python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
   ```
3. Window 2, the backend (port 5000):
   ```
   cd C:\Users\Shreyas\OneDrive\learnifyx\backend
   npm run dev
   ```
4. Window 3, the frontend (port 5173):
   ```
   cd C:\Users\Shreyas\OneDrive\learnifyx\frontend
   npm run dev
   ```
5. Open http://localhost:5173 in Chrome. The floating campus must appear.

Keep the three windows open during the demo.

## Settings that must be there

Names only. The values stay in the files on the laptop; never send them or put them on GitHub.

| File | Names |
|---|---|
| `backend/.env` | `SUBJECT_EVALUATION=on`, and as before: `PORT`, `DB_HOST` (must be `localhost`), `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `JWT_SECRET`, `ML_SERVICE_URL`, `GEMINI_API_KEY` (Steve's answers) |
| `frontend/.env.local` | `VITE_NEW_DESIGN=on`, `VITE_STORY_LESSONS=on` |

After a change in one of these files, restart that window.

## Recovery

| What you see | What to do |
|---|---|
| "Waking the server..." stays | Window 2 stopped. Press Ctrl+C, run `npm run dev` again. The page goes on by itself. |
| Window 2 says it can not reach the database | Start MySQL in XAMPP, then restart window 2. |
| The old design appears | `VITE_NEW_DESIGN=on` is missing, or window 3 was not restarted. |
| The evaluation does not let you choose between DBMS and AI | `SUBJECT_EVALUATION=on` is missing, or window 2 was not restarted. |
| "Port is already in use" | An old window is still open. Close it and start again. |
| The page looks wrong | Ctrl+F5. Then sign out and sign in. |
| Steve does not answer | No internet. The lessons, the evaluation and the dashboard go on without him. |
| The demo account is stuck | Make a new one: new email, new USN, ISE, semester 4. |
| Nothing works after 2 minutes | Open `LearnifyX_Story_Lessons_Offline.html`. Say that these are the lessons only. |
| The new version itself is the problem | `git checkout demo/story-lessons`, restart windows 2 and 3. That is the version of 1 January, without the evaluation test and the new design. |
