import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpDown,
  Box,
  Car,
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  Crosshair,
  FileSpreadsheet,
  Gauge,
  Layers,
  Map as MapIcon,
  Maximize,
  Minus,
  PanelRightClose,
  PanelRightOpen,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Ruler,
  SlidersHorizontal,
  Truck,
  Users,
  X,
} from 'lucide-react';
import {
  TERMINAL_ZONES,
  toPersianDigits,
} from '../data/fleetData';
import {
  FleetAlert,
  LiveSubView,
  LiveTrackingScope,
  MapDimensionMode,
  ScreenId,
  Vehicle,
  VehicleStatus,
} from '../types/fleet';
import type { SanitizedRadpooStatePayload } from '../types/radpoo';
import {
  ShahidRajaee2DMap,
  ShahidRajaeeMapHandle,
} from './ShahidRajaee2DMap';
import { ShahidRajaee3DMap } from './ShahidRajaee3DMap';
import { CompactFleetView } from '../features/fleet-3d/CompactFleetView';
import { ControlRoom } from '../features/fleet-3d/ControlRoom';
import { HistoryComparison } from '../features/fleet-3d/HistoryComparison';
import { RenderingBenchmark } from '../features/fleet-3d/RenderingBenchmark';

interface LiveFleetControlProps {
  subView: LiveSubView;
  vehicles: Vehicle[];
  alerts: FleetAlert[];
  selectedVehicleId: string;
  initialStatusFilter?: VehicleStatus | 'all' | 'critical';
  initialContractorFilter?: string;
  isLiveStreaming: boolean;
  onToggleLiveStreaming: () => void;
  onSelectVehicle: (vehicleId: string) => void;
  onNavigate: (
    screen: ScreenId,
    options?: { vehicleId?: string; vehicleTab?: string; navId?: string }
  ) => void;
  onOpenInspectionModal: (vehicle: Vehicle) => void;
  onRefresh: () => void;
  onNotify: (msg: string) => void;
  lastRefreshTime: string;
  radpooState?: SanitizedRadpooStatePayload | null;
}

type RightPanelTab = 'vehicles' | 'events' | 'zones' | 'history';
type TelemetryTab = 'engine' | 'fuel' | 'gps' | 'alerts' | 'history';

