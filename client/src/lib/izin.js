/**
 * Pemeriksaan izin di sisi klien — mengikuti hasil plotting
 * "Level & Hak Akses" (role_permissions) yang dikirim /api/session.
 */
export function boleh(user, izin) {
  if (!user || !izin) return false;
  const daftar = user.permissions || [];
  return daftar.includes("*") || daftar.includes(izin);
}

/**
 * Admin/helpdesk/anggota HR selalu boleh, atau siapa pun yang punya salah satu
 * izin yang diminta. Dipakai untuk tombol edit agar plotting role benar-benar
 * menggerakkan UI, bukan hanya nama role.
 */
export function bolehModul(user, ...izin) {
  if (!user) return false;
  if (user.is_admin || user.role === "helpdesk" || Number(user.is_hr) === 1) return true;
  return izin.some((i) => boleh(user, i));
}
