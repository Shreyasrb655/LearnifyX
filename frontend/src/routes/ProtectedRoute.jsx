import React from 'react';
import { Navigate, Outlet, useLocation } from 'react-router';
import { useAuth } from '../hooks/useAuth.js';
import { Loader2 } from 'lucide-react';
import WakingBanner from '../components/ui/WakingBanner.jsx';

const ProtectedRoute = () => {
  const auth = useAuth();
  const isAuthenticated = auth?.isAuthenticated ?? false;
  const loading = auth?.loading ?? false;
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-900">
        <WakingBanner />
        <Loader2 className="w-8 h-8 text-brand-600 animate-spin" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return <Outlet />;
};

export default ProtectedRoute;
