import { Link } from 'react-router';
import { ArrowRight, Crown, Play, Trophy, Users } from 'lucide-react';
import { topicVars } from '../scene/topicTheme';
import SteveCharacter from '../steve/SteveCharacter';
import { fmtKnowledge } from '../knowledge/knowledgeUtils';
import { BadgeStrip, EvaluationHero, NextVideo, QuestList, Ring, StatChips, UpNextList, XpRing } from './gameBits';
import { levelStyle } from './useDashboardData';

// Phase 15 Part 2, direction B "Today" feed: one big next-lesson card on its topic gradient, then
// a progress ring per subject, the recommended video, what comes next, and an achievements strip.

const today = () => new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

export default function TodayDashboard({ greeting, d }) {
  return (
    <div className="game-surface space-y-6 sm:space-y-8" data-dashboard="today">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-bold text-text-muted">{today()}</p>
          <h1 className="text-2xl sm:text-3xl font-black text-text-main tracking-tight">{greeting}</h1>
        </div>
        <StatChips rewards={d.rewards} />
      </header>

      {!d.evalDone ? <EvaluationHero /> : <NextHero d={d} />}

      <section aria-labelledby="subjects-b">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 id="subjects-b" className="text-xl font-black text-text-main">Your subjects</h2>
          <Link to="/subjects" className="text-sm font-bold text-accent-ink hover:underline underline-offset-4">All subjects</Link>
        </div>
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {d.subjects.map((s) => (
            <li key={s.id} style={topicVars(s.topics[0]?.topic_id)}>
              <Link to={`/subjects/${s.id}`} className="game-card flex items-center gap-4 p-4 hover:border-pub-blue/60 transition-colors">
                <Ring value={s.avg ?? 0} size={72} stroke={8} label={s.avg == null ? 'Not practised yet' : `Average mastery ${s.avg}%`}>
                  <span className="text-lg font-black text-text-main tabular-nums">{s.avg == null ? '–' : `${s.avg}%`}</span>
                </Ring>
                <span className="min-w-0 flex-1">
                  <span className="block font-extrabold leading-snug text-text-main">{s.name}</span>
                  <span className="mt-1 block text-xs text-text-muted">
                    {s.practised}/{s.topics.length} topics practised · {s.strong} strong
                  </span>
                  <span className="mt-2 flex gap-1" aria-hidden="true">
                    {s.topics.map((t) => (
                      <span key={t.topic_id} className={`h-2 flex-1 rounded-full ${t.state === 'unassessed' ? 'bg-card-border' : levelStyle(t.state).bar}`} />
                    ))}
                  </span>
                </span>
                <ArrowRight className="h-5 w-5 shrink-0 text-text-muted" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {d.evalDone && d.next && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:items-start">
          <NextVideo topicId={d.next.topic_id} topicName={d.next.name} />
          {d.upNext.length > 1 && (
            <section className="game-card p-4" aria-labelledby="keep-going">
              <h2 id="keep-going" className="mb-3 text-lg font-extrabold text-text-main">Then keep going</h2>
              <UpNextList items={d.upNext.slice(0, 5)} />
            </section>
          )}
        </div>
      )}

      {d.rewards && (
        <section className="game-card p-4 sm:p-6" aria-labelledby="achievements">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
            <div className="min-w-0">
              <div className="mb-4 flex items-center justify-between gap-3">
                <h2 id="achievements" className="flex items-center gap-2 text-xl font-black text-text-main">
                  <Trophy className="h-5 w-5 text-yellow-400" aria-hidden="true" /> Achievements
                </h2>
                <Link to="/profile" className="text-sm font-bold text-accent-ink hover:underline underline-offset-4">
                  {d.rewards.badges.filter((b) => b.earned).length}/{d.rewards.badges.length} badges
                </Link>
              </div>
              <BadgeStrip rewards={d.rewards} />
            </div>
            <div className="space-y-4 lg:border-l-2 lg:border-card-border lg:pl-6">
              <XpRing rewards={d.rewards} />
              <QuestList rewards={d.rewards} max={2} />
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

function NextHero({ d }) {
  if (d.loading) {
    return (
      <section className="game-card p-8" aria-busy="true">
        <p className="text-sm font-bold text-text-muted" role="status">Steve is picking your next lesson…</p>
        <div className="mt-4 h-10 w-2/3 rounded-full bg-card-border motion-safe:animate-pulse" />
        <div className="mt-3 h-4 w-1/2 rounded-full bg-card-border/70 motion-safe:animate-pulse" />
      </section>
    );
  }
  const t = d.next;
  if (!t) {
    return (
      <section className="game-surface game-hero p-6 sm:p-8">
        <p className="flex items-center gap-2 text-2xl font-black"><Crown className="h-7 w-7" aria-hidden="true" /> Every topic you've tested is strong</p>
        <Link to="/subjects" className="game-btn game-btn-light mt-5">Practise a subject</Link>
      </section>
    );
  }
  return (
    <section className="game-hero p-5 sm:p-8 lg:p-10" style={topicVars(t.topic_id)} aria-labelledby="next-b">
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-24 -left-16 h-64 w-64 rounded-full bg-black/10" />
      <div className="relative grid gap-5 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
        <div className="min-w-0">
          <div className="flex items-start justify-between gap-3">
            <p className="text-xs sm:text-sm font-extrabold uppercase tracking-widest text-white">Up next for you</p>
            <SteveCharacter mood="happy" size={64} className="-mt-2 shrink-0 md:hidden" />
          </div>
          <h2 id="next-b" className="mt-1 text-3xl sm:text-4xl lg:text-5xl font-black leading-[1.05]">{t.name}</h2>
          <p className="mt-3 flex flex-wrap items-center gap-2 text-sm font-semibold text-white">
            <span className="rounded-full bg-black/25 px-3 py-1 font-extrabold text-white">{t.subject}</span>
            <span className="rounded-full bg-black/25 px-3 py-1 font-extrabold text-white">
              {levelStyle(t.level).label}{t.level !== 'unassessed' && t.knowledge != null ? ` · ${fmtKnowledge(t.knowledge)}%` : ''}
            </span>
          </p>
          {t.reason && (
            <p className="mt-4 flex max-w-2xl items-start gap-2 text-white">
              <Users className="mt-1 h-4 w-4 shrink-0" aria-hidden="true" /> <span>{t.reason}</span>
            </p>
          )}
          <Link to={`/topics/${t.topic_id}`} className="game-btn game-btn-light mt-6 w-full text-lg sm:w-auto sm:px-8">
            <Play className="h-5 w-5" fill="currentColor" aria-hidden="true" /> Start lesson
          </Link>
        </div>
        <SteveCharacter mood="happy" size={170} className="hidden md:block" />
      </div>
    </section>
  );
}
