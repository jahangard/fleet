export type ConnectionMode =
  | 'not_configured'
  | 'live_direct'
  | 'live_gateway'
  | 'imported_snapshot'
  | 'connectivity_error';

export type HistoryOutcomeState =
  | 'untested'
  | 'success_with_records'
  | 'success_empty'
  | 'invalid_request'
  | 'unavailable_interval'
  | 'provider_error'
  | 'connectivity_error';

export interface TelemetryValueSource<T> {
  value: T | null;
  rawValue: unknown;
  unit: string | null;
  verified: boolean;
  source: string;
  timestamp: string | null;
}

export interface ElectricalDiagnostics {
  externalVoltage: TelemetryValueSource<number>;
  internalBatteryVoltage: TelemetryValueSource<number>;
  trackerBatteryPct: TelemetryValueSource<number>;
  batteryCurrent: TelemetryValueSource<number>;
  gsmSignal: TelemetryValueSource<number>;
  gnssStatus: TelemetryValueSource<number>;
  pdop: TelemetryValueSource<number>;
  hdop: TelemetryValueSource<number>;
  sleepMode: TelemetryValueSource<number>;
  ignition: TelemetryValueSource<number>;
  movement: TelemetryValueSource<number>;
}

export interface SanitizedVehicleRecord {
  id: string;
  maskedImei: string;
  displayName: string;
  plateNumber: string | null;
  transitNumber: string | null;
  hardwareDevice: string | null;
  reportedModelUnverified: string | null;
  active: boolean | null;
  activeDt: string | null;
  subscriptionExpired: boolean | null;
  hasSim1: boolean;
  hasSim2: boolean;
  hasVin: boolean;
  driverName: string | null;
  engineHoursRaw: number | null;
  engineHoursNormalized: number | null;
  engineHoursUnitVerified: boolean;
  odometerRaw: number | null;
  odometerKmNormalized: number | null;
  odometerUnitVerified: boolean;
  io16Raw: number | null;
  io16KmNormalized: number | null;
  lat: number | null;
  lng: number | null;
  altitude: number | null;
  locValid: boolean;
  speedKmh: number | null;
  dtTracker: string | null;
  dtServer: string | null;
  freshnessSeconds: number | null;
  courseDegrees?: number | null;
  canInterpolate?: boolean;
  communicationInterrupted: boolean;
  electrical: ElectricalDiagnostics;
  unsupported: {
    fuelLevel: null;
    fuelConsumption: null;
    engineRpm: null;
    engineTemperature: null;
    coolantTemperature: null;
    ecuDiagnosticCodes: null;
    canbusFms: null;
  };
  rawParamsSummary: Record<string, string | number | boolean | null>;
  dataSourceLabel: string;
  isHistoricalSnapshot: boolean;
  serviceStatus: 'آماده‌به‌کار' | 'نیازمند بررسی فنی' | 'در تعمیرگاه' | 'خارج از سرویس';
}

export interface ProvisionalParameterEntry {
  key: string;
  candidateDefinition: string;
  category:
    | 'electrical'
    | 'gnss_gsm'
    | 'ignition_motion'
    | 'safety_event'
    | 'security_event'
    | 'odometer'
    | 'io_generic'
    | 'provider_unverified';
  verified: boolean;
  multiplierNote: string;
  multiplierVerified: boolean;
  cautionNote?: string;
  observedTrackerCount: number;
  observedSamples: string[];
  minValue: number | null;
  maxValue: number | null;
}

export interface ApiTestLogEntry {
  id: string;
  timestamp: string;
  command: string;
  source: 'windows_field_test' | 'backend_live' | 'gateway_live' | 'json_snapshot';
  httpStatus: number | null;
  durationMs: number | null;
  outcome:
    | 'success_with_records'
    | 'success_empty'
    | 'invalid_request'
    | 'unavailable_interval'
    | 'provider_error'
    | 'connectivity_error';
  recordCount: number;
  note: string;
}

export interface HardwareThresholdConfig {
  hardwareName: string;
  minExternalVoltageRaw: number;
  minInternalBatteryPct: number;
  minGsmSignal: number;
  maxPdopRaw: number;
  maxStaleMinutes: number;
}

export interface RadpooVerificationConfig {
  odometerUnit: 'unverified' | 'meters' | 'km';
  engineHoursUnit: 'unverified' | 'seconds' | 'hours';
  applyTeltonikaVoltageScale: boolean;
  applyTeltonikaPdopScale: boolean;
  applyIo16MeterScale: boolean;
  verifiedSafetyEventKeys: string[];
  verifiedSecurityEventKeys: string[];
  hardwareThresholds: HardwareThresholdConfig[];
}

export interface RadpooEventRecord {
  dedupKey: string;
  vehicleId: string;
  vehicleLabel: string;
  driverName: string | null;
  driverAssigned: boolean;
  category: 'safety' | 'security';
  eventType: string;
  rawKey: string;
  rawValue: string | number | boolean;
  statusLabel: string;
  timestamp: string | null;
  source: string;
  verifiedMapping: boolean;
}

export interface PreventiveScheduleRecord {
  id: string;
  vehicleId: string;
  vehicleLabel: string;
  scheduleType: 'calendar' | 'distance_km' | 'engine_hours';
  title: string;
  intervalValue: number;
  lastCompletedValue: number | null;
  dueDate: string | null;
  dueMetricValue: number | null;
  costToman: number | null;
  status: 'ثبت‌شده' | 'نزدیک سررسید' | 'سررسید گذشته' | 'تکمیل‌شده';
  notes: string;
  createdAt: string;
}

export interface SanitizedRadpooStatePayload {
  connectionMode: ConnectionMode;
  isHistoricalSnapshot: boolean;
  dataSourceLabel: string;
  lastSyncTime: string | null;
  lastError: string | null;
  fleetCount: number;
  validLocationCount: number;
  syncMetrics: {
    batchSize: number;
    recommendedBatchCount: number;
    theoreticalCycleRateRps: number;
    autoPollingEnabled: boolean;
    rateLimitsVerified: boolean;
    cacheHits: number;
    dedupedRequests: number;
  };
  vehicles: SanitizedVehicleRecord[];
  parameters: ProvisionalParameterEntry[];
  verificationConfig: RadpooVerificationConfig;
  apiTestLog: ApiTestLogEntry[];
  events: RadpooEventRecord[];
  maintenanceSchedules: PreventiveScheduleRecord[];
  historyStatus: {
    outcome: HistoryOutcomeState;
    recordCount: number;
    lastTestedAt: string | null;
    lastMessage: string | null;
    kpisEnabled: boolean;
  };
  unsupportedFeatures: Array<{
    key: string;
    label: string;
    reason: string;
  }>;
}
