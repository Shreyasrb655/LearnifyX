/**
 * Phase 12 per-topic lexicon for the video classifier: concepts (id -> phrases that show it),
 * topicWords (a video must mention one to be relevant), misconception phrases (title only, keyed by
 * the Phase 11 misconception ids) and the prerequisites a video at each level assumes.
 */
export const TOPIC_LEXICON = {
  40: {
    // Concepts that pull a video's level down (first ideas) or up (harder parts of the topic).
    basicConcepts: ['dbms_overview', 'dbms_vs_files'],
    advancedConcepts: ['architecture'],
    concepts: {
      dbms_vs_files: ['file system', 'file-based', 'file processing', 'redundancy', 'inconsistency', 'why database', 'need of dbms'],
      data_models: ['data model', 'relational model', 'hierarchical', 'network model', 'object oriented model'],
      schema_levels: ['three schema', 'three-schema', '3 schema', 'schema architecture', 'three level', 'external level', 'conceptual level', 'internal level', 'ansi/sparc'],
      independence: ['data independence', 'logical independence', 'physical independence'],
      dbms_overview: ['what is dbms', 'what is a database', 'introduction to dbms', 'intro to dbms', 'introduction to database'],
      dbms_general: ['dbms', 'database management system', 'database system'],
      users_languages: ['ddl', 'dml', 'database users', 'dba', 'database administrator', 'database languages'],
      architecture: ['dbms architecture', 'client server', 'two tier', 'three tier', 'components of dbms', 'query processor', 'storage manager'],
    },
    topicWords: ['database', 'dbms', 'data model', 'schema', 'data independence'],
    misconceptions: {
      'db.copies': ['redundancy', 'file system vs', 'file system and dbms', 'file processing system', 'drawbacks of file'],
      'db.levels': ['three schema', 'three-schema', '3 schema', 'schema architecture', 'data independence'],
    },
    prerequisites: {
      basic: ['Files and folders', 'What a table of data looks like'],
      intermediate: ['What a DBMS does'],
      advanced: ['Schemas and data models', 'Basic set theory'],
    },
  },
  41: {
    // Concepts that pull a video's level down (first ideas) or up (harder parts of the topic).
    basicConcepts: ['er_basics'],
    advancedConcepts: ['eer', 'er_to_tables'],
    concepts: {
      er_basics: ['er model', 'er diagram', 'entity relationship', 'entity-relationship', 'entity', 'attribute'],
      relationships: ['relationship', 'cardinality', 'one to many', 'many to many', 'participation', 'weak entity'],
      keys: ['primary key', 'foreign key', 'super key', 'superkey', 'candidate key', 'keys in dbms'],
      relational_model: ['relational model', 'relation schema', 'tuple', 'domain', 'integrity constraint', 'referential integrity'],
      er_to_tables: ['er to relational', 'er diagram to table', 'mapping', 'convert er', 'reduction of er'],
      eer: ['enhanced er', 'eer', 'specialization', 'generalization', 'aggregation', 'extended er'],
    },
    topicWords: ['er diagram', 'er model', 'entity', 'relational model', 'dbms', 'database', 'keys'],
    misconceptions: {
      'er.superkey': ['super key', 'superkey', 'candidate key', 'types of keys'],
      'er.fk_place': ['foreign key', 'er to relational', 'er diagram to table', 'mapping'],
    },
    prerequisites: {
      basic: ['What a table is'],
      intermediate: ['Tables, rows and columns', 'Primary keys'],
      advanced: ['Keys and constraints', 'Mapping ER diagrams to tables'],
    },
  },
  42: {
    // Concepts that pull a video's level down (first ideas) or up (harder parts of the topic).
    basicConcepts: ['select_where'],
    advancedConcepts: ['relational_algebra', 'subqueries'],
    concepts: {
      keys: ['primary key', 'foreign key', 'keys in dbms', 'candidate key'],
      select_where: ['select', 'where clause', 'where ', 'filter', 'comparison operator'],
      joins: ['join', 'joins', 'cartesian', 'cross join', 'inner join', 'left join', 'outer join'],
      set_ops: ['union', 'intersect', 'except', 'minus', 'set operation'],
      group_having: ['group by', 'having', 'aggregate', 'count(', 'avg(', 'sum('],
      clause_order: ['order of execution', 'execution order', 'logical order', 'order by'],
      relational_algebra: ['relational algebra', 'projection', 'selection operator', 'natural join'],
      subqueries: ['subquery', 'subqueries', 'nested quer', 'correlated'],
    },
    topicWords: ['sql', 'query', 'queries', 'database', 'dbms', 'mysql', 'relational algebra', 'postgres'],
    misconceptions: {
      'sql.where_having': ['where vs having', 'where and having', 'having vs where', 'having and where'],
      'sql.join_no_on': ['cartesian', 'cross join', 'missing join condition'],
    },
    prerequisites: {
      basic: ['Tables, rows and columns'],
      intermediate: ['SELECT, FROM and WHERE', 'Primary and foreign keys'],
      advanced: ['Joins and GROUP BY', 'Set notation (relational algebra)'],
    },
  },
  43: {
    // Concepts that pull a video's level down (first ideas) or up (harder parts of the topic).
    basicConcepts: ['anomalies', 'nf1'],
    advancedConcepts: ['bcnf', 'decomposition'],
    concepts: {
      fd: ['functional dependency', 'functional dependencies', 'closure', 'armstrong'],
      anomalies: ['anomal', 'insertion anomaly', 'update anomaly', 'deletion anomaly', 'redundancy'],
      nf1: ['1nf', 'first normal form', 'atomic'],
      nf2: ['2nf', 'second normal form', 'partial dependency'],
      nf3: ['3nf', 'third normal form', 'transitive dependency'],
      bcnf: ['bcnf', 'boyce', 'boyce-codd'],
      decomposition: ['decomposition', 'lossless', 'dependency preserving', 'minimal cover', 'canonical cover'],
    },
    topicWords: ['normalization', 'normalisation', 'normal form', 'dbms', 'database', 'functional dependency', '1nf', '2nf', '3nf', 'bcnf'],
    misconceptions: {
      'nf.list_cell': ['1nf', 'first normal form', 'atomic'],
      'nf.wrong_key': ['2nf', 'second normal form', 'partial dependency', 'transitive dependency', '3nf'],
    },
    prerequisites: {
      basic: ['Tables and primary keys'],
      intermediate: ['Primary keys', 'Functional dependencies'],
      advanced: ['Functional dependencies and closures', 'Candidate keys'],
    },
  },
  44: {
    // Concepts that pull a video's level down (first ideas) or up (harder parts of the topic).
    basicConcepts: ['acid'],
    advancedConcepts: ['serializability', 'recovery', 'locking'],
    concepts: {
      acid: ['acid', 'atomicity', 'consistency', 'isolation', 'durability', 'transaction properties'],
      transaction_basics: ['transaction', 'commit', 'rollback', 'transaction states'],
      schedules: ['schedule', 'serial schedule', 'interleav'],
      serializability: ['serializab', 'conflict serializ', 'view serializ', 'precedence graph'],
      concurrency_problems: ['lost update', 'dirty read', 'unrepeatable read', 'phantom', 'concurrency problem'],
      locking: ['lock', 'two phase locking', '2pl', 'deadlock', 'timestamp'],
      recovery: ['recovery', 'log based', 'checkpoint', 'recoverable'],
    },
    topicWords: ['transaction', 'concurrency', 'dbms', 'database', 'acid', 'serializab', 'locking'],
    misconceptions: {
      'txn.partial_commit': ['atomicity', 'acid', 'commit and rollback', 'rollback'],
      'txn.interleave_safe': ['serializab', 'concurrency problem', 'lost update', 'dirty read', 'interleav'],
    },
    prerequisites: {
      basic: ['What a database update is'],
      intermediate: ['Reads and writes in a transaction', 'ACID'],
      advanced: ['Schedules and conflicts', 'Locks'],
    },
  },
  45: {
    // Concepts that pull a video's level down (first ideas) or up (harder parts of the topic).
    basicConcepts: ['agent_basics'],
    advancedConcepts: ['agent_arch'],
    concepts: {
      agent_basics: ['what is an agent', 'introduction to agents', 'agents in ai', 'intelligent agents in ai'],
      agent_general: ['intelligent agent', 'agent', 'rational agent', 'rationality'],
      peas: ['peas', 'performance measure', 'sensors', 'actuators'],
      environments: ['environment', 'task environment', 'observable', 'deterministic', 'episodic', 'static', 'discrete'],
      agent_arch: ['learning agent', 'agent architecture', 'bdi', 'utility based agent', 'utility-based agent'],
      agent_types: ['simple reflex', 'model based', 'model-based', 'goal based', 'goal-based', 'utility based', 'utility-based', 'learning agent', 'types of agents'],
    },
    topicWords: ['agent', 'agents', 'artificial intelligence', ' ai', 'peas', 'environment'],
    misconceptions: {
      'agent.peas': ['peas'],
      'agent.reflex_done': ['simple reflex', 'model based', 'model-based', 'types of agents', 'reflex agent'],
    },
    prerequisites: {
      basic: ['What AI is about'],
      intermediate: ['Agents, percepts and actions'],
      advanced: ['Agent types and task environments'],
    },
  },
  46: {
    // Concepts that pull a video's level down (first ideas) or up (harder parts of the topic).
    basicConcepts: ['problem_formulation', 'uninformed', 'bfs'],
    advancedConcepts: ['complexity'],
    concepts: {
      problem_formulation: ['problem formulation', 'state space', 'problem solving agent', 'initial state', 'goal test'],
      bfs: ['bfs', 'breadth first', 'breadth-first'],
      dfs: ['dfs', 'depth first', 'depth-first', 'depth limited', 'iterative deepening'],
      ucs: ['uniform cost', 'ucs', 'dijkstra'],
      uninformed: ['uninformed search', 'blind search', 'search strategies', 'search algorithm'],
      complexity: ['complete', 'optimal', 'time complexity', 'space complexity', 'branching factor'],
    },
    topicWords: ['search', 'bfs', 'dfs', 'state space', 'artificial intelligence', ' ai', 'graph'],
    misconceptions: {
      'search.fewest': ['uniform cost', 'ucs', 'dijkstra'],
      'search.order': ['bfs', 'breadth first', 'dfs', 'depth first', 'breadth-first', 'depth-first'],
    },
    prerequisites: {
      basic: ['Graphs: nodes and edges'],
      intermediate: ['Queues and stacks', 'State spaces'],
      advanced: ['Big-O complexity', 'BFS, DFS and UCS'],
    },
  },
  47: {
    // Concepts that pull a video's level down (first ideas) or up (harder parts of the topic).
    basicConcepts: ['heuristics', 'astar', 'greedy'],
    advancedConcepts: ['admissible'],
    concepts: {
      heuristics: ['heuristic', 'heuristics', 'h(n)', 'manhattan distance'],
      greedy: ['greedy best', 'best first', 'best-first', 'greedy search'],
      astar: ['a*', 'a star', 'a-star', 'astar'],
      admissible: ['admissible', 'consistent', 'consistency', 'monotone', 'optimality of a'],
      local_search: ['hill climbing', 'simulated annealing', 'local search', 'beam search'],
    },
    topicWords: ['search', 'heuristic', 'a*', 'a star', 'artificial intelligence', ' ai', 'best first', 'hill climbing'],
    misconceptions: {
      'inf.admissible': ['admissible', 'consistent heuristic', 'admissibility'],
      'inf.greedy': ['greedy best', 'best first search', 'best-first search'],
    },
    prerequisites: {
      basic: ['Searching a graph'],
      intermediate: ['BFS and uniform-cost search', 'Path costs'],
      advanced: ['A* search', 'Proofs about optimality'],
    },
  },
  48: {
    // Concepts that pull a video's level down (first ideas) or up (harder parts of the topic).
    basicConcepts: ['propositional'],
    advancedConcepts: ['inference'],
    concepts: {
      propositional: ['propositional logic', 'proposition', 'truth table', 'connective', 'tautology'],
      implication: ['implication', 'conditional statement', 'if then', 'material implication'],
      fol: ['first order logic', 'first-order logic', 'predicate logic', 'fol', 'predicate'],
      quantifiers: ['quantifier', 'universal', 'existential', 'for all', 'there exists'],
      inference: ['inference', 'resolution', 'modus ponens', 'forward chaining', 'backward chaining', 'unification', 'cnf'],
      knowledge_rep: ['knowledge representation', 'knowledge base', 'knowledge-based agent', 'wumpus'],
    },
    topicWords: ['logic', 'propositional', 'predicate', 'first order', 'knowledge representation', 'artificial intelligence', 'quantifier'],
    misconceptions: {
      'logic.false_if': ['implication', 'conditional statement', 'if then', 'truth table'],
      'logic.quant_conn': ['quantifier', 'first order logic', 'first-order logic', 'predicate logic', 'translating english'],
    },
    prerequisites: {
      basic: ['True and false statements'],
      intermediate: ['Truth tables', 'AND, OR, NOT'],
      advanced: ['Propositional and first-order logic', 'Proof by resolution'],
    },
  },
  49: {
    // Concepts that pull a video's level down (first ideas) or up (harder parts of the topic).
    basicConcepts: [],
    advancedConcepts: ['inference'],
    concepts: {
      conditional: ['conditional probability', 'p(a|b)', 'p(a | b)', 'given that'],
      bayes_rule: ["bayes' theorem", 'bayes theorem', 'bayes rule', "bayes' rule", 'posterior', 'prior', 'likelihood'],
      base_rate: ['base rate', 'prevalence', 'rare disease'],
      testing: ['false positive', 'false negative', 'medical test', 'test positive', 'screening', 'covid'],
      updating: ['update', 'updating', 'beliefs', 'evidence', 'second test'],
      inference: ['bayesian inference', 'bayesian statistics', 'estimation', 'conjugate', 'prior distribution', 'posterior distribution'],
      networks: ['belief network', 'bayesian network', 'naive bayes'],
    },
    topicWords: ['bayes', 'bayesian', 'probability', 'uncertainty', 'conditional'],
    misconceptions: {
      'bayes.inverse': ['false positive', 'p(a|b) vs p(b|a)', 'confusion of the inverse', 'inverse fallacy'],
      'bayes.base_rate': ['base rate', 'bayesian trap', 'base-rate', 'medical test paradox'],
    },
    prerequisites: {
      basic: ['Fractions and percentages', 'What a probability is'],
      intermediate: ['Conditional probability P(A | B)'],
      advanced: ['Probability distributions', 'Some calculus (integrals)'],
    },
  },
  50: {
    // Concepts that pull a video's level down (first ideas) or up (harder parts of the topic).
    basicConcepts: ['ml_basics'],
    advancedConcepts: ['model_selection'],
    concepts: {
      ml_basics: ['machine learning', 'what is ml', 'introduction to machine learning', 'types of machine learning'],
      supervised: ['supervised', 'classification', 'regression', 'labelled', 'labeled'],
      unsupervised: ['unsupervised', 'clustering', 'k-means', 'k means'],
      evaluation: ['accuracy', 'precision', 'recall', 'confusion matrix', 'f1', 'evaluation metric'],
      generalisation: ['overfitting', 'underfitting', 'train test split', 'training and testing', 'cross validation', 'bias variance', 'generalization'],
      model_selection: ['bias variance', 'bias-variance', 'cross validation', 'cross-validation', 'regularization', 'regularisation', 'vc dimension'],
      algorithms: ['decision tree', 'linear regression', 'knn', 'k nearest', 'logistic regression'],
    },
    topicWords: ['machine learning', ' ml ', 'classification', 'regression', 'overfitting', 'supervised'],
    misconceptions: {
      'ml.accuracy': ['accuracy', 'precision', 'recall', 'confusion matrix', 'imbalanced'],
      'ml.train_score': ['overfitting', 'underfitting', 'train test split', 'cross validation', 'bias variance'],
    },
    prerequisites: {
      basic: ['Reading a table of data'],
      intermediate: ['Features and labels', 'Training vs testing data'],
      advanced: ['Basic statistics', 'Model evaluation metrics'],
    },
  },
};
