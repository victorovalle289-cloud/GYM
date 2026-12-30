import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import bcrypt from 'bcryptjs';
import { pool } from '../config/db.js';

async function setupSuperadmin() {
  const rl = readline.createInterface({ input, output });
  try {
    const fullName = process.env.SUPERADMIN_NAME || (await rl.question('Nombre completo del Superadmin: '));
    const email = process.env.SUPERADMIN_EMAIL || (await rl.question('Correo del Superadmin: '));
    const password = process.env.SUPERADMIN_PASSWORD || (await rl.question('Contraseña segura (mín. 10 caracteres): '));

    if (!fullName || !email || !password || password.length < 10) {
      throw new Error('Datos inválidos. La contraseña debe tener al menos 10 caracteres.');
    }

    const hash = await bcrypt.hash(password, 12);
    const [existing] = await pool.execute('SELECT id FROM users WHERE email = ?', [email.trim().toLowerCase()]);

    if (existing.length > 0) {
      await pool.execute(
        'UPDATE users SET full_name = ?, password_hash = ?, role = "superadmin", gym_id = NULL, is_active = 1 WHERE id = ?',
        [fullName.trim(), hash, existing[0].id]
      );
      console.log('Superadministrador actualizado de forma segura.');
    } else {
      await pool.execute(
        'INSERT INTO users (gym_id, role, full_name, email, password_hash, is_active) VALUES (NULL, "superadmin", ?, ?, ?, 1)',
        [fullName.trim(), email.trim().toLowerCase(), hash]
      );
      console.log('Superadministrador creado de forma segura.');
    }
  } finally {
    rl.close();
    await pool.end();
  }
}

setupSuperadmin().catch((err) => {
  console.error('Error configurando superadmin:', err.message);
  process.exit(1);
});
