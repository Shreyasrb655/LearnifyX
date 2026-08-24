-- ============================================================
-- LearnifyX: Smart Learning Platform — Seed Data
-- Run AFTER schema.sql
-- ============================================================

USE learnifyx_db;

-- ============================================================
-- USERS (passwords hashed with bcryptjs, 12 rounds)
-- Admin: admin@learnifyx.com / Admin@123
-- Student: student@learnifyx.com / Student@123
-- ============================================================
-- NOTE: These hashes are pre-computed for the documented passwords.
-- bcryptjs hash for "Admin@123"
INSERT INTO users (name, email, password_hash, role) VALUES
('Admin User', 'admin@learnifyx.com', '$2b$12$3bMkj6EL7xeyFK1njoLErObw7AndvtkCCAHnFhOoJdRQIfZdl3/ES', 'ADMIN'),
('Demo Student', 'student@learnifyx.com', '$2b$12$AsTaC2IgU/UCBDhhdH0jpOm5T6TBPnqAlyV92qUoXhnjCNHpgaII6', 'STUDENT');

-- Student profile for demo student
INSERT INTO student_profiles (user_id, education_level, bio) VALUES
(2, 'Undergraduate', 'Computer Science student exploring adaptive learning.');

-- ============================================================
-- SUBJECTS (5 subjects)
-- ============================================================
INSERT INTO subjects (name, description, thumbnail) VALUES
('Database Management Systems', 'Learn about relational databases, SQL, normalization, transactions, and database design principles.', '/thumbnails/dbms.svg'),
('Python Programming', 'Master Python programming from basics to advanced concepts including OOP, data structures, and libraries.', '/thumbnails/python.svg'),
('Data Structures', 'Understand fundamental data structures including arrays, linked lists, trees, graphs, and their applications.', '/thumbnails/dsa.svg'),
('Operating Systems', 'Explore process management, memory management, file systems, scheduling, and OS architecture.', '/thumbnails/os.svg'),
('Computer Networks', 'Study network protocols, architectures, TCP/IP, routing, security, and modern networking concepts.', '/thumbnails/cn.svg');

-- ============================================================
-- TOPICS
-- ============================================================

-- DBMS Topics (subject_id = 1)
INSERT INTO topics (subject_id, name, description, difficulty, order_index) VALUES
(1, 'Introduction to DBMS', 'Overview of database systems, types, advantages over file systems.', 'BEGINNER', 1),
(1, 'Relational Model', 'Relations, tuples, attributes, keys, relational algebra, and relational calculus.', 'BEGINNER', 2),
(1, 'SQL Fundamentals', 'DDL, DML, DCL commands, joins, subqueries, and aggregate functions.', 'INTERMEDIATE', 3),
(1, 'Normalization', 'Functional dependencies, 1NF, 2NF, 3NF, BCNF, and denormalization.', 'INTERMEDIATE', 4),
(1, 'Transactions & Concurrency', 'ACID properties, serializability, locking, deadlock, recovery.', 'ADVANCED', 5);

-- Python Topics (subject_id = 2)
INSERT INTO topics (subject_id, name, description, difficulty, order_index) VALUES
(2, 'Python Basics', 'Variables, data types, operators, input/output, and control flow.', 'BEGINNER', 1),
(2, 'Functions & Modules', 'Defining functions, parameters, return values, lambda, and modules.', 'BEGINNER', 2),
(2, 'Object-Oriented Programming', 'Classes, objects, inheritance, polymorphism, encapsulation, abstraction.', 'INTERMEDIATE', 3),
(2, 'File Handling & Exceptions', 'Reading/writing files, exception handling, context managers.', 'INTERMEDIATE', 4),
(2, 'Advanced Python', 'Decorators, generators, iterators, comprehensions, and metaclasses.', 'ADVANCED', 5),
(2, 'Python Libraries', 'NumPy, Pandas, Matplotlib basics for data analysis.', 'ADVANCED', 6);

