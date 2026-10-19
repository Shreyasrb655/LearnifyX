const fs = require('fs');

const sidebarContent = import { Link, useLocation } from 'react-router';
import { BookOpen, Target, User, Home, LogOut, ChevronRight } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';

export function StudentSidebar({ isOpen, setIsOpen }) {
  const location = useLocation();
  const { logout, user } = useAuth();
  
  const navItems = [
    { name: 'Dashboard', icon: Home, path: '/dashboard' },
    { name: 'Subjects', icon: BookOpen, path: '/subjects' },
    { name: 'Progress Report', icon: Target, path: '/progress' },
    { name: 'Profile', icon: User, path: '/profile' }
  ];

  return (
    <>
      {isOpen && (
        <div 
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-40 lg:hidden"
          onClick={() => setIsOpen(false)}
        />
      )}

      <aside className={\ixed inset-y-0 left-0 z-50 w-64 bg-sidebar-bg border-r border-card-border transform transition-transform duration-300 lg:translate-x-0 lg:static lg:inset-0 \\}>
        <div className="p-6 border-b border-card-border flex items-center justify-between">
          <Link to="/dashboard" className="flex items-center gap-2 group">
            <div className="w-8 h-8 rounded-lg bg-sage-accent flex items-center justify-center shadow-lg group-hover:scale-105 transition-transform">
              <span className="text-btn-primary-text font-bold text-xl leading-none">L</span>
            </div>
            <span className="text-xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-text-main to-text-muted">LearnifyX</span>
          </Link>
        </div>
        
        <nav className="p-4 space-y-2 h-[calc(100vh-160px)] overflow-y-auto custom-scrollbar">
          {navItems.map((item) => {
            const isActive = location.pathname.startsWith(item.path);
            return (
              <Link
                key={item.name}
                to={item.path}
                className={\lex items-center gap-3 px-4 py-3 rounded-xl transition-all group \\}
              >
                <item.icon className={\h-5 w-5 \\} />
                <span className="font-medium">{item.name}</span>
                {isActive && <ChevronRight className="h-4 w-4 ml-auto opacity-50" />}
              </Link>
            );
          })}
        </nav>

        <div className="absolute bottom-0 w-full p-4 border-t border-card-border bg-sidebar-bg">
          <div className="flex items-center gap-3 px-4 py-3 mb-2 rounded-xl bg-card-bg border border-card-border">
            <div className="w-8 h-8 rounded-full bg-sage-accent/20 flex items-center justify-center text-sage-accent font-bold">
              {user?.name?.[0]?.toUpperCase() || 'U'}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-text-main truncate">{user?.name}</p>
              <p className="text-xs text-text-muted truncate">{user?.email}</p>
            </div>
          </div>
          <button
            onClick={logout}
            className="flex items-center gap-3 px-4 py-2 w-full rounded-xl text-text-muted hover:bg-red-500/10 hover:text-red-400 transition-colors"
          >
            <LogOut className="h-5 w-5" />
            <span className="font-medium">Sign Out</span>
          </button>
        </div>
      </aside>
    </>
  );
};

const layoutContent = import { useState } from 'react';
import { Outlet } from 'react-router';
import { Menu, Bell } from 'lucide-react';
import { StudentSidebar } from '../components/StudentSidebar';

export function StudentLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <div className="min-h-screen flex bg-app-bg text-text-main">
      <StudentSidebar isOpen={sidebarOpen} setIsOpen={setSidebarOpen} />

      <main className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <header className="h-16 bg-app-bg border-b border-card-border flex items-center justify-between px-4 lg:px-8 z-10">
          <div className="flex items-center gap-4 lg:hidden">
            <button 
              onClick={() => setSidebarOpen(true)}
              className="p-2 -ml-2 rounded-lg text-text-muted hover:bg-card-bg hover:text-text-main transition-colors"
            >
              <Menu className="h-6 w-6" />
            </button>
          </div>
          
          <div className="flex-1" />
          
          <div className="flex items-center gap-4">
            <button className="p-2 rounded-full text-text-muted hover:bg-card-bg hover:text-text-main transition-colors relative">
              <Bell className="h-5 w-5" />
              <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-sage-accent rounded-full border-2 border-app-bg"></span>
            </button>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto p-4 lg:p-8 custom-scrollbar">
          <Outlet />
        </div>
      </main>
    </div>
  );
};

const progPage = import { useState, useEffect } from 'react';
import { Target, AlertCircle, RefreshCcw } from 'lucide-react';
import { api } from '../../services/api';
import { StatCard, SubjectProgressRow, MasteryChart } from '../design/ProgressComponents';
import { Link } from 'react-router';

export function ProgressPage() {
  const [data, setData] = useState(null);
  const [trends, setTrends] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [progRes, trendRes] = await Promise.all([
        api.get('/progress/summary'),
        api.get('/performance/trends?days=30')
      ]);
      setData(progRes.data.data);
      setTrends(trendRes.data.data);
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
};

const subPage = import { useState, useEffect } from 'react';
import { BookOpen, AlertCircle, RefreshCcw, ChevronDown } from 'lucide-react';
import { api } from '../../services/api';
import { SubjectCard } from '../design/SubjectCard';

export function SubjectsPage() {
  const [subjects, setSubjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadSubjects = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/subjects');
      setSubjects(res.data.data);
    } catch (err) {
      setError('Failed to load subjects. Please try again later.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSubjects();
  }, []);

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto space-y-6">
        <div className="h-8 w-48 bg-card-bg animate-pulse rounded-lg" />
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2, 3, 4, 5, 6].map(i => (
            <div key={i} className="h-64 bg-card-bg border border-card-border animate-pulse rounded-3xl" />
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] text-center">
        <AlertCircle className="h-12 w-12 text-red-500 mb-4" />
        <h2 className="text-xl font-semibold mb-2 text-text-main">Oops! Something went wrong</h2>
        <p className="text-text-muted mb-6">{error}</p>
        <button onClick={loadSubjects} className="flex items-center gap-2 px-4 py-2 bg-sage-accent text-btn-primary-text rounded-full font-medium transition-colors">
          <RefreshCcw className="h-4 w-4" /> Try Again
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto space-y-8 animate-in fade-in slide-in-from-bottom-4">
      <div className="flex items-center justify-between">
        <h1 className="text-3xl font-extrabold text-text-main tracking-tight">My Subjects</h1>
        
        <div className="flex items-center gap-2 bg-card-bg border border-card-border px-4 py-2 rounded-full text-sm font-medium text-text-main select-none cursor-default">
          All Subjects
          <ChevronDown className="h-4 w-4 text-text-muted" />
        </div>
      </div>

      {subjects.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {subjects.map((sub) => (
            <SubjectCard 
              key={sub.id} 
              id={sub.id} 
              name={sub.name} 
              progress={sub.avg_completion || 0} 
            />
          ))}
        </div>
      ) : (
        <div className="text-center py-16 bg-card-bg border border-card-border rounded-3xl">
          <BookOpen className="h-12 w-12 text-text-muted mx-auto mb-4" />
          <h3 className="text-lg font-semibold text-text-main">No Subjects Found</h3>
          <p className="text-text-muted mt-2">Check back later for new courses.</p>
        </div>
      )}
    </div>
  );
};

fs.writeFileSync('src/components/StudentSidebar.jsx', sidebarContent, 'utf8');
fs.writeFileSync('src/layouts/StudentLayout.jsx', layoutContent, 'utf8');
fs.writeFileSync('src/pages/student/ProgressPage.jsx', progPage, 'utf8');
fs.writeFileSync('src/pages/student/SubjectsPage.jsx', subPage, 'utf8');

