import { createApp } from './app.js';
import { env } from './config/env.js';
import { startExpirationCron } from './jobs/expirationJob.js';

if (!env.jwt.secret || env.jwt.secret.length < 16) {
  console.warn('ADVERTENCIA: JWT_SECRET no está configurado o es muy corto. Configúralo en .env antes de producción.');
}

const app = createApp();
startExpirationCron();

app.listen(env.port, () => {
  console.log(`TITAN SPORT API corriendo en http://localhost:${env.port} (${env.timezone})`);
});
