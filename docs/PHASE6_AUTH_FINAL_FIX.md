# Phase 6: the last corrections of sign-in and sessions (P6-04, P6-05, P6-06)

Branch `phase6-release`, starting commit `d494009`. No migration, no change to scoring, mastery, XP, eligibility, lessons or class tests. What was run, and where: `PHASE7_AUTH_RELEASE_VERIFICATION.md`.

All three faults are older than Phase 6: they are in the live version too.

## Causes

| | What happened | Cause |
|---|---|---|
| **P6-04** | A signs in in tab 1, the answer is slow. B signs in in tab 2. A's answer arrives: the browser now holds A's login, and B's tab opens A's account after a refresh. | `AuthContext.login()` and `register()` stored every successful answer, whatever had happened since the button was pressed. |
| **P6-05** | A presses "Log out all other devices", the answer is slow. B signs in. A's new token arrives and replaces B's. | `replaceToken()` stored the token without asking which login it was for. |
| **P6-06** | A's Profile tab stays open, B signs in elsewhere, somebody presses "Log out all other devices" in A's tab: B's devices are logged out. | The requests of `YourDevices.jsx` took whichever login the browser held at that moment. |

Each is reproduced as reported in `tests/e2e/release-auth.spec.mjs`. On the application code of `d494009`, 23 of the first 31 tests fail; the other 8 are the ordinary cases that always worked. Three tests came later and were not run there; two of them are for the last fault below, and failed before its correction.

## Found by ourselves while correcting them

- **The form on the Profile page** had the fault of P6-06: Save in A's old tab changed the name and e-mail of B.
- **A sign-in was lost when an old login ended meanwhile.** The sign-in page finds an expired login in the browser and asks the server about it. If the refusal came while a new sign-in was on its way (a sleeping server), `api.js` loaded the page anew: the form was empty and the sign-in gone. The sign-in and sign-up pages are not loaded anew any more.
- **Device lock.** Two students sign in for the first time, at once, in a browser without a device id: the server made one id for each, and the browser kept only one. The other student was locked out until a teacher reset the device. Not using the older answer alone would have kept this fault, only for the other student. See "Device lock and cookie".

- **A Sign Out still on its way** (found in the last review, with the correction already in place). Somebody presses Sign Out and the server is slow. An older sign-in of another tab is answered in that time: it was let in, and stayed signed in after the Sign Out. The Sign Out now counts from the moment it is pressed (`leaveLogin`).

- **Tests started in an old tab were saved for the wrong student** (found in the review of `580041e`). A's page of a class test stays open, B signs in in a second tab, somebody presses "Join test" in A's tab and submits: B has a class test with 0%. The same with a topic test and the evaluation, and in smaller ways with videos, rewards, Steve's chat and the teacher's pages. It is the fault of P6-06 on the other pages, and it is older than Phase 6. It is corrected for all of them in one place, see 4.

- **An older Sign Out over a newer one** (P6-07, found in the review of `ffa8718`): see `PHASE6_P607_FINAL_FIX.md`.

## The policy

**1. The sign-in or sign-out whose button was pressed last counts** (`session.js`: `begin`, `stillCounts`, `takeLogin`, `leaveLogin`, `endLogin`).

- Pressing the button takes a number: higher than every number given out in this browser, and not lower than the clock. The clock alone decides nothing; a clock that is set back changes nothing.
- An answer may change the login only if nothing with a higher number has counted. So a late answer never replaces a newer login, also not one of the same student, and never undoes a Sign Out.
- An automatic repeat (a sleeping server) keeps the number of its button. It is not sent at all once something newer counts.
- An answer that does not count changes nothing: no token, no user, no device id, no page. The session the server began for it is ended, and the form says that this sign-in was not used. After a registration it says that the account exists.
- A failed sign-in never counts, so it leaves the student who is signed in alone.
- A session that ends by itself (401) takes no number: it does not stop a sign-in that is on its way.

**2. A new token belongs to the sign-in it was asked by** (`renewLogin`). It is stored only if the browser still holds that very sign-in (user id and session id), and never over a newer token of it. If the answer comes too late, the devices the server has logged out stay logged out; only this browser's login is left alone.

**3. A page about an account acts for the sign-in it was opened with, or not at all** (`hooks/useOwnLogin.js`, used by Your devices and by the profile form, for students and teachers). It looks at the login once, sends with exactly that one, and looks again before it shows or stores the answer. Otherwise it sends nothing, shows no devices, switches its buttons off and says "Your signed-in account has changed. Refresh this page to continue." It also hears at once when another tab signs in. It loads nothing anew by itself: a test or a draft in another tab is not touched.

