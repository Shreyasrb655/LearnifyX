import { useId, useState } from 'react';
import { Link } from 'react-router';
import { ChevronDown, Crown, Flame, Info, Medal, Play, Target, Users } from 'lucide-react';
import { useNoScore } from '../evaluation/evaluationGateContext';
import { topicVars } from '../scene/topicTheme';
import { useNextStep } from '../scene/approach/NextSteps';
import { stepLink } from '../scene/approach/nextStep';
import SteveCharacter from '../steve/SteveCharacter';
import { BeginnerNotice, EvaluationHero, LevelPill, NextVideo, XpRing } from './gameBits';
import SubjectPath, { SubjectSwitch, shortSubject, subjectPlan, useActiveSubject } from './SubjectPath';
import { knowledgeLabel, isAllStrong } from './useDashboardData';
import KnowledgeTip from '../knowledge/KnowledgeTip';
import KnowledgeUpdating from '../knowledge/KnowledgeUpdating';

// Dashboard, direction A "Learning path" (Phase 15), decluttered on dash-v2 (2026-12-09). Only:
//   a) greeting, today's lesson, video for you
//   b) the subject's path
//   c) "Up next": the next 3 topics, one short line each, the rest behind "See full roadmap"
//   d) one progress strip: XP ring, streak, active quest, badges link
// class-tests Part 1: the subject switch sits under the greeting, above everything (on phones it
// would otherwise land under the docked "Ask Steve" bar), and a), b) and c) all follow it. XP,
// streak and quests in d) are account-wide, so they stay the same on every tab.
// Phones and tablets: a, b, c, d in one column. From 1280 px: the path on the left, a + c + d on
// the right. Stats, knowledge by topic and recent tests are on the Progress report.

const UP_NEXT_SHOWN = 3;

export default function PathDashboard({ greeting, d, liveCard = null }) {
  const { list, active, pick } = useActiveSubject(d.subjects, d.next?.topic_id);
  const own = subjectPlan(d.upNext, active);
  const plan = { next: own.next && d.withLevel(own.next), upNext: own.upNext.map(d.withLevel) };
  const view = { ...d, next: d.loading ? null : plan.next, loading: d.loading };
  return (
    <div className="game-surface" data-dashboard="path" data-active-subject={active?.id ?? ''}>
      <div className="mb-8 space-y-5">
        <h1 className="text-2xl sm:text-3xl font-black text-text-main tracking-tight">{greeting}</h1>
        {d.gateNotice && (
          <p className="flex items-start gap-2 text-sm font-semibold text-text-main" role="status" data-testid="no-eval-notice">
            <Info className="h-5 w-5 mt-0.5 shrink-0 text-accent-ink" aria-hidden="true" /> {d.gateNotice}
          </p>
        )}
        {d.beginner && <BeginnerNotice />}
        <KnowledgeUpdating stale={d.stale} />
        {liveCard}
        <SubjectSwitch list={list} active={active} pick={pick} />
      </div>
      <div className="grid grid-cols-1 gap-10 xl:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] xl:grid-rows-[auto_1fr] xl:gap-x-12 xl:gap-y-6">
        {/* a) */}
        <div className="min-w-0 space-y-5 xl:col-start-2 xl:row-start-1">
          {!d.canLearn ? <EvaluationHero /> : (
            <div className="grid grid-cols-1 gap-5 2xl:grid-cols-2 2xl:items-start">
              <TodayLesson d={view} subject={active} />
              {view.next && <NextVideo key={view.next.topic_id} topicId={view.next.topic_id} topicName={view.next.name} compact />}
            </div>
          )}
        </div>

        {/* b) */}
        <div className="min-w-0 xl:col-start-1 xl:row-start-1 xl:row-span-2">
          <SubjectPath active={active} single={list.length === 1} nextTopicId={d.canLearn ? view.next?.topic_id : null} />
        </div>

        {/* c) + d) */}
        <div className="min-w-0 space-y-8 xl:space-y-6 xl:col-start-2 xl:row-start-2 xl:self-start">
          {d.canLearn && !d.loading && <UpNext key={active?.id} items={plan.upNext} />}
          {d.rewards && <ProgressStrip rewards={d.rewards} />}
        </div>
      </div>
    </div>
  );
}

