import { SESSION_COOKIE, LEVEL_RANK } from "../config.js";
import { getSession } from "../db/sessions.js";
import { db } from "../db/connection.js";

// Best-effort session resolution: attaches `req.user` if a valid session
// cookie is present, otherwise leaves it null. Routes decide their own
// auth requirements via `requireAuth` / `requireAdmin` / `requireRoleAbove`.
export function attachSession(req, _res, next) {
  const sid = req.cookies?.[SESSION_COOKIE];
  req.user = sid ? getSession(sid) : null;
  next();
}

export function requireAuth(req, res, next) {
  const sid = req.cookies?.[SESSION_COOKIE];
  const user = sid && getSession(sid);
  if (!user) return res.status(401).json({ error: "unauthorized" });
  req.user = user;
  next();
}

export function requireAdmin(req, res, next) {
  if (!req.user) return res.status(401).json({ error: "unauthorized" });
  if (!req.user.is_admin && req.user.role !== 'helpdesk') {
    return res.status(403).json({ error: "admin only" });
  }
  next();
}

export function requireAdminOrHelpdesk(req, res, next) {
  if (!req.user) return res.status(401).json({ error: "unauthorized" });
  if (!req.user.is_admin && req.user.role !== 'helpdesk') {
    return res.status(403).json({ error: "admin or helpdesk only" });
  }
  next();
}

// Require the caller's level to be at least `min` (Staff < Manager < VP < Direksi).
export const requireRoleAbove = (min) => (req, res, next) => {
  if (!req.user) return res.status(401).json({ error: "unauthorized" });
  if ((LEVEL_RANK[req.user.level] ?? 0) < LEVEL_RANK[min]) return res.status(403).json({ error: "insufficient role" });
  next();
};

// OKR-specific role requirements
// Staff: read-only
// Manager: can edit monthly OKR ONLY during restructure period
// VP: can edit monthly and yearly OKR ONLY during restructure period
// BoD/Admin: can edit everything anytime
// Leaders can edit their own KRs during restructure period (assignees cannot edit unless they are leader)
export async function requireOKRMonthlyEdit(req, res, next) {
  if (!req.user) return res.status(401).json({ error: "unauthorized" });

  const role = req.user.role || 'staff';
  const isAdmin = req.user.is_admin;

  // Admin and BoD can edit anytime
  if (isAdmin || role === 'bod') {
    return next();
  }

  // Check if currently in restructure period
  const { db } = await import("../db/connection.js");
  const period = db.prepare(`
    SELECT restructure_start_date, restructure_end_date
    FROM okr_periods
    WHERE status = 'active'
    ORDER BY year DESC, month DESC
    LIMIT 1
  `).get();

  const now = new Date().toISOString().split('T')[0]; // YYYY-MM-DD
  const isRestructurePeriod = period?.restructure_start_date && period?.restructure_end_date &&
                              now >= period.restructure_start_date && now <= period.restructure_end_date;

  // Outside restructure period, deny everyone except admin/bod
  if (!isRestructurePeriod) {
    return res.status(403).json({
      error: "OKR hanya dapat diedit selama periode restrukturisasi",
      restructure_start_date: period?.restructure_start_date,
      restructure_end_date: period?.restructure_end_date
    });
  }

  // During restructure period: VP, Manager can edit
  if (role === 'vp' || role === 'manager') {
    return next();
  }

  // Check if user is leader or assignee of this specific KR
  if (req.params.id) {
    const kr = db.prepare(`
      SELECT leader_id FROM okr_key_results WHERE id = ?
    `).get(req.params.id);

    if (kr && kr.leader_id === req.user.id) {
      return next();
    }

    // Check if user is assignee
    const assignee = db.prepare(`
      SELECT COUNT(*) as count FROM okr_kr_assignees
      WHERE kr_id = ? AND member_id = ?
    `).get(req.params.id, req.user.id);

    if (assignee && assignee.count > 0) {
      return next();
    }
  }

  return res.status(403).json({ error: "insufficient permissions for monthly OKR edit" });
}

export async function requireOKRYearlyEdit(req, res, next) {
  if (!req.user) return res.status(401).json({ error: "unauthorized" });

  const role = req.user.role || 'staff';
  const isAdmin = req.user.is_admin;

  // Admin, BoD, VP can edit yearly
  if (isAdmin || role === 'bod' || role === 'vp') {
    return next();
  }

  // Check if user is leader of this specific KR
  if (req.params.id) {
    const { db } = await import("../db/connection.js");
    const kr = db.prepare(`
      SELECT leader_id FROM okr_yearly_key_results WHERE id = ?
    `).get(req.params.id);

    if (kr && kr.leader_id === req.user.id) {
      return next();
    }
  }

  return res.status(403).json({ error: "insufficient permissions for yearly OKR edit" });
}

// Check if user has specific permission based on role_permissions table
// Admin and Helpdesk bypass all permission checks
export const requirePermission = (module, action) => (req, res, next) => {
  if (!req.user) return res.status(401).json({ error: "unauthorized" });

  // Admin and Helpdesk bypass all checks
  if (req.user.is_admin || req.user.role === 'helpdesk') {
    return next();
  }

  // Get user's role_id from roles table
  const roleRow = db.prepare("SELECT id FROM roles WHERE key = ?").get(req.user.role);
  if (!roleRow) {
    return res.status(403).json({ error: "role not found" });
  }

  // Check if role has the required permission
  const permission = db.prepare(`
    SELECT COUNT(*) as count
    FROM role_permissions rp
    JOIN permissions p ON rp.permission_id = p.id
    WHERE rp.role_id = ? AND p.module = ? AND p.action = ?
  `).get(roleRow.id, module, action);

  if (permission.count === 0) {
    return res.status(403).json({ error: "insufficient permissions" });
  }

  next();
};
