import { db } from "./connection.js";
import { uid } from "../utils.js";
import { recordLog } from "./activity.js";
import { getList } from "./spaces.js";

export function updateTask(listId, taskId, patch, autos, actorId) {
  const list = getList(listId);
  if (!list) throw new Error("list not found");
  const old = list.tasks.find((t) => t.id === taskId);
  if (!old) throw new Error("task not found");

  const changes = {};
  const summaryParts = [];
  const statusName = (id) => list.statuses.find((s) => s.id === id)?.name || id;
  const prioName = (id) => id;

  if (patch.title !== undefined && patch.title !== old.title) {
    changes.title = { from: old.title, to: patch.title };
    summaryParts.push("mengubah judul");
  }
  if (patch.statusId !== undefined && patch.statusId !== old.statusId) {
    changes.status = { from: statusName(old.statusId), to: statusName(patch.statusId) };
    summaryParts.push(`mengubah status dari "${statusName(old.statusId)}" menjadi "${statusName(patch.statusId)}"`);
  }
  if (patch.priority !== undefined && patch.priority !== old.priority) {
    changes.priority = { from: old.priority, to: patch.priority };
    summaryParts.push(`mengubah prioritas dari ${old.priority} menjadi ${patch.priority}`);
  }
  if (patch.dueDate !== undefined && patch.dueDate !== old.dueDate) {
    changes.dueDate = { from: old.dueDate, to: patch.dueDate };
    summaryParts.push(`mengubah tenggat menjadi ${patch.dueDate || "kosong"}`);
  }
  if (patch.assigneeIds !== undefined) {
    const oldSet = new Set(old.assigneeIds);
    const newSet = new Set(patch.assigneeIds);
    const added = patch.assigneeIds.filter((x) => !oldSet.has(x));
    const removed = old.assigneeIds.filter((x) => !newSet.has(x));
    if (added.length || removed.length) {
      changes.assignees = { added, removed };
      if (added.length) summaryParts.push(`menugaskan ${added.join(",")}`);
      if (removed.length) summaryParts.push(`mencabut penugasan ${removed.join(",")}`);
    }
  }
  if (patch.comments !== undefined) {
    const oldIds = new Set(old.comments.map((c) => c.id));
    const newComments = patch.comments.filter((c) => !oldIds.has(c.id));
    if (newComments.length) {
      changes.newComments = newComments.length;
      summaryParts.push(`menambah ${newComments.length} komentar`);
    }
  }
  if (patch.subtasks !== undefined) {
    const oldIds = new Set(old.subtasks.map((s) => s.id));
    const newSubs = patch.subtasks.filter((s) => !oldIds.has(s.id));
    if (newSubs.length) {
      changes.newSubtasks = newSubs.length;
      summaryParts.push(`menambah ${newSubs.length} subtugas`);
    }
  }
  if (patch.attachments !== undefined) {
    const oldIds = new Set(old.attachments.map((a) => a.id));
    const newAtts = patch.attachments.filter((a) => !oldIds.has(a.id));
    if (newAtts.length) {
      changes.newAttachments = newAtts.length;
      summaryParts.push(`menambah ${newAtts.length} lampiran`);
    }
  }

  const tx = db.transaction(() => {
    if (patch.title !== undefined)      db.prepare("UPDATE tasks SET title=? WHERE id=?").run(patch.title, taskId);
    if (patch.description !== undefined) db.prepare("UPDATE tasks SET description=? WHERE id=?").run(patch.description, taskId);
    if (patch.statusId !== undefined)   db.prepare("UPDATE tasks SET status_id=? WHERE id=?").run(patch.statusId, taskId);
    if (patch.priority !== undefined)   db.prepare("UPDATE tasks SET priority=? WHERE id=?").run(patch.priority, taskId);
    if (patch.dueDate !== undefined)    db.prepare("UPDATE tasks SET due_date=? WHERE id=?").run(patch.dueDate || null, taskId);
    if (patch.cf !== undefined)         db.prepare("UPDATE tasks SET custom_values=? WHERE id=?").run(JSON.stringify(patch.cf), taskId);
    if (patch.subtasks !== undefined)   db.prepare("UPDATE tasks SET subtasks=? WHERE id=?").run(JSON.stringify(patch.subtasks), taskId);
    if (patch.attachments !== undefined) db.prepare("UPDATE tasks SET attachments=? WHERE id=?").run(JSON.stringify(patch.attachments), taskId);

    if (patch.assigneeIds !== undefined) {
      db.prepare("DELETE FROM task_assignees WHERE task_id=?").run(taskId);
      const ins = db.prepare("INSERT INTO task_assignees (task_id, member_id) VALUES (?, ?)");
      for (const mid of patch.assigneeIds) ins.run(taskId, mid);
    }
    if (patch.comments !== undefined) {
      // Reconcile: keep existing if id still in array, delete missing, insert new
      const keepIds = new Set(patch.comments.map((c) => c.id));
      const existing = db.prepare("SELECT id FROM comments WHERE task_id=?").all(taskId).map((r) => r.id);
      const del = db.prepare("DELETE FROM comments WHERE id=?");
      for (const id of existing) if (!keepIds.has(id)) del.run(id);
      const ins = db.prepare("INSERT OR REPLACE INTO comments (id, task_id, author_id, text, created_at) VALUES (?, ?, ?, ?, ?)");
      for (const c of patch.comments) ins.run(c.id, taskId, c.authorId, c.text, c.at);
    }
  });
  tx();

  if (actorId && summaryParts.length) {
    recordLog({
      actorId, action: "update", entityType: "task", entityId: taskId, entityName: old.title,
      summary: summaryParts.join("; "), changes,
    });
  }

  // Automation side-effects (computed after mutation)
  const fired = applyAutomationsAfterUpdate(listId, taskId, patch, autos);
  return { fired };
}

