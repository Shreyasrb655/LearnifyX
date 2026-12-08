import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { BookOpen, Check, Crown, Info, Map, Medal, Play, Users } from 'lucide-react';
import { TopicIcon } from './topicIcons';
import { topicVars } from '../scene/topicTheme';
import SteveCharacter from '../steve/SteveCharacter';
import { EvaluationHero, LevelPill, NextVideo, QuestList, Ring, StatChips, StreakCard, UpNextList, XpRing } from './gameBits';
import { knowledgeLabel } from './useDashboardData';

// Phase 15 Part 2, direction A "Learning path" (chosen 2026-12-08): the student's topics as a
// winding path of nodes (one unit per subject) with today's lesson on top. From 1280 px the path
// is a narrow left column and everything else (XP, streak, video, roadmap, quests, badges, stats)
// fills the right; below that it is one column: lesson, video, path, the rest, stats.

// Zigzag offsets, in steps of the path's width: 0, right, 0, left, ...
const ZIG = [0, 1, 0, -1];
const WIDE = '(min-width: 1280px)';

function useWide() {
  const [wide, setWide] = useState(() => window.matchMedia(WIDE).matches);
  useEffect(() => {
    const mq = window.matchMedia(WIDE);
    const on = () => setWide(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return wide;
}

export default function PathDashboard({ greeting, d, stats }) {
  const wide = useWide();
  const video = d.evalDone && d.next ? <NextVideo topicId={d.next.topic_id} topicName={d.next.name} /> : null;

  const side = (
    <>
      {d.rewards && (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,16rem),1fr))] gap-4">
          <div className="game-card p-4">
            <XpRing rewards={d.rewards} />
            <div className="mt-3 h-3 overflow-hidden rounded-full bg-app-bg" aria-hidden="true">
              <div className="game-grad-bright h-full rounded-full" style={{ width: `${d.rewards.level.progress_pct}%` }} />
            </div>
          </div>
          <StreakCard rewards={d.rewards} />
        </div>
      )}
      {wide && video}
      {d.evalDone && d.upNext.length > 1 && (
        <section className="game-card p-4" aria-labelledby="roadmap-a">
          <h2 id="roadmap-a" className="flex items-center gap-2 text-lg font-extrabold text-text-main">
            <Map className="h-5 w-5 text-accent-ink" aria-hidden="true" /> Your roadmap
          </h2>
          <p className="mb-3 mt-1 text-sm text-text-muted">
            {d.neighbours
              ? `After today's lesson, ranked by what the ${d.neighbours} learners most like you improved in next.`
              : "After today's lesson, your weakest topics first."}
          </p>
          <UpNextList items={d.upNext} reasons />
          <p className="mt-3 text-xs text-text-muted">Finish a topic test and your path is re-ranked.</p>
        </section>
      )}
      {d.rewards && (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,16rem),1fr))] gap-4 items-start">
          {d.rewards.quests?.length > 0 && (
            <section className="game-card p-4" aria-labelledby="quests-a">
              <h2 id="quests-a" className="mb-3 text-lg font-extrabold text-text-main">Quests</h2>
              <QuestList rewards={d.rewards} />
            </section>
          )}
          <Link to="/profile" className="game-card flex items-center gap-3 p-4 hover:border-pub-blue/60 transition-colors">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-yellow-300 to-orange-500">
              <Medal className="h-6 w-6 text-white" aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <span className="block text-lg font-black text-text-main tabular-nums">
                {d.rewards.badges.filter((b) => b.earned).length}/{d.rewards.badges.length} badges
              </span>
              <span className="block text-xs text-text-muted">See them all on your profile</span>
            </span>
          </Link>
        </div>
      )}
    </>
  );

  return (
    <div className="game-surface space-y-6" data-dashboard="path">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl sm:text-3xl font-black text-text-main tracking-tight">{greeting}</h1>
        <StatChips rewards={d.rewards} />
      </header>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,23rem)_minmax(0,1fr)] xl:items-start">
        <div className="min-w-0 space-y-6">
          {d.gateNotice && (
            <p className="game-card flex items-start gap-2 p-4 text-sm font-semibold text-text-main" role="status" data-testid="no-eval-notice">
              <Info className="h-5 w-5 mt-0.5 shrink-0 text-accent-ink" aria-hidden="true" /> {d.gateNotice}
            </p>
          )}
          {!d.evalDone ? <EvaluationHero /> : <TodayLesson d={d} />}
          {!wide && video}
          {d.subjects.map((s, i) => <Unit key={s.id} unit={s} index={i} nextId={d.evalDone ? d.next?.topic_id : null} />)}
        </div>
        <div className="min-w-0 space-y-6">
          {side}
          {wide && stats}
        </div>
      </div>
      {!wide && stats}
    </div>
  );
}

