// Role & Permission Management Routes (Helpdesk Only)
import { Router } from "express";
import { requireAuth, requirePermission } from "../middleware/auth.js";
import {
  listRoles,
  getRole,
  createRole,
  updateRole,
  deleteRole,
  listPermissions,
  listPermissionsByModule,
  getRolePermissions,
  setRolePermissions
} from "../db/roles.js";
import { recordLog } from "../db/activity.js";

const router = Router();

// Izin mengelola role mengikuti plotting Level & Hak Akses
// (admin/helpdesk tetap bypass lewat punyaIzin()).
const bolehLihatRole = requirePermission("role_management", "view");
const bolehUbahRole = requirePermission("role_management", "edit");

// ========== Roles ==========

// List all roles
router.get("/api/roles", requireAuth, bolehLihatRole, (req, res) => {
  const roles = listRoles();
  res.json(roles);
});

// Get single role with permissions
router.get("/api/roles/:id", requireAuth, bolehLihatRole, (req, res) => {
  const role = getRole(req.params.id);
  if (!role) {
    return res.status(404).json({ error: "Role not found" });
  }

  const permissions = getRolePermissions(req.params.id);
  res.json({ ...role, permissions });
});

// Create new role
router.post("/api/roles", requireAuth, bolehUbahRole, (req, res) => {
  const { name, description } = req.body;

  if (!name) {
    return res.status(400).json({ error: "Role name required" });
  }

  try {
    const result = createRole({ name, description });

    recordLog({
      actorId: req.user.id,
      action: "create",
      entityType: "role",
      entityId: result.id,
      entityName: name,
      summary: `Membuat role baru: ${name}`
    });

    res.status(201).json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Update role
router.patch("/api/roles/:id", requireAuth, bolehUbahRole, (req, res) => {
  const { name, description } = req.body;

  const role = getRole(req.params.id);
  if (!role) {
    return res.status(404).json({ error: "Role not found" });
  }

  if (role.is_system === 1) {
    return res.status(400).json({ error: "Cannot edit system role" });
  }

  try {
    const updates = {};
    if (name !== undefined) updates.name = name;
    if (description !== undefined) updates.description = description;

    updateRole(req.params.id, updates);

    recordLog({
      actorId: req.user.id,
      action: "update",
      entityType: "role",
      entityId: req.params.id,
      entityName: name || role.name,
      summary: `Mengupdate role: ${name || role.name}`
    });

    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Delete role
router.delete("/api/roles/:id", requireAuth, bolehUbahRole, (req, res) => {
  const role = getRole(req.params.id);
  if (!role) {
    return res.status(404).json({ error: "Role not found" });
  }

  if (role.is_system === 1) {
    return res.status(400).json({ error: "Cannot delete system role" });
  }

  const result = deleteRole(req.params.id);

  if (result.deleted) {
    recordLog({
      actorId: req.user.id,
      action: "delete",
      entityType: "role",
      entityId: req.params.id,
      entityName: role.name,
      summary: `Menghapus role: ${role.name}`
    });
  }

  res.json(result);
});

// ========== Permissions ==========

// List all permissions (grouped by module)
router.get("/api/permissions", requireAuth, bolehLihatRole, (req, res) => {
  const permissions = listPermissionsByModule();
  res.json(permissions);
});

// ========== Role Permissions ==========

// Get permissions for a role
router.get("/api/roles/:id/permissions", requireAuth, bolehUbahRole, (req, res) => {
  const permissions = getRolePermissions(req.params.id);
  res.json(permissions);
});

// Set permissions for a role
router.put("/api/roles/:id/permissions", requireAuth, bolehUbahRole, (req, res) => {
  const { permission_ids } = req.body;

  if (!Array.isArray(permission_ids)) {
    return res.status(400).json({ error: "permission_ids must be an array" });
  }

  const role = getRole(req.params.id);
  if (!role) {
    return res.status(404).json({ error: "Role not found" });
  }

  try {
    setRolePermissions(req.params.id, permission_ids);

    recordLog({
      actorId: req.user.id,
      action: "update",
      entityType: "role_permissions",
      entityId: req.params.id,
      entityName: role.name,
      summary: `Mengupdate permissions untuk role: ${role.name} (${permission_ids.length} permissions)`
    });

    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

export default router;
