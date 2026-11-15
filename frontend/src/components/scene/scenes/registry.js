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

export const SCENES = {
  sql_tables: { ...sqlTables, Component: SqlTablesScene },
  sql_filter: { ...sqlFilter, Component: SqlFilterScene },
  sql_join: { ...sqlJoin, Component: SqlJoinScene },
  sql_sets: { ...sqlSets, Component: SqlSetsScene },
  sql_aggregate: { ...sqlAggregate, Component: SqlAggregateScene },
  sql_order: { ...sqlOrder, Component: SqlOrderScene },
};
