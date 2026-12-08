import React, { useState, useEffect } from 'react';
import { adminService } from '../../services/admin.service.js';
import { Users, BookOpen, Clock, Activity } from 'lucide-react';
import StackTable from '../../components/common/StackTable.jsx';

export default function AdminDashboardPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    fetchDashboardData();
  }, []);

  const fetchDashboardData = async () => {
    try {
      setLoading(true);
      const [overview, perf, trends] = await Promise.all([
        adminService.getOverview(),
        adminService.getPerformance(),
        adminService.getTrends()
      ]);
      setData({ overview, perf, trends });
    } catch (err) {
      setError('Failed to load dashboard data');
    } finally {
      setLoading(false);
    }
  };

  if (loading) return <div className="p-8 text-center text-slate-500">Loading Dashboard...</div>;
  if (error) return <div className="p-8 text-center text-red-500">{error}</div>;

  const { overview, perf, trends } = data;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-slate-900 dark:text-white mb-6">Admin Overview</h1>
      
      {/* Overview Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        <div className="bg-white dark:bg-slate-800 p-6 rounded-2xl border border-slate-200 dark:border-slate-700">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-slate-500 dark:text-slate-400">Total Students</p>
              <h3 className="text-2xl font-bold text-slate-900 dark:text-white mt-1">{overview.total_students || 0}</h3>
            </div>
            <div className="p-3 bg-blue-50 dark:bg-blue-900/20 text-blue-600 rounded-lg"><Users className="w-6 h-6" /></div>
          </div>
        </div>
        <div className="bg-white dark:bg-slate-800 p-6 rounded-2xl border border-slate-200 dark:border-slate-700">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-slate-500 dark:text-slate-400">Total Subjects</p>
              <h3 className="text-2xl font-bold text-slate-900 dark:text-white mt-1">{overview.total_subjects || 0}</h3>
            </div>
            <div className="p-3 bg-indigo-50 dark:bg-indigo-900/20 text-indigo-600 rounded-lg"><BookOpen className="w-6 h-6" /></div>
          </div>
        </div>
        <div className="bg-white dark:bg-slate-800 p-6 rounded-2xl border border-slate-200 dark:border-slate-700">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-slate-500 dark:text-slate-400">Quizzes Taken</p>
              <h3 className="text-2xl font-bold text-slate-900 dark:text-white mt-1">{overview.total_quizzes_taken || 0}</h3>
            </div>
            <div className="p-3 bg-cyan-50 dark:bg-positive/15 text-cyan-700 rounded-lg"><Activity className="w-6 h-6" /></div>
          </div>
        </div>
        <div className="bg-white dark:bg-slate-800 p-6 rounded-2xl border border-slate-200 dark:border-slate-700">
          <div className="flex items-center justify-between">
            <div>
              {/* Counts topic study sessions started today (learning_sessions), not signed-in devices. */}
              <p className="text-sm font-medium text-slate-500 dark:text-slate-400">Study sessions today</p>
              <h3 className="text-2xl font-bold text-slate-900 dark:text-white mt-1">{overview.active_sessions_today || 0}</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Topic study sessions started today</p>
            </div>
            <div className="p-3 bg-orange-50 dark:bg-orange-900/20 text-orange-600 rounded-lg"><Clock className="w-6 h-6" /></div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Most Difficult Topics */}
        <div className="bg-white dark:bg-slate-800 p-6 rounded-2xl border border-slate-200 dark:border-slate-700">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white mb-4">Most Difficult Topics (Avg Score &lt; 60%)</h2>
          <div className="space-y-4">
            {(perf.difficult_topics || []).map((topic, idx) => (
              <div key={idx} className="flex justify-between items-center p-4 bg-slate-50 dark:bg-slate-700/30 rounded-xl">
                <div>
                  <p className="font-medium text-slate-900 dark:text-white">{topic.name}</p>
                  <p className="text-sm text-slate-500">Avg Diagnostic Score: {parseFloat(topic.avg_score).toFixed(1)}%</p>
                </div>
              </div>
            ))}
            {!(perf.difficult_topics?.length) && <p className="text-slate-500">No difficult topics found.</p>}
          </div>
        </div>

        {/* Most Popular Resources */}
        <div className="bg-white dark:bg-slate-800 p-6 rounded-2xl border border-slate-200 dark:border-slate-700">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white mb-4">Most Popular Resources</h2>
          <div className="space-y-4">
            {(perf.popular_resources || []).map((res, idx) => (
              <div key={idx} className="flex justify-between items-center p-4 bg-slate-50 dark:bg-slate-700/30 rounded-xl">
                <div>
                  <p className="font-medium text-slate-900 dark:text-white">{res.title}</p>
                  <p className="text-sm text-slate-500">Type: {res.type} | Completions: {res.completions}</p>
                </div>
              </div>
            ))}
            {!(perf.popular_resources?.length) && <p className="text-slate-500">No popular resources found.</p>}
          </div>
        </div>
      </div>
      
      {/* Active Students */}
      <div className="bg-white dark:bg-slate-800 p-6 rounded-2xl border border-slate-200 dark:border-slate-700">
        <h2 className="text-lg font-bold text-slate-900 dark:text-white mb-4">Top Active Students</h2>
        <StackTable className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4">Name</th>
                <th className="py-3 px-4">Email</th>
                <th className="py-3 px-4">Quizzes Taken</th>
                <th className="py-3 px-4">Avg Score</th>
              </tr>
            </thead>
            <tbody>
              {(trends.active_students || []).map((student, idx) => (
                <tr key={idx} className="border-b border-slate-100 dark:border-slate-700/50">
                  <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-200">{student.name}</td>
                  <td className="py-3 px-4 text-slate-600 dark:text-slate-400"><span className="email">{student.email}</span></td>
                  <td className="py-3 px-4">{student.quizzes_taken}</td>
                  <td className="py-3 px-4">{parseFloat(student.avg_score || 0).toFixed(1)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!(trends.active_students?.length) && <p className="text-slate-500 mt-4 text-center">No active students found.</p>}
        </StackTable>
      </div>

    </div>
  );
}
