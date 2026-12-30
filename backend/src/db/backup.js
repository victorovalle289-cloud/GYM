import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { env } from '../config/env.js';

const execFileAsync = promisify(execFile);

async function backupDatabase() {
  const backupDir = path.resolve(process.cwd(), 'backups');
  await fs.mkdir(backupDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const outFile = path.join(backupDir, `titan_sport_${stamp}.sql`);

  const args = [
    `-h${env.db.host}`,
    `-P${env.db.port}`,
    `-u${env.db.user}`,
    ...(env.db.password ? [`-p${env.db.password}`] : []),
    '--single-transaction',
    '--routines',
    env.db.database
  ];

  const { stdout } = await execFileAsync('mysqldump', args, { maxBuffer: 50 * 1024 * 1024 });
  await fs.writeFile(outFile, stdout, 'utf8');
  console.log(`Copia de seguridad guardada en: ${outFile}`);
}

backupDatabase().catch((err) => {
  console.error('Error en copia de seguridad:', err.message);
  process.exit(1);
});
