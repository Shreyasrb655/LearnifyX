/**
 * Performance thresholds — single source of truth.
 * Used by PerformanceService and RecommendationService.
 */
export const PERFORMANCE_THRESHOLDS = [
  { min: 0,  max: 39,  label: 'Needs Improvement', color: '#EF4444', level: 1 },
  { min: 40, max: 59,  label: 'Beginner',          color: '#F59E0B', level: 2 },
  { min: 60, max: 74,  label: 'Intermediate',       color: '#3B82F6', level: 3 },
  { min: 75, max: 89,  label: 'Very good',          color: '#10B981', level: 4 },
  { min: 90, max: 100, label: 'Excellent',           color: '#8B5CF6', level: 5 },
];

/**
 * Get the performance label for a given percentage score.
 */
export function getPerformanceLabel(percentage) {
  const threshold = PERFORMANCE_THRESHOLDS.find(
    (t) => percentage >= t.min && percentage <= t.max
  );
  return threshold || PERFORMANCE_THRESHOLDS[0];
}

/**
 * Difficulty levels for recommendation mapping.
 */
export const DIFFICULTY_MAP = {
  BEGINNER: { scoreMax: 50, label: 'BEGINNER' },
  INTERMEDIATE: { scoreMin: 50, scoreMax: 75, label: 'INTERMEDIATE' },
  ADVANCED: { scoreMin: 75, label: 'ADVANCED' },
};
