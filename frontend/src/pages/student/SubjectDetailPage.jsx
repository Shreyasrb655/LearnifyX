import React, { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router';
import { BookOpen, RefreshCcw, AlertCircle, CheckCircle2, Circle, ChevronRight, PlayCircle, BrainCircuit } from 'lucide-react';
import { subjectService } from '../../services/subjectService.js';

const SubjectDetailPage = () => {
  const { subjectId } = useParams();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [subject, setSubject] = useState(null);

  useEffect(() => {
    const loadData = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await subjectService.getById(subjectId);
        setSubject(res.data);
      } catch (err) {
        setError('Failed to load subject details. Please try again.');
      } finally {
        setLoading(false);
      }
    };
    loadData();
  }, [subjectId]);

  if (loading) {
    return (
      <div className="p-6 max-w-5xl mx-auto space-y-8">
        <div className="h-32 bg-gray-200 dark:bg-gray-800 animate-pulse rounded-2xl" />
        <div className="space-y-4">
          {[1, 2, 3, 4].map(i => (
            <div key={i} className="h-24 bg-gray-200 dark:bg-gray-800 animate-pulse rounded-xl" />
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6 flex flex-col items-center justify-center min-h-[50vh] text-center">
        <AlertCircle className="h-12 w-12 text-red-500 mb-4" />
        <h2 className="text-xl font-semibold mb-2 dark:text-white">Failed to Load</h2>
        <p className="text-gray-600 dark:text-gray-400 mb-6">{error}</p>
        <button 
          onClick={loadData}
          className="flex items-center gap-2 px-4 py-2 bg-brand-600 text-white rounded-lg hover:bg-brand-700 transition-colors"
        >
          <RefreshCcw className="h-4 w-4" /> Try Again
        </button>
      </div>
    );
  }

  if (!subject) return null;

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-8">
      {/* Subject Header */}
      <div className="bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 rounded-3xl p-8 relative overflow-hidden shadow-sm">
        <div className="absolute top-0 right-0 p-8 opacity-10 pointer-events-none">
          <BookOpen className="w-48 h-48 text-brand-500" />
        </div>
        
        <div className="relative z-10 max-w-2xl">
          <Link to="/subjects" className="text-sm font-medium text-brand-600 hover:text-brand-700 mb-4 inline-block">
            &larr; Back to Subjects
          </Link>
          <h1 className="text-3xl sm:text-4xl font-bold text-gray-900 dark:text-white mb-4">{subject.name}</h1>
          <p className="text-lg text-gray-600 dark:text-gray-300 mb-8">{subject.description}</p>
          
          <div className="w-full max-w-md bg-gray-100 dark:bg-gray-800 rounded-full h-3 mb-2">
            <div 
              className="bg-brand-500 h-3 rounded-full transition-all duration-500" 
              style={{ width: `${subject.progress}%` }}
            />
          </div>
          <div className="flex justify-between text-sm font-medium">
            <span className="text-gray-600 dark:text-gray-400">Course Progress</span>
            <span className="text-brand-600">{subject.progress}% Completed</span>
          </div>
        </div>
      </div>

      {/* Topics List */}
      <div>
        <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-6">Course Outline</h2>
        
        {subject.topics.length === 0 ? (
          <div className="bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 rounded-2xl p-8 text-center">
            <p className="text-gray-500 dark:text-gray-400">No topics available for this subject yet.</p>
          </div>
        ) : (
          <div className="space-y-4 relative before:absolute before:inset-0 before:ml-5 before:-translate-x-px md:before:mx-auto md:before:translate-x-0 before:h-full before:w-0.5 before:bg-gradient-to-b before:from-transparent before:via-gray-200 dark:before:via-gray-700 before:to-transparent">
            {subject.topics.map((topic, idx) => (
              <div key={topic.id} className="relative flex items-center justify-between md:justify-normal md:odd:flex-row-reverse group">
                <div className="flex items-center justify-center w-10 h-10 rounded-full border-4 border-gray-50 dark:border-gray-950 bg-white dark:bg-gray-800 shadow shrink-0 md:order-1 md:group-odd:-translate-x-1/2 md:group-even:translate-x-1/2 z-10">
                  {topic.status === 'completed' ? (
                    <CheckCircle2 className="w-5 h-5 text-green-500" />
                  ) : topic.status === 'in-progress' ? (
                    <PlayCircle className="w-5 h-5 text-brand-500" />
                  ) : (
                    <Circle className="w-5 h-5 text-gray-300 dark:text-gray-600" />
                  )}
                </div>
                
                <div className={`w-[calc(100%-4rem)] md:w-[calc(50%-2.5rem)] p-6 rounded-2xl border shadow-sm transition-all
                  ${topic.status === 'locked' 
                    ? 'bg-gray-50 dark:bg-gray-900/50 border-gray-100 dark:border-gray-800 opacity-75' 
                    : 'bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-700 hover:border-brand-300 dark:hover:border-brand-700'
                  }`}
                >
                  <div className="flex items-start justify-between mb-2">
                    <h3 className="text-lg font-bold text-gray-900 dark:text-white">{idx + 1}. {topic.name}</h3>
                    <span className={`text-xs px-2 py-1 rounded-full font-medium
                      ${topic.difficulty === 'Beginner' ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400' :
                        topic.difficulty === 'Intermediate' ? 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400' :
                        'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400'
                      }`}
                    >
                      {topic.difficulty}
                    </span>
                  </div>
                  
                  <div className="flex items-center gap-4 text-sm text-gray-500 dark:text-gray-400 mb-4">
                    <span className="flex items-center gap-1"><PlayCircle className="w-4 h-4"/> {topic.resources} Resources</span>
                    <span className="flex items-center gap-1"><BrainCircuit className="w-4 h-4"/> {topic.quizzes} Quizzes</span>
                  </div>

                  {topic.status !== 'locked' ? (
                    <Link 
                      to={`/topics/${topic.id}`}
                      className="inline-flex items-center gap-2 text-brand-600 dark:text-brand-400 font-medium hover:text-brand-700 dark:hover:text-brand-300 transition-colors"
                    >
                      {topic.status === 'completed' ? 'Review Topic' : 'Study Topic'} <ChevronRight className="w-4 h-4" />
                    </Link>
                  ) : (
                    <span className="text-sm text-gray-400 dark:text-gray-500 font-medium">Locked - Complete previous topics</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default SubjectDetailPage;
