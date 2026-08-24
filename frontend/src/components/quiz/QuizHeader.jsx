import React from 'react';
import { Clock } from 'lucide-react';

export default function QuizHeader({ title, currentIndex, totalCount, timeRemaining }) {
  const minutes = Math.floor(timeRemaining / 60);
  const seconds = timeRemaining % 60;
  const isLowTime = timeRemaining <= 60;
  const progress = totalCount > 0 ? ((currentIndex + 1) / totalCount) * 100 : 0;

  return (
    <div className="mb-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 sm:gap-0 mb-4">
        <h2 className="text-xl font-bold text-gray-800 dark:text-gray-100">{title}</h2>
        <div className={`flex items-center font-mono text-lg px-3 py-1 rounded-lg ${isLowTime ? 'bg-red-50 text-red-600 dark:bg-red-900/30 dark:text-red-400 animate-pulse' : 'bg-brand-50 text-brand-600 dark:bg-brand-900/30 dark:text-brand-400'}`}>
          <Clock className="w-5 h-5 mr-2" />
          <span>{minutes.toString().padStart(2, '0')}:{seconds.toString().padStart(2, '0')}</span>
        </div>
      </div>
      <div className="flex justify-between text-sm text-gray-600 dark:text-gray-400 mb-2">
        <span>Question {currentIndex + 1} of {totalCount}</span>
        <span>{Math.round(progress)}% Completed</span>
      </div>
      <div className="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-2.5">
        <div 
          className="bg-brand-600 dark:bg-brand-500 h-2.5 rounded-full transition-all duration-300 ease-out" 
          style={{ width: `${progress}%` }}
        ></div>
      </div>
    </div>
  );
}
