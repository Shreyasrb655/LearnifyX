import { useCallback, useId, useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight, ClipboardCheck, Clock, Flame, Lock, Medal, Play, Sparkles, Star } from 'lucide-react';
import { topicVars } from '../scene/topicTheme';
import SteveCharacter from '../steve/SteveCharacter';
import { VideoModal, fmtDuration, useVideoPicks } from '../videos/videoBits';
import { knowledgeLabel, levelStyle } from './useDashboardData';
import { useNoScore } from '../evaluation/evaluationGateContext';
import { KNOWLEDGE_TIP } from '../knowledge/knowledgeUtils';

// Phase 15 Part 2: shared pieces of the two dashboard directions (A learning path, B today feed).

/** The one number per topic: "Knowledge 54 · Weak" (or "Not started"). */
export function LevelPill({ level, knowledge, topicId }) {
  const none = useNoScore()(topicId);
  const s = levelStyle(knowledge == null ? 'unassessed' : level);
  return (
    <span title={knowledge == null || level === 'unassessed' ? undefined : KNOWLEDGE_TIP} className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold tabular-nums ${s.pill}`}>
      {knowledgeLabel(knowledge, level, none)}
    </span>
  );
}

/** A round progress ring (0-100). The value is also given as text for screen readers. */
export function Ring({ value, size = 64, stroke = 7, label, children, className = '' }) {
  const id = useId();
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(100, value ?? 0));
  return (
    <div className={`relative shrink-0 ${className}`} style={{ width: size, height: size }} role={label ? 'img' : undefined} aria-label={label || undefined} aria-hidden={label ? undefined : true}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden="true">
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="var(--topic-a)" />
            <stop offset="100%" stopColor="var(--topic-b)" />
          </linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--color-card-border)" strokeWidth={stroke} />
        {pct > 0 && (
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={`url(#${id})`} strokeWidth={stroke}
            strokeLinecap="round" strokeDasharray={`${(pct / 100) * c} ${c}`} />
        )}
      </svg>
      <div className="absolute inset-0 grid place-items-center" aria-hidden="true">{children}</div>
    </div>
  );
}

/** Level badge + XP ring: "Level 3", 76 / 250 XP into the level. */
export function XpRing({ rewards, size = 76 }) {
  if (!rewards) return null;
  const lv = rewards.level;
  return (
    <div className="flex items-center gap-3 min-w-0">
      <Ring value={lv.progress_pct} size={size} stroke={8} label={`Level ${lv.level}, ${lv.progress_pct}% of the way to level ${lv.level + 1}`}>
        <span className="text-center leading-none">
          <span className="block text-[10px] font-bold uppercase tracking-wider text-text-muted">Lvl</span>
          <span className="block text-2xl font-black text-text-main tabular-nums">{lv.level}</span>
        </span>
      </Ring>
      <div className="min-w-0">
        <p className="font-extrabold text-text-main tabular-nums">{rewards.total_xp} XP</p>
        <p className="text-xs text-text-muted">{lv.xp_to_next} XP to level {lv.level + 1}</p>
      </div>
    </div>
  );
}

/** Compact chips for the top of a page: streak flame, level, XP. */
export function StatChips({ rewards, className = '' }) {
  if (!rewards) return <div className={`h-10 ${className}`} aria-hidden="true" />;
  const streak = rewards.current_streak;
  return (
    <ul className={`flex flex-wrap items-center gap-2 ${className}`} aria-label="Your stats">
      <li className={`inline-flex items-center gap-1.5 rounded-full border-2 px-3 py-1.5 text-sm font-extrabold ${
        streak > 0 ? 'border-orange-400/50 bg-orange-500/15 text-orange-300' : 'border-card-border bg-card-bg text-text-muted'}`}
        title={`Best streak ${rewards.longest_streak} days`}>
        <Flame className={`h-4 w-4 ${streak > 0 ? 'fill-orange-400 text-orange-400' : ''}`} aria-hidden="true" />
        <span className="tabular-nums">{streak}</span><span className="sr-only sm:not-sr-only">day streak</span>
      </li>
      <li className="inline-flex items-center gap-1.5 rounded-full border-2 border-pub-violet/50 bg-pub-violet/15 px-3 py-1.5 text-sm font-extrabold text-pub-violet-bright">
        <Star className="h-4 w-4 fill-pub-violet-bright" aria-hidden="true" /> Level <span className="tabular-nums">{rewards.level.level}</span>
      </li>
      <li className="inline-flex items-center gap-1.5 rounded-full border-2 border-pub-blue/50 bg-pub-blue/15 px-3 py-1.5 text-sm font-extrabold text-pub-blue-bright">
        <Sparkles className="h-4 w-4" aria-hidden="true" /> <span className="tabular-nums">{rewards.total_xp}</span> XP
      </li>
    </ul>
  );
}

