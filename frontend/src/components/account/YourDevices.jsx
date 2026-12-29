import { useCallback, useEffect, useState } from 'react';
import { Laptop, Smartphone, Tablet, MonitorSmartphone, LogOut, Loader2, ShieldCheck } from 'lucide-react';
import { authService } from '../../services/authService';
import { useAuth } from '../../hooks/useAuth.js';
import { ACCOUNT_CHANGED, useOwnLogin } from '../../hooks/useOwnLogin.js';

// Phase 13 A2: the account's signed-in devices, with "Log out" per device, "Log out this device"
// and "Log out all other devices". Used on the student Profile and the admin Profile.

const ICONS = { desktop: Laptop, mobile: Smartphone, tablet: Tablet, unknown: MonitorSmartphone };

function timeAgo(value, now = Date.now()) {
  const t = new Date(value).getTime();
  if (!Number.isFinite(t)) return '';
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 60) return 'Active now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return `${d} day${d === 1 ? '' : 's'} ago`;
}

export default function YourDevices() {
  const { logout, replaceToken } = useAuth();
  const { own, changed, renewed } = useOwnLogin();
  const [sessions, setSessions] = useState(null);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');

  const load = useCallback(async () => {
    try {
      const got = await own(authService.sessions);
      if (!got) return;
      setSessions(got.data);
      setError('');
    } catch {
      setError("Couldn't load your devices.");
    }
  }, [own]);

  useEffect(() => {
    let alive = true;
    own(authService.sessions)
      .then((got) => { if (alive && got) setSessions(got.data); })
      .catch(() => { if (alive) setError("Couldn't load your devices."); });
    return () => { alive = false; };
  }, [own]);

  const revoke = async (s) => {
    if (s.current) { setBusy('current'); await logout(); return; }
    setBusy(s.id);
    try {
      if (!await own((login) => authService.revokeSession(s.id, login))) return;
      setNote(`${s.device_label} was logged out.`);
      await load();
    } catch {
      setError("Couldn't log that device out.");
    } finally {
      setBusy(null);
    }
  };

  const logoutOthers = async () => {
    setBusy('others');
    try {
      const got = await own(authService.logoutOthers);
      if (!got) return;
      const res = got.data;
      if (replaceToken(got.login, res.token)) renewed(res.token);
      setNote(res.revoked ? `Logged out ${res.revoked} other device${res.revoked === 1 ? '' : 's'}.` : 'No other devices were signed in.');
      await load();
    } catch {
      setError("Couldn't log out the other devices.");
    } finally {
      setBusy(null);
    }
  };

  const others = (sessions || []).filter((s) => !s.current).length;

  return (
    <section data-testid="your-devices" className="game-card overflow-hidden">
      <div className="p-5 sm:p-8 border-b border-card-border flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-xl font-bold text-text-main flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 shrink-0" /> Your devices
          </h2>
          <p className="text-sm text-text-muted mt-1">Where your account is signed in right now.</p>
        </div>
        <button
          type="button"
          onClick={logoutOthers}
          disabled={changed || !sessions || others === 0 || busy !== null}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-full text-sm font-semibold border border-card-border text-text-main hover:bg-app-bg disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {busy === 'others' ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogOut className="w-4 h-4" />}
          Log out all other devices
        </button>
      </div>

      {changed && <p role="status" className="p-5 sm:p-8 text-sm text-text-main">{ACCOUNT_CHANGED}</p>}
      {!changed && (error || note) && (
        <p role="status" className={`px-5 sm:px-8 pt-4 text-sm ${error ? 'text-red-500' : 'text-text-muted'}`}>{error || note}</p>
      )}

      {/* Phase 15: on a narrow card the Log out button moves under the device text */}
      <ul className="@container divide-y divide-card-border">
        {!changed && !sessions && !error && (
          <li className="p-5 sm:p-8"><div className="h-10 bg-card-border/50 animate-pulse rounded-xl" /></li>
        )}
        {!changed && sessions?.map((s) => {
          const Icon = ICONS[s.device_type] || ICONS.unknown;
          return (
            <li key={s.id} data-session={s.current ? 'current' : 'other'} className="px-5 sm:px-8 py-4 flex flex-wrap items-start @md:flex-nowrap @md:items-center gap-x-3 gap-y-2 @md:gap-4">
              <div className="w-10 h-10 rounded-full bg-app-bg border border-card-border flex items-center justify-center shrink-0">
                <Icon className="w-5 h-5 text-text-muted" />
              </div>
              <div className="flex-1 min-w-0 basis-[calc(100%-3.25rem)] @md:basis-0">
                <p className="font-semibold text-text-main break-words">{s.device_label}</p>
                {s.current && <span className="inline-block mt-0.5 text-[11px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full bg-sage-accent/15 text-accent-ink">This device</span>}
                <p className="text-xs text-text-muted break-words mt-0.5">
                  {s.ip === 'localhost' ? 'This computer' : s.ip ? `IP ${s.ip}` : 'Unknown IP'} · {s.current ? 'Active now' : timeAgo(s.last_active_at)} · signed in {new Date(s.created_at).toLocaleDateString()}
                </p>
              </div>
              <button
                type="button"
                onClick={() => revoke(s)}
                disabled={busy !== null}
                className="shrink-0 ml-[3.25rem] @md:ml-0 text-left @md:text-right text-sm font-semibold text-red-400 hover:underline underline-offset-4 disabled:opacity-50"
              >
                {busy === s.id || (s.current && busy === 'current') ? <Loader2 className="w-4 h-4 animate-spin" /> : (s.current ? 'Log out this device' : 'Log out')}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
