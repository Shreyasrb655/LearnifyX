// How each Steve skin (catalog in backend rewardService.js) looks. Class names are written out in
// full so Tailwind keeps them.
export const STEVE_SKIN_STYLES = {
  default: { icon: 'text-steve-sage', bubble: 'bg-steve-sage text-steve-sage-ink', chip: 'border-steve-sage/40 text-steve-sage hover:bg-steve-sage/10', swatch: 'bg-steve-sage' },
  ocean: { icon: 'text-sky-400', bubble: 'bg-sky-500 text-white', chip: 'border-sky-400/40 text-sky-400 hover:bg-sky-400/10', swatch: 'bg-sky-500' },
  ember: { icon: 'text-orange-400', bubble: 'bg-orange-500 text-white', chip: 'border-orange-400/40 text-orange-400 hover:bg-orange-400/10', swatch: 'bg-orange-500' },
  violet: { icon: 'text-violet-400', bubble: 'bg-violet-500 text-white', chip: 'border-violet-400/40 text-violet-400 hover:bg-violet-400/10', swatch: 'bg-violet-500' },
  gold: { icon: 'text-amber-300', bubble: 'bg-amber-400 text-black', chip: 'border-amber-300/40 text-amber-300 hover:bg-amber-300/10', swatch: 'bg-amber-400' },
};

export const skinStyle = (key) => STEVE_SKIN_STYLES[key] ?? STEVE_SKIN_STYLES.default;
