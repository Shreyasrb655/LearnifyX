import api from './api';

// GET returns { total_xp, current_streak, longest_streak, badges[], skins[{ key, name, level_required, xp_required, unlocked, selected }],
//   selected_skin, level{ level, level_xp, next_level_xp, xp_to_next, progress_pct }, level_curve[], quests[{ key, name, target, progress, xp, completed }] }.
export const rewardService = {
  get: () => api.get('/rewards').then((res) => res.data.data),
  selectSkin: (skinKey) => api.post('/rewards/skin', { skin_key: skinKey }).then((res) => res.data.data),
};
