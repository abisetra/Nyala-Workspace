import { db } from '../db/connection.js';

// Create OKR Yearly Period for 2026
const periodId = 'period_yearly_2026';
const now = Date.now();

console.log('Creating OKR Yearly Period 2026...');
db.prepare(`
  INSERT OR IGNORE INTO okr_yearly_periods (id, name, year, start_date, due_date, status, created_at)
  VALUES (?, ?, ?, ?, ?, ?, ?)
`).run(periodId, 'OKR Tahunan 2026', 2026, '2026-01-01', '2026-12-31', 'active', now);

console.log('Creating Objectives...');

// Objective 1: Mencetak Rekor Sales Tahunan 10 Miliar
const obj1Id = 'obj_yearly_' + Date.now() + '_1';
db.prepare(`
  INSERT INTO okr_yearly_objectives (id, name, description, period_id, created_at)
  VALUES (?, ?, ?, ?, ?)
`).run(obj1Id, 'Mencetak Rekor Sales Tahunan 10 Miliar', null, periodId, now);

// KR for Objective 1
const krs1 = [
  { name: 'Revenue Program Literasi Reguler 3.260 Juta', leader: 'LENANG', assignees: 'RIRIN, FITRIA, AQIB', bobot: 5, target: 3260, result: 1462, monitoring: 'ON TRACK' },
  { name: 'Revenue Project Literasi Daerah 4.750 Juta', leader: 'LENANG', assignees: 'RIRIN, FITRIA, AQIB', bobot: 4, target: 4750, result: 351, monitoring: 'PROBLEM' },
  { name: 'Revenue Produk Non Literasi 2.000 Juta', leader: 'LENANG', assignees: 'FITRIA, BIMA, AQIB, RIRIN', bobot: 3, target: 2000, result: 594, monitoring: 'TERTINGGAL' }
];

