import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useNavigate } from 'react-router';
import { AlertCircle, RotateCw } from 'lucide-react';
// Assuming a centralized axios service exists at this path
import api from '../../services/api.js'; 
import QuizHeader from '../../components/quiz/QuizHeader.jsx';
import QuestionCard from '../../components/quiz/QuestionCard.jsx';
import QuizNavigation from '../../components/quiz/QuizNavigation.jsx';

export default function QuizPage() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [quizData, setQuizData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  
  const [attemptId, setAttemptId] = useState(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState({});
  const [timeRemaining, setTimeRemaining] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);

  const timerRef = useRef(null);

  const fetchQuiz = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      
      // 1. Fetch quiz structure
      const quizRes = await api.get(`/quizzes/${id}`);
      const quiz = quizRes.data.data;
      
      // Transform database questions format to match option card structure
      const formattedQuestions = (quiz.questions || []).map(q => ({
        id: q.id,
        text: q.question_text,
        options: [
          { id: 'A', text: q.option_a },
          { id: 'B', text: q.option_b },
          { id: 'C', text: q.option_c },
          { id: 'D', text: q.option_d }
        ]
      }));

      setQuizData({
        ...quiz,
        questions: formattedQuestions
      });

      // 2. Start attempt
      const startRes = await api.post(`/quizzes/${id}/start`);
      const attempt = startRes.data.data;
      setAttemptId(attempt.id);

      // Set timer limit (allow test override or use DB time_limit in minutes)
      const urlParams = new URLSearchParams(window.location.search);
      if (urlParams.get('testTimer') === 'true') {
        setTimeRemaining(3);
      } else {
        setTimeRemaining((quiz.time_limit || 30) * 60);
      }
    } catch (err) {
      console.error(err);
      setError('Failed to load quiz. Please check your connection and try again.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    fetchQuiz();
  }, [fetchQuiz]);

  const submitQuiz = useCallback(async () => {
    if (isSubmitting || !attemptId) return;
    try {
      setIsSubmitting(true);
      if (timerRef.current) clearInterval(timerRef.current);
      
      // Format answers map to match array payload expected by backend
      const formattedAnswers = Object.entries(answers).map(([questionId, selectedOption]) => ({
        question_id: parseInt(questionId, 10),
        selected_option: selectedOption
      }));

      const payload = {
        attemptId,
        answers: formattedAnswers
      };

      await api.post(`/quizzes/${id}/submit`, payload);
      navigate(`/quizzes/attempts/${attemptId}`);
    } catch (err) {
      console.error(err);
      alert('Error submitting quiz. Please try again.');
      setIsSubmitting(false);
      startTimer();
    }
  }, [answers, id, isSubmitting, navigate, attemptId]);

  const startTimer = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = setInterval(() => {
      setTimeRemaining((prev) => {
        if (prev <= 1) {
          clearInterval(timerRef.current);
          submitQuiz();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  }, [submitQuiz]);

  useEffect(() => {
    if (quizData && !isSubmitting) {
      startTimer();
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [quizData, startTimer, isSubmitting]);

  const handleSelectOption = (optionId) => {
    if (quizData && quizData.questions) {
      const qId = quizData.questions[currentIndex].id;
      setAnswers((prev) => ({ ...prev, [qId]: optionId }));
    }
  };

  const handleNext = () => {
    if (quizData && currentIndex < quizData.questions.length - 1) {
      setCurrentIndex((prev) => prev + 1);
    }
  };

  const handlePrevious = () => {
    if (currentIndex > 0) {
      setCurrentIndex((prev) => prev - 1);
    }
  };

  const initiateSubmit = () => {
    setShowConfirmModal(true);
  };

  const confirmSubmit = () => {
    setShowConfirmModal(false);
    submitQuiz();
  };

  if (loading) {
    return (
      <div className="max-w-3xl mx-auto p-4 md:p-8 animate-pulse space-y-6">
        <div className="h-20 bg-gray-200 dark:bg-gray-800 rounded-2xl w-full"></div>
        <div className="h-64 bg-gray-200 dark:bg-gray-800 rounded-2xl w-full"></div>
        <div className="flex justify-between mt-8">
          <div className="w-32 h-12 bg-gray-200 dark:bg-gray-800 rounded-xl"></div>
          <div className="w-32 h-12 bg-gray-200 dark:bg-gray-800 rounded-xl"></div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="max-w-3xl mx-auto p-4 md:p-8 flex flex-col items-center justify-center text-center mt-20">
        <AlertCircle className="w-16 h-16 text-red-500 mb-4" />
        <h2 className="text-2xl font-bold text-gray-900 dark:text-gray-100 mb-2">Oops! Something went wrong</h2>
        <p className="text-gray-600 dark:text-gray-400 mb-6">{error}</p>
        <button
          onClick={fetchQuiz}
          className="flex items-center px-6 py-3 bg-brand-600 text-white rounded-xl hover:bg-brand-700 transition-colors"
        >
          <RotateCw className="w-5 h-5 mr-2" />
          Retry
        </button>
      </div>
    );
  }

  if (!quizData || !quizData.questions || quizData.questions.length === 0) {
    return (
      <div className="max-w-3xl mx-auto p-4 md:p-8 text-center mt-20">
        <AlertCircle className="w-16 h-16 text-yellow-500 mx-auto mb-4" />
        <h2 className="text-2xl font-bold text-gray-900 dark:text-gray-100 mb-2">Quiz is empty</h2>
        <p className="text-gray-600 dark:text-gray-400">There are no questions available for this quiz right now.</p>
        <button
          onClick={() => navigate('/dashboard')}
          className="mt-6 px-6 py-3 bg-brand-600 text-white rounded-xl hover:bg-brand-700 transition-colors"
        >
          Back to Dashboard
        </button>
      </div>
    );
  }

  const currentQuestion = quizData.questions[currentIndex];
  const selectedOption = answers[currentQuestion.id] || null;
  const answeredCount = Object.keys(answers).length;
  const totalCount = quizData.questions.length;

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900 py-8 px-4 sm:px-6">
      <div className="max-w-3xl mx-auto relative">
        <QuizHeader
          title={quizData.title}
          currentIndex={currentIndex}
          totalCount={totalCount}
          timeRemaining={timeRemaining}
        />

        <QuestionCard
          question={currentQuestion}
          selectedOption={selectedOption}
          onSelect={handleSelectOption}
        />

        <QuizNavigation
          onPrevious={handlePrevious}
          onNext={handleNext}
          onSubmit={initiateSubmit}
          isFirst={currentIndex === 0}
          isLast={currentIndex === totalCount - 1}
        />

        {/* Confirmation Modal */}
        {showConfirmModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
            <div className="bg-white dark:bg-gray-800 rounded-2xl p-6 max-w-sm w-full shadow-2xl border border-gray-200 dark:border-gray-700">
              <h3 className="text-xl font-bold text-gray-900 dark:text-white mb-4">Submit Quiz?</h3>
              <p className="text-gray-600 dark:text-gray-300 mb-6 leading-relaxed">
                Are you sure you want to submit? You have answered <strong className="text-gray-900 dark:text-white">{answeredCount}</strong> of <strong className="text-gray-900 dark:text-white">{totalCount}</strong> questions.
              </p>
              <div className="flex justify-end gap-3">
                <button
                  onClick={() => setShowConfirmModal(false)}
                  className="px-4 py-2 rounded-lg font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
                  disabled={isSubmitting}
                >
                  Cancel
                </button>
                <button
                  onClick={confirmSubmit}
                  className="px-4 py-2 rounded-lg font-medium bg-brand-600 text-white hover:bg-brand-700 transition-colors flex items-center"
                  disabled={isSubmitting}
                >
                  {isSubmitting ? (
                    <>
                      <RotateCw className="w-4 h-4 mr-2 animate-spin" />
                      Submitting...
                    </>
                  ) : (
                    'Confirm Submit'
                  )}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
