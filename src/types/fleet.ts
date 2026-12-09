import type { SanitizedVehicleRecord } from './radpoo';

export type ScreenId =
  | 'executive'
  | 'telemetry'
  | 'live'
  | 'vehicle360'
  | 'reports'
  | 'radpoo';

export type ExecutiveSubView =
  | 'overview'
  | 'operational'
  | 'productivity'
  | 'contractors'
  | 'financial'
  | 'safety'
  | 'health';

export type LiveSubView = 'map' | 'sensors' | 'alarms' | 'wallboard' | 'zones' | 'history';

export type MapDimensionMode = '2d' | '2.5d' | '3d';
export type LiveTrackingScope = 'all' | 'follow';

export type VehicleStatus = 'moving' | 'stopped' | 'idling' | 'offline' | 'unknown';

export type AlertSeverity = 'critical' | 'high' | 'medium' | 'info';

export interface VehicleTelemetry {
  oilPressureBar: number | null;
  coolantTempC: number | null;
  transmissionOilTempC: number | null;
  alternatorVoltage: number | null;
  fuelRailPressureBar: number | null;
  fuelLevelLiters: number | null;
  fuelCapacityLiters: number | null;
  engineHours: number | null;
  odometerKm: number | null;
  todayDistanceKm: number | null;
  rpm: number | null;
  satellites: number | null;
  signalStrengthPct: number | null;
  batteryVoltage: number | null;
}

export interface TimelineSegment {
  category: 'moving' | 'stopped' | 'idling' | 'offline' | 'maintenance';
  widthPct: number;
  label: string;
  timeRange: string;
}

export type VehicleType = 'truck' | 'sedan';
export type LiveAlarmType = 'off_route' | 'road_stop_5m' | 'critical_sensor';

export interface Vehicle {
  id: string;
  code: string;
  vehicleType: VehicleType;
  model: string;
  plate: string;
  contractorId: string;
  contractorName: string;
  driverName: string;
  driverPhone: string;
  status: VehicleStatus;
  speedKmh: number;
  engineOn: boolean;
  technicalReadiness: 'آماده‌به‌کار' | 'نیازمند بررسی فنی' | 'در تعمیرگاه' | 'خارج از سرویس';
  currentZoneId: string;
  currentZoneName: string;
  lat: number | null;
  lng: number | null;
  mapX: number;
  mapY: number;
  headingDeg: number;
  lastUpdateTime: string;
  lastUpdateDateTime: string;
  trackerId: string;
  hasCriticalAlert: boolean;
  alertCount: number;
  roadStopMinutes?: number;
  offRouteMeters?: number;
  liveAlarmType?: LiveAlarmType | null;
  containersMovedToday: number | null;
  timeUtilizationPct: number | null;
  fuelConsumedTodayLiters: number | null;
  idleFuelTodayLiters: number | null;
  telemetry: VehicleTelemetry;
  timeline: TimelineSegment[];
  routePoints: Array<{ x: number; y: number }>;
  geoRoute: Array<[number, number]>;
  routeProgress?: number;
  lastRepair: {
    title: string;
    date: string;
    workshop: string;
    status: string;
  } | null;
  upcomingPm: Array<{
    title: string;
    dueInfo: string;
    urgent: boolean;
  }>;
  radpoo?: SanitizedVehicleRecord;
}

export interface ContractorGroup {
  id: string;
  name: string;
  totalCount: number;
  movingCount: number;
  compliancePct: number;
  statusNote?: string;
}

export interface FleetAlert {
  id: string;
  vehicleCode: string;
  contractorName: string;
  zoneName: string;
  title: string;
  description: string;
  severity: AlertSeverity;
  severityLabel: string;
  time: string;
  status: 'جدید' | 'مشاهده‌شده' | 'در حال پیگیری' | 'بررسی‌شده';
  unit: string;
  impact: string;
}

export interface TerminalZone {
  id: string;
  name: string;
  vehicleCount: number;
  avgWaitMinutes: number;
  congestionLevel: 'normal' | 'warning' | 'critical' | 'restricted';
  speedLimitKmh: number;
  x: number;
  y: number;
  width: number;
  height: number;
  geoBounds: [[number, number], [number, number]];
}

export interface DashboardFilters {
  timeRange: 'today' | '7d' | 'month';
  contractorId: string;
  fleetGroup: 'all' | 'terminal' | 'depot';
  zoneId: string;
  shift: 'day' | 'night' | 'all';
  comparePrev: boolean;
}

export interface MaintenanceRecord {
  id: string;
  vehicleCode: string;
  type: 'service' | 'breakdown';
  title: string;
  workshop: string;
  date: string;
  priority: 'عادی' | 'فوری' | 'بحرانی';
  notes: string;
  status: 'ثبت‌شده' | 'در حال انجام' | 'تکمیل‌شده';
}

export type MovementComplianceStatus =
  | 'عادی'
  | 'توقف جاده‌ای >۵د'
  | 'تخطی سرعت'
  | 'خروج از مسیر'
  | 'محدوده ممنوعه';

export interface VehicleMovementLog {
  id: string;
  vehicleId: string;
  vehicleCode: string;
  vehicleType: VehicleType;
  plate: string;
  model: string;
  driverName: string;
  contractorId: string;
  contractorName: string;
  date: string;
  daysAgo: 0 | 1 | 2 | 3 | 4 | 5 | 6;
  shift: 'day' | 'night';
  shiftLabel: string;
  originZoneId: string;
  originZoneName: string;
  destinationZoneId: string;
  destinationZoneName: string;
  entryTime: string;
  exitTime: string;
  durationMinutes: number;
  movingMinutes: number;
  stopMinutes: number;
  idleMinutes: number;
  distanceKm: number;
  avgSpeedKmh: number;
  maxSpeedKmh: number;
  containersMoved: number;
  fuelUsedLiters: number;
  complianceStatus: MovementComplianceStatus;
  isLiveActive?: boolean;
  notes: string;
}

