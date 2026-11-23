import { db } from "./connection.js";
import { uid } from "../utils.js";

export function recordLog({ actorId, action, entityType, entityId, entityName, summary, changes }) {
  db.prepare(`INSERT INTO activity_log (id, actor_id, action, entity_type, entity_id, entity_name, summary, changes, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
    uid(), actorId, action, entityType, entityId || null, entityName || null,
    summary, changes ? JSON.stringify(changes) : null, Date.now()
  );
}

export function listActivityLog({ limit = 100, offset = 0, actorId, entityType, q, from, to } = {}) {
  let sql = `SELECT l.*, m.name actor_name, m.short actor_short, m.init actor_init, m.color actor_color
    FROM activity_log l JOIN members m ON m.id = l.actor_id WHERE 1=1`;
  const args = [];
  if (actorId) { sql += " AND l.actor_id = ?"; args.push(actorId); }
  if (entityType) { sql += " AND l.entity_type = ?"; args.push(entityType); }
  if (q) {
    sql += " AND (l.summary LIKE ? OR l.entity_name LIKE ? OR l.action LIKE ?)";
    args.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }
  if (from) { sql += " AND l.created_at >= ?"; args.push(Number(from)); }
  if (to) { sql += " AND l.created_at <= ?"; args.push(Number(to)); }
  sql += " ORDER BY l.created_at DESC LIMIT ? OFFSET ?";
  args.push(limit, offset);
  return db.prepare(sql).all(...args).map((r) => ({
    id: r.id,
    actor_id: r.actor_id,
    actor_name: r.actor_name,
    actor_short: r.actor_short,
    actor_init: r.actor_init,
    actor_color: r.actor_color,
    action: r.action,
    entity_type: r.entity_type,
    entity_id: r.entity_id,
    entity_name: r.entity_name,
    summary: r.summary,
    changes: r.changes,
    created_at: r.created_at,
  }));
}

export function countActivityLog({ actorId, entityType, q, from, to } = {}) {
  let sql = "SELECT COUNT(*) n FROM activity_log l WHERE 1=1";
  const args = [];
  if (actorId) { sql += " AND l.actor_id = ?"; args.push(actorId); }
  if (entityType) { sql += " AND l.entity_type = ?"; args.push(entityType); }
  if (q) {
    sql += " AND (l.summary LIKE ? OR l.entity_name LIKE ? OR l.action LIKE ?)";
    args.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }
  if (from) { sql += " AND l.created_at >= ?"; args.push(Number(from)); }
  if (to) { sql += " AND l.created_at <= ?"; args.push(Number(to)); }
  return db.prepare(sql).get(...args).n;
}

/** Jenis entitas yang pernah tercatat — untuk mengisi dropdown filter. */
export function daftarEntityLog() {
  return db.prepare(
    "SELECT entity_type, COUNT(*) n FROM activity_log GROUP BY entity_type ORDER BY n DESC"
  ).all();
}
