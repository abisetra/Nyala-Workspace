// Deadline Notification Job
// Checks workspace tasks and sends notifications based on user preferences (H-1, H-3, H-7)

import { db } from "../db/connection.js";
import { createNotification } from "../routes/notifications.js";

export function checkDeadlines() {
  const now = Date.now();
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);

  // Get all tasks with deadlines that haven't been completed
  const tasks = db.prepare(`
    SELECT
      t.*,
      w.name as workspace_name,
      w.my_tasks_label as workspace_label,
      m.id as assignee_id,
      m.name as assignee_name,
      m.notif_deadline_days
    FROM workspace_tasks t
    LEFT JOIN workspaces w ON t.workspace_id = w.id
    LEFT JOIN members m ON t.assignee_id = m.id
    WHERE t.completed_at IS NULL
      AND t.due_date IS NOT NULL
      AND t.assignee_id IS NOT NULL
      AND m.notif_deadline_days IS NOT NULL
  `).all();

  let notificationsSent = 0;

  for (const task of tasks) {
    // Parse user's notification preferences
    const notifDays = task.notif_deadline_days
      .split(',')
      .map(d => parseInt(d))
      .filter(d => !isNaN(d) && d > 0);

    const dueDate = new Date(task.due_date);
    dueDate.setHours(0, 0, 0, 0);

    const daysUntilDue = Math.ceil((dueDate - today) / (1000 * 60 * 60 * 24));

    // Check if we should send notification today
    if (notifDays.includes(daysUntilDue)) {
      // Check if we haven't sent this notification today already
      const existingNotif = db.prepare(`
        SELECT id FROM notifications
        WHERE user_id = ?
          AND type = 'deadline_reminder'
          AND link = ?
          AND created_at > ?
      `).get(
        task.assignee_id,
        `/workspace/${task.workspace_id}/tasks`,
        today.getTime()
      );

      if (!existingNotif) {
        const daysLabel = daysUntilDue === 1 ? 'besok' : `${daysUntilDue} hari lagi`;

        createNotification(
          task.assignee_id,
          'deadline_reminder',
          `Deadline H-${daysUntilDue}`,
          `Task "${task.name}" di workspace "${task.workspace_name}" akan jatuh tempo ${daysLabel}`,
          `workspaces:${task.workspace_id}:task:${task.id}`
        );

        notificationsSent++;
      }
    }

    // Also check for overdue tasks
    if (daysUntilDue < 0) {
      const daysOverdue = Math.abs(daysUntilDue);

      // Send overdue notification once (check if sent today)
      const existingOverdue = db.prepare(`
        SELECT id FROM notifications
        WHERE user_id = ?
          AND type = 'deadline_overdue'
          AND link = ?
          AND created_at > ?
      `).get(
        task.assignee_id,
        `/workspace/${task.workspace_id}/tasks`,
        today.getTime()
      );

      if (!existingOverdue) {
        createNotification(
          task.assignee_id,
          'deadline_overdue',
          'Task Terlambat',
          `Task "${task.name}" di workspace "${task.workspace_name}" sudah terlambat ${daysOverdue} hari`,
          `workspaces:${task.workspace_id}:task:${task.id}`
        );

        notificationsSent++;
      }
    }
  }

  if (notificationsSent > 0) {
    console.log(`[deadline-notifier] Sent ${notificationsSent} deadline notifications`);
  }
}
