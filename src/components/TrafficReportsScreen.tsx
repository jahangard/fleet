import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownUp,
  CheckSquare,
  Columns3,
  Download,
  FileSpreadsheet,
  Filter,
  MapPin,
  Printer,
  RotateCcw,
  Search,
  Truck,
} from 'lucide-react';
import {
  exportRowsToCsv,
  formatPersianNumber,
  TERMINAL_ZONES,
  toPersianDigits,
} from '../data/fleetData';
import { buildMovementLogsWithLiveFleet } from '../data/trafficReportsData';
import {
  MovementComplianceStatus,
  ScreenId,
  Vehicle,
  VehicleMovementLog,
  VehicleType,
} from '../types/fleet';
import type { SanitizedRadpooStatePayload } from '../types/radpoo';
import { exportWorkbookToExcel } from '../utils/excelExport';

interface TrafficReportsScreenProps {
  vehicles: Vehicle[];
  initialContractorFilter?: string;
  onNavigate: (
    screen: ScreenId,
    options?: { vehicleId?: string; vehicleTab?: string; navId?: string }
  ) => void;
  onNotify: (msg: string) => void;
  radpooState?: SanitizedRadpooStatePayload | null;
}

type ReportTab = 'logs' | 'zones' | 'contractors';
type SortField =
  | 'date'
  | 'entryTime'
  | 'durationMinutes'
  | 'distanceKm'
  | 'stopMinutes'
  | 'avgSpeedKmh'
  | 'containersMoved';

interface ColumnDef {
  key: keyof VehicleMovementLog | 'vehicleTypeLabel';
  label: string;
  defaultVisible: boolean;
  align?: 'left' | 'right' | 'center';
  numeric?: boolean;
  getValue: (log: VehicleMovementLog) => string | number;
}

const REPORT_COLUMNS: ColumnDef[] = [
  {
    key: 'id',
    label: 'شناسه تردد',
    defaultVisible: false,
    getValue: (l) => l.id,
  },
  {
    key: 'date',
    label: 'تاریخ',
    defaultVisible: true,
    numeric: true,
    getValue: (l) => l.date,
  },
  {
    key: 'shiftLabel',
    label: 'شیفت',
    defaultVisible: false,
    getValue: (l) => l.shiftLabel,
  },
  {
    key: 'vehicleCode',
    label: 'کد خودرو',
    defaultVisible: true,
    getValue: (l) => l.vehicleCode,
  },
  {
    key: 'vehicleTypeLabel',
    label: 'نوع',
    defaultVisible: true,
    getValue: (l) => (l.vehicleType === 'sedan' ? 'سواری' : 'کشنده'),
  },
  {
    key: 'plate',
    label: 'پلاک',
    defaultVisible: false,
    getValue: (l) => l.plate,
  },
  {
    key: 'driverName',
    label: 'راننده',
    defaultVisible: true,
    getValue: (l) => l.driverName,
  },
  {
    key: 'contractorName',
    label: 'پیمانکار',
    defaultVisible: true,
    getValue: (l) => l.contractorName,
  },
  {
    key: 'originZoneName',
    label: 'محدوده مبدأ',
    defaultVisible: true,
    getValue: (l) => l.originZoneName,
  },
  {
    key: 'destinationZoneName',
    label: 'محدوده مقصد',
    defaultVisible: true,
    getValue: (l) => l.destinationZoneName,
  },
  {
    key: 'entryTime',
    label: 'ورود',
    defaultVisible: true,
    numeric: true,
    getValue: (l) => l.entryTime,
  },
  {
    key: 'exitTime',
    label: 'خروج',
    defaultVisible: true,
    numeric: true,
    getValue: (l) => l.exitTime,
  },
  {
    key: 'durationMinutes',
    label: 'مدت حضور (د)',
    defaultVisible: true,
    numeric: true,
    getValue: (l) => l.durationMinutes,
  },
  {
    key: 'movingMinutes',
    label: 'حرکت (د)',
    defaultVisible: false,
    numeric: true,
    getValue: (l) => l.movingMinutes,
  },
  {
    key: 'stopMinutes',
    label: 'توقف (د)',
    defaultVisible: true,
    numeric: true,
    getValue: (l) => l.stopMinutes,
  },
  {
    key: 'idleMinutes',
    label: 'درجا (د)',
    defaultVisible: false,
    numeric: true,
    getValue: (l) => l.idleMinutes,
  },
  {
    key: 'distanceKm',
    label: 'مسافت (km)',
    defaultVisible: true,
    numeric: true,
    getValue: (l) => l.distanceKm,
  },
  {
    key: 'avgSpeedKmh',
    label: 'میانگین سرعت',
    defaultVisible: true,
    numeric: true,
    getValue: (l) => l.avgSpeedKmh,
  },
  {
    key: 'maxSpeedKmh',
    label: 'حداکثر سرعت',
    defaultVisible: false,
    numeric: true,
    getValue: (l) => l.maxSpeedKmh,
  },
  {
    key: 'containersMoved',
    label: 'کانتینر',
    defaultVisible: true,
    numeric: true,
    getValue: (l) => l.containersMoved,
  },
  {
    key: 'fuelUsedLiters',
    label: 'مصرف سوخت (L)',
    defaultVisible: false,
    numeric: true,
    getValue: (l) => l.fuelUsedLiters,
  },
  {
    key: 'complianceStatus',
    label: 'وضعیت انضباط',
    defaultVisible: true,
    getValue: (l) => l.complianceStatus,
  },
  {
    key: 'notes',
    label: 'شرح مسیر و رویداد',
    defaultVisible: false,
    getValue: (l) => l.notes,
  },
];

