import React from 'react';
import { Navigate, Outlet } from 'react-router';
import { useAuth } from '../hooks/useAuth.js';
import { AlertCircle, ArrowLeft } from 'lucide-react';
import { Link } from 'react-router';

const RoleRoute = ({ requiredRole }) => {
  const auth = useAuth();
  const user = auth?.user;
  const loading = auth?.loading;

  if (loading) {
    return null; // Let ProtectedRoute handle the loading state usually
  }

  if (user?.role !== requiredRole) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 dark:bg-slate-900 p-4">
        <div className="max-w-md w-full bg-white dark:bg-slate-800 p-8 rounded-2xl shadow-xl text-center border border-slate-200 dark:border-slate-700">
          <div className="w-16 h-16 bg-red-100 dark:bg-red-900/30 rounded-full flex items-center justify-center mx-auto mb-6">
            <AlertCircle className="w-8 h-8 text-red-600 dark:text-red-400" />
          </div>
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white mb-2">Access Denied</h2>
          <p className="text-slate-600 dark:text-slate-300 mb-8">
            You do not have permission to view this page. This area requires {requiredRole} privileges.
          </p>
          <Link
            to={user?.role === 'ADMIN' ? '/admin/dashboard' : '/dashboard'}
            className="inline-flex items-center justify-center w-full gap-2 px-4 py-2.5 bg-brand-600 hover:bg-brand-700 text-white font-medium rounded-lg transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Return to {user?.role === 'ADMIN' ? 'Dashboard' : 'Home'}
          </Link>
        </div>
      </div>
    );
  }

  return <Outlet />;
};

export default RoleRoute;
