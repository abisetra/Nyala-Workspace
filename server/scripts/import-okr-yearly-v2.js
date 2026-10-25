import { db } from '../db/connection.js';

const periodId = 'period_yearly_2026';
const now = Date.now();

console.log('Importing OKR Yearly 2026 data...');

// Map nama ke member_id (sesuaikan dengan data members di database)
const memberMap = {
  'LENANG': 'u18',
  'BIMA': 'u17',  // Khabib Bima
  'RIRIN': 'u25',
  'FITRIA': 'u14',
  'AQIB': 'u6',
  'WILDAN': 'u33',
  'RENDY': 'u23',
  'SUGIH': 'u32'
};

// Helper function to get member_id
function getMemberId(name) {
  return memberMap[name] || null;
}

// Helper function to parse assignees string
function parseAssignees(assigneesStr) {
  if (!assigneesStr) return [];
  return assigneesStr.split(',').map(a => a.trim()).map(name => getMemberId(name)).filter(Boolean);
}

// Objective 1: Sales
const obj1Id = 'obj_yearly_sales_2026';
db.prepare(`
  INSERT OR IGNORE INTO okr_yearly_objectives (id, name, period_id, created_at)
  VALUES (?, ?, ?, ?)
`).run(obj1Id, 'Mencetak Rekor Sales Tahunan 10 Miliar', periodId, now);

const krs1 = [
  { name: 'Revenue Program Literasi Reguler 3.260 Juta', leader: 'LENANG', assignees: 'RIRIN, FITRIA, AQIB', bobot: 5, target: 3260, result: 1462, monitoring: 'ON TRACK' },
  { name: 'Revenue Project Literasi Daerah 4.750 Juta', leader: 'LENANG', assignees: 'RIRIN, FITRIA, AQIB', bobot: 4, target: 4750, result: 351, monitoring: 'PROBLEM' },
  { name: 'Revenue Produk Non Literasi 2.000 Juta', leader: 'LENANG', assignees: 'FITRIA, BIMA, AQIB, RIRIN', bobot: 3, target: 2000, result: 594, monitoring: 'TERTINGGAL' }
];

krs1.forEach((kr, i) => {
  const krId = `kr_sales_${i + 1}`;
  const assigneeList = parseAssignees(kr.assignees);

  db.prepare(`
    INSERT OR IGNORE INTO okr_yearly_key_results (
      id, objective_id, name, leader_id, assignee_id, start_date, due_date,
      bobot, tipe_okr, qty_target, qty_result, monitoring, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    krId, obj1Id, kr.name, getMemberId(kr.leader), assigneeList[0] || null,
    '2026-01-01', '2026-12-31', kr.bobot, 'Kuantitas', kr.target, kr.result, kr.monitoring, now
  );

  // Insert multiple assignees
  assigneeList.forEach(memberId => {
    db.prepare(`INSERT OR IGNORE INTO okr_yearly_kr_assignees (kr_id, member_id) VALUES (?, ?)`).run(krId, memberId);
  });
});

// Objective 2: Financial
const obj2Id = 'obj_yearly_financial_2026';
db.prepare(`
  INSERT OR IGNORE INTO okr_yearly_objectives (id, name, period_id, created_at)
  VALUES (?, ?, ?, ?)
`).run(obj2Id, 'Membangun Kekuatan Finansial Perusahaan', periodId, now + 1);

const krs2 = [
  { name: 'Mencetak Net Profit Margin 10%', leader: 'LENANG', assignees: 'LENANG, BIMA, SUGIH', bobot: 3, target: 10, result: 0, monitoring: 'PROBLEM' },
  { name: 'Mencetak Laba Bersih 1 Miliar', leader: 'LENANG', assignees: 'LENANG, BIMA, SUGIH', bobot: 5, target: 1000, result: 0, monitoring: 'PROBLEM' },
  { name: 'Menjaga Kas Akhir Tahun 1,3 Miliar', leader: 'LENANG', assignees: 'LENANG, BIMA, SUGIH', bobot: 5, target: 1300, result: 0, monitoring: 'KICK OFF' },
  { name: 'Mencetak Revenue Sem-1 4,5 M', leader: 'LENANG', assignees: 'RIRIN, FITRIA, AQIB', bobot: 4, target: 4500, result: 2407, monitoring: 'PROBLEM' }
];

krs2.forEach((kr, i) => {
  const krId = `kr_financial_${i + 1}`;
  const assigneeList = parseAssignees(kr.assignees);

  db.prepare(`
    INSERT OR IGNORE INTO okr_yearly_key_results (
      id, objective_id, name, leader_id, assignee_id, start_date, due_date,
      bobot, tipe_okr, qty_target, qty_result, monitoring, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    krId, obj2Id, kr.name, getMemberId(kr.leader), assigneeList[0] || null,
    '2026-01-01', '2026-12-31', kr.bobot, 'Kuantitas', kr.target, kr.result, kr.monitoring, now + 1
  );

  assigneeList.forEach(memberId => {
    db.prepare(`INSERT OR IGNORE INTO okr_yearly_kr_assignees (kr_id, member_id) VALUES (?, ?)`).run(krId, memberId);
  });
});

// Objective 3: Community
const obj3Id = 'obj_yearly_community_2026';
db.prepare(`
  INSERT OR IGNORE INTO okr_yearly_objectives (id, name, period_id, created_at)
  VALUES (?, ?, ?, ?)
`).run(obj3Id, 'Membangun Komunitas Digital 300.000 User', periodId, now + 2);

const krs3 = [
  { name: 'Menambah Followers Medsos 50K', leader: 'LENANG', assignees: 'AQIB', bobot: 3, target: 50, result: 0, monitoring: 'KICK OFF' },
  { name: 'Mengakuisisi 3.000 Affiliator Aktif', leader: 'RIRIN', assignees: 'AQIB, RIRIN, FITRIA', bobot: 3, target: 3000, result: 0, monitoring: 'KICK OFF' },
  { name: 'Mengakuisisi 50K User Nyalanesia', leader: 'WILDAN', assignees: 'RIRIN, WILDAN, AQIB', bobot: 3, target: 50, result: 0, monitoring: 'KICK OFF' },
  { name: 'Mengakuisisi 50K User Nyalagames', leader: 'LENANG', assignees: 'WILDAN, RIRIN, AQIB', bobot: 3, target: 50, result: 0, monitoring: 'KICK OFF' }
];

krs3.forEach((kr, i) => {
  const krId = `kr_community_${i + 1}`;
  const assigneeList = parseAssignees(kr.assignees);

  db.prepare(`
    INSERT OR IGNORE INTO okr_yearly_key_results (
      id, objective_id, name, leader_id, assignee_id, start_date, due_date,
      bobot, tipe_okr, qty_target, qty_result, monitoring, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    krId, obj3Id, kr.name, getMemberId(kr.leader), assigneeList[0] || null,
    '2026-01-01', '2026-12-31', kr.bobot, 'Kuantitas', kr.target, kr.result, kr.monitoring, now + 2
  );

  assigneeList.forEach(memberId => {
    db.prepare(`INSERT OR IGNORE INTO okr_yearly_kr_assignees (kr_id, member_id) VALUES (?, ?)`).run(krId, memberId);
  });
});

console.log('✓ Import completed successfully!');
console.log(`✓ Created period: ${periodId}`);
console.log(`✓ Created 3 objectives with their key results`);
