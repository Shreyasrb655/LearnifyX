import { useMemo, useState } from 'react';
import { ActionButton, ControlRow, GraphCanvas, Toggle } from './primitives';
import { useNarration, WidgetFrame } from './WidgetFrame';
import { SEARCH_EDGES, SEARCH_POSITIONS, searchTrace } from './logic';

export default function SearchExplorer({ topicId, hideCheck = false }) {
  const [dfs, setDfs] = useState(false);
  const [step, setStep] = useState(0);
  const trace = useMemo(() => searchTrace(dfs ? 'dfs' : 'bfs'), [dfs]);
  const now = trace[step];
  const done = step === trace.length - 1;
  const pathEdge = ({ from, to }) => now.path.some((n, i) => {
    const next = now.path[i + 1];
    return (n === from && next === to) || (n === to && next === from);
  });
  const toneOf = (id) => {
    if (now.path.includes(id)) return 'good';
    if (id === now.current) return 'hi';
    if (now.visited.includes(id)) return 'default';
    return now.frontier.includes(id) ? 'hi' : 'dim';
  };
  useNarration(`${dfs}:${done}`, done
    ? `Found G. The path is ${now.path.join('-')}, after expanding ${now.visited.join(', ')}.`
    : dfs ? 'DFS expands the deepest node first.' : 'BFS expands the shallowest node first.');

  return (
    <WidgetFrame title="Search Explorer" topicId={topicId} hideCheck={hideCheck} onReset={() => setStep(0)}
      intro="Search from A to G. Step through it and watch the frontier and the explored set."
      describe={() => `${dfs ? 'DFS' : 'BFS'} at step ${step}: expanded ${now.current ?? 'nothing yet'}, frontier ${now.frontier.join(', ') || 'empty'}, explored ${now.visited.join(', ') || 'empty'}.`}>
      <ControlRow>
        <Toggle label={dfs ? 'DFS' : 'BFS'} checked={dfs} onChange={(v) => { setDfs(v); setStep(0); }} />
        <ActionButton primary disabled={done} onClick={() => setStep((s) => s + 1)}>Step</ActionButton>
      </ControlRow>
      <GraphCanvas title="Search graph from A to G" height={230}
        nodes={Object.entries(SEARCH_POSITIONS).map(([id, [x, y]]) => ({ id, x, y, label: id, tone: toneOf(id) }))}
        edges={SEARCH_EDGES.map(([from, to]) => ({ from, to, tone: pathEdge({ from, to }) ? 'hi' : undefined }))} />
      <dl className="mt-3 grid gap-2 sm:grid-cols-3 text-sm">
        <div><dt className="text-text-muted">Frontier</dt><dd data-testid="search-frontier" className="font-semibold text-text-main">{now.frontier.join(', ') || 'empty'}</dd></div>
        <div><dt className="text-text-muted">Explored</dt><dd data-testid="search-visited" className="font-semibold text-text-main">{now.visited.join(', ') || 'empty'}</dd></div>
        <div><dt className="text-text-muted">Path</dt><dd data-testid="search-path" className="font-semibold text-positive">{now.path.join('-') || 'not yet'}</dd></div>
      </dl>
    </WidgetFrame>
  );
}
