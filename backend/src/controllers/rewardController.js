import { catchAsync } from '../utils/catchAsync.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { rewardService } from '../services/rewardService.js';

export const getRewards = catchAsync(async (req, res) => {
  const data = await rewardService.getRewards(req.user.id);
  ApiResponse.success(res, data, 'Rewards fetched successfully');
});

export const selectSkin = catchAsync(async (req, res) => {
  const data = await rewardService.selectSkin(req.user.id, req.body.skin_key);
  ApiResponse.success(res, data, 'Steve skin selected');
});
