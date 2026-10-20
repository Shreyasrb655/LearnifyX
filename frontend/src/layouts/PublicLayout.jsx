import React from 'react';
import { Link, useLocation } from 'react-router';
import { BookOpen } from 'lucide-react';
import PageTransition from '../components/design/PageTransition.jsx';

// Auth pages are full-bleed split layouts with their own brand panel, so they skip the top nav.
const AUTH_ROUTES = ['/login', '/register'];
// Routes restyled to the navy public palette (see .theme-public in index.css).
const NAVY_ROUTES = ['/login', '/register'];

const PublicLayout = () => {
  const { pathname } = useLocation();
  const isAuth = AUTH_ROUTES.includes(pathname);
  const isNavy = NAVY_ROUTES.includes(pathname);

  return (
    <div className={`min-h-screen bg-slate-50 dark:bg-slate-900 flex flex-col font-sans transition-colors duration-200 ${isNavy ? 'theme-public' : ''}`}>
      {!isAuth && (
      <header className="bg-white dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center h-16">
            <Link to="/" className="flex items-center gap-2 group">
              <div className="bg-brand-100 dark:bg-brand-900/30 p-2 rounded-lg group-hover:bg-brand-200 dark:group-hover:bg-brand-900/50 transition-colors">
                <BookOpen className="w-6 h-6 text-brand-600 dark:text-brand-400" />
              </div>
              <span className="text-xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-brand-600 to-brand-800 dark:from-brand-400 dark:to-brand-600">
                LearnifyX
              </span>
            </Link>
            <nav className="flex items-center gap-4">
              <Link to="/login" className="text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-brand-600 dark:hover:text-brand-400 transition-colors">
                Log in
              </Link>
              <Link to="/register" className="text-sm font-medium bg-brand-600 hover:bg-brand-700 text-white px-4 py-2 rounded-lg transition-colors shadow-sm shadow-brand-600/20">
                Sign up
              </Link>
            </nav>
          </div>
        </div>
      </header>
      )}
      <main className="flex-1 flex flex-col">
        <PageTransition />
      </main>
      <footer className={isAuth ? 'bg-app-bg border-t border-card-border mt-auto py-6' : 'bg-white dark:bg-slate-800 border-t border-slate-200 dark:border-slate-700 mt-auto py-8'}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col md:flex-row justify-between items-center gap-4">
          <p className={isAuth ? 'text-sm text-text-muted' : 'text-sm text-slate-500 dark:text-slate-400'}>
            © {new Date().getFullYear()} LearnifyX. All rights reserved.
          </p>
        </div>
      </footer>
    </div>
  );
};

export default PublicLayout;
