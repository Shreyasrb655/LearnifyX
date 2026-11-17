import { useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Mic, MicOff, MessageCircle, Volume2, VolumeX } from 'lucide-react';
import SteveCharacter from '../../steve/SteveCharacter';
import StevePose from '../../steve/StevePose';

// Steve inside a scene lesson: the character (pose follows what he's doing), his caption bubble with
// the spoken words lighting up, prediction chips, the push-to-talk mic (or tap chips where the
// browser can't listen), and the voice settings.

function Caption({ caption, speaking, compact = false }) {
  if (!caption) return null;
  const { text, word } = caption;
  // Split on spaces, keeping each word's start offset so boundary events can light words up.
  const parts = [];
  const re = /\S+/g;
  let m;
  while ((m = re.exec(text))) parts.push({ w: m[0], at: m.index });
  const lit = (p) => word >= p.at || (!speaking && word >= text.length);
  return (
    <motion.div key={caption.id} data-testid="steve-caption" initial={{ opacity: 0, y: 8, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0 }} transition={{ duration: 0.18 }} aria-live="polite"
      className={`steve-bubble relative rounded-[20px] border border-scene-special/35 bg-scene-special-fill text-lg shadow-scene ${compact
        ? 'steve-bubble-left ml-2 px-3.5 py-2 leading-snug'
        : 'steve-bubble-down px-4 py-3 leading-relaxed'}`}>
      <p className="relative">
        {parts.map((p, i) => (
          <span key={i} className={`cap-word transition-colors duration-200 ${word < 0 || lit(p) ? 'text-scene-ink' : 'cap-dim text-scene-ink-soft'}`}>{p.w} </span>
        ))}
      </p>
    </motion.div>
  );
}

const MOOD_FOR = { happy: 'celebrate', encourage: 'encourage', think: 'think', point: 'idle', talk: 'idle', idle: 'idle' };

