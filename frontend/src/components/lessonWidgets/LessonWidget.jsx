import { lazy, Suspense } from 'react';
import { WidgetBoundary } from './WidgetFrame';

const DBMS = 'Database Management Systems';
const AI = 'Introduction to Artificial Intelligence';
const aiVisual = (name) => lazy(() => import('./aiVisuals').then((m) => ({ default: m[name] })));

// Keyed by subject and topic name, because older topics can share a name. A topic that isn't listed
// renders nothing, and its lesson text stands on its own.
const REGISTRY = {
  [`${DBMS}::SQL and Relational Algebra`]: lazy(() => import('./SqlExplorer')),
  [`${DBMS}::Transactions and Concurrency Control`]: lazy(() => import('./AtomicitySim')),
  [`${DBMS}::Normalization`]: lazy(() => import('./NormalizationLab')),
  [`${DBMS}::Introduction to DBMS and Data Models`]: lazy(() => import('./FlatFilesVsDbms')),
  [`${DBMS}::The Relational Model and ER Modelling`]: lazy(() => import('./KeysIntegrity')),
  [`${AI}::Intelligent Agents`]: aiVisual('AgentsVisual'),
  [`${AI}::Problem Solving and Search`]: lazy(() => import('./SearchExplorer')),
  [`${AI}::Informed Search and Heuristics`]: aiVisual('HeuristicVisual'),
  [`${AI}::Knowledge Representation and Logic`]: aiVisual('LogicVisual'),
  [`${AI}::Reasoning under Uncertainty`]: aiVisual('BayesVisual'),
  [`${AI}::Introduction to Machine Learning`]: aiVisual('MlVisual'),
};

/** The interactive widget for a lesson, if it has one. */
export default function LessonWidget({ subject, topic }) {
  const Widget = REGISTRY[`${subject}::${topic.name}`];
  if (!Widget) return null;
  return (
    <WidgetBoundary>
      <Suspense fallback={<div className="h-64 bg-card-bg rounded-2xl animate-pulse" />}>
        <Widget topicId={topic.id} />
      </Suspense>
    </WidgetBoundary>
  );
}
