// The interactive task bank for the four built topics. Each entry is a FIXED instance. The answer key is
// never typed here: load_tasks.mjs computes it with the solver of its kind (tasks/index.js computeKey) and
// verify_task_keys.mjs recomputes it. `pool`: 'test' (class tests + topic visual tests) or 'eval' (evaluation).
// Prompts are self-contained: capital letter, setup restated, no reference to another question.
export const COMPANY_DB = `
CREATE TABLE departments (id INTEGER PRIMARY KEY, dept_name TEXT);
INSERT INTO departments VALUES (10,'Sales'),(20,'Engineering'),(30,'Research'),(40,'Marketing');
CREATE TABLE employees (id INTEGER PRIMARY KEY, name TEXT, dept_id INTEGER, salary INTEGER);
INSERT INTO employees VALUES (1,'Asha',10,42000),(2,'Ravi',10,46000),(3,'Meena',20,62000),(4,'John',20,51000),(5,'Priya',30,47000),(6,'Karan',30,72000);
`;
export const COMPANY_TABLES = [
  { name: 'employees', columns: ['id', 'name', 'dept_id', 'salary'] },
  { name: 'departments', columns: ['id', 'dept_name'] },
];
export const COLLEGE_DB = `
CREATE TABLE students (usn TEXT PRIMARY KEY, name TEXT, branch TEXT, cgpa REAL);
INSERT INTO students VALUES ('U01','Anita','ISE',8.6),('U02','Bharat','CSE',7.2),('U03','Chitra','ISE',9.1),('U04','Dev','ECE',7.9),('U05','Esha','CSE',8.0);
CREATE TABLE marks (usn TEXT, subject TEXT, score INTEGER);
INSERT INTO marks VALUES ('U01','DBMS',82),('U01','AI',74),('U02','DBMS',55),('U02','AI',61),('U03','DBMS',93),('U03','AI',88),('U04','DBMS',70),('U05','AI',79);
`;
export const COLLEGE_TABLES = [
  { name: 'students', columns: ['usn', 'name', 'branch', 'cgpa'] },
  { name: 'marks', columns: ['usn', 'subject', 'score'] },
];

const agentRules = 'The robot follows the rule shown. Press the action it takes at each step. The task ends when no dirt is left.';
const searchRules = {
  bfs: 'Tap the nodes in the order breadth-first search expands them. A node joins the frontier when its parent is expanded; children are added in the order shown in the Edges list. When the goal has been expanded, tap the nodes of the final path from the start to the goal.',
  dfs: 'Tap the nodes in the order depth-first search expands them. Children are tried in the order shown in the Edges list (first listed first). When the goal has been expanded, tap the nodes of the final path from the start to the goal.',
  ucs: 'Tap the nodes in the order uniform-cost search expands them (cheapest total cost first; ties: the node that joined the frontier first). If a node is reached again at the same cost, keep the first way found. When the goal has been expanded, tap the nodes of the final path from the start to the goal.',
};

