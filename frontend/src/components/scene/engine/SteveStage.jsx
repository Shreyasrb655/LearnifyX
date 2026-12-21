import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Mic, MicOff, MessageCircle, Volume2, VolumeX } from 'lucide-react';
import SteveCharacter from '../../steve/SteveCharacter';
import StevePose from '../../steve/StevePose';
import { useFixedBottom } from '../../steve/fixedBottom';

// Steve inside a scene lesson: the character, his caption bubble with the spoken words lighting up,
// prediction chips, the push-to-talk mic (or tap chips where the browser can't listen), and the voice
// settings. Phase 9: his pose, mood, bubble tone and effects come only from `reaction`, which is
// reactionFor(result) from engine/reactions.js (correct = celebrate, wrong = encourage, neutral = calm).

function Caption({ caption, speaking, compact = false, clamp = false }) {
  if (!caption) return null;
  const { text, word } = caption;
  const tone = caption.tone ?? 'plain';
  // Split on spaces, keeping each word's start offset so boundary events can light words up.
  const parts = [];
  const re = /\S+/g;
  let m;
  while ((m = re.exec(text))) parts.push({ w: m[0], at: m.index });
  const lit = (p) => word >= p.at || (!speaking && word >= text.length);
  return (
    <motion.div key={caption.id} data-testid="steve-caption" data-tone={tone} initial={{ opacity: 0, y: 8, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0 }} transition={{ duration: 0.18 }} aria-live="polite"
      className={`steve-bubble tone-${tone} relative border border-scene-special/35 bg-scene-special-fill shadow-scene ${compact
        ? 'steve-bubble-left ml-2 rounded-2xl px-3 py-1 text-[15px] leading-[19px]'
        : 'steve-bubble-down rounded-[20px] px-4 py-3 text-lg leading-relaxed'}`}>
      <p className={`relative ${clamp ? 'line-clamp-2' : ''}`}>
        {parts.map((p, i) => (
          <span key={i} className={`cap-word transition-colors duration-200 ${word < 0 || lit(p) ? 'text-scene-ink' : 'cap-dim text-scene-ink-soft'}`}>{p.w} </span>
        ))}
      </p>
    </motion.div>
  );
}

/**
 * Plays a reaction's beats in order (wrong: "oops" for ~400ms, then the supportive beat). A new
 * reaction (new key) starts again from its first beat. Returns the current { pose, mood }.
 */
