import React from 'react';
import OptionSelector from './OptionSelector.jsx';

export default function QuestionCard({ question, selectedOption, onSelect }) {
  if (!question) return null;

  return (
    <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 p-6 md:p-8">
      <h3 className="text-2xl font-medium text-gray-900 dark:text-white leading-snug">
        {question.text}
      </h3>
      <OptionSelector
        options={question.options}
        selectedOption={selectedOption}
        onSelect={onSelect}
      />
    </div>
  );
}