**4. A tab belongs to the account it shows** (`session.js`: `showsAccount`; `api.js`; `socket.js`). `api.js` gives every request the login of the browser. It now looks first whose login that is. If somebody else than the student or teacher of this tab is signed in, the request is not sent, and the page gets a refusal with the message of 3 (code `ACCOUNT_CHANGED`), as if the server had said no. So nothing is done for B, and nothing of B is shown in A's tab.

- A running test goes on. If A hands in while B is signed in, A sees the message and keeps the answers. Once A is signed in again in this browser, the same button hands them in. Nothing is loaded anew, sent later by itself or deleted.
- A bar at the top says it on every page of a student or teacher (`AccountChangedBar.jsx`), and goes away when A is signed in again.
- The same student signed in again is the same account here: lessons and tests in the old tab go on, as before. Only Profile and Your devices ask for a refresh then (3).
- Requests that name their login themselves are not touched (lesson steps, Sign Out, the study session), nor are the pages before signing in.

"Log out this device" and Sign Out in an old tab end the session of that tab's own student, as agreed before.

## Between tabs, without Web Locks

`localStorage` cannot compare and write in one step between two tabs. Instead of a lock, the tab whose change is the newest listens: if it hears that an older change was written over its own in the same moment, it writes its own again. This needs no lock, no waiting time and no request, and works the same in every browser, with or without Web Locks. `tests/unit/sign-in-order.test.mjs` plays all six orders in which the writes of two tabs can arrive.

Two entries are new in `localStorage`: `learnifyx.signin` (the number that counts, with a random id) and `learnifyx.signin.n` (the highest number). There is no token, user or session id in them, and nothing is broadcast. The waiting lesson steps are not touched.

## Device lock and cookie

- The device id of an answer is stored only if the sign-in counts.
- The cookie `lx_device` is different: the browser takes it from the server's answer before the page can decide. The page cannot prevent that, so both must hold the same id. A browser without an id now makes one, the same in all tabs, and offers it (`device_offer`). The server uses it last, after the id from the page and the cookie, and only to register a student who has no device yet. It lets no registered student in.
- The rules of the lock are unchanged: one device per student, a teacher resets it.

## Files

| File | Why |
|---|---|
| `frontend/src/services/session.js` | the order of sign-ins, and new tokens |
| `frontend/src/context/AuthContext.jsx` | sign in, sign up, Sign Out and `replaceToken` use it |
| `frontend/src/services/api.js` | a repeated sign-in keeps its number; no reload on the sign-in and sign-up pages |
| `frontend/src/services/authService.js` | explicit logins for the device requests; the device id |
| `api.js`, `socket.js`, `AuthContext.jsx`, `components/ui/AccountChangedBar.jsx` (new), `StudentLayout.jsx`, `AdminLayout.jsx` | one account per tab |
| `frontend/src/hooks/useOwnLogin.js` (new) | the sign-in a page belongs to |
| `YourDevices.jsx`, `ProfilePage.jsx` | use it |
| `LoginPage.jsx`, `RegisterPage.jsx` | what they say when a sign-in was not used |
| `backend/src/controllers/authController.js` | accepts `device_offer`, last |
| `tests/e2e/release-auth.spec.mjs`, `tests/unit/sign-in-order.test.mjs` (new), `tests/api/auth.test.mjs`, `playwright.config.mjs`, `expected-tests.mjs` | the tests |

## Remaining limits

- "Last" is the button pressed last, not the answer that came last. If A presses after B but B's answer is slower, A stays.
- The same student signs in in two tabs, and the server handles them in the other order: the device lock ends the session that counts in the browser. The student is signed out and signs in again.
- "Log out all other devices" ends the old token at once. If the server refuses another request with it before the new token has arrived (the button pressed in two tabs at the same moment, or a check in the background), this browser is signed out, as before. Signing in again is enough.
- A page opened before this release has no numbers. A sign-in from such a page is respected, but such a page itself still behaves as before, until it is loaded again.
- A shares the browser with B during a test: while B is signed in, A cannot hand in. The time goes on, and what the server has saved is kept.
- While nobody at all is signed in, any request of an open tab still sends it to the sign-in page, as before. A test can be resumed after signing in: the server and the browser keep its answers.