export const TASKS = [
  // ---------------- Intelligent Agents ----------------
  { id: 'agent-1', topic: 'Intelligent Agents', pool: 'test', difficulty: 'easy', kind: 'agent_run',
    prompt: 'A cleaning robot works in a corridor of three squares, A, B and C, from left to right. It starts on A facing east. A is clean; B and C are dirty. Press the action the robot takes at each step, following its rule.',
    spec: { w: 3, h: 1, walls: [], dirt: [[1, 0], [2, 0]], start: [0, 0, 'E'], program: 'reflex' } },
  { id: 'agent-2', topic: 'Intelligent Agents', pool: 'test', difficulty: 'medium', kind: 'agent_run',
    prompt: 'A cleaning robot works in a room of three by two squares. It starts in the top-left square facing east. The squares at the top-right and bottom-right are dirty. Press the action the robot takes at each step, following its rule.',
    spec: { w: 3, h: 2, walls: [], dirt: [[2, 0], [2, 1]], start: [0, 0, 'E'], program: 'reflex_bump' } },
  { id: 'agent-3', topic: 'Intelligent Agents', pool: 'test', difficulty: 'hard', kind: 'agent_run',
    prompt: 'A cleaning robot with a memory works in a room of three by two squares with one wall block. It starts in the top-left square facing east. The bottom-left and bottom-right squares are dirty. Press the action the robot takes at each step, following its rule.',
    spec: { w: 3, h: 2, walls: [[1, 1]], dirt: [[0, 1], [2, 1]], start: [0, 0, 'E'], program: 'model' } },
  { id: 'agent-e1', topic: 'Intelligent Agents', pool: 'eval', difficulty: 'easy', kind: 'agent_run',
    prompt: 'A cleaning robot works in a corridor of four squares from left to right. It starts on the first square facing east. The first and last squares are dirty. Press the action the robot takes at each step, following its rule.',
    spec: { w: 4, h: 1, walls: [], dirt: [[0, 0], [3, 0]], start: [0, 0, 'E'], program: 'reflex' } },
  { id: 'agent-e2', topic: 'Intelligent Agents', pool: 'eval', difficulty: 'medium', kind: 'agent_run',
    prompt: 'A cleaning robot works in a room of two by two squares. It starts in the top-left square facing east. The top-right and bottom-left squares are dirty. Press the action the robot takes at each step, following its rule.',
    spec: { w: 2, h: 2, walls: [], dirt: [[1, 0], [0, 1]], start: [0, 0, 'E'], program: 'reflex_bump' } },
  // ---------------- Problem Solving and Search ----------------
  { id: 'search-1', topic: 'Problem Solving and Search', pool: 'test', difficulty: 'easy', kind: 'search_order',
    prompt: 'Breadth-first search looks for goal G starting from S in the tree shown. Tap the nodes in the order the search expands them, then tap the nodes of the final path.',
    spec: { algo: 'bfs', start: 'S', goal: 'G',
      nodes: [{ id: 'S', x: 50, y: 10 }, { id: 'A', x: 25, y: 38 }, { id: 'B', x: 75, y: 38 }, { id: 'C', x: 10, y: 70 }, { id: 'D', x: 38, y: 70 }, { id: 'E', x: 62, y: 70 }, { id: 'G', x: 88, y: 70 }],
      edges: [['S', 'A'], ['S', 'B'], ['A', 'C'], ['A', 'D'], ['B', 'E'], ['B', 'G']] } },
  { id: 'search-2', topic: 'Problem Solving and Search', pool: 'test', difficulty: 'medium', kind: 'search_order',
    prompt: 'Depth-first search looks for goal R starting from S in the tree shown. Tap the nodes in the order the search expands them, then tap the nodes of the final path.',
    spec: { algo: 'dfs', start: 'S', goal: 'R',
      nodes: [{ id: 'S', x: 50, y: 10 }, { id: 'M', x: 28, y: 42 }, { id: 'K', x: 74, y: 42 }, { id: 'Q', x: 14, y: 76 }, { id: 'P', x: 42, y: 76 }, { id: 'R', x: 74, y: 76 }],
      edges: [['S', 'M'], ['S', 'K'], ['M', 'Q'], ['M', 'P'], ['K', 'R']] } },
  { id: 'search-3', topic: 'Problem Solving and Search', pool: 'test', difficulty: 'hard', kind: 'search_order',
    prompt: 'Uniform-cost search looks for goal G starting from S in the weighted graph shown (the number on each edge is its cost). Tap the nodes in the order the search expands them, then tap the nodes of the cheapest path.',
    spec: { algo: 'ucs', start: 'S', goal: 'G',
      nodes: [{ id: 'S', x: 12, y: 50 }, { id: 'A', x: 40, y: 18 }, { id: 'B', x: 40, y: 82 }, { id: 'C', x: 68, y: 50 }, { id: 'G', x: 92, y: 50 }],
      edges: [['S', 'A', 2], ['S', 'B', 5], ['A', 'C', 4], ['A', 'G', 9], ['B', 'C', 1], ['C', 'G', 3]] } },
  { id: 'search-e1', topic: 'Problem Solving and Search', pool: 'eval', difficulty: 'medium', kind: 'search_order',
    prompt: 'Breadth-first search looks for goal G starting from S in the graph shown (a node already waiting on the frontier is not added again). Tap the nodes in the order the search expands them, then tap the nodes of the final path.',
    spec: { algo: 'bfs', start: 'S', goal: 'G',
      nodes: [{ id: 'S', x: 12, y: 50 }, { id: 'A', x: 38, y: 20 }, { id: 'B', x: 38, y: 80 }, { id: 'C', x: 64, y: 20 }, { id: 'D', x: 64, y: 80 }, { id: 'G', x: 90, y: 50 }],
      edges: [['S', 'A'], ['S', 'B'], ['A', 'C'], ['B', 'C'], ['B', 'D'], ['C', 'G'], ['D', 'G']] } },
  { id: 'search-e2', topic: 'Problem Solving and Search', pool: 'eval', difficulty: 'medium', kind: 'search_order',
    prompt: 'Depth-first search looks for goal G starting from S in the tree shown. Tap the nodes in the order the search expands them, then tap the nodes of the final path.',
    spec: { algo: 'dfs', start: 'S', goal: 'G',
      nodes: [{ id: 'S', x: 50, y: 10 }, { id: 'A', x: 18, y: 42 }, { id: 'B', x: 50, y: 42 }, { id: 'C', x: 84, y: 42 }, { id: 'D', x: 18, y: 76 }, { id: 'E', x: 40, y: 76 }, { id: 'G', x: 62, y: 76 }],
      edges: [['S', 'A'], ['S', 'B'], ['S', 'C'], ['A', 'D'], ['B', 'E'], ['B', 'G']] } },
  // ---------------- SQL and Relational Algebra ----------------
  { id: 'sql-1', topic: 'SQL and Relational Algebra', pool: 'test', difficulty: 'easy', kind: 'sql_query',
    prompt: 'The employees table has columns id, name, dept_id and salary. Write a query that returns the name and salary of every employee who earns more than 45000, highest salary first.',
    spec: { schema: COMPANY_DB, tables: COMPANY_TABLES, ordered: true }, reference: 'SELECT name, salary FROM employees WHERE salary > 45000 ORDER BY salary DESC' },
  { id: 'sql-2', topic: 'SQL and Relational Algebra', pool: 'test', difficulty: 'medium', kind: 'sql_query',
    prompt: 'The employees table (id, name, dept_id, salary) and the departments table (id, dept_name) are linked by dept_id = departments.id. Write a query that returns each employee\'s name together with the name of their department.',
    spec: { schema: COMPANY_DB, tables: COMPANY_TABLES, ordered: false }, reference: 'SELECT e.name, d.dept_name FROM employees e JOIN departments d ON e.dept_id = d.id' },
  { id: 'sql-3', topic: 'SQL and Relational Algebra', pool: 'test', difficulty: 'hard', kind: 'sql_query',
    prompt: 'The employees table (id, name, dept_id, salary) and the departments table (id, dept_name) are linked by dept_id = departments.id. Write a query that returns each department name with its average salary, keeping only departments whose average salary is above 50000.',
    spec: { schema: COMPANY_DB, tables: COMPANY_TABLES, ordered: false }, reference: 'SELECT d.dept_name, AVG(e.salary) FROM employees e JOIN departments d ON e.dept_id = d.id GROUP BY d.dept_name HAVING AVG(e.salary) > 50000' },
  { id: 'sql-e1', topic: 'SQL and Relational Algebra', pool: 'eval', difficulty: 'easy', kind: 'sql_query',
    prompt: 'The students table has columns usn, name, branch and cgpa. Write a query that returns the usn and name of every student whose cgpa is at least 8.0.',
    spec: { schema: COLLEGE_DB, tables: COLLEGE_TABLES, ordered: false }, reference: 'SELECT usn, name FROM students WHERE cgpa >= 8.0' },
  { id: 'sql-e2', topic: 'SQL and Relational Algebra', pool: 'eval', difficulty: 'medium', kind: 'sql_query',
    prompt: 'The students table (usn, name, branch, cgpa) and the marks table (usn, subject, score) are linked by usn. Write a query that returns each student\'s name with the total of their scores across all subjects.',
    spec: { schema: COLLEGE_DB, tables: COLLEGE_TABLES, ordered: false }, reference: 'SELECT s.name, SUM(m.score) FROM students s JOIN marks m ON m.usn = s.usn GROUP BY s.usn, s.name' },
  // ---------------- Normalization ----------------
  { id: 'norm-1', topic: 'Normalization', pool: 'test', difficulty: 'medium', kind: 'normalise',
    prompt: 'The table Enrol(usn, course, student_name, fee, mark) has the dependencies shown, and its key is (usn, course). Build new tables from its columns until every table is in 2NF and nothing is lost.',
    spec: { name: 'Enrol', attrs: ['usn', 'course', 'student_name', 'fee', 'mark'], fds: [[['usn'], ['student_name']], [['course'], ['fee']], [['usn', 'course'], ['mark']]], target: '2NF' } },
  { id: 'norm-2', topic: 'Normalization', pool: 'test', difficulty: 'medium', kind: 'normalise',
    prompt: 'The table Student(usn, name, dept, hod) has the dependencies shown, and its key is usn. Build new tables from its columns until every table is in 3NF and nothing is lost.',
    spec: { name: 'Student', attrs: ['usn', 'name', 'dept', 'hod'], fds: [[['usn'], ['name', 'dept']], [['dept'], ['hod']]], target: '3NF' } },
  { id: 'norm-3', topic: 'Normalization', pool: 'test', difficulty: 'hard', kind: 'normalise',
    prompt: 'The table Coaching(student, course, teacher) has the dependencies shown: each teacher teaches one course, and a student has one teacher per course. Build new tables from its columns until every table is in BCNF and the join loses nothing.',
    spec: { name: 'Coaching', attrs: ['student', 'course', 'teacher'], fds: [[['student', 'course'], ['teacher']], [['teacher'], ['course']]], target: 'BCNF' } },
  { id: 'norm-e1', topic: 'Normalization', pool: 'eval', difficulty: 'medium', kind: 'normalise',
    prompt: 'The table OrderLine(order_id, product, customer, price, qty) has the dependencies shown, and its key is (order_id, product). Build new tables from its columns until every table is in 2NF and nothing is lost.',
    spec: { name: 'OrderLine', attrs: ['order_id', 'product', 'customer', 'price', 'qty'], fds: [[['order_id'], ['customer']], [['product'], ['price']], [['order_id', 'product'], ['qty']]], target: '2NF' } },
  { id: 'norm-e2', topic: 'Normalization', pool: 'eval', difficulty: 'medium', kind: 'normalise',
    prompt: 'The table Employee(emp_id, emp_name, dept_id, dept_name) has the dependencies shown, and its key is emp_id. Build new tables from its columns until every table is in 3NF and nothing is lost.',
    spec: { name: 'Employee', attrs: ['emp_id', 'emp_name', 'dept_id', 'dept_name'], fds: [[['emp_id'], ['emp_name', 'dept_id']], [['dept_id'], ['dept_name']]], target: '3NF' } },
];
