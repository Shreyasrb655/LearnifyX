-- ============================================================
-- 05: Seed ECE and ME subjects (Path 1, step 2)
-- Names verbatim from Shreyas's lists (19 Oct), except first-year
-- Applied Mathematics/Physics/Chemistry, which use the short branch code
-- to match the existing 9 branches (decision 19 Oct).
-- First-year rows: semester NULL, cycle set. Sem 3-6: semester set, cycle NULL.
-- is_elective = 1 only for Open Elective.
-- 82 rows: ECE 42, ME 40
-- Runs ONCE. Recovery: baseline-19oct tag + learnifyx_db_backup_20261019_153938.sql
-- ============================================================

USE learnifyx_db;

START TRANSACTION;

INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Applied Mathematics for ECE', 'ECE', NULL, 'physics', 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Applied Physics for ECE', 'ECE', NULL, 'physics', 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Basic Electronics', 'ECE', NULL, 'physics', 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Introduction to Electrical Engineering', 'ECE', NULL, 'physics', 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Introduction to Python Programming', 'ECE', NULL, 'physics', 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Innovation and Design Thinking', 'ECE', NULL, 'physics', 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Kannada (Samskruthika Kannada)', 'ECE', NULL, 'physics', 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Communicative English', 'ECE', NULL, 'physics', 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Applied Mathematics for ECE', 'ECE', NULL, 'chemistry', 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Applied Chemistry for ECE', 'ECE', NULL, 'chemistry', 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Computer-Aided Engineering Graphics', 'ECE', NULL, 'chemistry', 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Introduction to C Programming', 'ECE', NULL, 'chemistry', 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Introduction to Embedded Systems', 'ECE', NULL, 'chemistry', 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Scientific Foundation of Health', 'ECE', NULL, 'chemistry', 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Biology for Engineers', 'ECE', NULL, 'chemistry', 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Professional Writing Skills', 'ECE', NULL, 'chemistry', 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Mathematics III', 'ECE', 3, NULL, 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('C++ Programming', 'ECE', 3, NULL, 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Microcontroller', 'ECE', 3, NULL, 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Network Analysis', 'ECE', 3, NULL, 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Analog and Digital Systems Design', 'ECE', 3, NULL, 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Digital System Design Using Verilog', 'ECE', 3, NULL, 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Biology for Engineers', 'ECE', 4, NULL, 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Electromagnetic Waves', 'ECE', 4, NULL, 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Analog Communication Systems', 'ECE', 4, NULL, 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Control Systems', 'ECE', 4, NULL, 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Signals and Systems', 'ECE', 4, NULL, 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Power Electronics', 'ECE', 4, NULL, 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Universal Human Values', 'ECE', 4, NULL, 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Computer Communication Networks', 'ECE', 5, NULL, 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('ARM Controller', 'ECE', 5, NULL, 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Digital Communication', 'ECE', 5, NULL, 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Information Theory and Coding', 'ECE', 5, NULL, 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Artificial Neural Networks', 'ECE', 5, NULL, 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Research Methodology and IPR', 'ECE', 5, NULL, 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Environmental Studies', 'ECE', 5, NULL, 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Digital Signal Processing', 'ECE', 6, NULL, 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('CMOS VLSI Design', 'ECE', 6, NULL, 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Cyber Security', 'ECE', 6, NULL, 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Artificial Intelligence', 'ECE', 6, NULL, 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Network Security', 'ECE', 6, NULL, 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Open Elective', 'ECE', 6, NULL, 1);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Applied Mathematics for ME', 'ME', NULL, 'physics', 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Applied Physics for ME', 'ME', NULL, 'physics', 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Elements of Mechanical Engineering', 'ME', NULL, 'physics', 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Introduction to C Programming', 'ME', NULL, 'physics', 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Renewable Sources of Energy', 'ME', NULL, 'physics', 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Innovation and Design Thinking', 'ME', NULL, 'physics', 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Kannada (Samskruthika Kannada)', 'ME', NULL, 'physics', 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Communicative English', 'ME', NULL, 'physics', 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Applied Mathematics for ME', 'ME', NULL, 'chemistry', 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Applied Chemistry for ME', 'ME', NULL, 'chemistry', 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Computer-Aided Engineering Graphics', 'ME', NULL, 'chemistry', 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Introduction to Civil Engineering', 'ME', NULL, 'chemistry', 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Introduction to Python Programming', 'ME', NULL, 'chemistry', 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Scientific Foundation of Health', 'ME', NULL, 'chemistry', 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Biology for Engineers', 'ME', NULL, 'chemistry', 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Professional Writing Skills', 'ME', NULL, 'chemistry', 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Mathematics III', 'ME', 3, NULL, 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Mechanics of Materials', 'ME', 3, NULL, 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Metal Casting and Forming', 'ME', 3, NULL, 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Material Science and Engineering', 'ME', 3, NULL, 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Basic Thermodynamics', 'ME', 3, NULL, 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Introduction to Modelling and Design Manufacturing', 'ME', 3, NULL, 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Biology for Engineers', 'ME', 4, NULL, 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Applied Thermodynamics', 'ME', 4, NULL, 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Machining Science and Manufacturing Metrology', 'ME', 4, NULL, 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Fluid Mechanics', 'ME', 4, NULL, 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Kinematics of Machines', 'ME', 4, NULL, 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Non-Traditional Machining', 'ME', 4, NULL, 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Introduction to Data Analytics', 'ME', 4, NULL, 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Universal Human Values', 'ME', 4, NULL, 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Dynamics of Machines', 'ME', 5, NULL, 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Turbo Machines', 'ME', 5, NULL, 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Mechatronics', 'ME', 5, NULL, 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Computer-Aided Design and Manufacturing', 'ME', 5, NULL, 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Environmental Studies', 'ME', 5, NULL, 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Research Methodology and IPR', 'ME', 5, NULL, 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Heat Transfer', 'ME', 6, NULL, 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Machine Design', 'ME', 6, NULL, 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Non-Destructive Testing', 'ME', 6, NULL, 0);
INSERT INTO subjects (name, branch, semester, cycle, is_elective) VALUES ('Open Elective', 'ME', 6, NULL, 1);

COMMIT;