-- Data Structures Topics (subject_id = 3)
INSERT INTO topics (subject_id, name, description, difficulty, order_index) VALUES
(3, 'Arrays & Strings', 'Array operations, string manipulation, searching, and sorting basics.', 'BEGINNER', 1),
(3, 'Linked Lists', 'Singly, doubly, circular linked lists, operations, and applications.', 'BEGINNER', 2),
(3, 'Stacks & Queues', 'Stack and queue implementations, applications, and variations.', 'INTERMEDIATE', 3),
(3, 'Trees', 'Binary trees, BST, AVL trees, traversals, and heap data structure.', 'INTERMEDIATE', 4),
(3, 'Graphs', 'Graph representations, BFS, DFS, shortest path, and minimum spanning tree.', 'ADVANCED', 5),
(3, 'Sorting & Searching', 'Comparison-based sorting, non-comparison sorting, binary search, and hashing.', 'INTERMEDIATE', 6);

-- OS Topics (subject_id = 4)
INSERT INTO topics (subject_id, name, description, difficulty, order_index) VALUES
(4, 'Introduction to OS', 'OS structure, types, system calls, and kernel architecture.', 'BEGINNER', 1),
(4, 'Process Management', 'Processes, threads, process scheduling, inter-process communication.', 'INTERMEDIATE', 2),
(4, 'CPU Scheduling', 'FCFS, SJF, Priority, Round Robin, multilevel queue scheduling.', 'INTERMEDIATE', 3),
(4, 'Memory Management', 'Paging, segmentation, virtual memory, page replacement algorithms.', 'ADVANCED', 4),
(4, 'File Systems', 'File organization, directory structure, allocation methods, free-space management.', 'INTERMEDIATE', 5);

-- Computer Networks Topics (subject_id = 5)
INSERT INTO topics (subject_id, name, description, difficulty, order_index) VALUES
(5, 'Network Fundamentals', 'OSI model, TCP/IP model, network types, and topologies.', 'BEGINNER', 1),
(5, 'Data Link Layer', 'Framing, error detection, flow control, MAC protocols.', 'INTERMEDIATE', 2),
(5, 'Network Layer', 'IP addressing, subnetting, routing algorithms, IPv4, IPv6.', 'INTERMEDIATE', 3),
(5, 'Transport Layer', 'TCP, UDP, flow control, congestion control, connection management.', 'ADVANCED', 4),
(5, 'Application Layer', 'HTTP, DNS, SMTP, FTP, DHCP, and web protocols.', 'INTERMEDIATE', 5);

-- ============================================================
-- LEARNING RESOURCES
-- ============================================================

-- DBMS Resources
INSERT INTO learning_resources (topic_id, title, description, resource_type, resource_url, difficulty, duration) VALUES
(1, 'What is a Database?', 'Introduction to databases and DBMS concepts.', 'VIDEO', 'https://example.com/dbms-intro', 'BEGINNER', 15),
(1, 'DBMS vs File System', 'Comparison between traditional file systems and database management systems.', 'ARTICLE', 'https://example.com/dbms-vs-files', 'BEGINNER', 10),
(2, 'Understanding Relations', 'Deep dive into relational model concepts.', 'NOTES', 'https://example.com/relational-model', 'BEGINNER', 20),
(2, 'Relational Algebra Tutorial', 'Step-by-step guide to relational algebra operations.', 'PDF', 'https://example.com/rel-algebra.pdf', 'INTERMEDIATE', 30),
(3, 'SQL SELECT Mastery', 'Complete guide to SQL SELECT statements with examples.', 'VIDEO', 'https://example.com/sql-select', 'INTERMEDIATE', 25),
(3, 'SQL Joins Explained', 'Visual guide to all types of SQL joins.', 'ARTICLE', 'https://example.com/sql-joins', 'INTERMEDIATE', 20),
(4, 'Normalization Step by Step', 'Practical guide to database normalization up to BCNF.', 'VIDEO', 'https://example.com/normalization', 'INTERMEDIATE', 35),
(5, 'ACID Properties Deep Dive', 'Understanding transaction properties with examples.', 'NOTES', 'https://example.com/acid', 'ADVANCED', 25);