krs1.forEach((kr, i) => {
  const krId = `kr_yearly_${Date.now()}_${i}`;
  db.prepare(`
    INSERT INTO okr_yearly_key_results (
      id, objective_id, name, leader, assignees, start_date, due_date,
      bobot, tipe_okr, qty_target, qty_result, monitoring, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(krId, obj1Id, kr.name, kr.leader, kr.assignees, '2026-01-01', '2026-12-31',
    kr.bobot, 'Kuantitas', kr.target, kr.result, kr.monitoring, now);
});

// Objective 2: Membangun Kekuatan Finansial Perusahaan
const obj2Id = 'obj_yearly_' + Date.now() + '_2';
db.prepare(`
  INSERT INTO okr_yearly_objectives (id, name, description, period_id, created_at)
  VALUES (?, ?, ?, ?, ?)
`).run(obj2Id, 'Membangun Kekuatan Finansial Perusahaan', null, periodId, now + 1);

const krs2 = [
  { name: 'Mencetak Net Profit Margin 10%', leader: 'LENANG', assignees: 'LENANG, BIMA, SUGIH', bobot: 3, target: 10, result: 0, monitoring: 'PROBLEM' },
  { name: 'Mencetak Laba Bersih 1 Miliar', leader: 'LENANG', assignees: 'LENANG, BIMA, SUGIH', bobot: 5, target: 1000, result: 0, monitoring: 'PROBLEM' },
  { name: 'Menjaga Kas Akhir Tahun 1,3 Miliar', leader: 'LENANG', assignees: 'LENANG, BIMA, SUGIH', bobot: 5, target: 1300, result: 0, monitoring: 'KICK OFF' },
  { name: 'Mencetak Revenue Sem-1 4,5 M', leader: 'LENANG', assignees: 'RIRIN, FITRIA, AQIB', bobot: 4, target: 4500, result: 2407, monitoring: 'PROBLEM' }
];

krs2.forEach((kr, i) => {
  const krId = `kr_yearly_${Date.now() + 100}_${i}`;
  db.prepare(`
    INSERT INTO okr_yearly_key_results (
      id, objective_id, name, leader, assignees, start_date, due_date,
      bobot, tipe_okr, qty_target, qty_result, monitoring, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(krId, obj2Id, kr.name, kr.leader, kr.assignees, '2026-01-01', '2026-12-31',
    kr.bobot, 'Kuantitas', kr.target, kr.result, kr.monitoring, now + 1);
});

// Objective 3: Membangun Komunitas Digital 300.000 User
const obj3Id = 'obj_yearly_' + Date.now() + '_3';
db.prepare(`
  INSERT INTO okr_yearly_objectives (id, name, description, period_id, created_at)
  VALUES (?, ?, ?, ?, ?)
`).run(obj3Id, 'Membangun Komunitas Digital 300.000 User', null, periodId, now + 2);

const krs3 = [
  { name: 'Menambah Followers Medsos 50K', leader: 'LENANG', assignees: 'AQIB', bobot: 3, target: 50, result: 0, monitoring: 'KICK OFF' },
  { name: 'Mengakuisisi 3.000 Affiliator Aktif', leader: 'RIRIN', assignees: 'AQIB, RIRIN, FITRIA', bobot: 3, target: 3000, result: 0, monitoring: 'KICK OFF', due: '2026-07-31' },
  { name: 'Mengakuisisi 50K User Nyalanesia', leader: 'WILDAN', assignees: 'RIRIN, WILDAN, AQIB', bobot: 3, target: 50, result: 0, monitoring: 'KICK OFF' },
  { name: 'Mengakuisisi 50K User Nyalagames', leader: 'LENANG', assignees: 'WILDAN, RIRIN, AQIB', bobot: 3, target: 50, result: 0, monitoring: 'KICK OFF', start: '2026-06-01' }
];

krs3.forEach((kr, i) => {
  const krId = `kr_yearly_${Date.now() + 200}_${i}`;
  db.prepare(`
    INSERT INTO okr_yearly_key_results (
      id, objective_id, name, leader, assignees, start_date, due_date,
      bobot, tipe_okr, qty_target, qty_result, monitoring, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(krId, obj3Id, kr.name, kr.leader, kr.assignees, kr.start || '2026-01-01', kr.due || '2026-12-31',
    kr.bobot, 'Kuantitas', kr.target, kr.result, kr.monitoring, now + 2);
});

// Objective 4: Implementasi Inovasi Produk, Sistem, Teknologi
const obj4Id = 'obj_yearly_' + Date.now() + '_4';
db.prepare(`
  INSERT INTO okr_yearly_objectives (id, name, description, period_id, created_at)
  VALUES (?, ?, ?, ?, ?)
`).run(obj4Id, 'Implementasi Inovasi Produk, Sistem, Teknologi', null, periodId, now + 3);

const krs4 = [
  { name: 'Pengembangan Program Sekarya', leader: 'LENANG', assignees: 'WILDAN, RIRIN, AQIB', bobot: 2, target: 100, result: 0, monitoring: 'KICK OFF', due: '2026-06-30', tipe: '% Progres' },
  { name: 'Penyelenggaraan Olimpiade Nyalagames', leader: 'LENANG', assignees: 'WILDAN, RIRIN, AQIB', bobot: 2, target: 100, result: 0, monitoring: 'KICK OFF', due: '2026-05-31', tipe: '% Progres' },
  { name: 'Perilisan GSMB Versi Premium 100K', leader: 'BIMA', assignees: 'WILDAN, AQIB', bobot: 2, target: 100, result: 100, monitoring: 'KICK OFF', due: '2026-01-31', tipe: '% Progres' },
  { name: 'Perilisan Program Referral Secara Publik', leader: 'LENANG', assignees: 'RIRIN, FITRIA, WILDAN', bobot: 3, target: 100, result: 0, monitoring: 'KICK OFF', due: '2026-06-30', tipe: '% Progres' },
  { name: 'Aktivasi Sistem Cross Selling & Upselling', leader: 'LENANG', assignees: 'WILDAN, FITRIA', bobot: 3, target: 100, result: 0, monitoring: 'KICK OFF', due: '2026-04-30', tipe: '% Progres' },
  { name: 'Implementasi Program Pemasaran Nyalatour', leader: 'LENANG', assignees: 'RIRIN, AQIB', bobot: 3, target: 100, result: 0, monitoring: 'KICK OFF', due: '2026-06-30', tipe: '% Progres' },
  { name: 'Penawaran Paket Kolaborasi B2G dan B2B', leader: 'LENANG', assignees: 'RIRIN, AQIB', bobot: 3, target: 100, result: 0, monitoring: 'KICK OFF', due: '2026-06-30', tipe: '% Progres' },
  { name: 'Merilis Nyalanesia Web App versi 1.1', leader: 'BIMA', assignees: 'WILDAN, AQIB', bobot: 5, target: 100, result: 100, monitoring: 'KICK OFF', due: '2026-05-31', tipe: '% Progres' },
  { name: 'Migrasi 2 Divisi + Vendor Ke Dipsy', leader: 'BIMA', assignees: 'WILDAN, RENDY', bobot: 3, target: 100, result: 0, monitoring: 'KICK OFF', due: '2026-06-30', tipe: '% Progres' },
  { name: 'Develop Phase 2 Nyalanesia Web App', leader: 'BIMA', assignees: 'BIMA, WILDAN', bobot: 4, target: 100, result: 0, monitoring: 'KICK OFF', start: '2026-03-30', due: '2026-06-30', tipe: '% Progres' },
  { name: 'Develop Phase 3 Nyalanesia Web App', leader: 'BIMA', assignees: 'BIMA, WILDAN', bobot: 4, target: 100, result: 0, monitoring: 'KICK OFF', start: '2026-06-30', due: '2026-12-31', tipe: '% Progres' },
  { name: 'Develop Fitur Web Literasi versi 2.1', leader: 'BIMA', assignees: 'WILDAN', bobot: 1, target: 100, result: 0, monitoring: 'KICK OFF', due: '2026-05-31', tipe: '% Progres' },
  { name: 'Struktur + Jobdesk + Komben Lean', leader: 'BIMA', assignees: 'LENANG, BIMA', bobot: 1, target: 100, result: 0, monitoring: 'KICK OFF', due: '2026-05-31', tipe: '% Progres' },
  { name: 'Develop Fitur OKR & Kepegawaian di DIPSY', leader: 'BIMA', assignees: 'BIMA', bobot: 2, target: 100, result: 0, monitoring: 'KICK OFF', due: '2026-05-31', tipe: '% Progres' },
  { name: 'Program Individual Development Plan', leader: 'BIMA', assignees: 'BIMA', bobot: 1, target: 100, result: 0, monitoring: 'KICK OFF', due: '2026-05-31', tipe: '% Progres' }
];

krs4.forEach((kr, i) => {
  const krId = `kr_yearly_${Date.now() + 300}_${i}`;
  db.prepare(`
    INSERT INTO okr_yearly_key_results (
      id, objective_id, name, leader, assignees, start_date, due_date,
      bobot, tipe_okr, qty_target, qty_result, monitoring, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(krId, obj4Id, kr.name, kr.leader, kr.assignees, kr.start || '2026-01-05', kr.due || '2026-12-31',
    kr.bobot, kr.tipe || 'Kuantitas', kr.target, kr.result, kr.monitoring, now + 3);
});

// Objective 5: Jalankan Inisiatif Sosial, Ekonomi, Lingkungan
const obj5Id = 'obj_yearly_' + Date.now() + '_5';
db.prepare(`
  INSERT INTO okr_yearly_objectives (id, name, description, period_id, created_at)
  VALUES (?, ?, ?, ?, ?)
`).run(obj5Id, 'Jalankan Inisiatif Sosial, Ekonomi, Lingkungan', null, periodId, now + 4);

const krs5 = [
  { name: '[E] Program Kesejahteraan Finansial Tim', leader: 'LENANG', assignees: 'BIMA, LENANG', bobot: 2, target: 100, result: 75, monitoring: 'KICK OFF', due: '2026-03-31', tipe: '% Progres' },
  { name: '[S] Program Kesejahteraan Non-Finansial Tim', leader: 'LENANG', assignees: 'BIMA, LENANG', bobot: 2, target: 100, result: 50, monitoring: 'KICK OFF', due: '2026-03-31', tipe: '% Progres' },
  { name: '[E] Dana Pemberdayaan Guru Koordinator', leader: 'BIMA', assignees: 'LENANG', bobot: 2, target: 100, result: 100, monitoring: 'KICK OFF', due: '2026-03-31', tipe: '% Progres' },
  { name: '[E] Dana Pemberdayaan Penggerak Literasi', leader: 'BIMA', assignees: 'LENANG', bobot: 2, target: 100, result: 0, monitoring: 'KICK OFF', due: '2026-03-31', tipe: '% Progres' },
  { name: '[S] Pelatihan Gratis Guru Koordinator', leader: 'BIMA', assignees: 'BIMA, WILDAN', bobot: 1, target: 100, result: 0, monitoring: 'KICK OFF', start: '2026-10-01', tipe: '% Progres' },
  { name: '[S] Pelatihan Gratis Penggerak Literasi', leader: 'LENANG', assignees: 'RIRIN, LENANG', bobot: 1, target: 100, result: 0, monitoring: 'KICK OFF', due: '2026-03-31', tipe: '% Progres' },
  { name: '[E] Hadiah Uang Tunai Siswa+Guru Juara', leader: 'BIMA', assignees: 'WILDAN', bobot: 2, target: 100, result: 0, monitoring: 'KICK OFF', due: '2026-06-30', tipe: '% Progres' },
  { name: '[S] Bootcamp Gratis Siswa+Guru Juara', leader: 'BIMA', assignees: 'WILDAN', bobot: 1, target: 100, result: 0, monitoring: 'KICK OFF', start: '2026-07-01', due: '2026-09-30', tipe: '% Progres' },
  { name: '[E] Penjualan Buku + Pembayaran Royalti', leader: 'BIMA', assignees: 'WILDAN', bobot: 1, target: 100, result: 0, monitoring: 'KICK OFF', tipe: '% Progres' },
  { name: '[S] Penerbitan Buku Gratis Calon Guru', leader: 'BIMA', assignees: 'BIMA, LENANG', bobot: 1, target: 100, result: 0, monitoring: 'KICK OFF', start: '2026-10-01', tipe: '% Progres' },
  { name: '[E] Pinjaman Tanpa Bunga Untuk Guru', leader: 'LENANG', assignees: 'LENANG, SUGIH', bobot: 1, target: 100, result: 0, monitoring: 'KICK OFF', start: '2026-10-01', tipe: '% Progres' },
  { name: '[L] Program Produk Tanpa Plastik', leader: 'BIMA', assignees: 'AQIB, RENDY', bobot: 1, target: 100, result: 0, monitoring: 'KICK OFF', due: '2026-03-31', tipe: '% Progres' },
  { name: '[S] Program Semangat Sejuta Buku', leader: 'BIMA', assignees: 'AQIB', bobot: 1, target: 100, result: 0, monitoring: 'KICK OFF', tipe: '% Progres' },
  { name: '[E] Lapangan Kerja Mitra Penerbitan', leader: 'BIMA', assignees: 'RENDY', bobot: 2, target: 100, result: 0, monitoring: 'KICK OFF', due: '2026-03-31', tipe: '% Progres' },
  { name: '[E] Lapangan Kerja Mitra Penjurian', leader: 'BIMA', assignees: 'WILDAN', bobot: 2, target: 100, result: 0, monitoring: 'KICK OFF', due: '2026-03-31', tipe: '% Progres' },
  { name: '[E] Lapangan Kerja Mitra Pengajar', leader: 'BIMA', assignees: 'WILDAN', bobot: 2, target: 100, result: 0, monitoring: 'KICK OFF', due: '2026-03-31', tipe: '% Progres' }
];

krs5.forEach((kr, i) => {
  const krId = `kr_yearly_${Date.now() + 400}_${i}`;
  db.prepare(`
    INSERT INTO okr_yearly_key_results (
      id, objective_id, name, leader, assignees, start_date, due_date,
      bobot, tipe_okr, qty_target, qty_result, monitoring, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(krId, obj5Id, kr.name, kr.leader, kr.assignees, kr.start || '2026-01-05', kr.due || '2026-12-31',
    kr.bobot, kr.tipe || 'Kuantitas', kr.target, kr.result, kr.monitoring, now + 4);
});

// Objective 6: Rerata Capaian Performa Karyawan 95%
const obj6Id = 'obj_yearly_' + Date.now() + '_6';
db.prepare(`
  INSERT INTO okr_yearly_objectives (id, name, description, period_id, created_at)
  VALUES (?, ?, ?, ?, ?)
`).run(obj6Id, 'Rerata Capaian Performa Karyawan 95%', null, periodId, now + 5);

const krs6 = [
  { name: 'Rerata Performa Tim Sales 95%', leader: 'LENANG', assignees: 'FITRIA', bobot: 2, target: 1, result: 0, monitoring: 'KICK OFF', tipe: '1 Atau 0' },
  { name: 'Rerata Performa Tim Marketing 95%', leader: 'LENANG', assignees: 'RIRIN', bobot: 2, target: 1, result: 0, monitoring: 'KICK OFF', tipe: '1 Atau 0' },
  { name: 'Rerata Performa Tim Creative 95%', leader: 'LENANG', assignees: 'AQIB', bobot: 2, target: 1, result: 0, monitoring: 'KICK OFF', tipe: '1 Atau 0' },
  { name: 'Rerata Performa Tim Product 95%', leader: 'BIMA', assignees: 'WILDAN', bobot: 2, target: 1, result: 0, monitoring: 'KICK OFF', tipe: '1 Atau 0' },
  { name: 'Rerata Performa Tim S. Chain 95%', leader: 'BIMA', assignees: 'RENDY', bobot: 2, target: 1, result: 0, monitoring: 'KICK OFF', tipe: '1 Atau 0' },
  { name: 'Rerata Performa Tim Intro 95%', leader: 'BIMA', assignees: 'SUGIH', bobot: 2, target: 1, result: 0, monitoring: 'KICK OFF', tipe: '1 Atau 0' }
];

krs6.forEach((kr, i) => {
  const krId = `kr_yearly_${Date.now() + 500}_${i}`;
  db.prepare(`
    INSERT INTO okr_yearly_key_results (
      id, objective_id, name, leader, assignees, start_date, due_date,
      bobot, tipe_okr, qty_target, qty_result, monitoring, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(krId, obj6Id, kr.name, kr.leader, kr.assignees, '2026-01-01', '2026-12-31',
    kr.bobot, kr.tipe, kr.target, kr.result, kr.monitoring, now + 5);
});

// Objective 7: Efektivitas dan Efisiensi Operasional
const obj7Id = 'obj_yearly_' + Date.now() + '_7';
db.prepare(`
  INSERT INTO okr_yearly_objectives (id, name, description, period_id, created_at)
  VALUES (?, ?, ?, ?, ?)
`).run(obj7Id, 'Efektivitas dan Efisiensi Operasional', null, periodId, now + 6);

const krs7 = [
  { name: 'Rerata Ketepatan Waktu Redaksi 98%', leader: 'BIMA', assignees: 'RENDY', bobot: 2, target: 1, result: 0, monitoring: 'KICK OFF', tipe: '1 Atau 0' },
  { name: 'Rerata Ketepatan Waktu Produksi 98%', leader: 'BIMA', assignees: 'RENDY', bobot: 2, target: 1, result: 0, monitoring: 'KICK OFF', tipe: '1 Atau 0' },
  { name: 'Rerata Ketepatan Waktu Distribusi 99%', leader: 'BIMA', assignees: 'RENDY', bobot: 2, target: 1, result: 0, monitoring: 'KICK OFF', tipe: '1 Atau 0' },
  { name: 'Rerata Kepuasan Pelanggan 4,5 Per 5', leader: 'BIMA', assignees: 'WILDAN, RENDY', bobot: 2, target: 1, result: 0, monitoring: 'KICK OFF', tipe: '1 Atau 0' },
  { name: 'Efisiensi Realisasi Beban Program 2026', leader: 'BIMA', assignees: 'RENDY, SUGIH', bobot: 2, target: 50, result: 0, monitoring: 'KICK OFF', tipe: '1 Atau 0' },
  { name: 'Menjaga Rasio Biaya Operasional Di 31%', leader: 'BIMA', assignees: 'SUGIH', bobot: 2, target: 4, result: 0, monitoring: 'KICK OFF', tipe: '1 Atau 0' }
];

krs7.forEach((kr, i) => {
  const krId = `kr_yearly_${Date.now() + 600}_${i}`;
  db.prepare(`
    INSERT INTO okr_yearly_key_results (
      id, objective_id, name, leader, assignees, start_date, due_date,
      bobot, tipe_okr, qty_target, qty_result, monitoring, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(krId, obj7Id, kr.name, kr.leader, kr.assignees, '2026-01-01', '2026-12-31',
    kr.bobot, kr.tipe, kr.target, kr.result, kr.monitoring, now + 6);
});

console.log('Import completed successfully!');
console.log(`Created period: ${periodId}`);
console.log(`Created 7 objectives with their key results`);
