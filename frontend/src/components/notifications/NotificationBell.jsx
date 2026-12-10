import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { Bell, CalendarClock, CheckCheck, Megaphone, Radio, Trophy, XCircle } from 'lucide-react';
import { notificationService } from '../../services/notificationService';
import { openSocket } from '../../services/socket';
import { useToast } from '../ui/Toast';
import { CLASS_TESTS_CHANGED } from '../classTests/useClassTests';

// class-tests Part 3: the bell. Unread count on the bell; the panel lists the newest 30, newest
// first; a click marks one read and opens its link; "Mark all read". New ones arrive live over
// Socket.IO ('notification:new'), show a toast and refresh the list (and the dashboard's class
// test card, for class-test notifications). Stored on the server, so nothing is lost while away.

const ICON = {
  class_test_scheduled: CalendarClock,
  class_test_starting: Radio,
  class_test_cancelled: XCircle,
  result_ready: Trophy,
  announcement: Megaphone,
};

function ago(d) {
  const s = Math.max(0, (Date.now() - new Date(d).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

export default function NotificationBell() {
  const [data, setData] = useState({ unread: 0, items: [] });
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;
  const { addToast, removeToast } = useToast();
  // Toasts from the bell; the open panel already shows them, so none while it is open and any
  // still on screen go when it opens (on phones they would sit over the panel).
  const toasts = useRef([]);
  const openRef = useRef(false);
  const ref = useRef(null);
  const panelId = useId();

  const load = useCallback(() => notificationService.list().then((r) => setData(r.data)).catch(() => {}), []);
  useEffect(() => {
    load();
    const socket = openSocket();
    socket.on('notification:new', (n) => {
      load();
      // class-fix Part 2: 5 s, tap opens its link (like the bell's list), swipe or X dismisses.
      if (!openRef.current) {
        const warn = ['class_test_cancelled', 'tab_switch', 'tab_switch_submitted'].includes(n.type);
        toasts.current.push(addToast({ type: warn ? 'warning' : 'info', title: n.title, message: n.body ?? '', duration: 5000,
          onClick: n.link ? () => navigateRef.current(n.link) : undefined }));
      }
      if (n.type !== 'announcement') window.dispatchEvent(new Event(CLASS_TESTS_CHANGED));
    });
    socket.on('connect', load); // catch up after a reconnect
    return () => socket.disconnect();
  }, [load, addToast]);

  useEffect(() => {
    openRef.current = open;
    if (open) { toasts.current.forEach((id) => removeToast(id)); toasts.current = []; }
  }, [open, removeToast]);
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('pointerdown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);

  const openItem = async (n) => {
    setOpen(false);
    if (!n.read) notificationService.read(n.id).then((r) => setData(r.data)).catch(() => {});
    if (n.link) navigate(n.link);
  };
  const readAll = () => notificationService.readAll().then((r) => setData(r.data)).catch(() => {});

  const unread = data.unread;
  return (
    <div ref={ref} className="relative" data-testid="notification-bell">
      <button type="button" onClick={() => { setOpen((v) => !v); if (!open) load(); }} aria-expanded={open} aria-controls={panelId}
        aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
        className="relative grid h-11 w-11 place-items-center rounded-full text-text-muted transition-colors hover:bg-card-bg hover:text-text-main">
        <Bell className="h-5 w-5" />
        {unread > 0 && (
          <span className="absolute right-0.5 top-0.5 min-w-5 rounded-full border-2 border-app-bg bg-red-500 px-1 text-center text-[11px] font-black leading-4 text-white tabular-nums" data-testid="bell-count">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>
      {open && (
        <div id={panelId} role="dialog" aria-label="Notifications" data-testid="notification-panel"
          className="fixed inset-x-2 top-16 z-50 max-h-[min(32rem,calc(100dvh-6rem))] overflow-hidden rounded-2xl border border-card-border bg-card-bg shadow-2xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-96">
          <div className="flex items-center justify-between gap-3 border-b border-card-border px-4 py-3">
            <h2 className="font-extrabold text-text-main">Notifications</h2>
            <button type="button" onClick={readAll} disabled={!unread} data-testid="mark-all-read"
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full px-2 text-sm font-bold text-accent-ink hover:underline disabled:opacity-40 disabled:no-underline">
              <CheckCheck className="h-4 w-4" /> Mark all read
            </button>
          </div>
          <ul className="max-h-[min(28rem,calc(100dvh-10rem))] divide-y divide-card-border/70 overflow-y-auto" data-testid="notification-list">
            {data.items.length === 0 && <li className="px-4 py-8 text-center text-sm text-text-muted">No notifications yet.</li>}
            {data.items.map((n) => {
              const Icon = ICON[n.type] ?? Bell;
              return (
                <li key={n.id}>
                  <button type="button" onClick={() => openItem(n)} data-notification={n.id} data-type={n.type} data-read={n.read ? 'true' : 'false'}
                    className={`flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-app-bg ${n.read ? '' : 'bg-sage-accent/5'}`}>
                    <span className={`mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-full ${n.read ? 'bg-app-bg text-text-muted' : 'bg-sage-accent/15 text-accent-ink'}`} aria-hidden="true">
                      <Icon className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={`block text-sm ${n.read ? 'font-semibold text-text-muted' : 'font-extrabold text-text-main'}`}>{n.title}</span>
                      {n.body && <span className="mt-0.5 block text-xs text-text-muted line-clamp-3">{n.body}</span>}
                      <span className="mt-1 block text-[11px] text-text-muted">{ago(n.created_at)}</span>
                    </span>
                    {!n.read && <span className="mt-2 h-2.5 w-2.5 shrink-0 rounded-full bg-sage-accent" aria-label="Unread" />}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
