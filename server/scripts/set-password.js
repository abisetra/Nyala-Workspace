import { db } from "../db/connection.js";
import bcrypt from "bcryptjs";

const hash = bcrypt.hashSync('password', 10);

db.prepare('UPDATE members SET email = ?, password_hash = ? WHERE short = ?')
  .run('helpdesk@nyalanesia.id', hash, 'Helpdesk');

console.log('✅ Helpdesk user updated with credentials');
console.log('Email: helpdesk@nyalanesia.id');
console.log('Password: password');
