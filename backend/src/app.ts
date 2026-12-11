import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import compression from 'compression';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { config } from './config.js';
import { errorHandler } from './errors.js';
import { authRouter } from './routes/auth.js';
import { bookingsRouter } from './routes/bookings.js';
import { menuRouter } from './routes/menu.js';
import { publicRouter } from './routes/public.js';
import { historyRouter, reportsRouter, settingsRouter } from './routes/reports.js';
import { roomsRouter } from './routes/rooms.js';
import { usersRouter } from './routes/users.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', config.trustProxy);
  app.disable('x-powered-by');
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          'font-src': ["'self'", 'https://fonts.gstatic.com'],
          'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          'connect-src': ["'self'"],
          'img-src': ["'self'", 'data:'],
        },
      },
      // Mahalliy tarmoqda http orqali ishlaganda brauzer https'ga majburlamasin
      strictTransportSecurity: config.trustProxy ? undefined : false,
    }),
  );
  if (config.corsOrigin) app.use(cors({ origin: config.corsOrigin }));
  app.use(compression());
  app.use(express.json({ limit: '200kb' }));

  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  app.use('/api/auth', authRouter);
  app.use('/api/users', usersRouter);
  app.use('/api/rooms', roomsRouter);
  app.use('/api/menu', menuRouter);
  app.use('/api/bookings', bookingsRouter);
  app.use('/api/reports', reportsRouter);
  app.use('/api/history', historyRouter);
  app.use('/api/settings', settingsRouter);
  app.use('/api/public', publicRouter);

  // Frontend (React) yig'ilgan bo'lsa — shu serverning o'zidan beriladi
  const web = process.env.FRONTEND_DIST ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../frontend/dist');
  if (fs.existsSync(path.join(web, 'index.html'))) {
    // Vite fayl nomlarida hash bor — /assets uzoq keshlanadi, index.html esa har safar yangi
    app.use('/assets', express.static(path.join(web, 'assets'), { immutable: true, maxAge: '1y' }));
    app.use(express.static(web, { index: false, maxAge: 0 }));
    app.get(/^\/(?!api\/|socket\.io\/).*/, (_req, res) => res.sendFile(path.join(web, 'index.html')));
  }

  app.use((_req, res) => res.status(404).json({ error: 'Bunday manzil yo‘q' }));
  app.use(errorHandler);
  return app;
}