function TodayLesson({ d, subject }) {
  const noScore = useNoScore();
  const step = useNextStep(d.next?.topic_id); // arrives later, and the card does not wait for it
  if (d.loading) {
    return (
      <section className="game-card p-6" aria-busy="true">
        <p className="text-sm font-bold text-text-muted" role="status">Steve is picking today's lesson…</p>
        <div className="mt-4 h-8 w-2/3 rounded-full bg-card-border motion-safe:animate-pulse" />
        <div className="mt-3 h-4 w-1/2 rounded-full bg-card-border/70 motion-safe:animate-pulse" />
      </section>
    );
  }
  const t = d.next;
  const go = step && /^(practise|learn)$/.test(step.next.kind) ? stepLink(step) : null;
  if (!t) {
    return (
      <section className="game-surface game-hero p-6">
        <p className="flex items-center gap-2 text-xl font-black"><Crown className="h-6 w-6" aria-hidden="true" />
          {isAllStrong(subject ? subject.topics : d.topics)
            ? (subject ? `Every ${shortSubject(subject.name)} topic is strong` : 'Every topic is strong')
            : d.topics.length === 0 ? 'No lessons for your semester yet' : 'Pick a topic to get started'}</p>
        <Link to={subject ? `/subjects/${subject.id}` : '/subjects'} className="game-btn game-btn-light mt-4">Practise {subject ? shortSubject(subject.name) : 'a subject'}</Link>
      </section>
    );
  }
  return (
    <section className="game-hero p-5" style={topicVars(t.topic_id)} aria-labelledby="today-a">
      <div className="relative flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-extrabold uppercase tracking-widest text-white">Today's lesson</p>
          <h2 id="today-a" className="mt-1 text-2xl font-black leading-tight">{t.name}</h2>
          <p className="mt-2 flex flex-wrap items-center gap-2 text-sm font-semibold text-white">
            {t.subject}
            <span className="rounded-full bg-black/25 px-2.5 py-0.5 text-xs font-extrabold text-white tabular-nums">{knowledgeLabel(t.knowledge, t.level, noScore(t.topic_id))}</span>
            <KnowledgeTip light />
          </p>
        </div>
        <SteveCharacter mood="happy" size={64} className="hidden shrink-0 min-[420px]:block" />
      </div>
      <div className="relative mt-3 flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
        <div className="min-w-0 space-y-2">
          {t.short && (
            <p className="flex items-start gap-2 text-sm text-white" title={t.reason}>
              <Users className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> <span>{t.short}</span>
            </p>
          )}
          {go && (
            <p className="flex items-start gap-2 text-sm font-semibold text-white" data-testid="today-next" data-idea={step.next.idea}>
              <Target className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> <span>Next in this topic: {step.next.title}</span>
            </p>
          )}
        </div>
        <Link to={go?.to ?? `/topics/${t.topic_id}`} className="game-btn game-btn-light w-full shrink-0 xl:ml-auto xl:w-auto">
          <Play className="h-5 w-5" fill="currentColor" aria-hidden="true" /> Start lesson
        </Link>
      </div>
    </section>
  );
}

/** c) The next roadmap topics after today's lesson: 3 shown, the rest behind "See full roadmap". */
export function UpNext({ items }) {
  const [all, setAll] = useState(false);
  if (!items.length) return null;
  const shown = all ? items : items.slice(0, UP_NEXT_SHOWN);
  return (
    <section aria-labelledby="up-next">
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <h2 id="up-next" className="text-lg font-extrabold text-text-main">Up next</h2>
        {items.length > UP_NEXT_SHOWN && (
          <button type="button" onClick={() => setAll((v) => !v)} aria-expanded={all} aria-controls="up-next-list"
            className="min-h-11 text-sm font-bold text-accent-ink hover:underline underline-offset-4">
            {all ? 'Show less' : `See full roadmap (${items.length - UP_NEXT_SHOWN} more)`}
          </button>
        )}
      </div>
      <ol id="up-next-list" className="divide-y divide-card-border/70" aria-label="Next topics">
        {shown.map((t, i) => <UpNextRow key={t.topic_id} t={t} n={i + 2} />)}
      </ol>
    </section>
  );
}

