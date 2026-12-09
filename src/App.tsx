/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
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
import { TelemetryGaugesDashboard } from './components/TelemetryGaugesDashboard';
import { Vehicle360Profile } from './components/Vehicle360Profile';
import {
  CONTRACTOR_GROUPS,
  INITIAL_ALERTS,
  INITIAL_MAINTENANCE_RECORDS,
  INITIAL_VEHICLES,
} from './data/fleetData';
import {
  ExecutiveSubView,
  FleetAlert,
  LiveSubView,
  MaintenanceRecord,
  ScreenId,
  Vehicle,
  VehicleStatus,
} from './types/fleet';

function advanceVehicleAlongGeoRoute(
  vehicle: Vehicle,
  dtSeconds: number,
  timeStamp: { hhmm: string; hhmmss: string }
): Vehicle {
  if (vehicle.status !== 'moving' || vehicle.geoRoute.length < 2) {
    return vehicle;
  }

  const pts = vehicle.geoRoute;
  const segLengths: number[] = [];
  let totalDegLen = 0;

  for (let i = 0; i < pts.length - 1; i++) {
    const dLat = pts[i + 1][0] - pts[i][0];
    const dLng = pts[i + 1][1] - pts[i][1];
    const len = Math.hypot(dLat * 111000, dLng * 98900); // meters
    segLengths.push(len);
    totalDegLen += len;
  }

  if (totalDegLen <= 1) return vehicle;

  const metersPerSec = Math.max(4, (vehicle.speedKmh || 20) / 3.6);
  const deltaMeters = metersPerSec * dtSeconds;
  const deltaProgress = deltaMeters / totalDegLen;

  const nextProgress = ((vehicle.routeProgress ?? 0) + deltaProgress) % 1;
  let targetMeters = nextProgress * totalDegLen;

  let segIdx = 0;
  while (segIdx < segLengths.length - 1 && targetMeters > segLengths[segIdx]) {
    targetMeters -= segLengths[segIdx];
    segIdx++;
  }

  const segLen = Math.max(0.01, segLengths[segIdx]);
  const t = Math.min(1, Math.max(0, targetMeters / segLen));
  const [latA, lngA] = pts[segIdx];
  const [latB, lngB] = pts[segIdx + 1];

  const lat = Number((latA + (latB - latA) * t).toFixed(6));
  const lng = Number((lngA + (lngB - lngA) * t).toFixed(6));

  // Smooth compass heading with corner lookahead blending (avoids 90-deg vertex snaps)
  const getSegHeadingRad = (idx: number) => {
    const [aLat, aLng] = pts[idx];
    const [bLat, bLng] = pts[idx + 1];
    return Math.atan2((bLng - aLng) * 98900, (bLat - aLat) * 111000);
  };

  let headingRad = getSegHeadingRad(segIdx);
  if (t > 0.75 && segIdx < pts.length - 2) {
    const nextRad = getSegHeadingRad(segIdx + 1);
    const blend = ((t - 0.75) / 0.25) * 0.5;
    headingRad = Math.atan2(
      Math.sin(headingRad) * (1 - blend) + Math.sin(nextRad) * blend,
      Math.cos(headingRad) * (1 - blend) + Math.cos(nextRad) * blend
    );
  } else if (t < 0.25 && segIdx > 0) {
    const prevRad = getSegHeadingRad(segIdx - 1);
    const blend = 0.5 + (t / 0.25) * 0.5;
    headingRad = Math.atan2(
      Math.sin(prevRad) * (1 - blend) + Math.sin(headingRad) * blend,
      Math.cos(prevRad) * (1 - blend) + Math.cos(headingRad) * blend
    );
  }

  const headingDeg = Math.round(((headingRad * 180) / Math.PI + 360) % 360);
  const nextRpm = Math.round(
    1050 + (vehicle.speedKmh || 20) * 22 + Math.sin(nextProgress * Math.PI * 16) * 28
  );

  return {
    ...vehicle,
    lat,
    lng,
    headingDeg,
    routeProgress: nextProgress,
    lastUpdateTime: timeStamp.hhmm,
    lastUpdateDateTime: `1405/09/17 ${timeStamp.hhmmss}`,
    telemetry: {
      ...vehicle.telemetry,
      rpm: nextRpm,
      todayDistanceKm: Number(
        (vehicle.telemetry.todayDistanceKm + deltaMeters / 1000).toFixed(2)
      ),
    },
  };
}

