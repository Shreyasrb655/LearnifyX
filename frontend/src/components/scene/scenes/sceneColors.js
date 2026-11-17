// Scene colour tokens for SVG attributes and inline styles (the values live in ../sceneTheme.css).
// sc('active') -> 'var(--color-scene-active)'; tint('active', 30) -> that colour at 30% opacity.

export const sc = (name) => `var(--color-scene-${name})`;

export const tint = (name, pct) => `color-mix(in srgb, var(--color-scene-${name}) ${pct}%, transparent)`;

export const CONFETTI = ['done', 'active', 'frontier', 'twist', 'special'].map(sc);
