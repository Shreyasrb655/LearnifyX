import React, { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router';
import { FileText, Play, BrainCircuit, RefreshCcw, AlertCircle, CheckCircle2, Clock } from 'lucide-react';
import { topicService } from '../../services/topicService.js';
import { useAuth } from '../../hooks/useAuth';
import api from '../../services/api.js';
import { API_BASE } from '../../services/apiBase.js';
import { currentToken, someoneElse, tokenOf, userOf, withToken } from '../../services/session.js';

const TopicDetailPage = () => {
  const { topicId } = useParams();
  const student = useAuth().user?.id;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [topic, setTopic] = useState(null);

  useEffect(() => {
    const loadData = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await topicService.getById(topicId);
        setTopic(res.data);
      } catch (err) {
        setError('Failed to load topic details.');
      } finally {
        setLoading(false);
      }
    };
    loadData();
  }, [topicId]);

  // Session Tracking
  useEffect(() => {
    let sessionId = null;
    const opener = currentToken(); // the study session ends with the login of the student who began it
    if (someoneElse(student, opener)) return undefined; // an old tab: it would be counted for the student who is signed in now

    const startSession = async () => {
      try {
        const res = await api.post('/sessions/start', { topic_id: topicId }, withToken(opener));
        sessionId = res.data.data.session_id;
      } catch (err) {
        console.error('Failed to start session', err);
      }
    };

    const endSession = () => {
      if (sessionId) {
        // Use keepalive for synchronous-like fire-and-forget on unmount
        fetch(`${API_BASE}/sessions/${sessionId}/end`, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${tokenOf(userOf(opener)) ?? opener}`,
            'Content-Type': 'application/json'
          },
          keepalive: true
        }).catch(err => console.error('Failed to end session', err));
      }
    };

    startSession();

    window.addEventListener('beforeunload', endSession);

    return () => {
      window.removeEventListener('beforeunload', endSession);
      endSession();
    };
  }, [topicId, student]);

  if (loading) {
    return (
      <div className="p-6 max-w-6xl mx-auto space-y-8">
        <div className="h-40 bg-gray-200 dark:bg-gray-800 animate-pulse rounded-2xl" />
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2 space-y-4">
            <div className="h-8 w-48 bg-gray-200 dark:bg-gray-800 animate-pulse rounded" />
            {[1, 2, 3].map(i => <div key={i} className="h-20 bg-gray-200 dark:bg-gray-800 animate-pulse rounded-xl" />)}
          </div>
          <div className="space-y-4">
            <div className="h-8 w-48 bg-gray-200 dark:bg-gray-800 animate-pulse rounded" />
            {[1, 2].map(i => <div key={i} className="h-32 bg-gray-200 dark:bg-gray-800 animate-pulse rounded-xl" />)}
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6 flex flex-col items-center justify-center min-h-[50vh] text-center">
        <AlertCircle className="h-12 w-12 text-red-500 mb-4" />
        <h2 className="text-xl font-semibold mb-2 dark:text-white">Error</h2>
        <p className="text-gray-600 dark:text-gray-400 mb-6">{error}</p>
        <button 
          onClick={loadData}
          className="flex items-center gap-2 px-4 py-2 bg-brand-600 text-white rounded-lg hover:bg-brand-700"
        >
          <RefreshCcw className="h-4 w-4" /> Try Again
        </button>
      </div>
    );
  }

  if (!topic) return null;

  const progressVal = topic.learning_progress
    ? Math.round(topic.learning_progress.completion_percentage)
    : 0;

  const learningResources = topic.learning_resources || [];
  const quizzes = topic.quizzes || [];

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-8">
      {/* Header */}
      <div className="bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 rounded-3xl p-8 flex flex-col md:flex-row justify-between items-start md:items-center gap-6 shadow-sm">
        <div>
          <button onClick={() => window.history.back()} className="text-sm font-medium text-brand-600 hover:text-brand-700 mb-4 inline-block">
            &larr; Back
          </button>
          <div className="flex items-center gap-3 mb-2">
            <h1 className="text-3xl font-bold text-gray-900 dark:text-white">{topic.name}</h1>
            <span className="text-xs px-2 py-1 bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-400 rounded-full font-medium">
              {topic.difficulty || 'Intermediate'}
            </span>
          </div>
          <p className="text-gray-600 dark:text-gray-400 max-w-2xl">{topic.description}</p>
        </div>
        
        <div className="w-full md:w-64 bg-gray-50 dark:bg-gray-800/50 p-4 rounded-xl border border-gray-100 dark:border-gray-800 text-center">
          <div className="text-sm text-gray-500 dark:text-gray-400 font-medium mb-2">Topic Mastery</div>
          <div className="text-4xl font-bold text-brand-600 mb-2">{progressVal}%</div>
          <div className="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-2">
            <div className="bg-brand-500 h-2 rounded-full transition-all" style={{ width: `${progressVal}%` }} />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Resources */}
        <div className="lg:col-span-2 space-y-6">
          <h2 className="text-2xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
            <FileText className="h-6 w-6 text-brand-500" /> Learning Resources
          </h2>
          
          {learningResources.length === 0 ? (
            <p className="text-gray-500 dark:text-gray-400">No resources available.</p>
          ) : (
            <div className="grid grid-cols-1 gap-4">
              {learningResources.map(resource => {
                const isCompleted = resource.is_completed === 1;
                return (
                  <div key={resource.id} className="bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 rounded-xl p-4 flex items-center justify-between hover:shadow-md transition-shadow">
                    <div className="flex items-center gap-4">
                      <div className={`p-3 rounded-lg ${isCompleted ? 'bg-cyan-50 text-cyan-700 dark:bg-positive/15' : 'bg-blue-50 text-blue-600 dark:bg-blue-900/20'}`}>
                        {resource.type === 'video' ? <Play className="h-5 w-5" /> : <FileText className="h-5 w-5" />}
                      </div>
                      <div>
                        <h4 className="font-semibold text-gray-900 dark:text-white flex items-center gap-2">
                          {resource.title}
                          {isCompleted && <CheckCircle2 className="h-4 w-4 text-positive" />}
                        </h4>
                        <div className="text-sm text-gray-500 dark:text-gray-400 flex items-center gap-3 mt-1">
                          <span className="capitalize">{resource.type}</span>
                          <span className="flex items-center gap-1"><Clock className="h-3 w-3" /> {resource.duration || 10} min</span>
                        </div>
                      </div>
                    </div>
                    <Link 
                      to={`/resources/${resource.id}`}
                      className={`px-4 py-2 rounded-lg font-medium text-sm transition-colors ${
                        isCompleted 
                          ? 'bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700' 
                          : 'bg-brand-600 text-white hover:bg-brand-700'
                      }`}
                    >
                      {isCompleted ? 'Review' : 'Start'}
                    </Link>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Quizzes */}
        <div className="space-y-6">
          <h2 className="text-2xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
            <BrainCircuit className="h-6 w-6 text-purple-500" /> Assessments
          </h2>
          
          {quizzes.length === 0 ? (
            <p className="text-gray-500 dark:text-gray-400">No quizzes available.</p>
          ) : (
            <div className="space-y-4">
              {quizzes.map(quiz => (
                <div key={quiz.id} className="bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 rounded-xl p-5 hover:border-purple-300 dark:hover:border-purple-700 transition-colors">
                  <h4 className="font-semibold text-gray-900 dark:text-white mb-2">{quiz.title}</h4>
                  
                  <div className="flex justify-between items-center text-sm text-gray-500 dark:text-gray-400 mb-4">
                    <span>Quiz Assessment</span>
                    <span className="flex items-center gap-1"><Clock className="h-3 w-3" /> {Math.round(quiz.time_limit / 60)} min</span>
                  </div>

                  <Link 
                    to={`/quizzes/${quiz.id}`}
                    className="block w-full text-center py-2 bg-purple-50 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400 font-medium rounded-lg hover:bg-purple-100 dark:hover:bg-purple-900/50 transition-colors"
                  >
                    Start Quiz
                  </Link>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default TopicDetailPage;
