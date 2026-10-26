import { skinFor } from './steveSkins';

/**
 * Unlock reveals for a submitted test's reward fields, in the order they should play:
 * level up, then skins it unlocked, then completed quests, then badges.
 * Each item has a stable id, so the same unlock is never revealed twice in a session.
 */
export function revealsFromResult(result) {
  const items = [];
  if (result.level_up) {
    const { level, xp_to_next: toNext } = result.level;
    items.push({ id: `level-${level}`, type: 'level', level, title: `Level ${level}!`, subtitle: 'You levelled up', detail: `${toNext} XP to level ${level + 1}` });
  }
  for (const skin of result.newly_unlocked_skins ?? []) {
    const { label, kind } = skinFor(skin.key);
    items.push({ id: `skin-${skin.key}`, type: 'skin', skin: skin.key, title: `${label} unlocked`, subtitle: `New look for Steve: ${kind.toLowerCase()}`, detail: 'Equip it from your profile.' });
  }
  for (const quest of result.newly_completed_quests ?? []) {
    items.push({ id: `quest-${quest.key}`, type: 'quest', title: quest.name, subtitle: 'Quest complete', detail: `${quest.description} · +${quest.xp} XP` });
  }
  for (const badge of result.newly_earned_badges ?? []) {
    items.push({ id: `badge-${badge.key}`, type: 'badge', title: badge.name, subtitle: 'New badge', detail: badge.description });
  }
  return items;
}
