import { mlRequest } from '../services/mlService.js';

/**
 * GET /api/ml/health
 * Status of the internal ML service and its database connection.
 */
export const getMlHealth = async (req, res) => {
  const data = await mlRequest('/health');
  res.json({ success: true, data });
};
