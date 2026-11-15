// The fixed employees / departments data every SQL scene works on (the same rows as the SQL Explorer
// widget and the step flow), plus the two "twist" rows the join chapter brings in.
import { EMPLOYEES as BASE_EMPLOYEES, DEPARTMENTS as BASE_DEPARTMENTS } from '../../lessonWidgets/logic.js';

export const EMPLOYEES = BASE_EMPLOYEES.map((e) => ({ ...e }));
export const DEPARTMENTS = Object.entries(BASE_DEPARTMENTS).map(([id, name]) => ({ id: Number(id), name }));
export const EMP_COLUMNS = ['id', 'name', 'dept_id', 'salary'];
export const DEPT_COLUMNS = ['id', 'dept_name'];

// Join twist: a new hire with no department yet, and a department nobody works in.
export const NEW_HIRE = { id: 7, name: 'Dev', dept_id: null, salary: 39000 };
export const EMPTY_DEPT = { id: 40, name: 'Marketing' };

export const deptName = (id) => DEPARTMENTS.find((d) => d.id === id)?.name ?? EMPTY_DEPT.name;
export const empById = (id) => EMPLOYEES.find((e) => e.id === id) ?? (id === NEW_HIRE.id ? NEW_HIRE : null);
export const fmt = (n) => (n == null ? 'NULL' : Number(n).toLocaleString('en-US', { maximumFractionDigits: 0 }));
export const avg = (xs) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 0);

/** "Asha", "Asha and Ravi", "Asha, Ravi and John" */
export function listNames(names) {
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}
export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
