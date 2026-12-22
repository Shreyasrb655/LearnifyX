import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router';
import { CheckCircle2, XCircle, Clock, Trophy, ArrowRight, AlertCircle, RotateCw, BookOpen } from 'lucide-react';
import api from '../../services/api.js';

export default function QuizResultPage() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [resultData, setResultData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const fetchResult = async () => {
      try {
        setLoading(true);
        setError('');
        const response = await api.get(`/quizzes/attempts/${id}`);
        const raw = response.data.data; // unwrap API envelope
        // Map snake_case DB columns to the camelCase properties the component uses
        setResultData({
          score: raw.score,
          totalQuestions: raw.total_questions,
          correctCount: raw.correct_answers,
          wrongCount: raw.wrong_answers,
          timeTakenSeconds: raw.time_taken || 0,
          percentage: Math.round(raw.percentage) || 0,
          performanceTag: raw.percentage >= 80 ? 'Excellent' : raw.percentage >= 60 ? 'Good' : raw.percentage >= 40 ? 'Intermediate' : 'Needs Improvement',
          recommendation: null,
          reviewQuestions: (raw.answers || []).map(a => ({
            id: a.question_id,
            text: a.question_text,
            options: [
              { id: 'A', text: a.option_a },
              { id: 'B', text: a.option_b },
              { id: 'C', text: a.option_c },
              { id: 'D', text: a.option_d },
            ],
            userAnswerId: a.selected_option,
            correctOptionId: a.correct_option,
            explanation: a.explanation,
          })),
        });
      } catch (err) {
        setError('Failed to load quiz results. Please try again.');
      } finally {
        setLoading(false);
      }
    };
    fetchResult();
  }, [id]);

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto p-4 md:p-8 animate-pulse space-y-6">
        <div className="h-48 bg-gray-200 dark:bg-gray-800 rounded-3xl w-full"></div>
        <div className="h-32 bg-gray-200 dark:bg-gray-800 rounded-2xl w-full"></div>
        <div className="space-y-4">
          {[...Array(3)].map((_, i) => (
            <div key={i} className="h-40 bg-gray-200 dark:bg-gray-800 rounded-2xl w-full"></div>
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="max-w-4xl mx-auto p-4 md:p-8 flex flex-col items-center justify-center text-center mt-20">
        <AlertCircle className="w-16 h-16 text-red-500 mb-4" />
        <h2 className="text-2xl font-bold text-gray-900 dark:text-gray-100 mb-2">Could not load results</h2>
        <p className="text-gray-600 dark:text-gray-400 mb-6">{error}</p>
        <button
          onClick={fetchResult}
          className="flex items-center px-6 py-3 bg-brand-600 text-white rounded-xl hover:bg-brand-700 transition-colors"
        >
          <RotateCw className="w-5 h-5 mr-2" />
          Retry
        </button>
      </div>
    );
  }

  if (!resultData) {
    return (
      <div className="max-w-4xl mx-auto p-4 text-center mt-20">
        <AlertCircle className="w-16 h-16 text-yellow-500 mx-auto mb-4" />
        <h2 className="text-2xl font-bold text-gray-900 dark:text-gray-100">No results found</h2>
        <button onClick={() => navigate('/dashboard')} className="mt-6 px-6 py-3 bg-brand-600 text-white rounded-xl hover:bg-brand-700">Go to Home</button>
      </div>
    );
  }

  const { score, totalQuestions, correctCount, wrongCount, timeTakenSeconds, recommendation, reviewQuestions, performanceTag, percentage } = resultData;

  const getTagColor = (tag) => {
    switch (tag?.toLowerCase()) {
      case 'excellent': return 'bg-cyan-50 text-cyan-800 border-cyan-200 dark:bg-positive/15 dark:text-positive dark:border-positive/40';
      case 'good': return 'bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-900/30 dark:text-blue-400 dark:border-blue-800';
      case 'intermediate': return 'bg-yellow-100 text-yellow-800 border-yellow-200 dark:bg-yellow-900/30 dark:text-yellow-400 dark:border-yellow-800';
      default: return 'bg-gray-100 text-gray-800 border-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:border-gray-700';
    }
  };

  const formatTime = (seconds) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}m ${s}s`;
  };

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900 py-8 px-4 sm:px-6">
      <div className="max-w-4xl mx-auto space-y-8">
        
        {/* Header Navigation */}
        <div className="flex justify-between items-center">
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Quiz Results</h1>
          <button onClick={() => navigate('/dashboard')} className="text-brand-600 dark:text-brand-400 hover:underline font-medium">
            Back to Home
          </button>
        </div>

        {/* Score Card */}
        <div className="bg-white dark:bg-gray-800 rounded-3xl p-8 shadow-sm border border-gray-100 dark:border-gray-700 flex flex-col md:flex-row items-center justify-between gap-8">
          <div className="flex flex-wrap items-center gap-6">
            <div className="relative w-32 h-32 shrink-0 flex items-center justify-center rounded-full bg-brand-50 dark:bg-brand-900/20 border-[6px] border-brand-500">
              <span className="text-3xl font-bold text-brand-700 dark:text-brand-300">{percentage}%</span>
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-3 mb-2">
                <h2 className="text-3xl font-bold text-gray-900 dark:text-white">Your Score</h2>
                <span className={`px-3 py-1 rounded-full text-sm font-semibold border ${getTagColor(performanceTag)}`}>
                  {performanceTag || 'Completed'}
                </span>
              </div>
              <p className="text-gray-600 dark:text-gray-400">
                You scored <strong className="text-gray-900 dark:text-gray-100">{score}</strong> out of <strong className="text-gray-900 dark:text-gray-100">{totalQuestions}</strong> points.
              </p>
            </div>
          </div>
          
          <div className="flex flex-col gap-4 w-full md:w-auto">
            <div className="flex items-center gap-4 bg-gray-50 dark:bg-gray-700/50 p-3 rounded-xl">
              <div className="p-2 bg-cyan-50 dark:bg-positive/15 rounded-lg"><CheckCircle2 className="w-5 h-5 text-cyan-700 dark:text-positive" /></div>
              <div><p className="text-sm text-gray-500 dark:text-gray-400">Correct</p><p className="font-semibold text-gray-900 dark:text-white">{correctCount}</p></div>
            </div>
            <div className="flex items-center gap-4 bg-gray-50 dark:bg-gray-700/50 p-3 rounded-xl">
              <div className="p-2 bg-red-100 dark:bg-red-900/30 rounded-lg"><XCircle className="w-5 h-5 text-red-600 dark:text-red-400" /></div>
              <div><p className="text-sm text-gray-500 dark:text-gray-400">Incorrect</p><p className="font-semibold text-gray-900 dark:text-white">{wrongCount}</p></div>
            </div>
            <div className="flex items-center gap-4 bg-gray-50 dark:bg-gray-700/50 p-3 rounded-xl">
              <div className="p-2 bg-blue-100 dark:bg-blue-900/30 rounded-lg"><Clock className="w-5 h-5 text-blue-600 dark:text-blue-400" /></div>
              <div><p className="text-sm text-gray-500 dark:text-gray-400">Time Taken</p><p className="font-semibold text-gray-900 dark:text-white">{formatTime(timeTakenSeconds)}</p></div>
            </div>
          </div>
        </div>

        {/* Recommended Next Steps */}
        {recommendation && (
          <div className="bg-brand-50 dark:bg-brand-900/10 border border-brand-200 dark:border-brand-800 rounded-2xl p-6 flex gap-4">
            <Trophy className="w-8 h-8 text-brand-600 dark:text-brand-400 shrink-0" />
            <div>
              <h3 className="text-lg font-bold text-gray-900 dark:text-white mb-2">Recommended Next Step</h3>
              <p className="text-gray-700 dark:text-gray-300 mb-4">{recommendation.message}</p>
              {recommendation.link && (
                <Link to={recommendation.link} className="inline-flex items-center text-sm font-medium text-brand-600 dark:text-brand-400 hover:underline">
                  {recommendation.actionText || 'Continue Learning'} <ArrowRight className="w-4 h-4 ml-1" />
                </Link>
              )}
            </div>
          </div>
        )}

        {/* Question Review Section */}
        <div className="space-y-6 mt-8">
          <h3 className="text-xl font-bold text-gray-900 dark:text-white flex items-center">
            <BookOpen className="w-5 h-5 mr-2 text-brand-500" /> Detailed Review
          </h3>
          {reviewQuestions?.map((q, index) => (
            <div key={q.id} className="bg-white dark:bg-gray-800 rounded-2xl p-6 border border-gray-100 dark:border-gray-700 shadow-sm">
              <div className="mb-4">
                <span className="text-sm font-semibold text-gray-500 dark:text-gray-400 mb-1 block">Question {index + 1}</span>
                <p className="text-lg font-medium text-gray-900 dark:text-gray-100">{q.text}</p>
              </div>
              
              <div className="space-y-3 mb-6">
                {q.options.map(opt => {
                  const isSelected = q.userAnswerId === opt.id;
                  const isCorrect = q.correctOptionId === opt.id;
                  
                  let optionClass = 'border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-800 text-gray-700 dark:text-gray-300';
                  let Icon = null;

                  if (isCorrect) {
                    optionClass = 'border-positive bg-cyan-50 dark:bg-positive/15 dark:border-positive/40 text-cyan-800 dark:text-positive';
                    Icon = <CheckCircle2 className="w-5 h-5 text-cyan-700 dark:text-positive" />;
                  } else if (isSelected && !isCorrect) {
                    optionClass = 'border-red-500 bg-red-50 dark:bg-red-900/20 dark:border-red-500 text-red-900 dark:text-red-100';
                    Icon = <XCircle className="w-5 h-5 text-red-600 dark:text-red-400" />;
                  }

                  return (
                    <div key={opt.id} className={`flex items-center p-4 rounded-xl border-2 ${optionClass}`}>
                      <div className="mr-3 w-5 h-5 shrink-0">
                        {Icon || <div className="w-5 h-5 rounded-full border-2 border-gray-300 dark:border-gray-600" />}
                      </div>
                      <span>{opt.text}</span>
                      {isSelected && <span className="ml-auto text-sm font-medium italic opacity-75">Your Answer</span>}
                    </div>
                  );
                })}
              </div>
              
              {q.explanation && (
                <div className="bg-blue-50 dark:bg-blue-900/20 rounded-xl p-4 border border-blue-100 dark:border-blue-900/50">
                  <h4 className="text-sm font-bold text-blue-900 dark:text-blue-300 mb-1">Explanation</h4>
                  <p className="text-sm text-blue-800 dark:text-blue-200">{q.explanation}</p>
                </div>
              )}
            </div>
          ))}
        </div>

      </div>
    </div>
  );
}
