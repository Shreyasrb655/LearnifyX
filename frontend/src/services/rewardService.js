import api from './api';

// GET returns { total_xp, current_streak, longest_streak, badges[], skins[{ key, name, xp_required, unlocked, selected }], selected_skin }.
export const rewardService = {
  get: () => api.get('/rewards').then((res) => res.data.data),
  selectSkin: (skinKey) => api.post('/rewards/skin', { skin_key: skinKey }).then((res) => res.data.data),
};
