import { useState } from 'react';
import { motion } from 'framer-motion';
import { Eye, Layers, HardDrive, Play, Plus } from 'lucide-react';
import { ToolButton } from './sceneUi';
import { LEVELS } from './DbLevelsScene.logic';

// Intro ch2 "Three-schema architecture": three stacked levels. Tap a card, then tap the level it
// belongs to. Then change the internal level (index) and the conceptual level (new attribute) and
// see which levels care: data independence, drawn. config.case 'hospital' (Phase 4): five other cards,
// with no changes to make.

const ICONS = { external: Eye, conceptual: Layers, internal: HardDrive };

function DbLevelsScene({ state, derived, dispatch }) {
  const [held, setHeld] = useState(null);
  const CARDS = derived.cards;
  const unplaced = CARDS.filter((c) => !state.placed[c.id]);
  const place = (level) => {
    if (!held) return;
    dispatch({ type: 'place', card: held, level });
    setHeld(null);
  };
  return (
    <div className="space-y-4">
      {unplaced.length > 0 && (
        <section className="scene-card p-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-scene-ink-soft mb-2">Cards to place — tap a card, then tap its level</p>
          <div className="flex flex-wrap gap-2">
            {unplaced.map((c) => (
              <button key={c.id} type="button" data-scene-id={c.id} onClick={() => setHeld(held === c.id ? null : c.id)} aria-pressed={held === c.id}
                className={`px-3.5 py-2 rounded-xl border-2 text-sm font-semibold text-scene-ink transition-colors ${held === c.id ? 'border-scene-frontier bg-scene-frontier/10' : 'border-scene-line hover:border-scene-accent/60'}`}>
                {c.label}
              </button>
            ))}
          </div>
        </section>
      )}

      <div className="space-y-3">
        {LEVELS.map((l, i) => {
          const Icon = ICONS[l.id];
          const cards = CARDS.filter((c) => state.placed[c.id] === l.id);
          const changed = (state.indexAdded && l.id === 'internal') || (state.attrAdded && l.id === 'conceptual');
          const checked = state.checked.includes(l.id);
          return (
            <motion.button key={l.id} type="button" layout data-scene-id={`level-${l.id}`}
              onClick={() => (held ? place(l.id) : dispatch({ type: 'tapLevel', level: l.id }))}
              className={`block text-left rounded-2xl border-2 p-4 transition-colors ${checked ? 'border-scene-frontier bg-scene-frontier/10' : held ? 'border-scene-accent/60 bg-scene-accent/5' : 'border-scene-line bg-scene-panel hover:border-scene-accent/40'}`}
              style={{ marginLeft: `${i * 1.25}rem`, width: 'calc(100% - 2.5rem)' }}>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <Icon className="h-4 w-4 text-scene-accent-ink" />
                <span className="font-bold text-scene-ink">{l.name} level</span>
                <span className="text-xs text-scene-ink-soft">· {l.sub}</span>
                {changed && <motion.span initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="ml-auto text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-scene-special-fill text-scene-special-ink">changed</motion.span>}
              </div>
              <div className="mt-2 flex flex-wrap gap-2 min-h-7">
                {cards.map((c) => (
                  <motion.span key={c.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} data-scene-id={`placed-${c.id}`}
                    className="px-3 py-1 rounded-full bg-scene-accent/15 border border-scene-accent/40 text-sm font-semibold text-scene-ink">{c.label}</motion.span>
                ))}
                {l.id === 'internal' && state.indexAdded && (
                  <span className="px-3 py-1 rounded-full bg-scene-special-fill border border-scene-special/40 text-sm font-semibold text-scene-ink">NEW: hash index on dept</span>
                )}
                {l.id === 'conceptual' && state.attrAdded && (
                  <span className="px-3 py-1 rounded-full bg-scene-special-fill border border-scene-special/40 text-sm font-semibold text-scene-ink">NEW: email attribute</span>
                )}
                {cards.length === 0 && <span className="text-xs text-scene-ink-soft self-center">drop zone</span>}
              </div>
            </motion.button>
          );
        })}
      </div>

      {state.case === 'school' && <div className="scene-card edge-controls px-3 py-2.5 flex flex-wrap items-center gap-2">
        <ToolButton id="add-attr" onClick={() => dispatch({ type: 'addAttr' })} active={state.attrAdded}>
          <Plus className="h-4 w-4" /> Add email to the conceptual schema
        </ToolButton>
        <ToolButton id="run-view" onClick={() => dispatch({ type: 'keepView' })} active={state.viewKept}>
          <Play className="h-4 w-4" /> Run the toppers view
        </ToolButton>
        {state.viewKept && (
          <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }} data-scene-id="view-ok" className="text-sm font-semibold text-scene-accent-ink">
            View unchanged: name and GPA, exactly as before.
          </motion.span>
        )}
      </div>}
    </div>
  );
}

export default DbLevelsScene;
