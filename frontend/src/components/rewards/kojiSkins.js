// How each Koji skin (catalog in backend rewardService.js) looks. Class names are written out in
// full so Tailwind keeps them.
export const KOJI_SKIN_STYLES = {
  default: { icon: 'text-sage-accent', bubble: 'bg-sage-accent text-btn-primary-text', chip: 'border-sage-accent/40 text-sage-accent hover:bg-sage-accent/10', swatch: 'bg-sage-accent' },
  ocean: { icon: 'text-sky-400', bubble: 'bg-sky-500 text-white', chip: 'border-sky-400/40 text-sky-400 hover:bg-sky-400/10', swatch: 'bg-sky-500' },
  ember: { icon: 'text-orange-400', bubble: 'bg-orange-500 text-white', chip: 'border-orange-400/40 text-orange-400 hover:bg-orange-400/10', swatch: 'bg-orange-500' },
  violet: { icon: 'text-violet-400', bubble: 'bg-violet-500 text-white', chip: 'border-violet-400/40 text-violet-400 hover:bg-violet-400/10', swatch: 'bg-violet-500' },
  gold: { icon: 'text-amber-300', bubble: 'bg-amber-400 text-black', chip: 'border-amber-300/40 text-amber-300 hover:bg-amber-300/10', swatch: 'bg-amber-400' },
};

export const skinStyle = (key) => KOJI_SKIN_STYLES[key] ?? KOJI_SKIN_STYLES.default;
