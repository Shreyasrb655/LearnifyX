// The rule tests written with each feature, kept next to the code they test.
import '../lib/unit-env.mjs';

await import('../../backend/scripts/test_personalise.mjs');
await import('../../backend/scripts/test_video_ranking.mjs');
await import('../../frontend/src/components/lessonFlow/lessonFlow.test.mjs');
await import('../../frontend/src/components/lessonWidgets/logic.test.mjs');
await import('../../frontend/src/components/evaluation/coachLines.test.mjs');
