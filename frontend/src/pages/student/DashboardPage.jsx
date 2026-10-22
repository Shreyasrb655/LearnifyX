import React, { useState, useEffect } from 'react';
import { Link } from 'react-router';
import { 
  BookOpen, Clock, Award, Activity, 
  RefreshCcw, AlertCircle, ChevronRight, PlayCircle 
} from 'lucide-react';
import { 
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, ResponsiveContainer,
  BarChart, Bar
} from 'recharts';
import api from '../../services/api.js';
import EvaluationGateCard from '../../components/assessment/EvaluationGateCard';

const DashboardPage = () => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [data, setData] = useState(null);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [overviewRes, topicsRes, trendsRes, recsRes, progRes] = await Promise.all([
        api.get('/performance/overview'),
        api.get('/performance/topics'),
        api.get('/performance/trends'),
        api.get('/recommendations'),
        api.get('/progress')
      ]);

      const overview = overviewRes.data.data || { overall_average: 0, best_score: 0, quizzes_completed: 0, total_learning_time: 0 };
      const topicsData = topicsRes.data.data || [];
      const trendsData = trendsRes.data.data || [];
      const recsData = recsRes.data.data || [];
      
      const subjects = progRes.data.data || [];
      const avgCompletion = subjects.length > 0 ? subjects.reduce((a, b) => a + b.overall_completion, 0) / subjects.length : 0;

      setData({
        metrics: {
          progress: Math.round(avgCompletion) || 0,
          avgScore: Math.round(overview.overall_average) || 0,
          quizzes: overview.quizzes_completed || 0,
          studyTime: overview.total_learning_time 
            ? overview.total_learning_time < 60 
              ? `${overview.total_learning_time}s` 
              : `${Math.floor(overview.total_learning_time / 60)}m`
            : '0m'
        },
        performance: trendsData.map((t, idx) => ({
          name: `Attempt ${idx + 1}`,
          score: Math.round(t.percentage || 0)
        })),
        topicPerformance: topicsData.map(t => ({
          topic: t.topic_name,
          score: Math.round(t.average_score || 0)
        })),
        recommendations: recsData.map(r => ({
          id: r.id.toString(),
          title: r.resource_title || r.topic_name,
          type: r.recommendation_type,
          reason: r.reason,
          difficulty: r.difficulty || 'BEGINNER',
          topicId: r.topic_id.toString()
        })),
        recent: trendsData.slice(0, 5).map(t => ({
          id: t.attempt_id.toString(),
          title: t.quiz_title,
          type: 'quiz',
          date: t.completed_at ? new Date(t.completed_at).toLocaleDateString() : 'N/A'
        }))
      });
      setLoading(false);
    } catch (err) {
      if (err.response?.status === 401) return;
      setError('Failed to load dashboard data. Please try again later.');
      setLoading(false);
    }
  };

  const handleDismiss = async (recId) => {
    try {
      console.log('Dismissing:', recId);
      await api.post(`/recommendations/${recId}/dismiss`);
      setData(prev => {
        const next = prev.recommendations.filter(r => r.id !== recId);
        console.log('Filtered:', next.length, 'from', prev.recommendations.length);
        return {
          ...prev,
          recommendations: next
        };
      });
    } catch (err) {
      console.error('Failed to dismiss recommendation', err);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  if (loading) {
    return (
      <div className="p-6 space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map(i => (
            <div key={i} className="h-28 bg-slate-200 dark:bg-slate-700 animate-pulse rounded-xl" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="h-80 bg-slate-200 dark:bg-slate-700 animate-pulse rounded-xl" />
          <div className="h-80 bg-slate-200 dark:bg-slate-700 animate-pulse rounded-xl" />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6 flex flex-col items-center justify-center min-h-[50vh] text-center">
        <AlertCircle className="h-12 w-12 text-red-500 mb-4" />
        <h2 className="text-xl font-semibold mb-2 text-text-main">Oops! Something went wrong</h2>
        <p className="text-text-muted mb-6">{error}</p>
        <button 
          onClick={loadData}
          className="flex items-center gap-2 px-4 py-2 bg-sage-accent text-btn-primary-text rounded-full font-medium"
        >
          <RefreshCcw className="h-4 w-4" /> Try Again
        </button>
      </div>
    );
  }

  if (!data) return null;

  return (
    <div className="p-6 space-y-8 max-w-7xl mx-auto animate-in fade-in slide-in-from-bottom-4">
      <div className="flex items-center justify-between">
        <h1 className="text-3xl font-extrabold text-text-main tracking-tight">Welcome Back!</h1>
      </div>

      <EvaluationGateCard />

      {/* Metrics Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <MetricCard title="Overall Progress" value={`${data.metrics.progress}%`} icon={<Activity />} color="text-blue-500" />
        <MetricCard title="Average Score" value={`${data.metrics.avgScore}%`} icon={<Award />} color="text-sage-accent" />
        <MetricCard title="Quizzes Completed" value={data.metrics.quizzes} icon={<BookOpen />} color="text-purple-500" />
        <MetricCard title="Study Time" value={data.metrics.studyTime} icon={<Clock />} color="text-orange-500" />
      </div>

      {/* Charts Section */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-card-bg border border-card-border p-6 rounded-2xl">
          <h2 className="text-lg font-semibold mb-4 text-text-main">Quiz Score Trends</h2>
          <div className="h-64">
            {data.performance.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data.performance}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#2A342A" vertical={false} />
                  <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: '#8A9086', fontSize: 12 }} dy={10} />
                  <YAxis axisLine={false} tickLine={false} tick={{ fill: '#8A9086', fontSize: 12 }} domain={[0, 100]} />
                  <RechartsTooltip contentStyle={{ backgroundColor: '#1A231C', borderColor: '#2A342A', color: '#F5F5F0', borderRadius: '0.75rem' }} />
                  <Line type="monotone" dataKey="score" stroke="#9CAF88" strokeWidth={3} dot={{r: 4, fill: '#9CAF88', strokeWidth: 0}} />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <div className="w-full h-full flex items-center justify-center text-text-muted">
                Not enough data yet. Complete some quizzes!
              </div>
            )}
          </div>
        </div>
        
        <div className="bg-card-bg border border-card-border p-6 rounded-2xl">
          <h2 className="text-lg font-semibold mb-4 text-text-main">Topic Performance</h2>
          <div className="h-64">
            {data.topicPerformance.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.topicPerformance}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#2A342A" vertical={false} />
                  <XAxis dataKey="topic" axisLine={false} tickLine={false} tick={{ fill: '#8A9086', fontSize: 12 }} dy={10} />
                  <YAxis axisLine={false} tickLine={false} tick={{ fill: '#8A9086', fontSize: 12 }} domain={[0, 100]} />
                  <RechartsTooltip contentStyle={{ backgroundColor: '#1A231C', borderColor: '#2A342A', color: '#F5F5F0', borderRadius: '0.75rem' }} />
                  <Bar dataKey="score" fill="#9CAF88" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="w-full h-full flex items-center justify-center text-text-muted">
                No topic data available. Complete some topics!
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Section */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Recommendations */}
        <div className="lg:col-span-2 bg-card-bg border border-card-border p-6 rounded-2xl">
          <h2 className="text-lg font-semibold mb-4 text-text-main flex items-center gap-2">
            <Award className="h-5 w-5 text-sage-accent" /> Recommended For You
          </h2>
          {data.recommendations.length === 0 ? (
            <p className="text-text-muted text-sm">No recommendations at this time.</p>
          ) : (
            <div className="space-y-4">
              {data.recommendations.map(rec => (
                <div key={rec.id} className="flex items-center justify-between p-4 rounded-xl border border-card-border hover:border-sage-accent/50 hover:-translate-y-1 transition-all group">
                  <div className="flex items-center gap-3">
                    {rec.type === 'RESOURCE' ? <PlayCircle className="text-blue-500" /> : <BookOpen className="text-purple-500" />}
                    <div>
                      <h4 className="font-medium text-text-main">{rec.title}</h4>
                      <p className="text-sm text-text-muted capitalize">{rec.type.toLowerCase().replace('_', ' ')} - {rec.difficulty}</p>
                      <p className="text-xs text-text-muted opacity-70 italic">{rec.reason}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-4">
                    <Link to={`/topics/${rec.topicId}`} className="text-sage-accent hover:text-btn-primary text-sm font-medium flex items-center">
                      Start <ChevronRight className="h-4 w-4 ml-1" />
                    </Link>
                    <button 
                      onClick={() => handleDismiss(rec.id)}
                      aria-label="Dismiss recommendation"
                      className="text-text-muted hover:text-red-500 transition-colors"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Activity */}
        <div className="bg-card-bg border border-card-border p-6 rounded-2xl">
          <h2 className="text-lg font-semibold mb-4 text-text-main flex items-center gap-2">
            <Clock className="h-5 w-5 text-sage-accent" /> Recent Activity
          </h2>
          {data.recent.length === 0 ? (
            <p className="text-text-muted text-sm">No recent activity.</p>
          ) : (
            <div className="space-y-6 relative before:absolute before:inset-0 before:ml-2 before:-translate-x-px md:before:mx-auto md:before:translate-x-0 before:h-full before:w-0.5 before:bg-card-border">
              {data.recent.map((item, idx) => (
                <div key={item.id} className="relative flex items-center justify-between md:justify-normal md:odd:flex-row-reverse group is-active">
                  <div className="flex items-center justify-center w-4 h-4 rounded-full border-2 border-sage-accent bg-app-bg shrink-0 md:order-1 md:group-odd:-translate-x-1/2 md:group-even:translate-x-1/2"></div>
                  <div className="w-[calc(100%-2rem)] md:w-[calc(50%-1.5rem)] p-3 rounded-lg border border-card-border bg-app-bg/50 hover:-translate-y-1 transition-all shadow-sm">
                    <div className="flex items-center justify-between mb-1">
                      <div className="font-bold text-text-main text-sm">{item.title}</div>
                      <time className="text-xs font-medium text-sage-accent">{item.date}</time>
                    </div>
                    <div className="text-text-muted text-xs capitalize">{item.type}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

const MetricCard = ({ title, value, icon, color }) => (
  <div className="bg-card-bg border border-card-border p-6 rounded-2xl flex items-center gap-4 hover:-translate-y-1 relative overflow-hidden group transition-all">
    {/* Decorative gradient blob */}
    <div className={`absolute -right-6 -top-6 w-24 h-24 bg-current opacity-5 blur-2xl rounded-full ${color}`} />
    
    <div className={`p-4 rounded-xl bg-app-bg/50 shadow-sm ${color} transition-transform group-hover:scale-110`}>
      {icon}
    </div>
    <div>
      <p className="text-sm text-text-muted font-medium">{title}</p>
      <h3 className="text-2xl font-bold text-text-main">{value}</h3>
    </div>
  </div>
);

export default DashboardPage;




