import { useCallback, useEffect, useRef, useState } from 'react';
import { BookOpen, Compass, GraduationCap, MonitorPlay, Swords, ThumbsDown, ThumbsUp, X, Zap } from 'lucide-react';
import { videoService } from '../../services/videoService';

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

/**
 * The player. Logs "opened" on mount and "watched" once it has stayed open WATCHED_AFTER_MS (30 s).
 * context: topic | complete | results. onClose(rated) re-ranks the list.
 */
export function VideoModal({ video, context, onClose }) {
  const closeRef = useRef(null);
  const [helpful, setHelpful] = useState(video.myFeedback?.helpful ?? null);
  const [watched, setWatched] = useState(Boolean(video.myFeedback?.watched));
  const t0 = useRef(0);

  useEffect(() => {
    const prev = document.activeElement;
    t0.current = Date.now();
    closeRef.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    videoService.feedback(video.id, { opened: true, context }).catch(() => {});
    const timer = setTimeout(() => {
      setWatched(true);
      videoService.feedback(video.id, { watched: true, seconds: Math.round((Date.now() - t0.current) / 1000), context }).catch(() => {});
    }, WATCHED_AFTER_MS);
    return () => { clearTimeout(timer); window.removeEventListener('keydown', onKey); prev?.focus?.(); };
  }, [video.id, context, onClose]);

  const rate = (yes) => {
    setHelpful(yes ? 1 : 0);
    videoService.feedback(video.id, { helpful: yes }).catch(() => {});
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-3 sm:p-6" role="dialog" aria-modal="true" aria-label={video.title}
      data-testid="video-modal" data-watched={watched ? '1' : '0'}>
      <button type="button" aria-label="Close video" className="absolute inset-0 bg-scene-scrim/70 cursor-default" onClick={onClose} tabIndex={-1} />
      <div className="relative w-full max-w-3xl scene-card edge-result overflow-hidden">
        <div className="flex items-start justify-between gap-3 px-4 pt-3 pb-2">
          <div className="min-w-0">
            <p className="font-extrabold text-scene-ink leading-snug">{video.title}</p>
            <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs font-semibold text-scene-ink-soft">
              <span>{video.channel}{video.durationSec ? ` · ${fmtDuration(video.durationSec)}` : ''}</span>
              {video.source === 'youtube' && <FromYouTube className="!bg-scene-surface border border-scene-line" />}
            </p>
          </div>
          <button ref={closeRef} type="button" onClick={onClose} data-testid="video-close"
            className="scene-tool tone-topic h-9 w-9 shrink-0 rounded-full" aria-label="Close video">
            <X className="h-4 w-4" />
          </button>
        </div>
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
      </div>
    </div>
  );
}
