/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo, useState } from 'react';
import { AppHeader } from './components/AppHeader';
import { AppSidebar } from './components/AppSidebar';
import { ExecutiveDashboard } from './components/ExecutiveDashboard';
import { LiveFleetControl } from './components/LiveFleetControl';
import {
  AboutModal,
  EditVehicleModal,
  HelpModal,
  MaintenanceModal,
} from './components/OperationalModals';
import { RadpooIntegrationHub } from './components/RadpooIntegrationHub';
import { TelemetryGaugesDashboard } from './components/TelemetryGaugesDashboard';
import { TrafficReportsScreen } from './components/TrafficReportsScreen';
import { Vehicle360Profile } from './components/Vehicle360Profile';
import { toPersianDigits } from './data/fleetData';
import {
  createMaintenanceSchedule,
  fetchRadpooState,
  patchRadpooConfig,
  triggerRadpooSync,
} from './services/radpooApi';
import {
  ContractorGroup,
  ExecutiveSubView,
  LiveSubView,
  MaintenanceRecord,
  ScreenId,
  Vehicle,
  VehicleStatus,
} from './types/fleet';
import type { SanitizedRadpooStatePayload } from './types/radpoo';
import { adaptRadpooAlerts, adaptRadpooVehicles } from './utils/radpooAdapter';

