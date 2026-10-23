import React from 'react';
import { ChevronLeft, ChevronRight, Check } from 'lucide-react';

export default function QuizNavigation({ onPrevious, onNext, onSubmit, isFirst, isLast }) {
  return (
    <div className="flex justify-between items-center mt-8">
      <button
        onClick={onPrevious}
        disabled={isFirst}
        className={`flex items-center px-6 py-3 rounded-xl font-medium transition-colors ${
          isFirst
            ? 'opacity-50 cursor-not-allowed bg-gray-100 text-gray-400 dark:bg-gray-800 dark:text-gray-500'
            : 'bg-white text-gray-700 hover:bg-gray-50 border border-gray-200 shadow-sm dark:bg-gray-800 dark:text-gray-200 dark:border-gray-700 dark:hover:bg-gray-700'
        }`}
      >
        <ChevronLeft className="w-5 h-5 mr-2" />
        Previous
      </button>

      {!isLast ? (
        <button
          onClick={onNext}
          className="flex items-center px-6 py-3 rounded-xl font-medium bg-brand-600 text-white hover:bg-brand-700 shadow-sm transition-colors"
        >
          Next
          <ChevronRight className="w-5 h-5 ml-2" />
        </button>
      ) : (
        <button
          onClick={onSubmit}
          className="flex items-center px-6 py-3 rounded-xl font-medium btn-gradient bg-btn-primary text-btn-primary-text hover:bg-btn-primary/90 shadow-sm transition-colors"
        >
          Submit Quiz
          <Check className="w-5 h-5 ml-2" />
        </button>
      )}
    </div>
  );
}
