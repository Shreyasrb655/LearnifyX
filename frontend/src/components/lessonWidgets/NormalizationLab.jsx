import { useState } from 'react';
import { ActionButton, ControlRow, TableView } from './primitives';
import { useNarration, WidgetFrame } from './WidgetFrame';
import { inconsistentDepts, joinStudents, normalize, UNNORMALIZED } from './logic';

const inputClass = 'w-28 rounded-md border border-card-border bg-app-bg px-2 py-1 text-sm text-text-main focus:border-sage-accent focus:outline-none';

const CHECK = {
  prompt: 'Why did editing one row leave the table contradicting itself?',
  options: [
    { text: 'dept_head is stored once per student', correct: true },
    { text: 'The course column has duplicates' },
    { text: 'Each student needs two departments' },
  ],
  hint: 'Ask what dept_head really depends on: the student, or something else in the row?',
  praise: 'Exactly. dept_head depends on dept, not on the student, so it belongs in its own table.',
};

export default function NormalizationLab({ topicId, hideCheck = false }) {
  const [rows, setRows] = useState(UNNORMALIZED);
  const [lastEdited, setLastEdited] = useState(null);
  const [split, setSplit] = useState(null); // { students, departments } once normalized

  const bad = split ? [] : inconsistentDepts(rows);
  const editRow = (id, dept_head) => {
    setRows((all) => all.map((r) => (r.id === id ? { ...r, dept_head } : r)));
    setLastEdited(id);
  };
  const editDept = (dept, dept_head) => setSplit((s) => ({
    ...s, departments: s.departments.map((d) => (d.dept === dept ? { ...d, dept_head } : d)),
  }));
  const reset = () => {
    setRows(UNNORMALIZED);
    setLastEdited(null);
    setSplit(null);
  };

  useNarration(split ? 'split' : `bad:${bad.length}`, split
    ? 'Now each fact lives in one place. Change a dept_head once and every student sees it.'
    : bad.length ? 'Update anomaly! One row changed and the others with the same dept did not. The table now disagrees with itself.'
      : 'Everything agrees again.', split || !bad.length ? 'happy' : 'encourage');

  return (
    <WidgetFrame title="Anomaly and Decompose" topicId={topicId} hideCheck={hideCheck} onReset={reset} check={CHECK}
      intro="Edit a dept_head in the table below, then normalize it and edit again."
      describe={() => (split
        ? `the table is normalized into Students and Departments: ${split.departments.map((d) => `${d.dept}=${d.dept_head}`).join(', ')}.`
        : `the table is unnormalized and ${bad.length ? `department ${bad.join(', ')} has conflicting heads` : 'all rows agree'}.`)}>
      <ControlRow>
        <ActionButton primary disabled={Boolean(split)} onClick={() => setSplit(normalize(rows, lastEdited))}>Normalize (3NF)</ActionButton>
      </ControlRow>

      {!split ? (
        <>
          <TableView caption="unnormalized" rows={rows} rowKey={(r) => r.id}
            rowTone={(r) => (bad.includes(r.dept) ? 'bad' : undefined)}
            cellTone={(r, key) => (key === 'dept_head' && bad.includes(r.dept) ? 'bad' : undefined)}
            columns={[
              { key: 'student', label: 'student' },
              { key: 'dept', label: 'dept' },
              {
                key: 'dept_head', label: 'dept_head',
                render: (r) => <input aria-label={`dept_head for ${r.student}`} className={inputClass} value={r.dept_head} onChange={(e) => editRow(r.id, e.target.value)} />,
              },
              { key: 'course', label: 'course' },
            ]} />
          {bad.length > 0 && (
            <p data-testid="anomaly" role="status" className="mt-3 text-sm font-semibold text-red-400">
              Update anomaly: {bad.join(', ')} now has two different heads.
            </p>
          )}
        </>
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-2">
            <TableView caption="Students (student, dept, course)" rows={split.students} rowKey={(r) => r.id}
              columns={[{ key: 'student', label: 'student' }, { key: 'dept', label: 'dept' }, { key: 'course', label: 'course' }]} />
            <TableView caption="Departments (dept, dept_head)" rows={split.departments} rowKey={(r) => r.dept}
              columns={[
                { key: 'dept', label: 'dept' },
                {
                  key: 'dept_head', label: 'dept_head',
                  render: (d) => <input aria-label={`dept_head of ${d.dept}`} className={inputClass} value={d.dept_head} onChange={(e) => editDept(d.dept, e.target.value)} />,
                },
              ]} />
          </div>
          <div className="mt-4">
            <TableView caption="Students joined with Departments" rows={joinStudents(split)} rowKey={(r) => r.id} rowTone={() => 'good'}
              columns={[{ key: 'student', label: 'student' }, { key: 'dept', label: 'dept' }, { key: 'dept_head', label: 'dept_head' }]} />
          </div>
        </>
      )}
    </WidgetFrame>
  );
}
