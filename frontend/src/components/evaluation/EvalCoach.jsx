import { useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Volume2, VolumeX } from 'lucide-react';
import SteveCharacter from '../steve/SteveCharacter';
import StevePose from '../steve/StevePose';
import { useAuth } from '../../hooks/useAuth';
import { useSteveVoice } from '../scene/engine/useSteveVoice';
import { useVoiceSettings } from '../scene/voice/voiceSettings';
import { CALM_POSES, CALM_MOODS, CALM_VOICE } from './coachLines';

/**
 * Phase 13 B2: Steve during the evaluation. He shows and speaks only the line he is given (from
 * coachLine, which sees progress and time, never answers). No Ask Steve, no mic, no hints, no
 * pointing. The voice is on (calm rate/pitch); the learner can mute it.
 * layout 'side': a column beside the question (desktop). 'strip': a slim row above it (phones).
 */
export default function EvalCoach({ line, layout = 'side' }) {
  const { user } = useAuth();
  const [settings, update] = useVoiceSettings(user?.id);
  const { say, caption, speaking, stop } = useSteveVoice(settings);

  const lineId = line?.id;
  const lineKey = line ? `${line.id}|${line.text}` : null;
  useEffect(() => {
    if (!line) return;
    const pose = CALM_POSES.includes(line.pose) ? line.pose : 'talk';
    say(line.text, { pose, voice: CALM_VOICE, repeat: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lineKey, say]);
  useEffect(() => () => stop(), [stop]);

  const pose = caption?.pose && CALM_POSES.includes(caption.pose) ? caption.pose : 'idle';
  const mood = line && CALM_MOODS.includes(line.mood) ? line.mood : 'idle';
  const small = layout === 'strip';

  const mute = (
    <button type="button" data-testid="eval-voice-mute" onClick={() => update({ muted: !settings.muted })} aria-pressed={settings.muted}
      aria-label={settings.muted ? 'Unmute Steve' : 'Mute Steve'} title={settings.muted ? 'Unmute Steve' : 'Mute Steve'}
      className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-scene-ink-soft hover:bg-scene-line/40 hover:text-scene-ink">
      {settings.muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
    </button>
  );

  const bubble = (
    <AnimatePresence mode="wait">
      {/* His last line stays up (calmly) until the next one, so it can be read at any pace. */}
      {line && (
        <motion.p key={lineId} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}
          data-testid="eval-coach-caption" aria-live="polite"
          className={`steve-bubble tone-plain relative rounded-[18px] border border-scene-special/35 bg-scene-special-fill font-semibold text-scene-ink shadow-scene ${small ? 'steve-bubble-left px-3 py-1.5 text-sm leading-snug' : 'steve-bubble-down px-4 py-3 text-base leading-relaxed'}`}>
          {line.text}
        </motion.p>
      )}
    </AnimatePresence>
  );

  return (
    <aside data-testid="eval-coach" data-layout={layout} data-coach-line={lineId ?? ''} data-coach-text={line?.text ?? ''}
      data-coach-pose={line?.pose ?? ''} data-coach-mood={line?.mood ?? ''}
      data-steve-pose-name={pose} data-steve-mood={mood} data-speaking={speaking ? 'true' : 'false'}
      className={small ? 'flex items-center gap-2' : 'flex flex-col gap-3 lg:sticky lg:top-4 self-start'}>
      {small ? (
        <>
          <div className="relative shrink-0">
            <StevePose pose={pose} poseKey={lineId ?? 0}><SteveCharacter mood={mood} size={52} /></StevePose>
          </div>
          <div className="min-w-0 flex-1 min-h-[2.5rem] flex items-center">{bubble}</div>
          {mute}
        </>
      ) : (
        <>
          <div className="min-h-[6.5rem] flex flex-col justify-end">{bubble}</div>
          <div className="flex items-end justify-between gap-2">
            <StevePose pose={pose} poseKey={lineId ?? 0}><SteveCharacter mood={mood} size={104} /></StevePose>
            {mute}
          </div>
          <p className="text-xs font-semibold text-scene-ink-soft">Steve keeps you company. No hints in this one: it's a map of what you know.</p>
        </>
      )}
    </aside>
  );
}
