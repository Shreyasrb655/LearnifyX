import React, { lazy, Suspense, useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router';

// Layouts
import PublicLayout from '../layouts/PublicLayout.jsx';
import StudentLayout from '../layouts/StudentLayout.jsx';
import AdminLayout from '../layouts/AdminLayout.jsx';

// Guards
import ProtectedRoute from './ProtectedRoute.jsx';
import RoleRoute from './RoleRoute.jsx';

// Public Pages
import LandingPage from '../pages/public/LandingPage.jsx';
import LoginPage from '../pages/public/LoginPage.jsx';
import RegisterPage from '../pages/public/RegisterPage.jsx';
import ForgotPasswordPage from '../pages/public/ForgotPasswordPage.jsx';
import ResetPasswordPage from '../pages/public/ResetPasswordPage.jsx';


// Student Pages
import DashboardPage from '../pages/student/DashboardPage.jsx';
import SubjectsPage from '../pages/student/SubjectsPage.jsx';
import SubjectDetailPage from '../pages/student/SubjectDetailPage.jsx';
import TopicLearnPage from '../pages/student/TopicLearnPage.jsx';
import ResourceViewerPage from '../pages/student/ResourceViewerPage.jsx';
import QuizPage from '../pages/student/QuizPage.jsx';
import QuizResultPage from '../pages/student/QuizResultPage.jsx';
import ProgressPage from '../pages/student/ProgressPage.jsx';
import ProfilePage from '../pages/student/ProfilePage.jsx';
import SettingsPage from '../pages/student/SettingsPage.jsx';
import AssessmentPage from '../pages/student/AssessmentPage.jsx';
import ClassTestPage from '../pages/student/ClassTestPage.jsx';
import { STORY_LESSONS } from '../story/flag.js';
import { NEW_DESIGN } from '../newdesign/flag.js';
import { RequireEvaluation } from '../components/evaluation/EvaluationGate.jsx';
import { useEvaluationGate } from '../components/evaluation/evaluationGateContext';

import AdminDashboardPage from '../pages/admin/AdminDashboardPage.jsx';
import AdminSubjectsPage from '../pages/admin/AdminSubjectsPage.jsx';
import AdminTopicsPage from '../pages/admin/AdminTopicsPage.jsx';
import AdminResourcesPage from '../pages/admin/AdminResourcesPage.jsx';
import AdminQuizzesPage from '../pages/admin/AdminQuizzesPage.jsx';
import AdminQuestionsPage from '../pages/admin/AdminQuestionsPage.jsx';
import AdminStudentsPage from '../pages/admin/AdminStudentsPage.jsx';
import AdminVideosPage from '../pages/admin/AdminVideosPage.jsx';
import AdminProfilePage from '../pages/admin/AdminProfilePage.jsx';
import LiveTestsPage from '../pages/admin/LiveTestsPage.jsx';
import ClassTestsPage from '../pages/admin/ClassTestsPage.jsx';
import ClassTestResultsPage from '../pages/admin/ClassTestResultsPage.jsx';
import AnnouncementsPage from '../pages/admin/AnnouncementsPage.jsx';
import MonitorLayout from '../pages/admin/monitor/MonitorLayout.jsx';
import MonitorOverviewPage from '../pages/admin/monitor/OverviewPage.jsx';
import MonitorStudentsPage from '../pages/admin/monitor/StudentsPage.jsx';
import MonitorStudentDetailPage from '../pages/admin/monitor/StudentDetailPage.jsx';
import MonitorModelsPage from '../pages/admin/monitor/ModelsPage.jsx';

// Story lessons (demo of 4 January): loaded only when the switch is on and a lesson is opened.
const NewHome = NEW_DESIGN ? lazy(() => import('../newdesign/Home.jsx')) : null;
const SubjectEvaluationPage = lazy(() => import('../evaluation/SubjectEvaluationPage.jsx'));
const StoryPage = STORY_LESSONS ? lazy(() => import('../story/StoryPage.jsx')) : null;

const NotFound = () => (
  <div className="min-h-screen flex flex-col items-center justify-center p-4 text-center bg-slate-50 dark:bg-slate-900">
    <h1 className="text-4xl font-extrabold text-slate-900 dark:text-white mb-2">404</h1>
    <p className="text-slate-600 dark:text-slate-400 mb-6">Oops! The page you are looking for does not exist.</p>
    <Navigate to="/" replace />
  </div>
);

/**
 * The new evaluation (one test per subject) when the server says it is on for this student, the present one when the server says it is
 * not. No answer from the server is neither: then the student can try again.
 */
const EvaluationPage = () => {
  const { status, loading, refresh } = useEvaluationGate();
  const [trying, setTrying] = useState(false);
  if (loading) return <p role="status" className="py-16 text-center">Loading…</p>;
  if (!status) {
    return (
      <section className="mx-auto max-w-lg py-16 text-center" role="alert" data-testid="evaluation-unknown">
        <h1 className="text-2xl font-black text-text-main">Your evaluation could not be loaded</h1>
        <p className="mt-2 text-text-muted">The server did not answer. Nothing is lost. Check your connection and try again.</p>
        <button type="button" disabled={trying} onClick={async () => { setTrying(true); await refresh(); setTrying(false); }} className="mt-5 min-h-11 rounded-xl bg-btn-primary px-6 font-bold text-btn-primary-text disabled:opacity-60">{trying ? 'Trying…' : 'Try again'}</button>
      </section>
    );
  }
  return status.subject_tests ? <Suspense fallback={<p role="status" className="py-16 text-center">Loading…</p>}><SubjectEvaluationPage /></Suspense> : <AssessmentPage kind="evaluation" />;
};

const AppRouter = () => {
  return (
    <BrowserRouter>
      <Routes>
        {/* Public Routes */}
        <Route element={<PublicLayout />}>
          <Route path="/" element={NewHome ? <Suspense fallback={<div className="min-h-screen" />}><NewHome /></Suspense> : <LandingPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
        </Route>
        
        {/* Ecosystem Demo Route (No Layout) */}


        {/* Protected Student Routes */}
        <Route element={<ProtectedRoute />}>
          <Route element={<RoleRoute requiredRole="STUDENT" />}>
            {StoryPage && <Route path="/story/:lessonId" element={<Suspense fallback={<p role="status">Loading the lesson…</p>}><StoryPage /></Suspense>} />}
            <Route element={<StudentLayout />}>
              {/* eval-gate: learning pages need the onboarding evaluation first */}
              <Route element={<RequireEvaluation />}>
                <Route path="/dashboard" element={<DashboardPage />} />
                <Route path="/subjects" element={<SubjectsPage />} />
                <Route path="/subjects/:subjectId" element={<SubjectDetailPage />} />
                <Route path="/topics/:topicId" element={<TopicLearnPage />} />
                <Route path="/resources/:resourceId" element={<ResourceViewerPage />} />
                <Route path="/quizzes/:id" element={<QuizPage />} />
                <Route path="/quizzes/attempts/:id" element={<QuizResultPage />} />
                <Route path="/assessments/topic/:topicId" element={<AssessmentPage key="topic" kind="topic" />} />
                <Route path="/progress" element={<ProgressPage />} />
                {/* class-tests: the evaluation gate applies here too */}
                <Route path="/class-tests/:id" element={<ClassTestPage />} />
              </Route>
              {/* Open before the evaluation: the evaluation itself, Profile, Settings */}
              <Route path="/assessments/evaluation" element={<EvaluationPage />} />
              <Route path="/profile" element={<ProfilePage />} />
              <Route path="/settings" element={<SettingsPage />} />
            </Route>
          </Route>
        </Route>

        {/* Protected Admin Routes */}
        <Route element={<ProtectedRoute />}>
          <Route element={<RoleRoute requiredRole="ADMIN" />}>
            <Route path="/admin" element={<AdminLayout />}>
              <Route index element={<Navigate to="/admin/dashboard" replace />} />
              <Route path="dashboard" element={<AdminDashboardPage />} />
              <Route path="subjects" element={<AdminSubjectsPage />} />
              <Route path="topics" element={<AdminTopicsPage />} />
              <Route path="resources" element={<AdminResourcesPage />} />
              <Route path="quizzes" element={<AdminQuizzesPage />} />
              <Route path="questions" element={<AdminQuestionsPage />} />
              <Route path="students" element={<AdminStudentsPage />} />
              <Route path="videos" element={<AdminVideosPage />} />
              <Route path="profile" element={<AdminProfilePage />} />
              <Route path="live-tests" element={<LiveTestsPage />} />
              <Route path="class-tests" element={<ClassTestsPage />} />
              <Route path="class-tests/:id" element={<ClassTestResultsPage />} />
              <Route path="announcements" element={<AnnouncementsPage />} />
              <Route path="monitor" element={<MonitorLayout />}>
                <Route index element={<MonitorOverviewPage />} />
                <Route path="students" element={<MonitorStudentsPage />} />
                <Route path="students/:studentId" element={<MonitorStudentDetailPage />} />
                <Route path="models" element={<MonitorModelsPage />} />
              </Route>
            </Route>
          </Route>
        </Route>

        {/* Fallback */}
        <Route path="*" element={<NotFound />} />
      </Routes>
    </BrowserRouter>
  );
};

export default AppRouter;
