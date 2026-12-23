import { useCallback, useEffect, useState } from 'react';
import { Check, MonitorPlay, Plus, Trash2, Undo2 } from 'lucide-react';
import { PageHero } from '../../components/admin/AdminGame.jsx';
import { topicVars } from '../../components/scene/topicTheme';
import { videoService } from '../../services/videoService.js';
import StackTable from '../../components/common/StackTable.jsx';

// Phase 12 admin: the per-topic video catalogue. Each video shows its level, pace, concepts,
// prerequisites and the classifier's reason; level and pace can be changed here (an admin's choice
// sticks across catalogue reloads). Remove hides a video from students (approved = 0, reversible).
// Add by URL verifies the video with YouTube oEmbed and takes its real title and channel.

const fmt = (s) => (s == null ? '-' : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);
const KIND = { explainer: 'Explainer', worked_example: 'Worked example', deep_dive: 'Deep dive', recap: 'Recap', motivation: 'Real world' };
const LEVELS = ['basic', 'intermediate', 'advanced'];
const PACES = ['slow', 'normal', 'dense'];
const input = 'rounded-lg border border-card-border bg-card-bg px-2 py-1 text-sm text-text-main';

export default function AdminVideosPage() {
  const [topics, setTopics] = useState([]);
  const [topicId, setTopicId] = useState(null);
  const [data, setData] = useState({ topic: null, videos: [] });
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(null);
  const [form, setForm] = useState({ url: '', level: '', pace: '', kind: '', misconceptionId: '' });

  const loadTopics = useCallback(() => videoService.adminTopics().then((r) => {
    setTopics(r.data);
    setTopicId((cur) => cur ?? r.data.find((t) => t.total > 0)?.id ?? r.data[0]?.id ?? null);
  }).catch(() => setError('Could not load topics.')), []);
  useEffect(() => { loadTopics(); }, [loadTopics]);

  const loadVideos = useCallback((id) => videoService.adminTopic(id)
    .then((r) => setData(r.data)).catch(() => setError('Could not load videos.')), []);
  useEffect(() => { if (topicId) loadVideos(topicId); }, [topicId, loadVideos]);

  const update = async (v, body) => {
    setBusy(v.id); setError('');
    try {
      await videoService.adminUpdate(v.id, body);
      await Promise.all([loadVideos(topicId), loadTopics()]);
    } catch (e) {
      setError(e?.response?.data?.message || 'Could not update the video.');
    } finally { setBusy(null); }
  };

  const add = async (e) => {
    e.preventDefault();
    setBusy('add'); setError(''); setNote('');
    try {
      const body = { topicId, url: form.url };
      for (const k of ['level', 'pace', 'kind', 'misconceptionId']) if (form[k]) body[k] = form[k];
      const r = await videoService.adminAdd(body);
      setNote(`Added "${r.data.title}" (${r.data.level}, ${r.data.pace}${r.data.relevant ? '' : '; the classifier did not find this topic in it, check it'}).`);
      setForm({ url: '', level: '', pace: '', kind: '', misconceptionId: '' });
      await Promise.all([loadVideos(topicId), loadTopics()]);
    } catch (err) {
      setError(err?.response?.data?.message || 'Could not add that video.');
    } finally { setBusy(null); }
  };

  const counts = (lv) => data.videos.filter((v) => v.approved && v.level === lv).length;

  return (
    <div className="space-y-6" data-testid="admin-videos">
      <PageHero icon={MonitorPlay} tone="red" title="Videos"
        subtitle="Per-topic catalogue. Students only get videos at their level and pace; change a video's level or pace here if the classifier got it wrong." />

      <div className="flex flex-wrap items-center gap-2">
        {topics.map((t) => (
          <button key={t.id} type="button" onClick={() => setTopicId(t.id)}
            style={t.id === topicId ? topicVars(t.id) : undefined}
            className={`rounded-full px-3 py-1 text-sm font-bold ${t.id === topicId ? 'game-grad border-b-[3px] border-black/30' : 'bg-card-bg border-2 border-card-border text-text-main'}`}>
            {t.name} <span className="opacity-75">({t.approved}/{t.total})</span>
          </button>
        ))}
      </div>

      {/* Phase 1C A8: these lines sit on the page, not on a navy card, so they take the page's own colours. */}
      {error && <p className="text-sm text-red-700 dark:text-red-400" role="alert">{error}</p>}
      {note && <p className="text-sm text-slate-900 dark:text-slate-100">{note}</p>}

      {data.topic && (
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Approved: {counts('basic')} basic, {counts('intermediate')} intermediate, {counts('advanced')} advanced
          (target: 4+, 4+, 3+). Misconceptions: {data.topic.misconceptions.map((m) => m.id).join(', ') || 'none'}.
        </p>
      )}

      <form onSubmit={add} className="flex flex-wrap items-end gap-2 bg-card-bg border border-card-border rounded-2xl p-4" data-testid="add-video">
        <label className="flex flex-col text-xs text-text-muted">YouTube link
          <input className={`${input} w-72`} value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="https://www.youtube.com/watch?v=..." required />
        </label>
        {[['level', LEVELS], ['pace', PACES], ['kind', Object.keys(KIND)]].map(([k, opts]) => (
          <label key={k} className="flex flex-col text-xs text-text-muted">{k[0].toUpperCase() + k.slice(1)}
            <select className={input} value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })}>
              <option value="">auto</option>
              {opts.map((o) => <option key={o} value={o}>{k === 'kind' ? KIND[o] : o}</option>)}
            </select>
          </label>
        ))}
        <label className="flex flex-col text-xs text-text-muted">Misconception
          <select className={input} value={form.misconceptionId} onChange={(e) => setForm({ ...form, misconceptionId: e.target.value })}>
            <option value="">auto</option>
            {(data.topic?.misconceptions ?? []).map((m) => <option key={m.id} value={m.id}>{m.id}</option>)}
          </select>
        </label>
        <button type="submit" disabled={busy === 'add' || !topicId}
          className="inline-flex items-center gap-1 rounded-full bg-sage-accent px-4 py-1.5 text-sm font-medium text-btn-primary-text disabled:opacity-60">
          <Plus className="h-4 w-4" /> Verify and add
        </button>
      </form>

      <StackTable className="overflow-x-auto bg-card-bg border border-card-border rounded-2xl">
        <table className="w-full text-sm">
          <thead className="text-left text-text-muted">
            <tr>
              <th className="p-3">Video</th><th className="p-3">Level</th><th className="p-3">Pace</th><th className="p-3">Kind</th>
              <th className="p-3">Watched / helpful / not</th><th className="p-3">Checks passed</th><th className="p-3">Score change after</th><th className="p-3" />
            </tr>
          </thead>
          <tbody>
            {data.videos.map((v) => (
              <tr key={v.id} className={`border-t border-card-border align-top ${v.approved ? '' : 'opacity-60'}`} data-testid="admin-video-row">
                <td className="p-3 max-w-md">
                  <a href={`https://www.youtube.com/watch?v=${v.youtubeId}`} target="_blank" rel="noreferrer" className="tap-link font-medium text-text-main hover:underline">{v.title}</a>
                  <p className="text-xs text-text-muted">{v.channel} · {fmt(v.durationSec)} · {v.source}{v.misconceptionId ? ` · fixes ${v.misconceptionId}` : ''}</p>
                  <p className="text-xs text-text-muted">Concepts: {v.concepts.join(', ') || '-'}. Assumes: {v.prerequisites.join('; ') || '-'}.</p>
                  <details className="text-xs text-text-muted"><summary className="cursor-pointer">Why this level and pace{v.classifiedBy === 'admin' ? ' (set by an admin)' : ''}</summary>{v.reason || '-'}</details>
                </td>
                <td className="p-3">
                  <select className={input} value={v.level} disabled={busy === v.id} onChange={(e) => update(v, { level: e.target.value })} aria-label={`Level of ${v.title}`}>
                    {LEVELS.map((o) => <option key={o} value={o}>{o}</option>)}
                  </select>
                </td>
                <td className="p-3">
                  <select className={input} value={v.pace ?? ''} disabled={busy === v.id} onChange={(e) => update(v, { pace: e.target.value })} aria-label={`Pace of ${v.title}`}>
                    {!v.pace && <option value="">unclassified</option>}
                    {PACES.map((o) => <option key={o} value={o}>{o}</option>)}
                  </select>
                </td>
                <td className="p-3 text-text-main">{KIND[v.kind] ?? v.kind}</td>
                <td className="p-3 text-text-main tabular-nums">{v.watched} / {v.helpful} / {v.notHelpful}</td>
                <td className="p-3 text-text-main tabular-nums">{v.checks ? `${v.checksPassed}/${v.checks}` : '-'}</td>
                <td className="p-3 text-text-main tabular-nums">{v.avgChange == null ? '-' : `${v.avgChange > 0 ? '+' : ''}${v.avgChange} (${v.measured})`}</td>
                <td className="p-3">
                  {v.approved ? (
                    <button type="button" disabled={busy === v.id} onClick={() => update(v, { approved: false })}
                      className="inline-flex items-center gap-1 text-sm text-red-400 hover:underline"><Trash2 className="h-4 w-4" /> Remove</button>
                  ) : (
                    <button type="button" disabled={busy === v.id} onClick={() => update(v, { approved: true })}
                      className="inline-flex items-center gap-1 text-sm text-text-main hover:underline">{v.source === 'youtube' ? <Check className="h-4 w-4" /> : <Undo2 className="h-4 w-4" />} Approve</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </StackTable>
    </div>
  );
}