function useBeats(reaction, key) {
  const [i, setI] = useState(0);
  const beats = reaction?.beats ?? [{ pose: reaction?.pose ?? 'idle', mood: reaction?.mood ?? 'idle', ms: 0 }];
  const sig = `${key}|${beats.map((b) => `${b.pose}:${b.mood}:${b.ms}`).join(',')}`;
  useEffect(() => {
    setI(0);
    const timers = beats.slice(1).map((b, n) => setTimeout(() => setI(n + 1), b.ms));
    return () => timers.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);
  return beats[Math.min(i, beats.length - 1)];
}

// WRONG: a soft puff of small warm-amber hearts and sparkles beside Steve (not confetti). Stilled by
// reduced motion.
const PUFF = [
  { x: 6, y: -22, d: 0, s: 1.15, k: 'heart' },
  { x: 22, y: -12, d: 0.08, s: 0.85, k: 'spark' },
  { x: 18, y: -34, d: 0.16, s: 1, k: 'heart' },
  { x: 32, y: -26, d: 0.22, s: 0.75, k: 'spark' },
];
function HeartsPuff() {
  const reduce = useReducedMotion();
  if (reduce) return null;
  return (
    <span className="pointer-events-none absolute -right-1 top-1/2 z-10" aria-hidden data-testid="steve-hearts">
      {PUFF.map((p, i) => (
        <motion.svg key={i} viewBox="0 0 24 24" width={14 * p.s} height={14 * p.s} className="absolute"
          initial={{ x: 0, y: 0, opacity: 0, scale: 0.4 }} animate={{ x: p.x, y: p.y, opacity: [0, 1, 1, 0], scale: [0.4, 1, 1, 0.9] }}
          transition={{ duration: 1.4, delay: p.d, ease: 'easeOut', times: [0, 0.25, 0.7, 1] }}>
          {p.k === 'heart'
            ? <path d="M12 21s-7.5-4.6-9.6-9.3C.9 8.3 3 5 6.4 5c2 0 3.6 1.2 4.4 2.6h2.4C14 6.2 15.6 5 17.6 5 21 5 23.1 8.3 21.6 11.7 19.5 16.4 12 21 12 21z" fill="#F59E0B" stroke="#D97706" strokeWidth="1" />
            : <path d="M12 2l2.2 6.6L21 11l-6.8 2.4L12 20l-2.2-6.6L3 11l6.8-2.4z" fill="#FDBA74" stroke="#F59E0B" strokeWidth="1" />}
        </motion.svg>
      ))}
    </span>
  );
}

/** Narrow screens: Steve as a compact strip docked at the bottom (avatar + caption + chips). */
function DockStrip({ pose, poseKey, towards, moodName, result, puff, caption, speaking, settings, onSettings, mic, chips, chipsLabel, quickChips, onQuick, onAsk, onDockHeight }) {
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
  useFixedBottom(ref);
  // Phase 15: the strip is one slim row (60 px): Steve, his caption clamped to two lines, and the
  // mic / ask / mute buttons side by side. Tapping the caption opens the full line (and, on the
  // narrowest phones, the mute button) above the row; prediction chips get a row of their own only
  // while a prediction is open.
  // Open for one caption only: a new line from Steve closes it again.
  const captionId = caption?.id ?? 'none';
  const [openFor, setOpenFor] = useState(null);
  const open = openFor === captionId;
  const setOpen = (next) => setOpenFor((cur) => ((typeof next === 'function' ? next(cur === captionId) : next) ? captionId : null));
  const muteBtn = (extra = '') => (
    <button type="button" data-testid="voice-mute" onClick={() => onSettings({ muted: !settings.muted })}
      aria-pressed={settings.muted} title={settings.muted ? 'Unmute Steve' : 'Mute Steve'} aria-label={settings.muted ? 'Unmute Steve' : 'Mute Steve'}
      className={`h-9 w-9 shrink-0 place-items-center rounded-full text-scene-ink-soft hover:text-scene-ink hover:bg-scene-line/40 ${extra}`}>
      {settings.muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
    </button>
  );
  return (
    <aside ref={ref} data-testid="steve-stage" data-steve-layout="dock" data-fixed-bottom data-steve-pose-name={pose} data-steve-mood={moodName} data-steve-result={result} data-speaking={speaking ? 'true' : 'false'}
      className="scene-surface fixed inset-x-0 bottom-0 z-50 border-t border-scene-line bg-scene-panel/95 backdrop-blur shadow-scene-lift px-2 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))]">
      <div className="max-w-[1240px] mx-auto">
        {open && (
          <div data-testid="steve-dock-more" className="mb-1.5 flex flex-col gap-1.5">
            <div className="max-h-40 overflow-y-auto">
              <Caption key={`${caption?.id ?? 'none'}-full`} caption={caption} speaking={speaking} />
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {muteBtn('grid min-[380px]:hidden')}
              {!mic.supported && quickChips?.length > 0 && (
                <div className="flex flex-wrap gap-1.5" data-testid="quick-chips">
                  {quickChips.map((q) => (
                    <button key={q} type="button" onClick={() => onQuick(q)}
                      className="px-2.5 py-1 rounded-full border border-scene-line text-xs font-semibold text-scene-ink capitalize hover:border-scene-accent/60">{q}</button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
        {chips?.length > 0 && (
          <div data-scene-id="predict-chips" data-testid="predict-chips" className="mb-1.5 flex items-center gap-1.5 overflow-x-auto pb-0.5">
            <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wide text-scene-frontier-ink">{chipsLabel ?? 'Your prediction'}</span>
            {chips.map((c) => (
              <button key={c.id} type="button" onClick={c.onClick} data-testid={`predict-chip-${c.id}`}
                className="scene-tool tone-amber shrink-0 px-3 py-1.5 rounded-full border-2 border-scene-frontier/60 text-xs font-semibold text-scene-ink hover:bg-scene-frontier-fill">
                {c.label}
              </button>
            ))}
          </div>
        )}
        <div className="flex items-center gap-1.5 min-h-12">
          <div data-scene-id="steve-stage-avatar" className="relative shrink-0">
            <StevePose pose={pose} poseKey={poseKey} towards={towards}>
              <SteveCharacter mood={moodName} size={44} />
            </StevePose>
            {puff && <HeartsPuff key={puff} />}
            {speaking && !settings.muted && (
              <span className="absolute -top-1 -right-1 inline-flex h-4 w-4 items-center justify-center rounded-full bg-scene-special text-scene-on-accent shadow" title="Steve is speaking">
                <Volume2 className="h-2.5 w-2.5" />
              </span>
            )}
          </div>
          <div className="min-w-0 flex-1">
            {mic.listening ? (
              <p className="pl-2 text-xs font-semibold text-scene-wrong-ink">Listening… let go when you're done.</p>
            ) : caption ? (
              <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
                title={open ? 'Hide the full message' : 'Show the full message'} className="block w-full text-left">
                {!open && (
                  <AnimatePresence mode="wait">
                    <Caption key={caption.id} caption={caption} speaking={speaking} compact clamp />
                  </AnimatePresence>
                )}
                {open && <span className="pl-2 text-xs font-semibold text-scene-ink-soft">Tap to hide</span>}
              </button>
            ) : (
              !mic.supported && quickChips?.length > 0 && (
                <button type="button" onClick={() => setOpen(true)} className="pl-2 text-xs font-semibold text-scene-ink-soft">Reply to Steve</button>
              )
            )}
          </div>
          {mic.supported && (
            <button type="button" data-testid="steve-mic" data-scene-id="steve-mic"
              onPointerDown={(e) => { e.preventDefault(); mic.start(); }} onPointerUp={() => mic.stop()} onPointerLeave={() => mic.listening && mic.stop()}
              onKeyDown={(e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); mic.start(); } }}
              onKeyUp={(e) => { if (e.key === ' ' || e.key === 'Enter') mic.stop(); }}
              aria-label="Hold to talk to Steve" title="Hold to talk to Steve"
              className={`steve-btn h-10 w-10 shrink-0 rounded-full grid place-items-center border-2 transition-colors duration-200 ${mic.listening ? 'scene-listening bg-scene-wrong-fill border-scene-wrong text-scene-wrong-ink' : 'bg-scene-panel border-scene-special/50 text-scene-special-ink shadow-scene hover:bg-scene-special-fill'}`}>
              <Mic className="h-4 w-4" />
            </button>
          )}
          <button type="button" onClick={onAsk} data-testid="ask-steve" aria-label="Ask Steve"
            className="steve-btn h-10 w-10 shrink-0 grid place-items-center rounded-full border border-scene-special/40 bg-scene-special-fill text-scene-special-ink transition-colors duration-200 hover:border-scene-special">
            <MessageCircle className="h-4 w-4" />
          </button>
          {muteBtn('hidden min-[380px]:grid')}
        </div>
      </div>
    </aside>
  );
}

export default function SteveStage({
  reaction, poseKey, towards, caption, speaking, settings, onSettings, mic, chips, chipsLabel, quickChips, onQuick, onAsk, onDockHeight, layout = 'side',
}) {
  const beat = useBeats(reaction, poseKey);
  const pose = beat.pose;
  const moodName = beat.mood;
  const result = reaction?.result ?? 'neutral';
  const puff = reaction?.effects?.hearts ? poseKey : null;
  if (layout === 'dock') {
    return (
      <DockStrip pose={pose} poseKey={poseKey} towards={towards} moodName={moodName} result={result} puff={puff} caption={caption} speaking={speaking}
        settings={settings} onSettings={onSettings} mic={mic} chips={chips} chipsLabel={chipsLabel}
        quickChips={quickChips} onQuick={onQuick} onAsk={onAsk} onDockHeight={onDockHeight} />
    );
  }
  return (
    <aside data-testid="steve-stage" data-steve-layout="side" data-steve-pose-name={pose} data-steve-mood={moodName} data-steve-result={result} data-speaking={speaking ? 'true' : 'false'}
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
          {puff && <HeartsPuff key={puff} />}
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