export const LiveFleetControl: React.FC<LiveFleetControlProps> = ({
  subView,
  vehicles,
  alerts,
  selectedVehicleId,
  initialStatusFilter = 'all',
  initialContractorFilter = 'all',
  isLiveStreaming,
  onToggleLiveStreaming,
  onSelectVehicle,
  onNavigate,
  onOpenInspectionModal,
  onRefresh,
  onNotify,
  lastRefreshTime,
  radpooState,
}) => {
  const [statusFilter, setStatusFilter] = useState<VehicleStatus | 'all' | 'critical'>(
    initialStatusFilter
  );
  const [contractorFilter, setContractorFilter] = useState<string>(
    initialContractorFilter
  );
  const [panelSearch, setPanelSearch] = useState('');
  const [onlyOnline, setOnlyOnline] = useState(false);
  const [onlyCritical, setOnlyCritical] = useState(false);
  const [sortBySpeed, setSortBySpeed] = useState(false);
  const [selectAllChecked, setSelectAllChecked] = useState(true);
  const [hiddenVehicles, setHiddenVehicles] = useState<Record<string, boolean>>({});
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({
    'radpoo-fleet': true,
    jediyat: true,
    ofogh: true,
    peyvand: true,
    sina: false,
    nemooneh: false,
    owned: true,
  });

  const [rightTab, setRightTab] = useState<RightPanelTab>(
    subView === 'alarms'
      ? 'events'
      : subView === 'zones'
      ? 'zones'
      : subView === 'history'
      ? 'history'
      : 'vehicles'
  );
  const [telemetryTab, setTelemetryTab] = useState<TelemetryTab>(
    subView === 'alarms' ? 'alerts' : subView === 'history' ? 'history' : 'engine'
  );
  // Keep bottom telemetry panel collapsed by default in map view so map stays spacious & clean
  const [telemetryCollapsed, setTelemetryCollapsed] = useState(
    subView !== 'sensors' && subView !== 'alarms'
  );
  const [popupOpen, setPopupOpen] = useState(false);
  const [layersMenuOpen, setLayersMenuOpen] = useState(false);
  const [fleetPanelVisible, setFleetPanelVisible] = useState(true);

  const [controlRoomOpen,setControlRoomOpen]=useState(false);
  const [comparisonOpen,setComparisonOpen]=useState(false);
  const [benchmarkOpen,setBenchmarkOpen]=useState(false);
  const [mapDimension, setMapDimension] = useState<MapDimensionMode>('3d');
  const [trackingScope, setTrackingScope] = useState<LiveTrackingScope>('all');

  const [showZones, setShowZones] = useState(true);
  const [showTraffic, setShowTraffic] = useState(false);
  const [showRoute, setShowRoute] = useState(true);
  const [measureMode, setMeasureMode] = useState(false);
  const [measuredMeters, setMeasuredMeters] = useState<number | null>(null);
  const [highlightedZoneId, setHighlightedZoneId] = useState<string | null>(null);

  const mapHandleRef = useRef<ShahidRajaeeMapHandle | null>(null);
  const layersMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (layersMenuRef.current && !layersMenuRef.current.contains(e.target as Node)) {
        setLayersMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  useEffect(() => {
    setStatusFilter(initialStatusFilter);
  }, [initialStatusFilter]);

  useEffect(() => {
    setContractorFilter(initialContractorFilter);
  }, [initialContractorFilter]);

  useEffect(() => {
    if (subView === 'alarms') {
      setRightTab('events');
      setTelemetryTab('alerts');
      setTelemetryCollapsed(false);
    } else if (subView === 'sensors') {
      setRightTab('vehicles');
      setTelemetryTab('engine');
      setTelemetryCollapsed(false);
    } else if (subView === 'zones') {
      setRightTab('zones');
      setShowZones(true);
      setTelemetryCollapsed(true);
    } else if (subView === 'history') {
      setRightTab('history');
      setShowRoute(true);
      setTelemetryTab('history');
      setTelemetryCollapsed(false);
    } else if (subView === 'wallboard') {
      setRightTab('vehicles');
      setTelemetryCollapsed(true);
      setTrackingScope('all');
    } else {
      setRightTab('vehicles');
      setTelemetryCollapsed(true);
    }
  }, [subView]);

  const selectedVehicle = useMemo(
    () => vehicles.find((v) => v.id === selectedVehicleId) ?? vehicles[0],
    [vehicles, selectedVehicleId]
  );

  const filteredVehicles = useMemo(() => {
    const q = panelSearch.trim().toLowerCase();
    const list = vehicles.filter((v) => {
      if (contractorFilter !== 'all' && v.contractorId !== contractorFilter) return false;
      if (statusFilter === 'critical') {
        if (!v.hasCriticalAlert) return false;
      } else if (statusFilter !== 'all' && v.status !== statusFilter) {
        return false;
      }
      if (onlyOnline && (v.status === 'offline' || v.status === 'unknown')) return false;
      if (onlyCritical && !v.hasCriticalAlert) return false;
      if (q) {
        const match =
          v.code.toLowerCase().includes(q) ||
          v.driverName.includes(q) ||
          v.currentZoneName.includes(q);
        if (!match) return false;
      }
      return true;
    });
    if (sortBySpeed) {
      return [...list].sort((a, b) => b.speedKmh - a.speedKmh);
    }
    return list;
  }, [
    vehicles,
    contractorFilter,
    statusFilter,
    onlyOnline,
    onlyCritical,
    panelSearch,
    sortBySpeed,
  ]);

  const visibleMapVehicles = useMemo(
    () => filteredVehicles.filter((v) => !hiddenVehicles[v.id]),
    [filteredVehicles, hiddenVehicles]
  );

  const movingVehiclesCount = useMemo(
    () => visibleMapVehicles.filter((v) => v.status === 'moving').length,
    [visibleMapVehicles]
  );

  const toggleGroup = (id: string) => {
    setExpandedGroups((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleToggleSelectAll = (checked: boolean) => {
    setSelectAllChecked(checked);
    if (checked) {
      setHiddenVehicles({});
    } else {
      const next: Record<string, boolean> = {};
      vehicles.forEach((v) => {
        next[v.id] = true;
      });
      setHiddenVehicles(next);
    }
  };

  const statusCounts = useMemo(() => {
    const counts = {
      all: vehicles.length,
      moving: 0,
      stopped: 0,
      idling: 0,
      offline: 0,
      unknown: 0,
      critical: 0,
    };
    for (const v of vehicles) {
      counts[v.status] += 1;
      if (v.hasCriticalAlert) counts.critical += 1;
    }
    return counts;
  }, [vehicles]);

  const dynamicGroups = useMemo(() => {
    const map = new Map<
      string,
      { id: string; name: string; totalCount: number; movingCount: number }
    >();
    for (const v of vehicles) {
      let g = map.get(v.contractorId);
      if (!g) {
        g = {
          id: v.contractorId,
          name: v.contractorName,
          totalCount: 0,
          movingCount: 0,
        };
        map.set(v.contractorId, g);
      }
      g.totalCount += 1;
      if (v.status === 'moving') g.movingCount += 1;
    }
    return Array.from(map.values());
  }, [vehicles]);

  const handleFollowMovingVehicle = () => {
    const movingList = visibleMapVehicles.filter((v) => v.status === 'moving');
    const target =
      selectedVehicle && selectedVehicle.lat !== null && selectedVehicle.lng !== null
        ? selectedVehicle
        : movingList[0] ?? visibleMapVehicles.find((v) => v.lat !== null && v.lng !== null);
    if (!target) {
      onNotify('خودرویی با مختصات GPS معتبر برای دنبال کردن یافت نشد.');
      return;
    }
    onSelectVehicle(target.id);
    setTrackingScope('follow');
    setPopupOpen(true);
  };

  const getStatusLabel = (status: VehicleStatus) => {
    switch (status) {
      case 'moving':
        return 'در حال حرکت';
      case 'stopped':
        return 'متوقف';
      case 'idling':
        return 'کارکرد درجا';
      case 'offline':
        return 'آفلاین';
      default:
        return 'بدون اطلاعات';
    }
  };

  if(import.meta.env.DEV&&benchmarkOpen)return <RenderingBenchmark onClose={()=>setBenchmarkOpen(false)}/>;
  if(comparisonOpen) return <HistoryComparison vehicles={vehicles} selectedId={selectedVehicle?.id} onClose={()=>setComparisonOpen(false)}/>;
  if(controlRoomOpen) return <ControlRoom vehicles={vehicles} alerts={alerts} state={radpooState} selectedVehicle={selectedVehicle} onSelect={onSelectVehicle} onClose={()=>setControlRoomOpen(false)} onRefresh={onRefresh}/>;

  return (
    <div className="flex-1 min-w-0 flex flex-col min-h-[calc(100vh-52px)]">
      <main className="flex-1 min-w-0 flex flex-col">
        {/* CALM, SINGLE-LINE CONTROL TOOLBAR */}
        <div className="bg-surface border-b border-border-standard px-md py-sm flex flex-wrap items-center justify-between gap-sm shrink-0">
          {/* Right (RTL Start): Clean Status & Contractor Filter */}
          <div className="flex flex-wrap items-center gap-sm">
            <select
              aria-label="فیلتر وضعیت حرکت"
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as VehicleStatus | 'all' | 'critical')
              }
              className="h-[30px] px-sm rounded-sm border border-border-input bg-surface font-label text-label-md text-text-primary focus:border-border-focus focus:outline-none"
            >
              <option value="all">همه وضعیت‌ها ({toPersianDigits(statusCounts.all)})</option>
              <option value="moving">در حال حرکت ({toPersianDigits(statusCounts.moving)})</option>
              <option value="stopped">متوقف ({toPersianDigits(statusCounts.stopped)})</option>
              <option value="idling">کارکرد درجا ({toPersianDigits(statusCounts.idling)})</option>
              <option value="offline">آفلاین ({toPersianDigits(statusCounts.offline)})</option>
              <option value="unknown">نامشخص ({toPersianDigits(statusCounts.unknown)})</option>
              <option value="critical">هشدار بحرانی ({toPersianDigits(statusCounts.critical)})</option>
            </select>

            <select
              aria-label="انتخاب گروه ناوگان"
              value={contractorFilter}
              onChange={(e) => setContractorFilter(e.target.value)}
              className="h-[30px] px-sm rounded-sm border border-border-input bg-surface font-label text-label-md text-text-primary focus:border-border-focus focus:outline-none"
            >
              <option value="all">همه گروه‌های ناوگان ({toPersianDigits(vehicles.length)})</option>
              {dynamicGroups.map((grp) => (
                <option key={grp.id} value={grp.id}>
                  {grp.name} ({toPersianDigits(grp.totalCount)})
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setFleetPanelVisible((p) => !p)}
              title={
                fleetPanelVisible
                  ? 'مخفی‌سازی لیست کشنده‌ها و پنل جانبی'
                  : 'نمایش لیست کشنده‌ها و پنل جانبی'
              }
              aria-pressed={fleetPanelVisible}
              className={`h-[30px] px-sm rounded-sm border flex items-center gap-xs font-label text-label-md cursor-pointer whitespace-nowrap ${
                fleetPanelVisible
                  ? 'bg-surface text-text-primary border-border-input hover:bg-surface-hover'
                  : 'bg-primary-light text-primary border-primary-action/40'
              }`}
            >
              {fleetPanelVisible ? (
                <>
                  <PanelRightClose
                    className="w-[14px] h-[14px] text-primary-action"
                    aria-hidden="true"
                  />
                  <span>مخفی‌سازی لیست</span>
                </>
              ) : (
                <>
                  <PanelRightOpen
                    className="w-[14px] h-[14px] text-primary-action"
                    aria-hidden="true"
                  />
                  <span>نمایش لیست ناوگان</span>
                </>
              )}
            </button>
          </div>

          {/* Left (RTL End): 2D/3D Switcher + Tracking Scope + Layers Popover */}
          <div className="flex flex-wrap items-center gap-sm">
            {/* 2D vs 3D Segmented Switcher */}
            <div
              className="inline-flex rounded-sm border border-border-input overflow-hidden bg-surface-secondary"
              role="group"
              aria-label="ابعاد نقشه اسکله شهید رجایی"
            >
              <button
                type="button"
                onClick={() => setMapDimension('2d')}
                className={`h-[30px] px-widget flex items-center gap-xs font-label text-label-md cursor-pointer whitespace-nowrap ${
                  mapDimension === '2d'
                    ? 'bg-primary text-on-primary'
                    : 'text-text-secondary hover:bg-surface-hover'
                }`}
              >
                <MapIcon className="w-[14px] h-[14px]" aria-hidden="true" />
                <span>دو بعدی</span>
              </button>
              <button type="button" onClick={() => setMapDimension('2.5d')} className={`h-[30px] px-widget font-label text-label-md whitespace-nowrap ${mapDimension === '2.5d' ? 'bg-primary text-on-primary' : 'text-text-secondary hover:bg-surface-hover'}`}>۲٫۵ بعدی سبک</button>
              <button
                type="button"
                onClick={() => setMapDimension('3d')}
                className={`h-[30px] px-widget flex items-center gap-xs font-label text-label-md cursor-pointer whitespace-nowrap ${
                  mapDimension === '3d'
                    ? 'bg-primary text-on-primary'
                    : 'text-text-secondary hover:bg-surface-hover'
                }`}
              >
                <Box className="w-[14px] h-[14px]" aria-hidden="true" />
                <span>سه بعدی</span>
              </button>
            </div>

            <button type="button" onClick={()=>setControlRoomOpen(true)} className="h-[30px] px-widget rounded-sm border border-border-input bg-surface flex items-center gap-xs font-label text-label-md"><Maximize className="w-[14px] h-[14px]"/> اتاق فرمان</button>
            <button type="button" onClick={()=>setComparisonOpen(true)} className="h-[30px] px-widget rounded-sm border border-border-input bg-surface flex items-center gap-xs font-label text-label-md">مقایسه تاریخی</button>
            {import.meta.env.DEV&&<button type="button" onClick={()=>setBenchmarkOpen(true)} className="h-[30px] px-widget rounded-sm border border-border-input bg-surface font-label text-label-md">تست رندر DEV</button>}
            {/* Live Tracking Scope: All Vehicles vs Follow Vehicle */}
            <div
              className="inline-flex rounded-sm border border-border-input overflow-hidden bg-surface-secondary"
              role="group"
              aria-label="حالت نمایش ناوگان"
            >
              <button
                type="button"
                onClick={() => {
                  setTrackingScope('all');
                  mapHandleRef.current?.fitAll();
                }}
                className={`h-[30px] px-widget flex items-center gap-xs font-label text-label-md cursor-pointer whitespace-nowrap ${
                  trackingScope === 'all'
                    ? 'bg-primary-action text-on-primary-action'
                    : 'text-text-secondary hover:bg-surface-hover'
                }`}
              >
                <Users className="w-[14px] h-[14px]" aria-hidden="true" />
                <span>نمایش همه خودروها</span>
              </button>
              <button
                type="button"
                onClick={handleFollowMovingVehicle}
                className={`h-[30px] px-widget flex items-center gap-xs font-label text-label-md cursor-pointer whitespace-nowrap ${
                  trackingScope === 'follow'
                    ? 'bg-primary-action text-on-primary-action'
                    : 'text-text-secondary hover:bg-surface-hover'
                }`}
              >
                <Crosshair className="w-[14px] h-[14px]" aria-hidden="true" />
                <span>دنبال کردن خودرو</span>
              </button>
            </div>

            {/* Clean Layers & Live Stream Popover */}
            <div ref={layersMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setLayersMenuOpen((p) => !p)}
                className={`h-[30px] px-widget rounded-sm border flex items-center gap-xs font-label text-label-md cursor-pointer whitespace-nowrap ${
                  layersMenuOpen
                    ? 'bg-primary-light text-primary border-primary-action/40'
                    : 'bg-surface text-text-primary border-border-input hover:bg-surface-hover'
                }`}
              >
                <SlidersHorizontal className="w-[14px] h-[14px] text-primary-action" aria-hidden="true" />
                <span>لایه‌ها و پخش زنده</span>
              </button>

              {layersMenuOpen && (
                <div className="absolute left-0 top-9 w-[230px] bg-surface border border-border-standard rounded-sm shadow-md z-[500] p-sm space-y-sm">
                  <div className="font-label text-label-sm text-text-secondary border-b border-border-divider pb-xs">
                    تنظیمات نقشه اسکله شهید رجایی
                  </div>
                  <label className="flex items-center justify-between font-body text-body-md cursor-pointer">
                    <span>نمایش مناطق عملیاتی</span>
                    <input
                      type="checkbox"
                      checked={showZones}
                      onChange={(e) => setShowZones(e.target.checked)}
                      className="rounded-sm border-border-input text-primary-action"
                    />
                  </label>
                  <label className="flex items-center justify-between font-body text-body-md cursor-pointer">
                    <span>نمایش ترافیک مسیرها</span>
                    <input
                      type="checkbox"
                      checked={showTraffic}
                      onChange={(e) => setShowTraffic(e.target.checked)}
                      className="rounded-sm border-border-input text-primary-action"
                    />
                  </label>
                  <label className="flex items-center justify-between font-body text-body-md cursor-pointer">
                    <span>نمایش مسیر خودروی انتخابی</span>
                    <input
                      type="checkbox"
                      checked={showRoute}
                      onChange={(e) => setShowRoute(e.target.checked)}
                      className="rounded-sm border-border-input text-primary-action"
                    />
                  </label>
                  <div className="pt-xs border-t border-border-divider space-y-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-body text-body-md">بروزرسانی زنده</span>
                      <button
                        type="button"
                        onClick={onToggleLiveStreaming}
                        className={`h-[26px] px-sm rounded-sm flex items-center gap-1 font-label text-label-sm cursor-pointer ${
                          isLiveStreaming
                            ? 'bg-success text-on-success'
                            : 'bg-surface-secondary text-text-secondary border border-border-input'
                        }`}
                      >
                        {isLiveStreaming ? (
                          <>
                            <Pause className="w-[12px] h-[12px]" aria-hidden="true" />
                            <span>فعال</span>
                          </>
                        ) : (
                          <>
                            <Play className="w-[12px] h-[12px]" aria-hidden="true" />
                            <span>متوقف</span>
                          </>
                        )}
                      </button>
                    </div>
                    <div className="flex items-center justify-between font-label text-label-sm text-text-secondary">
                      <span>آخرین دریافت</span>
                      <span dir="ltr" className="font-code tabular-nums">
                        {lastRefreshTime.split(' ')[1] || '14:30:12'}
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() =>
                onNavigate('reports', { navId: 'mod:reports' })
              }
              title="گزارش‌گیری پیشرفته و خروجی اکسل ترددها"
              className="h-[30px] px-sm rounded-sm bg-surface text-text-primary border border-border-input hover:bg-surface-hover flex items-center gap-xs font-label text-label-md cursor-pointer whitespace-nowrap"
            >
              <FileSpreadsheet className="w-[14px] h-[14px] text-success" aria-hidden="true" />
              <span>گزارش و اکسل</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onRefresh();
                onNotify('موقعیت زنده ناوگان در اسکله شهید رجایی به‌روزرسانی شد.');
              }}
              aria-label="تازه‌سازی"
              className="inline-flex items-center justify-center w-[30px] h-[30px] rounded-sm bg-surface text-text-primary border border-border-input hover:bg-surface-hover cursor-pointer"
            >
              <RefreshCw className="w-[14px] h-[14px]" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* MAIN WORKSPACE: COLLAPSIBLE RIGHT PANEL (296px) + MAP + COLLAPSIBLE TELEMETRY */}
        <div className="flex-1 flex flex-col lg:flex-row min-h-0">
          {/* RIGHT PANEL */}
          {fleetPanelVisible && (
          <section
            aria-label="پنل ناوگان و رویدادها"
            className="w-full lg:w-[296px] bg-surface border-l border-border-standard flex flex-col shrink-0 max-h-[320px] lg:max-h-none"
          >
            <div className="flex items-stretch bg-surface-secondary border-b border-border-standard">
              <div role="tablist" className="grid grid-cols-4 flex-1 text-center">
                {[
                  { id: 'vehicles' as RightPanelTab, label: 'کشنده‌ها' },
                  { id: 'events' as RightPanelTab, label: `رویداد (${toPersianDigits(alerts.length)})` },
                  { id: 'zones' as RightPanelTab, label: 'مناطق' },
                  { id: 'history' as RightPanelTab, label: 'تاریخچه' },
                ].map((t) => (
                  <button
                    key={t.id}
                    role="tab"
                    aria-selected={rightTab === t.id}
                    onClick={() => setRightTab(t.id)}
                    className={`py-sm border-b-2 font-label text-label-sm cursor-pointer whitespace-nowrap ${
                      rightTab === t.id
                        ? 'border-primary-action text-primary font-medium'
                        : 'border-transparent text-text-secondary hover:text-text-primary'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setFleetPanelVisible(false)}
                aria-label="مخفی‌سازی پنل لیست کشنده‌ها"
                title="مخفی‌سازی پنل"
                className="w-[30px] shrink-0 border-r border-border-divider flex items-center justify-center text-text-secondary hover:text-text-primary hover:bg-surface-hover cursor-pointer"
              >
                <PanelRightClose className="w-[14px] h-[14px]" aria-hidden="true" />
              </button>
            </div>

            {/* Tab 1: Vehicles Tree */}
            {rightTab === 'vehicles' && (
              <div className="flex-1 flex flex-col min-h-0">
                <div className="p-sm border-b border-border-divider space-y-xs bg-surface-secondary">
                  <div className="flex items-center gap-xs">
                    <input
                      type="search"
                      value={panelSearch}
                      onChange={(e) => setPanelSearch(e.target.value)}
                      placeholder="جست‌وجوی کد خودرو یا راننده..."
                      className="flex-1 h-[28px] px-sm rounded-sm border border-border-input bg-surface font-body text-body-md focus:border-border-focus focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setSortBySpeed((p) => !p)}
                      aria-label="مرتب‌سازی"
                      title={sortBySpeed ? 'مرتب‌سازی پیش‌فرض' : 'مرتب‌سازی بر اساس سرعت'}
                      className={`w-[28px] h-[28px] rounded-sm border flex items-center justify-center cursor-pointer ${
                        sortBySpeed
                          ? 'border-primary-action bg-primary-light text-primary'
                          : 'border-border-input bg-surface text-text-secondary'
                      }`}
                    >
                      <ArrowUpDown className="w-[14px] h-[14px]" aria-hidden="true" />
                    </button>
                  </div>
                  <div className="flex items-center justify-between font-label text-label-sm text-text-secondary">
                    <label className="flex items-center gap-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectAllChecked}
                        onChange={(e) => handleToggleSelectAll(e.target.checked)}
                        className="rounded-sm border-border-input text-primary-action"
                      />
                      همه
                    </label>
                    <label className="flex items-center gap-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={onlyOnline}
                        onChange={(e) => setOnlyOnline(e.target.checked)}
                        className="rounded-sm border-border-input text-primary-action"
                      />
                      آنلاین
                    </label>
                    <label className="flex items-center gap-xs cursor-pointer text-critical">
                      <input
                        type="checkbox"
                        checked={onlyCritical}
                        onChange={(e) => setOnlyCritical(e.target.checked)}
                        className="rounded-sm border-border-input text-critical"
                      />
                      بحرانی
                    </label>
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto divide-y divide-border-divider">
                  {dynamicGroups.length === 0 ? (
                    <div className="p-md text-center space-y-sm">
                      <div className="font-label text-label-md text-text-primary">
                        خودرویی در فهرست فعلی بارگذاری نشده است
                      </div>
                      <p className="font-body text-label-sm text-text-secondary">
                        برای دریافت ناوگان مجاز از RADPOO یا بارگذاری اسنپ‌شات JSON معتبر اقدام کنید.
                      </p>
                      <button
                        type="button"
                        onClick={() => onNavigate('radpoo', { navId: 'mod:radpoo' })}
                        className="h-[28px] px-sm rounded-sm bg-primary-action text-on-primary-action font-label text-label-sm cursor-pointer"
                      >
                        بازکردن اتصال RADPOO
                      </button>
                    </div>
                  ) : (
                  dynamicGroups.map((group) => {
                    const groupVehicles = filteredVehicles.filter(
                      (v) => v.contractorId === group.id
                    );
                    if (
                      contractorFilter !== 'all' &&
                      contractorFilter !== group.id
                    ) {
                      return null;
                    }
                    const isExpanded =
                      expandedGroups[group.id] !== false ||
                      (groupVehicles.length > 0 &&
                        (panelSearch !== '' || statusFilter !== 'all'));

                    return (
                      <div key={group.id}>
                        <button
                          type="button"
                          onClick={() => toggleGroup(group.id)}
                          className="w-full px-sm py-sm bg-surface-table-header flex items-center justify-between font-label text-label-md text-text-primary cursor-pointer hover:bg-surface-hover"
                        >
                          <div className="flex items-center gap-xs">
                            {isExpanded ? (
                              <ChevronDown className="w-[14px] h-[14px]" aria-hidden="true" />
                            ) : (
                              <ChevronLeft className="w-[14px] h-[14px]" aria-hidden="true" />
                            )}
                            <span>
                              {group.name} ({toPersianDigits(group.totalCount)})
                            </span>
                          </div>
                          <span className="font-label text-label-sm text-text-secondary">
                            {toPersianDigits(group.movingCount)} حرکت
                          </span>
                        </button>

                        {isExpanded && (
                          <div className="divide-y divide-border-divider">
                            {groupVehicles.length === 0 ? (
                              <div className="px-md py-sm text-label-sm text-text-muted">
                                خودرویی با فیلتر فعلی نیست
                              </div>
                            ) : (
                              groupVehicles.map((v) => {
                                const isSelected = selectedVehicle ? v.id === selectedVehicle.id : false;
                                const dotColor =
                                  v.status === 'moving'
                                    ? 'bg-success'
                                    : v.status === 'idling'
                                    ? 'bg-idling'
                                    : v.status === 'stopped'
                                    ? 'bg-warning'
                                    : 'bg-offline';

                                return (
                                  <div
                                    key={v.id}
                                    onClick={() => {
                                      onSelectVehicle(v.id);
                                      setPopupOpen(true);
                                    }}
                                    className={`px-sm py-sm flex items-center justify-between cursor-pointer transition-colors ${
                                      isSelected
                                        ? 'bg-surface-selected'
                                        : 'hover:bg-surface-hover'
                                    }`}
                                  >
                                    <div className="flex items-center gap-xs min-w-0">
                                      <input
                                        type="checkbox"
                                        checked={!hiddenVehicles[v.id]}
                                        onClick={(e) => e.stopPropagation()}
                                        onChange={(e) => {
                                          setHiddenVehicles((prev) => ({
                                            ...prev,
                                            [v.id]: !e.target.checked,
                                          }));
                                        }}
                                        className="rounded-sm border-border-input text-primary-action"
                                      />
                                      <span className={`w-2 h-2 rounded-full shrink-0 ${dotColor}`} />
                                      {v.vehicleType === 'sedan' ? (
                                        <Car
                                          className={`w-[14px] h-[14px] shrink-0 ${
                                            isSelected ? 'text-primary' : 'text-primary-action'
                                          }`}
                                          aria-hidden="true"
                                        />
                                      ) : (
                                        <Truck
                                          className={`w-[14px] h-[14px] shrink-0 ${
                                            isSelected ? 'text-primary' : 'text-text-secondary'
                                          }`}
                                          aria-hidden="true"
                                        />
                                      )}
                                      <div className="min-w-0">
                                        <div className="flex items-center gap-xs">
                                          <span
                                            dir="ltr"
                                            className={`font-code text-code-sm ${
                                              isSelected
                                                ? 'text-primary font-semibold'
                                                : 'text-text-primary'
                                            }`}
                                          >
                                            {v.code}
                                          </span>
                                          {v.liveAlarmType === 'road_stop_5m' && (
                                            <span className="px-1 rounded-sm bg-warning-container text-on-warning-container font-label text-[10px]">
                                              توقف +{toPersianDigits(v.roadStopMinutes ?? 5)}د
                                            </span>
                                          )}
                                          {v.liveAlarmType === 'off_route' && (
                                            <span className="px-1 rounded-sm bg-critical text-on-critical font-label text-[10px]">
                                              خروج مسیر
                                            </span>
                                          )}
                                          {v.liveAlarmType !== 'off_route' &&
                                            v.liveAlarmType !== 'road_stop_5m' &&
                                            v.alertCount > 0 && (
                                              <span className="px-1 rounded-sm bg-critical text-on-critical font-label text-[10px]">
                                                {toPersianDigits(v.alertCount)}
                                              </span>
                                            )}
                                        </div>
                                        <div className="font-label text-label-sm text-text-secondary truncate">
                                          {v.vehicleType === 'sedan' ? 'سواری • ' : ''}
                                          {v.currentZoneName}
                                        </div>
                                      </div>
                                    </div>
                                    <div className="text-left tabular-nums shrink-0">
                                      <div
                                        dir="ltr"
                                        className={`font-code text-code-xs ${
                                          v.status === 'moving'
                                            ? 'text-success font-medium'
                                            : 'text-text-secondary'
                                        }`}
                                      >
                                        {v.status === 'offline' ? 'آفلاین' : `${v.speedKmh} km/h`}
                                      </div>
                                    </div>
                                  </div>
                                );
                              })
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })
                  )}
                </div>
              </div>
            )}

            {/* Tab 2: Events List */}
            {rightTab === 'events' && (
              <div className="flex-1 overflow-y-auto divide-y divide-border-divider">
                {alerts.map((alert) => (
                  <button
                    key={alert.id}
                    type="button"
                    onClick={() => {
                      const v = vehicles.find((item) => item.code === alert.vehicleCode);
                      if (v) {
                        onSelectVehicle(v.id);
                        setTrackingScope('follow');
                        setPopupOpen(true);
                      }
                    }}
                    className={`w-full text-right p-sm hover:bg-surface-hover cursor-pointer block ${
                      alert.severity === 'critical' ? 'bg-critical-container/35' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between mb-xs">
                      <span dir="ltr" className="font-code text-code-sm text-primary-action font-semibold">
                        {alert.vehicleCode}
                      </span>
                      <span dir="ltr" className="font-code text-code-xs text-text-secondary">
                        {alert.time}
                      </span>
                    </div>
                    <div
                      className={`font-label text-label-md ${
                        alert.severity === 'critical'
                          ? 'text-on-critical-container'
                          : 'text-text-primary'
                      }`}
                    >
                      {alert.title}
                    </div>
                  </button>
                ))}
              </div>
            )}

            {/* Tab 3: Zones List */}
            {rightTab === 'zones' && (
              <div className="flex-1 overflow-y-auto divide-y divide-border-divider">
                {TERMINAL_ZONES.map((z) => (
                  <button
                    key={z.id}
                    type="button"
                    onClick={() => {
                      setShowZones(true);
                      setHighlightedZoneId(z.id);
                    }}
                    className={`w-full text-right p-sm hover:bg-surface-hover cursor-pointer block ${
                      highlightedZoneId === z.id ? 'bg-surface-selected' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-label text-label-md text-text-primary">{z.name}</span>
                      <span className="font-label text-label-sm text-primary-action tabular-nums">
                        {toPersianDigits(z.vehicleCount)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between mt-xs font-label text-label-sm text-text-secondary">
                      <span>انتظار: {toPersianDigits(z.avgWaitMinutes)} د</span>
                      <span>سقف: {toPersianDigits(z.speedLimitKmh)} km/h</span>
                    </div>
                  </button>
                ))}
              </div>
            )}

            {/* Tab 4: History / Provider Verification */}
            {rightTab === 'history' && (
              <div className="flex-1 flex flex-col min-h-0">
                <div className="p-sm border-b border-border-divider bg-surface-secondary space-y-xs">
                  <button
                    type="button"
                    onClick={() => onNavigate('reports', { navId: 'mod:reports' })}
                    className="w-full h-[30px] px-sm rounded-sm bg-success text-on-success hover:opacity-95 flex items-center justify-center gap-xs font-label text-label-sm cursor-pointer"
                  >
                    <FileSpreadsheet className="w-[14px] h-[14px]" aria-hidden="true" />
                    <span>گزارش پیشرفته و خروجی اکسل (.xlsx)</span>
                  </button>
                  <div className="font-body text-[11px] text-text-secondary">
                    وضعیت تاریخچه (OBJECT_GET_MESSAGES):{' '}
                    <span className="font-medium text-text-primary">
                      {radpooState?.historyStatus.kpisEnabled
                        ? 'داده تاریخی تاییدشده'
                        : 'شاخص‌های تاریخی غیرفعال (تست‌نشده یا بدون رکورد)'}
                    </span>
                  </div>
                </div>
                <div className="flex-1 overflow-y-auto divide-y divide-border-divider">
                  {(radpooState?.apiTestLog ?? []).length === 0 ? (
                    <div className="p-md text-label-sm text-text-muted text-center">
                      لاگ درخواست تاریخی ثبت نشده است.
                    </div>
                  ) : (
                    (radpooState?.apiTestLog ?? []).slice(0, 8).map((entry) => (
                      <div key={entry.id} className="p-sm space-y-[2px]">
                        <div className="flex items-center justify-between">
                          <span dir="ltr" className="font-code text-code-xs text-primary-action font-medium">
                            {entry.command}
                          </span>
                          <span dir="ltr" className="font-code text-[10px] text-text-muted">
                            {entry.timestamp.slice(0, 16).replace('T', ' ')}
                          </span>
                        </div>
                        <div className="font-body text-label-sm text-text-secondary">
                          {entry.note}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </section>
          )}

          {/* CENTER/LEFT: DOMINANT LIVE MAP + CLEAN COLLAPSIBLE TELEMETRY */}
          <div className="flex-1 flex flex-col min-w-0">
            <div className="relative flex-1 bg-surface-app overflow-hidden min-h-[420px]">
              {mapDimension === '2d' ? (
                <ShahidRajaee2DMap
                  ref={mapHandleRef}
                  vehicles={visibleMapVehicles}
                  selectedVehicle={selectedVehicle}
                  trackingScope={trackingScope}
                  showZones={showZones}
                  showTraffic={showTraffic}
                  showRoute={showRoute}
                  highlightedZoneId={highlightedZoneId}
                  measureMode={measureMode}
                  onSelectVehicle={(id) => {
                    onSelectVehicle(id);
                    setPopupOpen(true);
                  }}
                  onMeasuredMetersChange={setMeasuredMeters}
                />
              ) : mapDimension === '2.5d' ? (
                <CompactFleetView ref={mapHandleRef} vehicles={visibleMapVehicles} selectedVehicle={selectedVehicle} trackingScope={trackingScope} onSelectVehicle={(id)=>{onSelectVehicle(id);setPopupOpen(true);}} onFallback={()=>setMapDimension('2d')} />
              ) : (
                <ShahidRajaee3DMap
                  ref={mapHandleRef}
                  vehicles={visibleMapVehicles}
                  selectedVehicle={selectedVehicle}
                  trackingScope={trackingScope}
                  showZones={showZones}
                  showTraffic={showTraffic}
                  showRoute={showRoute}
                  highlightedZoneId={highlightedZoneId}
                  measureMode={measureMode}
                  onSelectVehicle={(id) => {
                    onSelectVehicle(id);
                    setPopupOpen(true);
                  }}
                  onMeasuredMetersChange={setMeasuredMeters}
                />
              )}

              {/* Subtle Top-Right Mode Bar + Wave Alarm Legend + Panel Restore */}
              <div className="absolute top-sm right-sm z-[450] flex flex-wrap items-center gap-xs bg-surface border border-border-standard rounded-sm px-sm py-[5px] shadow-sm font-label text-label-sm">
                {!fleetPanelVisible && (
                  <>
                    <button
                      type="button"
                      onClick={() => setFleetPanelVisible(true)}
                      className="inline-flex items-center gap-1 text-primary-action hover:underline font-medium cursor-pointer"
                      title="نمایش لیست کشنده‌ها و تاریخچه"
                    >
                      <PanelRightOpen className="w-[13px] h-[13px]" aria-hidden="true" />
                      <span>نمایش لیست</span>
                    </button>
                    <span className="text-text-muted">·</span>
                  </>
                )}
                <span className="inline-flex items-center gap-1 font-medium text-primary">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      isLiveStreaming ? 'bg-success animate-pulse' : 'bg-offline'
                    }`}
                  />
                  <span>{mapDimension === '2.5d' ? 'نمای سبک · داده موجود' : mapDimension === '3d' ? 'سه بعدی · داده موجود' : 'دو بعدی · داده موجود'}</span>
                </span>
                <span className="text-text-muted">·</span>
                {trackingScope === 'all' ? (
                  <span className="text-text-secondary tabular-nums">
                    همه خودروها ({toPersianDigits(movingVehiclesCount)} در حرکت)
                  </span>
                ) : (
                  <span className="text-text-secondary">
                    دنبال کردن{' '}
                    <strong dir="ltr" className="font-code text-primary-action">
                      {selectedVehicle?.code ?? '—'}
                    </strong>
                  </span>
                )}
                <span className="text-text-muted">·</span>
                <span className="inline-flex items-center gap-1 text-text-secondary">
                  <span className="w-2 h-2 rounded-full bg-[#EAB308]" />
                  <span>توقف جاده &gt;۵د</span>
                </span>
                <span className="inline-flex items-center gap-1 text-text-secondary">
                  <span className="w-2 h-2 rounded-full bg-[#EF4444]" />
                  <span>خروج مسیر / خطا</span>
                </span>
              </div>

              {(vehicles.length === 0 ||
                radpooState?.isHistoricalSnapshot ||
                radpooState?.connectionMode === 'connectivity_error' ||
                radpooState?.connectionMode === 'not_configured') && (
                <div className="absolute bottom-sm right-1/2 translate-x-1/2 z-[450] bg-surface/95 border border-border-standard rounded-sm px-md py-xs shadow-sm flex flex-wrap items-center gap-sm font-label text-label-sm">
                  <span
                    className={
                      radpooState?.isHistoricalSnapshot
                        ? 'text-warning font-medium'
                        : radpooState?.connectionMode === 'connectivity_error'
                        ? 'text-critical font-medium'
                        : 'text-text-primary'
                    }
                  >
                    {radpooState?.isHistoricalSnapshot
                      ? 'توجه: نقشه در حال نمایش اسنپ‌شات تاریخی (غیرزنده) است'
                      : vehicles.length === 0
                      ? 'ناوگان واقعی RADPOO هنوز همگام‌سازی نشده یا کلید API در سرور تنظیم نشده است'
                      : `وضعیت اتصال RADPOO: ${radpooState?.dataSourceLabel}`}
                  </span>
                  <button
                    type="button"
                    onClick={() => onNavigate('radpoo', { navId: 'mod:radpoo' })}
                    className="px-sm py-[2px] rounded-sm bg-primary-action text-on-primary-action hover:bg-primary-hover cursor-pointer"
                  >
                    مدیریت اتصال / بارگذاری JSON
                  </button>
                </div>
              )}

              {/* Clean Floating Zoom & Fit Controls (Top Left) */}
              <div className="absolute top-sm left-sm flex flex-col gap-xs z-[450]">
                <div className="bg-surface border border-border-standard rounded-sm flex flex-col divide-y divide-border-divider shadow-sm">
                  <button
                    type="button"
                    onClick={() => mapHandleRef.current?.zoomIn()}
                    aria-label="بزرگ‌نمایی"
                    className="w-[30px] h-[30px] flex items-center justify-center hover:bg-surface-hover text-text-primary cursor-pointer"
                  >
                    <Plus className="w-[15px] h-[15px]" />
                  </button>
                  <button
                    type="button"
                    onClick={() => mapHandleRef.current?.zoomOut()}
                    aria-label="کوچک‌نمایی"
                    className="w-[30px] h-[30px] flex items-center justify-center hover:bg-surface-hover text-text-primary cursor-pointer"
                  >
                    <Minus className="w-[15px] h-[15px]" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTrackingScope('all');
                      setHighlightedZoneId(null);
                      mapHandleRef.current?.fitAll();
                    }}
                    aria-label="نمایش همه خودروها"
                    title="نمای کامل اسکله شهید رجایی"
                    className="w-[30px] h-[30px] flex items-center justify-center hover:bg-surface-hover text-text-primary cursor-pointer"
                  >
                    <Maximize className="w-[15px] h-[15px]" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowZones((p) => !p)}
                    aria-label="مناطق اسکله"
                    title="مناطق اسکله"
                    className={`w-[30px] h-[30px] flex items-center justify-center hover:bg-surface-hover cursor-pointer ${
                      showZones ? 'text-primary-action' : 'text-text-primary'
                    }`}
                  >
                    <Layers className="w-[15px] h-[15px]" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMeasureMode((p) => !p);
                      setMeasuredMeters(null);
                    }}
                    aria-label="اندازه‌گیری فاصله"
                    title="اندازه‌گیری فاصله"
                    className={`w-[30px] h-[30px] flex items-center justify-center hover:bg-surface-hover cursor-pointer ${
                      measureMode ? 'bg-primary-light text-primary' : 'text-text-primary'
                    }`}
                  >
                    <Ruler className="w-[15px] h-[15px]" />
                  </button>
                </div>
              </div>

              {measureMode && (
                <div className="absolute bottom-sm left-sm bg-primary-dark text-on-primary px-sm py-xs rounded-sm text-label-sm z-[450] shadow-sm">
                  {measuredMeters !== null
                    ? `فاصله واقعی: ${toPersianDigits(measuredMeters)} متر`
                    : 'دو نقطه روی نقشه انتخاب کنید'}
                </div>
              )}

              {/* COMPACT ANCHORED VEHICLE POPUP (Shown only when user selects/clicks a vehicle) */}
              {popupOpen && selectedVehicle && (
                <div className="absolute top-[50px] right-sm w-[285px] bg-surface border border-border-standard rounded-sm shadow-md z-[450]">
                  <div className="px-sm py-xs bg-primary text-on-primary flex items-center justify-between rounded-t-sm">
                    <div className="flex items-center gap-xs">
                      <span dir="ltr" className="font-code text-code-sm font-semibold">
                        {selectedVehicle.code}
                      </span>
                      {selectedVehicle.hasCriticalAlert && (
                        <span className="px-1 py-[1px] rounded-sm bg-critical text-on-critical font-label text-[10px]">
                          بحرانی
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setPopupOpen(false)}
                      aria-label="بستن پنجره"
                      className="text-primary-light hover:text-on-primary cursor-pointer"
                    >
                      <X className="w-[15px] h-[15px]" />
                    </button>
                  </div>

                  <div className="p-sm grid grid-cols-2 gap-x-sm gap-y-[6px] font-body text-label-sm">
                    <div>
                      <span className="text-text-secondary">پیمانکار:</span>{' '}
                      {selectedVehicle.contractorName}
                    </div>
                    <div>
                      <span className="text-text-secondary">راننده:</span>{' '}
                      {selectedVehicle.driverName}
                    </div>
                    <div>
                      <span className="text-text-secondary">نوع / وضعیت:</span>{' '}
                      <span className="font-label text-primary">
                        {selectedVehicle.vehicleType === 'sedan' ? 'سواری' : 'کشنده'} ·{' '}
                        {getStatusLabel(selectedVehicle.status)}
                      </span>
                    </div>
                    <div>
                      <span className="text-text-secondary">سرعت:</span>{' '}
                      <span dir="ltr" className="font-code">
                        {selectedVehicle.speedKmh} km/h
                      </span>
                    </div>
                    <div className="col-span-2 truncate">
                      <span className="text-text-secondary">موقعیت:</span>{' '}
                      {selectedVehicle.currentZoneName}
                    </div>
                    {selectedVehicle.liveAlarmType === 'road_stop_5m' && (
                      <div className="col-span-2 px-xs py-[3px] rounded-sm bg-warning-container text-on-warning-container font-label text-label-sm">
                        آلارم زرد: توقف در جاده به مدت{' '}
                        {toPersianDigits(selectedVehicle.roadStopMinutes ?? 6)} دقیقه
                      </div>
                    )}
                    {selectedVehicle.liveAlarmType === 'off_route' && (
                      <div className="col-span-2 px-xs py-[3px] rounded-sm bg-critical-container text-on-critical-container font-label text-label-sm">
                        آلارم قرمز: خروج از مسیر متعارف (
                        {toPersianDigits(selectedVehicle.offRouteMeters ?? 50)} متر)
                      </div>
                    )}
                  </div>

                  <div className="p-xs bg-surface-secondary flex flex-wrap gap-1 border-t border-border-divider">
                    <button
                      type="button"
                      onClick={() =>
                        setTrackingScope((prev) => (prev === 'follow' ? 'all' : 'follow'))
                      }
                      className={`px-sm py-[3px] rounded-sm font-label text-label-sm cursor-pointer ${
                        trackingScope === 'follow'
                          ? 'bg-primary-action text-on-primary-action'
                          : 'bg-surface border border-border-input hover:bg-surface-hover'
                      }`}
                    >
                      {trackingScope === 'follow' ? 'نمایش همه' : 'دنبال کردن'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onNavigate('vehicle360', {
                          vehicleId: selectedVehicle.id,
                          navId: 'fleet:vehicles',
                        })
                      }
                      className="px-sm py-[3px] rounded-sm bg-primary text-on-primary font-label text-label-sm hover:bg-primary-hover cursor-pointer"
                    >
                      پرونده خودرو
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onNavigate('telemetry', {
                          vehicleId: selectedVehicle.id,
                          navId: 'mod:telemetry',
                        })
                      }
                      className="inline-flex items-center gap-1 px-sm py-[3px] rounded-sm bg-surface border border-border-input font-label text-label-sm text-primary-action hover:bg-primary-light cursor-pointer"
                    >
                      <Gauge className="w-[12px] h-[12px]" aria-hidden="true" />
                      <span>گیج‌ها</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenInspectionModal(selectedVehicle)}
                      className="px-sm py-[3px] rounded-sm bg-surface border border-border-input font-label text-label-sm hover:bg-surface-hover cursor-pointer"
                    >
                      بررسی فنی
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* COLLAPSIBLE BOTTOM TELEMETRY PANEL (Starts collapsed in Map View so map fills viewport) */}
            <section
              aria-label="پنل تله‌متری خودرو"
              className={`${
                telemetryCollapsed ? 'h-[36px]' : 'h-[175px]'
              } bg-surface border-t border-border-standard flex flex-col shrink-0 transition-all duration-panel-slide`}
            >
              <div className="flex items-center justify-between px-sm bg-surface-secondary border-b border-border-standard h-[36px] shrink-0">
                <div role="tablist" className="flex items-center gap-xs overflow-x-auto">
                  {[
                    { id: 'engine' as TelemetryTab, label: 'برق و سلامت ردیاب' },
                    { id: 'fuel' as TelemetryTab, label: 'سوخت (غیرفعال)' },
                    { id: 'gps' as TelemetryTab, label: 'GPS و دقت' },
                    {
                      id: 'alerts' as TelemetryTab,
                      label: `هشدارها (${toPersianDigits(selectedVehicle?.alertCount ?? 0)})`,
                    },
                    { id: 'history' as TelemetryTab, label: 'تاریخچه و تازگی' },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      role="tab"
                      aria-selected={telemetryTab === tab.id}
                      onClick={() => {
                        setTelemetryTab(tab.id);
                        if (telemetryCollapsed) setTelemetryCollapsed(false);
                      }}
                      className={`px-sm py-[6px] border-b-2 font-label text-label-sm cursor-pointer whitespace-nowrap ${
                        telemetryTab === tab.id && !telemetryCollapsed
                          ? 'border-primary-action text-primary font-medium'
                          : 'border-transparent text-text-secondary hover:text-text-primary'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-sm font-label text-label-sm text-text-secondary shrink-0">
                  <span>
                    خودرو:{' '}
                    <strong dir="ltr" className="font-code text-primary">
                      {selectedVehicle?.code ?? 'انتخاب‌نشده'}
                    </strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => setTelemetryCollapsed((p) => !p)}
                    aria-label="تغییر اندازه پنل"
                    className="text-text-secondary hover:text-text-primary cursor-pointer"
                  >
                    {telemetryCollapsed ? (
                      <ChevronUp className="w-[16px] h-[16px]" />
                    ) : (
                      <ChevronDown className="w-[16px] h-[16px]" />
                    )}
                  </button>
                </div>
              </div>

              {!telemetryCollapsed && (
                <div className="flex-1 overflow-y-auto p-sm">
                  {!selectedVehicle ? (
                    <div className="p-sm text-label-sm text-text-secondary">
                      خودرویی انتخاب نشده است. برای مشاهده تله‌متری، از پنل اتصال RADPOO داده‌های واقعی را همگام‌سازی کنید.
                    </div>
                  ) : telemetryTab === 'engine' ? (
                    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-sm">
                      <div className="p-sm border border-border-divider rounded-sm bg-surface-secondary">
                        <div className="font-label text-label-sm text-text-secondary">
                          ولتاژ خارجی (io66)
                        </div>
                        <div dir="ltr" className="font-code text-headline-sm font-semibold text-text-primary mt-xs">
                          {selectedVehicle.radpoo?.electrical.externalVoltage.value !== null &&
                          selectedVehicle.radpoo?.electrical.externalVoltage.value !== undefined
                            ? `${selectedVehicle.radpoo.electrical.externalVoltage.value} ${selectedVehicle.radpoo.electrical.externalVoltage.unit ?? 'raw'}`
                            : 'ناموجود'}
                        </div>
                      </div>

                      <div className="p-sm border border-border-divider rounded-sm bg-surface-secondary">
                        <div className="font-label text-label-sm text-text-secondary">
                          باتری داخلی ردیاب (io113)
                        </div>
                        <div dir="ltr" className="font-code text-headline-sm text-text-primary font-semibold mt-xs">
                          {selectedVehicle.radpoo?.electrical.trackerBatteryPct.value !== null &&
                          selectedVehicle.radpoo?.electrical.trackerBatteryPct.value !== undefined
                            ? `${selectedVehicle.radpoo.electrical.trackerBatteryPct.value}٪`
                            : 'ناموجود'}
                        </div>
                      </div>

                      <div className="p-sm border border-border-divider rounded-sm bg-surface-secondary">
                        <div className="font-label text-label-sm text-text-secondary">
                          ولتاژ باتری ردیاب (io67)
                        </div>
                        <div dir="ltr" className="font-code text-headline-sm text-text-primary font-semibold mt-xs">
                          {selectedVehicle.radpoo?.electrical.internalBatteryVoltage.value !== null &&
                          selectedVehicle.radpoo?.electrical.internalBatteryVoltage.value !== undefined
                            ? `${selectedVehicle.radpoo.electrical.internalBatteryVoltage.value} ${selectedVehicle.radpoo.electrical.internalBatteryVoltage.unit ?? 'raw'}`
                            : 'ناموجود'}
                        </div>
                      </div>

                      <div className="p-sm border border-border-divider rounded-sm bg-surface-secondary">
                        <div className="font-label text-label-sm text-text-secondary">
                          سوئیچ / احتراق (io239)
                        </div>
                        <div className="font-label text-label-md text-text-primary font-semibold mt-xs">
                          {selectedVehicle.radpoo?.electrical.ignition.value === 1
                            ? 'روشن (اثبات روشن‌بودن موتور نیست)'
                            : selectedVehicle.radpoo?.electrical.ignition.value === 0
                            ? 'خاموش'
                            : 'ناموجود'}
                        </div>
                      </div>

                      <div className="p-sm border border-border-divider rounded-sm bg-surface-secondary">
                        <div className="font-label text-label-sm text-text-secondary">
                          کیلومترشمار / کارکرد
                        </div>
                        <div dir="ltr" className="font-code text-code-sm text-text-primary font-semibold mt-xs">
                          {selectedVehicle.telemetry.odometerKm !== null
                            ? `${selectedVehicle.telemetry.odometerKm} km`
                            : selectedVehicle.radpoo?.odometerRaw !== null &&
                              selectedVehicle.radpoo?.odometerRaw !== undefined
                            ? `${selectedVehicle.radpoo.odometerRaw} (واحد تاییدنشده)`
                            : 'ناموجود'}
                        </div>
                      </div>

                      <div className="p-sm border border-border-divider rounded-sm bg-surface-secondary">
                        <div className="font-label text-label-sm text-text-secondary">
                          دور موتور / حرارت / روغن CANbus
                        </div>
                        <div className="font-label text-label-sm text-text-muted mt-xs">
                          غیرفعال (عدم ارائه از RADPOO)
                        </div>
                      </div>
                    </div>
                  ) : telemetryTab === 'fuel' ? (
                    <div className="p-sm border border-warning/40 bg-warning-container/40 rounded-sm text-label-sm text-on-warning-container space-y-1">
                      <div className="font-label font-medium">
                        پایش سطح و مصرف سوخت غیرفعال است
                      </div>
                      <p className="font-body">
                        سنسورهای سطح سوخت، مصرف لحظه‌ای و فشار ریل سوخت (CANbus/FMS) در سرویس RADPOO ارائه یا تایید نشده‌اند. پارامتر io113 مربوط به باتری داخلی ردیاب است و نه سوخت خودرو.
                      </p>
                    </div>
                  ) : telemetryTab === 'gps' ? (
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-sm">
                      <div className="p-sm border border-border-divider rounded-sm bg-surface-secondary">
                        <div className="text-text-secondary text-label-sm">مختصات GPS</div>
                        <div dir="ltr" className="font-code text-code-sm mt-xs">
                          {selectedVehicle.lat !== null && selectedVehicle.lng !== null
                            ? `${selectedVehicle.lat.toFixed(5)}, ${selectedVehicle.lng.toFixed(5)}`
                            : 'بدون مختصات معتبر'}
                        </div>
                      </div>
                      <div className="p-sm border border-border-divider rounded-sm bg-surface-secondary">
                        <div className="text-text-secondary text-label-sm">PDOP / HDOP</div>
                        <div dir="ltr" className="font-code text-code-sm mt-xs">
                          {selectedVehicle.radpoo?.electrical.pdop.value ?? '—'} /{' '}
                          {selectedVehicle.radpoo?.electrical.hdop.value ?? '—'}
                        </div>
                      </div>
                      <div className="p-sm border border-border-divider rounded-sm bg-surface-secondary">
                        <div className="text-text-secondary text-label-sm">وضعیت GNSS (io69)</div>
                        <div className="font-headline text-headline-md mt-xs tabular-nums">
                          {selectedVehicle.telemetry.satellites !== null
                            ? toPersianDigits(selectedVehicle.telemetry.satellites)
                            : 'ناموجود'}
                        </div>
                      </div>
                      <div className="p-sm border border-border-divider rounded-sm bg-surface-secondary">
                        <div className="text-text-secondary text-label-sm">سیگنال GSM (io21)</div>
                        <div className="font-headline text-headline-md mt-xs tabular-nums">
                          {selectedVehicle.telemetry.signalStrengthPct !== null
                            ? toPersianDigits(selectedVehicle.telemetry.signalStrengthPct)
                            : 'ناموجود'}
                        </div>
                      </div>
                    </div>
                  ) : telemetryTab === 'alerts' ? (
                    <div className="space-y-xs">
                      {alerts.filter((a) => a.vehicleCode === selectedVehicle.code).length === 0 ? (
                        <div className="p-sm text-text-secondary">
                          هشدار فعالی برای این خودرو ثبت نشده است.
                        </div>
                      ) : (
                        alerts
                          .filter((a) => a.vehicleCode === selectedVehicle.code)
                          .map((a) => (
                            <div
                              key={a.id}
                              className="p-sm border border-border-divider rounded-sm bg-surface-secondary flex items-center justify-between"
                            >
                              <div>
                                <div className="font-label text-label-md text-critical">{a.title}</div>
                                <div className="text-label-sm text-text-secondary">{a.description}</div>
                              </div>
                              <span dir="ltr" className="font-code text-code-xs text-text-secondary">
                                {a.time}
                              </span>
                            </div>
                          ))
                      )}
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-md text-label-sm">
                      <div>
                        <span className="text-text-secondary">منبع داده: </span>
                        <span className="font-medium">{selectedVehicle.radpoo?.dataSourceLabel ?? 'RADPOO'}</span>
                      </div>
                      <div>
                        <span className="text-text-secondary">مهر زمانی ردیاب: </span>
                        <span dir="ltr" className="font-code">{selectedVehicle.lastUpdateDateTime}</span>
                      </div>
                      <div>
                        <span className="text-text-secondary">وضعیت تاریخچه: </span>
                        <span>{radpooState?.historyStatus.lastMessage ?? 'آزمایش‌نشده'}</span>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </section>
          </div>
        </div>
      </main>
    </div>
  );
};
