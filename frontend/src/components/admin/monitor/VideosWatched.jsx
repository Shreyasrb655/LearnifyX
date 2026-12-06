import { useCallback } from 'react';
import { videoService } from '../../../services/videoService';
import { APPROACH_META } from '../../scene/approach/approachPlan';
import { useLoad } from '../../../hooks/useLoad';
import { Panel } from './MonitorUI';
import StackTable from '../../common/StackTable.jsx';

// Phase 12, admin student detail: the videos this student watched (30 s+) or rated, with the date,
// whether they found it helpful, the understanding check, and the topic test score before the watch
// and on the next topic test after it (empty until they take one).

const when = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '-');
const HELPFUL = { true: 'Yes', false: 'No' };

function Change({ before, after }) {
  if (after == null) return <span className="text-slate-500 dark:text-slate-400">no test since</span>;
  if (before == null) return <span className="tabular-nums text-slate-700 dark:text-slate-200">{after}% (first test)</span>;
  const d = Math.round((after - before) * 10) / 10;
  const tone = d > 0 ? 'text-emerald-700 dark:text-emerald-300' : d < 0 ? 'text-red-700 dark:text-red-300' : 'text-slate-700 dark:text-slate-200';
  return <span className={`font-semibold tabular-nums ${tone}`} title={`${before}% before, ${after}% on the next test`}>{d > 0 ? '+' : ''}{d} pts</span>;
}

export default function VideosWatched({ studentId }) {
  const load = useCallback(() => videoService.adminStudentVideos(studentId).then((r) => r.data), [studentId]);
  const { data, error, loading } = useLoad(load);
  return (
    <Panel title="Videos watched" subtitle="Watched 30 s+ or rated; helpful?, the 2-question check, and the test score change on the next topic test">
      {loading && <p className="text-sm text-slate-500 dark:text-slate-400">Loading…</p>}
      {error && <p className="text-sm text-amber-700 dark:text-amber-300">Couldn't load the videos.</p>}
      {data && data.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">No videos watched yet.</p>}
      {data && data.length > 0 && (
        <StackTable className="overflow-x-auto">
          <table className="w-full text-sm" data-testid="videos-watched">
            <thead className="text-left text-xs text-slate-500 dark:text-slate-400">
              <tr><th className="py-2 pr-3">Video</th><th className="py-2 pr-3">Date</th><th className="py-2 pr-3">Helpful?</th><th className="py-2 pr-3">Check</th><th className="py-2">Test change</th></tr>
            </thead>
            <tbody>
              {data.map((v) => (
                <tr key={v.videoId} className="border-t border-slate-200 dark:border-slate-700 align-top">
                  <td className="py-2 pr-3">
                    <p className="font-medium text-slate-900 dark:text-white">{v.title}</p>
                    <p className="text-xs text-slate-600 dark:text-slate-300">{v.topicName} · {v.channel}{v.approach ? ` · ${APPROACH_META[v.approach]?.label ?? v.approach}` : ''}{v.watchSeconds ? ` · open ${Math.round(v.watchSeconds)} s` : ''}</p>
                  </td>
                  <td className="py-2 pr-3 whitespace-nowrap text-slate-700 dark:text-slate-200">{when(v.watchedAt ?? v.openedAt)}</td>
                  <td className="py-2 pr-3 text-slate-700 dark:text-slate-200">{v.helpful == null ? '-' : HELPFUL[v.helpful]}</td>
                  <td className="py-2 pr-3 text-slate-700 dark:text-slate-200">{v.check ? `${v.check.score} ${v.check.passed ? 'passed' : 'not passed'}` : '-'}</td>
                  <td className="py-2"><Change before={v.scoreBefore} after={v.scoreAfter} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </StackTable>
      )}
    </Panel>
  );
}
