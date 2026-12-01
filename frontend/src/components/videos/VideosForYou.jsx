import { useCallback, useEffect, useRef, useState } from 'react';
import { Clock, MonitorPlay, Play, ThumbsDown, ThumbsUp, X } from 'lucide-react';
import { videoService } from '../../services/videoService';
import { topicVars } from '../scene/topicTheme';
import SteveCharacter from '../steve/SteveCharacter';

// Phase 10: "Videos for you" - three videos picked for the student's learner type on this topic,
// each with a why-line. Opens an in-app youtube-nocookie player with thumbs up / down.

// Chip colours: the vibrant theme's fill + deep ink pairs (AA on the fill).
const TYPE_CHIP = {
  struggling: 'bg-scene-wrong-fill text-scene-wrong-ink',
  rushing: 'bg-scene-frontier-fill text-scene-frontier-ink',
  disengaged: 'bg-scene-special-fill text-scene-special-ink',
  developing: 'bg-scene-active-fill text-scene-active-ink',
  strong: 'bg-scene-done-fill text-scene-done-ink',
};

const fmtDuration = (s) => {
  if (s == null) return '';
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
};

export function LearnerTypeChip({ type, label }) {
  return (
    <span data-testid="learner-type-chip" data-type={type}
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-extrabold ${TYPE_CHIP[type] || TYPE_CHIP.developing}`}>
      {label}
    </span>
  );
}

function VideoModal({ video, onClose, onRate }) {
  const closeRef = useRef(null);
  useEffect(() => {
    const prev = document.activeElement;
    closeRef.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); prev?.focus?.(); };
  }, [onClose]);
  const helpful = video.myFeedback?.helpful;

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-3 sm:p-6" role="dialog" aria-modal="true" aria-label={video.title} data-testid="video-modal">
      <button type="button" aria-label="Close video" className="absolute inset-0 bg-scene-scrim/70 cursor-default" onClick={onClose} tabIndex={-1} />
      <div className="relative w-full max-w-3xl scene-card edge-result overflow-hidden">
        <div className="flex items-start justify-between gap-3 px-4 pt-3 pb-2">
          <div className="min-w-0">
            <p className="font-extrabold text-scene-ink leading-snug">{video.title}</p>
            <p className="text-xs text-scene-ink-soft">{video.channel}{video.source === 'youtube' ? ' · From YouTube' : ''}</p>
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
          <button type="button" aria-pressed={helpful === 1} onClick={() => onRate(video, true)} data-testid="thumbs-up"
            className="scene-tool tone-mint px-3 py-1.5 text-sm">
            <ThumbsUp className="h-4 w-4" /> Yes
          </button>
          <button type="button" aria-pressed={helpful === 0} onClick={() => onRate(video, false)} data-testid="thumbs-down"
            className="scene-tool tone-coral px-3 py-1.5 text-sm">
            <ThumbsDown className="h-4 w-4" /> Not really
          </button>
          {helpful != null && <p className="text-xs text-scene-ink-soft" data-testid="rated-note">Thanks, I'll use that for your next picks.</p>}
        </div>
      </div>
    </div>
  );
}

function VideoCard({ v, type, label, onOpen }) {
  return (
    <li className="scene-card edge-result overflow-hidden flex flex-col" data-testid="video-card" data-video-id={v.id} data-source={v.source}>
      <button type="button" onClick={() => onOpen(v)} className="group relative block w-full text-left" aria-label={`Play ${v.title}`}>
        <img src={v.thumbnail} alt="" loading="lazy" className="w-full object-cover" style={{ aspectRatio: '16 / 9' }} />
        <span className="absolute inset-0 flex items-center justify-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-scene-scrim/75 text-white transition-transform group-hover:scale-110">
            <Play className="h-6 w-6 translate-x-0.5" fill="currentColor" />
          </span>
        </span>
        <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-md bg-scene-scrim/85 px-1.5 py-0.5 text-xs font-bold text-white">
          <Clock className="h-3 w-3" /> {fmtDuration(v.durationSec)}
        </span>
        {v.source === 'youtube' && (
          <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-md bg-white px-1.5 py-0.5 text-xs font-bold text-scene-ink" data-testid="from-youtube">
            <MonitorPlay className="h-3.5 w-3.5 text-scene-wrong-ink" /> From YouTube
          </span>
        )}
      </button>
      <div className="flex flex-1 flex-col gap-2 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <LearnerTypeChip type={type} label={label} />
          {v.myFeedback?.watched && <span className="text-xs font-semibold text-scene-ink-soft">Watched</span>}
        </div>
        <button type="button" onClick={() => onOpen(v)} className="text-left font-extrabold leading-snug text-scene-ink hover:underline line-clamp-2">{v.title}</button>
        <p className="text-xs font-semibold text-scene-ink-soft">{v.channel}</p>
        <p className="text-sm text-scene-ink" data-testid="why-line">{v.whyLine}</p>
      </div>
    </li>
  );
}

/**
 * topicId: the topic. steve: show Steve's line (the topic page).
 */
export default function VideosForYou({ topicId, steve = false, className = '' }) {
  const [state, setState] = useState({ status: 'loading', data: null });
  const [open, setOpen] = useState(null);

  const load = useCallback(() => {
    let alive = true;
    videoService.forTopic(topicId)
      .then((res) => alive && setState({ status: 'ready', data: res.data }))
      .catch(() => alive && setState({ status: 'error', data: null }));
    return () => { alive = false; };
  }, [topicId]);
  useEffect(() => load(), [load]);

  const openVideo = (v) => {
    setOpen(v);
    videoService.feedback(v.id, { watched: true }).catch(() => {});
  };
  const rate = (v, helpful) => {
    setOpen((o) => (o && o.id === v.id ? { ...o, myFeedback: { ...(o.myFeedback || {}), helpful: helpful ? 1 : 0 } } : o));
    videoService.feedback(v.id, { helpful }).catch(() => {});
  };
  // Re-rank once the player closes, so a thumbs down (or a watch) moves the list.
  const close = useCallback(() => { setOpen(null); load(); }, [load]);

  const d = state.data;
  // A recommendation strip never blocks the page: hide it on errors or when a topic has no videos.
  if (state.status === 'error' || (d && d.videos.length === 0)) return null;

  return (
    <section className={`scene-surface scene-vibrant topic-wash rounded-[28px] p-4 sm:p-6 ${className}`} style={topicVars(topicId)}
      data-testid="videos-for-you" aria-labelledby={`vfy-${topicId}`}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id={`vfy-${topicId}`} className="text-xl sm:text-2xl font-extrabold text-scene-ink">Videos for you</h2>
          {d && (
            <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-scene-ink" data-testid="learner-reason">
              <LearnerTypeChip type={d.learnerType} label={d.learnerLabel} />
              <span>{d.reason}</span>
            </p>
          )}
        </div>
      </div>

      {steve && d && (
        <div className="mt-4 flex items-end gap-3" data-testid="videos-steve">
          <SteveCharacter mood="happy" size={52} />
          <p className="steve-bubble steve-bubble-left relative rounded-2xl px-4 py-2 !text-base">I picked a video for how you're doing on this topic.</p>
        </div>
      )}

      {state.status === 'loading' ? (
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          {[0, 1, 2].map((i) => <div key={i} className="h-64 rounded-[20px] bg-white/70 animate-pulse" />)}
        </div>
      ) : (
        <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="video-list">
          {d.videos.map((v) => <VideoCard key={v.id} v={v} type={d.learnerType} label={d.learnerLabel} onOpen={openVideo} />)}
        </ul>
      )}

      {open && <VideoModal video={open} onClose={close} onRate={rate} />}
    </section>
  );
}
