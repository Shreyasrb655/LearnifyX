// Lazily imported lesson widgets, looked up by id (lesson flow steps) or by subject::topic (classic page).
import { lazy } from 'react';

const DBMS = 'Database Management Systems';
const AI = 'Introduction to Artificial Intelligence';
const aiVisual = (name) => lazy(() => import('./aiVisuals').then((m) => ({ default: m[name] })));

// Each widget is lazily imported once and shared by both lookups below.
const SqlExplorer = lazy(() => import('./SqlExplorer'));
const AtomicitySim = lazy(() => import('./AtomicitySim'));
const NormalizationLab = lazy(() => import('./NormalizationLab'));
const FlatFilesVsDbms = lazy(() => import('./FlatFilesVsDbms'));
const KeysIntegrity = lazy(() => import('./KeysIntegrity'));
const SearchExplorer = lazy(() => import('./SearchExplorer'));
const AgentsVisual = aiVisual('AgentsVisual');
const HeuristicVisual = aiVisual('HeuristicVisual');
const LogicVisual = aiVisual('LogicVisual');
const BayesVisual = aiVisual('BayesVisual');
const MlVisual = aiVisual('MlVisual');

/** Widgets by id, for lesson flow steps ({ type: 'widget', widget: 'SqlExplorer' }). */
export const lessonWidgetsById = {
  SqlExplorer, AtomicitySim, NormalizationLab, FlatFilesVsDbms, KeysIntegrity, SearchExplorer,
  AgentsVisual, HeuristicVisual, LogicVisual, BayesVisual, MlVisual,
};

// Keyed by subject and topic name, because older topics can share a name. A topic that isn't listed
// renders nothing, and its lesson text stands on its own.
export const REGISTRY = {
  [`${DBMS}::SQL and Relational Algebra`]: SqlExplorer,
  [`${DBMS}::Transactions and Concurrency Control`]: AtomicitySim,
  [`${DBMS}::Normalization`]: NormalizationLab,
  [`${DBMS}::Introduction to DBMS and Data Models`]: FlatFilesVsDbms,
  [`${DBMS}::The Relational Model and ER Modelling`]: KeysIntegrity,
  [`${AI}::Intelligent Agents`]: AgentsVisual,
  [`${AI}::Problem Solving and Search`]: SearchExplorer,
  [`${AI}::Informed Search and Heuristics`]: HeuristicVisual,
  [`${AI}::Knowledge Representation and Logic`]: LogicVisual,
  [`${AI}::Reasoning under Uncertainty`]: BayesVisual,
  [`${AI}::Introduction to Machine Learning`]: MlVisual,
};