-- Python Resources
INSERT INTO learning_resources (topic_id, title, description, resource_type, resource_url, difficulty, duration) VALUES
(6, 'Getting Started with Python', 'Install Python and write your first program.', 'VIDEO', 'https://example.com/python-start', 'BEGINNER', 20),
(6, 'Python Data Types Guide', 'Comprehensive guide to Python data types.', 'ARTICLE', 'https://example.com/python-types', 'BEGINNER', 15),
(7, 'Functions in Python', 'Learn to define and use functions effectively.', 'VIDEO', 'https://example.com/python-functions', 'BEGINNER', 25),
(8, 'OOP Concepts in Python', 'Object-oriented programming with practical examples.', 'VIDEO', 'https://example.com/python-oop', 'INTERMEDIATE', 30),
(8, 'OOP Design Patterns', 'Common design patterns implemented in Python.', 'PDF', 'https://example.com/python-patterns.pdf', 'ADVANCED', 40),
(9, 'File I/O in Python', 'Reading and writing files with Python.', 'ARTICLE', 'https://example.com/python-files', 'INTERMEDIATE', 15),
(10, 'Python Decorators Explained', 'Understanding decorators with real-world examples.', 'VIDEO', 'https://example.com/python-decorators', 'ADVANCED', 30),
(11, 'NumPy for Beginners', 'Introduction to NumPy library for numerical computing.', 'VIDEO', 'https://example.com/numpy-intro', 'INTERMEDIATE', 35);

-- Data Structures Resources
INSERT INTO learning_resources (topic_id, title, description, resource_type, resource_url, difficulty, duration) VALUES
(12, 'Arrays Fundamentals', 'Understanding arrays, operations, and complexity.', 'VIDEO', 'https://example.com/arrays', 'BEGINNER', 20),
(13, 'Linked List Implementation', 'Step-by-step linked list implementation in C/Python.', 'ARTICLE', 'https://example.com/linked-list', 'BEGINNER', 25),
(14, 'Stack Applications', 'Real-world applications of stack data structure.', 'NOTES', 'https://example.com/stack-apps', 'INTERMEDIATE', 20),
(15, 'Binary Search Trees', 'BST operations, traversals, and balancing.', 'VIDEO', 'https://example.com/bst', 'INTERMEDIATE', 30),
(16, 'Graph Algorithms', 'BFS, DFS, Dijkstra, and Kruskal algorithms.', 'PDF', 'https://example.com/graph-algo.pdf', 'ADVANCED', 45),
(17, 'Sorting Algorithms Visualized', 'Visual guide to common sorting algorithms.', 'VIDEO', 'https://example.com/sorting', 'INTERMEDIATE', 25);

-- OS Resources
INSERT INTO learning_resources (topic_id, title, description, resource_type, resource_url, difficulty, duration) VALUES
(18, 'What is an Operating System?', 'OS overview, types, and architecture.', 'VIDEO', 'https://example.com/os-intro', 'BEGINNER', 15),
(19, 'Process vs Thread', 'Understanding processes, threads, and their differences.', 'ARTICLE', 'https://example.com/process-thread', 'INTERMEDIATE', 20),
(20, 'CPU Scheduling Algorithms', 'Comparison of scheduling algorithms with examples.', 'VIDEO', 'https://example.com/cpu-scheduling', 'INTERMEDIATE', 30),
(21, 'Virtual Memory Concepts', 'Paging, page tables, and page replacement policies.', 'NOTES', 'https://example.com/virtual-memory', 'ADVANCED', 35),
(22, 'File System Implementation', 'How file systems work internally.', 'PDF', 'https://example.com/filesystem.pdf', 'INTERMEDIATE', 25);

-- CN Resources
INSERT INTO learning_resources (topic_id, title, description, resource_type, resource_url, difficulty, duration) VALUES
(23, 'OSI Model Explained', 'All 7 layers of the OSI model with examples.', 'VIDEO', 'https://example.com/osi-model', 'BEGINNER', 20),
(24, 'Error Detection Methods', 'CRC, checksum, and parity bit techniques.', 'ARTICLE', 'https://example.com/error-detection', 'INTERMEDIATE', 20),
(25, 'IP Addressing & Subnetting', 'Practical guide to IPv4 addressing and subnetting.', 'VIDEO', 'https://example.com/subnetting', 'INTERMEDIATE', 35),
(26, 'TCP vs UDP', 'Detailed comparison of TCP and UDP protocols.', 'NOTES', 'https://example.com/tcp-udp', 'ADVANCED', 25),
(27, 'HTTP Protocol Deep Dive', 'Understanding HTTP methods, headers, and status codes.', 'ARTICLE', 'https://example.com/http-protocol', 'INTERMEDIATE', 20);

