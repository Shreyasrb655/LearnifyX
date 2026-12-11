import { Shield, UserCog } from 'lucide-react';
import { PageHero } from '../../components/admin/AdminGame.jsx';
import { useAuth } from '../../hooks/useAuth.js';
import YourDevices from '../../components/account/YourDevices.jsx';
import DeviceLockCard from '../../components/admin/DeviceLockCard.jsx';

// Phase 13 A2: the admin's own account page (devices). Admins had no profile page before.
export default function AdminProfilePage() {
  const { user } = useAuth();
  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <PageHero icon={UserCog} tone="violet" title="Profile" subtitle="Your administrator account" />
      <div className="admin-card p-5 sm:p-6 flex items-center gap-4">
        <div className="path-node game-grad w-14 h-14 text-xl font-black shrink-0">
          {user?.name?.charAt(0) || 'A'}
        </div>
        <div className="min-w-0">
          <p className="text-lg font-bold text-slate-900 dark:text-white truncate">{user?.name}</p>
          <p className="text-sm text-slate-600 dark:text-slate-300 truncate">{user?.email}</p>
          <p className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-violet-100 px-2.5 py-0.5 text-xs font-bold text-violet-800 dark:bg-violet-500/20 dark:text-violet-100"><Shield className="w-3.5 h-3.5" /> Administrator</p>
        </div>
      </div>
      <div className="admin-card p-5 sm:p-6"><DeviceLockCard /></div>
      <YourDevices />
    </div>
  );
}
