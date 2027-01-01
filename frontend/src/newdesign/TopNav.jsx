import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { BookOpen, ChartNoAxesCombined, ChevronDown, ClipboardCheck, House, Layers, Lock, LogOut, Menu, Settings, User, X } from 'lucide-react';
import NotificationBell from '../components/notifications/NotificationBell';
import { useEvaluationGate } from '../components/evaluation/evaluationGateContext';
import { EVALUATION_PATH } from '../components/evaluation/evaluationGatePaths';
import { useAuth } from '../hooks/useAuth';

/** The bar at the top of every student page (in place of the sidebar). */
export default function TopNav() {
  const { pathname } = useLocation(); const { user, logout } = useAuth(); const gated = Boolean(useEvaluationGate().status?.required);
  const [open, setOpen] = useState(null); const ref = useRef(null); // 'links' | 'me'
  useEffect(() => { setOpen(null); }, [pathname]);
  useEffect(() => { if (!open) return undefined; const off = (e) => { if (e.key === 'Escape' || (e.type === 'pointerdown' && !ref.current?.contains(e.target))) setOpen(null); }; document.addEventListener('pointerdown', off); document.addEventListener('keydown', off); return () => { document.removeEventListener('pointerdown', off); document.removeEventListener('keydown', off); }; }, [open]);
  const links = [...(gated ? [['Evaluation', ClipboardCheck, EVALUATION_PATH]] : []), ['Home', House, '/dashboard', gated], ['Subjects', BookOpen, '/subjects', gated], ['Progress', ChartNoAxesCombined, '/progress', gated]];
  const here = (p) => pathname.startsWith(p) || (p === '/subjects' && pathname.startsWith('/topics')); const name = user?.name ?? 'Student';
  return (
    <header className="nd-top" ref={ref} data-steve-avoid data-steve-edge="top">
      <div>
        <button type="button" className="nd-menu" aria-label="Menu" aria-expanded={open === 'links'} onClick={() => setOpen(open === 'links' ? null : 'links')}>{open === 'links' ? <X /> : <Menu />}</button>
        <Link className="nd-brand" to={gated ? EVALUATION_PATH : '/dashboard'} aria-label="LearnifyX, my dashboard"><Layers aria-hidden="true" />Learnify<span>X</span></Link>
        <nav className={open === 'links' ? 'open' : ''} aria-label="Main">{links.map(([t, Icon, to, locked]) => <Link key={t} to={to} aria-current={here(to) ? 'page' : undefined}><Icon aria-hidden="true" />{t}{locked && <Lock className="lock" aria-label="Opens after your evaluation" />}</Link>)}</nav>
        <div className="nd-me">
          <NotificationBell />
          <button type="button" aria-expanded={open === 'me'} aria-label={`Account of ${name}`} onClick={() => setOpen(open === 'me' ? null : 'me')}><b>{name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase()}</b><ChevronDown aria-hidden="true" /></button>
          {open === 'me' && <div className="nd-drop"><p><b>{name}</b>{user?.email}</p><Link to="/profile"><User aria-hidden="true" />Profile</Link><Link to="/settings"><Settings aria-hidden="true" />Settings</Link><button type="button" onClick={logout}><LogOut aria-hidden="true" />Sign out</button></div>}
        </div>
      </div>
    </header>
  );
}