-- ============================================================
-- QUIZZES
-- ============================================================

-- DBMS Quizzes
INSERT INTO quizzes (topic_id, title, description, difficulty, time_limit, total_questions) VALUES
(1, 'DBMS Basics Quiz', 'Test your understanding of basic DBMS concepts.', 'BEGINNER', 600, 5),
(3, 'SQL Fundamentals Quiz', 'Test your SQL knowledge with practical questions.', 'INTERMEDIATE', 900, 5),
(4, 'Normalization Quiz', 'Test your understanding of database normalization.', 'INTERMEDIATE', 600, 5);

-- Python Quizzes
INSERT INTO quizzes (topic_id, title, description, difficulty, time_limit, total_questions) VALUES
(6, 'Python Basics Quiz', 'Test your Python fundamentals.', 'BEGINNER', 600, 5),
(8, 'Python OOP Quiz', 'Test your object-oriented programming knowledge.', 'INTERMEDIATE', 900, 5);

-- DSA Quizzes
INSERT INTO quizzes (topic_id, title, description, difficulty, time_limit, total_questions) VALUES
(12, 'Arrays & Strings Quiz', 'Test your understanding of arrays and strings.', 'BEGINNER', 600, 5),
(15, 'Trees Quiz', 'Test your knowledge of tree data structures.', 'INTERMEDIATE', 900, 5);

-- OS Quizzes
INSERT INTO quizzes (topic_id, title, description, difficulty, time_limit, total_questions) VALUES
(18, 'OS Basics Quiz', 'Test your operating system fundamentals.', 'BEGINNER', 600, 5),
(20, 'CPU Scheduling Quiz', 'Test your CPU scheduling algorithm knowledge.', 'INTERMEDIATE', 600, 5);

-- CN Quizzes
INSERT INTO quizzes (topic_id, title, description, difficulty, time_limit, total_questions) VALUES
(23, 'Network Fundamentals Quiz', 'Test your networking basics.', 'BEGINNER', 600, 5),
(25, 'Network Layer Quiz', 'Test your understanding of IP and routing.', 'INTERMEDIATE', 900, 5);

-- ============================================================
-- QUESTIONS
-- ============================================================

-- Quiz 1: DBMS Basics
INSERT INTO questions (quiz_id, question_text, option_a, option_b, option_c, option_d, correct_option, difficulty, explanation) VALUES
(1, 'What does DBMS stand for?', 'Data Base Management System', 'Database Management System', 'Data Basic Management System', 'Digital Base Management System', 'B', 'EASY', 'DBMS stands for Database Management System, a software system for managing databases.'),
(1, 'Which of the following is NOT an advantage of DBMS over file systems?', 'Data redundancy control', 'Data independence', 'Increased cost', 'Data security', 'C', 'EASY', 'Increased cost can be a disadvantage; the other options are advantages of DBMS.'),
(1, 'Which type of database model uses tables?', 'Hierarchical', 'Network', 'Relational', 'Object-Oriented', 'C', 'EASY', 'The relational model organizes data into tables (relations).'),
(1, 'What is a primary key?', 'Any column in a table', 'A unique identifier for each record', 'A foreign key reference', 'An index on a table', 'B', 'MEDIUM', 'A primary key uniquely identifies each record in a table.'),
(1, 'Which language is used to define database schema?', 'DML', 'DDL', 'DCL', 'TCL', 'B', 'MEDIUM', 'DDL (Data Definition Language) is used to define and modify database schema.');

