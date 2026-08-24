import fs from 'fs';
import path from 'path';
import mysql from 'mysql2/promise';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

// Load environment variables
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.join(__dirname, '../../.env') });

const config = {
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '3306', 10),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
};

async function runSqlFile(connection, filePath) {
  console.log(`Running SQL file: ${filePath}`);
  const sql = fs.readFileSync(filePath, 'utf8');
  
  // Basic SQL parser: split by semicolon, ignoring comments
  const statements = sql
    .split(/;\s*$/m) // Split by semicolon at end of line
    .map(statement => statement.trim())
    .filter(statement => {
      // Filter out comments and empty statements
      if (!statement) return false;
      const lines = statement.split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('--'));
      return lines.length > 0;
    });

  for (let statement of statements) {
    // Remove inline/block comments from the statement
    statement = statement
      .replace(/--.*$/gm, '') // Remove single line comments
      .replace(/\/\*[\s\S]*?\*\//g, '') // Remove block comments
      .trim();

    if (!statement) continue;

    try {
      await connection.query(statement);
    } catch (err) {
      console.error(`Error executing statement:\n${statement}\nError: ${err.message}`);
      throw err;
    }
  }
}

async function setup() {
  console.log('Connecting to MySQL server...');
  let connection;
  try {
    connection = await mysql.createConnection(config);
    console.log('Connected to MySQL server.');

    // Create database if not exists
    const dbName = process.env.DB_NAME || 'learnifyx_db';
    console.log(`Dropping database ${dbName} if exists...`);
    await connection.query(`DROP DATABASE IF EXISTS \`${dbName}\`;`);
    console.log(`Creating database ${dbName}...`);
    await connection.query(`CREATE DATABASE \`${dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;`);
    await connection.query(`USE \`${dbName}\`;`);
    console.log(`Database ${dbName} ready.`);

    const schemaPath = path.join(__dirname, '../../../database/schema.sql');
    const seedPath = path.join(__dirname, '../../../database/seed.sql');

    await runSqlFile(connection, schemaPath);
    console.log('Schema imported successfully.');

    await runSqlFile(connection, seedPath);
    console.log('Seed data imported successfully.');

    console.log('Database setup completed successfully.');
  } catch (err) {
    console.error('Database setup failed:', err.message);
  } finally {
    if (connection) {
      await connection.end();
    }
  }
}

setup();
