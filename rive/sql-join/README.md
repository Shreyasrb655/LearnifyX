# LearnifyX — SQL JOIN Rive source

This is the first Rive-authored source for Pilot 01, kept separate from the production app.

## Rive contract
- Artboard: `JoinLab` (960 × 600)
- State machine: `JoinFlow`
- Default animation: `IdlePulse`
- Named timelines: `MatchTrace`, `MismatchNudge`, `InnerJoinHideDev`, `LeftJoinRevealDev`
- Palette: the LearnifyX handoff colours.

## Source-of-truth boundary
The existing React `SqlJoinScene.logic.js` remains responsible for matching, result rows, feedback, progress and grading. Rive is presentation-only. It must never decide whether a student answer is correct or award progress.

## Build and preview
Install the official Rive CLI on a machine with network access, then run in this directory:

```bash
rive . --verify
rive .
```

The preview build writes a `.riv` under `build/`. The CLI is not installed in the current build environment, so this source has **not yet been compiled or visually inspected**. Do not call it a verified `.riv` export until those checks pass.

## React event mapping
- Accepted matching drop → `MatchTrace`
- Rejected Meena/Sales attempt → `MismatchNudge`
- INNER JOIN result → `InnerJoinHideDev`
- LEFT JOIN result → `LeftJoinRevealDev`
- Replay/chapter change → recreate/reset the Rive instance from the current scene key
- Reduced motion → suppress `IdlePulse` and display the static artboard

The state machine owns only the idle presentation loop. React continues to own all lesson state and input handling.
