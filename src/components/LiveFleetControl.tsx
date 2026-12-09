import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpDown,
  Box,
  Car,
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  Crosshair,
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
  CONTRACTOR_GROUPS,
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
import {
  ShahidRajaee2DMap,
  ShahidRajaeeMapHandle,
} from './ShahidRajaee2DMap';
import { ShahidRajaee3DMap } from './ShahidRajaee3DMap';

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

  const handleFollowMovingVehicle = () => {
    const movingList = visibleMapVehicles.filter((v) => v.status === 'moving');
    if (movingList.length === 0) return;
    const target =
      selectedVehicle.status === 'moving'
        ? selectedVehicle
        : movingList[0];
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
              <option value="all">همه وضعیت‌ها (۳۰۰)</option>
              <option value="moving">در حال حرکت (۱۸۶)</option>
              <option value="stopped">متوقف (۶۴)</option>
              <option value="idling">کارکرد درجا (۲۸)</option>
              <option value="offline">آفلاین (۱۴)</option>
              <option value="critical">هشدار بحرانی (۸)</option>
            </select>

            <select
              aria-label="انتخاب پیمانکار"
              value={contractorFilter}
              onChange={(e) => setContractorFilter(e.target.value)}
              className="h-[30px] px-sm rounded-sm border border-border-input bg-surface font-label text-label-md text-text-primary focus:border-border-focus focus:outline-none"
            >
              <option value="all">همه پیمانکاران</option>
              <option value="jediyat">جدیت کار بندر (۴۵)</option>
              <option value="ofogh">افق چکاد (۸۰)</option>
              <option value="peyvand">پیوند نیرو (۹۰)</option>
              <option value="sina">سینا (۶۰)</option>
              <option value="nemooneh">پیمانکار نمونه (۴۰)</option>
              <option value="owned">ناوگان ملکی (۳۰)</option>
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
                  {CONTRACTOR_GROUPS.map((group) => {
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
                      expandedGroups[group.id] ||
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
                                const isSelected = v.id === selectedVehicle.id;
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
                  })}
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

            {/* Tab 4: History */}
            {rightTab === 'history' && (
              <div className="flex-1 overflow-y-auto divide-y divide-border-divider">
                {[
                  { time: '14:18', code: 'HOVA 5841', event: 'هشدار افت فشار روغن در محوطه بارگیری B' },
                  { time: '14:04', code: 'SHACMAN 5393', event: 'تجاوز از سرعت مجاز در محوطه A (31 km/h)' },
                  { time: '13:55', code: 'HOVA 5841', event: 'ورود به محوطه بارگیری B و توقف در صف' },
                  { time: '13:12', code: 'HOVA 7529', event: 'تخلیه کانتینر در اسکله فاز ۱ و حرکت به مسیر اصلی' },
                  { time: '11:12', code: 'TRUCK 5994', event: 'پذیرش در تعمیرگاه مرکزی و قطع تغذیه ردیاب' },
                ].map((h, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => {
                      const v = vehicles.find((item) => item.code === h.code);
                      if (v) {
                        onSelectVehicle(v.id);
                        setShowRoute(true);
                        setTrackingScope('follow');
                        setPopupOpen(true);
                      }
                    }}
                    className="w-full text-right p-sm hover:bg-surface-hover cursor-pointer block"
                  >
                    <div className="flex items-center justify-between">
                      <span dir="ltr" className="font-code text-code-sm text-primary-action">
                        {h.code}
                      </span>
                      <span dir="ltr" className="font-code text-code-xs text-text-secondary">
                        {h.time}
                      </span>
                    </div>
                    <div className="font-body text-label-sm text-text-secondary mt-xs">
                      {h.event}
                    </div>
                  </button>
                ))}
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
                  <span>{mapDimension === '3d' ? 'زنده · سه بعدی' : 'زنده · دو بعدی'}</span>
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
                      {selectedVehicle.code}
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
                    { id: 'engine' as TelemetryTab, label: 'موتور و سنسورها' },
                    { id: 'fuel' as TelemetryTab, label: 'سوخت' },
                    { id: 'gps' as TelemetryTab, label: 'GPS' },
                    {
                      id: 'alerts' as TelemetryTab,
                      label: `هشدارها (${toPersianDigits(selectedVehicle.alertCount)})`,
                    },
                    { id: 'history' as TelemetryTab, label: 'تاریخچه' },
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
                    کشنده:{' '}
                    <strong dir="ltr" className="font-code text-primary">
                      {selectedVehicle.code}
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
                  {telemetryTab === 'engine' && (
                    <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-sm">
                      <div className="p-sm border border-border-divider rounded-sm bg-surface-secondary">
                        <div className="font-label text-label-sm text-text-secondary">
                          فشار روغن موتور
                        </div>
                        <div
                          dir="ltr"
                          className={`font-code text-headline-sm font-semibold mt-xs ${
                            selectedVehicle.telemetry.oilPressureBar > 0 &&
                            selectedVehicle.telemetry.oilPressureBar < 1.5
                              ? 'text-critical'
                              : 'text-text-primary'
                          }`}
                        >
                          {selectedVehicle.telemetry.oilPressureBar} bar
                        </div>
                      </div>

                      <div className="p-sm border border-border-divider rounded-sm bg-surface-secondary">
                        <div className="font-label text-label-sm text-text-secondary">
                          حرارت آب موتور
                        </div>
                        <div dir="ltr" className="font-code text-headline-sm text-text-primary font-semibold mt-xs">
                          {selectedVehicle.telemetry.coolantTempC} °C
                        </div>
                      </div>

                      <div className="p-sm border border-border-divider rounded-sm bg-surface-secondary">
                        <div className="font-label text-label-sm text-text-secondary">
                          دمای گیربکس
                        </div>
                        <div dir="ltr" className="font-code text-headline-sm text-text-primary font-semibold mt-xs">
                          {selectedVehicle.telemetry.transmissionOilTempC} °C
                        </div>
                      </div>

                      <div className="p-sm border border-border-divider rounded-sm bg-surface-secondary">
                        <div className="font-label text-label-sm text-text-secondary">دور موتور</div>
                        <div dir="ltr" className="font-code text-headline-sm text-text-primary font-semibold mt-xs">
                          {selectedVehicle.telemetry.rpm} RPM
                        </div>
                      </div>

                      <div className="p-sm border border-border-divider rounded-sm bg-surface-secondary">
                        <div className="font-label text-label-sm text-text-secondary">
                          سوخت مخزن
                        </div>
                        <div dir="ltr" className="font-code text-headline-sm text-text-primary font-semibold mt-xs">
                          {selectedVehicle.telemetry.fuelLevelLiters} L
                        </div>
                      </div>

                      <div className="p-sm border border-border-divider rounded-sm bg-surface-secondary">
                        <div className="font-label text-label-sm text-text-secondary">
                          مسافت امروز
                        </div>
                        <div dir="ltr" className="font-code text-headline-sm text-text-primary font-semibold mt-xs">
                          {selectedVehicle.telemetry.todayDistanceKm.toFixed(1)} km
                        </div>
                      </div>
                    </div>
                  )}

                  {telemetryTab === 'fuel' && (
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-sm">
                      <div className="p-sm border border-border-divider rounded-sm bg-surface-secondary">
                        <div className="text-text-secondary text-label-sm">مصرف سوخت امروز</div>
                        <div className="font-headline text-headline-md mt-xs tabular-nums">
                          {toPersianDigits(selectedVehicle.fuelConsumedTodayLiters)} لیتر
                        </div>
                      </div>
                      <div className="p-sm border border-border-divider rounded-sm bg-surface-secondary">
                        <div className="text-text-secondary text-label-sm">مصرف درجا</div>
                        <div className="font-headline text-headline-md text-on-idling-container mt-xs tabular-nums">
                          {toPersianDigits(selectedVehicle.idleFuelTodayLiters)} لیتر
                        </div>
                      </div>
                      <div className="p-sm border border-border-divider rounded-sm bg-surface-secondary">
                        <div className="text-text-secondary text-label-sm">ظرفیت مخزن</div>
                        <div className="font-headline text-headline-md mt-xs tabular-nums">
                          {toPersianDigits(selectedVehicle.telemetry.fuelCapacityLiters)} لیتر
                        </div>
                      </div>
                      <div className="p-sm border border-border-divider rounded-sm bg-surface-secondary">
                        <div className="text-text-secondary text-label-sm">فشار ریل سوخت</div>
                        <div dir="ltr" className="font-code text-headline-md mt-xs">
                          {selectedVehicle.telemetry.fuelRailPressureBar.toLocaleString()} bar
                        </div>
                      </div>
                    </div>
                  )}

                  {telemetryTab === 'gps' && (
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-sm">
                      <div className="p-sm border border-border-divider rounded-sm bg-surface-secondary">
                        <div className="text-text-secondary text-label-sm">مختصات GPS</div>
                        <div dir="ltr" className="font-code text-code-sm mt-xs">
                          {selectedVehicle.lat.toFixed(5)}, {selectedVehicle.lng.toFixed(5)}
                        </div>
                      </div>
                      <div className="p-sm border border-border-divider rounded-sm bg-surface-secondary">
                        <div className="text-text-secondary text-label-sm">جهت حرکت</div>
                        <div dir="ltr" className="font-code text-code-sm mt-xs">
                          {selectedVehicle.headingDeg}°
                        </div>
                      </div>
                      <div className="p-sm border border-border-divider rounded-sm bg-surface-secondary">
                        <div className="text-text-secondary text-label-sm">ماهواره‌ها</div>
                        <div className="font-headline text-headline-md mt-xs tabular-nums">
                          {toPersianDigits(selectedVehicle.telemetry.satellites)} ماهواره
                        </div>
                      </div>
                      <div className="p-sm border border-border-divider rounded-sm bg-surface-secondary">
                        <div className="text-text-secondary text-label-sm">سیگنال</div>
                        <div className="font-headline text-headline-md mt-xs tabular-nums">
                          {toPersianDigits(selectedVehicle.telemetry.signalStrengthPct)}٪
                        </div>
                      </div>
                    </div>
                  )}

                  {telemetryTab === 'alerts' && (
                    <div className="space-y-xs">
                      {alerts.filter((a) => a.vehicleCode === selectedVehicle.code).length === 0 ? (
                        <div className="p-sm text-text-secondary">
                          هشدار فعالی برای این کشنده ثبت نشده است.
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
                  )}

                  {telemetryTab === 'history' && (
                    <div className="flex flex-wrap gap-sm">
                      {selectedVehicle.timeline.map((seg, i) => (
                        <div
                          key={i}
                          className="px-sm py-xs border border-border-divider rounded-sm bg-surface-secondary text-label-sm"
                        >
                          <span className="font-label">{seg.label}</span> •{' '}
                          <span className="text-text-secondary">{seg.timeRange}</span>
                        </div>
                      ))}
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
