import React from 'react';

export const LoadingSkeleton = ({ count = 1, type = 'card' }) => {
  const renderSkeleton = () => {
    switch (type) {
      case 'card':
        return (
          <div className="bg-white dark:bg-gray-800 p-6 rounded-lg border border-gray-200 dark:border-gray-700 shadow-sm animate-pulse">
            <div className="h-6 bg-gray-200 dark:bg-gray-700 rounded w-1/3 mb-4"></div>
            <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded w-full mb-2"></div>
            <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded w-5/6"></div>
          </div>
        );
      case 'list':
        return (
          <div className="flex items-center space-x-4 animate-pulse p-4">
            <div className="w-12 h-12 bg-gray-200 dark:bg-gray-700 rounded-full"></div>
            <div className="flex-1 space-y-2">
              <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded w-1/4"></div>
              <div className="h-3 bg-gray-200 dark:bg-gray-700 rounded w-1/2"></div>
            </div>
          </div>
        );
      case 'table':
        return (
          <div className="animate-pulse flex space-x-4 border-b border-gray-200 dark:border-gray-700 p-4">
            <div className="flex-1 h-4 bg-gray-200 dark:bg-gray-700 rounded"></div>
            <div className="flex-1 h-4 bg-gray-200 dark:bg-gray-700 rounded"></div>
            <div className="flex-1 h-4 bg-gray-200 dark:bg-gray-700 rounded"></div>
          </div>
        );
      default:
        return (
          <div className="animate-pulse h-8 bg-gray-200 dark:bg-gray-700 rounded w-full"></div>
        );
    }
  };

  return (
    <div className={`flex flex-col ${type === 'card' ? 'gap-6' : ''}`}>
      {Array.from({ length: count }).map((_, i) => (
        <React.Fragment key={i}>
          {renderSkeleton()}
        </React.Fragment>
      ))}
    </div>
  );
};
