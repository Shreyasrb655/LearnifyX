import React from 'react';
import { TrendingUp, Calendar, Award } from 'lucide-react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer
} from 'recharts';

const data = [
  { name: 'Jan', mastery: 25 },
  { name: 'Feb', mastery: 40 },
  { name: 'Mar', mastery: 55 },
  { name: 'Apr', mastery: 70 },
  { name: 'May', mastery: 65 },
  { name: 'Jun', mastery: 85 },
];

const ProgressPage = () => {
  return (
    <div className="w-full h-full bg-slate- text-white p-6 md:p-8 overflow-y-auto">
      
      <div className="mb-8">
        <h1 className="text-3xl font-bold mb-2">Learning Progress</h1>
        <p className="text-slate-400">Track your performance and analytics</p>
      </div>

      {/* Top Metrics */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
        <div className="bg-slate- rounded-xl p-6 border border-white/10 flex items-center gap-5">
          <div className="p-4 bg-slate-/50 text-[#ddefbb] rounded-xl">
            <TrendingUp size={28} />
          </div>
          <div>
            <div className="text-3xl font-bold text-white mb-1">72%</div>
            <div className="text-xs font-semibold text-slate-400 uppercase tracking-wide">Mastery</div>
          </div>
        </div>

        <div className="bg-slate- rounded-xl p-6 border border-white/10 flex items-center gap-5">
          <div className="p-4 bg-slate-/50 text-[#ffeeee] rounded-xl">
            <Calendar size={28} />
          </div>
          <div>
            <div className="text-3xl font-bold text-white mb-1">12 Days</div>
            <div className="text-xs font-semibold text-slate-400 uppercase tracking-wide">Streak</div>
          </div>
        </div>

        <div className="bg-slate- rounded-xl p-6 border border-white/10 flex items-center gap-5">
          <div className="p-4 bg-slate-/50 text-yellow-500 rounded-xl">
            <Award size={28} />
          </div>
          <div>
            <div className="text-3xl font-bold text-white mb-1">2450</div>
            <div className="text-xs font-semibold text-slate-400 uppercase tracking-wide">XP Earned</div>
          </div>
        </div>
      </div>

      {/* Chart */}
      <div className="bg-slate- rounded-xl p-6 border border-white/10 w-full min-h-[400px] flex flex-col">
        <h2 className="text-lg font-bold mb-6">Mastery Over Time</h2>
        <div className="flex-1 w-full relative">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 10, right: 30, left: -20, bottom: 0 }}>
              <defs>
                <linearGradient id="colorMastery" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#ffeeee" stopOpacity={0.8} />
                  <stop offset="100%" stopColor="#ddefbb" stopOpacity={0.8} />
                </linearGradient>
              </defs>
              <XAxis 
                dataKey="name" 
                axisLine={false} 
                tickLine={false} 
                tick={{ fill: '#9ca3af', fontSize: 13 }} 
                dy={10}
              />
              <YAxis 
                axisLine={false} 
                tickLine={false} 
                tick={{ fill: '#9ca3af', fontSize: 13 }}
                dx={-10}
              />
              <Tooltip 
                contentStyle={{ backgroundColor: '#111827', borderColor: 'rgba(255,255,255,0.1)', color: '#fff', borderRadius: '8px' }}
                itemStyle={{ color: '#ddefbb' }}
              />
              <Area 
                type="monotone" 
                dataKey="mastery" 
                stroke="#ddefbb" 
                strokeWidth={3}
                fillOpacity={1} 
                fill="url(#colorMastery)" 
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

    </div>
  );
};

export default ProgressPage;