function UpNextRow({ t, n }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <li className="group flex items-start gap-3 py-2.5" style={topicVars(t.topic_id)}>
      <span className="game-grad mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-xl text-sm font-black tabular-nums" aria-hidden="true">{n}</span>
      <div className="min-w-0 flex-1">
        <Link to={`/topics/${t.topic_id}`} className="font-bold text-text-main hover:underline underline-offset-4">{t.name}</Link>
        <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-controls={id}
          className="mt-0.5 flex min-h-6 items-center gap-1 text-left text-xs text-text-muted hover:text-text-main">
          <span>{t.short}</span>
          <ChevronDown className={`h-3.5 w-3.5 shrink-0 transition-transform motion-reduce:transition-none ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
          <span className="sr-only">{open ? 'Hide why' : 'Why this topic'}</span>
        </button>
        <div id={id} className={`${open ? 'block' : 'hidden group-hover:block'} mt-1.5 space-y-1.5`}>
          <p className="text-xs text-text-muted">{t.subject} · {t.reason}</p>
          <LevelPill level={t.level} knowledge={t.knowledge} topicId={t.topic_id} />
        </div>
      </div>
    </li>
  );
}

/** d) One compact strip: XP ring, streak, the active quest, a badges link. */
export function ProgressStrip({ rewards }) {
  const streak = rewards.current_streak;
  const quest = rewards.quests?.find((q) => !q.completed);
  const earned = rewards.badges.filter((b) => b.earned).length;
  return (
    <section className="@container game-card p-4" aria-label="Your progress">
      <div className="grid grid-cols-1 gap-4 @md:grid-cols-[auto_auto_minmax(0,1fr)] @md:items-center @md:gap-6">
        <XpRing rewards={rewards} size={56} />
        <p className="flex items-center gap-2" title={`Best streak ${rewards.longest_streak} days`}>
          <Flame className={`h-7 w-7 shrink-0 ${streak > 0 ? 'fill-orange-400 text-orange-400' : 'text-text-muted'}`} aria-hidden="true" />
          <span>
            <span className="block font-extrabold text-text-main tabular-nums">{streak > 0 ? `${streak}-day streak` : 'No streak yet'}</span>
            <span className="block text-xs text-text-muted">Best {rewards.longest_streak}</span>
          </span>
        </p>
        <div className="min-w-0">
          {quest ? (
            <>
            <p className="flex items-baseline justify-between gap-2 text-sm">
              <span className="min-w-0 truncate font-bold text-text-main" title={quest.description}>{quest.name}</span>
              <span className="shrink-0 text-xs font-extrabold text-pub-blue-bright tabular-nums">+{quest.xp} XP</span>
            </p>
            <div className="mt-1.5 flex items-center gap-2">
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-app-bg" role="progressbar" aria-valuemin={0} aria-valuemax={quest.target}
                aria-valuenow={Math.min(quest.progress, quest.target)} aria-label={quest.name}>
                <div className="game-grad-bright h-full rounded-full" style={{ width: `${Math.min(100, Math.round((100 * quest.progress) / quest.target))}%` }} />
              </div>
              <span className="shrink-0 text-xs font-bold text-text-muted tabular-nums">{Math.min(quest.progress, quest.target)}/{quest.target}</span>
            </div>
            </>
          ) : <p className="text-sm text-text-muted">All quests done</p>}
          <Link to="/profile" className="mt-1 inline-flex min-h-6 items-center gap-1.5 text-xs font-bold text-accent-ink hover:underline underline-offset-4">
            <Medal className="h-4 w-4" aria-hidden="true" /> {earned}/{rewards.badges.length} badges
          </Link>
        </div>
      </div>
    </section>
  );
}
