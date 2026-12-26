/** Run by deploy.sh: node dist/backup.js */
import { backupDatabase } from './db/backup';

const dataDir = process.env.DATA_DIR ?? './data';
const file = await backupDatabase(dataDir, new Date());
console.log(file ? `Backup: ${file}` : 'No database yet, nothing to back up');
