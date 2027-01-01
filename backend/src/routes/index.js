import { Router } from 'express';
import authRoutes from './authRoutes.js';
import studentRoutes from './studentRoutes.js';
import subjectRoutes from './subjectRoutes.js';
import topicRoutes from './topicRoutes.js';
import resourceRoutes from './resourceRoutes.js';
import quizRoutes from './quizRoutes.js';
import performanceRoutes from './performanceRoutes.js';
import progressRoutes from './progressRoutes.js';
import recommendationRoutes from './recommendationRoutes.js';
import sessionRoutes from './sessionRoutes.js';
import adminRoutes from './adminRoutes.js';
import steveRoutes from './steveRoutes.js';
import assessmentRoutes from './assessmentRoutes.js';
import rewardRoutes from './rewardRoutes.js';
import mlRoutes from './mlRoutes.js';
import monitorRoutes from './monitorRoutes.js';
import personaliseRoutes from './personaliseRoutes.js';
import liveTestRoutes from './liveTestRoutes.js';
import { adminClassTestRoutes, studentClassTestRoutes } from './classTestRoutes.js';
import { announcementRoutes, notificationRoutes } from './notificationRoutes.js';
import subjectEvaluationRoutes from './subjectEvaluationRoutes.js';
import { SUBJECT_EVALUATION } from '../services/subjectEvaluationService.js';
import { learningGate } from '../middleware/requireEvaluation.js';

const router = Router();

// The onboarding evaluation is required (branch eval-gate): a STUDENT without one gets
// 403 {code: 'EVALUATION_REQUIRED'} from every learning API below. Admins are never gated.
// Not gated: auth (profile, devices, sign out), /students/profile, the evaluation itself
// (/assessments/evaluation/*, submit, results), rewards (Steve's look, shown on Profile) and Steve.
const gate = learningGate();
router.use('/subjects', learningGate({ except: ['/by-selection'] }));
for (const path of ['/topics', '/resources', '/quizzes', '/performance', '/progress', '/recommendations',
  '/sessions', '/personalise', '/ml', '/students/me', '/assessments/topic', '/assessments/mastery', '/class-tests']) {
  router.use(path, gate);
}

router.use('/auth', authRoutes);
router.use('/students', studentRoutes);
router.use('/subjects', subjectRoutes);
router.use('/topics', topicRoutes);
router.use('/resources', resourceRoutes);
router.use('/quizzes', quizRoutes);
router.use('/performance', performanceRoutes);
router.use('/progress', progressRoutes);
router.use('/recommendations', recommendationRoutes);
router.use('/sessions', sessionRoutes);
router.use('/admin/monitor', monitorRoutes);
router.use('/admin/live-tests', liveTestRoutes);
router.use('/admin/class-tests', adminClassTestRoutes);
router.use('/class-tests', studentClassTestRoutes);
router.use('/admin/announcements', announcementRoutes);
router.use('/notifications', notificationRoutes);
router.use('/admin', adminRoutes);
router.use('/steve', steveRoutes);
// Old name, kept so existing clients keep working.
router.use('/koji', steveRoutes);
if (SUBJECT_EVALUATION) router.use('/subject-evaluation', subjectEvaluationRoutes);
router.use('/assessments', assessmentRoutes);
router.use('/rewards', rewardRoutes);
router.use('/ml', mlRoutes);
router.use('/personalise', personaliseRoutes);

export default router;
