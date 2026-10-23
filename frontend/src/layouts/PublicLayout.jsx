import React from 'react';
import { Link, useLocation } from 'react-router';
import PageTransition from '../components/design/PageTransition.jsx';
import Logo from '../components/design/Logo.jsx';

// Auth pages are full-bleed split layouts with their own brand panel, so they skip the top nav.
const AUTH_ROUTES = ['/login', '/register'];

// All public routes use the navy palette (see .theme-public in index.css).
const PublicLayout = () => {
  const { pathname } = useLocation();
  const isAuth = AUTH_ROUTES.includes(pathname);

  return (
    <div className="theme-public min-h-screen flex flex-col font-sans">
      {!isAuth && (
        <header className="sticky top-0 z-50 bg-app-bg/75 backdrop-blur-md border-b border-card-border/70">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex justify-between items-center h-16">
              <Logo to="/" />
              <nav className="flex items-center gap-2 sm:gap-4">
                <Link to="/login" className="text-sm font-semibold text-text-muted hover:text-text-main px-2 py-2 transition-colors">
                  Sign in
                </Link>
                <Link to="/register" className="text-sm font-bold text-white px-4 py-2 rounded-lg bg-gradient-to-r from-sage-accent to-accent-2 shadow-md shadow-accent-2/25 transition-all hover:brightness-110 motion-safe:hover:-translate-y-px">
                  Create account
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
