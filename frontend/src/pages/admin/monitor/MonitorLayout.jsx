import { NavLink, Outlet, useLocation } from 'react-router';
import { Activity, BarChart3, FlaskConical, Users } from 'lucide-react';
import { PageHero } from '../../../components/admin/AdminGame';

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
      <PageHero icon={Activity} tone="ocean" title="Student monitoring"
        subtitle="What each student knows, how engaged they are, and how the models behind it perform.">
        <nav className="inline-flex flex-wrap gap-1 p-1 rounded-2xl bg-black/25" aria-label="Monitoring sections">
          {sections.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={{ pathname: to, search }}
              end={end}
              className={({ isActive }) => `inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-sm font-extrabold transition-colors ${
                isActive
                  ? 'bg-white text-teal-900 border-b-[3px] border-black/25'
                  : 'text-white hover:bg-white/15'
              }`}
            >
              <Icon className="w-4 h-4" /> {label}
            </NavLink>
          ))}
        </nav>
      </PageHero>
      <Outlet />
    </div>
  );
}
