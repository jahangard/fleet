import type {
  HardwareThresholdConfig,
  PreventiveScheduleRecord,
  RadpooVerificationConfig,
  SanitizedRadpooStatePayload,
  SanitizedVehicleRecord,
} from '../types/radpoo';

async function parseApiJson<T>(res: Response): Promise<T> {
  const data = await res.json();
  return data as T;
}

export async function fetchRadpooState(): Promise<SanitizedRadpooStatePayload> {
  const res = await fetch('/api/radpoo/state', { method: 'GET' });
  if (!res.ok) {
    throw new Error(`خطای دریافت وضعیت از سرور (${res.status})`);
  }
  return parseApiJson<SanitizedRadpooStatePayload>(res);
}

export async function triggerRadpooSync(options?: {
  vehicleIds?: string[];
  forceRefresh?: boolean;
}): Promise<{ ok: boolean; message: string; state: SanitizedRadpooStatePayload }> {
  const res = await fetch('/api/radpoo/sync', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(options ?? { forceRefresh: true }),
  });
  return parseApiJson(res);
}

export async function uploadRadpooSnapshot(input: {
  kind?: 'auto' | 'objects' | 'locations' | 'messages';
  data: unknown;
  sourceLabel?: string;
}): Promise<{
  ok: boolean;
  message: string;
  objectsImported?: number;
  locationsImported?: number;
  state: SanitizedRadpooStatePayload;
}> {
  const res = await fetch('/api/radpoo/snapshot', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  return parseApiJson(res);
}

export async function verifyRadpooHistory(
  vehicleId: string,
  windowMinutes = 60
): Promise<{
  ok: boolean;
  outcome: string;
  recordCount: number;
  message: string;
  state: SanitizedRadpooStatePayload;
}> {
  const res = await fetch('/api/radpoo/history/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ vehicleId, windowMinutes }),
  });
  return parseApiJson(res);
}

export async function patchRadpooConfig(payload: {
  verificationConfig?: Partial<RadpooVerificationConfig>;
  hardwareThreshold?: HardwareThresholdConfig;
  driverAssignment?: { vehicleId: string; driverName: string | null };
  serviceStatusUpdate?: {
    vehicleId: string;
    status: SanitizedVehicleRecord['serviceStatus'];
  };
}): Promise<{ ok: boolean; state: SanitizedRadpooStatePayload }> {
  const res = await fetch('/api/radpoo/config', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseApiJson(res);
}

export async function createMaintenanceSchedule(input: {
  vehicleId: string;
  vehicleLabel: string;
  scheduleType: PreventiveScheduleRecord['scheduleType'];
  title: string;
  intervalValue: number;
  lastCompletedValue: number | null;
  dueDate: string | null;
  dueMetricValue: number | null;
  costToman: number | null;
  notes?: string;
}): Promise<{
  ok: boolean;
  record?: PreventiveScheduleRecord;
  state: SanitizedRadpooStatePayload;
}> {
  const res = await fetch('/api/radpoo/maintenance', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  return parseApiJson(res);
}

export async function updateMaintenanceSchedule(
  id: string,
  status: PreventiveScheduleRecord['status'],
  costToman?: number | null
): Promise<{ ok: boolean; state: SanitizedRadpooStatePayload }> {
  const res = await fetch(`/api/radpoo/maintenance/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status, costToman }),
  });
  return parseApiJson(res);
}