export default function App() {
  const [currentScreen, setCurrentScreen] = useState<ScreenId>('live');
  const [executiveSubView, setExecutiveSubView] =
    useState<ExecutiveSubView>('overview');
  const [liveSubView, setLiveSubView] = useState<LiveSubView>('map');
  const [activeNavId, setActiveNavId] = useState<string>('live:map');

  const [selectedOrg, setSelectedOrg] = useState('terminal-1');
  const [selectedFleetScope, setSelectedFleetScope] = useState('all');

  const [radpooState, setRadpooState] = useState<SanitizedRadpooStatePayload | null>(null);
  const [radpooLoading, setRadpooLoading] = useState<boolean>(true);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [acknowledgedAlertIds, setAcknowledgedAlertIds] = useState<Record<string, boolean>>({});

  const [selectedVehicleId, setSelectedVehicleId] = useState<string>('');
  const [vehicleTab, setVehicleTab] = useState<string>('overview');
  const [liveStatusFilter, setLiveStatusFilter] = useState<
    VehicleStatus | 'all' | 'critical'
  >('all');
  const [liveContractorFilter, setLiveContractorFilter] = useState<string>('all');

  const [lastRefreshTime, setLastRefreshTime] = useState('در انتظار همگام‌سازی');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [maintenanceModalState, setMaintenanceModalState] = useState<{
    mode: 'service' | 'breakdown';
    vehicle: Vehicle;
  } | null>(null);
  const [editModalVehicle, setEditModalVehicle] = useState<Vehicle | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3600);
  };

  useEffect(() => {
    let active = true;
    const refreshState = () => fetchRadpooState()
      .then((state) => {
        if (!active) return;
        setRadpooState(state);
        if (state.lastSyncTime) {
          setLastRefreshTime(state.lastSyncTime);
        }
        if (state.vehicles.length > 0) {
          setSelectedVehicleId((prev) =>
            state.vehicles.some((v) => v.id === prev) ? prev : state.vehicles[0].id
          );
        }
      })
      .catch((err) => {
        if (!active) return;
        showToast(
          err instanceof Error ? err.message : 'خطا در برقراری ارتباط با سرور RADPOO'
        );
      })
      .finally(() => {
        if (active) setRadpooLoading(false);
      });

    void refreshState();
    // Read the existing internal cache only; never trigger upstream polling here.
    let pending = false;
    const timer = window.setInterval(async () => {
      if (pending) return;
      pending = true;
      try { await refreshState(); } finally { pending = false; }
    }, 5000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  const vehicles = useMemo(() => {
    if (!radpooState) return [];
    return adaptRadpooVehicles(
      radpooState.vehicles,
      radpooState.verificationConfig,
      radpooState.events,
      radpooState.maintenanceSchedules
    );
  }, [radpooState]);

  const alerts = useMemo(() => {
    if (!radpooState) return [];
    return adaptRadpooAlerts(
      radpooState.vehicles,
      radpooState.verificationConfig,
      radpooState.events
    ).map((a) =>
      acknowledgedAlertIds[a.id] ? { ...a, status: 'بررسی‌شده' as const } : a
    );
  }, [radpooState, acknowledgedAlertIds]);

  const maintenanceRecords = useMemo<MaintenanceRecord[]>(() => {
    if (!radpooState) return [];
    return radpooState.maintenanceSchedules.map((s) => ({
      id: s.id,
      vehicleCode: s.vehicleLabel,
      type: 'service',
      title: s.title,
      workshop:
        s.costToman !== null
          ? `هزینه: ${toPersianDigits(s.costToman.toLocaleString('en-US'))} تومان`
          : 'برنامه نگهداری پیشگیرانه',
      date: s.dueDate || 'بر اساس کارکرد/کیلومتر',
      priority:
        s.status === 'سررسید گذشته'
          ? 'بحرانی'
          : s.status === 'نزدیک سررسید'
          ? 'فوری'
          : 'عادی',
      status:
        s.status === 'تکمیل‌شده'
          ? 'تکمیل‌شده'
          : s.status === 'سررسید گذشته' || s.status === 'نزدیک سررسید'
          ? 'در حال انجام'
          : 'ثبت‌شده',
      notes:
        s.notes ||
        (s.dueMetricValue !== null
          ? `هدف دوره: ${toPersianDigits(s.dueMetricValue)}`
          : 'ثبت‌شده در سامانه RADPOO'),
    }));
  }, [radpooState]);

  const dynamicContractors = useMemo<ContractorGroup[]>(() => {
    if (vehicles.length === 0) return [];
    const movingCount = vehicles.filter((v) => v.status === 'moving').length;
    return [
      {
        id: 'radpoo-fleet',
        name: 'ناوگان مجاز RADPOO',
        totalCount: radpooState?.fleetCount ?? vehicles.length,
        movingCount,
        compliancePct:
          vehicles.length > 0 ? Math.round((movingCount / vehicles.length) * 100) : 0,
      },
    ];
  }, [vehicles, radpooState?.fleetCount]);

  useEffect(() => {
    if (vehicles.length > 0 && !vehicles.some((v) => v.id === selectedVehicleId)) {
      setSelectedVehicleId(vehicles[0].id);
    }
  }, [vehicles, selectedVehicleId]);

  const handleNavigate = (
    screen: ScreenId,
    options?: {
      vehicleId?: string;
      execSub?: ExecutiveSubView;
      liveSub?: LiveSubView;
      vehicleTab?: string;
      statusFilter?: VehicleStatus | 'all' | 'critical';
      contractorFilter?: string;
      navId?: string;
    }
  ) => {
    setCurrentScreen(screen);
    if (options?.vehicleId) setSelectedVehicleId(options.vehicleId);
    if (options?.execSub) setExecutiveSubView(options.execSub);
    if (options?.liveSub) setLiveSubView(options.liveSub);
    if (options?.vehicleTab) setVehicleTab(options.vehicleTab);

    if (options?.navId) {
      setActiveNavId(options.navId);
    } else if (screen === 'executive') {
      setActiveNavId(`exec:${options?.execSub ?? executiveSubView}`);
    } else if (screen === 'telemetry') {
      setActiveNavId('mod:telemetry');
    } else if (screen === 'reports') {
      setActiveNavId('mod:reports');
    } else if (screen === 'radpoo') {
      setActiveNavId('mod:radpoo');
    } else if (screen === 'live') {
      setActiveNavId(`live:${options?.liveSub ?? 'map'}`);
    } else if (screen === 'vehicle360') {
      setActiveNavId('fleet:vehicles');
    }

    if (options?.statusFilter) setLiveStatusFilter(options.statusFilter);
    else if (screen === 'live' && !options?.statusFilter) {
      setLiveStatusFilter('all');
    }

    if (options?.contractorFilter) setLiveContractorFilter(options.contractorFilter);
    else if (screen === 'live' && !options?.contractorFilter) {
      setLiveContractorFilter('all');
    }

    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleRefresh = async () => {
    if (isSyncing) return;
    setIsSyncing(true);
    try {
      const res = await triggerRadpooSync({ forceRefresh: true });
      setRadpooState(res.state);
      if (res.state.lastSyncTime) {
        setLastRefreshTime(res.state.lastSyncTime);
      }
      showToast(res.message);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'خطا در همگام‌سازی RADPOO');
    } finally {
      setIsSyncing(false);
    }
  };

  const handleToggleAutoPollingNotice = () => {
    showToast(
      'پایش خودکار پس‌زمینه تا تایید محدودیت نرخ RADPOO غیرفعال است؛ از همگام‌سازی دستی استفاده کنید.'
    );
  };

  const handleAddMaintenance = async (
    record: Omit<MaintenanceRecord, 'id' | 'date' | 'status'>
  ) => {
    const targetVehicle =
      vehicles.find((v) => v.code === record.vehicleCode) ??
      vehicles.find((v) => v.id === selectedVehicleId);

    if (!targetVehicle) {
      showToast('خودرویی در ناوگان مجاز RADPOO برای ثبت سرویس یافت نشد.');
      return;
    }

    try {
      const res = await createMaintenanceSchedule({
        vehicleId: targetVehicle.id,
        vehicleLabel: targetVehicle.code,
        scheduleType: 'calendar',
        title: record.title,
        intervalValue: 30,
        lastCompletedValue: null,
        dueDate: null,
        dueMetricValue: null,
        costToman: null,
        notes: `${record.workshop} | اولویت: ${record.priority} | ${record.notes}`,
      });

      let latestState = res.state;
      if (record.type === 'breakdown') {
        const patchRes = await patchRadpooConfig({
          serviceStatusUpdate: {
            vehicleId: targetVehicle.id,
            status: 'نیازمند بررسی فنی',
          },
        });
        latestState = patchRes.state;
      }

      setRadpooState(latestState);
      showToast(
        record.type === 'breakdown'
          ? `گزارش خرابی برای ${targetVehicle.code} با موفقیت ثبت شد.`
          : `برنامه نگهداری برای ${targetVehicle.code} ثبت شد.`
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'خطا در ثبت برنامه نگهداری');
    }
  };

  const handleSaveVehicleEdit = async (
    vehicleId: string,
    updates: Partial<Vehicle>
  ) => {
    try {
      const normalizedDriver =
        updates.driverName &&
        updates.driverName.trim() &&
        updates.driverName.trim() !== 'راننده تخصیص‌داده‌نشده'
          ? updates.driverName.trim()
          : null;

      const res = await patchRadpooConfig({
        driverAssignment: {
          vehicleId,
          driverName: normalizedDriver,
        },
        serviceStatusUpdate: updates.technicalReadiness
          ? {
              vehicleId,
              status: updates.technicalReadiness,
            }
          : undefined,
      });
      setRadpooState(res.state);
      showToast('اطلاعات تخصیص و وضعیت فنی خودرو ذخیره شد.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'خطا در ذخیره اطلاعات خودرو');
    }
  };

  const handleAssignDriver = async (vehicleId: string, driverName: string | null) => {
    try {
      const res = await patchRadpooConfig({
        driverAssignment: { vehicleId, driverName },
      });
      setRadpooState(res.state);
      showToast(
        driverName
          ? `راننده «${driverName}» به خودرو تخصیص داده شد.`
          : 'تخصیص راننده خودرو لغو شد.'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'خطا در تخصیص راننده');
    }
  };

  const handleAcknowledgeAlert = (alertId: string) => {
    setAcknowledgedAlertIds((prev) => ({ ...prev, [alertId]: true }));
    showToast('وضعیت هشدار به «بررسی‌شده» تغییر یافت.');
  };

  const selectedVehicle =
    vehicles.find((v) => v.id === selectedVehicleId) ?? vehicles[0];

  return (
    <div className="min-h-screen flex flex-col bg-surface-app text-text-primary">
      <AppHeader
        currentScreen={currentScreen}
        onNavigate={handleNavigate}
        selectedOrg={selectedOrg}
        onChangeOrg={setSelectedOrg}
        selectedFleetScope={selectedFleetScope}
        onChangeFleetScope={setSelectedFleetScope}
        vehicles={vehicles}
        contractors={dynamicContractors}
        alerts={alerts}
        onOpenHelp={() => setHelpOpen(true)}
        onOpenAbout={() => setAboutOpen(true)}
        lastRefreshTime={lastRefreshTime}
        radpooState={radpooState}
      />

      <div className="flex flex-1 min-h-[calc(100vh-52px)]">
        <AppSidebar
          currentScreen={currentScreen}
          executiveSubView={executiveSubView}
          liveSubView={liveSubView}
          activeNavId={activeNavId}
          selectedVehicleCode={selectedVehicle?.code}
          onNavigate={handleNavigate}
          onOpenAbout={() => setAboutOpen(true)}
        />

        {currentScreen === 'executive' && (
          <ExecutiveDashboard
            subView={executiveSubView}
            fleetScope={selectedFleetScope}
            vehicles={vehicles}
            alerts={alerts}
            onNavigate={handleNavigate}
            onRefresh={handleRefresh}
            onNotify={showToast}
            radpooState={radpooState}
          />
        )}

        {currentScreen === 'telemetry' && (
          <TelemetryGaugesDashboard
            vehicles={vehicles}
            selectedVehicleId={selectedVehicle?.id ?? ''}
            isLiveStreaming={Boolean(radpooState?.syncMetrics.autoPollingEnabled)}
            onToggleLiveStreaming={handleToggleAutoPollingNotice}
            onSelectVehicle={setSelectedVehicleId}
            onNavigate={handleNavigate}
            onNotify={showToast}
            lastRefreshTime={lastRefreshTime}
            radpooState={radpooState}
          />
        )}

        {currentScreen === 'live' && (
          <LiveFleetControl
            subView={liveSubView}
            vehicles={vehicles}
            alerts={alerts}
            selectedVehicleId={selectedVehicle?.id ?? ''}
            initialStatusFilter={liveStatusFilter}
            initialContractorFilter={liveContractorFilter}
            isLiveStreaming={Boolean(radpooState?.syncMetrics.autoPollingEnabled)}
            onToggleLiveStreaming={handleToggleAutoPollingNotice}
            onSelectVehicle={setSelectedVehicleId}
            onNavigate={handleNavigate}
            onOpenInspectionModal={(v) =>
              setMaintenanceModalState({ mode: 'breakdown', vehicle: v })
            }
            onRefresh={handleRefresh}
            onNotify={showToast}
            lastRefreshTime={lastRefreshTime}
            radpooState={radpooState}
          />
        )}

        {currentScreen === 'reports' && (
          <TrafficReportsScreen
            vehicles={vehicles}
            onNavigate={handleNavigate}
            onNotify={showToast}
            radpooState={radpooState}
          />
        )}

        {currentScreen === 'vehicle360' && (
          <Vehicle360Profile
            vehicle={selectedVehicle}
            allVehicles={vehicles}
            alerts={alerts}
            maintenanceRecords={maintenanceRecords}
            activeTab={vehicleTab}
            onChangeTab={setVehicleTab}
            onSelectVehicle={setSelectedVehicleId}
            onNavigate={handleNavigate}
            onOpenEdit={() => selectedVehicle && setEditModalVehicle(selectedVehicle)}
            onOpenBreakdown={() =>
              selectedVehicle &&
              setMaintenanceModalState({
                mode: 'breakdown',
                vehicle: selectedVehicle,
              })
            }
            onOpenService={() =>
              selectedVehicle &&
              setMaintenanceModalState({
                mode: 'service',
                vehicle: selectedVehicle,
              })
            }
            onAcknowledgeAlert={handleAcknowledgeAlert}
            onNotify={showToast}
            radpooState={radpooState}
            onAssignDriver={handleAssignDriver}
          />
        )}

        {currentScreen === 'radpoo' && (
          radpooState ? (
            <RadpooIntegrationHub
              radpooState={radpooState}
              onStateUpdated={(next) => {
                setRadpooState(next);
                if (next.lastSyncTime) setLastRefreshTime(next.lastSyncTime);
              }}
              onNavigate={handleNavigate}
              onNotify={showToast}
            />
          ) : (
            <main className="flex-1 p-md flex items-center justify-center">
              <div className="bg-surface border border-border-standard rounded-sm p-lg max-w-[460px] text-center space-y-sm">
                <div className="font-headline text-headline-md text-primary">
                  {radpooLoading
                    ? 'در حال دریافت وضعیت اتصال RADPOO از سرور...'
                    : 'ارتباط با سرور داخلی برقرار نشد'}
                </div>
                {!radpooLoading && (
                  <button
                    type="button"
                    onClick={handleRefresh}
                    className="h-8 px-md rounded-sm bg-primary-action text-on-primary-action font-label text-label-md cursor-pointer"
                  >
                    تلاش مجدد
                  </button>
                )}
              </div>
            </main>
          )
        )}
      </div>

      {/* Modals */}
      {maintenanceModalState && (
        <MaintenanceModal
          mode={maintenanceModalState.mode}
          vehicle={maintenanceModalState.vehicle}
          onClose={() => setMaintenanceModalState(null)}
          onSubmit={handleAddMaintenance}
        />
      )}

      {editModalVehicle && (
        <EditVehicleModal
          vehicle={editModalVehicle}
          onClose={() => setEditModalVehicle(null)}
          onSave={(updates) => handleSaveVehicleEdit(editModalVehicle.id, updates)}
        />
      )}

      {helpOpen && <HelpModal onClose={() => setHelpOpen(false)} />}

      {aboutOpen && (
        <AboutModal onClose={() => setAboutOpen(false)} onNotify={showToast} />
      )}

      {/* Non-intrusive Toast Notification */}
      {toastMessage && (
        <div
          role="status"
          className="fixed bottom-8 left-6 z-50 bg-primary-dark text-on-primary px-md py-sm rounded-sm border border-primary-action shadow-md font-label text-label-md"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
}