export default function App() {
  const [currentScreen, setCurrentScreen] = useState<ScreenId>('live');
  const [executiveSubView, setExecutiveSubView] =
    useState<ExecutiveSubView>('overview');
  const [liveSubView, setLiveSubView] = useState<LiveSubView>('map');
  const [activeNavId, setActiveNavId] = useState<string>('live:map');

  const [selectedOrg, setSelectedOrg] = useState('terminal-1');
  const [selectedFleetScope, setSelectedFleetScope] = useState('all');

  const [vehicles, setVehicles] = useState<Vehicle[]>(INITIAL_VEHICLES);
  const [alerts, setAlerts] = useState<FleetAlert[]>(INITIAL_ALERTS);
  const [maintenanceRecords, setMaintenanceRecords] = useState<
    MaintenanceRecord[]
  >(INITIAL_MAINTENANCE_RECORDS);

  const [selectedVehicleId, setSelectedVehicleId] = useState<string>('HOVA 5841');
  const [vehicleTab, setVehicleTab] = useState<string>('overview');
  const [liveStatusFilter, setLiveStatusFilter] = useState<
    VehicleStatus | 'all' | 'critical'
  >('all');
  const [liveContractorFilter, setLiveContractorFilter] = useState<string>('all');
  const [isLiveStreaming, setIsLiveStreaming] = useState<boolean>(true);

  const [lastRefreshTime, setLastRefreshTime] = useState('1405/09/17 14:30:12');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [maintenanceModalState, setMaintenanceModalState] = useState<{
    mode: 'service' | 'breakdown';
    vehicle: Vehicle;
  } | null>(null);
  const [editModalVehicle, setEditModalVehicle] = useState<Vehicle | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);

  // Real-time fleet telemetry simulation loop across Shahid Rajaee Port (smooth 300ms cadence)
  useEffect(() => {
    if (!isLiveStreaming) return;

    let lastTickMs = performance.now();
    const timer = window.setInterval(() => {
      const nowMs = performance.now();
      const dtSeconds = Math.min(0.6, Math.max(0.05, (nowMs - lastTickMs) / 1000));
      lastTickMs = nowMs;

      const now = new Date();
      const hh = String(now.getHours()).padStart(2, '0');
      const mm = String(now.getMinutes()).padStart(2, '0');
      const ss = String(now.getSeconds()).padStart(2, '0');
      const hhmm = `${hh}:${mm}`;
      const hhmmss = `${hh}:${mm}:${ss}`;

      setVehicles((prev) =>
        prev.map((v) =>
          advanceVehicleAlongGeoRoute(v, dtSeconds, { hhmm, hhmmss })
        )
      );
      setLastRefreshTime(`1405/09/17 ${hhmmss}`);
    }, 300);

    return () => window.clearInterval(timer);
  }, [isLiveStreaming]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3200);
  };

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

  const handleRefresh = () => {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    const ss = String(now.getSeconds()).padStart(2, '0');
    setLastRefreshTime(`1405/09/17 ${hh}:${mm}:${ss}`);
  };

  const handleAddMaintenance = (
    record: Omit<MaintenanceRecord, 'id' | 'date' | 'status'>
  ) => {
    const newRec: MaintenanceRecord = {
      ...record,
      id: `PM-${Math.floor(9100 + Math.random() * 800)}`,
      date: '1405/09/17',
      status: 'ثبت‌شده',
    };
    setMaintenanceRecords((prev) => [newRec, ...prev]);

    if (record.type === 'breakdown') {
      setVehicles((prev) =>
        prev.map((v) =>
          v.code === record.vehicleCode
            ? { ...v, technicalReadiness: 'نیازمند بررسی فنی' }
            : v
        )
      );
      showToast(`گزارش خرابی برای ${record.vehicleCode} با موفقیت ثبت شد.`);
    } else {
      showToast(`دستور کار سرویس برای ${record.vehicleCode} ثبت شد.`);
    }
  };

  const handleSaveVehicleEdit = (
    vehicleId: string,
    updates: Partial<Vehicle>
  ) => {
    setVehicles((prev) =>
      prev.map((v) => (v.id === vehicleId ? { ...v, ...updates } : v))
    );
    showToast(`اطلاعات کشنده ${vehicleId} به‌روزرسانی شد.`);
  };

  const handleAcknowledgeAlert = (alertId: string) => {
    setAlerts((prev) =>
      prev.map((a) => (a.id === alertId ? { ...a, status: 'بررسی‌شده' } : a))
    );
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
        contractors={CONTRACTOR_GROUPS}
        alerts={alerts}
        onOpenHelp={() => setHelpOpen(true)}
        onOpenAbout={() => setAboutOpen(true)}
        lastRefreshTime={lastRefreshTime.slice(0, 16)}
      />

      <div className="flex flex-1 min-h-[calc(100vh-52px)]">
        <AppSidebar
          currentScreen={currentScreen}
          executiveSubView={executiveSubView}
          liveSubView={liveSubView}
          activeNavId={activeNavId}
          selectedVehicleCode={selectedVehicle.code}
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
          />
        )}

        {currentScreen === 'telemetry' && (
          <TelemetryGaugesDashboard
            vehicles={vehicles}
            selectedVehicleId={selectedVehicleId}
            isLiveStreaming={isLiveStreaming}
            onToggleLiveStreaming={() => setIsLiveStreaming((p) => !p)}
            onSelectVehicle={setSelectedVehicleId}
            onNavigate={handleNavigate}
            onNotify={showToast}
            lastRefreshTime={lastRefreshTime}
          />
        )}

        {currentScreen === 'live' && (
          <LiveFleetControl
            subView={liveSubView}
            vehicles={vehicles}
            alerts={alerts}
            selectedVehicleId={selectedVehicleId}
            initialStatusFilter={liveStatusFilter}
            initialContractorFilter={liveContractorFilter}
            isLiveStreaming={isLiveStreaming}
            onToggleLiveStreaming={() => setIsLiveStreaming((p) => !p)}
            onSelectVehicle={setSelectedVehicleId}
            onNavigate={handleNavigate}
            onOpenInspectionModal={(v) =>
              setMaintenanceModalState({ mode: 'breakdown', vehicle: v })
            }
            onRefresh={handleRefresh}
            onNotify={showToast}
            lastRefreshTime={lastRefreshTime}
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
            onOpenEdit={() => setEditModalVehicle(selectedVehicle)}
            onOpenBreakdown={() =>
              setMaintenanceModalState({
                mode: 'breakdown',
                vehicle: selectedVehicle,
              })
            }
            onOpenService={() =>
              setMaintenanceModalState({
                mode: 'service',
                vehicle: selectedVehicle,
              })
            }
            onAcknowledgeAlert={handleAcknowledgeAlert}
            onNotify={showToast}
          />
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
          onSave={(updates) =>
            handleSaveVehicleEdit(editModalVehicle.id, updates)
          }
        />
      )}

      {helpOpen && <HelpModal onClose={() => setHelpOpen(false)} />}

      {aboutOpen && (
        <AboutModal
          onClose={() => setAboutOpen(false)}
          onNotify={showToast}
        />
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
