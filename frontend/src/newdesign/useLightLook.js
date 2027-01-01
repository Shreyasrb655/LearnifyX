import { useLayoutEffect } from 'react';
import { NEW_DESIGN } from './flag.js';

/** Student pages only: the light colours of the new design on the whole document, and off again on leaving (admin, story lessons). */
export function useLightLook() {
  useLayoutEffect(() => { if (!NEW_DESIGN) return undefined; const c = document.documentElement.classList; c.add('nd-light', 'nd-page'); return () => c.remove('nd-light', 'nd-page'); }, []);
}
