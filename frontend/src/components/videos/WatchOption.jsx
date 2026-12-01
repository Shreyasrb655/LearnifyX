import { useCallback, useState } from 'react';
import { MonitorPlay } from 'lucide-react';
import { VideoModal, useVideoPicks } from './videoBits';

// Phase 12: the "Watch" option inside the completion screen's "Before the test" box: the student's
// top pick for this topic. Renders nothing while loading, on errors, or when there is no video.
export default function WatchOption({ topicId }) {
  const { data, reload } = useVideoPicks(topicId, 1);
  const [open, setOpen] = useState(false);
  const close = useCallback(() => { setOpen(false); reload(); }, [reload]);
  const v = data?.videos?.[0];
  if (!v) return null;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} data-testid="practice-watch" data-video-id={v.id}
        className="scene-tool tone-amber inline-flex items-center gap-1.5 rounded-full border-2 border-scene-frontier/60 px-3.5 py-1.5 text-left text-sm font-semibold text-scene-ink">
        <MonitorPlay className="h-4 w-4 shrink-0" /> Watch: {v.title}{v.minutes ? ` (${v.minutes} min)` : ''}
      </button>
      {open && <VideoModal video={v} context="complete" onClose={close} topicId={topicId} />}
    </>
  );
}
