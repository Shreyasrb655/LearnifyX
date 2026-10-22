import { Link, useLocation } from 'react-router';
import { BookOpen, Target, User, Home, LogOut, ChevronRight, ClipboardCheck } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';

export function StudentSidebar({ isOpen, setIsOpen }) {
  const location = useLocation();
  const { logout, user } = useAuth();
  
  const navItems = [
    { name: 'Dashboard', icon: Home, path: '/dashboard' },
    { name: 'Subjects', icon: BookOpen, path: '/subjects' },
    { name: 'Evaluation', icon: ClipboardCheck, path: '/assessments/evaluation' },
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

      <aside className={`fixed inset-y-0 left-0 z-50 w-64 bg-sidebar-bg border-r border-card-border transform transition-transform duration-300 lg:translate-x-0 lg:static lg:inset-0 ${isOpen ? 'translate-x-0' : '-translate-x-full'}`}>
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
                className={`flex items-center gap-3 px-4 py-3 rounded-xl transition-all group ${isActive ? 'bg-sage-accent/10 text-sage-accent border-l-2 border-sage-accent' : 'text-text-muted hover:bg-card-bg hover:text-text-main'}`}
              >
                <item.icon className={`h-5 w-5 ${isActive ? 'text-sage-accent' : 'group-hover:text-text-main transition-colors'}`} />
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
}