-- Quiz 2: SQL Fundamentals
INSERT INTO questions (quiz_id, question_text, option_a, option_b, option_c, option_d, correct_option, difficulty, explanation) VALUES
(2, 'Which SQL statement is used to retrieve data?', 'GET', 'SELECT', 'FETCH', 'RETRIEVE', 'B', 'EASY', 'SELECT is the SQL statement used to query and retrieve data from tables.'),
(2, 'Which JOIN returns all rows from both tables?', 'INNER JOIN', 'LEFT JOIN', 'RIGHT JOIN', 'FULL OUTER JOIN', 'D', 'MEDIUM', 'FULL OUTER JOIN returns all rows from both tables, with NULLs where there is no match.'),
(2, 'What is the purpose of GROUP BY?', 'Sort results', 'Group rows with same values', 'Filter results', 'Join tables', 'B', 'MEDIUM', 'GROUP BY groups rows that have the same values in specified columns.'),
(2, 'Which clause is used to filter groups?', 'WHERE', 'HAVING', 'FILTER', 'GROUP FILTER', 'B', 'MEDIUM', 'HAVING is used to filter groups created by GROUP BY, unlike WHERE which filters rows.'),
(2, 'What does DISTINCT do in a SELECT query?', 'Sorts results', 'Removes duplicate rows', 'Limits results', 'Counts unique values', 'B', 'EASY', 'DISTINCT removes duplicate rows from the result set.');

-- Quiz 3: Normalization
INSERT INTO questions (quiz_id, question_text, option_a, option_b, option_c, option_d, correct_option, difficulty, explanation) VALUES
(3, 'What is the primary goal of normalization?', 'Increase data redundancy', 'Reduce data redundancy', 'Increase query speed', 'Simplify queries', 'B', 'EASY', 'Normalization aims to reduce data redundancy and improve data integrity.'),
(3, 'A table is in 1NF if:', 'It has no repeating groups', 'It has no partial dependencies', 'It has no transitive dependencies', 'It satisfies BCNF', 'A', 'MEDIUM', '1NF requires atomic values and no repeating groups in any column.'),
(3, 'What does 2NF eliminate?', 'Repeating groups', 'Partial dependencies', 'Transitive dependencies', 'Multi-valued dependencies', 'B', 'MEDIUM', '2NF eliminates partial dependencies on the primary key.'),
(3, 'Which normal form deals with transitive dependencies?', '1NF', '2NF', '3NF', 'BCNF', 'C', 'MEDIUM', '3NF eliminates transitive dependencies.'),
(3, 'BCNF is stricter than which normal form?', '1NF', '2NF', '3NF', '4NF', 'C', 'HARD', 'BCNF is a stricter version of 3NF, addressing certain anomalies 3NF does not.');

-- Quiz 4: Python Basics
INSERT INTO questions (quiz_id, question_text, option_a, option_b, option_c, option_d, correct_option, difficulty, explanation) VALUES
(4, 'Which keyword is used to define a function in Python?', 'function', 'func', 'def', 'define', 'C', 'EASY', 'The "def" keyword is used to define functions in Python.'),
(4, 'What is the output of print(type(5))?', '<class ''int''>', '<class ''float''>', '<class ''str''>', '<class ''number''>', 'A', 'EASY', '5 is an integer, so type(5) returns <class ''int''>.'),
(4, 'Which data type is immutable in Python?', 'List', 'Dictionary', 'Set', 'Tuple', 'D', 'MEDIUM', 'Tuples are immutable — once created, their elements cannot be changed.'),
(4, 'What does len() function return?', 'Data type', 'Length/count of elements', 'Memory size', 'Index of last element', 'B', 'EASY', 'len() returns the number of items in an object.'),
(4, 'Which operator is used for exponentiation in Python?', '^', '**', 'exp()', '^^', 'B', 'EASY', 'The ** operator is used for exponentiation in Python. ^ is XOR.');

-- Quiz 5: Python OOP
INSERT INTO questions (quiz_id, question_text, option_a, option_b, option_c, option_d, correct_option, difficulty, explanation) VALUES
(5, 'What is encapsulation?', 'Creating multiple objects', 'Hiding internal details', 'Inheriting from parent class', 'Method overloading', 'B', 'MEDIUM', 'Encapsulation is bundling data and methods together and hiding internal details.'),
(5, 'Which method is automatically called when an object is created?', '__init__', '__new__', '__create__', '__start__', 'A', 'EASY', '__init__ is the constructor method called automatically when creating an object.'),
(5, 'What is polymorphism?', 'Data hiding', 'Multiple inheritance', 'Same interface, different implementations', 'Code reuse', 'C', 'MEDIUM', 'Polymorphism allows the same interface to be used for different data types.'),
(5, 'Which keyword is used for inheritance in Python?', 'extends', 'inherits', 'class Child(Parent)', 'implements', 'C', 'EASY', 'Python uses class ChildClass(ParentClass) syntax for inheritance.'),
(5, 'What is method overriding?', 'Defining multiple methods with same name', 'Redefining a parent method in child class', 'Making a method private', 'Creating abstract methods', 'B', 'MEDIUM', 'Method overriding means redefining a parent class method in a child class.');

