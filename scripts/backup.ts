import path from 'node:path';
import { config } from '../server/config.ts';
import { Database } from '../server/db/database.ts';
import { Backups } from '../server/system/backups.ts';

const db = new Database(path.join(config.dataDir, 'leadforge.db'));
const { filename } = await new Backups(db, config.dataDir).create();
db.close();
console.log(`Backup created: ${path.join(config.dataDir, 'backups', filename)}`);
