// Scene kinds a lesson's chapters can use (lessons.scene.chapters[].scene.kind). Each entry is
// { init(config), reduce(state, action) -> { state, reject? }, derive(state), narrate(action, prev, next), Component }:
// the logic lives in <Scene>.logic.js (no React), the drawing in <Scene>.jsx.
// Keep this list in step with SCENE_KINDS in backend/scripts/lib/sceneValidation.mjs.
import * as sqlTables from './SqlTablesScene.logic';
import SqlTablesScene from './SqlTablesScene';
import * as sqlFilter from './SqlFilterScene.logic';
import SqlFilterScene from './SqlFilterScene';
import * as sqlJoin from './SqlJoinScene.logic';
import SqlJoinScene from './SqlJoinScene';
import * as sqlSets from './SqlSetsScene.logic';
import SqlSetsScene from './SqlSetsScene';
import * as sqlAggregate from './SqlAggregateScene.logic';
import SqlAggregateScene from './SqlAggregateScene';
import * as sqlOrder from './SqlOrderScene.logic';
import SqlOrderScene from './SqlOrderScene';
import * as dbFiles from './DbFilesScene.logic';
import DbFilesScene from './DbFilesScene';
import * as dbLevels from './DbLevelsScene.logic';
import DbLevelsScene from './DbLevelsScene';
import * as dbModels from './DbModelsScene.logic';
import DbModelsScene from './DbModelsScene';
import * as erKeys from './ErKeysScene.logic';
import ErKeysScene from './ErKeysScene';
import * as erBuild from './ErBuildScene.logic';
import ErBuildScene from './ErBuildScene';
import * as erMap from './ErMapScene.logic';
import ErMapScene from './ErMapScene';
import * as nfAtomic from './NfAtomicScene.logic';
import NfAtomicScene from './NfAtomicScene';
import * as nfPartial from './NfPartialScene.logic';
import NfPartialScene from './NfPartialScene';
import * as nfTransitive from './NfTransitiveScene.logic';
import NfTransitiveScene from './NfTransitiveScene';
import * as nfBcnf from './NfBcnfScene.logic';
import NfBcnfScene from './NfBcnfScene';
import * as txnAtomic from './TxnAtomicScene.logic';
import TxnAtomicScene from './TxnAtomicScene';
import * as txnInterleave from './TxnInterleaveScene.logic';
import TxnInterleaveScene from './TxnInterleaveScene';
import * as txnLocks from './TxnLocksScene.logic';
import TxnLocksScene from './TxnLocksScene';
import * as searchMap from './SearchMapScene.logic';
import SearchMapScene from './SearchMapScene';
import * as searchRun from './SearchRunScene.logic';
import SearchRunScene from './SearchRunScene';
import * as informedGrid from './InformedGridScene.logic';
import InformedGridScene from './InformedGridScene';
import * as bayesDots from './BayesDotsScene.logic';
import BayesDotsScene from './BayesDotsScene';
import * as mlBoundary from './MlBoundaryScene.logic';
import MlBoundaryScene from './MlBoundaryScene';
import * as agentPeas from './AgentPeasScene.logic';
import AgentPeasScene from './AgentPeasScene';
import * as agentWorld from './AgentWorldScene.logic';
import AgentWorldScene from './AgentWorldScene';
import * as logicWorld from './LogicWorldScene.logic';
import LogicWorldScene from './LogicWorldScene';

export const SCENES = {
  sql_tables: { ...sqlTables, Component: SqlTablesScene },
  sql_filter: { ...sqlFilter, Component: SqlFilterScene },
  sql_join: { ...sqlJoin, Component: SqlJoinScene },
  sql_sets: { ...sqlSets, Component: SqlSetsScene },
  sql_aggregate: { ...sqlAggregate, Component: SqlAggregateScene },
  sql_order: { ...sqlOrder, Component: SqlOrderScene },
  db_files: { ...dbFiles, Component: DbFilesScene },
  db_levels: { ...dbLevels, Component: DbLevelsScene },
  db_models: { ...dbModels, Component: DbModelsScene },
  er_keys: { ...erKeys, Component: ErKeysScene },
  er_build: { ...erBuild, Component: ErBuildScene },
  er_map: { ...erMap, Component: ErMapScene },
  nf_atomic: { ...nfAtomic, Component: NfAtomicScene },
  nf_partial: { ...nfPartial, Component: NfPartialScene },
  nf_transitive: { ...nfTransitive, Component: NfTransitiveScene },
  nf_bcnf: { ...nfBcnf, Component: NfBcnfScene },
  txn_atomic: { ...txnAtomic, Component: TxnAtomicScene },
  txn_interleave: { ...txnInterleave, Component: TxnInterleaveScene },
  txn_locks: { ...txnLocks, Component: TxnLocksScene },
  search_map: { ...searchMap, Component: SearchMapScene },
  search_run: { ...searchRun, Component: SearchRunScene },
  informed_grid: { ...informedGrid, Component: InformedGridScene },
  bayes_dots: { ...bayesDots, Component: BayesDotsScene },
  ml_boundary: { ...mlBoundary, Component: MlBoundaryScene },
  agent_peas: { ...agentPeas, Component: AgentPeasScene },
  agent_world: { ...agentWorld, Component: AgentWorldScene },
  logic_world: { ...logicWorld, Component: LogicWorldScene },
};