const ZONE_OPTIONS = [
  { id: 'all', name: 'همه محدوده‌های اسکله شهید رجایی' },
  { id: 'gate-north', name: 'گیت ورودی و باسکول' },
  ...TERMINAL_ZONES.map((z) => ({ id: z.id, name: z.name })),
];

export const TrafficReportsScreen: React.FC<TrafficReportsScreenProps> = ({
  vehicles,
  initialContractorFilter = 'all',
  onNavigate,
  onNotify,
  radpooState,
}) => {
  const [activeTab, setActiveTab] = useState<ReportTab>('logs');

  // Filter States
  const [searchQuery, setSearchQuery] = useState('');
  const [dateRange, setDateRange] = useState<'all' | 'today' | '3d'>('all');
  const [shiftFilter, setShiftFilter] = useState<'all' | 'day' | 'night'>('all');
  const [contractorFilter, setContractorFilter] = useState<string>(
    initialContractorFilter
  );
  const [vehicleTypeFilter, setVehicleTypeFilter] = useState<'all' | VehicleType>('all');
  const [vehicleIdFilter, setVehicleIdFilter] = useState<string>('all');
  const [zoneFilter, setZoneFilter] = useState<string>('all');
  const [complianceFilter, setComplianceFilter] = useState<
    'all' | 'normal' | 'violations' | MovementComplianceStatus
  >('all');
  const [onlyLiveRows, setOnlyLiveRows] = useState(false);

  // Sorting & Selection
  const [sortField, setSortField] = useState<SortField>('date');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});

  // Column visibility (controls both table display and Excel/CSV export columns)
  const [columnsOpen, setColumnsOpen] = useState(false);
  const columnsMenuRef = useRef<HTMLDivElement | null>(null);
  const [enabledCols, setEnabledCols] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {};
    REPORT_COLUMNS.forEach((c) => {
      init[String(c.key)] = c.defaultVisible;
    });
    return init;
  });

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (
        columnsMenuRef.current &&
        !columnsMenuRef.current.contains(e.target as Node)
      ) {
        setColumnsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const allLogs = useMemo(() => buildMovementLogsWithLiveFleet(vehicles), [vehicles]);

  const dynamicContractors = useMemo(() => {
    const map = new Map<string, string>();
    for (const l of allLogs) {
      if (!map.has(l.contractorId)) {
        map.set(l.contractorId, l.contractorName);
      }
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [allLogs]);

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = allLogs.filter((log) => {
      if (onlyLiveRows && !log.isLiveActive) return false;
      if (dateRange === 'today' && log.daysAgo !== 0) return false;
      if (dateRange === '3d' && log.daysAgo > 2) return false;
      if (shiftFilter !== 'all' && log.shift !== shiftFilter) return false;
      if (contractorFilter !== 'all' && log.contractorId !== contractorFilter) {
        return false;
      }
      if (vehicleTypeFilter !== 'all' && log.vehicleType !== vehicleTypeFilter) {
        return false;
      }
      if (vehicleIdFilter !== 'all' && log.vehicleId !== vehicleIdFilter) {
        return false;
      }
      if (
        zoneFilter !== 'all' &&
        log.originZoneId !== zoneFilter &&
        log.destinationZoneId !== zoneFilter
      ) {
        return false;
      }
      if (complianceFilter === 'normal' && log.complianceStatus !== 'عادی') {
        return false;
      }
      if (complianceFilter === 'violations' && log.complianceStatus === 'عادی') {
        return false;
      }
      if (
        complianceFilter !== 'all' &&
        complianceFilter !== 'normal' &&
        complianceFilter !== 'violations' &&
        log.complianceStatus !== complianceFilter
      ) {
        return false;
      }
      if (q) {
        const match =
          log.vehicleCode.toLowerCase().includes(q) ||
          log.plate.includes(searchQuery.trim()) ||
          log.driverName.includes(searchQuery.trim()) ||
          log.contractorName.includes(searchQuery.trim()) ||
          log.originZoneName.includes(searchQuery.trim()) ||
          log.destinationZoneName.includes(searchQuery.trim()) ||
          log.notes.includes(searchQuery.trim());
        if (!match) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      let cmp = 0;
      if (sortField === 'date') {
        cmp = `${a.date} ${a.entryTime}`.localeCompare(`${b.date} ${b.entryTime}`);
      } else if (sortField === 'entryTime') {
        cmp = a.entryTime.localeCompare(b.entryTime);
      } else {
        cmp = Number(a[sortField]) - Number(b[sortField]);
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [
    allLogs,
    onlyLiveRows,
    dateRange,
    shiftFilter,
    contractorFilter,
    vehicleTypeFilter,
    vehicleIdFilter,
    zoneFilter,
    complianceFilter,
    searchQuery,
    sortField,
    sortDir,
  ]);

  const activeColumns = useMemo(
    () => REPORT_COLUMNS.filter((c) => enabledCols[String(c.key)]),
    [enabledCols]
  );

  const selectedRows = useMemo(
    () => filteredLogs.filter((l) => selectedIds[l.id]),
    [filteredLogs, selectedIds]
  );

  const exportTargetRows = selectedRows.length > 0 ? selectedRows : filteredLogs;

  // KPI Aggregates
  const summaryStats = useMemo(() => {
    const totalTrips = filteredLogs.length;
    const truckTrips = filteredLogs.filter((l) => l.vehicleType === 'truck').length;
    const sedanTrips = totalTrips - truckTrips;
    const totalDistanceKm = filteredLogs.reduce((acc, l) => acc + l.distanceKm, 0);
    const totalContainers = filteredLogs.reduce((acc, l) => acc + l.containersMoved, 0);
    const totalStopMin = filteredLogs.reduce((acc, l) => acc + l.stopMinutes, 0);
    const totalIdleMin = filteredLogs.reduce((acc, l) => acc + l.idleMinutes, 0);
    const totalFuelLiters = filteredLogs.reduce((acc, l) => acc + l.fuelUsedLiters, 0);
    const violationsCount = filteredLogs.filter(
      (l) => l.complianceStatus !== 'عادی'
    ).length;
    const compliancePct =
      totalTrips > 0
        ? Math.round(((totalTrips - violationsCount) / totalTrips) * 1000) / 10
        : 100;
    const avgDurationMin =
      totalTrips > 0
        ? Math.round(
            filteredLogs.reduce((acc, l) => acc + l.durationMinutes, 0) / totalTrips
          )
        : 0;

    return {
      totalTrips,
      truckTrips,
      sedanTrips,
      totalDistanceKm: Number(totalDistanceKm.toFixed(1)),
      totalContainers,
      totalStopMin,
      totalIdleMin,
      totalFuelLiters: Number(totalFuelLiters.toFixed(1)),
      violationsCount,
      compliancePct,
      avgDurationMin,
    };
  }, [filteredLogs]);

  // Zone-by-Zone Aggregation (for Tab 2 & Excel Sheet 2)
  const zoneBreakdown = useMemo(() => {
    const map = new Map<
      string,
      {
        zoneId: string;
        zoneName: string;
        entries: number;
        exits: number;
        totalTrips: number;
        totalDurationMin: number;
        totalStopMin: number;
        totalDistanceKm: number;
        totalContainers: number;
        violations: number;
      }
    >();

    const ensureZone = (id: string, name: string) => {
      let item = map.get(id);
      if (!item) {
        item = {
          zoneId: id,
          zoneName: name,
          entries: 0,
          exits: 0,
          totalTrips: 0,
          totalDurationMin: 0,
          totalStopMin: 0,
          totalDistanceKm: 0,
          totalContainers: 0,
          violations: 0,
        };
        map.set(id, item);
      }
      return item;
    };

    filteredLogs.forEach((l) => {
      const dest = ensureZone(l.destinationZoneId, l.destinationZoneName);
      dest.entries += 1;
      dest.totalTrips += 1;
      dest.totalDurationMin += l.durationMinutes;
      dest.totalStopMin += l.stopMinutes;
      dest.totalDistanceKm += l.distanceKm;
      dest.totalContainers += l.containersMoved;
      if (l.complianceStatus !== 'عادی') dest.violations += 1;

      if (l.originZoneId !== l.destinationZoneId) {
        const orig = ensureZone(l.originZoneId, l.originZoneName);
        orig.exits += 1;
      }
    });

    return Array.from(map.values()).sort((a, b) => b.totalTrips - a.totalTrips);
  }, [filteredLogs]);

  // Contractor Breakdown (for Tab 3 & Excel Sheet 3)
  const contractorBreakdown = useMemo(() => {
    const map = new Map<
      string,
      {
        contractorId: string;
        contractorName: string;
        trips: number;
        uniqueVehicles: Set<string>;
        distanceKm: number;
        containers: number;
        stopMin: number;
        fuelLiters: number;
        violations: number;
      }
    >();

    filteredLogs.forEach((l) => {
      let item = map.get(l.contractorId);
      if (!item) {
        item = {
          contractorId: l.contractorId,
          contractorName: l.contractorName,
          trips: 0,
          uniqueVehicles: new Set(),
          distanceKm: 0,
          containers: 0,
          stopMin: 0,
          fuelLiters: 0,
          violations: 0,
        };
        map.set(l.contractorId, item);
      }
      item.trips += 1;
      item.uniqueVehicles.add(l.vehicleCode);
      item.distanceKm += l.distanceKm;
      item.containers += l.containersMoved;
      item.stopMin += l.stopMinutes;
      item.fuelLiters += l.fuelUsedLiters;
      if (l.complianceStatus !== 'عادی') item.violations += 1;
    });

    return Array.from(map.values())
      .map((item) => ({
        ...item,
        vehicleCount: item.uniqueVehicles.size,
        distanceKm: Number(item.distanceKm.toFixed(1)),
        fuelLiters: Number(item.fuelLiters.toFixed(1)),
        compliancePct:
          item.trips > 0
            ? Number((((item.trips - item.violations) / item.trips) * 100).toFixed(1))
            : 100,
      }))
      .sort((a, b) => b.trips - a.trips);
  }, [filteredLogs]);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir('desc');
    }
  };

  const handleResetFilters = () => {
    setSearchQuery('');
    setDateRange('all');
    setShiftFilter('all');
    setContractorFilter('all');
    setVehicleTypeFilter('all');
    setVehicleIdFilter('all');
    setZoneFilter('all');
    setComplianceFilter('all');
    setOnlyLiveRows(false);
    setSelectedIds({});
  };

  const allFilteredSelected =
    filteredLogs.length > 0 && filteredLogs.every((l) => selectedIds[l.id]);

  const handleToggleSelectAll = (checked: boolean) => {
    if (!checked) {
      setSelectedIds({});
      return;
    }
    const next: Record<string, boolean> = {};
    filteredLogs.forEach((l) => {
      next[l.id] = true;
    });
    setSelectedIds(next);
  };

  const handleExportExcel = () => {
    if (exportTargetRows.length === 0) {
      onNotify('رکوردی برای خروجی اکسل با فیلترهای فعلی یافت نشد.');
      return;
    }

    const colsToUse = activeColumns.length > 0 ? activeColumns : REPORT_COLUMNS;
    const sheet1Headers = colsToUse.map((c) => c.label);
    const sheet1Rows = exportTargetRows.map((row) =>
      colsToUse.map((c) => c.getValue(row))
    );

    const sheet2Headers = [
      'محدوده عملیاتی اسکله',
      'ورودی به محدوده',
      'خروجی از محدوده',
      'جمع تردد',
      'میانگین حضور (دقیقه)',
      'مجموع توقف (دقیقه)',
      'مسافت کل (km)',
      'کانتینر جابه‌جاشده',
      'تعداد تخلف / هشدار',
    ];
    const sheet2Rows = zoneBreakdown.map((z) => [
      z.zoneName,
      z.entries,
      z.exits,
      z.totalTrips,
      z.totalTrips > 0 ? Math.round(z.totalDurationMin / z.totalTrips) : 0,
      z.totalStopMin,
      Number(z.totalDistanceKm.toFixed(1)),
      z.totalContainers,
      z.violations,
    ]);

    const sheet3Headers = [
      'پیمانکار / واحد',
      'تعداد خودروهای فعال',
      'تعداد تردد',
      'مسافت کل (km)',
      'کانتینر جابه‌جاشده',
      'توقف کل (دقیقه)',
      'مصرف سوخت (لیتر)',
      'تعداد هشدار تردد',
      'نرخ انضباط (٪)',
    ];
    const sheet3Rows = contractorBreakdown.map((c) => [
      c.contractorName,
      c.vehicleCount,
      c.trips,
      c.distanceKm,
      c.containers,
      c.stopMin,
      c.fuelLiters,
      c.violations,
      c.compliancePct,
    ]);

    const dateStamp = '1405-09-17';
    exportWorkbookToExcel(`shahid-rajaee-traffic-report-${dateStamp}.xlsx`, [
      {
        sheetName: 'گزارش تردد خودروها',
        headers: sheet1Headers,
        rows: sheet1Rows,
      },
      {
        sheetName: 'خلاصه محدوده‌های اسکله',
        headers: sheet2Headers,
        rows: sheet2Rows,
      },
      {
        sheetName: 'عملکرد پیمانکاران',
        headers: sheet3Headers,
        rows: sheet3Rows,
      },
    ]);

    onNotify(
      `فایل اکسل (.xlsx) شامل ${toPersianDigits(
        exportTargetRows.length
      )} رکورد تردد و ۳ کاربرگ تحلیلی دانلود شد.`
    );
  };

  const handleExportCsv = () => {
    if (exportTargetRows.length === 0) {
      onNotify('رکوردی برای خروجی CSV یافت نشد.');
      return;
    }
    const colsToUse = activeColumns.length > 0 ? activeColumns : REPORT_COLUMNS;
    exportRowsToCsv(
      'shahid-rajaee-traffic-report.csv',
      colsToUse.map((c) => c.label),
      exportTargetRows.map((row) => colsToUse.map((c) => c.getValue(row)))
    );
    onNotify(
      `فایل CSV شامل ${toPersianDigits(exportTargetRows.length)} رکورد تردد دانلود شد.`
    );
  };

  const getComplianceStyle = (status: MovementComplianceStatus) => {
    switch (status) {
      case 'عادی':
        return 'text-success font-medium';
      case 'توقف جاده‌ای >۵د':
        return 'text-warning font-medium';
      default:
        return 'text-critical font-medium';
    }
  };

  const maxZoneTrips = Math.max(1, ...zoneBreakdown.map((z) => z.totalTrips));

  return (
    <main className="flex-1 min-w-0 p-md space-y-md overflow-y-auto bg-surface-app">
      {/* Top Title & Export Action Header */}
      <div className="bg-surface border border-border-standard rounded-sm px-md py-sm flex flex-wrap items-center justify-between gap-md">
        <div className="min-w-0">
          <h1 className="font-headline text-headline-lg text-text-primary">
            گزارش‌گیری پیشرفته و خروجی اکسل تردد خودروها
          </h1>
          <div className="flex flex-wrap items-center gap-xs mt-[2px] font-label text-label-sm text-text-secondary">
            <span>محدوده اسکله شهید رجایی (بندرعباس)</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {toPersianDigits(filteredLogs.length)} رکورد منطبق با فیلتر
            </span>
            {selectedRows.length > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-primary-action font-medium tabular-nums">
                  {toPersianDigits(selectedRows.length)} ردیف انتخاب‌شده برای خروجی
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-sm shrink-0">
          <button
            type="button"
            onClick={handleExportExcel}
            className="h-[34px] px-md rounded-sm bg-success text-on-success hover:opacity-95 flex items-center gap-xs font-label text-label-md font-medium cursor-pointer whitespace-nowrap shrink-0 shadow-xs"
          >
            <FileSpreadsheet className="w-[16px] h-[16px]" aria-hidden="true" />
            <span>
              خروجی اکسل (.xlsx)
              {selectedRows.length > 0
                ? ` (${toPersianDigits(selectedRows.length)})`
                : ''}
            </span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            className="h-[34px] px-sm rounded-sm bg-surface border border-border-input hover:bg-surface-hover text-text-primary flex items-center gap-xs font-label text-label-md cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-[15px] h-[15px] text-primary-action" aria-hidden="true" />
            <span>خروجی CSV</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="h-[34px] px-sm rounded-sm bg-surface border border-border-input hover:bg-surface-hover text-text-primary flex items-center gap-xs font-label text-label-md cursor-pointer whitespace-nowrap shrink-0"
          >
            <Printer className="w-[15px] h-[15px] text-text-secondary" aria-hidden="true" />
            <span>چاپ</span>
          </button>
        </div>
      </div>

      {/* Historical Verification Gate Banner */}
      {!radpooState?.historyStatus.kpisEnabled && (
        <div className="bg-warning-container/40 border border-warning/40 rounded-sm px-md py-sm flex flex-wrap items-center justify-between gap-sm font-label text-label-sm text-on-warning-container">
          <span>
            شاخص‌های تاریخی (OBJECT_GET_MESSAGES) غیرفعال هستند ({radpooState?.historyStatus.lastMessage || 'در انتظار بررسی پنجره زمانی تاریخچه'}). ردیف‌های زیر وضعیت آخرین فهرست و اسنپ‌شات فعلی RADPOO را نشان می‌دهند و خروجی اکسل بر همین اساس تولید می‌شود.
          </span>
          <button
            type="button"
            onClick={() => onNavigate('radpoo', { navId: 'mod:radpoo' })}
            className="px-sm py-[3px] rounded-sm bg-surface border border-warning/40 text-text-primary hover:bg-surface-hover cursor-pointer shrink-0"
          >
            آزمایش و تایید تاریخچه در RADPOO
          </button>
        </div>
      )}

      {/* Advanced Multi-Criteria Filter Matrix */}
      <section
        aria-label="فیلترهای پیشرفته گزارش تردد"
        className="bg-surface border border-border-standard rounded-sm p-md space-y-sm"
      >
        <div className="flex flex-wrap items-center justify-between gap-sm pb-xs border-b border-border-divider">
          <div className="flex items-center gap-xs font-label text-label-md text-text-primary font-medium">
            <Filter className="w-[15px] h-[15px] text-primary-action" aria-hidden="true" />
            <span>فیلترهای ترکیبی تردد، بازه زمانی و محدوده بندری</span>
          </div>
          <div className="flex items-center gap-sm">
            <label className="inline-flex items-center gap-xs font-label text-label-sm text-text-primary cursor-pointer">
              <input
                type="checkbox"
                checked={onlyLiveRows}
                onChange={(e) => setOnlyLiveRows(e.target.checked)}
                className="rounded-sm border-border-input text-primary-action"
              />
              <span>فقط ترددهای زنده و جاری</span>
            </label>
            <button
              type="button"
              onClick={handleResetFilters}
              className="h-[28px] px-sm rounded-sm border border-border-input bg-surface-secondary hover:bg-surface-hover text-text-secondary flex items-center gap-xs font-label text-label-sm cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-[13px] h-[13px]" aria-hidden="true" />
              <span>بازنشانی فیلترها</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-sm">
          {/* Search Input */}
          <div className="relative">
            <Search
              className="w-[14px] h-[14px] text-text-muted absolute right-sm top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="کد خودرو، پلاک، راننده یا شرح..."
              className="w-full h-[34px] pr-8 pl-sm rounded-sm border border-border-input bg-surface font-body text-body-md text-text-primary focus:border-border-focus focus:outline-none"
            />
          </div>

          {/* Date Range */}
          <select
            aria-label="بازه زمانی گزارش"
            value={dateRange}
            onChange={(e) => setDateRange(e.target.value as 'all' | 'today' | '3d')}
            className="h-[34px] px-sm rounded-sm border border-border-input bg-surface font-label text-label-md text-text-primary focus:border-border-focus focus:outline-none"
          >
            <option value="all">همه روزها (۷ روز اخیر)</option>
            <option value="today">امروز (۱۴۰۵/۰۹/۱۷)</option>
            <option value="3d">۳ روز اخیر</option>
          </select>

          {/* Shift */}
          <select
            aria-label="شیفت کاری"
            value={shiftFilter}
            onChange={(e) =>
              setShiftFilter(e.target.value as 'all' | 'day' | 'night')
            }
            className="h-[34px] px-sm rounded-sm border border-border-input bg-surface font-label text-label-md text-text-primary focus:border-border-focus focus:outline-none"
          >
            <option value="all">همه شیفت‌های کاری</option>
            <option value="day">شیفت روز (۰۶:۰۰ تا ۱۸:۰۰)</option>
            <option value="night">شیفت شب (۱۸:۰۰ تا ۰۶:۰۰)</option>
          </select>

          {/* Contractor / Fleet Group */}
          <select
            aria-label="فیلتر گروه ناوگان"
            value={contractorFilter}
            onChange={(e) => setContractorFilter(e.target.value)}
            className="h-[34px] px-sm rounded-sm border border-border-input bg-surface font-label text-label-md text-text-primary focus:border-border-focus focus:outline-none"
          >
            <option value="all">همه گروه‌های ناوگان ({toPersianDigits(dynamicContractors.length)})</option>
            {dynamicContractors.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          {/* Vehicle Type */}
          <select
            aria-label="نوع خودرو"
            value={vehicleTypeFilter}
            onChange={(e) =>
              setVehicleTypeFilter(e.target.value as 'all' | VehicleType)
            }
            className="h-[34px] px-sm rounded-sm border border-border-input bg-surface font-label text-label-md text-text-primary focus:border-border-focus focus:outline-none"
          >
            <option value="all">همه انواع خودرو (کشنده و سواری)</option>
            <option value="truck">فقط کشنده‌های کانتینربر</option>
            <option value="sedan">فقط خودروهای سواری و گشت</option>
          </select>

          {/* Specific Vehicle */}
          <select
            aria-label="انتخاب خودرو"
            value={vehicleIdFilter}
            onChange={(e) => setVehicleIdFilter(e.target.value)}
            className="h-[34px] px-sm rounded-sm border border-border-input bg-surface font-label text-label-md text-text-primary focus:border-border-focus focus:outline-none"
          >
            <option value="all">همه خودروهای ناوگان</option>
            {vehicles.map((v) => (
              <option key={v.id} value={v.id}>
                {v.code} — {v.driverName}
              </option>
            ))}
          </select>

          {/* Port Zone */}
          <select
            aria-label="محدوده اسکله شهید رجایی"
            value={zoneFilter}
            onChange={(e) => setZoneFilter(e.target.value)}
            className="h-[34px] px-sm rounded-sm border border-border-input bg-surface font-label text-label-md text-text-primary focus:border-border-focus focus:outline-none"
          >
            {ZONE_OPTIONS.map((z) => (
              <option key={z.id} value={z.id}>
                {z.name}
              </option>
            ))}
          </select>

          {/* Compliance / Violation */}
          <select
            aria-label="وضعیت انضباط تردد"
            value={complianceFilter}
            onChange={(e) =>
              setComplianceFilter(
                e.target.value as 'all' | 'normal' | 'violations' | MovementComplianceStatus
              )
            }
            className="h-[34px] px-sm rounded-sm border border-border-input bg-surface font-label text-label-md text-text-primary focus:border-border-focus focus:outline-none"
          >
            <option value="all">همه وضعیت‌های تردد</option>
            <option value="normal">فقط ترددهای عادی / مجاز</option>
            <option value="violations">همه تخلفات و هشدارها</option>
            <option value="توقف جاده‌ای >۵د">توقف جاده‌ای بیش از ۵ دقیقه</option>
            <option value="خروج از مسیر">خروج از مسیر متعارف</option>
            <option value="تخطی سرعت">تخطی از سقف سرعت اسکله</option>
            <option value="محدوده ممنوعه">تردد در محدوده ممنوعه</option>
          </select>
        </div>
      </section>

      {/* Summary KPI Row */}
      <section aria-label="شاخص‌های خلاصه تردد" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-md">
        <div className="bg-surface border border-border-standard rounded-sm p-md">
          <div className="font-label text-label-sm text-text-secondary">
            کل ترددهای ثبت‌شده
          </div>
          <div className="mt-xs flex items-baseline justify-between">
            <span className="font-headline text-[24px] text-primary tabular-nums">
              {formatPersianNumber(summaryStats.totalTrips)}
            </span>
            <span className="font-label text-label-sm text-text-secondary tabular-nums">
              {toPersianDigits(summaryStats.truckTrips)} کشنده · {toPersianDigits(summaryStats.sedanTrips)} سواری
            </span>
          </div>
        </div>

        <div className="bg-surface border border-border-standard rounded-sm p-md">
          <div className="font-label text-label-sm text-text-secondary">
            پیمایش کل و جابه‌جایی کانتینر
          </div>
          <div className="mt-xs flex items-baseline justify-between">
            <span className="font-headline text-[24px] text-text-primary tabular-nums">
              {toPersianDigits(summaryStats.totalDistanceKm)} <span className="text-label-md font-body">km</span>
            </span>
            <span className="font-label text-label-sm text-primary-action tabular-nums font-medium">
              {toPersianDigits(summaryStats.totalContainers)} کانتینر
            </span>
          </div>
        </div>

        <div className="bg-surface border border-border-standard rounded-sm p-md">
          <div className="font-label text-label-sm text-text-secondary">
            وضعیت سوخت و توقف
          </div>
          <div className="mt-xs flex items-baseline justify-between">
            <span className="font-headline text-[24px] text-text-primary tabular-nums">
              {toPersianDigits(summaryStats.totalStopMin)} <span className="text-label-md font-body">دقیقه</span>
            </span>
            <span className="font-label text-label-sm text-text-muted">
              سوخت CANbus: غیرفعال
            </span>
          </div>
        </div>

        <div className="bg-surface border border-border-standard rounded-sm p-md">
          <div className="font-label text-label-sm text-text-secondary">
            نرخ انضباط تردد در اسکله
          </div>
          <div className="mt-xs flex items-baseline justify-between">
            <span
              className={`font-headline text-[24px] tabular-nums ${
                summaryStats.compliancePct >= 85
                  ? 'text-success'
                  : summaryStats.compliancePct >= 70
                  ? 'text-warning'
                  : 'text-critical'
              }`}
            >
              ٪{toPersianDigits(summaryStats.compliancePct)}
            </span>
            <span className="font-label text-label-sm text-critical tabular-nums">
              {toPersianDigits(summaryStats.violationsCount)} تخلف / هشدار
            </span>
          </div>
        </div>
      </section>

      {/* Main Content Workspace: Tabs + Column Config + Dense Data Table / Breakdowns */}
      <section className="bg-surface border border-border-standard rounded-sm overflow-visible">
        <div className="px-md py-sm bg-surface-secondary border-b border-border-standard flex flex-wrap items-center justify-between gap-sm">
          {/* Segmented Sub-View Switcher */}
          <div className="flex flex-wrap items-center gap-xs" role="tablist">
            {[
              {
                id: 'logs' as ReportTab,
                label: `جدول جامع ترددها (${toPersianDigits(filteredLogs.length)})`,
                icon: Truck,
              },
              {
                id: 'zones' as ReportTab,
                label: `تحلیل محدوده‌های اسکله (${toPersianDigits(zoneBreakdown.length)})`,
                icon: MapPin,
              },
              {
                id: 'contractors' as ReportTab,
                label: `عملکرد پیمانکاران (${toPersianDigits(contractorBreakdown.length)})`,
                icon: CheckSquare,
              },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  role="tab"
                  aria-selected={active}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`h-[30px] px-sm rounded-sm flex items-center gap-xs font-label text-label-md cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-primary text-on-primary'
                      : 'bg-surface border border-border-input text-text-secondary hover:bg-surface-hover'
                  }`}
                >
                  <Icon className="w-[14px] h-[14px]" aria-hidden="true" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* Column Customizer for Table & Excel */}
          {activeTab === 'logs' && (
            <div ref={columnsMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setColumnsOpen((p) => !p)}
                className="h-[30px] px-sm rounded-sm border border-border-input bg-surface hover:bg-surface-hover text-text-primary flex items-center gap-xs font-label text-label-sm cursor-pointer whitespace-nowrap"
              >
                <Columns3 className="w-[14px] h-[14px] text-primary-action" aria-hidden="true" />
                <span>ستون‌های جدول و اکسل ({toPersianDigits(activeColumns.length)})</span>
              </button>

              {columnsOpen && (
                <div className="absolute left-0 top-9 w-[260px] max-h-[340px] overflow-y-auto bg-surface border border-border-standard rounded-sm shadow-md z-40 p-sm space-y-xs">
                  <div className="flex items-center justify-between pb-xs border-b border-border-divider font-label text-label-sm text-text-secondary">
                    <span>انتخاب ستون‌های خروجی</span>
                    <button
                      type="button"
                      onClick={() => {
                        const allOn: Record<string, boolean> = {};
                        REPORT_COLUMNS.forEach((c) => {
                          allOn[String(c.key)] = true;
                        });
                        setEnabledCols(allOn);
                      }}
                      className="text-primary-action hover:underline cursor-pointer"
                    >
                      انتخاب همه
                    </button>
                  </div>
                  {REPORT_COLUMNS.map((col) => {
                    const keyStr = String(col.key);
                    return (
                      <label
                        key={keyStr}
                        className="flex items-center justify-between py-[2px] font-body text-body-md cursor-pointer hover:bg-surface-hover px-xs rounded-sm"
                      >
                        <span>{col.label}</span>
                        <input
                          type="checkbox"
                          checked={Boolean(enabledCols[keyStr])}
                          onChange={(e) =>
                            setEnabledCols((prev) => ({
                              ...prev,
                              [keyStr]: e.target.checked,
                            }))
                          }
                          className="rounded-sm border-border-input text-primary-action"
                        />
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Tab 1: Detailed Movement Logs Table */}
        {activeTab === 'logs' && (
          <>
            {filteredLogs.length === 0 ? (
              <div className="p-xl text-center space-y-sm">
                <div className="font-headline text-headline-md text-text-primary">
                  رکورد ترددی با فیلترهای انتخاب‌شده یافت نشد
                </div>
                <p className="font-body text-body-md text-text-secondary">
                  برای مشاهده دوباره داده‌های تردد محدوده اسکله شهید رجایی، فیلترها را بازنشانی کنید.
                </p>
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="h-[34px] px-md rounded-sm bg-primary-action text-on-primary-action font-label text-label-md cursor-pointer"
                >
                  بازنشانی فیلترها
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-right border-collapse">
                  <thead>
                    <tr className="bg-surface-secondary border-b border-border-standard font-label text-label-sm text-text-secondary h-[38px]">
                      <th className="px-sm w-[36px] text-center">
                        <input
                          type="checkbox"
                          aria-label="انتخاب همه ردیف‌ها"
                          checked={allFilteredSelected}
                          onChange={(e) => handleToggleSelectAll(e.target.checked)}
                          className="rounded-sm border-border-input text-primary-action"
                        />
                      </th>
                      {activeColumns.map((col) => {
                        const isSortable =
                          col.key === 'date' ||
                          col.key === 'entryTime' ||
                          col.key === 'durationMinutes' ||
                          col.key === 'distanceKm' ||
                          col.key === 'stopMinutes' ||
                          col.key === 'avgSpeedKmh' ||
                          col.key === 'containersMoved';
                        return (
                          <th
                            key={String(col.key)}
                            className="px-sm whitespace-nowrap font-medium"
                          >
                            {isSortable ? (
                              <button
                                type="button"
                                onClick={() => handleSort(col.key as SortField)}
                                className="inline-flex items-center gap-1 hover:text-primary cursor-pointer"
                              >
                                <span>{col.label}</span>
                                <ArrowDownUp className="w-[11px] h-[11px] opacity-70" />
                              </button>
                            ) : (
                              col.label
                            )}
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-divider font-body text-body-md">
                    {filteredLogs.map((log) => {
                      const isChecked = Boolean(selectedIds[log.id]);
                      return (
                        <tr
                          key={log.id}
                          className={`h-[40px] hover:bg-surface-hover transition-colors ${
                            isChecked ? 'bg-surface-selected/70' : ''
                          }`}
                        >
                          <td className="px-sm text-center">
                            <input
                              type="checkbox"
                              aria-label={`انتخاب تردد ${log.vehicleCode}`}
                              checked={isChecked}
                              onChange={(e) =>
                                setSelectedIds((prev) => ({
                                  ...prev,
                                  [log.id]: e.target.checked,
                                }))
                              }
                              className="rounded-sm border-border-input text-primary-action"
                            />
                          </td>
                          {activeColumns.map((col) => {
                            const val = col.getValue(log);
                            if (col.key === 'vehicleCode') {
                              return (
                                <td key={String(col.key)} className="px-sm whitespace-nowrap">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onNavigate('vehicle360', { vehicleId: log.vehicleId })
                                    }
                                    className="font-code text-code-sm text-primary-action hover:underline font-medium cursor-pointer"
                                    dir="ltr"
                                  >
                                    {log.vehicleCode}
                                  </button>
                                  {log.isLiveActive && (
                                    <span className="mr-1.5 text-[10px] text-success font-label">
                                      (زنده)
                                    </span>
                                  )}
                                </td>
                              );
                            }
                            if (col.key === 'complianceStatus') {
                              return (
                                <td
                                  key={String(col.key)}
                                  className={`px-sm whitespace-nowrap font-label text-label-sm ${getComplianceStyle(
                                    log.complianceStatus
                                  )}`}
                                >
                                  {log.complianceStatus}
                                </td>
                              );
                            }
                            if (col.numeric) {
                              return (
                                <td
                                  key={String(col.key)}
                                  className="px-sm whitespace-nowrap tabular-nums font-code text-code-sm text-text-primary"
                                  dir="ltr"
                                >
                                  {typeof val === 'number'
                                    ? toPersianDigits(val)
                                    : toPersianDigits(String(val))}
                                </td>
                              );
                            }
                            return (
                              <td
                                key={String(col.key)}
                                className="px-sm whitespace-nowrap text-text-primary max-w-[220px] truncate"
                                title={String(val)}
                              >
                                {String(val)}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}

        {/* Tab 2: Port Zones Traffic Breakdown */}
        {activeTab === 'zones' && (
          <div className="p-md space-y-md">
            <div className="overflow-x-auto">
              <table className="w-full text-right border-collapse">
                <thead>
                  <tr className="bg-surface-secondary border-b border-border-standard font-label text-label-sm text-text-secondary h-[38px]">
                    <th className="px-sm font-medium">محدوده عملیاتی اسکله شهید رجایی</th>
                    <th className="px-sm font-medium">سهم حجم تردد</th>
                    <th className="px-sm font-medium">ورودی</th>
                    <th className="px-sm font-medium">خروجی</th>
                    <th className="px-sm font-medium">میانگین ماندگاری</th>
                    <th className="px-sm font-medium">توقف کل</th>
                    <th className="px-sm font-medium">مسافت (km)</th>
                    <th className="px-sm font-medium">کانتینر</th>
                    <th className="px-sm font-medium">تخلفات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-divider font-body text-body-md">
                  {zoneBreakdown.map((z) => {
                    const barPct = Math.round((z.totalTrips / maxZoneTrips) * 100);
                    const avgStay =
                      z.totalTrips > 0 ? Math.round(z.totalDurationMin / z.totalTrips) : 0;
                    return (
                      <tr key={z.zoneId} className="h-[42px] hover:bg-surface-hover">
                        <td className="px-sm font-label text-label-md text-text-primary whitespace-nowrap">
                          {z.zoneName}
                        </td>
                        <td className="px-sm min-w-[160px]">
                          <div className="flex items-center gap-sm">
                            <div className="flex-1 h-[8px] rounded-sm bg-surface-secondary overflow-hidden">
                              <div
                                className="h-full bg-primary-action rounded-sm"
                                style={{ width: `${barPct}%` }}
                              />
                            </div>
                            <span className="font-code text-code-xs tabular-nums text-text-secondary w-8">
                              {toPersianDigits(z.totalTrips)}
                            </span>
                          </div>
                        </td>
                        <td className="px-sm tabular-nums font-code text-code-sm">
                          {toPersianDigits(z.entries)}
                        </td>
                        <td className="px-sm tabular-nums font-code text-code-sm">
                          {toPersianDigits(z.exits)}
                        </td>
                        <td className="px-sm tabular-nums font-code text-code-sm">
                          {toPersianDigits(avgStay)} د
                        </td>
                        <td className="px-sm tabular-nums font-code text-code-sm">
                          {toPersianDigits(z.totalStopMin)} د
                        </td>
                        <td className="px-sm tabular-nums font-code text-code-sm">
                          {toPersianDigits(z.totalDistanceKm.toFixed(1))}
                        </td>
                        <td className="px-sm tabular-nums font-code text-code-sm text-primary-action font-medium">
                          {toPersianDigits(z.totalContainers)}
                        </td>
                        <td
                          className={`px-sm tabular-nums font-code text-code-sm ${
                            z.violations > 0 ? 'text-critical font-medium' : 'text-success'
                          }`}
                        >
                          {toPersianDigits(z.violations)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Tab 3: Contractors Breakdown */}
        {activeTab === 'contractors' && (
          <div className="p-md">
            <div className="overflow-x-auto">
              <table className="w-full text-right border-collapse">
                <thead>
                  <tr className="bg-surface-secondary border-b border-border-standard font-label text-label-sm text-text-secondary h-[38px]">
                    <th className="px-sm font-medium">پیمانکار / واحد بهره‌بردار</th>
                    <th className="px-sm font-medium">خودروهای فعال</th>
                    <th className="px-sm font-medium">تعداد تردد</th>
                    <th className="px-sm font-medium">مسافت کل (km)</th>
                    <th className="px-sm font-medium">کانتینر جابه‌جاشده</th>
                    <th className="px-sm font-medium">توقف کل (دقیقه)</th>
                    <th className="px-sm font-medium">سوخت مصرفی (L)</th>
                    <th className="px-sm font-medium">هشدار تردد</th>
                    <th className="px-sm font-medium">نرخ انضباط</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-divider font-body text-body-md">
                  {contractorBreakdown.map((c) => (
                    <tr key={c.contractorId} className="h-[42px] hover:bg-surface-hover">
                      <td className="px-sm font-label text-label-md text-text-primary whitespace-nowrap">
                        {c.contractorName}
                      </td>
                      <td className="px-sm tabular-nums font-code text-code-sm">
                        {toPersianDigits(c.vehicleCount)}
                      </td>
                      <td className="px-sm tabular-nums font-code text-code-sm font-medium">
                        {toPersianDigits(c.trips)}
                      </td>
                      <td className="px-sm tabular-nums font-code text-code-sm">
                        {toPersianDigits(c.distanceKm)}
                      </td>
                      <td className="px-sm tabular-nums font-code text-code-sm text-primary-action font-medium">
                        {toPersianDigits(c.containers)}
                      </td>
                      <td className="px-sm tabular-nums font-code text-code-sm">
                        {toPersianDigits(c.stopMin)}
                      </td>
                      <td className="px-sm tabular-nums font-code text-code-sm">
                        {toPersianDigits(c.fuelLiters)}
                      </td>
                      <td
                        className={`px-sm tabular-nums font-code text-code-sm ${
                          c.violations > 0 ? 'text-critical font-medium' : 'text-success'
                        }`}
                      >
                        {toPersianDigits(c.violations)}
                      </td>
                      <td
                        className={`px-sm tabular-nums font-code text-code-sm font-medium ${
                          c.compliancePct >= 85
                            ? 'text-success'
                            : c.compliancePct >= 70
                            ? 'text-warning'
                            : 'text-critical'
                        }`}
                      >
                        ٪{toPersianDigits(c.compliancePct)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>
    </main>
  );
};
