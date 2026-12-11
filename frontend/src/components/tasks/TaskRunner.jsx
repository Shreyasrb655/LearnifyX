import AgentRunTask from './AgentRunTask.jsx';
import SearchOrderTask from './SearchOrderTask.jsx';
import SqlTask from './SqlTask.jsx';
import NormaliseTask from './NormaliseTask.jsx';

export const TASK_LABELS = { agent_run: 'Follow the rule', search_order: 'Trace the search', sql_query: 'Write the query', normalise: 'Split the table' };
const BY_KIND = { agent_run: AgentRunTask, search_order: SearchOrderTask, sql_query: SqlTask, normalise: NormaliseTask };

/** One interactive task (class tests, topic visual tests and the evaluation all use this). The prompt is shown by the caller. */
export default function TaskRunner({ question, value, onChange, disabled = false }) {
  const { task, ...spec } = question.presentation ?? {};
  const Task = BY_KIND[task];
  if (!Task) return <p className="text-sm text-text-muted">This task type is not supported.</p>;
  return <Task key={question.question_id} spec={spec} value={value} onChange={onChange} disabled={disabled} />;
}
