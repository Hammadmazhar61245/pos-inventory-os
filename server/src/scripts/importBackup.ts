import fs from 'node:fs';
import path from 'node:path';
import { getDb } from '../db/database.js';
import { importLegacyBackup } from '../services/backupService.js';

const inputArg = process.argv[2] || path.resolve(process.cwd(), '..', 'camera-pos-backup-2026-11-30.json');
const resolved = path.resolve(inputArg);

if (!fs.existsSync(resolved)) {
  console.error(`Backup file not found: ${resolved}`);
  process.exit(1);
}

console.log(`Reading backup JSON: ${resolved}`);
const raw = JSON.parse(fs.readFileSync(resolved, 'utf-8'));
const db = getDb();
const summary = importLegacyBackup(db, raw);
console.log('Import complete:', JSON.stringify(summary, null, 2));
