const fs = require('fs');

const authCard = import { Link } from 'react-router';

export function AuthCard({ title, subtitle, children, footerText, footerLinkText, footerLinkTo }) {
  return (
    <div className="min-h-screen flex items-center justify-center relative overflow-hidden bg-app-bg py-12 px-4 sm:px-6 lg:px-8">
      {/* Decorative blurred background */}
      <div 
        className="absolute inset-0 opacity-10 bg-cover bg-center"
        style={{ backgroundImage: 'url("https://images.unsplash.com/photo-1522202176988-66273c2fd55f?q=80&w=2071&auto=format&fit=crop")' }}
      ></div>
      <div className="absolute inset-0 bg-app-bg/80 backdrop-blur-sm"></div>

      <div className="relative w-full max-w-md space-y-8 bg-card-bg border border-card-border p-8 rounded-3xl shadow-2xl z-10">
        <div className="text-center">
          <h2 className="text-3xl font-extrabold text-text-main tracking-tight">LearnifyX</h2>
          <h3 className="mt-4 text-2xl font-bold text-text-main">{title}</h3>
          {subtitle && <p className="mt-2 text-sm text-text-muted">{subtitle}</p>}
        </div>

        {children}

        {(footerText || footerLinkText) && (
          <div className="mt-6 text-center">
            <p className="text-sm text-text-muted">
              {footerText}{' '}
              <Link to={footerLinkTo} className="font-medium text-sage-accent hover:text-sage-accent/80 transition-colors">
                {footerLinkText}
              </Link>
            </p>
          </div>
        )}
      </div>
    </div>
  );
};

const socialAuth = export function SocialAuthButton({ provider, icon: Icon }) {
  return (
    <button
      type="button"
      disabled
      className="w-full flex justify-center items-center gap-3 py-2.5 px-4 border border-card-border rounded-full shadow-sm bg-card-bg text-sm font-medium text-text-muted opacity-50 cursor-not-allowed transition-all"
    >
      <Icon className="h-5 w-5" />
      Sign in with {provider}
    </button>
  );
};

const stepIndicator = export function StepIndicator({ currentStep, totalSteps }) {
  return (
    <div className="flex items-center justify-center space-x-4 mb-6">
      {[...Array(totalSteps)].map((_, i) => {
        const step = i + 1;
        const isActive = step === currentStep;
        const isPast = step < currentStep;
        
        return (
          <div key={step} className="flex items-center">
            <div 
              className={\lex items-center justify-center w-8 h-8 rounded-full text-sm font-semibold transition-colors \\}
            >
              {step}
            </div>
            {step !== totalSteps && (
              <div className={\w-8 h-px mx-2 \\} />
            )}
          </div>
        );
      })}
    </div>
  );
};

const interestCheck = import { Check } from 'lucide-react';

export function InterestCheckbox({ label, isSelected, onClick }) {
  return (
    <div 
      onClick={onClick}
      className={\lex items-center justify-between p-4 rounded-xl border cursor-pointer transition-all \\}
    >
      <span className={\ont-medium \\}>{label}</span>
      <div className={\w-5 h-5 rounded flex items-center justify-center transition-colors \\}>
        {isSelected && <Check className="w-3.5 h-3.5" />}
      </div>
    </div>
  );
};

const subjectCard = import { Link } from 'react-router';
import { Network, Database, Cpu, MonitorPlay, Terminal, BookOpen, Calculator, Layers, FileCode } from 'lucide-react';

