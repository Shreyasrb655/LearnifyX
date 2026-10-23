import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router';

export function StatCard({ title, value, subtitle }) {
  return (
    <div className="bg-card-bg border border-card-border p-6 rounded-2xl flex flex-col justify-center">
      <p className="text-sm font-medium text-text-muted mb-1">{title}</p>
      <h3 className="text-3xl font-bold text-text-main">{value}</h3>
      {subtitle && <p className="text-xs text-text-muted mt-2">{subtitle}</p>}
    </div>
  );
}

export function SubjectProgressRow({ name, progress, topicId }) {
  return (
    <div className="flex items-center justify-between p-3 rounded-xl hover:bg-card-bg/50 transition-colors group">
      <div className="flex-1 min-w-0 pr-4">
        <h4 className="text-sm font-medium text-text-main truncate mb-1">{name}</h4>
        <div className="w-full h-1.5 bg-app-bg rounded-full overflow-hidden">
          <div 
            className="h-full bg-sage-accent rounded-full transition-all duration-1000"
            style={{ width: progress + '%' }}
          />
        </div>
      </div>
      <div className="flex items-center gap-3">
        <span className="text-sm font-semibold text-text-main">{progress}%</span>
      </div>
    </div>
  );
}

export function MasteryChart({ data }) {
  return (
    <div className="bg-card-bg border border-card-border p-6 rounded-2xl">
      <h2 className="text-lg font-semibold mb-6 text-text-main">Mastery Over Time</h2>
      <div className="h-72 w-full">
        {data.length > 0 ? (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
              <defs>
                <linearGradient id="colorScore" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="var(--color-sage-accent)" stopOpacity={0.3}/>
                  <stop offset="95%" stopColor="var(--color-sage-accent)" stopOpacity={0}/>
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--color-card-border)" />
              <XAxis 
                dataKey="date" 
                axisLine={false} 
                tickLine={false} 
                tick={{ fill: 'var(--color-text-muted)', fontSize: 12 }} 
                dy={10} 
              />
              <YAxis 
                axisLine={false} 
                tickLine={false} 
                tick={{ fill: 'var(--color-text-muted)', fontSize: 12 }} 
                domain={[0, 100]} 
              />
              <Tooltip 
                contentStyle={{ backgroundColor: 'var(--color-card-bg)', borderColor: 'var(--color-card-border)', color: 'var(--color-text-main)', borderRadius: '0.75rem' }}
                itemStyle={{ color: 'var(--color-sage-accent)' }}
              />
              <Area 
                type="monotone" 
                dataKey="avg_score" 
                stroke="var(--color-sage-accent)" 
                strokeWidth={3}
                fillOpacity={1} 
                fill="url(#colorScore)" 
              />
            </AreaChart>
          </ResponsiveContainer>
        ) : (
          <div className="w-full h-full flex items-center justify-center text-text-muted">
            Not enough data to display trends. Take some quizzes!
          </div>
        )}
      </div>
    </div>
  );
}