export function addTask(listId, { title, statusId, ...rest }, autos, actorId) {
  const list = getList(listId);
  if (!list) throw new Error("list not found");
  const id = uid();
  const finalStatus = statusId || list.statuses[0].id;
  db.prepare(`INSERT INTO tasks (id, list_id, title, description, status_id, priority, due_date, custom_values, subtasks, attachments, created_at, position)
    VALUES (?, ?, ?, '', ?, ?, ?, '{}', '[]', '[]', ?, 0)`).run(id, listId, title, finalStatus, rest.priority || "normal", rest.dueDate || null, Date.now());

  if (actorId) {
    recordLog({
      actorId, action: "create", entityType: "task", entityId: id, entityName: title,
      summary: `menambahkan tugas "${title}"`,
    });
  }

  const fired = [];
  // created trigger
  for (const a of (autos || [])) {
    if (!a.enabled || a.list_id !== listId) continue;
    if (a.trigger_type === "created") {
      applyAction(listId, id, a);
      fired.push(a);
    }
  }
  return { id, fired };
}

export function deleteTask(listId, taskId, actorId) {
  const list = getList(listId);
  const t = list?.tasks.find((x) => x.id === taskId);
  db.prepare("DELETE FROM tasks WHERE id=?").run(taskId);
  if (actorId && t) {
    recordLog({
      actorId, action: "delete", entityType: "task", entityId: taskId, entityName: t.title,
      summary: `menghapus tugas "${t.title}"`,
    });
  }
}

// Append-only task comment. Author is forced from `authorId` (the session
// user) so callers can't spoof or rewrite other users' comments.
export function appendTaskComment(listId, taskId, text, authorId) {
  const task = db.prepare("SELECT id FROM tasks WHERE id=? AND list_id=?").get(taskId, listId);
  if (!task) throw new Error("task not found");
  const id = uid();
  const now = Date.now();
  db.prepare("INSERT INTO comments (id, task_id, author_id, text, created_at) VALUES (?, ?, ?, ?, ?)")
    .run(id, taskId, authorId, text, now);
  return { id, taskId, authorId, text, createdAt: now };
}

export function addCustomField(listId, field, actorId) {
  const list = getList(listId);
  if (!list) throw new Error("list not found");
  const cf = [...list.customFields, field];
  db.prepare("UPDATE lists SET custom_fields=? WHERE id=?").run(JSON.stringify(cf), listId);
  if (actorId) {
    recordLog({
      actorId, action: "create", entityType: "list", entityId: listId, entityName: list.name,
      summary: `menambah custom field "${field.name}" ke list "${list.name}"`,
    });
  }
}

function applyAutomationsAfterUpdate(listId, taskId, patch, autos) {
  const fired = [];
  if (!autos) return fired;
  for (const a of autos) {
    if (!a.enabled || a.list_id !== listId) continue;
    let hit = false;
    if (a.trigger_type === "status_to" && patch.statusId !== undefined && patch.statusId === a.trigger_value) hit = true;
    if (a.trigger_type === "priority_to" && patch.priority !== undefined && patch.priority === a.trigger_value) hit = true;
    if (!hit) continue;
    applyAction(listId, taskId, a);
    fired.push(a);
  }
  return fired;
}

function applyAction(listId, taskId, a) {
  const at = a.action_type;
  const v = a.action_value;
  if (at === "set_priority") db.prepare("UPDATE tasks SET priority=? WHERE id=?").run(v, taskId);
  else if (at === "set_status") db.prepare("UPDATE tasks SET status_id=? WHERE id=?").run(v, taskId);
  else if (at === "assign") {
    const exists = db.prepare("SELECT 1 FROM task_assignees WHERE task_id=? AND member_id=?").get(taskId, v);
    if (!exists) db.prepare("INSERT INTO task_assignees (task_id, member_id) VALUES (?, ?)").run(taskId, v);
  } else if (at === "add_comment") {
    const cid = uid();
    db.prepare("INSERT INTO comments (id, task_id, author_id, text, created_at) VALUES (?, ?, 'bot', ?, ?)")
      .run(cid, taskId, v || "Komentar otomatis dari NyalaOS ⚡", Date.now());
  }
}
