import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { getDb } from './db/database.js';
import { authRouter } from './routes/auth.js';
import { settingsRouter } from './routes/settings.js';
import { productsRouter } from './routes/products.js';
import { inventoryRouter } from './routes/inventory.js';
import { salesRouter } from './routes/sales.js';
import { purchasingRouter } from './routes/purchasing.js';
import { accountsRouter } from './routes/accounts.js';
import { operationsRouter } from './routes/operations.js';
import { staffRouter } from './routes/staff.js';
import { reportsRouter } from './routes/reports.js';

export function createApp() {
  getDb();
  const app = express();

  app.use(
    cors({
      origin: true,
      credentials: true,
    })
  );
  app.use(cookieParser());
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, timestamp: new Date().toISOString() });
  });

  app.use('/api/auth', authRouter);
  app.use('/api/settings', settingsRouter);
  app.use('/api/products', productsRouter);
  app.use('/api/inventory', inventoryRouter);
  app.use('/api/sales', salesRouter);
  app.use('/api/purchasing', purchasingRouter);
  app.use('/api/accounts', accountsRouter);
  app.use('/api/operations', operationsRouter);
  app.use('/api/staff', staffRouter);
  app.use('/api/reports', reportsRouter);

  app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('[API Error]', err);
    res.status(err?.status || 500).json({ error: err?.message || 'Internal Server Error' });
  });

  return app;
}
