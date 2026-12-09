import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import { createHash, timingSafeEqual } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  addMaintenanceSchedule,
  importSnapshotPayload,
  probeStartupConnection,
  syncFleetFromProvider,
  updateMaintenanceScheduleStatus,
  updateVerificationAndAssignments,
  verifyHistoryMessages,
} from './server/radpooClient.ts';
import { radpooStore } from './server/radpooStore.ts';
import { listApiTraces, getApiTrace } from './server/radpooTrace.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const BIND_HOST = process.env.FLEET_BIND_HOST?.trim() || '127.0.0.1';
const ACCESS_USER = process.env.FLEET_ACCESS_USER;
const ACCESS_PASSWORD = process.env.FLEET_ACCESS_PASSWORD;

async function startServer() {
  const app = express();

  app.disable('x-powered-by');
  const loopback = ['127.0.0.1', '::1', 'localhost'].includes(BIND_HOST);
  if ((!loopback || ACCESS_USER || ACCESS_PASSWORD) && (!ACCESS_USER || !ACCESS_PASSWORD)) {
    throw new Error('FLEET_ACCESS_USER and FLEET_ACCESS_PASSWORD are required for external binding or configured authentication.');
  }
  if (ACCESS_USER && ACCESS_PASSWORD) {
    const digest = (s: string) => createHash('sha256').update(s).digest();
    const expected = digest(`${ACCESS_USER}:${ACCESS_PASSWORD}`);
    app.use((req, res, next) => {
      const header = req.headers.authorization || '';
      const supplied = header.startsWith('Basic ') ? Buffer.from(header.slice(6), 'base64').toString('utf8') : '';
      if (!timingSafeEqual(digest(supplied), expected)) {
        res.setHeader('WWW-Authenticate', 'Basic realm="Fleet"');
        res.status(401).send('Authentication required'); return;
      }
      next();
    });
  }
  app.use('/api', (_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
  app.use(express.json({ limit: '10mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      connectionMode: radpooStore.connectionMode,
      fleetCount: radpooStore.inventoryByImei.size,
      isHistoricalSnapshot: radpooStore.isHistoricalSnapshot,
    });
  });

  app.get('/api/radpoo/traces', (_req, res) => {
    res.json({ entries: listApiTraces(), retention: 100 });
  });

  app.get('/api/radpoo/traces/:id', (req, res) => {
    const trace = getApiTrace(req.params.id);
    if (!trace) { res.status(404).json({ message: 'درخواست در حافظه فعلی وجود ندارد.' }); return; }
    res.json(trace);
  });

  app.get('/api/radpoo/state', (_req, res) => {
    res.json(radpooStore.getSanitizedState());
  });

  app.post('/api/radpoo/sync', async (req, res) => {
    const body = (req.body || {}) as { vehicleIds?: unknown; forceRefresh?: unknown };
    const vehicleIds = Array.isArray(body.vehicleIds)
      ? body.vehicleIds.filter((v): v is string => typeof v === 'string').slice(0, 250)
      : undefined;
    const forceRefresh = Boolean(body.forceRefresh);

    const result = await syncFleetFromProvider({ vehicleIds, forceRefresh });
    res.status(result.ok ? 200 : 502).json({
      ...result,
      state: radpooStore.getSanitizedState(),
    });
  });

  app.post('/api/radpoo/snapshot', (req, res) => {
    const body = (req.body || {}) as {
      kind?: 'auto' | 'objects' | 'locations' | 'messages';
      data?: unknown;
      sourceLabel?: string;
    };

    if (!body || body.data === undefined) {
      res.status(400).json({ ok: false, message: 'فیلد data در بدنه درخواست الزامی است.' });
      return;
    }

    const result = importSnapshotPayload({
      kind: body.kind,
      data: body.data,
      sourceLabel: body.sourceLabel,
    });

    res.status(result.ok ? 200 : 400).json({
      ...result,
      state: radpooStore.getSanitizedState(),
    });
  });

  app.get('/api/radpoo/history/:vehicleId', (req, res) => {
    const history = radpooStore.getHistory(req.params.vehicleId);
    if (!history) { res.status(404).json({ message: 'خودرو یافت نشد.' }); return; }
    res.json(history);
  });

  app.post('/api/radpoo/history/verify', async (req, res) => {
    const body = (req.body || {}) as { vehicleId?: unknown; windowMinutes?: unknown };
    if (typeof body.vehicleId !== 'string' || !body.vehicleId.trim()) {
      res.status(400).json({ ok: false, message: 'شناسه vehicleId الزامی است.' });
      return;
    }
    const windowMinutes =
      typeof body.windowMinutes === 'number' && Number.isFinite(body.windowMinutes)
        ? body.windowMinutes
        : 60;
    const result = await verifyHistoryMessages(body.vehicleId.trim(), windowMinutes);
    res.json({
      ...result,
      state: radpooStore.getSanitizedState(),
    });
  });

  app.patch('/api/radpoo/config', (req, res) => {
    const body = req.body || {};
    updateVerificationAndAssignments(body);
    res.json({
      ok: true,
      state: radpooStore.getSanitizedState(),
    });
  });

  app.post('/api/radpoo/maintenance', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    if (
      typeof body.vehicleId !== 'string' ||
      typeof body.vehicleLabel !== 'string' ||
      typeof body.title !== 'string' ||
      !body.title.trim()
    ) {
      res.status(400).json({ ok: false, message: 'اطلاعات برنامه سرویس ناقص است.' });
      return;
    }
    const scheduleType =
      body.scheduleType === 'distance_km' || body.scheduleType === 'engine_hours'
        ? body.scheduleType
        : 'calendar';

    const record = addMaintenanceSchedule({
      vehicleId: body.vehicleId,
      vehicleLabel: body.vehicleLabel,
      scheduleType,
      title: body.title,
      intervalValue: Number(body.intervalValue) || 1,
      lastCompletedValue:
        typeof body.lastCompletedValue === 'number' ? body.lastCompletedValue : null,
      dueDate: typeof body.dueDate === 'string' && body.dueDate ? body.dueDate : null,
      dueMetricValue: typeof body.dueMetricValue === 'number' ? body.dueMetricValue : null,
      costToman: typeof body.costToman === 'number' ? body.costToman : null,
      notes: typeof body.notes === 'string' ? body.notes : '',
    });

    res.status(201).json({
      ok: true,
      record,
      state: radpooStore.getSanitizedState(),
    });
  });

  app.patch('/api/radpoo/maintenance/:id', (req, res) => {
    const id = req.params.id;
    const body = (req.body || {}) as {
      status?: 'ثبت‌شده' | 'نزدیک سررسید' | 'سررسید گذشته' | 'تکمیل‌شده';
      costToman?: number | null;
    };
    const allowedStatuses = ['ثبت‌شده', 'نزدیک سررسید', 'سررسید گذشته', 'تکمیل‌شده'];
    if (!body.status || !allowedStatuses.includes(body.status)) {
      res.status(400).json({ ok: false, message: 'وضعیت سرویس معتبر نیست.' });
      return;
    }

    const updated = updateMaintenanceScheduleStatus(id, body.status, body.costToman);
    if (!updated) {
      res.status(404).json({ ok: false, message: 'برنامه سرویس یافت نشد.' });
      return;
    }

    res.json({
      ok: true,
      record: updated,
      state: radpooStore.getSanitizedState(),
    });
  });

  // Dev Vite middleware vs Production static bundle
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build.');
      }
    });
  }

  app.listen(PORT, BIND_HOST, () => {
    console.log(`Server listening on ${BIND_HOST}:${PORT}`);
    // Non-blocking startup probe if RADPOO credentials or gateway are configured
    void probeStartupConnection();
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
