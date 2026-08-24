import React from 'react';
import { Circle, CheckCircle2 } from 'lucide-react';

export default function OptionSelector({ options, selectedOption, onSelect }) {
  if (!options || options.length === 0) return null;

  return (
    <div className="space-y-3 mt-6">
      {options.map((option) => {
        const isSelected = selectedOption === option.id;
        return (
          <button
            key={option.id}
            onClick={() => onSelect(option.id)}
            className={`w-full flex items-center p-4 rounded-xl border-2 text-left transition-all duration-200 ${
              isSelected
                ? 'border-brand-500 bg-brand-50 text-brand-900 dark:bg-brand-900/20 dark:text-brand-100 dark:border-brand-400'
                : 'border-gray-200 hover:border-brand-200 hover:bg-gray-50 text-gray-700 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800'
            }`}
          >
            {isSelected ? (
              <CheckCircle2 className="w-6 h-6 text-brand-600 dark:text-brand-400 mr-3 shrink-0" />
            ) : (
              <Circle className="w-6 h-6 text-gray-400 mr-3 shrink-0 transition-colors" />
            )}
            <span className="text-lg leading-relaxed">{option.text}</span>
          </button>
        );
      })}
    </div>
  );
}