-- Quiz 6: Arrays & Strings
INSERT INTO questions (quiz_id, question_text, option_a, option_b, option_c, option_d, correct_option, difficulty, explanation) VALUES
(6, 'What is the time complexity of accessing an array element by index?', 'O(1)', 'O(n)', 'O(log n)', 'O(n²)', 'A', 'EASY', 'Array elements can be accessed in constant time O(1) using their index.'),
(6, 'What is the worst-case time complexity of linear search?', 'O(1)', 'O(log n)', 'O(n)', 'O(n²)', 'C', 'EASY', 'Linear search checks each element, so worst case is O(n).'),
(6, 'Which sorting algorithm has the best average-case complexity?', 'Bubble Sort', 'Selection Sort', 'Insertion Sort', 'Merge Sort', 'D', 'MEDIUM', 'Merge Sort has O(n log n) average-case complexity, better than O(n²) of others.'),
(6, 'What is the space complexity of an array of n elements?', 'O(1)', 'O(n)', 'O(log n)', 'O(n²)', 'B', 'EASY', 'An array of n elements requires O(n) space.'),
(6, 'Which operation is most expensive in an unsorted array?', 'Access', 'Search', 'Insertion at end', 'Reading length', 'B', 'MEDIUM', 'Searching in an unsorted array requires O(n) time, while other operations are O(1).');

-- Quiz 7: Trees
INSERT INTO questions (quiz_id, question_text, option_a, option_b, option_c, option_d, correct_option, difficulty, explanation) VALUES
(7, 'What is the maximum number of children a binary tree node can have?', '1', '2', '3', 'Unlimited', 'B', 'EASY', 'A binary tree node can have at most 2 children (left and right).'),
(7, 'Which traversal visits the root first?', 'Inorder', 'Preorder', 'Postorder', 'Level-order', 'B', 'EASY', 'Preorder traversal visits: Root → Left → Right.'),
(7, 'In a BST, inorder traversal gives:', 'Random order', 'Sorted ascending order', 'Sorted descending order', 'Level-wise order', 'B', 'MEDIUM', 'Inorder traversal of a BST gives elements in sorted ascending order.'),
(7, 'What is the height of a balanced BST with n nodes?', 'O(n)', 'O(log n)', 'O(n²)', 'O(1)', 'B', 'MEDIUM', 'A balanced BST has height O(log n), ensuring efficient operations.'),
(7, 'Which is NOT a self-balancing BST?', 'AVL Tree', 'Red-Black Tree', 'B-Tree', 'Binary Search Tree', 'D', 'MEDIUM', 'A plain BST is not self-balancing; AVL, Red-Black, and B-Trees are.');

-- Quiz 8: OS Basics
INSERT INTO questions (quiz_id, question_text, option_a, option_b, option_c, option_d, correct_option, difficulty, explanation) VALUES
(8, 'What is the main purpose of an operating system?', 'Run applications', 'Manage hardware and software resources', 'Provide internet access', 'Store data', 'B', 'EASY', 'An OS manages hardware and software resources, providing an interface for users.'),
(8, 'Which is NOT a type of operating system?', 'Batch OS', 'Real-time OS', 'Distributed OS', 'Compiled OS', 'D', 'EASY', 'There is no "Compiled OS" — the other three are valid OS types.'),
(8, 'What is a system call?', 'A phone call to support', 'An interface between user programs and OS', 'A network request', 'A database query', 'B', 'MEDIUM', 'System calls provide a programmatic interface between user programs and the OS kernel.'),
(8, 'What is the kernel?', 'The outermost layer of OS', 'The core component of OS', 'A type of shell', 'A system utility', 'B', 'EASY', 'The kernel is the core of an OS that manages system resources.'),
(8, 'Which component manages CPU allocation?', 'Memory Manager', 'File Manager', 'Process Scheduler', 'Device Driver', 'C', 'MEDIUM', 'The process scheduler manages CPU allocation among running processes.');

