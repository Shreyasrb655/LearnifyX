// The rule tests written with each feature, kept next to the code they test.
// Static imports only: Node then loads all of them before it runs any test. With "await import" the runner's
// --test-force-exit could end the process between two files, and the later files were dropped in silence.
import '../lib/unit-env.mjs'; // first: gives the backend modules their settings
import '../../backend/scripts/test_personalise.mjs';
import '../../backend/scripts/test_video_ranking.mjs';
import '../../frontend/src/components/lessonFlow/lessonFlow.test.mjs';
import '../../frontend/src/components/lessonWidgets/logic.test.mjs';
import '../../frontend/src/components/evaluation/coachLines.test.mjs';
import '../../frontend/src/components/scene/approach/assist.test.mjs';
import '../../frontend/src/components/scene/approach/teach.test.mjs';
import '../../frontend/src/story/story.test.mjs';
import '../../backend/src/subjectEvaluation/subjectEvaluation.test.mjs';
import '../../backend/src/subjectEvaluation/answers.test.mjs';
import '../../backend/src/subjectEvaluation/audit.test.mjs';
