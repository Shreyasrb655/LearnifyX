import { useEffect, useState } from 'react';
import { Loader2, Smartphone } from 'lucide-react';
import { adminService } from '../../services/admin.service';
import { fmtIstWhen } from '../../utils/ist';

/** logic-fixes 3.2: the "Device lock" setting, with the recent refused logins and resets. */
export default function DeviceLockCard() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let alive = true;
    adminService.getDeviceLock()
      .then((d) => { if (alive) setData(d); })
      .catch((err) => { if (alive) setError(err.response?.data?.message ?? 'Could not load the device lock setting.'); });
    return () => { alive = false; };
  }, []);

  const toggle = async () => {
    setSaving(true);
    setError('');
    try {
      const { enabled } = await adminService.setDeviceLock(!data.enabled);
      setData((d) => ({ ...d, enabled }));
    } catch (err) {
      setError(err.response?.data?.message ?? 'Could not save. Try again.');
    } finally { setSaving(false); }
  };

  return (
    <section data-testid="device-lock">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-900 dark:text-white"><Smartphone className="h-4 w-4" /> Device lock</h2>
          <p className="text-sm text-slate-600 dark:text-slate-300">Each student can use one device. Teacher and admin accounts are never locked.</p>
        </div>
        <button type="button" role="switch" aria-checked={Boolean(data?.enabled)} aria-label="Device lock" onClick={toggle} disabled={!data || saving} data-testid="device-lock-toggle"
          className={`inline-flex min-h-11 min-w-24 items-center justify-center gap-1.5 rounded-full border-2 px-4 text-sm font-extrabold disabled:opacity-50 ${data?.enabled
            ? 'border-emerald-700 bg-emerald-600 text-white' : 'border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100'}`}>
          {saving || !data ? <Loader2 className="h-4 w-4 animate-spin" /> : data.enabled ? 'On' : 'Off'}
        </button>
      </div>
      {error && <p className="mt-2 text-sm text-red-600" role="alert">{error}</p>}
      {data?.recent?.length > 0 && (
        <ul className="mt-3 space-y-1 text-sm text-slate-600 dark:text-slate-300" data-testid="device-lock-log">
          {data.recent.slice(0, 5).map((e) => (
            <li key={e.id}>
              <span className="tabular-nums">{fmtIstWhen(e.created_at)}</span>{' '}
              {e.type === 'refused' ? <><b className="text-red-600">Refused</b> {e.name || e.email} on {e.device_label}</> : <><b>Device reset</b> for {e.name || e.email}</>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
