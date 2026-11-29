-- ============================================================
-- PERJALANAN DINAS (PERDIN)
-- Nominal: INTEGER rupiah. Tanggal: TEXT YYYY-MM-DD. Waktu: INTEGER epoch ms.
-- ============================================================

CREATE TABLE IF NOT EXISTS travel_requests (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,                 -- PD-2026-0001
  project_id TEXT,                           -- opsional -> pm_workspaces.id
  program TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,                       -- nama kegiatan
  location TEXT NOT NULL DEFAULT '',
  region TEXT NOT NULL DEFAULT 'Luar Jawa–Bali',
  start_date TEXT,
  end_date TEXT,
  purpose TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL,
  pic_id TEXT NOT NULL,
  vp_project_id TEXT,
  on_behalf INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'draft',
  finance_status TEXT NOT NULL DEFAULT 'not_applicable',
  version INTEGER NOT NULL DEFAULT 1,
  row_rev INTEGER NOT NULL DEFAULT 1,
  approved_total INTEGER,
  submitted_at INTEGER,
  stage_entered_at INTEGER,
  deleted_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  CHECK (status IN ('draft','pic_confirm','hcga_review','vp_review','director_review','approved','processing','completed','rejected','cancelled')),
  CHECK (finance_status IN ('not_applicable','unpaid','partial','paid')),
  CHECK (end_date IS NULL OR start_date IS NULL OR end_date >= start_date)
);
CREATE INDEX IF NOT EXISTS idx_tr_status ON travel_requests(status);
CREATE INDEX IF NOT EXISTS idx_tr_pic ON travel_requests(pic_id);
CREATE INDEX IF NOT EXISTS idx_tr_creator ON travel_requests(created_by);
CREATE INDEX IF NOT EXISTS idx_tr_start ON travel_requests(start_date);

CREATE TABLE IF NOT EXISTS travel_participants (
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL REFERENCES travel_requests(id),
  member_id TEXT NOT NULL,
  departure_date TEXT,
  return_date TEXT,
  division_snapshot TEXT,
  level_snapshot TEXT,
  allowance_status TEXT NOT NULL DEFAULT 'pending',
  note TEXT NOT NULL DEFAULT '',
  UNIQUE (request_id, member_id),
  CHECK (return_date IS NULL OR departure_date IS NULL OR return_date >= departure_date)
);
CREATE INDEX IF NOT EXISTS idx_tp_member ON travel_participants(member_id);

CREATE TABLE IF NOT EXISTS travel_cost_items (
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL REFERENCES travel_requests(id),
  category TEXT NOT NULL,
  service_date TEXT,
  description TEXT NOT NULL DEFAULT '',
  amount_requested INTEGER NOT NULL DEFAULT 0 CHECK (amount_requested >= 0),
  amount_verified INTEGER CHECK (amount_verified IS NULL OR amount_verified >= 0),
  amount_actual INTEGER CHECK (amount_actual IS NULL OR amount_actual >= 0),
  calc_mode TEXT NOT NULL DEFAULT 'per_transaction',
  unit_amount INTEGER,
  meal_counts_json TEXT,
  payment_method TEXT NOT NULL DEFAULT 'office' CHECK (payment_method IN ('office','transfer')),
  recipient_member_id TEXT,
  correction_reason TEXT NOT NULL DEFAULT '',
  hcga_note TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_tci_request ON travel_cost_items(request_id);

CREATE TABLE IF NOT EXISTS travel_cost_participants (
  cost_id TEXT NOT NULL REFERENCES travel_cost_items(id) ON DELETE CASCADE,
  member_id TEXT NOT NULL,
  PRIMARY KEY (cost_id, member_id)
);

CREATE TABLE IF NOT EXISTS travel_approvals (
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL,
  request_version INTEGER NOT NULL,
  stage TEXT NOT NULL,
  decision TEXT NOT NULL,
  decision_maker_id TEXT NOT NULL,
  decision_maker_name TEXT NOT NULL,
  recorder_id TEXT NOT NULL,
  recorder_name TEXT NOT NULL,
  decided_at INTEGER NOT NULL,
  recorded_at INTEGER NOT NULL,
  evidence_attachment_id TEXT,
  comment TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_ta_request ON travel_approvals(request_id);

CREATE TABLE IF NOT EXISTS travel_events (
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  actor_name TEXT NOT NULL,
  action TEXT NOT NULL,
  before_json TEXT,
  after_json TEXT,
  reason TEXT NOT NULL DEFAULT '',
  sensitive INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_te_request ON travel_events(request_id, created_at);

CREATE TABLE IF NOT EXISTS travel_payments (
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL,
  cost_id TEXT NOT NULL REFERENCES travel_cost_items(id),
  amount INTEGER NOT NULL CHECK (amount > 0),
  recipient_member_id TEXT NOT NULL,
  paid_at TEXT NOT NULL,
  reference TEXT NOT NULL,
  batch_id TEXT,
  status TEXT NOT NULL DEFAULT 'paid' CHECK (status IN ('paid','void')),
  void_reason TEXT NOT NULL DEFAULT '',
  recorded_by TEXT NOT NULL,
  recorded_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_tpay_active ON travel_payments(cost_id) WHERE status = 'paid';

CREATE TABLE IF NOT EXISTS travel_attachments (
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  file_name TEXT NOT NULL,
  original_name TEXT NOT NULL,
  mime TEXT,
  size INTEGER,
  uploaded_by TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

-- Append-only: tolak UPDATE/DELETE pada tabel audit
CREATE TRIGGER IF NOT EXISTS trg_te_no_update BEFORE UPDATE ON travel_events
BEGIN SELECT RAISE(ABORT, 'travel_events bersifat append-only'); END;
CREATE TRIGGER IF NOT EXISTS trg_te_no_delete BEFORE DELETE ON travel_events
BEGIN SELECT RAISE(ABORT, 'travel_events bersifat append-only'); END;
CREATE TRIGGER IF NOT EXISTS trg_ta_no_update BEFORE UPDATE ON travel_approvals
BEGIN SELECT RAISE(ABORT, 'travel_approvals bersifat append-only'); END;
CREATE TRIGGER IF NOT EXISTS trg_ta_no_delete BEFORE DELETE ON travel_approvals
BEGIN SELECT RAISE(ABORT, 'travel_approvals bersifat append-only'); END;
-- Pembayaran hanya boleh berubah dari 'paid' ke 'void', tidak dihapus
CREATE TRIGGER IF NOT EXISTS trg_tpay_no_delete BEFORE DELETE ON travel_payments
BEGIN SELECT RAISE(ABORT, 'travel_payments tidak boleh dihapus'); END;
CREATE TRIGGER IF NOT EXISTS trg_tpay_only_void BEFORE UPDATE ON travel_payments
WHEN NOT (OLD.status = 'paid' AND NEW.status = 'void' AND NEW.amount = OLD.amount AND NEW.cost_id = OLD.cost_id)
BEGIN SELECT RAISE(ABORT, 'travel_payments hanya boleh dibatalkan (void)'); END;
