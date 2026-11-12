import { useState } from 'react';
import { ControlRow, GraphCanvas, TableView, Toggle } from './primitives';
import { useNarration, WidgetFrame } from './WidgetFrame';
import { ENROLLMENTS, orphans, STUDENTS } from './logic';

const CHECK = {
  prompt: 'If student 1 is deleted, how many enrollments are left pointing at nobody?',
  options: [{ text: '1' }, { text: '2', correct: true }, { text: '4' }],
  hint: 'A foreign key is a pointer. Click the sid cells and count how many point at student 1.',
  praise: 'Right, E1 and E2 are orphans. That is a referential integrity violation.',
};

const ONE_TO_MANY = {
  title: 'One student has many enrollments',
  nodes: [
    { id: 's', x: 110, y: 70, w: 130, label: 'Students' },
    { id: 'e', x: 370, y: 70, w: 150, label: 'Enrollments', tone: 'hi' },
  ],
  edges: [{ from: 's', to: 'e', label: '1 : N', tone: 'hi' }],
};
const MANY_TO_MANY = {
  title: 'Students and courses are many to many, through a junction table',
  nodes: [
    { id: 's', x: 60, y: 70, w: 100, label: 'Students' },
    { id: 'e', x: 240, y: 70, w: 110, label: 'Enrollments', tone: 'hi' },
    { id: 'c', x: 420, y: 70, w: 100, label: 'Courses' },
  ],
  edges: [{ from: 's', to: 'e', label: '1 : N', tone: 'hi' }, { from: 'e', to: 'c', label: 'N : 1', tone: 'hi' }],
};

export default function KeysIntegrity({ topicId, hideCheck = false }) {
  const [selected, setSelected] = useState(null); // the sid the clicked FK points at
  const [deleted, setDeleted] = useState(false);
  const [manyToMany, setManyToMany] = useState(false);

  const students = deleted ? STUDENTS.filter((s) => s.sid !== 1) : STUDENTS;
  const orphaned = orphans(students, ENROLLMENTS).map((e) => e.eid);
  const reset = () => {
    setSelected(null);
    setDeleted(false);
    setManyToMany(false);
  };

  const pointsAt = STUDENTS.find((s) => s.sid === selected);
  useNarration(`${deleted}:${selected}:${manyToMany}`, deleted
    ? 'Student 1 is gone but E1 and E2 still point at them. Those orphans break referential integrity.'
    : manyToMany ? 'Students and courses are many to many, so Enrollments sits between them as a junction table.'
      : pointsAt ? `That foreign key points at ${pointsAt.name}'s primary key. That is how the tables link.` : 'Everything points somewhere valid.',
  deleted ? 'encourage' : 'happy');

  const diagram = manyToMany ? MANY_TO_MANY : ONE_TO_MANY;
  return (
    <WidgetFrame title="Keys and Referential Integrity" topicId={topicId} hideCheck={hideCheck} onReset={reset} check={CHECK}
      intro="Click a sid in Enrollments to follow the foreign key to its primary key. Then try deleting a student."
      describe={() => `student 1 is ${deleted ? 'deleted' : 'present'}, orphaned enrollments: ${orphaned.join(', ') || 'none'}.`}>
      <ControlRow>
        <Toggle label="Delete student 1" checked={deleted} onChange={setDeleted} />
        <Toggle label="Show M:N with a junction table" checked={manyToMany} onChange={setManyToMany} />
      </ControlRow>
      <div className="grid gap-4 md:grid-cols-2">
        <TableView caption="Students (PK: sid)" rows={students} rowKey={(s) => s.sid}
          rowTone={(s) => (s.sid === selected ? 'hi' : undefined)}
          columns={[{ key: 'sid', label: 'sid', numeric: true }, { key: 'name', label: 'name' }]} />
        <TableView caption="Enrollments (FK: sid)" rows={ENROLLMENTS} rowKey={(e) => e.eid}
          rowTone={(e) => (orphaned.includes(e.eid) ? 'bad' : e.sid === selected ? 'hi' : undefined)}
          cellTone={(e, key) => (key === 'sid' && orphaned.includes(e.eid) ? 'bad' : undefined)}
          onCellClick={(e) => setSelected(e.sid)} cellClickable={(e, key) => key === 'sid'}
          columns={[{ key: 'eid', label: 'eid' }, { key: 'sid', label: 'sid', numeric: true }, { key: 'course', label: 'course' }]} />
      </div>
      <p data-testid="fk-status" role="status" className={`mt-3 text-sm font-semibold ${orphaned.length ? 'text-red-400' : 'text-text-main'}`}>
        {orphaned.length ? `Integrity violation: ${orphaned.join(' and ')} are orphans.` : pointsAt ? `sid ${pointsAt.sid} points at ${pointsAt.name}.` : 'Every foreign key matches a student.'}
      </p>
      <div className="mt-3">
        <GraphCanvas title={diagram.title} nodes={diagram.nodes} edges={diagram.edges} height={130} />
      </div>
    </WidgetFrame>
  );
}
