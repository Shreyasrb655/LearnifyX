import { NavLink, Outlet, useLocation } from 'react-router';
import { BarChart3, FlaskConical, Users } from 'lucide-react';

// The monitoring hub's shell: one header and a sub-nav; each section is a child route.
const sections = [
  { to: '/admin/monitor', label: 'Overview', icon: BarChart3, end: true },
  { to: '/admin/monitor/students', label: 'Students', icon: Users },
  { to: '/admin/monitor/models', label: 'Models', icon: FlaskConical },
];

export default function MonitorLayout() {
  // Keep ?synthetic=0 when switching sections.
  const { search } = useLocation();
  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Student monitoring</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            What each student knows, how engaged they are, and how the models behind it perform.
          </p>
        </div>
        <nav className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 self-start" aria-label="Monitoring sections">
          {sections.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={{ pathname: to, search }}
              end={end}
              className={({ isActive }) => `inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-white dark:bg-slate-700 text-brand-700 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4" /> {label}
            </NavLink>
          ))}
        </nav>
      </div>
      <Outlet />
    </div>
  );
}
