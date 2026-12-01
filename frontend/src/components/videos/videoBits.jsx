import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BookOpen, Compass, GraduationCap, MonitorPlay, Swords, ThumbsDown, ThumbsUp, X, Zap } from 'lucide-react';
import { videoService } from '../../services/videoService';
import { topicVars } from '../scene/topicTheme';

// Phase 12 shared video pieces: the approach chip, the in-app player modal (youtube-nocookie) with
// thumbs up/down and watch logging, and a hook that loads a student's picks for a topic.

export const WATCHED_AFTER_MS = 30000;

const APPROACH_ICON = { worked_example: GraduationCap, discovery: Compass, problem_first: Swords, story: BookOpen, recap_drill: Zap };

export const fmtDuration = (s) => {
  if (s == null) return '';
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
};

export function ApproachChip({ approach, label }) {
  const Icon = APPROACH_ICON[approach] ?? Compass;
  return (
    <span data-testid="video-approach-chip" data-approach={approach}
      className="inline-flex items-center gap-1 rounded-full bg-scene-accent px-2.5 py-0.5 text-xs font-extrabold text-scene-on-accent">
      <Icon className="h-3.5 w-3.5" /> {label}
    </span>
  );
}

export function FromYouTube({ className = '' }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-md bg-white px-1.5 py-0.5 text-xs font-bold text-scene-ink ${className}`} data-testid="from-youtube">
      <MonitorPlay className="h-3.5 w-3.5 text-scene-wrong-ink" /> From YouTube
    </span>
  );
}

/** The student's picks for a topic: { status, data, reload }. Never throws: errors hide the strip. */
export function useVideoPicks(topicId, limit) {
  const [state, setState] = useState({ status: 'loading', data: null });
  const alive = useRef(true);
  const reload = useCallback(() => {
    videoService.forTopic(topicId, limit)
      .then((res) => alive.current && setState({ status: 'ready', data: res.data }))
      .catch(() => alive.current && setState({ status: 'error', data: null }));
  }, [topicId, limit]);
  useEffect(() => {
    alive.current = true;
    reload();
    return () => { alive.current = false; };
  }, [reload]);
  return { ...state, reload };
}

const LEVEL_LABEL = { basic: 'Basic', intermediate: 'Intermediate', advanced: 'Advanced' };
const PACE_LABEL = { slow: 'Step by step', normal: 'Steady pace', dense: 'Fast-paced' };

export function LevelChip({ level, pace }) {
  return (
    <span data-testid="level-chip" data-level={level} data-pace={pace ?? ''}
      className="inline-flex items-center rounded-full border border-scene-line bg-white px-2.5 py-0.5 text-xs font-bold text-scene-ink">
      {LEVEL_LABEL[level] ?? level}{pace ? ` · ${PACE_LABEL[pace] ?? pace}` : ''}
    </span>
  );
}

/** Phase 12: 2 ungraded questions on the video's concept, after it was watched 30 s+ and closed. */
function UnderstandingCheck({ video, onDone }) {
  const [q, setQ] = useState(null);
  const [answers, setAnswers] = useState({});
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let alive = true;
    videoService.check(video.id).then((r) => alive && setQ(r.data)).catch(() => alive && onDone());
    return () => { alive = false; };
  }, [video.id, onDone]);
  if (!q) return <div className="p-6 text-sm text-scene-ink-soft">Loading two quick questions...</div>;
  const ready = q.questions.every((x) => answers[x.id]);
  const submit = async () => {
    setBusy(true);
    try { setResult((await videoService.submitCheck(video.id, answers)).data); } catch { onDone(); } finally { setBusy(false); }
  };
  const byId = Object.fromEntries((result?.results ?? []).map((r) => [r.id, r]));
  return (
    <div className="px-4 py-4 sm:px-6" data-testid="video-check">
      <p className="text-xs font-extrabold uppercase tracking-wide text-scene-accent-ink">Quick check · not graded</p>
      <p className="mt-1 font-extrabold text-scene-ink">Two questions on what you just watched</p>
      <ol className="mt-3 space-y-4">
        {q.questions.map((x, i) => (
          <li key={x.id} data-testid="check-question" data-qid={x.id}>
            <p className="text-sm font-bold text-scene-ink">{i + 1}. {x.prompt}</p>
            <div className="mt-2 flex flex-wrap gap-2" role="radiogroup" aria-label={x.prompt}>
              {x.options.map((o) => {
                const picked = answers[x.id] === o.key;
                const r = byId[x.id];
                const tone = r ? (o.key === r.correctKey ? 'tone-mint ring-2 ring-scene-done' : picked ? 'tone-coral ring-2 ring-scene-wrong' : '') : picked ? 'tone-topic ring-2 ring-scene-accent' : '';
                return (
                  <button key={o.key} type="button" role="radio" aria-checked={picked} aria-disabled={Boolean(result)}
                    onClick={() => !result && setAnswers((a) => ({ ...a, [x.id]: o.key }))} data-testid={`check-option-${x.id}-${o.key}`}
                    className={`scene-tool px-3 py-1.5 text-left text-sm ${tone} ${result ? 'pointer-events-none' : ''}`}>
                    {o.text}
                  </button>
                );
              })}
            </div>
            {byId[x.id] && <p className="mt-1.5 text-xs font-semibold text-scene-ink" data-testid="check-explain">{byId[x.id].correct ? 'Right. ' : 'Not quite. '}{byId[x.id].explanation}</p>}
          </li>
        ))}
      </ol>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        {!result ? (
          <button type="button" disabled={!ready || busy} onClick={submit} data-testid="check-submit"
            className="scene-primary rounded-full bg-scene-accent px-5 py-2 text-sm font-semibold text-scene-on-accent disabled:opacity-60">Check my answers</button>
        ) : (
          <>
            <p className="text-sm font-bold text-scene-ink" data-testid="check-result" data-passed={result.passed ? '1' : '0'}>
              {result.correct}/{result.total}. {result.passed
                ? (result.next === 'may_step_up' ? 'Nice, your next pick can step up a level.' : 'Nice, you have this level down.')
                : 'I will find you a different explanation at the same level.'}
            </p>
            <button type="button" onClick={onDone} data-testid="check-done"
              className="scene-primary rounded-full bg-scene-accent px-5 py-2 text-sm font-semibold text-scene-on-accent">Done</button>
          </>
        )}
        {!result && <button type="button" onClick={onDone} data-testid="check-skip" className="text-sm font-semibold text-scene-ink-soft underline">Skip</button>}
      </div>
    </div>
  );
}

/**
 * The player. Logs "opened" on mount and "watched" once it has stayed open WATCHED_AFTER_MS (30 s).
 * Closing after a 30 s+ watch shows the 2-question understanding check first.
 * context: topic | complete | results. onClose() re-ranks the list.
 */
export function VideoModal({ video, context, onClose, topicId }) {
  const closeRef = useRef(null);
  const [helpful, setHelpful] = useState(video.myFeedback?.helpful ?? null);
  const [watchedNow, setWatchedNow] = useState(false);
  const [phase, setPhase] = useState('video');
  const t0 = useRef(0);
  const watchedRef = useRef(false);
  const phaseRef = useRef('video');

  const requestClose = useCallback(() => {
    if (watchedRef.current && phaseRef.current === 'video') { phaseRef.current = 'check'; setPhase('check'); } else onClose();
  }, [onClose]);

  useEffect(() => {
    const prev = document.activeElement;
    t0.current = Date.now();
    closeRef.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape') requestClose(); };
    window.addEventListener('keydown', onKey);
    videoService.feedback(video.id, { opened: true, context }).catch(() => {});
    const timer = setTimeout(() => {
      watchedRef.current = true;
      setWatchedNow(true);
      videoService.feedback(video.id, { watched: true, seconds: Math.round((Date.now() - t0.current) / 1000), context }).catch(() => {});
    }, WATCHED_AFTER_MS);
    return () => { clearTimeout(timer); window.removeEventListener('keydown', onKey); prev?.focus?.(); };
  }, [video.id, context, requestClose]);

  const rate = (yes) => {
    setHelpful(yes ? 1 : 0);
    videoService.feedback(video.id, { helpful: yes }).catch(() => {});
  };

  // Portalled to <body>: inside the row's stacking context the backdrop could not cover the docked Steve bar.
  return createPortal(
    <div className="scene-surface scene-vibrant fixed inset-0 z-[80] flex items-center justify-center p-3 sm:p-6" style={topicId ? topicVars(topicId) : undefined} role="dialog" aria-modal="true" aria-label={video.title}
      data-testid="video-modal" data-watched={watchedNow ? '1' : '0'} data-phase={phase}>
      <button type="button" aria-label="Close video" className="absolute inset-0 bg-scene-scrim/70 cursor-default" onClick={requestClose} tabIndex={-1} />
      <div className="relative w-full max-w-3xl max-h-[92vh] overflow-y-auto scene-card edge-result">
        <div className="flex items-start justify-between gap-3 px-4 pt-3 pb-2">
          <div className="min-w-0">
            <p className="font-extrabold text-scene-ink leading-snug">{video.title}</p>
            <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs font-semibold text-scene-ink-soft">
              <span>{video.channel}{video.durationSec ? ` · ${fmtDuration(video.durationSec)}` : ''}</span>
              {video.level && <LevelChip level={video.level} pace={video.pace} />}
              {video.source === 'youtube' && <FromYouTube className="!bg-scene-surface border border-scene-line" />}
            </p>
          </div>
          <button ref={closeRef} type="button" onClick={requestClose} data-testid="video-close"
            className="scene-tool tone-topic h-9 w-9 shrink-0 rounded-full" aria-label="Close video">
            <X className="h-4 w-4" />
          </button>
        </div>
        {phase === 'check' ? <UnderstandingCheck video={video} onDone={onClose} /> : (
          <>
            <div className="relative w-full bg-black" style={{ aspectRatio: '16 / 9' }}>
              <iframe className="absolute inset-0 h-full w-full" title={video.title} data-testid="video-iframe"
                src={`https://www.youtube-nocookie.com/embed/${video.youtubeId}?autoplay=1&rel=0&modestbranding=1`}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowFullScreen />
            </div>
            <div className="flex flex-wrap items-center gap-3 px-4 py-3">
              <p className="text-sm font-bold text-scene-ink">Was this helpful?</p>
              <button type="button" aria-pressed={helpful === 1} onClick={() => rate(true)} data-testid="thumbs-up"
                className={`scene-tool tone-mint px-3 py-1.5 text-sm ${helpful === 1 ? 'ring-2 ring-scene-done' : ''}`}>
                <ThumbsUp className="h-4 w-4" /> Yes
              </button>
              <button type="button" aria-pressed={helpful === 0} onClick={() => rate(false)} data-testid="thumbs-down"
                className={`scene-tool tone-coral px-3 py-1.5 text-sm ${helpful === 0 ? 'ring-2 ring-scene-wrong' : ''}`}>
                <ThumbsDown className="h-4 w-4" /> Not really
              </button>
              {helpful != null && <p className="text-xs font-semibold text-scene-ink-soft" data-testid="rated-note">Thanks, I'll use that for your next picks.</p>}
            </div>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