const SUBJECT_THEMES = {
  'Computer Networks': { icon: Network, color: 'text-blue-500', bg: 'bg-blue-500/10' },
  'Database Management Systems': { icon: Database, color: 'text-orange-500', bg: 'bg-orange-500/10' },
  'Operating Systems': { icon: MonitorPlay, color: 'text-emerald-500', bg: 'bg-emerald-500/10' },
  'Data Structures': { icon: Layers, color: 'text-purple-500', bg: 'bg-purple-500/10' },
  'Python Programming': { icon: FileCode, color: 'text-yellow-500', bg: 'bg-yellow-500/10' },
  'Mathematics': { icon: Calculator, color: 'text-red-500', bg: 'bg-red-500/10' },
  'Digital Logic': { icon: Cpu, color: 'text-cyan-500', bg: 'bg-cyan-500/10' },
  'Algorithms': { icon: Terminal, color: 'text-pink-500', bg: 'bg-pink-500/10' },
  'default': { icon: BookOpen, color: 'text-sage-accent', bg: 'bg-sage-accent/10' }
};

export function SubjectCard({ id, name, progress }) {
  const theme = SUBJECT_THEMES[name] || SUBJECT_THEMES['default'];
  const Icon = theme.icon;

  let btnStyle = "";
  let btnText = "";

  if (progress === 0) {
    btnStyle = "bg-card-border text-text-main hover:bg-card-border/80";
    btnText = "Start Learning";
  } else if (progress === 100) {
    btnStyle = "bg-card-border text-text-main hover:bg-card-border/80";
    btnText = "Review Material";
  } else {
    btnStyle = "bg-btn-primary text-btn-primary-text hover:bg-btn-primary/90";
    btnText = "Continue Lesson";
  }

  return (
    <div className="bg-card-bg border border-card-border p-6 rounded-3xl flex flex-col hover:border-sage-accent/50 transition-colors group">
      <div className="flex items-start justify-between mb-8">
        <div className={\w-12 h-12 rounded-full flex items-center justify-center \\}>
          <Icon className={\w-6 h-6 \\} />
        </div>
        <span className="text-xl font-bold text-text-main">{progress}%</span>
      </div>
      
      <h3 className="text-lg font-bold text-text-main mb-6 line-clamp-2 min-h-[3.5rem]">{name}</h3>
      
      <div className="w-full h-1.5 bg-app-bg rounded-full overflow-hidden mb-8">
        <div 
          className="h-full bg-sage-accent rounded-full transition-all duration-1000"
          style={{ width: progress + '%' }}
        />
      </div>

      <Link 
        to={\/subjects/\\}
        className={\mt-auto w-full py-3 px-4 rounded-full font-semibold text-sm text-center transition-colors \\}
      >
        {btnText}
      </Link>
    </div>
  );
};

const progressComps = import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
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
                  <stop offset="5%" stopColor="#9CAF88" stopOpacity={0.3}/>
                  <stop offset="95%" stopColor="#9CAF88" stopOpacity={0}/>
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#2A342A" />
              <XAxis 
                dataKey="date" 
                axisLine={false} 
                tickLine={false} 
                tick={{ fill: '#8A9086', fontSize: 12 }} 
                dy={10} 
              />
              <YAxis 
                axisLine={false} 
                tickLine={false} 
                tick={{ fill: '#8A9086', fontSize: 12 }} 
                domain={[0, 100]} 
              />
              <Tooltip 
                contentStyle={{ backgroundColor: '#1A231C', borderColor: '#2A342A', color: '#F5F5F0', borderRadius: '0.75rem' }}
                itemStyle={{ color: '#9CAF88' }}
              />
              <Area 
                type="monotone" 
                dataKey="avg_score" 
                stroke="#9CAF88" 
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
};

fs.writeFileSync('src/components/design/AuthCard.jsx', authCard, 'utf8');
fs.writeFileSync('src/components/design/SocialAuthButton.jsx', socialAuth, 'utf8');
fs.writeFileSync('src/components/design/StepIndicator.jsx', stepIndicator, 'utf8');
fs.writeFileSync('src/components/design/InterestCheckbox.jsx', interestCheck, 'utf8');
fs.writeFileSync('src/components/design/SubjectCard.jsx', subjectCard, 'utf8');
fs.writeFileSync('src/components/design/ProgressComponents.jsx', progressComps, 'utf8');