/** Streak card with a big flame. */
export function StreakCard({ rewards }) {
  if (!rewards) return null;
  const s = rewards.current_streak;
  return (
    <div className="game-card p-4 flex items-center gap-3">
      <span className={`grid h-14 w-14 shrink-0 place-items-center rounded-2xl ${s > 0 ? 'bg-orange-500/20' : 'bg-app-bg'}`}>
        <Flame className={`h-8 w-8 ${s > 0 ? 'fill-orange-400 text-orange-400' : 'text-text-muted'}`} aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <p className="text-xl font-black text-text-main tabular-nums">{s} day{s === 1 ? '' : 's'}</p>
        <p className="text-xs text-text-muted">
          {s > 0 ? 'Streak going. Learn today to keep it.' : 'Learn today to start a streak.'} Best {rewards.longest_streak}.
        </p>
      </div>
    </div>
  );
}

/** Quests from /rewards with progress bars. */
export function QuestList({ rewards, max = 3 }) {
  if (!rewards?.quests?.length) return null;
  const open = [...rewards.quests].sort((a, b) => Number(a.completed) - Number(b.completed)).slice(0, max);
  return (
    <ul className="space-y-3">
      {open.map((q) => {
        const pct = Math.min(100, Math.round((100 * q.progress) / q.target));
        return (
          <li key={q.key}>
            <div className="flex items-start justify-between gap-3">
              <p className="min-w-0 text-sm font-bold text-text-main">{q.name}
                <span className="block text-xs font-normal text-text-muted">{q.description}</span>
              </p>
              <span className="shrink-0 text-xs font-extrabold text-pub-blue-bright tabular-nums">+{q.xp} XP</span>
            </div>
            <div className="mt-1.5 flex items-center gap-2">
              <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-app-bg" role="progressbar" aria-valuemin={0} aria-valuemax={q.target} aria-valuenow={Math.min(q.progress, q.target)} aria-label={q.name}>
                <div className={`h-full rounded-full ${q.completed ? 'bg-positive' : 'game-grad-bright'}`} style={{ width: `${pct}%` }} />
              </div>
              <span className="w-10 shrink-0 text-right text-xs font-bold text-text-muted tabular-nums">{Math.min(q.progress, q.target)}/{q.target}</span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** Badges as coins: earned in colour, the rest locked. Scrolls sideways on a phone. */
export function BadgeStrip({ rewards }) {
  if (!rewards?.badges?.length) return null;
  return (
    <ul className="flex gap-3 overflow-x-auto pb-2 custom-scrollbar sm:flex-wrap sm:overflow-visible" aria-label="Badges">
      {rewards.badges.map((b) => (
        <li key={b.key} className="relative w-24 shrink-0 text-center" title={b.description}>
          <span className={`path-node mx-auto h-16 w-16 ${b.earned ? 'bg-gradient-to-br from-yellow-300 to-orange-500' : 'bg-card-border'}`}>
            {b.earned ? <Medal className="h-8 w-8 text-white drop-shadow" aria-hidden="true" /> : <Lock className="h-6 w-6 text-text-muted" aria-hidden="true" />}
          </span>
          <p className={`mt-2 text-xs font-bold leading-tight ${b.earned ? 'text-text-main' : 'text-text-muted'}`}>{b.name}</p>
          <p className="sr-only">{b.earned ? 'Earned' : 'Not earned yet'}: {b.description}</p>
        </li>
      ))}
    </ul>
  );
}

/** Before the evaluation there is no path yet: the hero asks for it. */
export function EvaluationHero() {
  return (
    <section className="game-surface game-hero p-5 sm:p-8" aria-labelledby="eval-hero">
      <div className="relative flex flex-col gap-5 sm:flex-row sm:flex-wrap sm:items-center">
        <SteveCharacter mood="happy" size={88} className="shrink-0 self-center sm:self-auto" />
        <div className="min-w-0 sm:flex-1 sm:basis-72">
          <p className="text-xs font-extrabold uppercase tracking-widest text-white">Step 1</p>
          <h2 id="eval-hero" className="mt-1 text-2xl sm:text-3xl font-black">Take your evaluation to unlock your path</h2>
          <p className="mt-2 text-white">A short mixed test across your semester's topics. It finds your weak and strong topics so Steve knows where to start.</p>
        </div>
        <Link to="/assessments/evaluation" className="game-btn game-btn-light w-full sm:w-auto shrink-0">
          <ClipboardCheck className="h-5 w-5" /> Start your evaluation
        </Link>
      </div>
    </section>
  );
}

/** Phase 1C: beginner access. Why the lessons start with extra support, and the evaluation as an offer, never a condition. */
export function BeginnerNotice() {
  return (
    <section className="game-card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between" aria-label="Starting from the basics" data-testid="beginner-dashboard">
      <p className="min-w-0 text-sm text-text-main">
        <strong className="block text-base font-extrabold">You&apos;re starting from the basics</strong>
        On topics that aren&apos;t assessed yet, Steve shows each example in full first, then you try. Whenever you&apos;re ready, take the evaluation so he can fit the lessons to you.
      </p>
      <Link to="/assessments/evaluation" className="inline-flex min-h-11 shrink-0 items-center gap-2 text-sm font-bold text-accent-ink underline-offset-4 hover:underline" data-testid="beginner-evaluation">
        <ClipboardCheck className="h-4 w-4" aria-hidden="true" /> Take the evaluation
      </Link>
    </section>
  );
}

/** The recommended video for the next topic (Phase 12 ranking), played in the in-app player. */
export function NextVideo({ topicId, topicName, compact = false }) {
  const { status, data, reload } = useVideoPicks(topicId, 1);
  const [open, setOpen] = useState(null);
  const close = useCallback(() => { setOpen(null); reload(); }, [reload]);
  const v = data?.videos?.[0];
  if (status === 'error' || (status === 'ready' && !v)) return null;
  return (
    <section className="@container game-card overflow-hidden" style={topicVars(topicId)} aria-labelledby="next-video">
      {!compact && (
        <div className="flex items-center justify-between gap-3 px-4 pt-4">
          <h2 id="next-video" className="shrink-0 whitespace-nowrap text-lg font-extrabold text-text-main">Video for you</h2>
          <span className="min-w-0 text-right text-xs text-text-muted line-clamp-2">{topicName}</span>
        </div>
      )}
      {!v ? (
        <div className={`m-4 rounded-2xl bg-app-bg motion-safe:animate-pulse ${compact ? "h-24" : "aspect-video"}`} />
      ) : (
        <div className={compact ? "flex flex-col gap-3 p-4 @sm:flex-row @sm:items-center" : "p-4 flex flex-col gap-3 @lg:flex-row @lg:items-start @lg:gap-4"}>
          <button type="button" onClick={() => setOpen(v)} className={`group relative block shrink-0 overflow-hidden rounded-2xl text-left ${compact ? "w-full @sm:w-[clamp(7rem,30%,9rem)]" : "w-full @lg:w-[48%]"}`} aria-label={`Play ${v.title}${v.durationSec != null ? `, ${fmtDuration(v.durationSec)}` : ''}`}>
            <img src={v.thumbnail} alt="" loading="lazy" className="w-full object-cover" style={{ aspectRatio: '16 / 9' }} />
            <span className="absolute inset-0 grid place-items-center">
              <span className={`grid ${compact ? "h-10 w-10" : "h-14 w-14"} place-items-center rounded-full bg-black/60 text-white transition-transform group-hover:scale-110 motion-reduce:transition-none`}>
                <Play className="h-7 w-7 translate-x-0.5" fill="currentColor" />
              </span>
            </span>
            {v.durationSec != null && (
              <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-md bg-black/75 px-1.5 py-0.5 text-xs font-bold text-white">
                <Clock className="h-3 w-3" aria-hidden="true" /> {fmtDuration(v.durationSec)}
              </span>
            )}
          </button>
          <div className="min-w-0">
            {compact && <h2 id="next-video" className="mb-1 text-xs font-extrabold uppercase tracking-widest text-accent-ink">Video for you</h2>}
            <p className="font-extrabold leading-snug text-text-main line-clamp-2">{v.title}</p>
            <p className="mt-0.5 text-xs text-text-muted">{v.channel}</p>
            {v.whyLine && !compact && <p className="mt-1.5 text-sm text-text-muted">{v.whyLine}</p>}
          </div>
        </div>
      )}
      {open && <VideoModal video={open} context="topic" onClose={close} topicId={topicId} />}
    </section>
  );
}

/** "Next up" rows after the first topic. */
export function UpNextList({ items, start = 1, reasons = false }) {
  const rest = items.slice(start);
  if (!rest.length) return null;
  return (
    <ol className="space-y-2" aria-label="Next topics">
      {rest.map((t, i) => (
        <li key={t.topic_id} style={topicVars(t.topic_id)}>
          <Link to={`/topics/${t.topic_id}`} className="group flex items-center gap-3 rounded-2xl border-2 border-card-border bg-app-bg/40 p-3 hover:border-pub-blue/60 transition-colors">
            <span className="game-grad grid h-10 w-10 shrink-0 place-items-center rounded-xl text-sm font-black tabular-nums" aria-hidden="true">{i + start + 1}</span>
            <span className="min-w-0 flex-1">
              <span className="block font-bold text-text-main">{t.name}</span>
              <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-text-muted">
                {t.subject} <LevelPill level={t.level} knowledge={t.knowledge} topicId={t.topic_id} />
              </span>
              {reasons && t.reason && <span className="mt-1 block text-xs text-text-muted">{t.reason}</span>}
            </span>
            <ArrowRight className="h-5 w-5 shrink-0 text-text-muted group-hover:text-text-main" aria-hidden="true" />
          </Link>
        </li>
      ))}
    </ol>
  );
}
