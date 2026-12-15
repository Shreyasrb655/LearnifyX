import { useCallback, useState } from 'react';
import { Clock, Lightbulb, Play } from 'lucide-react';
import { topicVars } from '../scene/topicTheme';
import SteveCharacter from '../steve/SteveCharacter';
import { ApproachChip, FromYouTube, LevelChip, VideoModal, fmtDuration, useVideoPicks } from './videoBits';

// Phase 12: "Videos for you" on the topic page - three videos picked for the student's current
// Phase 11 approach on this topic, each with a why-line. Opens the in-app player.

const KIND_LABEL = { explainer: 'Explainer', worked_example: 'Worked example', deep_dive: 'Deep dive', recap: 'Recap', motivation: 'Real world' };

function VideoCard({ v, approach, label, onOpen }) {
  return (
    <li className="scene-card edge-result overflow-hidden flex flex-col" data-testid="video-card" data-video-id={v.id}
      data-source={v.source} data-kind={v.kind} data-level={v.level} data-pace={v.pace} data-misconception={v.forMisconception ? v.misconceptionId : ''}>
      <button type="button" onClick={() => onOpen(v)} className="group relative block w-full text-left" aria-label={`Play ${v.title}${v.durationSec != null ? `, ${fmtDuration(v.durationSec)}` : ''}`}>
        <img src={v.thumbnail} alt="" loading="lazy" className="w-full object-cover" style={{ aspectRatio: '16 / 9' }} />
        <span className="absolute inset-0 flex items-center justify-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-scene-scrim/75 text-white transition-transform group-hover:scale-110 motion-reduce:transition-none">
            <Play className="h-6 w-6 translate-x-0.5" fill="currentColor" />
          </span>
        </span>
        {v.durationSec != null && (
          <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-md bg-scene-scrim/85 px-1.5 py-0.5 text-xs font-bold text-white">
            <Clock className="h-3 w-3" /> {fmtDuration(v.durationSec)}
          </span>
        )}
        {v.source === 'youtube' && <FromYouTube className="absolute top-2 left-2" />}
      </button>
      <div className="flex flex-1 flex-col gap-2 p-4">
        <div className="flex flex-wrap items-center gap-2">
          {v.forMisconception ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-scene-frontier-fill px-2.5 py-0.5 text-xs font-extrabold text-scene-frontier-ink" data-testid="misconception-chip">
              <Lightbulb className="h-3.5 w-3.5" /> Fixes a mix-up
            </span>
          ) : v.fitsApproach ? (
            <ApproachChip approach={approach} label={label} />
          ) : (
            <span className="inline-flex items-center rounded-full border border-scene-line bg-white px-2.5 py-0.5 text-xs font-bold text-scene-ink" data-testid="kind-chip">
              {KIND_LABEL[v.kind] ?? 'Video'}
            </span>
          )}
          <LevelChip level={v.level} pace={v.pace} />
          {v.myFeedback?.watched && <span className="text-xs font-semibold text-scene-ink-soft">Watched</span>}
        </div>
        <button type="button" onClick={() => onOpen(v)} className="text-left font-extrabold leading-snug text-scene-ink hover:underline line-clamp-2">{v.title}</button>
        <p className="text-xs font-semibold text-scene-ink-soft">{v.channel}{v.durationSec != null ? ` · ${fmtDuration(v.durationSec)}` : ''}</p>
        <p className="text-sm text-scene-ink" data-testid="why-line">{v.whyLine}</p>
      </div>
    </li>
  );
}

/** topicId: the topic. steve: show Steve's line (the topic page). */
export default function VideosForYou({ topicId, steve = false, className = '' }) {
  const { status, data: d, reload } = useVideoPicks(topicId, 3);
  const [open, setOpen] = useState(null);
  // Re-rank once the player closes, so a thumbs down (or a watch) moves the list.
  const close = useCallback(() => { setOpen(null); reload(); }, [reload]);

  // A recommendation strip never blocks the page: hide it on errors or when a topic has no videos.
  if (status === 'error' || (d && d.videos.length === 0)) return null;

  return (
    <section className={`scene-surface scene-vibrant topic-wash rounded-[28px] p-4 sm:p-6 ${className}`} style={topicVars(topicId)}
      data-testid="videos-for-you" data-approach={d?.approach ?? ''} data-band={d?.learner?.band ?? ''} aria-labelledby={`vfy-${topicId}`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h2 id={`vfy-${topicId}`} className="text-xl sm:text-2xl font-extrabold text-scene-ink">Videos for you</h2>
        {d && <ApproachChip approach={d.approach} label={d.approachLabel} />}
      </div>

      {steve && d && (
        <div className="mt-4 flex items-end gap-3" data-testid="videos-steve">
          <SteveCharacter mood="happy" size={52} />
          <p className="steve-bubble steve-bubble-left relative rounded-2xl px-4 py-2 !text-base">I picked a video for how you're learning this topic.</p>
        </div>
      )}

      {status === 'loading' ? (
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          {[0, 1, 2].map((i) => <div key={i} className="h-64 rounded-[20px] bg-white/70 animate-pulse" />)}
        </div>
      ) : (
        <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="video-list">
          {d.videos.map((v) => <VideoCard key={v.id} v={v} approach={d.approach} label={d.approachLabel} onOpen={setOpen} />)}
        </ul>
      )}

      {open && <VideoModal video={open} context="topic" onClose={close} topicId={topicId} />}
    </section>
  );
}
