import React from 'react';

export const ProgressBar = ({ progress, className = '', height = 'h-2', color = 'bg-brand-600' }) => {
  const clampedProgress = Math.min(100, Math.max(0, progress));
  
  return (
    <div className={`w-full bg-gray-200 dark:bg-gray-700 rounded-full overflow-hidden ${height} ${className}`}>
      <div 
        className={`${height} ${color} transition-all duration-300 ease-out`}
        style={{ width: `${clampedProgress}%` }}
        role="progressbar"
        aria-valuenow={clampedProgress}
        aria-valuemin="0"
        aria-valuemax="100"
      />
    </div>
  );
};
