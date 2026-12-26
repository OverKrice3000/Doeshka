/** Запускается из deploy.sh: node dist/backup.js */
import { backupDatabase } from './db/backup';

const dataDir = process.env.DATA_DIR ?? './data';
const file = await backupDatabase(dataDir, new Date());
console.log(file ? `Бэкап: ${file}` : 'Базы ещё нет, бэкап не нужен');
