import { Bot, Power } from 'lucide-react';
import { ToolButton } from './sceneUi';
import { SLOTS, SLOT_NAME } from './AgentPeasScene.logic';

// Intelligent Agents ch1 "PEAS": tap a card, then the slot it belongs in. Once all eight are placed,
// switch the robot on: the room goes dark except the one square its dirt sensor can read.
// config.agent 'taxi' (Phase 4): the same slots for a self-driving taxi, with no switch.

const SLOT_TONE = { P: 'border-scene-frontier/60', E: 'border-scene-done/50', A: 'border-scene-active/60', S: 'border-scene-special/60' };

function AgentPeasScene({ state, derived, dispatch }) {
  const CARDS = derived.cards;
  const free = CARDS.filter((c) => !state.placed[c.id]);
  return (
    <div className="space-y-4">
      <div className="scene-card p-3" data-scene-id="cards">
        <p className="text-xs font-semibold uppercase tracking-wide text-scene-ink-soft mb-2">Cards · tap one, then tap its slot</p>
        <div className="flex flex-wrap gap-2 min-h-[2.75rem]">
          {free.map((c) => (
            <button key={c.id} type="button" data-scene-id={`card-${c.id}`} onClick={() => dispatch({ type: 'select', card: c.id })}
              className={`rounded-xl border-2 px-3 py-2 text-sm font-semibold transition-colors ${state.selected === c.id ? 'border-scene-accent bg-scene-accent/20 text-scene-ink' : 'border-scene-line bg-scene-canvas text-scene-ink hover:border-scene-accent/60'}`}>
              {c.label}
            </button>
          ))}
          {free.length === 0 && <p className="text-sm text-scene-ink-soft self-center">Every card is placed.</p>}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {SLOTS.map((slot) => (
          <button key={slot} type="button" data-scene-id={`slot-${slot}`} onClick={() => dispatch({ type: 'place', slot })}
            className={`text-left rounded-2xl border-2 border-dashed ${SLOT_TONE[slot]} bg-scene-panel p-3 min-h-[7.5rem] hover:bg-scene-canvas/60 transition-colors`}>
            <p className="font-mono text-2xl font-black text-scene-ink">{slot}</p>
            <p className="text-xs font-semibold uppercase tracking-wide text-scene-ink-soft">{SLOT_NAME[slot]}</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {CARDS.filter((c) => state.placed[c.id] === slot).map((c) => (
                <span key={c.id} className="rounded-lg bg-scene-canvas px-2 py-1 text-xs font-semibold text-scene-ink">{c.label}</span>
              ))}
            </div>
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-start gap-4">
        {state.agent === 'robot' && <ToolButton id="btn-on" active={state.on} onClick={() => dispatch({ type: 'switchOn' })}><Power className="h-4 w-4" /> Switch the robot on</ToolButton>}
        <span className="text-sm text-scene-ink-soft self-center">{derived.placedCount} of {CARDS.length} cards placed</span>
      </div>

      {state.on && (
        <div className="scene-card p-3" data-scene-id="room-view">
          <p className="text-xs font-semibold uppercase tracking-wide text-scene-ink-soft mb-2">What the robot perceives right now</p>
          <div className="grid grid-cols-6 gap-1 max-w-sm">
            {Array.from({ length: 24 }, (_, i) => {
              const here = i === 8;
              return (
                <div key={i} className={`aspect-square rounded-md grid place-items-center ${here ? 'bg-scene-sand border-2 border-scene-frontier' : 'bg-scene-neutral/45 border border-scene-line'}`}>
                  {here && <Bot className="h-5 w-5 text-scene-active-ink" />}
                </div>
              );
            })}
          </div>
          <p className="mt-2 font-mono text-sm text-scene-ink">percept = [dirty, no bump] · everything else is dark</p>
        </div>
      )}
    </div>
  );
}

export default AgentPeasScene;
