/**
 * Indeks yang belum ada (audit §4.6). Dua terakhir mengenai jalur polling
 * notifikasi & DM yang dipanggil tiap beberapa detik oleh setiap klien.
 */
export function naik(db) {
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_task_assignees_member ON task_assignees(member_id);
    CREATE INDEX IF NOT EXISTS idx_okr_kr_assignees_member ON okr_kr_assignees(member_id);
    CREATE INDEX IF NOT EXISTS idx_travel_payments_request ON travel_payments(request_id);
    CREATE INDEX IF NOT EXISTS idx_travel_attachments_request ON travel_attachments(request_id);
    CREATE INDEX IF NOT EXISTS idx_dm_messages_conv_created ON dm_messages(conversation_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_notifications_user_created ON notifications(user_id, created_at);
  `);
}
