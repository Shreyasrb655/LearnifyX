import { SCENES } from '../scenes/registry';

/** Chapters of a lesson's scene that the app can draw (unknown scene kinds are skipped). */
export const usableChapters = (scene) => (scene?.chapters ?? []).filter((c) => SCENES[c?.scene?.kind] && c.missions?.length);
