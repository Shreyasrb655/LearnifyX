import { Shield } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth.js';
import YourDevices from '../../components/account/YourDevices.jsx';

// Phase 13 A2: the admin's own account page (devices). Admins had no profile page before.
export default function AdminProfilePage() {
  const { user } = useAuth();
  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">Profile</h1>
        <p className="text-slate-500 dark:text-slate-400 mt-1">Your administrator account</p>
      </div>
      <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl p-5 sm:p-6 flex items-center gap-4">
        <div className="w-14 h-14 rounded-full bg-brand-600 text-white flex items-center justify-center text-xl font-bold shrink-0">
          {user?.name?.charAt(0) || 'A'}
        </div>
        <div className="min-w-0">
          <p className="text-lg font-bold text-slate-900 dark:text-white truncate">{user?.name}</p>
          <p className="text-sm text-slate-500 dark:text-slate-400 truncate">{user?.email}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1 mt-1"><Shield className="w-3.5 h-3.5" /> Administrator</p>
        </div>
      </div>
      <YourDevices />
    </div>
  );
}
