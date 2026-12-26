import { motion } from 'framer-motion';
import { Database, FileSpreadsheet, Pencil, Trash2, TriangleAlert } from 'lucide-react';
import { ToolButton } from './sceneUi';
import { FILE_ROWS, NEW_PHONE, RIYA_ROWS, caseOf } from './DbFilesScene.logic';

// Intro ch1 "Why not just files?": one flat orders file where Riya's phone is stored three times.
// Tap the copies, update one (the copies disagree), delete Diya's only row (she vanishes), then see
// the database version where each fact lives once. config.case 'library' (Phase 4): a loans file,
// with only the delete buttons.

const cellCls = 'px-3 py-2 font-mono text-sm';

function FileTable({ state, derived, dispatch }) {
  const D = caseOf(state);
  const FILE_COLUMNS = D.cols;
  const orders = state.case === 'orders';
  return (
    <section className="scene-card overflow-hidden">
      <header className="px-4 py-2 border-b border-scene-line flex items-center gap-2">
        <FileSpreadsheet className="h-4 w-4 text-scene-ink-soft" />
        <span className="font-mono font-semibold text-scene-ink">{D.file}</span>
        <span className="text-xs text-scene-ink-soft ml-auto">one row per {orders ? 'order' : 'loan'}, everything in one place</span>
      </header>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-scene-line">
              {FILE_COLUMNS.map((c) => <th key={c} className="px-3 py-1.5 text-left font-mono text-xs text-scene-ink-soft">{c}</th>)}
              <th className="w-24" />
            </tr>
          </thead>
          <tbody>
            {D.rows.map((r) => {
              if (state.deleted === r.id) {
                return (
                  <tr key={r.id} className="border-b border-scene-line/60 last:border-0">
                    <td colSpan={FILE_COLUMNS.length + 1} className="px-3 py-2 text-sm text-scene-wrong-ink italic" data-scene-id="deleted-row">
                      row deleted — and {r.student}'s {orders ? 'phone number' : 'email'} went with it
                    </td>
                  </tr>
                );
              }
              const phone = derived.phoneOf(r) ?? r.phone;
              const edited = state.editedRow === r.id;
              const stale = state.editedRow != null && RIYA_ROWS.includes(r.id) && !edited;
              return (
                <tr key={r.id} className="border-b border-scene-line/60 last:border-0">
                  <td className={cellCls}>{r.id}</td>
                  <td className={cellCls}>{r.student}</td>
                  <td className="px-1 py-1">
                    <button type="button" data-scene-id={`cell-phone-${r.id}`} onClick={() => dispatch({ type: 'tapPhone', row: r.id })}
                      className={`px-2 py-1 rounded-md font-mono text-sm transition-colors ${state.dupTapped.includes(r.id)
                        ? 'bg-scene-frontier-fill text-scene-ink ring-2 ring-scene-frontier/60'
                        : stale ? 'bg-scene-wrong-fill text-scene-wrong-ink' : edited ? 'bg-scene-accent/20 text-scene-ink' : 'text-scene-ink hover:bg-scene-line/50'}`}>
                      {phone}{stale && <TriangleAlert className="inline h-3.5 w-3.5 ml-1.5 -mt-0.5" />}
                    </button>
                  </td>
                  <td className={cellCls}>{r.course}</td>
                  <td className={cellCls}>{r.fee.toLocaleString('en-US')}</td>
                  <td className="px-2 py-1 text-right whitespace-nowrap">
                    {orders && (
                      <button type="button" data-scene-id={`edit-${r.id}`} title={`Update ${r.student}'s phone in this row`}
                        onClick={() => dispatch({ type: 'editPhone', row: r.id })}
                        className="p-1.5 rounded-md text-scene-ink-soft hover:text-scene-ink hover:bg-scene-line/50" aria-label={`Update phone in ${r.id}`}>
                        <Pencil className="h-4 w-4" />
                      </button>
                    )}
                    <button type="button" data-scene-id={`delete-${r.id}`} title="Delete this row"
                      onClick={() => dispatch({ type: 'deleteRow', row: r.id })}
                      className="p-1.5 rounded-md text-scene-ink-soft hover:text-scene-wrong-ink hover:bg-scene-line/50" aria-label={`Delete ${r.id}`}>
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {state.editedRow && (
        <p className="px-4 py-2 border-t border-scene-line text-sm text-scene-wrong-ink" data-scene-id="inconsistency-note">
          The file now holds two different numbers for Riya. Which one is right? Nobody knows.
        </p>
      )}
    </section>
  );
}

function DbView({ state, dispatch }) {
  const students = [
    { usn: 'S1', name: 'Riya', phone: state.dbFixed ? NEW_PHONE : '98401 22110' },
    { usn: 'S2', name: 'Arjun', phone: '77215 90331' },
    { usn: 'S3', name: 'Diya', phone: '90112 48760' },
  ];
  const orders = FILE_ROWS.map((r) => ({ id: r.id, usn: r.student === 'Riya' ? 'S1' : r.student === 'Arjun' ? 'S2' : 'S3', course: r.course, fee: r.fee }));
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <section className="scene-card edge-result overflow-hidden">
        <header className="px-4 py-2 border-b border-scene-line flex items-center gap-2">
          <Database className="h-4 w-4 text-scene-accent-ink" /><span className="font-mono font-semibold text-scene-ink">students</span>
          <span className="text-xs text-scene-ink-soft ml-auto">each fact once</span>
        </header>
        <table className="w-full text-sm">
          <thead><tr className="border-b border-scene-line">{['usn', 'name', 'phone', ''].map((c, i) => <th key={i} className="px-3 py-1.5 text-left font-mono text-xs text-scene-ink-soft">{c}</th>)}</tr></thead>
          <tbody>
            {students.map((s) => (
              <tr key={s.usn} className="border-b border-scene-line/60 last:border-0">
                <td className={cellCls}>{s.usn}</td>
                <td className={cellCls}>{s.name}</td>
                <td className={`${cellCls} ${state.dbFixed && s.usn === 'S1' ? 'text-scene-accent-ink font-semibold' : ''}`}>{s.phone}</td>
                <td className="px-2 py-1 text-right">
                  {s.usn === 'S1' && (
                    <button type="button" data-scene-id="db-edit-riya" title="Update Riya's phone once"
                      onClick={() => dispatch({ type: 'editPhone', row: s.usn })}
                      className="p-1.5 rounded-md text-scene-ink-soft hover:text-scene-ink hover:bg-scene-line/50" aria-label="Update Riya's phone">
                      <Pencil className="h-4 w-4" />
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {state.dbFixed && (
          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="px-4 py-2 border-t border-scene-line text-sm text-scene-accent-ink" data-scene-id="db-fixed-note">
            One update. Every order now shows the new number, because orders only store her usn.
          </motion.p>
        )}
      </section>
      <section className="scene-card overflow-hidden">
        <header className="px-4 py-2 border-b border-scene-line"><span className="font-mono font-semibold text-scene-ink">orders</span></header>
        <table className="w-full text-sm">
          <thead><tr className="border-b border-scene-line">{['order_id', 'usn', 'course', 'fee'].map((c) => <th key={c} className="px-3 py-1.5 text-left font-mono text-xs text-scene-ink-soft">{c}</th>)}</tr></thead>
          <tbody>
            {orders.map((o) => (
              <tr key={o.id} className="border-b border-scene-line/60 last:border-0">
                <td className={cellCls}>{o.id}</td>
                <td className={`${cellCls} text-scene-special-ink`}>{o.usn}</td>
                <td className={cellCls}>{o.course}</td>
                <td className={cellCls}>{o.fee.toLocaleString('en-US')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}

function DbFilesScene({ state, derived, dispatch }) {
  return (
    <div className="space-y-4">
      <div className="scene-card edge-controls px-3 py-2.5 flex flex-wrap items-center gap-2">
        {state.case === 'orders' && (<>
        <ToolButton id="view-file" active={state.view === 'file'} onClick={() => dispatch({ type: 'switchView', view: 'file' })}>
          <FileSpreadsheet className="h-4 w-4" /> The flat file
        </ToolButton>
        <ToolButton id="view-db" active={state.view === 'db'} onClick={() => dispatch({ type: 'switchView', view: 'db' })}>
          <Database className="h-4 w-4" /> The database
        </ToolButton>
        {state.view === 'file' && derived.dupCount > 0 && (
          <span className="text-xs text-scene-ink-soft">Riya's number is stored {derived.dupCount > 2 ? 'three times' : 'more than once'} — that's redundancy.</span>
        )}
        </>)}
        {state.case !== 'orders' && <span className="text-sm text-scene-ink">A library keeps every loan in one file. Each member's email is written on every one of their loans.</span>}
      </div>
      {state.view === 'file' ? <FileTable state={state} derived={derived} dispatch={dispatch} /> : <DbView state={state} dispatch={dispatch} />}
    </div>
  );
}

export default DbFilesScene;
