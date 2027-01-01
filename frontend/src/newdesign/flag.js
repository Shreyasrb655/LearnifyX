// The new design is off unless the build or the dev server is started with VITE_NEW_DESIGN=on.
export const NEW_DESIGN = import.meta.env.VITE_NEW_DESIGN === 'on';
