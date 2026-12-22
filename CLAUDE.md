# LearnifyX: project rules

## Pushing (standing rule from Shreyas, 22 December 2026)

- After every commit that passes its tests, push the current feature branch to `origin` so it can be reviewed on GitHub.
- After each push, tell Shreyas the branch and the commit id.
- Never push `master`.
- Never force-push.
- Never run `deploy.ps1`.
- Never commit `.env` files, backups, `deploy_logs` or `deploy.local.json`.

## Phase 1 review files (added by Shreyas, 22 December 2026)

- After each fix, also commit and push the Phase 1 review files from `docs/` to the current feature branch, in their own commit named `docs: ...`.
- Include only `.md` files whose names start with `PHASE1`, `CLAUDE_REPLY` or `CLAUDE_REVIEW`.
- Check first that they contain no passwords, keys or student data.
- Leave out the PDFs, `.claude/`, `.env` files, backups and `deploy_logs`.
- This replaces the instruction in `docs/PHASE1_CORRECTIONS_REVIEWED.md` to keep reports out of commits.