/** Narrow screens: Steve as a compact strip docked at the bottom (avatar + caption + chips). */
function DockStrip({ pose, poseKey, towards, moodName, caption, speaking, settings, onSettings, mic, chips, chipsLabel, quickChips, onQuick, onAsk, onDockHeight }) {
  // Report the strip's live height (it grows with chips / long captions) so the page pads by that much.
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !onDockHeight) return undefined;
    const report = () => onDockHeight(Math.ceil(el.getBoundingClientRect().height));
    report();
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(report);
    ro?.observe(el);
    return () => { ro?.disconnect(); onDockHeight(0); };
  }, [onDockHeight]);
  return (
    <aside ref={ref} data-testid="steve-stage" data-steve-layout="dock" data-steve-pose-name={pose} data-speaking={speaking ? 'true' : 'false'}
      className="scene-surface fixed inset-x-0 bottom-0 z-50 border-t border-scene-line bg-scene-panel/95 backdrop-blur shadow-scene-lift px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
      <div className="max-w-[1240px] mx-auto flex items-start gap-3">
        <div data-scene-id="steve-stage-avatar" className="relative shrink-0 self-end">
          <StevePose pose={pose} poseKey={poseKey} towards={towards}>
            <SteveCharacter mood={moodName} size={56} />
          </StevePose>
          {speaking && !settings.muted && (
            <span className="absolute -top-1 -right-1 inline-flex h-4 w-4 items-center justify-center rounded-full bg-scene-special text-scene-on-accent shadow" title="Steve is speaking">
              <Volume2 className="h-2.5 w-2.5" />
            </span>
          )}
        </div>
        <div className="min-w-0 flex-1 max-h-40 overflow-y-auto pb-1">
          <AnimatePresence mode="wait">
            <Caption key={caption?.id ?? 'none'} caption={caption} speaking={speaking} compact />
          </AnimatePresence>
          {chips?.length > 0 && (
            <div data-scene-id="predict-chips" data-testid="predict-chips" className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-scene-frontier-ink">{chipsLabel ?? 'Your prediction'}</span>
              {chips.map((c) => (
                <button key={c.id} type="button" onClick={c.onClick} data-testid={`predict-chip-${c.id}`}
                  className="scene-tool tone-amber px-3 py-1 rounded-full border-2 border-scene-frontier/60 text-xs font-semibold text-scene-ink hover:bg-scene-frontier-fill">
                  {c.label}
                </button>
              ))}
            </div>
          )}
          {!mic.supported && quickChips?.length > 0 && (
            <div className="mt-1.5 flex flex-wrap gap-1.5" data-testid="quick-chips">
              {quickChips.map((q) => (
                <button key={q} type="button" onClick={() => onQuick(q)}
                  className="px-2.5 py-0.5 rounded-full border border-scene-line text-[11px] font-semibold text-scene-ink capitalize hover:border-scene-accent/60">{q}</button>
              ))}
            </div>
          )}
          {mic.listening && <p className="text-[11px] text-scene-wrong-ink mt-1">Listening… let go when you're done.</p>}
        </div>
        <div className="flex flex-col items-end gap-1.5 shrink-0">
          {mic.supported && (
            <button type="button" data-testid="steve-mic" data-scene-id="steve-mic"
              onPointerDown={(e) => { e.preventDefault(); mic.start(); }} onPointerUp={() => mic.stop()} onPointerLeave={() => mic.listening && mic.stop()}
              onKeyDown={(e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); mic.start(); } }}
              onKeyUp={(e) => { if (e.key === ' ' || e.key === 'Enter') mic.stop(); }}
              aria-label="Hold to talk to Steve" title="Hold to talk to Steve"
              className={`steve-btn h-10 w-10 rounded-full grid place-items-center border-2 transition-colors duration-200 ${mic.listening ? 'scene-listening bg-scene-wrong-fill border-scene-wrong text-scene-wrong-ink' : 'bg-scene-panel border-scene-special/50 text-scene-special-ink shadow-scene hover:bg-scene-special-fill'}`}>
              <Mic className="h-4 w-4" />
            </button>
          )}
          <button type="button" onClick={onAsk} data-testid="ask-steve" aria-label="Ask Steve"
            className="steve-btn h-10 w-10 grid place-items-center rounded-full border border-scene-special/40 bg-scene-special-fill text-scene-special-ink transition-colors duration-200 hover:border-scene-special">
            <MessageCircle className="h-4 w-4" />
          </button>
          <button type="button" data-testid="voice-mute" onClick={() => onSettings({ muted: !settings.muted })}
            aria-pressed={settings.muted} title={settings.muted ? 'Unmute Steve' : 'Mute Steve'}
            className="h-9 w-9 grid place-items-center rounded-full text-scene-ink-soft hover:text-scene-ink hover:bg-scene-line/40">
            {settings.muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
        </div>
      </div>
    </aside>
  );
}

