import { Link } from 'react-router';
import { Network, Database, Cpu, MonitorPlay, Terminal, BookOpen, Calculator, Layers, FileCode } from 'lucide-react';

const SUBJECT_THEMES = {
  'Computer Networks': { icon: Network, color: 'text-blue-500', bg: 'bg-blue-500/10' },
  'Database Management Systems': { icon: Database, color: 'text-orange-500', bg: 'bg-orange-500/10' },
  'Operating Systems': { icon: MonitorPlay, color: 'text-emerald-500', bg: 'bg-emerald-500/10' },
  'Data Structures': { icon: Layers, color: 'text-purple-500', bg: 'bg-purple-500/10' },
  'Data Structures and Applications': { icon: Layers, color: 'text-purple-500', bg: 'bg-purple-500/10' },
  'Python Programming': { icon: FileCode, color: 'text-yellow-500', bg: 'bg-yellow-500/10' },
  'Introduction to Python Programming': { icon: FileCode, color: 'text-yellow-500', bg: 'bg-yellow-500/10' },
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
        <div className={`w-12 h-12 rounded-full flex items-center justify-center ${theme.bg}`}>
          <Icon className={`w-6 h-6 ${theme.color}`} />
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
        to={`/subjects/${id}`}
        className={`mt-auto w-full py-3 px-4 rounded-full font-semibold text-sm text-center transition-colors ${btnStyle}`}
      >
        {btnText}
      </Link>
    </div>
  );
}
