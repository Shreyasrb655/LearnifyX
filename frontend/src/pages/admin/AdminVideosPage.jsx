import { useCallback, useEffect, useState } from 'react';
import { Check, Trash2, Undo2 } from 'lucide-react';
import api from '../../services/api.js';

// Phase 10 step 7: review the per-topic video catalogue. Remove hides a video from students
// (approved = 0, reversible); Approve brings it back. YouTube-fallback rows show up here too.

const fmt = (s) => (s == null ? '-' : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);
const KIND = { explainer: 'Explainer', worked_example: 'Worked example', deep_dive: 'Deep dive', recap: 'Recap', motivation: 'Why it matters' };

export default function AdminVideosPage() {
  const [topics, setTopics] = useState([]);
  const [topicId, setTopicId] = useState(null);
  const [videos, setVideos] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(null);

  const loadTopics = useCallback(() => api.get('/admin/videos').then((r) => {
    setTopics(r.data.data);
    setTopicId((cur) => cur ?? r.data.data[0]?.id ?? null);
  }).catch(() => setError('Could not load videos.')), []);
  useEffect(() => { loadTopics(); }, [loadTopics]);

  const loadVideos = useCallback((id) => api.get('/admin/videos', { params: { topicId: id } })
    .then((r) => setVideos(r.data.data)).catch(() => setError('Could not load videos.')), []);
  useEffect(() => { if (topicId) loadVideos(topicId); }, [topicId, loadVideos]);

  const setApproved = async (v, approved) => {
    setBusy(v.id);
    try {
      await api.patch(`/admin/videos/${v.id}`, { approved });
      setVideos((list) => list.map((x) => (x.id === v.id ? { ...x, approved } : x)));
      loadTopics();
    } catch {
      setError('Could not update that video.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-700 p-6" data-testid="admin-videos">
      <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Videos</h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">Curated and YouTube-fallback videos per topic. Removed videos are hidden from students and can be approved again.</p>
        </div>
        <label className="text-sm font-medium text-slate-700 dark:text-slate-200">
          Topic{' '}
          <select value={topicId ?? ''} onChange={(e) => setTopicId(Number(e.target.value))} data-testid="admin-videos-topic"
            className="ml-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2 text-slate-900 dark:text-white">
            {topics.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.approved}/{t.total})</option>)}
          </select>
        </label>
      </div>
      {error && <p className="mb-4 text-sm text-red-600" role="alert">{error}</p>}
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
              <th className="py-2 pr-3">Video</th><th className="py-2 pr-3">Kind</th><th className="py-2 pr-3">Level</th>
              <th className="py-2 pr-3">Length</th><th className="py-2 pr-3">Source</th><th className="py-2 pr-3">Feedback</th><th className="py-2">Status</th>
            </tr>
          </thead>
          <tbody>
            {videos.map((v) => (
              <tr key={v.id} className={`border-b border-slate-100 dark:border-slate-700/60 ${v.approved ? '' : 'opacity-60'}`} data-testid="admin-video-row">
                <td className="py-3 pr-3">
                  <div className="flex items-center gap-3 min-w-[280px]">
                    <img src={v.thumbnail} alt="" className="h-12 w-20 rounded object-cover" loading="lazy" />
                    <div>
                      <a href={`https://www.youtube.com/watch?v=${v.youtubeId}`} target="_blank" rel="noreferrer" className="font-medium text-slate-900 dark:text-white hover:underline">{v.title}</a>
                      <p className="text-xs text-slate-600 dark:text-slate-300">{v.channel}</p>
                    </div>
                  </div>
                </td>
                <td className="py-3 pr-3 text-slate-800 dark:text-slate-100">{KIND[v.kind] || v.kind}</td>
                <td className="py-3 pr-3 text-slate-800 dark:text-slate-100 capitalize">{v.level}</td>
                <td className="py-3 pr-3 tabular-nums text-slate-800 dark:text-slate-100">{fmt(v.durationSec)}</td>
                <td className="py-3 pr-3 text-slate-800 dark:text-slate-100">{v.source === 'youtube' ? 'YouTube' : 'Curated'}</td>
                <td className="py-3 pr-3 text-xs text-slate-700 dark:text-slate-200 whitespace-nowrap">{v.helpful} up · {v.notHelpful} down · {v.watched} watched</td>
                <td className="py-3">
                  {v.approved ? (
                    <button type="button" disabled={busy === v.id} onClick={() => setApproved(v, false)} data-testid="admin-video-remove"
                      className="inline-flex items-center gap-1 rounded-lg border border-red-300 px-3 py-1.5 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-900/30 disabled:opacity-50">
                      <Trash2 className="h-4 w-4" /> Remove
                    </button>
                  ) : (
                    <button type="button" disabled={busy === v.id} onClick={() => setApproved(v, true)} data-testid="admin-video-approve"
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-400 px-3 py-1.5 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-900/30 disabled:opacity-50">
                      {busy === v.id ? <Check className="h-4 w-4" /> : <Undo2 className="h-4 w-4" />} Approve
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
