import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { env } from './config/env.js';
import authRoutes from './routes/auth.routes.js';
import superadminRoutes from './routes/superadmin.routes.js';
import clientsRoutes from './routes/clients.routes.js';
import membershipsRoutes from './routes/memberships.routes.js';
import paymentsRoutes from './routes/payments.routes.js';
import dashboardRoutes from './routes/dashboard.routes.js';
import ownerRoutes from './routes/owner.routes.js';
import clientPortalRoutes from './routes/clientPortal.routes.js';
import notificationsRoutes from './routes/notifications.routes.js';

export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: env.frontendUrl,
      credentials: true
    })
  );
  app.use(express.json({ limit: '1mb' }));

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Demasiados intentos de inicio de sesión. Intenta en 15 minutos.' }
  });

  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', service: 'TITAN SPORT API', timezone: env.timezone });
  });

  app.use('/api/auth', authLimiter, authRoutes);
  app.use('/api/superadmin', superadminRoutes);
  app.use('/api/clients', clientsRoutes);
  app.use('/api/memberships', membershipsRoutes);
  app.use('/api/payments', paymentsRoutes);
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/owner', ownerRoutes);
  app.use('/api/client-portal', clientPortalRoutes);
  app.use('/api/notifications', notificationsRoutes);

  app.use((err, req, res, _next) => {
    console.error(err);
    const status = err.status || 500;
    res.status(status).json({ error: err.message || 'Error interno del servidor.' });
  });

  return app;
}