-- Quiz 9: CPU Scheduling
INSERT INTO questions (quiz_id, question_text, option_a, option_b, option_c, option_d, correct_option, difficulty, explanation) VALUES
(9, 'Which scheduling algorithm gives minimum average waiting time?', 'FCFS', 'SJF', 'Round Robin', 'Priority', 'B', 'MEDIUM', 'SJF (Shortest Job First) gives the minimum average waiting time.'),
(9, 'FCFS scheduling is:', 'Preemptive', 'Non-preemptive', 'Both', 'Neither', 'B', 'EASY', 'FCFS is non-preemptive — once a process starts, it runs until completion.'),
(9, 'What is the time quantum in Round Robin?', 'Total execution time', 'Fixed time slice for each process', 'Priority value', 'Arrival time', 'B', 'EASY', 'Time quantum is the fixed time slice each process gets before being preempted.'),
(9, 'Which problem can occur with Priority Scheduling?', 'Deadlock', 'Starvation', 'Thrashing', 'Fragmentation', 'B', 'MEDIUM', 'Priority scheduling can lead to starvation of low-priority processes.'),
(9, 'Convoy effect is associated with:', 'SJF', 'FCFS', 'Round Robin', 'Priority', 'B', 'HARD', 'Convoy effect occurs in FCFS when a long process holds up shorter processes behind it.');

-- Quiz 10: Network Fundamentals
INSERT INTO questions (quiz_id, question_text, option_a, option_b, option_c, option_d, correct_option, difficulty, explanation) VALUES
(10, 'How many layers does the OSI model have?', '4', '5', '6', '7', 'D', 'EASY', 'The OSI model has 7 layers: Physical, Data Link, Network, Transport, Session, Presentation, Application.'),
(10, 'Which layer is responsible for routing?', 'Data Link', 'Network', 'Transport', 'Session', 'B', 'EASY', 'The Network Layer handles routing and forwarding of packets.'),
(10, 'What is a protocol?', 'A type of cable', 'A set of rules for communication', 'A network device', 'A software application', 'B', 'EASY', 'A protocol is a set of rules governing data communication.'),
(10, 'Which topology has a single point of failure?', 'Mesh', 'Ring', 'Star', 'Bus', 'C', 'MEDIUM', 'Star topology has a central hub — if it fails, the entire network goes down.'),
(10, 'TCP/IP model has how many layers?', '3', '4', '5', '7', 'B', 'MEDIUM', 'TCP/IP model has 4 layers: Network Access, Internet, Transport, Application.');

-- Quiz 11: Network Layer
INSERT INTO questions (quiz_id, question_text, option_a, option_b, option_c, option_d, correct_option, difficulty, explanation) VALUES
(11, 'What is the size of an IPv4 address?', '16 bits', '32 bits', '64 bits', '128 bits', 'B', 'EASY', 'IPv4 addresses are 32 bits long, typically written in dotted decimal notation.'),
(11, 'Which class of IP address supports the most hosts?', 'Class A', 'Class B', 'Class C', 'Class D', 'A', 'MEDIUM', 'Class A supports about 16 million hosts per network (24 host bits).'),
(11, 'What is subnetting?', 'Combining networks', 'Dividing a network into smaller networks', 'Encrypting network traffic', 'Compressing IP addresses', 'B', 'MEDIUM', 'Subnetting divides a large network into smaller, manageable subnetworks.'),
(11, 'Which protocol resolves IP addresses to MAC addresses?', 'DNS', 'ARP', 'DHCP', 'ICMP', 'B', 'MEDIUM', 'ARP (Address Resolution Protocol) maps IP addresses to MAC addresses.'),
(11, 'What is the IPv6 address size?', '32 bits', '64 bits', '96 bits', '128 bits', 'D', 'EASY', 'IPv6 addresses are 128 bits long, providing a vastly larger address space.');
