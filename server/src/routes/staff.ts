import crypto from 'node:crypto';
import { Router } from 'express';
import { getDb, withTransaction } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';

export const staffRouter = Router();

// 1. Staff Directory
staffRouter.get('/', requireAuth, (_req, res) => {
  const db = getDb();
  const items = db.prepare('SELECT * FROM staff ORDER BY name COLLATE NOCASE ASC').all() as any[];
  const mapped = items.map((s) => ({
    id: s.id,
    name: s.name,
    phone: s.phone,
    email: s.email,
    position: s.position,
    role: s.role,
    baseSalary: Number(s.base_salary || 0),
    dailyRate: Math.round(Number(s.base_salary || 0) / 30),
    joiningDate: s.joining_date,
    status: s.status,
    cnic: s.cnic,
    address: s.address,
    emergencyContact: s.emergency_contact,
    bankAccount: s.bank_account,
    notes: s.notes,
  }));

  const active = mapped.filter((s) => s.status === 'Active');
  const kpis = {
    totalStaff: mapped.length,
    activeOnDuty: active.length,
    onLeave: mapped.filter((s) => s.status === 'On Leave').length,
    monthlyBasePayroll: active.reduce((a, s) => a + s.baseSalary, 0),
  };

  res.json({ items: mapped, kpis });
});

