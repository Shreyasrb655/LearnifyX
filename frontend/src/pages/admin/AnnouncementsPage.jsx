import { useCallback, useEffect, useState } from 'react';
import { Loader2, Megaphone, Send } from 'lucide-react';
import { announcementService } from '../../services/notificationService';
import { classTestAdmin, fmtWhen } from '../../services/classTestService';
import { PageHero } from '../../components/admin/AdminGame';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { useToast } from '../../components/ui/Toast';

/** class-tests Part 3: admin "Announcements": a short message to all students or a branch + semester. */
const input = 'min-h-11 w-full rounded-xl border-2 border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100';
const label = 'block text-sm font-bold text-slate-700 dark:text-slate-200';
const MAX = 500;

export default function AnnouncementsPage() {
  const [list, setList] = useState(null);
  const [audiences, setAudiences] = useState([]);
  const [f, setF] = useState({ title: '', body: '', audience: '' });
  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const { addToast } = useToast();

  const load = useCallback(() => announcementService.list().then((r) => setList(r.data)).catch(() => setList([])), []);
  useEffect(() => {
    load();
    classTestAdmin.options().then((r) => setAudiences(r.data.audiences)).catch(() => {});
  }, [load]);

  const total = audiences.reduce((n, a) => n + a.students, 0);
  const picked = audiences.find((a) => `${a.branch}|${a.semester}` === f.audience);
  const who = picked ? `${picked.branch} semester ${picked.semester} (${picked.students} student${picked.students === 1 ? '' : 's'})` : `all students (${total})`;

  const send = async () => {
    setConfirming(false);
    setSending(true);
    setError('');
    const [branch, semester] = f.audience ? f.audience.split('|') : [null, null];
    try {
      const r = await announcementService.send({ title: f.title, body: f.body, branch, semester: semester ? Number(semester) : null });
      addToast({ type: 'success', title: 'Announcement sent', message: `${r.data.recipients} student${r.data.recipients === 1 ? '' : 's'} notified.` });
      setF({ title: '', body: '', audience: f.audience });
      load();
    } catch (e) {
      setError(e.response?.data?.message ?? 'Could not send the announcement.');
    } finally { setSending(false); }
  };

  return (
    <div className="space-y-6" data-testid="announcements-page">
      <PageHero icon={Megaphone} tone="amber" title="Announcements" subtitle="A short message to every student, or to one branch and semester. It lands in their notification bell." />

      <form className="admin-card space-y-4 p-4 sm:p-6" onSubmit={(e) => { e.preventDefault(); setConfirming(true); }} data-testid="announcement-form">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,1fr)_16rem]">
          <label className={label}>Title
            <input className={`${input} mt-1`} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} required minLength={3} maxLength={120}
              placeholder="e.g. Lab moved to Friday" data-field="title" />
          </label>
          <label className={label}>Send to
            <select className={`${input} mt-1`} value={f.audience} onChange={(e) => setF({ ...f, audience: e.target.value })} data-field="audience">
              <option value="">All students ({total})</option>
              {audiences.map((a) => <option key={`${a.branch}|${a.semester}`} value={`${a.branch}|${a.semester}`}>{a.branch} semester {a.semester} ({a.students})</option>)}
            </select>
          </label>
        </div>
        <label className={label}>Message
          <textarea className={`${input} mt-1 min-h-28 py-2`} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value.slice(0, MAX) })} required
            placeholder="Keep it short: it shows in the bell." data-field="body" />
          <span className="mt-1 block text-right text-xs font-medium text-slate-500 tabular-nums">{f.body.length}/{MAX}</span>
        </label>
        {error && <p className="text-sm font-semibold text-red-600" role="alert">{error}</p>}
        <div className="flex justify-end">
          <button type="submit" disabled={sending} className="game-btn !min-h-11 !py-2 text-sm" data-action="send">
            {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Send announcement
          </button>
        </div>
      </form>

      <section className="space-y-3" aria-labelledby="sent-h">
        <h2 id="sent-h" className="text-lg font-extrabold text-slate-900 dark:text-white">Sent</h2>
        {!list ? <p className="flex items-center gap-2 text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</p>
          : !list.length ? <p className="text-sm text-slate-600 dark:text-slate-300">Nothing sent yet.</p> : (
            <ul className="space-y-3" data-testid="announcement-list">
              {list.map((a) => (
                <li key={a.id} className="admin-card p-4">
                  <p className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="font-extrabold text-slate-900 dark:text-white">{a.title}</span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">{fmtWhen(a.created_at)}</span>
                  </p>
                  <p className="mt-1 whitespace-pre-line text-sm text-slate-700 dark:text-slate-200">{a.body}</p>
                  <p className="mt-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
                    To {a.branch ? `${a.branch} semester ${a.semester}` : 'all students'} · {a.recipients} sent · {a.read_count} read
                  </p>
                </li>
              ))}
            </ul>
          )}
      </section>

      <ConfirmDialog isOpen={confirming} onClose={() => setConfirming(false)} onConfirm={send} variant="primary"
        title="Send this announcement?" message={`"${f.title}" goes to ${who} right away. It cannot be unsent.`} confirmText="Send" />
    </div>
  );
}
