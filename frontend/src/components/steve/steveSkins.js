import SteveArt from './skins/SteveArt';
import ByteArt from './skins/ByteArt';
import PipArt from './skins/PipArt';
import SageArt from './skins/SageArt';
import NovaArt from './skins/NovaArt';
import EmberArt from './skins/EmberArt';

/**
 * The Steve skin catalog: one entry per character design. Whatever the skin, the character is
 * always called Steve; `label` only names the look in the picker.
 * Keys match the backend catalog (rewardService.js STEVE_SKINS), which owns the XP unlock gate.
 * Art draws the character for a mood; steve.css animates it, with per-skin extras keyed on data-skin.
 * `look` holds the chat accents. Class names are written out in full so Tailwind keeps them.
 */
export const STEVE_SKINS = [
  {
    key: 'default', label: 'Steve', kind: 'Open-book sprite', Art: SteveArt,
    look: { icon: 'text-accent-ink', bubble: 'bg-sage-accent text-btn-primary-text', chip: 'border-sage-accent/40 text-accent-ink hover:bg-sage-accent/10', tint: 'bg-sage-accent/10' },
  },
  {
    key: 'byte', label: 'Byte', kind: 'Boxy robot', Art: ByteArt,
    look: { icon: 'text-cyan-300', bubble: 'bg-cyan-400 text-slate-950', chip: 'border-cyan-300/40 text-cyan-300 hover:bg-cyan-300/10', tint: 'bg-cyan-400/10' },
  },
  {
    key: 'pip', label: 'Pip', kind: 'Curious fox', Art: PipArt,
    look: { icon: 'text-orange-400', bubble: 'bg-orange-500 text-white', chip: 'border-orange-400/40 text-orange-400 hover:bg-orange-400/10', tint: 'bg-orange-500/10' },
  },
  {
    key: 'sage', label: 'Sage', kind: 'Wise owl', Art: SageArt,
    look: { icon: 'text-amber-300', bubble: 'bg-amber-400 text-amber-950', chip: 'border-amber-300/40 text-amber-300 hover:bg-amber-300/10', tint: 'bg-amber-400/10' },
  },
  {
    key: 'nova', label: 'Nova', kind: 'Shooting star', Art: NovaArt,
    look: { icon: 'text-pink-300', bubble: 'bg-pink-400 text-pink-950', chip: 'border-pink-300/40 text-pink-300 hover:bg-pink-300/10', tint: 'bg-pink-400/10' },
  },
  {
    key: 'ember', label: 'Ember', kind: 'Flame sprite', Art: EmberArt,
    look: { icon: 'text-red-400', bubble: 'bg-red-500 text-white', chip: 'border-red-400/40 text-red-400 hover:bg-red-400/10', tint: 'bg-red-500/10' },
  },
];

export const DEFAULT_SKIN_KEY = 'default';

/** Catalog entry for a key; unknown or retired keys fall back to Steve. */
export const skinFor = (key) => STEVE_SKINS.find((s) => s.key === key) ?? STEVE_SKINS[0];