staffRouter.post('/', requireAuth, (req, res) => {
  const b = req.body || {};
  if (!b.name?.trim()) {
    res.status(400).json({ error: 'Staff name is required' });
    return;
  }
  const db = getDb();
  const id = `staff-${Date.now()}`;
  const today = new Date().toISOString().slice(0, 10);
  db.prepare(`
    INSERT INTO staff (
      id, name, phone, email, position, role, base_salary, joining_date, status, cnic, address, notes, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    b.name.trim(),
    String(b.phone || ''),
    String(b.email || ''),
    String(b.position || ''),
    String(b.role || 'Sales'),
    Number(b.baseSalary || 0),
    String(b.joiningDate || today),
    String(b.status || 'Active'),
    String(b.cnic || ''),
    String(b.address || ''),
    String(b.notes || ''),
    today
  );
  res.status(201).json({ id });
});

staffRouter.put('/:id', requireAuth, (req, res) => {
  const db = getDb();
  const cur = db.prepare('SELECT * FROM staff WHERE id = ?').get(String(req.params.id)) as any;
  if (!cur) {
    res.status(404).json({ error: 'Staff member not found' });
    return;
  }
  const b = req.body || {};
  db.prepare(`
    UPDATE staff SET name = ?, phone = ?, email = ?, position = ?, role = ?, base_salary = ?,
      joining_date = ?, status = ?, cnic = ?, address = ?, notes = ?
    WHERE id = ?
  `).run(
    b.name ?? cur.name,
    b.phone ?? cur.phone,
    b.email ?? cur.email,
    b.position ?? cur.position,
    b.role ?? cur.role,
    b.baseSalary !== undefined ? Number(b.baseSalary) : cur.base_salary,
    b.joiningDate ?? cur.joining_date,
    b.status ?? cur.status,
    b.cnic ?? cur.cnic,
    b.address ?? cur.address,
    b.notes ?? cur.notes,
    cur.id
  );
  res.json({ ok: true });
});

staffRouter.delete('/:id', requireAuth, (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM staff WHERE id = ?').run(String(req.params.id));
  res.json({ ok: true });
});

// 2. Staff Attendance
staffRouter.get('/attendance', requireAuth, (req, res) => {
  const db = getDb();
  const date = String(req.query.date || new Date().toISOString().slice(0, 10));
  const month = String(req.query.month || date.slice(0, 7));

  const staffList = db.prepare(`SELECT id, name, position, role, base_salary, status FROM staff WHERE status != 'Inactive' ORDER BY name ASC`).all() as any[];
  const dayRecords = db.prepare(`SELECT * FROM staff_attendance WHERE date = ?`).all(date) as any[];
  const monthSummary = db
    .prepare(
      `SELECT staff_id,
              SUM(CASE WHEN status = 'Present' THEN 1 ELSE 0 END) as presentDays,
              SUM(CASE WHEN status IN ('Absent', 'Off') THEN 1 ELSE 0 END) as absentDays,
              SUM(CASE WHEN status = 'Half Day' THEN 1 ELSE 0 END) as halfDays,
              SUM(CASE WHEN status = 'Leave' THEN 1 ELSE 0 END) as leaveDays
       FROM staff_attendance
       WHERE date LIKE ?
       GROUP BY staff_id`
    )
    .all(`${month}%`) as any[];

  const dayMap = new Map(dayRecords.map((r) => [r.staff_id, r]));
  const monthMap = new Map(monthSummary.map((r) => [r.staff_id, r]));

  res.json({
    date,
    month,
    rows: staffList.map((s) => ({
      staffId: s.id,
      name: s.name,
      position: s.position,
      department: s.role,
      dailyRate: Math.round(Number(s.base_salary || 0) / 30),
      todayStatus: dayMap.get(s.id)?.status || 'Present',
      todayNotes: dayMap.get(s.id)?.notes || '',
      monthStats: monthMap.get(s.id) || { presentDays: 0, absentDays: 0, halfDays: 0, leaveDays: 0 },
    })),
  });
});

staffRouter.post('/attendance', requireAuth, (req, res) => {
  const { date, entries } = req.body || {};
  const targetDate = String(date || new Date().toISOString().slice(0, 10));
  const list: any[] = Array.isArray(entries) ? entries : [];
  const db = getDb();

  withTransaction(db, () => {
    const upsert = db.prepare(`
      INSERT INTO staff_attendance (id, staff_id, date, status, notes)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(staff_id, date) DO UPDATE SET status = excluded.status, notes = excluded.notes
    `);
    for (const e of list) {
      upsert.run(`att-${crypto.randomUUID().slice(0, 8)}`, e.staffId, targetDate, String(e.status || 'Present'), String(e.notes || ''));
    }
  });

  res.json({ ok: true, count: list.length });
});

// 3. Advance Cash & Loans
staffRouter.get('/advances', requireAuth, (_req, res) => {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM staff_advances ORDER BY date DESC, rowid DESC').all();
  res.json(rows);
});

staffRouter.post('/advances', requireAuth, (req, res) => {
  const b = req.body || {};
  const amount = Number(b.amount || 0);
  if (!b.staffId || amount <= 0) {
    res.status(400).json({ error: 'Staff member and positive advance amount are required' });
    return;
  }
  const db = getDb();
  const member = db.prepare('SELECT id, name FROM staff WHERE id = ?').get(b.staffId) as any;
  if (!member) {
    res.status(404).json({ error: 'Staff member not found' });
    return;
  }
  const id = `adv-${Date.now()}`;
  const date = String(b.date || new Date().toISOString().slice(0, 10));
  const monthToDeduct = String(b.monthToDeduct || date.slice(0, 7));

  db.prepare(`
    INSERT INTO staff_advances (id, staff_id, staff_name, amount, date, reason, status, month_to_deduct, payment_method)
    VALUES (?, ?, ?, ?, ?, ?, 'Pending', ?, ?)
  `).run(id, member.id, member.name, amount, date, String(b.reason || 'Staff Advance'), monthToDeduct, String(b.paymentMethod || 'Cash'));

  res.status(201).json({ id, staffName: member.name, amount, monthToDeduct });
});

// 4. Monthly Payroll Sheet & Salary Slips
staffRouter.get('/payroll', requireAuth, (req, res) => {
  const db = getDb();
  const month = String(req.query.month || new Date().toISOString().slice(0, 7));
  const slips = db.prepare('SELECT * FROM staff_salaries WHERE month_key = ? ORDER BY staff_name ASC').all(month) as any[];
  const advances = db.prepare('SELECT * FROM staff_advances ORDER BY date DESC').all();

  const kpis = {
    payrollDue: slips.reduce((a, s) => a + Number(s.net_payable || 0), 0),
    slipsCount: slips.length,
    disbursedPaid: slips.reduce((a, s) => a + Number(s.paid_amount || 0), 0),
    pendingBalance: slips.reduce((a, s) => a + Math.max(0, Number(s.net_payable || 0) - Number(s.paid_amount || 0)), 0),
    attendanceCuts: slips.reduce((a, s) => a + Number(s.attendance_cuts || 0), 0),
    advanceCuts: slips.reduce((a, s) => a + Number(s.advance_cuts || 0), 0),
  };

  res.json({ month, slips, advances, kpis });
});

staffRouter.post('/payroll/generate', requireAuth, (req, res) => {
  const month = String(req.body?.month || new Date().toISOString().slice(0, 7));
  const db = getDb();

  const count = withTransaction(db, () => {
    const activeStaff = db.prepare(`SELECT * FROM staff WHERE status = 'Active'`).all() as any[];
    let generated = 0;

    for (const s of activeStaff) {
      const existing = db.prepare('SELECT id, status FROM staff_salaries WHERE staff_id = ? AND month_key = ?').get(s.id, month) as any;
      if (existing && existing.status === 'Paid') continue;

      const daily = Number(s.base_salary || 0) / 30;
      const att = db
        .prepare(
          `SELECT SUM(CASE WHEN status IN ('Absent', 'Off') THEN 1 ELSE 0 END) as absents,
                  SUM(CASE WHEN status = 'Half Day' THEN 1 ELSE 0 END) as halves
           FROM staff_attendance WHERE staff_id = ? AND date LIKE ?`
        )
        .get(s.id, `${month}%`) as any;
      const attendanceCuts = Math.round(((att?.absents || 0) + (att?.halves || 0) * 0.5) * daily);

      const adv = db
        .prepare(
          `SELECT COALESCE(SUM(amount), 0) as total FROM staff_advances WHERE staff_id = ? AND status = 'Pending' AND month_to_deduct = ?`
        )
        .get(s.id, month) as any;
      const advanceCuts = Number(adv?.total || 0);
      const base = Number(s.base_salary || 0);
      const net = Math.max(0, base - attendanceCuts - advanceCuts);

      if (existing) {
        db.prepare(
          `UPDATE staff_salaries SET base_salary = ?, attendance_cuts = ?, advance_cuts = ?, net_payable = ? WHERE id = ?`
        ).run(base, attendanceCuts, advanceCuts, net, existing.id);
      } else {
        const slipNo = `SAL-${month}-${String(generated + 1).padStart(3, '0')}-${crypto.randomUUID().slice(0, 3).toUpperCase()}`;
        db.prepare(`
          INSERT INTO staff_salaries (
            id, slip_number, staff_id, staff_name, position, month_key, base_salary,
            attendance_cuts, advance_cuts, bonus, net_payable, paid_amount, status
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 0, 'Draft')
        `).run(`sal-${Date.now()}-${generated}`, slipNo, s.id, s.name, s.position || s.role, month, base, attendanceCuts, advanceCuts, net);
      }
      generated++;
    }
    return generated;
  });

  res.status(201).json({ ok: true, month, generated: count });
});

staffRouter.post('/payroll/:slipId/pay', requireAuth, (req, res) => {
  const db = getDb();
  const slip = db.prepare('SELECT * FROM staff_salaries WHERE id = ?').get(String(req.params.slipId)) as any;
  if (!slip) {
    res.status(404).json({ error: 'Salary slip not found' });
    return;
  }
  const amount = Number(req.body?.amount ?? slip.net_payable);
  const method = String(req.body?.paymentMethod || 'Cash');
  const bankAccountId = req.body?.bankAccountId || null;

  withTransaction(db, () => {
    const nextPaid = Math.min(Number(slip.net_payable), Number(slip.paid_amount || 0) + amount);
    const nextStatus = nextPaid >= Number(slip.net_payable) ? 'Paid' : 'Partial';
    db.prepare(
      `UPDATE staff_salaries SET paid_amount = ?, status = ?, payment_method = ?, bank_account_id = ?, paid_at = datetime('now') WHERE id = ?`
    ).run(nextPaid, nextStatus, method, bankAccountId, slip.id);

    if (nextStatus === 'Paid') {
      db.prepare(`UPDATE staff_advances SET status = 'Deducted' WHERE staff_id = ? AND month_to_deduct = ? AND status = 'Pending'`).run(
        slip.staff_id,
        slip.month_key
      );
    }
    if (method === 'Online' && bankAccountId) {
      db.prepare('UPDATE bank_accounts SET current_balance = current_balance - ? WHERE id = ?').run(amount, bankAccountId);
    }
  });

  res.json({ ok: true });
});
