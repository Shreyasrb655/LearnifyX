import React, { useState, useEffect } from 'react';
import { Link } from 'react-router';
import { Activity, BookOpen, Clock, Flame, LayoutDashboard, Radio, TrendingDown, Trophy, Users } from 'lucide-react';
import { adminService } from '../../services/admin.service.js';
import StackTable from '../../components/common/StackTable.jsx';
import { Chip, GradTile, Meter, PageHero, RankCoin, ScoreChip, Section } from '../../components/admin/AdminGame.jsx';
import { onePlace } from '../../components/admin/onePlace.js';

// Phase 15 Part 2: same data as before (overview counts, difficult topics, popular resources, top
// active students), drawn in the game style: gradient KPI tiles, ranked bars, a cleaner table.
const DIFFICULT_BELOW = 60; // matches analyticsService DIFFICULT_BELOW_PCT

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
    } catch {
      setError('Failed to load dashboard data');
    } finally {
      setLoading(false);
    }
  };

  if (loading) return <div className="p-8 text-center text-slate-500">Loading Dashboard...</div>;
  if (error) return <div className="p-8 text-center text-red-500">{error}</div>;

  const { overview, perf, trends } = data;
  const difficult = perf.difficult_topics || [];
  const resources = perf.popular_resources || [];
  const students = trends.active_students || [];
  const maxDone = Math.max(1, ...resources.map((r) => Number(r.completions) || 0));
  const maxTests = Math.max(1, ...students.map((s) => Number(s.quizzes_taken) || 0));

  return (
    <div className="space-y-6">
      <PageHero icon={LayoutDashboard} tone="blue" title="Admin overview"
        subtitle="Students, content and activity at a glance.">
        <Link to="/admin/monitor" className="game-btn game-btn-light !min-h-10 !py-2 text-sm">
          <Activity className="h-4 w-4" aria-hidden="true" /> Monitoring
        </Link>
        <Link to="/admin/live-tests" className="game-btn game-btn-light !min-h-10 !py-2 text-sm">
          <Radio className="h-4 w-4" aria-hidden="true" /> Live tests
        </Link>
      </PageHero>

      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,14rem),1fr))] gap-4">
        <GradTile label="Total students" value={overview.total_students || 0} icon={Users} tone="blue" />
        <GradTile label="Total subjects" value={overview.total_subjects || 0} icon={BookOpen} tone="violet"
          hint={`${overview.total_topics || 0} topics · ${overview.total_resources || 0} resources`} />
        <GradTile label="Topic tests taken" value={overview.total_quizzes_taken || 0} icon={Activity} tone="green"
          hint="Completed topic tests, all students" />
        {/* Counts topic study sessions started today (learning_sessions), not signed-in devices. */}
        <GradTile label="Study sessions today" value={overview.active_sessions_today || 0} icon={Clock} tone="amber"
          hint="Topic study sessions started today" />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Section icon={TrendingDown} tone="red" title="Most difficult topics"
          subtitle={`Average diagnostic score below ${DIFFICULT_BELOW}%, hardest first. The dashed line is ${DIFFICULT_BELOW}%.`}>
          {difficult.length ? (
            <ol className="space-y-4">
              {difficult.map((topic, idx) => {
                const v = parseFloat(topic.avg_score);
                return (
                  <li key={topic.id ?? idx} className="grid grid-cols-[2rem_1fr] items-center gap-3">
                    <RankCoin n={idx + 1} tone={topic.id} />
                    <div className="min-w-0">
                      <div className="flex items-baseline justify-between gap-3">
                        <p className="min-w-0 text-sm font-bold text-slate-900 dark:text-white">{topic.name}</p>
                        <span className="shrink-0 text-sm font-black tabular-nums text-red-700 dark:text-red-300">{onePlace(v)}%</span>
                      </div>
                      <div className="mt-1.5">
                        <Meter value={v} marker={DIFFICULT_BELOW} barClass="bg-gradient-to-r from-orange-500 to-red-600"
                          label={`${topic.name}: average diagnostic score ${onePlace(v)}%`} />
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          ) : <p className="text-slate-500">No difficult topics found.</p>}
        </Section>

        <Section icon={Flame} tone="amber" title="Most popular resources" subtitle="Completions by students, most first.">
          {resources.length ? (
            <ol className="space-y-4">
              {resources.map((res, idx) => (
                <li key={res.id ?? idx} className="grid grid-cols-[2rem_1fr] items-center gap-3">
                  <RankCoin n={idx + 1} tone="amber" />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                      <p className="min-w-0 text-sm font-bold text-slate-900 dark:text-white">{res.title}</p>
                      <span className="flex shrink-0 items-center gap-2">
                        <Chip tone="blue">{String(res.type).toLowerCase()}</Chip>
                        <span className="text-sm font-black tabular-nums text-slate-900 dark:text-white">{res.completions}</span>
                      </span>
                    </div>
                    <div className="mt-1.5">
                      <Meter value={res.completions} max={maxDone} barClass="bg-gradient-to-r from-amber-400 to-orange-500"
                        label={`${res.title}: ${res.completions} completions`} />
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          ) : <p className="text-slate-500">No popular resources found.</p>}
        </Section>
      </div>

      <Section icon={Trophy} tone="violet" title="Top active students" subtitle="Most topic tests completed, with their average test score.">
        <StackTable className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b-2 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">
                <th className="py-3 px-4 w-14">Rank</th>
                <th className="py-3 px-4">Student</th>
                <th className="py-3 px-4">Topic tests</th>
                <th className="py-3 px-4 text-right">Avg test score</th>
              </tr>
            </thead>
            <tbody>
              {students.map((student, idx) => (
                <tr key={student.id ?? idx} className="border-b border-slate-100 dark:border-slate-700/50">
                  <td className="py-3 px-4"><RankCoin n={idx + 1} tone={idx < 3 ? 'violet' : 'ocean'} /></td>
                  <td className="py-3 px-4">
                    <p className="font-bold text-slate-900 dark:text-slate-100">{student.name}</p>
                    <p className="text-sm text-slate-600 dark:text-slate-300"><span className="email">{student.email}</span></p>
                  </td>
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-3">
                      <span className="w-8 font-black tabular-nums text-slate-900 dark:text-white">{student.quizzes_taken}</span>
                      <div className="hidden w-full max-w-40 sm:block">
                        <Meter value={student.quizzes_taken} max={maxTests} />
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-4 text-right"><ScoreChip pct={student.avg_score} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          {!students.length && <p className="text-slate-500 mt-4 text-center">No active students found.</p>}
        </StackTable>
      </Section>
    </div>
  );
}