function TodayLesson({ d }) {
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
  if (!t) {
    return (
      <section className="game-surface game-hero p-6">
        <p className="flex items-center gap-2 text-xl font-black"><Crown className="h-6 w-6" aria-hidden="true" /> Every topic is strong</p>
        <Link to="/subjects" className="game-btn game-btn-light mt-4">Practise a subject</Link>
      </section>
    );
  }
  return (
    <section className="game-hero p-5 sm:p-6" style={topicVars(t.topic_id)} aria-labelledby="today-a">
      <div className="relative flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-extrabold uppercase tracking-widest text-white">Today's lesson</p>
          <h2 id="today-a" className="mt-1 text-2xl font-black leading-tight">{t.name}</h2>
        </div>
        <SteveCharacter mood="happy" size={72} className="hidden shrink-0 min-[420px]:block" />
      </div>
      <p className="relative mt-2 flex flex-wrap items-center gap-2 text-sm font-semibold text-white">
        {t.subject}
        <span className="rounded-full bg-black/25 px-2.5 py-0.5 text-xs font-extrabold text-white tabular-nums">{knowledgeLabel(t.knowledge, t.level)}</span>
      </p>
      {t.reason && (
        <p className="relative mt-3 flex items-start gap-2 text-sm text-white">
          <Users className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> <span>{t.reason}</span>
        </p>
      )}
      <Link to={`/topics/${t.topic_id}`} className="game-btn game-btn-light relative mt-5 w-full">
        <Play className="h-5 w-5" fill="currentColor" aria-hidden="true" /> Start lesson
      </Link>
    </section>
  );
}

function Unit({ unit, index, nextId }) {
  const head = unit.topics[0]?.topic_id;
  return (
    <section aria-labelledby={`unit-${unit.id}`} className="space-y-6">
      <div className="game-hero flex items-center gap-4 p-4" style={topicVars(head)}>
        <div className="relative min-w-0 flex-1">
          <p className="text-xs font-extrabold uppercase tracking-widest text-white">Unit {index + 1}</p>
          <h2 id={`unit-${unit.id}`} className="text-lg font-black leading-tight">{unit.name}</h2>
          <p className="mt-1 text-xs font-semibold text-white">
            {unit.practised}/{unit.topics.length} topics started · {unit.strong} strong
            {unit.avg != null && <> · knowledge {unit.avg} avg</>}
          </p>
        </div>
        <Link to={`/subjects/${unit.id}`} className="game-btn game-btn-light relative shrink-0 !px-3 !py-2 text-sm" aria-label={`Open ${unit.name}`}>
          <BookOpen className="h-4 w-4" aria-hidden="true" /> <span className="hidden min-[400px]:inline">Topics</span>
        </Link>
      </div>

      <ol className="@container space-y-7 py-2" aria-label={`${unit.name} path`}>
        {unit.topics.map((t, i) => <PathNode key={t.topic_id} t={t} offset={ZIG[i % ZIG.length]} current={t.topic_id === nextId} />)}
      </ol>
    </section>
  );
}

function PathNode({ t, offset, current }) {
  const strong = t.level === 'strong';
  const fresh = t.knowledge == null;
  const size = current ? 84 : 72;
  return (
    <li className="flex flex-col items-center" style={{ ...topicVars(t.topic_id), transform: `translateX(calc(${offset} * min(18cqw, 5rem)))` }}>
      {current && <span className="path-tag mb-3 px-3 py-1 text-xs uppercase tracking-wider">Start</span>}
      <Link to={`/topics/${t.topic_id}`} className="group flex flex-col items-center rounded-full" aria-label={`${t.name}: ${knowledgeLabel(t.knowledge, t.level)}${current ? ', start here' : ''}`}>
        <Ring value={fresh ? 0 : t.knowledge} size={size + 16} stroke={6}>
          <span className={`path-node ${current ? 'game-glow' : ''} ${fresh ? 'bg-card-border' : 'game-grad'}`} style={{ width: size, height: size }}>
            {strong ? <Check className="h-9 w-9 text-white" strokeWidth={3} aria-hidden="true" />
              : current ? <Play className="h-9 w-9 translate-x-0.5 text-white" fill="currentColor" aria-hidden="true" />
                : <TopicIcon topicId={t.topic_id} className={`h-8 w-8 ${fresh ? 'text-text-muted' : 'text-white'}`} aria-hidden="true" />}
          </span>
        </Ring>
      </Link>
      <p className="mt-2 max-w-[min(13rem,64cqw)] text-center text-sm font-bold leading-snug text-text-main">{t.name}</p>
      <p className="mt-1"><LevelPill level={t.level} knowledge={t.knowledge} /></p>
    </li>
  );
}
