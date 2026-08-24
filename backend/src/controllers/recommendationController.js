import { catchAsync } from '../utils/catchAsync.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { RuleBasedRecommendationService } from '../recommendation/RuleBasedRecommendationService.js';

const recommendationService = new RuleBasedRecommendationService();

export const getRecommendations = catchAsync(async (req, res) => {
  await recommendationService.generateRecommendations(req.user.id);
  const data = await recommendationService.getRecommendations(req.user.id);
  ApiResponse.success(res, data, 'Recommendations fetched successfully');
});

export const dismissRecommendation = catchAsync(async (req, res) => {
  await recommendationService.dismissRecommendation(req.params.id, req.user.id);
  ApiResponse.success(res, null, 'Recommendation dismissed');
});

