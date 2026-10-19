import { useState, useEffect } from 'react';
import { Target, AlertCircle, RefreshCcw } from 'lucide-react';
import api from '../../services/api';
import { StatCard, SubjectProgressRow, MasteryChart } from '../../components/design/ProgressComponents';
import { Link } from 'react-router';

export default function ProgressPage() {
  const [data, setData] = useState(null);
  const [trends, setTrends] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [progRes, trendRes, overviewRes] = await Promise.all([
        api.get('/progress'),
        api.get('/performance/trends?limit=10'),
        api.get('/performance/overview')
      ]);
      
      const subjects = progRes.data.data;
      const validSubjects = subjects.filter(s => s.overall_completion > 0);
      const avgCompletion = subjects.length > 0 ? subjects.reduce((a, b) => a + b.overall_completion, 0) / subjects.length : 0;
      const overview = overviewRes.data.data;

      setData({
        overall_completion: Math.round(avgCompletion),
        average_score: Math.round(overview.overall_average),
        total_quizzes_taken: overview.quizzes_completed,
        subject_progress: subjects.map(s => ({
          subject_id: s.subject_id,
          subject_name: s.subject_name,
          completion_percentage: s.overall_completion
        }))
      });
      
      setTrends((trendRes.data.data || []).map((t, idx) => ({
        date: new Date(t.completed_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        avg_score: Math.round(t.percentage || 0)
      })).reverse()); // Reverse to chronological order (oldest to newest) for a line chart
    } catch (err) {
      setError('Failed to load progress data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  if (loading) {
    return (
      <div className="p-6 space-y-6">
        <div className="h-8 w-48 bg-card-bg animate-pulse rounded-lg" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[1, 2, 3].map(i => <div key={i} className="h-32 bg-card-bg animate-pulse rounded-2xl" />)}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 h-80 bg-card-bg animate-pulse rounded-2xl" />
          <div className="h-80 bg-card-bg animate-pulse rounded-2xl" />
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
        <button onClick={loadData} className="flex items-center gap-2 px-4 py-2 bg-sage-accent text-btn-primary-text rounded-full font-medium">
          <RefreshCcw className="h-4 w-4" /> Try Again
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto space-y-8 animate-in fade-in slide-in-from-bottom-4">
      <div>
        <h1 className="text-3xl font-extrabold text-text-main tracking-tight">Learning Progress</h1>
        <p className="text-text-muted mt-1">Track your performance and analytics across all subjects.</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <StatCard 
          title="Overall Progress" 
          value={data.overall_completion + '%'} 
          subtitle="Across all enrolled subjects"
        />
        <StatCard 
          title="Quizzes Completed" 
          value={data.total_quizzes_taken} 
          subtitle="Total assessments finished"
        />
        <StatCard 
          title="Average Score" 
          value={data.average_score + '%'} 
          subtitle="Overall mastery level"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2">
          <MasteryChart data={trends} />
        </div>
        
        <div className="bg-card-bg border border-card-border p-6 rounded-2xl flex flex-col">
          <h2 className="text-lg font-semibold mb-4 text-text-main">Subject Progress</h2>
          <div className="flex-1 space-y-2 overflow-y-auto min-h-[200px] mb-6 custom-scrollbar pr-2">
            {data.subject_progress.length > 0 ? (
              data.subject_progress.map(sub => (
                <SubjectProgressRow 
                  key={sub.subject_id} 
                  name={sub.subject_name} 
                  progress={sub.completion_percentage} 
                />
              ))
            ) : (
              <p className="text-text-muted text-sm text-center py-8">No subjects started yet.</p>
            )}
          </div>
          <Link 
            to="/dashboard"
            className="w-full py-2.5 px-4 border border-card-border rounded-full shadow-sm text-sm font-semibold text-text-main hover:bg-app-bg transition-colors text-center"
          >
            View Detailed Recommendations
          </Link>
        </div>
      </div>
    </div>
  );
}





