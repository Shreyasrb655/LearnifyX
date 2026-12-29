import WakingBanner from '../components/ui/WakingBanner';
import AccountChangedBar from '../components/ui/AccountChangedBar';
import React, { useState } from 'react';
import { Outlet, Link, useLocation, useNavigate } from 'react-router';
import { BookOpen, Users, LayoutDashboard, Book, Menu, X, LogOut, ShieldAlert, Settings, Sun, Moon, Activity, MonitorPlay, Radio, CalendarClock, Megaphone } from 'lucide-react';
import { useAuth } from '../hooks/useAuth.js';
import { useTheme } from '../hooks/useTheme.js';
import { useAdminThemeClass } from '../context/ThemeContext.jsx';
import Logo from '../components/design/Logo.jsx';
import NotificationBell from '../components/notifications/NotificationBell';

const AdminLayout = () => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  // Safe fallbacks
  const { user, logout } = useAuth() || { user: { name: 'Admin', email: 'admin@example.com' }, logout: () => {} };
  const { theme, choice, toggleTheme } = useTheme() || { theme: 'light', choice: null, toggleTheme: () => {} };
  useAdminThemeClass(choice);

  const navigation = [
    { name: 'Dashboard', href: '/admin/dashboard', icon: LayoutDashboard },
    { name: 'Monitoring', href: '/admin/monitor', icon: Activity },
    { name: 'Live tests', href: '/admin/live-tests', icon: Radio },
    { name: 'Class tests', href: '/admin/class-tests', icon: CalendarClock },
    { name: 'Announcements', href: '/admin/announcements', icon: Megaphone },
    { name: 'Subjects', href: '/admin/subjects', icon: BookOpen },
    { name: 'Topics', href: '/admin/topics', icon: Book },
    { name: 'Resources', href: '/admin/resources', icon: Book },
    { name: 'Quizzes', href: '/admin/quizzes', icon: BookOpen },
    { name: 'Questions', href: '/admin/questions', icon: BookOpen },
    { name: 'Students', href: '/admin/students', icon: Users },
    { name: 'Videos', href: '/admin/videos', icon: MonitorPlay },
  ];

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className="admin-game min-h-screen bg-slate-50 dark:bg-slate-900 flex font-sans transition-colors duration-200">
      {sidebarOpen && (
        <div className="fixed inset-0 z-40 bg-slate-900/80 backdrop-blur-sm lg:hidden" onClick={() => setSidebarOpen(false)} />
      )}

      <aside className={`fixed inset-y-0 left-0 z-50 w-64 bg-slate-900 dark:bg-slate-950 text-slate-300 transform transition-transform duration-300 lg:translate-x-0 lg:static lg:inset-0 ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}`}>
        <div className="h-16 flex items-center justify-between px-4 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <Logo size="sm" to="/admin/dashboard" />
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded bg-brand-600/20 text-brand-300">
              <ShieldAlert className="w-3 h-3" /> Admin
            </span>
          </div>
          <button type="button" aria-label="Close menu" onClick={() => setSidebarOpen(false)} className="lg:hidden p-2 text-slate-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>
        
        <div className="flex flex-col h-[calc(100vh-4rem)] justify-between p-4">
          <nav className="space-y-1">
            {navigation.map((item) => {
              const isActive = location.pathname.startsWith(item.href);
              return (
                <Link
                  key={item.name}
                  to={item.href}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${isActive ? 'bg-brand-600 text-white' : 'hover:bg-slate-800 text-slate-300 hover:text-white'}`}
                >
                  <item.icon className={`w-5 h-5 ${isActive ? 'text-white' : 'text-slate-400'}`} />
                  {item.name}
                </Link>
              );
            })}
          </nav>

          <div className="border-t border-slate-800 pt-4 mt-4">
            <Link to="/admin/profile" onClick={() => setSidebarOpen(false)} data-testid="admin-profile-link" className="flex items-center gap-3 px-3 py-2 mb-2 rounded-lg hover:bg-slate-800">
              <div className="w-8 h-8 rounded-full bg-slate-800 flex items-center justify-center text-white font-bold text-sm">
                {user?.name?.charAt(0) || 'A'}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-white truncate">{user?.name || 'Administrator'}</p>
                <p className="text-xs text-slate-400 truncate">{user?.email}</p>
              </div>
            </Link>
            <button onClick={handleLogout} className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-red-400 hover:bg-red-500/10 hover:text-red-300 transition-colors">
              <LogOut className="w-5 h-5" />
              Sign out
            </button>
          </div>
        </div>
      </aside>

      {/* Phase 1C A8: one text colour for the whole content area. body uses the student pages' near-white text, which was
          unreadable on the white admin pages wherever a page set no colour of its own. */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden text-slate-900 dark:text-slate-100" data-testid="admin-content">
        <header className="h-16 bg-white/80 dark:bg-slate-800/80 backdrop-blur-md border-b border-slate-200 dark:border-slate-700 sticky top-0 z-30 flex items-center justify-between px-4 sm:px-6">
          <button type="button" aria-label="Open menu" onClick={() => setSidebarOpen(true)} className="lg:hidden p-2 -ml-2 text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200">
            <Menu className="w-6 h-6" />
          </button>
          <div className="flex-1 flex justify-end items-center gap-4">
            {/* class-fix Part 4: admins get tab-switch strikes in the bell (and as toasts). */}
            <NotificationBell />
            <button type="button" aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'} onClick={toggleTheme} data-testid="theme-toggle" data-theme-now={theme} className="p-2 text-slate-500 hover:text-brand-600 dark:text-slate-400 dark:hover:text-brand-400 transition-colors rounded-full hover:bg-slate-100 dark:hover:bg-slate-700">
              {theme === 'dark' ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
            </button>
          </div>
        </header>
        <WakingBanner />
        <AccountChangedBar />
        <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
          <div className="max-w-7xl mx-auto">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
};

export default AdminLayout;
