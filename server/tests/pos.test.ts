import fs from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { resetDbForTests } from '../src/db/database.js';
import { createApp } from '../src/app.js';
import { importLegacyBackup } from '../src/services/backupService.js';
import { encodeCostCipher } from '../src/services/cipherService.js';

const BACKUP_PATH = path.resolve(process.cwd(), '..', 'camera-pos-backup-2026-11-30.json');

describe('POS & Inventory OS — Core Engine & Real Backup Integrity', () => {
  let app: ReturnType<typeof createApp>;
  let authCookie: string[] = [];

  beforeAll(async () => {
    const db = resetDbForTests(':memory:');
    const raw = JSON.parse(fs.readFileSync(BACKUP_PATH, 'utf-8'));
    const summary = importLegacyBackup(db, raw);

    expect(summary.products).toBe(1495);
    expect(summary.productSerials).toBe(944);
    expect(summary.sales).toBe(167);
    expect(summary.brands).toBe(75);
    expect(summary.categories).toBe(197);
    expect(summary.suppliersActive).toBe(2);
    expect(summary.suppliersArchived).toBe(3);

    app = createApp();

    // Verify Admin login using real imported admin password
    const adminRaw = raw.camera_pos_users.find((u: any) => u.id === 'user-admin');
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ identifier: adminRaw.email, password: adminRaw.password });
    expect(loginRes.status).toBe(200);
    authCookie = loginRes.headers['set-cookie'] as unknown as string[];
  });

  it('encodes Secret Costing Cipher accurately (18200 -> DMJYY, 14750 -> DSKTY)', () => {
    expect(encodeCostCipher(18200)).toBe('DMJYY');
    expect(encodeCostCipher(14750)).toBe('DSKTY');
    expect(encodeCostCipher(4400)).toBe('SSYY');
  });

  it('supports manual serialized product creation, duplicate detection, and scanner gun lookup', async () => {
    const createRes = await request(app)
      .post('/api/products')
      .set('Cookie', authCookie)
      .send({
        name: 'Test NVR 8CH Serialized',
        brand: 'Hikvision',
        category: 'NVR',
        costPrice: 15000,
        price: 19500,
        unitBarcodes: ['TEST-SN-001', 'TEST-SN-002'],
        haveWarranty: true,
        warrantyPeriodType: 'year',
        warrantyPeriodValue: 1,
      });
    expect(createRes.status).toBe(201);
    expect(createRes.body.stock).toBe(2);
    expect(createRes.body.unitBarcodes).toEqual(['TEST-SN-001', 'TEST-SN-002']);

    // Duplicate serial rejected with 409
    const dupRes = await request(app)
      .post('/api/products')
      .set('Cookie', authCookie)
      .send({
        name: 'Duplicate Serial Attempt',
        brand: 'Hikvision',
        category: 'NVR',
        costPrice: 15000,
        price: 19500,
        unitBarcodes: ['TEST-SN-001'],
      });
    expect(dupRes.status).toBe(409);

    // Barcode scanner gun lookup by unit serial
    const lookupRes = await request(app)
      .get('/api/products/lookup/TEST-SN-002')
      .set('Cookie', authCookie);
    expect(lookupRes.status).toBe(200);
    expect(lookupRes.body.matchType).toBe('serial');
    expect(lookupRes.body.matchedSerial).toBe('TEST-SN-002');
  });

  it('executes atomic Split Payment checkout, updates stock/serials/bank, and restores on Sale Return', async () => {
    const lookup = await request(app).get('/api/products/lookup/TEST-SN-001').set('Cookie', authCookie);
    const prod = lookup.body.product;
    const banksRes = await request(app).get('/api/accounts/banks').set('Cookie', authCookie);
    const bankAcc = banksRes.body.accounts[0];
    const bankBefore = bankAcc.currentBalance;

    // Split mismatch must fail
    const badSplit = await request(app)
      .post('/api/sales')
      .set('Cookie', authCookie)
      .send({
        customerName: 'Test Buyer',
        paymentMethod: 'Split',
        splitPayments: [
          { method: 'Cash', amount: 10000 },
          { method: 'Online', amount: 5000 },
        ],
        items: [{ productId: prod.id, productName: prod.name, quantity: 1, sellingPrice: 19500, selectedBarcodes: ['TEST-SN-001'] }],
      });
    expect(badSplit.status).toBe(400);

    // Exact match split checkout succeeds
    const saleRes = await request(app)
      .post('/api/sales')
      .set('Cookie', authCookie)
      .send({
        customerName: 'Test Buyer',
        paymentMethod: 'Split',
        bankAccountId: bankAcc.id,
        splitPayments: [
          { method: 'Cash', amount: 10000 },
          { method: 'Online', amount: 9500 },
        ],
        items: [{ productId: prod.id, productName: prod.name, quantity: 1, sellingPrice: 19500, selectedBarcodes: ['TEST-SN-001'] }],
      });
    expect(saleRes.status).toBe(201);
    expect(saleRes.body.invoiceNumber).toBe('INV-000168');

    // Stock decremented to 1 and TEST-SN-001 no longer IN_STOCK
    const afterLookup = await request(app).get('/api/products/lookup/TEST-SN-001').set('Cookie', authCookie);
    expect(afterLookup.status).toBe(404);
    const afterBanks = await request(app).get('/api/accounts/banks').set('Cookie', authCookie);
    const updatedAcc = afterBanks.body.accounts.find((a: any) => a.id === bankAcc.id);
    expect(updatedAcc.currentBalance).toBe(bankBefore + 9500);

    // Process Sale Return -> restores TEST-SN-001 back to IN_STOCK
    const retRes = await request(app)
      .post(`/api/sales/${saleRes.body.id}/return`)
      .set('Cookie', authCookie)
      .send({
        refundMethod: 'Cash',
        reason: 'Unit returned in test',
        items: [{ productId: prod.id, productName: prod.name, quantity: 1, selectedBarcodes: ['TEST-SN-001'] }],
      });
    expect(retRes.status).toBe(201);

    const restoredLookup = await request(app).get('/api/products/lookup/TEST-SN-001').set('Cookie', authCookie);
    expect(restoredLookup.status).toBe(200);
    expect(restoredLookup.body.product.stock).toBe(2);
  });

  it('computes accurate Dashboard, Accounts Overview, and P&L telemetry', async () => {
    const dash = await request(app).get('/api/reports/dashboard').set('Cookie', authCookie);
    expect(dash.status).toBe(200);
    expect(dash.body.kpis.grossRevenue).toBeGreaterThan(1500000);

    const pnl = await request(app).get('/api/accounts/pnl').set('Cookie', authCookie);
    expect(pnl.status).toBe(200);
    expect(pnl.body.kpis.netSales).toBeGreaterThan(0);
    expect(pnl.body.productProfit.length).toBeGreaterThan(0);
  });
});
