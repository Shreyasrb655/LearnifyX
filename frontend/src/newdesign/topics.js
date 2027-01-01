// What the new design shows for a topic: its animation, colours and a question to think about. By name, as in the database.
// accent: text and buttons (readable on white); light and sky: the background behind the animation.
const url = Object.fromEntries(Object.entries(import.meta.glob('./rive/{ai,dbms}*.riv', { query: '?url', import: 'default', eager: true })).map(([k, v]) => [k.slice(7, -4), v]));
const T = (file, accent, light, sky, ask, short) => ({ file: url[file], accent, light, sky, ask, short });
export const DBMS = {
  'Introduction to DBMS and Data Models': T('dbms1', '#643ecb', '#eae2ff', '#aba6fc', 'Two offices keep their own copy of a phone number. What goes wrong when it changes?', 'Databases'),
  'The Relational Model and ER Modelling': T('dbms2', '#00756a', '#dcfaf2', '#71dace', 'How can two tables be connected without storing a name twice?', 'Relations'),
  'SQL and Relational Algebra': T('dbms3', '#6040d8', '#eee9ff', '#99cafa', 'When you combine two tables, what happens to a row without a match?', 'SQL'),
  Normalization: T('dbms4', '#2652b9', '#e3eeff', '#98b6ff', 'A department name is stored in 50 rows. What happens when it gets a new name?', 'Normal forms'),
  'Transactions and Concurrency Control': T('dbms5', '#ac375b', '#ffebef', '#ffb69f', 'The power fails in the middle of a bank transfer. What must the database do?', 'Transactions'),
};
export const AI = {
  'Intelligent Agents': T('ai1', '#1755af', '#e3efff', '#87c6ff', 'What can a robot sense, and what can it change?', 'Agents'),
  'Problem Solving and Search': T('ai2', '#00675e', '#e1fff5', '#69dfcf', 'Level by level, or one branch to its end: which one finds the goal first?', 'Search'),
  'Informed Search and Heuristics': T('ai3', '#5330ae', '#efeaff', '#b7abfa', 'How can a search know which path looks promising?', 'Heuristics'),
  'Knowledge Representation and Logic': T('ai4', '#973550', '#ffecf1', '#ffa98b', 'If only one of two inputs is true, what does P AND Q give?', 'Logic'),
  'Reasoning under Uncertainty': T('ai5', '#8a4b00', '#fff3df', '#ffce85', 'You see new evidence. How much should you change your mind?', 'Uncertainty'),
  'Introduction to Machine Learning': T('ai6', '#19508f', '#e4f4ff', '#77cde8', 'What can a program learn from 100 examples that you did not tell it?', 'Learning'),
};
const ALL = { ...DBMS, ...AI };
const PLAIN = { file: null, accent: '#6243d4', light: '#eeeaff', sky: '#c9d8ff', ask: 'What do you know about this topic already?', short: '' };
export const lookOf = (name) => ALL[name] ?? PLAIN;
export const varsOf = (l) => ({ '--accent': l.accent, '--light': l.light, '--sky': l.sky });