export default function SteveStage({
  pose, poseKey, towards, mood, caption, speaking, settings, onSettings, mic, chips, chipsLabel, quickChips, onQuick, onAsk, onDockHeight, layout = 'side',
}) {
  const moodName = mood ?? MOOD_FOR[pose] ?? 'idle';
  if (layout === 'dock') {
    return (
      <DockStrip pose={pose} poseKey={poseKey} towards={towards} moodName={moodName} caption={caption} speaking={speaking}
        settings={settings} onSettings={onSettings} mic={mic} chips={chips} chipsLabel={chipsLabel}
        quickChips={quickChips} onQuick={onQuick} onAsk={onAsk} onDockHeight={onDockHeight} />
    );
  }
  return (
    <aside data-testid="steve-stage" data-steve-layout="side" data-steve-pose-name={pose} data-speaking={speaking ? 'true' : 'false'}
      className="flex flex-col gap-3 lg:sticky lg:top-2 self-start">
      <div className="min-h-[7.5rem] flex flex-col justify-end">
        <AnimatePresence mode="wait">
          <Caption key={caption?.id ?? 'none'} caption={caption} speaking={speaking} />
        </AnimatePresence>
      </div>

      <div className="flex items-end justify-between gap-2">
        <div data-scene-id="steve-stage-avatar" className="relative">
          <StevePose pose={pose} poseKey={poseKey} towards={towards}>
            <SteveCharacter mood={moodName} size={104} />
          </StevePose>
          {speaking && !settings.muted && (
            <span className="absolute -top-1 -right-1 inline-flex h-6 w-6 items-center justify-center rounded-full bg-scene-special text-scene-on-accent shadow" title="Steve is speaking">
              <Volume2 className="h-3.5 w-3.5" />
            </span>
          )}
        </div>
        <div className="flex flex-col items-end gap-2">
          {mic.supported ? (
            <button type="button" data-testid="steve-mic" data-scene-id="steve-mic"
              onPointerDown={(e) => { e.preventDefault(); mic.start(); }} onPointerUp={() => mic.stop()} onPointerLeave={() => mic.listening && mic.stop()}
              onKeyDown={(e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); mic.start(); } }}
              onKeyUp={(e) => { if (e.key === ' ' || e.key === 'Enter') mic.stop(); }}
              aria-label="Hold to talk to Steve" title="Hold to talk to Steve"
              className={`steve-btn h-12 w-12 rounded-full grid place-items-center border-2 transition-colors duration-200 ${mic.listening ? 'scene-listening bg-scene-wrong-fill border-scene-wrong text-scene-wrong-ink' : 'bg-scene-panel border-scene-special/50 text-scene-special-ink shadow-scene hover:bg-scene-special-fill'}`}>
              {mic.listening ? <Mic className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
            </button>
          ) : (
            <span className="inline-flex items-center gap-1 text-[11px] text-scene-ink-soft" title="This browser can't listen, so use the chips"><MicOff className="h-3.5 w-3.5" /> tap to reply</span>
          )}
          <button type="button" onClick={onAsk} data-testid="ask-steve"
            className="steve-btn chunky-r inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-scene-special/40 bg-scene-special-fill text-sm font-bold text-scene-special-ink transition-colors duration-200 hover:border-scene-special">
            <MessageCircle className="h-4 w-4" /> Ask Steve
          </button>
        </div>
      </div>

      {chips?.length > 0 && (
        <div data-scene-id="predict-chips" data-testid="predict-chips" className="rounded-2xl border border-scene-frontier/50 bg-scene-frontier/5 p-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-scene-frontier-ink mb-2">{chipsLabel ?? 'Your prediction'}</p>
          <div className="flex flex-wrap gap-2">
            {chips.map((c) => (
              <button key={c.id} type="button" onClick={c.onClick} data-testid={`predict-chip-${c.id}`}
                className="scene-tool tone-amber px-3.5 py-1.5 rounded-full border-2 border-scene-frontier/60 text-sm font-semibold text-scene-ink hover:bg-scene-frontier-fill">
                {c.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {!mic.supported && quickChips?.length > 0 && (
        <div className="flex flex-wrap gap-1.5" data-testid="quick-chips">
          {quickChips.map((q) => (
            <button key={q} type="button" onClick={() => onQuick(q)}
              className="px-3 py-1 rounded-full border border-scene-line text-xs font-semibold text-scene-ink capitalize hover:border-scene-accent/60">{q}</button>
          ))}
        </div>
      )}
      {mic.listening && <p className="text-xs text-scene-wrong-ink">Listening… let go when you're done.</p>}

      <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-scene-line/60">
        <button type="button" data-testid="voice-mute" onClick={() => onSettings({ muted: !settings.muted })}
          aria-pressed={settings.muted} title={settings.muted ? 'Unmute Steve' : 'Mute Steve'}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold text-scene-ink-soft hover:text-scene-ink hover:bg-scene-line/40">
          {settings.muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />} {settings.muted ? 'Muted' : 'Voice on'}
        </button>
        <div role="group" aria-label="How much Steve talks" className="inline-flex rounded-full border border-scene-line p-0.5 text-xs font-semibold">
          {['less', 'more'].map((t) => (
            <button key={t} type="button" data-testid={`talk-${t}`} onClick={() => onSettings({ talk: t })} aria-pressed={settings.talk === t}
              className={`px-2.5 py-0.5 rounded-full ${settings.talk === t ? 'bg-scene-special-fill text-scene-special-ink' : 'text-scene-ink-soft hover:text-scene-ink'}`}>
              Talk {t}
            </button>
          ))}
        </div>
      </div>
    </aside>
  );
}
