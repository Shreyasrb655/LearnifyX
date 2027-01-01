import React from 'react';
import { Link, useLocation } from 'react-router';
import PageTransition from '../components/design/PageTransition.jsx';
import { NEW_DESIGN } from '../newdesign/flag.js';
import Logo from '../components/design/Logo.jsx';

// Auth pages are full-bleed split layouts with their own brand panel, so they skip the top nav.
const AUTH_ROUTES = ['/login', '/register'];

// All public routes use the navy palette (see .theme-public in index.css).
const PublicLayout = () => {
  const { pathname } = useLocation();
  const isAuth = AUTH_ROUTES.includes(pathname);

  // The new design's pages bring their own bar and footer.
  if (NEW_DESIGN) return <div className="theme-public min-h-screen font-sans"><PageTransition /></div>;

  return (
    <div className="theme-public min-h-screen flex flex-col font-sans">
      {!isAuth && (
        <header className="sticky top-0 z-50 bg-app-bg/75 backdrop-blur-md border-b border-card-border/70">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex justify-between items-center h-16">
              <Logo to="/" wordmarkClassName="max-[319px]:sr-only" />
              <nav className="flex items-center gap-1 sm:gap-4 shrink-0">
                <Link to="/login" className="whitespace-nowrap text-sm font-semibold text-text-muted hover:text-text-main px-2 py-2 transition-colors">
                  Sign in
                </Link>
                {/* Phase 15: the short label keeps the bar on one line on narrow phones with large text */}
                <Link to="/register" className="game-surface game-btn whitespace-nowrap !min-h-0 !px-3 sm:!px-4 !py-1.5 text-sm">
                  <span className="hidden min-[360px]:inline">Create account</span>
                  <span className="min-[360px]:hidden">Sign up</span>
                </Link>
              </nav>
            </div>
          </div>
        </header>
      )}
      <main className="flex-1 flex flex-col">
        <PageTransition />
      </main>
      <footer className={`bg-sidebar-bg border-t border-card-border mt-auto ${isAuth ? 'py-6' : 'py-8'}`}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col md:flex-row justify-between items-center gap-4">
          <Logo size="sm" to="/" />
          <p className="text-sm text-text-muted">
            © {new Date().getFullYear()} LearnifyX. All rights reserved.
          </p>
        </div>
      </footer>
    </div>
  );
};

export default PublicLayout;
