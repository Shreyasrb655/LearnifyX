# BUGS.md: final pass bug hunt (branch logic-fixes, 11 Dec 2026)

Severity: critical (breaks the demo or leaks data), major (wrong result or a broken flow), minor (confusing or cosmetic).

| # | Area | Steps to reproduce | Severity | Status |
|---|---|---|---|---|
| 1 | Test suite (B1) | `node scripts/test_sessions.mjs` with the device lock on (the default): the second device's login is refused, so the script crashed; it also left its test student behind | minor | Fixed (see commit for B1): the script switches the lock off for its run, restores it, and deletes its student |
