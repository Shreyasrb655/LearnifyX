import { useCallback, useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { AlertCircle, ArrowRight, BookOpen, Lightbulb, ListChecks, RotateCw } from 'lucide-react';
import { topicService } from '../../services/topicService';
import Markdown from '../../components/common/Markdown';
import SteveChatPanel from '../../components/steve/SteveChatPanel';
import { useSteve, useSteveTopic } from '../../components/steve/steveContext';
import LessonWidget from '../../components/lessonWidgets/LessonWidget';
import { MasteryBadge } from '../../components/assessment/MasteryBadge';
import LessonFlow from '../../components/lessonFlow/LessonFlow';
import PersonalisedScene from '../../components/scene/approach/PersonalisedScene';
import { usableChapters } from '../../components/scene/engine/usableChapters';
import TopicDetailPage from './TopicDetailPage';
import VideosForYou from '../../components/videos/VideosForYou';

const fmtScore = (n) => (n == null ? '-' : `${Math.round(Number(n) * 10) / 10}%`);

/**
 * /topics/:topicId - the AI-led learning page: the published lesson, Steve chat grounded in it,
 * the learner's mastery badge, and the way into the topic test.
 * Topics without a published lesson fall back to the legacy resources/quizzes page.
 * Which lesson view opens: the scene lesson (lesson.scene) by default, else the step-by-step cards
 * (lesson.steps), else the classic page. ?view=steps forces the cards, ?view=classic the classic page.
 */
export default function TopicLearnPage() {
  const { topicId } = useParams();
  const [searchParams] = useSearchParams();
  // Keyed by topic + retry count, so navigating or retrying shows the loading state without
  // resetting state inside the effect.
  const requestKey = `${topicId}`;
  const [retries, setRetries] = useState(0);
  const [result, setResult] = useState({ key: null, status: 'loading', data: null }); // status: ready | no-lesson | error

  useEffect(() => {
    let cancelled = false;
    const key = `${requestKey}:${retries}`;
    topicService.getLesson(topicId)
      .then((res) => !cancelled && setResult({ key, status: 'ready', data: res.data }))
      .catch((err) => !cancelled && setResult({ key, status: err.response?.status === 404 ? 'no-lesson' : 'error', data: null }));
    return () => {
      cancelled = true;
    };
  }, [topicId, requestKey, retries]);

  const current = result.key === `${requestKey}:${retries}`;
  const status = current ? result.status : 'loading';
  const data = current ? result.data : null;
  const load = useCallback(() => setRetries((n) => n + 1), []);
  // Ground the floating Steve's chat in this lesson while it's open.
  const openTopic = status === 'ready' ? data.topic : null;
  useSteveTopic(openTopic);
  // Steve opens each lesson with a line about this topic.
  const openLesson = useSteve()?.openLesson;
  const openTopicId = openTopic?.id;
  const openTopicName = openTopic?.name;
  const viewParam = searchParams.get('view');
  const sceneOpens = status === 'ready' && usableChapters(data.lesson?.scene).length > 0 && viewParam !== 'steps' && viewParam !== 'classic';
  // The scene lesson and the step flow have Steve speak per mission/step, so the opener only seeds the chat there.
  const flowOpens = sceneOpens || (status === 'ready' && data.lesson?.steps?.length > 0 && viewParam !== 'classic');
  useEffect(() => {
    if (openTopicId) openLesson?.({ id: openTopicId, name: openTopicName, bubble: !flowOpens });
  }, [openLesson, openTopicId, openTopicName, flowOpens]);

  if (status === 'no-lesson') return <TopicDetailPage />;

  if (status === 'loading') {
    return (
      <div className="max-w-6xl mx-auto grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-4">
          <div className="h-24 bg-card-bg rounded-2xl animate-pulse" />
          <div className="h-72 bg-card-bg rounded-2xl animate-pulse" />
        </div>
        <div className="h-96 bg-card-bg rounded-2xl animate-pulse" />
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="max-w-xl mx-auto mt-16 text-center bg-card-bg border border-card-border rounded-2xl p-8">
        <AlertCircle className="h-10 w-10 text-red-400 mx-auto mb-3" />
        <p className="text-text-main font-medium">Couldn't load this lesson.</p>
        <button type="button" onClick={load} className="mt-4 inline-flex items-center gap-2 px-5 py-2 rounded-full bg-sage-accent text-btn-primary-text font-medium">
          <RotateCw className="h-4 w-4" /> Retry
        </button>
      </div>
    );
  }

  const { topic, lesson, mastery, test } = data;
  const isDraft = lesson.source === 'ai_generated';

  if (sceneOpens) {
    // Phase 11: the approach (worked examples, discovery, problem first, story, recap and drill) is
    // picked per student; topics without approach content run discovery, the scene as before.
    return (
      <>
        <PersonalisedScene key={topic.id} topic={topic} lesson={lesson} mastery={mastery} test={test} />
        {/* Phase 12; below 1024px the scene's Steve dock is fixed to the bottom, so leave room under the last card */}
        <VideosForYou key={`v${topic.id}`} topicId={topic.id} steve className="max-w-6xl mx-auto mt-6 mb-60 lg:mb-0" />
      </>
    );
  }

  // Lessons with flow steps open step by step; ?view=classic (and lessons without steps) keep the full page.
  if (lesson.steps?.length > 0 && viewParam !== 'classic') {
    return (
      <>
        <LessonFlow key={topic.id} topic={topic} lesson={lesson} mastery={mastery} test={test} />
        <VideosForYou key={`v${topic.id}`} topicId={topic.id} steve className="max-w-6xl mx-auto mt-6" />
      </>
    );
  }

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* Header */}
      <div className="bg-card-bg border border-card-border rounded-2xl p-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <p className="text-sm text-text-muted">{topic.subject_name}</p>
          <h1 className="text-2xl font-bold text-text-main">{topic.name}</h1>
          <div className="flex flex-wrap items-center gap-2 mt-2">
            <MasteryBadge state={mastery.state} score={mastery.mastery_score} />
            {mastery.state !== 'unassessed' && mastery.best_topic_test_score != null && (
              <span className="text-xs text-text-muted">
                Best topic test {fmtScore(mastery.best_topic_test_score)}
              </span>
            )}
            {isDraft && (
              <span className="inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold bg-yellow-500/15 text-yellow-400" title="Generated content awaiting review">
                Draft · under review
              </span>
            )}
          </div>
        </div>
        {test.question_count + (test.visual_question_count ?? 0) > 0 && (
          <Link to={`/assessments/topic/${topic.id}`}
            className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full bg-sage-accent text-btn-primary-text font-semibold hover:bg-sage-accent/90 shrink-0">
            <ListChecks className="h-5 w-5" /> Take the topic test <ArrowRight className="h-4 w-4" />
          </Link>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-3 items-start">
        {/* Lesson */}
        <article className="lg:col-span-2 space-y-6">
          <section className="bg-card-bg border border-card-border rounded-2xl p-6">
            <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-accent-ink mb-2">
              <BookOpen className="h-4 w-4" /> Lesson
            </p>
            <h2 className="text-xl font-semibold text-text-main mb-3">{lesson.title}</h2>
            {lesson.summary && <Markdown className="text-text-muted">{lesson.summary}</Markdown>}
          </section>

          <LessonWidget subject={topic.subject_name} topic={topic} />

          {lesson.body_md && (
            <section className="bg-card-bg border border-card-border rounded-2xl p-6 text-text-main">
              <Markdown>{lesson.body_md}</Markdown>
            </section>
          )}

          {lesson.sections.map((s, i) => (
            <section key={i} className="bg-card-bg border border-card-border rounded-2xl p-6">
              <h3 className="text-lg font-semibold text-text-main mb-3">{s.heading}</h3>
              <Markdown className="text-text-main/90">{s.body_md}</Markdown>
            </section>
          ))}

          {lesson.worked_examples.length > 0 && (
            <section className="space-y-4">
              <h3 className="text-lg font-semibold text-text-main">Worked example{lesson.worked_examples.length > 1 ? 's' : ''}</h3>
              {lesson.worked_examples.map((w, i) => (
                <div key={i} className="bg-card-bg border border-card-border rounded-2xl overflow-hidden">
                  <div className="px-6 py-4 border-b border-card-border">
                    <p className="font-semibold text-text-main mb-1">{w.title}</p>
                    <p className="text-xs font-semibold uppercase tracking-wide text-text-muted mb-1">Problem</p>
                    <Markdown className="text-text-main/90">{w.problem}</Markdown>
                  </div>
                  <div className="px-6 py-4 bg-sage-accent/5">
                    <p className="text-xs font-semibold uppercase tracking-wide text-accent-ink mb-1">Solution</p>
                    <Markdown className="text-text-main/90">{w.solution_md}</Markdown>
                  </div>
                </div>
              ))}
            </section>
          )}

          {lesson.key_points.length > 0 && (
            <section className="bg-card-bg border border-sage-accent/30 rounded-2xl p-6">
              <h3 className="flex items-center gap-2 text-lg font-semibold text-text-main mb-3">
                <Lightbulb className="h-5 w-5 text-accent-ink" /> Key points
              </h3>
              <ul className="space-y-2">
                {lesson.key_points.map((k, i) => (
                  <li key={i} className="flex gap-3 text-text-main/90">
                    <span className="mt-2 h-1.5 w-1.5 rounded-full bg-sage-accent shrink-0" />
                    <Markdown>{k}</Markdown>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <VideosForYou topicId={topic.id} steve />

          {test.question_count + (test.visual_question_count ?? 0) > 0 && (
            <div className="bg-card-bg border border-card-border rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="font-semibold text-text-main">Ready to check your understanding?</p>
                <p className="text-sm text-text-muted">A 5-question test updates your mastery for this topic.</p>
              </div>
              <Link to={`/assessments/topic/${topic.id}`}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-sage-accent text-btn-primary-text font-medium hover:bg-sage-accent/90">
                Take the topic test <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          )}
        </article>

        {/* Steve */}
        <aside className="lg:sticky lg:top-4">
          <SteveChatPanel key={topic.id} topicId={topic.id} topicName={topic.name} />
        </aside>
      </div>
    </div>
  );
}
