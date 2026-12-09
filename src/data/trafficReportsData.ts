import { Vehicle, VehicleMovementLog } from '../types/fleet';

export function buildMovementLogsWithLiveFleet(
  liveVehicles: Vehicle[]
): VehicleMovementLog[] {
  const liveLogs: VehicleMovementLog[] = liveVehicles.map((v) => {
    const complianceStatus: VehicleMovementLog['complianceStatus'] =
      v.liveAlarmType === 'off_route'
        ? 'خروج از مسیر'
        : v.liveAlarmType === 'road_stop_5m'
        ? 'توقف جاده‌ای >۵د'
        : v.liveAlarmType === 'critical_sensor'
        ? 'تخطی سرعت'
        : 'عادی';

    const dist =
      v.telemetry.odometerKm !== null
        ? Number(v.telemetry.odometerKm.toFixed(1))
        : v.telemetry.todayDistanceKm !== null
        ? Number(v.telemetry.todayDistanceKm.toFixed(1))
        : 0;
    const stopMin = v.roadStopMinutes ?? 0;
    const durationMin = stopMin;
    const movingMin = v.status === 'moving' ? durationMin : 0;
    const idleMin = v.status === 'idling' ? durationMin : 0;

    const trackerTimestamp = v.radpoo?.dtTracker || v.radpoo?.dtServer || '';
    const [datePart, timePart] = trackerTimestamp.includes(' ')
      ? trackerTimestamp.split(' ')
      : ['—', v.lastUpdateTime || '—'];

    return {
      id: `RAD-${v.id.replace(/\s+/g, '')}`,
      vehicleId: v.id,
      vehicleCode: v.code,
      vehicleType: v.vehicleType,
      plate: v.plate,
      model: v.model,
      driverName: v.driverName,
      contractorId: v.contractorId,
      contractorName: v.contractorName,
      date: datePart || '—',
      daysAgo: 0,
      shift: 'day',
      shiftLabel: v.radpoo?.isHistoricalSnapshot ? 'اسنپ‌شات تاریخی' : 'گزارش زنده RADPOO',
      originZoneId: v.currentZoneId,
      originZoneName: v.currentZoneName,
      destinationZoneId: v.currentZoneId,
      destinationZoneName: v.currentZoneName,
      entryTime: timePart || '—',
      exitTime: timePart || '—',
      durationMinutes: durationMin,
      movingMinutes: movingMin,
      stopMinutes: stopMin,
      idleMinutes: idleMin,
      distanceKm: dist,
      avgSpeedKmh: v.speedKmh,
      maxSpeedKmh: v.speedKmh,
      containersMoved: v.containersMovedToday ?? 0,
      fuelUsedLiters:
        v.fuelConsumedTodayLiters !== null
          ? Number(v.fuelConsumedTodayLiters.toFixed(1))
          : 0,
      complianceStatus,
      isLiveActive: !v.radpoo?.isHistoricalSnapshot,
      notes: v.radpoo
        ? `${v.radpoo.dataSourceLabel} | ${
            v.radpoo.locValid ? 'مختصات معتبر' : 'بدون مختصات معتبر'
          }${v.radpoo.communicationInterrupted ? ' | انقطاع ارتباط' : ''}`
        : `وضعیت ثبت‌شده در ${v.currentZoneName}`,
    };
  });

  return liveLogs;
}
