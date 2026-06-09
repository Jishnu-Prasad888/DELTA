import initSqlJs, { Database } from 'sql.js';

let db: Database | null = null;

async function initDB(): Promise<Database> {
  if (db) return db;
  const SQL = await initSqlJs({ locateFile: (file: string) => `https://sql.js.org/dist/${file}` });
  db = new SQL.Database();
  db.run('CREATE TABLE IF NOT EXISTS circuit_code (id INTEGER PRIMARY KEY, code TEXT NOT NULL, timestamp INTEGER NOT NULL)');
  return db;
}

export async function saveCircuitCode(code: string): Promise<void> {
  const database = await initDB();
  database.run('DELETE FROM circuit_code');
  database.run('INSERT INTO circuit_code (id, code, timestamp) VALUES (?, ?, ?)', [1, code, Date.now()]);
}

export async function loadCircuitCode(): Promise<string | null> {
  const database = await initDB();
  const result = database.exec('SELECT code FROM circuit_code WHERE id = 1');
  return result.length > 0 && result[0].values.length > 0 ? result[0].values[0][0] as string : null;
}
