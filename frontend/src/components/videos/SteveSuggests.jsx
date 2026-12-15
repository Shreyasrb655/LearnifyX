import { useCallback, useState } from 'react';
import { Play } from 'lucide-react';
import SteveCharacter from '../steve/SteveCharacter';
import { topicVars } from '../scene/topicTheme';
import { FromYouTube, VideoModal, fmtDuration, useVideoPicks } from './videoBits';

// Phase 12: on visual test results with a Weak or Developing score, Steve suggests 1-2 videos.
export default function SteveSuggests({ topicId, state }) {
  const { data, reload } = useVideoPicks(topicId, state === 'weak' ? 2 : 1);
  const [open, setOpen] = useState(null);
  const close = useCallback(() => { setOpen(null); reload(); }, [reload]);
  const videos = data?.videos ?? [];
  if (!videos.length) return null;
  return (
    <section className="scene-surface scene-vibrant topic-wash rounded-[28px] p-4 sm:p-6" style={topicVars(topicId)} data-testid="steve-suggests">
      <div className="flex items-end gap-3">
        <SteveCharacter mood="happy" size={52} />
        <div className="steve-bubble steve-bubble-left relative rounded-2xl px-4 py-2">
          <p className="text-xs font-extrabold uppercase tracking-wide text-scene-accent-ink">Steve suggests</p>
          <p className="!text-base">{videos.length > 1 ? 'These two should help before your next try.' : 'This one should help before your next try.'}</p>
        </div>
      </div>
      <ul className="mt-4 grid gap-3 sm:grid-cols-2">
        {videos.map((v) => (
          <li key={v.id} className="scene-card edge-result overflow-hidden" data-testid="suggested-video" data-video-id={v.id}>
            <button type="button" onClick={() => setOpen(v)} className="flex w-full items-stretch gap-3 text-left">
              <span className="relative w-36 shrink-0 sm:w-40">
                <img src={v.thumbnail} alt="" loading="lazy" className="h-full w-full object-cover" style={{ aspectRatio: '16 / 9' }} />
                <span className="absolute inset-0 flex items-center justify-center">
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-scene-scrim/75 text-white"><Play className="h-4 w-4 translate-x-0.5" fill="currentColor" /></span>
                </span>
              </span>
              <span className="min-w-0 py-2 pr-3">
                <span className="block font-extrabold leading-snug text-scene-ink line-clamp-2"><span className="sr-only">Play </span>{v.title}</span>
                <span className="mt-0.5 block text-xs font-semibold text-scene-ink-soft">{v.channel}{v.durationSec != null ? ` · ${fmtDuration(v.durationSec)}` : ''}</span>
                {v.source === 'youtube' && <FromYouTube className="mt-1 border border-scene-line" />}
                <span className="mt-1 block text-sm text-scene-ink line-clamp-3" data-testid="why-line">{v.whyLine}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {open && <VideoModal video={open} context="results" onClose={close} topicId={topicId} />}
    </section>
  );
}
