import Database from "better-sqlite3";
import bcrypt from "bcryptjs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DB_PATH = join(__dirname, "..", "db", "nyalaos.sqlite");

const db = new Database(DB_PATH);

const hash = bcrypt.hashSync('password', 10);

db.prepare('UPDATE members SET email = ?, password_hash = ? WHERE short = ?')
  .run('helpdesk@nyalanesia.id', hash, 'Helpdesk');

console.log('✅ Helpdesk user updated with credentials');
console.log('Email: helpdesk@nyalanesia.id');
console.log('Password: password');

db.close();
