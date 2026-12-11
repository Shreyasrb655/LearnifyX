# Live smoke test (after every Render deploy)

Two parts: an automatic API check (2 minutes) and a 10-step manual check with one phone and one laptop (about 15 minutes).

## 1. Automatic: `backend/scripts/smoke_live.mjs`

From the project folder on your laptop:

```powershell
cd backend
node scripts/smoke_live.mjs https://learnifyx-api.onrender.com
```

- Use your API service's own URL (Render shows it on the learnifyx-api service page). The `/api` suffix is optional.
- Nothing secret goes on the command line. The script waits up to 3 minutes if the free server is asleep.
- It registers one throwaway student (`smoke_<timestamp>@smoke.learnifyx.test`, ISE semester 4) and checks:
  1. The evaluation gate (403 `EVALUATION_REQUIRED`).
  2. An evaluation with too few answers is rejected, and the gate stays shut.
  3. An evaluation with enough answers is accepted, and the gate opens.
  4. The roadmap and dashboard levels match the evaluation result.
  5. A topic test serves its tasks without answer keys, and the script then closes it.
  6. The personalise profile and the topic's videos load.
  7. Everyday student reads work (account, XP, progress, class tests, notifications).
  8. A student is refused the admin API.
- Every step prints `PASS` or `FAIL` with its HTTP status. The last line is `ALL PASSED` or `N step(s) FAILED`. The exit code is 0 only when every step passed.
- At the end it asks for a teacher email and password, with the password hidden as you type. It uses them only to delete the throwaway student through the admin API.
  - If you press Enter to skip (or run with `--keep`), it prints the three SQL lines to run in the TiDB SQL editor instead.
  - The API delete also removes the student's saved knowledge state and device-lock log, so nothing is left behind.
- Everything it writes belongs to the throwaway student. For everything else it only reads.

If the dashboard-level step says `ML service waking`, that is expected on a cold start: the levels are the last saved values. Run it again a minute later to see the live values.

## 2. Manual: phone + laptop (10 steps)

`backend/scripts/smoke_live_ui.mjs <web URL> <API URL>` runs these 10 steps automatically in real browsers (an emulated Pixel 7 for the student, a desktop for the teacher) and cleans up after itself. It takes about 12 minutes, and `deploy.ps1` runs it after `smoke_live.mjs`. Note that it schedules its class test for ISE semester 4, so that class sees the test and its notifications for about 10 minutes until the cleanup deletes them. The manual steps below are the same checks by hand.

You need:
- The laptop signed in as a teacher.
- A phone signed in as a test student whose evaluation is done, in the branch and semester you pick in step 1. Use a throwaway student, not demo.student or the persona accounts.
- Device lock on (Admin, Students, the "Device lock" card).

1. **Schedule a class test 2 minutes ahead (laptop).**
   - Go to Admin, Class tests, New class test.
   - Pick the student's branch and semester, a DBMS or AI subject and its topics.
   - Set the start time 2 minutes from now and a length of 5 to 10 minutes, then save.
   - Check: the card says Scheduled with the right IST time, and the phone's bell gets the "class test scheduled" notice.
2. **Join on the phone.**
   - At the start time, the phone's dashboard shows the live test card. Tap Join test.
   - Check: the timer counts down from the window end (not the full length if you join late), and the first task fits the screen with no sideways scroll.
3. **The monitor shows the device (laptop).**
   - Open Live tests.
   - Check: the student is Online, the device line names the phone (for example "Android · Chrome"), and the answered count and live score move as the phone answers. Partial marks read like "0 fully right, 1 partly right".
4. **Message (laptop to phone).**
   - Send a message to that student, then one to everyone in the test.
   - Check: both arrive on the phone during the test, as plain text.
5. **Tab-switch warning (phone).**
   - Leave the test for more than 2 seconds by going to the home screen or switching apps, then come back.
   - Check: the phone shows "You left the test window" (warning 1 of N), and the laptop's event list shows "Left the test window ... warning 1 of N" with a bell notification.
   - Don't exceed the limit unless you want to see the auto-submit.
6. **Add time (laptop).**
   - Press +5 min on the test.
   - Check: the phone's timer jumps by 5 minutes without a reload.
7. **Device lock refuses a second device.**
   - On the laptop, open a private window and sign in as the same student.
   - Check: the login page says the account is registered to another device (a clear message, not a blank error), and the teacher's bell and the Device lock card show the refused login.
8. **Reset the device (laptop).**
   - Go to Admin, Students, find the student, and press Reset device.
   - Check: the private window can now sign in, and the phone's old session is signed out the next time it calls the server.
   - Sign back in on the phone to finish (Resume test keeps the answers).
9. **Submit (phone).**
   - Answer the rest and press Submit once.
   - Check: one submission (the button locks), a result screen with "x/y correct" per topic, and the test leaves the laptop's Online list.
10. **Results (laptop).**
    - Open Class tests, the test, then Results.
    - Check: the student's score, the answered count and the outcome (Submitted, or "Auto-submitted: left the window" if you went past the limit) match what the phone showed. The phone's Progress page and the dashboard show the same score.

Afterwards:
- Cancel or let the test finish.
- Delete the throwaway student (Admin, Students).
- Leave Device lock on for the demo.
