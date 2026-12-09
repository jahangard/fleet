import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  PORT_GEO_FEATURES,
  TERMINAL_ZONES,
  latToWorldZ,
  lngToWorldX,
} from '../data/fleetData';
import {
  LiveAlarmType,
  LiveTrackingScope,
  Vehicle,
  VehicleStatus,
  VehicleType,
} from '../types/fleet';
import { ShahidRajaeeMapHandle } from './ShahidRajaee2DMap';

interface ShahidRajaee3DMapProps {
  vehicles: Vehicle[];
  selectedVehicle?: Vehicle;
  trackingScope: LiveTrackingScope;
  showZones: boolean;
  showTraffic: boolean;
  showRoute: boolean;
  highlightedZoneId: string | null;
  measureMode: boolean;
  onSelectVehicle: (vehicleId: string) => void;
  onMeasuredMetersChange: (meters: number | null) => void;
}

interface TractorRig {
  group: THREE.Group;
  bodyMat: THREE.MeshPhysicalMaterial;
  beaconMat: THREE.MeshStandardMaterial;
  ringMesh: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  waveRing1: THREE.Mesh;
  waveMat1: THREE.MeshBasicMaterial;
  waveRing2: THREE.Mesh;
  waveMat2: THREE.MeshBasicMaterial;
  waveRing3: THREE.Mesh;
  waveMat3: THREE.MeshBasicMaterial;
  wheels: THREE.Mesh[];
  startX: number;
  startZ: number;
  targetX: number;
  targetZ: number;
  updateTime: number;
  updateDuration: number;
  targetYaw: number;
  currentYaw: number;
  status: VehicleStatus;
  vehicleType: VehicleType;
  speedKmh: number;
  hasCriticalAlert: boolean;
  liveAlarmType?: LiveAlarmType | null;
  phaseOffset: number;
  code: string;
  lastLabelKey: string;
}

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) {
      const renderer = String(
        gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || ''
      );
      if (/SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(renderer)) {
        return true;
      }
    }
    return false;
  } catch {
    return true;
  }
}

function getStatusHex(status: VehicleStatus, vehicleType: VehicleType): number {
  if (vehicleType === 'sedan') {
    switch (status) {
      case 'moving':
        return 0x16a34a;
      case 'stopped':
        return 0xd97706;
      case 'idling':
        return 0x7c3aed;
      case 'offline':
        return 0x64748b;
      default:
        return 0x0284c7;
    }
  }
  switch (status) {
    case 'moving':
      return 0x1e8e3e;
    case 'stopped':
      return 0xd97706;
    case 'idling':
      return 0x7955a8;
    case 'offline':
      return 0x64748b;
    default:
      return 0x9ca3af;
  }
}

function getWaveColorHex(alarmType?: LiveAlarmType | null, hasCritical?: boolean): number {
  if (alarmType === 'road_stop_5m') return 0xeab308;
  if (alarmType === 'off_route' || alarmType === 'critical_sensor' || hasCritical) {
    return 0xef4444;
  }
  return 0x326a8c;
}

// Convert compass heading (0=North/-Z, 90=East/+X) into Three.js Y rotation where local forward is +Z
function headingToThreeYaw(headingDeg: number): number {
  const rad = (headingDeg * Math.PI) / 180;
  return Math.atan2(Math.sin(rad), -Math.cos(rad));
}

function shortestAngleDiff(current: number, target: number): number {
  let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

function createExtrudedProfile(
  points: Array<[number, number]>,
  width: number,
  bevelSize = 0.08
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) {
    shape.lineTo(points[i][0], points[i][1]);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: true,
    bevelThickness: bevelSize,
    bevelSize,
    bevelSegments: 2,
    curveSegments: 8,
  });
  // Map extruded XY profile (X=forward Z-axis, Y=height Y-axis, Z=width X-axis)
  geo.translate(0, 0, -width / 2);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function createWheelAssembly(
  radius: number,
  width: number,
  tireMat: THREE.Material,
  rimMat: THREE.Material,
  hubMat: THREE.Material
): THREE.Mesh {
  const tireGeo = new THREE.CylinderGeometry(radius, radius, width, 20);
  tireGeo.rotateZ(Math.PI / 2);
  const wheel = new THREE.Mesh(tireGeo, tireMat);
  wheel.castShadow = true;

  const rimGeo = new THREE.CylinderGeometry(radius * 0.58, radius * 0.58, width + 0.03, 16);
  rimGeo.rotateZ(Math.PI / 2);
  const rim = new THREE.Mesh(rimGeo, rimMat);
  wheel.add(rim);

  const hubGeo = new THREE.CylinderGeometry(radius * 0.24, radius * 0.24, width + 0.06, 12);
  hubGeo.rotateZ(Math.PI / 2);
  const hub = new THREE.Mesh(hubGeo, hubMat);
  wheel.add(hub);

  return wheel;
}

function createTractorRig(vehicle: Vehicle & { lat: number; lng: number }): TractorRig {
  const group = new THREE.Group();
  group.name = `vehicle:${vehicle.id}`;
  group.userData.vehicleId = vehicle.id;

  const isSedan = vehicle.vehicleType === 'sedan';
  const statusHex = getStatusHex(vehicle.status, vehicle.vehicleType);
  const hasAlarm = Boolean(vehicle.liveAlarmType || vehicle.hasCriticalAlert);
  const waveColorHex = getWaveColorHex(vehicle.liveAlarmType, vehicle.hasCriticalAlert);

  const chassisMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.72,
    metalness: 0.38,
  });
  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: statusHex,
    roughness: 0.24,
    metalness: 0.22,
    clearcoat: 0.92,
    clearcoatRoughness: 0.14,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.35,
    metalness: 0.15,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f172a,
    roughness: 0.08,
    metalness: 0.65,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x171a20,
    roughness: 0.9,
    metalness: 0.05,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xdbe3ec,
    roughness: 0.24,
    metalness: 0.88,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.2,
    metalness: 0.9,
  });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xfffbeb,
    emissive: 0xfef3c7,
    emissiveIntensity: vehicle.engineOn ? 1.25 : 0.08,
    roughness: 0.15,
  });
  const taillightMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    emissive: 0xef4444,
    emissiveIntensity: vehicle.engineOn ? 0.85 : 0.12,
    roughness: 0.2,
  });
  const beaconColor =
    vehicle.liveAlarmType === 'road_stop_5m'
      ? 0xeab308
      : vehicle.hasCriticalAlert || vehicle.liveAlarmType === 'off_route'
      ? 0xef4444
      : 0xf59e0b;
  const beaconMat = new THREE.MeshStandardMaterial({
    color: beaconColor,
    emissive: beaconColor,
    emissiveIntensity: vehicle.engineOn || hasAlarm ? 1.05 : 0.12,
    roughness: 0.22,
  });

  // Soft contact shadow disc on ground (prevents floating look)
  const contactShadow = new THREE.Mesh(
    new THREE.CircleGeometry(isSedan ? 2.5 : 3.4, 24),
    new THREE.MeshBasicMaterial({
      color: 0x0f172a,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    })
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.scale.set(0.68, isSedan ? 1.15 : 1.35, 1);
  contactShadow.position.y = 0.08;
  group.add(contactShadow);

  const wheels: THREE.Mesh[] = [];

  if (isSedan) {
    // --- HIGH-DETAIL PASSENGER SEDAN (سواری عملیات / گشت بندری) ---
    // Lower skirt & underbody
    const underbody = new THREE.Mesh(
      new THREE.BoxGeometry(1.78, 0.26, 4.35),
      chassisMat
    );
    underbody.position.set(0, 0.42, 0);
    underbody.castShadow = true;
    group.add(underbody);

    // Sculpted extruded car silhouette (side profile: +X becomes +Z forward)
    const sedanBodyGeo = createExtrudedProfile(
      [
        [-2.15, 0.48],
        [-2.12, 1.05],
        [-1.38, 1.14],
        [-0.78, 1.56],
        [0.45, 1.56],
        [1.12, 1.12],
        [2.12, 0.94],
        [2.22, 0.56],
        [2.14, 0.46],
      ],
      1.72,
      0.09
    );
    const sedanShell = new THREE.Mesh(sedanBodyGeo, bodyMat);
    sedanShell.castShadow = true;
    group.add(sedanShell);

    // Tinted wraparound glasshouse (front windshield, rear glass, side windows)
    const cabinGlassGeo = createExtrudedProfile(
      [
        [-1.24, 1.12],
        [-0.75, 1.5],
        [0.42, 1.5],
        [1.04, 1.12],
      ],
      1.78,
      0.03
    );
    const cabinGlass = new THREE.Mesh(cabinGlassGeo, glassMat);
    group.add(cabinGlass);

    // Crisp side patrol stripe (white/silver)
    const stripeGeo = new THREE.BoxGeometry(1.88, 0.11, 3.3);
    const stripe = new THREE.Mesh(stripeGeo, trimMat);
    stripe.position.set(0, 0.78, -0.05);
    group.add(stripe);

    // Front radiator grille & chrome frame
    const grille = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.24, 0.08), chromeMat);
    grille.position.set(0, 0.68, 2.26);
    group.add(grille);

    // Front & rear bumpers
    const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.2, 0.14), chassisMat);
    frontBumper.position.set(0, 0.44, 2.24);
    group.add(frontBumper);
    const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(1.84, 0.22, 0.14), chassisMat);
    rearBumper.position.set(0, 0.46, -2.18);
    group.add(rearBumper);

    // Twin LED headlights & red taillights
    [-0.68, 0.68].forEach((lx) => {
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.08), headlightMat);
      head.position.set(lx, 0.74, 2.23);
      group.add(head);

      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.15, 0.08), taillightMat);
      tail.position.set(lx, 0.88, -2.17);
      group.add(tail);
    });

    // Side wing mirrors
    [-0.98, 0.98].forEach((mx) => {
      const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, 0.14), bodyMat);
      mirror.position.set(mx, 1.12, 0.72);
      group.add(mirror);
    });

    // B-pillar dividers & door sills
    const bPillar = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.36, 0.14), chassisMat);
    bPillar.position.set(0, 1.32, -0.15);
    group.add(bPillar);

    // Roof patrol lightbar (operations / supervisor sedan) + shark-fin antenna
    const barBase = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.07, 0.26), chromeMat);
    barBase.position.set(0, 1.66, -0.15);
    group.add(barBase);
    const roofBeacon = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.14, 0.22), beaconMat);
    roofBeacon.position.set(0, 1.75, -0.15);
    group.add(roofBeacon);
    const antenna = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.18, 6), chassisMat);
    antenna.position.set(0, 1.66, -0.82);
    group.add(antenna);

    // Lower fog lamps & dual chrome exhaust tips
    [-0.62, 0.62].forEach((fx) => {
      const fog = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.1, 0.06), headlightMat);
      fog.position.set(fx, 0.48, 2.26);
      group.add(fog);

      const pipe = new THREE.Mesh(
        new THREE.CylinderGeometry(0.055, 0.055, 0.16, 10),
        chromeMat
      );
      pipe.rotation.x = Math.PI / 2;
      pipe.position.set(fx * 0.85, 0.38, -2.23);
      group.add(pipe);
    });

    // 4 Alloy Wheels grounded cleanly at y = 0 (radius = 0.38)
    const sedanWheelCoords: Array<[number, number]> = [
      [-0.86, 1.38],
      [0.86, 1.38],
      [-0.86, -1.35],
      [0.86, -1.35],
    ];
    sedanWheelCoords.forEach(([wx, wz]) => {
      const w = createWheelAssembly(0.38, 0.24, tireMat, rimMat, chassisMat);
      w.position.set(wx, 0.38, wz);
      group.add(w);
      wheels.push(w);
    });
  } else {
    // --- HIGH-DETAIL TERMINAL TRACTOR TRUCK (کشنده کانتینربر) ---
    // 1. Heavy steel chassis rails + mudguards
    const chassis = new THREE.Mesh(
      new THREE.BoxGeometry(2.08, 0.44, 5.7),
      chassisMat
    );
    chassis.position.set(0, 0.82, -0.05);
    chassis.castShadow = true;
    group.add(chassis);

    // Rear mudguard deck & fifth-wheel hitch plate
    const deckPlate = new THREE.Mesh(
      new THREE.BoxGeometry(2.24, 0.14, 3.0),
      chassisMat
    );
    deckPlate.position.set(0, 1.08, -1.35);
    group.add(deckPlate);

    const hitch = new THREE.Mesh(
      new THREE.CylinderGeometry(0.68, 0.74, 0.18, 16),
      chromeMat
    );
    hitch.position.set(0, 1.2, -1.65);
    group.add(hitch);

    // Side diesel fuel tanks
    [-1.08, 1.08].forEach((tx) => {
      const tank = new THREE.Mesh(
        new THREE.CylinderGeometry(0.32, 0.32, 1.45, 14),
        chromeMat
      );
      tank.rotation.x = Math.PI / 2;
      tank.position.set(tx, 0.72, -0.05);
      group.add(tank);
    });

    // 2. Sculpted beveled aerodynamic tractor cab (+Z forward)
    const cabProfileGeo = createExtrudedProfile(
      [
        [0.35, 1.02],
        [0.35, 3.22],
        [1.1, 3.28],
        [2.18, 3.18],
        [2.52, 2.28],
        [2.64, 1.1],
        [2.56, 0.98],
      ],
      2.24,
      0.1
    );
    const cabBody = new THREE.Mesh(cabProfileGeo, bodyMat);
    cabBody.castShadow = true;
    group.add(cabBody);

    // White aero roof wind deflector & side visor stripe
    const roofDeflector = new THREE.Mesh(
      new THREE.BoxGeometry(2.14, 0.34, 1.32),
      trimMat
    );
    roofDeflector.position.set(0, 3.44, 1.05);
    roofDeflector.rotation.x = 0.18;
    group.add(roofDeflector);

    // Panoramic tinted windshield & side cab windows
    const windshield = new THREE.Mesh(
      new THREE.BoxGeometry(2.04, 0.84, 0.1),
      glassMat
    );
    windshield.position.set(0, 2.66, 2.42);
    windshield.rotation.x = -0.22;
    group.add(windshield);

    const sideGlass = new THREE.Mesh(
      new THREE.BoxGeometry(2.38, 0.72, 1.25),
      glassMat
    );
    sideGlass.position.set(0, 2.62, 1.46);
    group.add(sideGlass);

    // Sun visor over windshield
    const visor = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.14, 0.36), chassisMat);
    visor.position.set(0, 3.16, 2.38);
    visor.rotation.x = 0.2;
    group.add(visor);

    // Metallic radiator grille & horizontal chrome slats
    const grilleBg = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.82, 0.1), chassisMat);
    grilleBg.position.set(0, 1.62, 2.66);
    group.add(grilleBg);

    [1.36, 1.54, 1.72, 1.9].forEach((gy) => {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.05, 0.12), chromeMat);
      slat.position.set(0, gy, 2.68);
      group.add(slat);
    });

    // Heavy front bumper + tow hook
    const bumper = new THREE.Mesh(new THREE.BoxGeometry(2.44, 0.38, 0.32), chassisMat);
    bumper.position.set(0, 0.88, 2.78);
    group.add(bumper);

    // Twin LED headlights & rear tail lamps
    [-0.88, 0.88].forEach((hx) => {
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.2, 0.1), headlightMat);
      lamp.position.set(hx, 0.96, 2.91);
      group.add(lamp);

      const rearLamp = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.18, 0.1), taillightMat);
      rearLamp.position.set(hx, 0.82, -2.9);
      group.add(rearLamp);
    });

    // Side wing mirrors on arms
    [-1.3, 1.3].forEach((mx) => {
      const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.42, 0.18), chassisMat);
      mirror.position.set(mx, 2.48, 2.12);
      group.add(mirror);
    });

    // Vertical twin chrome exhaust stacks behind cab
    [-0.96, 0.96].forEach((ex) => {
      const exhaust = new THREE.Mesh(
        new THREE.CylinderGeometry(0.1, 0.1, 2.45, 12),
        chromeMat
      );
      exhaust.position.set(ex, 2.38, 0.06);
      group.add(exhaust);
    });

    // Roof safety beacon & twin chrome air horns
    const beacon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2, 0.22, 0.24, 14),
      beaconMat
    );
    beacon.position.set(0, 3.68, 1.48);
    group.add(beacon);

    [-0.58, 0.58].forEach((hx) => {
      const horn = new THREE.Mesh(
        new THREE.CylinderGeometry(0.04, 0.08, 0.45, 10),
        chromeMat
      );
      horn.rotation.x = Math.PI / 2;
      horn.position.set(hx, 3.66, 1.85);
      group.add(horn);
    });

    // Cab boarding steps, side pinstripes & rear mudflaps
    [-1.16, 1.16].forEach((sx) => {
      const step = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.07, 0.65), chromeMat);
      step.position.set(sx, 0.68, 1.25);
      group.add(step);

      const mudflap = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.45, 0.06), chassisMat);
      mudflap.position.set(sx * 0.96, 0.42, -2.62);
      group.add(mudflap);
    });

    const cabStripe = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.12, 1.85), trimMat);
    cabStripe.position.set(0, 1.82, 1.42);
    group.add(cabStripe);

    // 6 Heavy-Duty Wheels with alloy rims grounded at y = 0 (radius = 0.52)
    const wheelCoords: Array<[number, number]> = [
      [-1.12, 1.85],
      [1.12, 1.85],
      [-1.12, -0.75],
      [1.12, -0.75],
      [-1.12, -2.0],
      [1.12, -2.0],
    ];
    wheelCoords.forEach(([wx, wz]) => {
      const wheel = createWheelAssembly(0.52, 0.38, tireMat, rimMat, chassisMat);
      wheel.position.set(wx, 0.52, wz);
      group.add(wheel);
      wheels.push(wheel);
    });
  }

  // Static Ground Selection Ring (y = 0.14)
  const ringMat = new THREE.MeshBasicMaterial({
    color: hasAlarm ? waveColorHex : 0x326a8c,
    transparent: true,
    opacity: hasAlarm ? 0.8 : 0.0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const ringMesh = new THREE.Mesh(
    new THREE.RingGeometry(isSedan ? 2.5 : 3.2, isSedan ? 3.15 : 4.05, 36),
    ringMat
  );
  ringMesh.rotation.x = -Math.PI / 2;
  ringMesh.position.y = 0.14;
  group.add(ringMesh);

  // Triple Expanding Concentric Wave Rings (Red for off-route/critical, Yellow for road stop >5m)
  const waveInner = isSedan ? 2.1 : 2.8;
  const waveOuter = isSedan ? 2.9 : 3.75;

  const waveMat1 = new THREE.MeshBasicMaterial({
    color: waveColorHex,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const waveRing1 = new THREE.Mesh(new THREE.RingGeometry(waveInner, waveOuter, 40), waveMat1);
  waveRing1.rotation.x = -Math.PI / 2;
  waveRing1.position.y = 0.2;
  waveRing1.renderOrder = 5;
  waveRing1.visible = hasAlarm;
  group.add(waveRing1);

  const waveMat2 = new THREE.MeshBasicMaterial({
    color: waveColorHex,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const waveRing2 = new THREE.Mesh(new THREE.RingGeometry(waveInner, waveOuter, 40), waveMat2);
  waveRing2.rotation.x = -Math.PI / 2;
  waveRing2.position.y = 0.22;
  waveRing2.renderOrder = 5;
  waveRing2.visible = hasAlarm;
  group.add(waveRing2);

  const waveMat3 = new THREE.MeshBasicMaterial({
    color: waveColorHex,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const waveRing3 = new THREE.Mesh(new THREE.RingGeometry(waveInner, waveOuter, 40), waveMat3);
  waveRing3.rotation.x = -Math.PI / 2;
  waveRing3.position.y = 0.24;
  waveRing3.renderOrder = 5;
  waveRing3.visible = hasAlarm;
  group.add(waveRing3);

  // Propagate userData for fast raycast lookup on any child mesh
  group.traverse((obj) => {
    obj.userData.vehicleId = vehicle.id;
  });

  const startX = lngToWorldX(vehicle.lng);
  const startZ = latToWorldZ(vehicle.lat);
  const startYaw = headingToThreeYaw(vehicle.headingDeg);

  group.position.set(startX, 0, startZ);
  group.rotation.y = startYaw;

  const hash = vehicle.id
    .split('')
    .reduce((acc, ch) => acc + ch.charCodeAt(0), 0);

  return {
    group,
    bodyMat,
    beaconMat,
    ringMesh,
    ringMat,
    waveRing1,
    waveMat1,
    waveRing2,
    waveMat2,
    waveRing3,
    waveMat3,
    wheels,
    startX: startX,
    startZ: startZ,
    targetX: startX,
    targetZ: startZ,
    updateTime: performance.now(),
    updateDuration: 320,
    targetYaw: startYaw,
    currentYaw: startYaw,
    status: vehicle.status,
    vehicleType: vehicle.vehicleType,
    speedKmh: vehicle.speedKmh,
    hasCriticalAlert: vehicle.hasCriticalAlert,
    liveAlarmType: vehicle.liveAlarmType,
    phaseOffset: (hash % 10) * 0.1,
    code: vehicle.code,
    lastLabelKey: '',
  };
}

function createStsGantryCrane(
  colorHex: number
): THREE.Group {
  const crane = new THREE.Group();
  const frameMat = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: 0.45,
    metalness: 0.45,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: 0xd97724,
    roughness: 0.4,
    metalness: 0.35,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x263442,
    roughness: 0.65,
    metalness: 0.4,
  });

  // 4 Portal legs (grounded at y = 0) — muted matte finish
  const legGeo = new THREE.BoxGeometry(1.1, 20, 1.1);
  [
    [-4.5, -5.0],
    [4.5, -5.0],
    [-4.5, 5.0],
    [4.5, 5.0],
  ].forEach(([lx, lz]) => {
    const leg = new THREE.Mesh(legGeo, frameMat);
    leg.position.set(lx, 10, lz);
    leg.castShadow = true;
    crane.add(leg);
  });

  const upperBridge = new THREE.Mesh(
    new THREE.BoxGeometry(10.5, 1.5, 11.5),
    frameMat
  );
  upperBridge.position.set(0, 19.8, 0);
  crane.add(upperBridge);

  const boom = new THREE.Mesh(
    new THREE.BoxGeometry(2.6, 1.4, 34),
    accentMat
  );
  boom.position.set(0, 21.2, 8);
  boom.castShadow = true;
  crane.add(boom);

  const apex = new THREE.Mesh(
    new THREE.BoxGeometry(4.2, 6.5, 2.2),
    frameMat
  );
  apex.position.set(0, 24.5, 0);
  crane.add(apex);

  const machHouse = new THREE.Mesh(
    new THREE.BoxGeometry(4.4, 3.0, 6.0),
    darkMat
  );
  machHouse.position.set(0, 22.0, -5.5);
  crane.add(machHouse);

  const trolley = new THREE.Mesh(
    new THREE.BoxGeometry(3.2, 1.1, 3.0),
    darkMat
  );
  trolley.position.set(0, 20.0, 14.0);
  crane.add(trolley);

  // Operator Cabin suspended below trolley
  const opCab = new THREE.Mesh(
    new THREE.BoxGeometry(1.6, 1.4, 1.8),
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5 })
  );
  opCab.position.set(-1.1, 18.6, 14.0);
  crane.add(opCab);

  // Diagonal Steel Stay-Cables from Apex to Boom & Backstay
  const cableMat = new THREE.LineBasicMaterial({ color: 0x52606e });
  [
    [-1.4, 27.5, 0, -1.1, 21.8, 24.5],
    [1.4, 27.5, 0, 1.1, 21.8, 24.5],
    [-1.4, 27.5, 0, -1.1, 21.8, -8.5],
    [1.4, 27.5, 0, 1.1, 21.8, -8.5],
  ].forEach(([x1, y1, z1, x2, y2, z2]) => {
    const cableGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(x1, y1, z1),
      new THREE.Vector3(x2, y2, z2),
    ]);
    crane.add(new THREE.Line(cableGeo, cableMat));
  });

  const spreader = new THREE.Mesh(
    new THREE.BoxGeometry(2.8, 0.7, 6.2),
    accentMat
  );
  spreader.position.set(0, 11.5, 14.0);
  crane.add(spreader);

  return crane;
}

function createRtgYardCrane(): THREE.Group {
  const rtg = new THREE.Group();
  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x7b8d9e,
    roughness: 0.75,
    metalness: 0.25,
  });
  const topMat = new THREE.MeshStandardMaterial({
    color: 0xa67c52,
    roughness: 0.75,
    metalness: 0.2,
  });

  [
    [-8.5, -3.5],
    [8.5, -3.5],
    [-8.5, 3.5],
    [8.5, 3.5],
  ].forEach(([lx, lz]) => {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.75, 12.5, 0.75), frameMat);
    leg.position.set(lx, 6.25, lz);
    leg.castShadow = true;
    rtg.add(leg);
  });

  const girder = new THREE.Mesh(new THREE.BoxGeometry(18.2, 1.2, 8.2), topMat);
  girder.position.set(0, 12.8, 0);
  rtg.add(girder);

  return rtg;
}

function createContainerShip(): THREE.Group {
  const ship = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({
    color: 0x526273,
    roughness: 0.88,
    metalness: 0.08,
  });
  const bootMat = new THREE.MeshStandardMaterial({
    color: 0x8f5b5b,
    roughness: 0.9,
    metalness: 0.05,
  });
  const deckMat = new THREE.MeshStandardMaterial({
    color: 0x76828e,
    roughness: 0.92,
    metalness: 0.05,
  });
  const bridgeMat = new THREE.MeshStandardMaterial({
    color: 0xe3e7ec,
    roughness: 0.82,
    metalness: 0.04,
  });

  const boot = new THREE.Mesh(new THREE.BoxGeometry(16, 2.6, 76), bootMat);
  boot.position.set(0, 0.7, 0);
  ship.add(boot);

  const hull = new THREE.Mesh(new THREE.BoxGeometry(16.4, 4.2, 74), hullMat);
  hull.position.set(0, 4.0, 0);
  hull.castShadow = true;
  ship.add(hull);

  const bow = new THREE.Mesh(new THREE.ConeGeometry(8.2, 12, 4), hullMat);
  bow.rotation.y = Math.PI / 4;
  bow.rotation.x = Math.PI / 2;
  bow.scale.set(1, 0.85, 0.52);
  bow.position.set(0, 3.2, 42);
  ship.add(bow);

  const deck = new THREE.Mesh(new THREE.BoxGeometry(15.6, 0.4, 70), deckMat);
  deck.position.set(0, 6.3, 0);
  ship.add(deck);

  const bridge = new THREE.Mesh(
    new THREE.BoxGeometry(13.5, 10.5, 7.5),
    bridgeMat
  );
  bridge.position.set(0, 11.5, -27);
  bridge.castShadow = true;
  ship.add(bridge);

  // Muted matte deck containers so foreground vehicles remain the focal contrast
  const colors = [0x6e8296, 0x987470, 0x6f8773, 0x9c8b68, 0x677787];
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 3; col++) {
      const cMat = new THREE.MeshStandardMaterial({
        color: colors[(row + col) % colors.length],
        roughness: 0.88,
        metalness: 0.05,
      });
      const block = new THREE.Mesh(
        new THREE.BoxGeometry(4.2, 3.8, 10.5),
        cMat
      );
      block.position.set(-4.5 + col * 4.5, 8.4, -14 + row * 12);
      ship.add(block);
    }
  }

  return ship;
}

export const ShahidRajaee3DMap = forwardRef<
  ShahidRajaeeMapHandle,
  ShahidRajaee3DMapProps
>(function ShahidRajaee3DMap(
  {
    vehicles,
    selectedVehicle,
    trackingScope,
    showZones,
    showTraffic,
    showRoute,
    highlightedZoneId,
    measureMode,
    onSelectVehicle,
    onMeasuredMetersChange,
  },
  ref
) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const labelContainerRef = useRef<HTMLDivElement | null>(null);
  const [contextLost, setContextLost] = useState(false);

  // Mutable live state refs so React updates never rebuild the WebGL scene
  const selectedId = selectedVehicle?.id ?? '';
  const vehiclesRef = useRef(vehicles);
  const selectedIdRef = useRef(selectedId);
  const trackingScopeRef = useRef(trackingScope);
  const measureModeRef = useRef(measureMode);
  const routeKeyRef = useRef('');
  const onSelectVehicleRef = useRef(onSelectVehicle);
  const onMeasuredMetersRef = useRef(onMeasuredMetersChange);

  vehiclesRef.current = vehicles;
  selectedIdRef.current = selectedId;
  trackingScopeRef.current = trackingScope;
  measureModeRef.current = measureMode;
  onSelectVehicleRef.current = onSelectVehicle;
  onMeasuredMetersRef.current = onMeasuredMetersChange;

  const sceneRefs = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    rigs: Map<string, TractorRig>;
    vehiclesRoot: THREE.Group;
    zonesGroup: THREE.Group;
    trafficGroup: THREE.Group;
    routeGroup: THREE.Group;
    measureGroup: THREE.Group;
    measurePts: THREE.Vector3[];
    zoneMeshes: Map<string, { fill: THREE.Mesh; border: THREE.LineLoop; baseOpacity: number }>;
    labelsMap: Map<string, HTMLDivElement>;
    resetOverview: () => void;
    snapFollow: () => void;
  } | null>(null);

  useImperativeHandle(
    ref,
    () => ({
      zoomIn: () => {
        const ctx = sceneRefs.current;
        if (!ctx) return;
        const offset = new THREE.Vector3()
          .copy(ctx.camera.position)
          .sub(ctx.controls.target);
        offset.multiplyScalar(0.78);
        if (offset.length() < 18) offset.setLength(18);
        ctx.camera.position.copy(ctx.controls.target).add(offset);
        ctx.controls.update();
      },
      zoomOut: () => {
        const ctx = sceneRefs.current;
        if (!ctx) return;
        const offset = new THREE.Vector3()
          .copy(ctx.camera.position)
          .sub(ctx.controls.target);
        offset.multiplyScalar(1.25);
        if (offset.length() > 420) offset.setLength(420);
        ctx.camera.position.copy(ctx.controls.target).add(offset);
        ctx.controls.update();
      },
      fitAll: () => {
        sceneRefs.current?.resetOverview();
      },
    }),
    []
  );

  // 1. Mount & build Shahid Rajaee Port 3D scene once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const width = container.clientWidth || 800;
    const height = container.clientHeight || 480;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(
      isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2)
    );
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const skyColor = new THREE.Color('#DFE4EA');
    scene.background = skyColor;
    scene.fog = new THREE.FogExp2(0xdfe4ea, 0.0017);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTex = pmrem.fromScene(roomEnv, 0.04).texture;
    scene.environment = envTex;
    scene.environmentIntensity = 0.45;
    roomEnv.dispose();
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(46, width / height, 0.5, 1600);
    camera.position.set(-20, 155, 225);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI / 2 - 0.06;
    controls.minDistance = 16;
    controls.maxDistance = 420;
    controls.target.set(0, 0, -5);
    controls.update();

    // Lighting
    const hemiLight = new THREE.HemisphereLight(0xe4ebf2, 0x6c7680, 0.95);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff7ea, 1.55);
    keyLight.position.set(120, 190, 110);
    keyLight.castShadow = !isSoftwareGl;
    if (!isSoftwareGl) {
      keyLight.shadow.mapSize.set(2048, 2048);
      keyLight.shadow.camera.near = 20;
      keyLight.shadow.camera.far = 520;
      keyLight.shadow.camera.left = -210;
      keyLight.shadow.camera.right = 210;
      keyLight.shadow.camera.top = 200;
      keyLight.shadow.camera.bottom = -200;
      keyLight.shadow.bias = -0.0005;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xcddceb, 0.42);
    rimLight.position.set(-140, 80, -120);
    scene.add(rimLight);

    // ---------------------------------------------------------
    // SHAHID RAJAEE PORT 3D INFRASTRUCTURE (MATTE & MUTED SO VEHICLES POP)
    // ---------------------------------------------------------
    const portStatic = new THREE.Group();
    scene.add(portStatic);

    // Desaturated Matte Persian Gulf Water Plane (y = -0.45)
    const waterMat = new THREE.MeshStandardMaterial({
      color: 0xa6bac9,
      roughness: 0.88,
      metalness: 0.05,
    });
    const waterMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1800, 1800),
      waterMat
    );
    waterMesh.rotation.x = -Math.PI / 2;
    waterMesh.position.y = -0.45;
    waterMesh.receiveShadow = true;
    portStatic.add(waterMesh);

    const concreteMat = new THREE.MeshStandardMaterial({
      color: 0xd9dee4,
      roughness: 0.96,
      metalness: 0.0,
    });
    const quayWallMat = new THREE.MeshStandardMaterial({
      color: 0x98a3ae,
      roughness: 0.95,
      metalness: 0.02,
    });
    const asphaltMat = new THREE.MeshStandardMaterial({
      color: 0x5c6670,
      roughness: 0.94,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const stripeMat = new THREE.MeshBasicMaterial({ color: 0xcbd2da });

    // Helper to build a thick quay/land pad from geographic lat/lng bounds (top surface at y = 0)
    const addQuayPad = (
      latMin: number,
      latMax: number,
      lngMin: number,
      lngMax: number,
      height = 1.4
    ) => {
      const x1 = lngToWorldX(lngMin);
      const x2 = lngToWorldX(lngMax);
      const z1 = latToWorldZ(latMax);
      const z2 = latToWorldZ(latMin);
      const w = Math.abs(x2 - x1);
      const d = Math.abs(z2 - z1);
      const cx = (x1 + x2) / 2;
      const cz = (z1 + z2) / 2;

      const base = new THREE.Mesh(
        new THREE.BoxGeometry(w, height, d),
        quayWallMat
      );
      base.position.set(cx, -height / 2 - 0.02, cz);
      base.receiveShadow = true;
      portStatic.add(base);

      const deck = new THREE.Mesh(
        new THREE.BoxGeometry(w, 0.12, d),
        concreteMat
      );
      deck.position.set(cx, -0.06, cz);
      deck.receiveShadow = true;
      portStatic.add(deck);
    };

    // Main Northern Container Yard Reclamation Pad
    addQuayPad(27.1144, 27.1275, 56.0495, 56.085, 1.4);
    // West Pier Finger (West of Basin 2)
    addQuayPad(27.1055, 27.1144, 56.0518, 56.0548, 1.4);
    // Central Pier Finger (Between Basin 2 & Basin 1)
    addQuayPad(27.1060, 27.1144, 56.0628, 56.0658, 1.4);
    // East Pier Finger (East of Basin 1)
    addQuayPad(27.1062, 27.1144, 56.0746, 56.0815, 1.4);

    // Western & Eastern Breakwaters
    const breakwaterMat = new THREE.MeshStandardMaterial({
      color: 0x67727d,
      roughness: 0.94,
      metalness: 0.05,
    });
    const addPolylineBarrier = (
      pts: Array<[number, number]>,
      widthM: number,
      heightM: number,
      mat: THREE.Material,
      yCenter: number
    ) => {
      for (let i = 0; i < pts.length - 1; i++) {
        const x1 = lngToWorldX(pts[i][1]);
        const z1 = latToWorldZ(pts[i][0]);
        const x2 = lngToWorldX(pts[i + 1][1]);
        const z2 = latToWorldZ(pts[i + 1][0]);
        const len = Math.hypot(x2 - x1, z2 - z1);
        const seg = new THREE.Mesh(
          new THREE.BoxGeometry(widthM, heightM, len + widthM * 0.4),
          mat
        );
        seg.position.set((x1 + x2) / 2, yCenter, (z1 + z2) / 2);
        seg.rotation.y = Math.atan2(x2 - x1, z2 - z1);
        seg.castShadow = true;
        seg.receiveShadow = true;
        portStatic.add(seg);
      }
    };

    addPolylineBarrier(PORT_GEO_FEATURES.westBreakwater, 6.5, 2.2, breakwaterMat, 0.4);
    addPolylineBarrier(PORT_GEO_FEATURES.eastBreakwater, 6.5, 2.2, breakwaterMat, 0.4);

    // Asphalt Road Network (y = 0.04, strictly >= 0.02 above deck y = 0)
    PORT_GEO_FEATURES.mainRoads.forEach((road) => {
      addPolylineBarrier(road, 6.8, 0.05, asphaltMat, 0.03);
      addPolylineBarrier(road, 0.25, 0.02, stripeMat, 0.065);
    });

    // STS Gantry Cranes along Basin 2 & Basin 1 Quays (muted slate so foreground pops)
    const stsPlacements: Array<{ lat: number; lng: number; rotY: number; color: number }> = [
      { lat: 27.1141, lng: 56.0566, rotY: 0, color: 0x6f8396 },
      { lat: 27.1141, lng: 56.0604, rotY: 0, color: 0x6f8396 },
      { lat: 27.1105, lng: 56.0631, rotY: -Math.PI / 2, color: 0x77899b },
      { lat: 27.1141, lng: 56.0684, rotY: 0, color: 0x6f8396 },
      { lat: 27.1141, lng: 56.0724, rotY: 0, color: 0x77899b },
    ];
    stsPlacements.forEach((p) => {
      const crane = createStsGantryCrane(p.color);
      crane.position.set(lngToWorldX(p.lng), 0, latToWorldZ(p.lat));
      crane.rotation.y = p.rotY;
      portStatic.add(crane);
    });

    // Two Berthed Container Vessels in Basin 2 & Basin 1
    const shipWest = createContainerShip();
    shipWest.position.set(lngToWorldX(56.0596), -0.45, latToWorldZ(27.1112));
    shipWest.rotation.y = Math.PI / 2;
    portStatic.add(shipWest);

    const shipEast = createContainerShip();
    shipEast.position.set(lngToWorldX(56.0708), -0.45, latToWorldZ(27.1108));
    shipEast.rotation.y = Math.PI / 2;
    portStatic.add(shipEast);

    // Instanced Shipping Container Depot Stacks (مات و کم‌کنتراست برای برجسته‌سازی خودروها)
    const containerGeo = new THREE.BoxGeometry(5.6, 2.4, 2.4);
    const containerMat = new THREE.MeshStandardMaterial({
      roughness: 0.9,
      metalness: 0.04,
    });
    const rows = 5;
    const cols = 10;
    const maxLevels = 3;
    const totalInstances = rows * cols * maxLevels;
    const instContainers = new THREE.InstancedMesh(
      containerGeo,
      containerMat,
      totalInstances
    );
    instContainers.castShadow = !isSoftwareGl;
    instContainers.receiveShadow = true;
    instContainers.frustumCulled = false;

    const palette = [
      new THREE.Color(0x708294),
      new THREE.Color(0x947672),
      new THREE.Color(0x6d8473),
      new THREE.Color(0x9b8c6e),
      new THREE.Color(0x6c7a88),
      new THREE.Color(0x788898),
    ];
    const dummy = new THREE.Object3D();
    const originX = lngToWorldX(56.0558);
    const originZ = latToWorldZ(27.1228);
    let idx = 0;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const stackH = ((r * 3 + c * 7) % 3) + 1;
        for (let lv = 0; lv < maxLevels; lv++) {
          if (lv < stackH) {
            dummy.position.set(
              originX + c * 9.8,
              1.2 + lv * 2.45,
              originZ + r * 6.0
            );
            dummy.scale.set(1, 1, 1);
          } else {
            dummy.position.set(0, -50, 0);
            dummy.scale.set(0.001, 0.001, 0.001);
          }
          dummy.updateMatrix();
          instContainers.setMatrixAt(idx, dummy.matrix);
          instContainers.setColorAt(
            idx,
            palette[(r * 5 + c * 2 + lv) % palette.length]
          );
          idx++;
        }
      }
    }
    instContainers.instanceMatrix.needsUpdate = true;
    if (instContainers.instanceColor) instContainers.instanceColor.needsUpdate = true;
    portStatic.add(instContainers);

    // Central Workshop Hangar & Fuel Station Canopy (matte)
    const workshop = new THREE.Mesh(
      new THREE.BoxGeometry(24, 7.5, 18),
      new THREE.MeshStandardMaterial({ color: 0xe2e6eb, roughness: 0.9 })
    );
    workshop.position.set(lngToWorldX(56.0746), 3.75, latToWorldZ(27.1216));
    workshop.castShadow = true;
    portStatic.add(workshop);

    const workshopRoof = new THREE.Mesh(
      new THREE.BoxGeometry(25, 0.8, 19),
      new THREE.MeshStandardMaterial({ color: 0x73889b, roughness: 0.85 })
    );
    workshopRoof.position.set(lngToWorldX(56.0746), 7.9, latToWorldZ(27.1216));
    portStatic.add(workshopRoof);

    const fuelCanopy = new THREE.Mesh(
      new THREE.BoxGeometry(16, 0.8, 14),
      new THREE.MeshStandardMaterial({ color: 0xa87c56, roughness: 0.82 })
    );
    fuelCanopy.position.set(lngToWorldX(56.0783), 6.2, latToWorldZ(27.1214));
    portStatic.add(fuelCanopy);

    // Fuel station pillars & Northern Customs Weighbridge Gatehouse
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.8 });
    [
      [-6, -5],
      [6, -5],
      [-6, 5],
      [6, 5],
    ].forEach(([px, pz]) => {
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 6.0, 10), pillarMat);
      pillar.position.set(
        lngToWorldX(56.0783) + px,
        3.0,
        latToWorldZ(27.1214) + pz
      );
      portStatic.add(pillar);
    });

    const gateCanopy = new THREE.Mesh(
      new THREE.BoxGeometry(22, 1.0, 8.5),
      new THREE.MeshStandardMaterial({ color: 0x6e8296, roughness: 0.85 })
    );
    gateCanopy.position.set(lngToWorldX(56.0673), 5.6, latToWorldZ(27.1240));
    portStatic.add(gateCanopy);
    [-9.5, 0, 9.5].forEach((gx) => {
      const post = new THREE.Mesh(new THREE.BoxGeometry(1.1, 5.4, 2.2), pillarMat);
      post.position.set(lngToWorldX(56.0673) + gx, 2.7, latToWorldZ(27.1240));
      portStatic.add(post);
    });

    // Central Pier Arterial Roundabout Island
    const roundabout = new THREE.Mesh(
      new THREE.CylinderGeometry(5.8, 6.2, 0.35, 24),
      new THREE.MeshStandardMaterial({ color: 0xb8c3ce, roughness: 0.92 })
    );
    roundabout.position.set(lngToWorldX(56.0643), 0.18, latToWorldZ(27.1190));
    portStatic.add(roundabout);

    // 2 RTG Yard Gantry Cranes inside Container Depot
    [56.0595, 56.0635].forEach((rlng) => {
      const rtg = createRtgYardCrane();
      rtg.position.set(lngToWorldX(rlng), 0, latToWorldZ(27.1214));
      portStatic.add(rtg);
    });

    // STS Crane Rail Tracks + Mooring Bollards along Quay Wall
    const railMat = new THREE.MeshStandardMaterial({ color: 0x5c6a78, roughness: 0.7 });
    const railX1 = lngToWorldX(56.0545);
    const railX2 = lngToWorldX(56.0748);
    const railZ = latToWorldZ(27.1143);
    const railMesh = new THREE.Mesh(
      new THREE.BoxGeometry(Math.abs(railX2 - railX1), 0.12, 0.45),
      railMat
    );
    railMesh.position.set((railX1 + railX2) / 2, 0.06, railZ);
    portStatic.add(railMesh);

    const bollardGeo = new THREE.CylinderGeometry(0.32, 0.42, 0.75, 10);
    for (let i = 0; i <= 10; i++) {
      const blng = 56.055 + i * 0.0019;
      const bollard = new THREE.Mesh(bollardGeo, railMat);
      bollard.position.set(lngToWorldX(blng), 0.37, latToWorldZ(27.1144));
      portStatic.add(bollard);
    }

    // 6 High-Mast Terminal Floodlight Towers
    const mastGeo = new THREE.CylinderGeometry(0.24, 0.42, 24, 10);
    const headGeo = new THREE.BoxGeometry(2.6, 0.55, 1.2);
    const headMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      emissive: 0xfef9c3,
      emissiveIntensity: 0.35,
      roughness: 0.4,
    });
    [
      [27.1148, 56.0542],
      [27.1148, 56.0643],
      [27.1148, 56.0748],
      [27.1234, 56.0555],
      [27.1234, 56.0643],
      [27.1234, 56.0748],
    ].forEach(([mlat, mlng]) => {
      const wx = lngToWorldX(mlng);
      const wz = latToWorldZ(mlat);
      const mast = new THREE.Mesh(mastGeo, pillarMat);
      mast.position.set(wx, 12, wz);
      portStatic.add(mast);
      const head = new THREE.Mesh(headGeo, headMat);
      head.position.set(wx, 24.1, wz);
      portStatic.add(head);
    });

    // Dynamic Groups
    const zonesGroup = new THREE.Group();
    const trafficGroup = new THREE.Group();
    const routeGroup = new THREE.Group();
    const vehiclesRoot = new THREE.Group();
    const measureGroup = new THREE.Group();
    scene.add(zonesGroup, trafficGroup, routeGroup, vehiclesRoot, measureGroup);

    // Prebuild Terminal Zone Overlays
    const zoneMeshes = new Map<
      string,
      { fill: THREE.Mesh; border: THREE.LineLoop; baseOpacity: number }
    >();
    const zoneColorMap: Record<string, number> = {
      normal: 0x2e7d32,
      warning: 0x326a8c,
      critical: 0xc62828,
      restricted: 0x8e1b1b,
    };

    TERMINAL_ZONES.forEach((zone) => {
      const [[latMin, lngMin], [latMax, lngMax]] = zone.geoBounds;
      const x1 = lngToWorldX(lngMin);
      const x2 = lngToWorldX(lngMax);
      const z1 = latToWorldZ(latMax);
      const z2 = latToWorldZ(latMin);
      const w = Math.abs(x2 - x1);
      const d = Math.abs(z2 - z1);
      const cx = (x1 + x2) / 2;
      const cz = (z1 + z2) / 2;
      const color = zoneColorMap[zone.congestionLevel] ?? 0x326a8c;
      const baseOpacity = zone.congestionLevel === 'critical' ? 0.24 : 0.16;

      const fill = new THREE.Mesh(
        new THREE.PlaneGeometry(w, d),
        new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity: baseOpacity,
          depthWrite: false,
        })
      );
      fill.rotation.x = -Math.PI / 2;
      fill.position.set(cx, 0.08, cz);
      zonesGroup.add(fill);

      const borderGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(x1, 0.14, z1),
        new THREE.Vector3(x2, 0.14, z1),
        new THREE.Vector3(x2, 0.14, z2),
        new THREE.Vector3(x1, 0.14, z2),
      ]);
      const border = new THREE.LineLoop(
        borderGeo,
        new THREE.LineBasicMaterial({ color })
      );
      zonesGroup.add(border);

      zoneMeshes.set(zone.id, { fill, border, baseOpacity });
    });

    // Traffic Corridors (y = 0.095)
    const addTrafficStrip = (
      lat1: number,
      lng1: number,
      lat2: number,
      lng2: number,
      color: number
    ) => {
      const x1 = lngToWorldX(lng1);
      const z1 = latToWorldZ(lat1);
      const x2 = lngToWorldX(lng2);
      const z2 = latToWorldZ(lat2);
      const len = Math.hypot(x2 - x1, z2 - z1);
      const strip = new THREE.Mesh(
        new THREE.PlaneGeometry(4.5, len),
        new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity: 0.65,
          depthWrite: false,
        })
      );
      strip.rotation.x = -Math.PI / 2;
      strip.rotation.z = -Math.atan2(x2 - x1, z2 - z1);
      strip.position.set((x1 + x2) / 2, 0.095, (z1 + z2) / 2);
      trafficGroup.add(strip);
    };
    addTrafficStrip(27.1148, 56.0545, 27.1148, 56.0638, 0xc62828);
    addTrafficStrip(27.1148, 56.0650, 27.1148, 56.0745, 0xb7791f);
    addTrafficStrip(27.1190, 56.0540, 27.1190, 56.0815, 0x2e7d32);
    trafficGroup.visible = false;

    const rigs = new Map<string, TractorRig>();
    const labelsMap = new Map<string, HTMLDivElement>();

    const resetOverview = () => {
      controls.target.set(0, 0, -5);
      camera.position.set(-20, 155, 225);
      controls.update();
    };

    const snapFollow = () => {
      const rig = rigs.get(selectedIdRef.current);
      if (!rig) return;
      const vx = rig.group.position.x;
      const vz = rig.group.position.z;
      controls.target.set(vx, 1.8, vz);
      camera.position.set(
        vx - Math.sin(rig.currentYaw) * 32,
        22,
        vz - Math.cos(rig.currentYaw) * 32
      );
      controls.update();
    };

    sceneRefs.current = {
      scene,
      camera,
      controls,
      rigs,
      vehiclesRoot,
      zonesGroup,
      trafficGroup,
      routeGroup,
      measureGroup,
      measurePts: [],
      zoneMeshes,
      labelsMap,
      resetOverview,
      snapFollow,
    };

    // Raycasting for clicking 3D tractors or ground measurement points
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const groundHit = new THREE.Vector3();
    let downX = 0;
    let downY = 0;

    const onPointerDown = (ev: PointerEvent) => {
      downX = ev.clientX;
      downY = ev.clientY;
    };

    const onPointerUp = (ev: PointerEvent) => {
      const moved = Math.hypot(ev.clientX - downX, ev.clientY - downY);
      if (moved > 6) return;

      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);

      if (measureModeRef.current) {
        if (raycaster.ray.intersectPlane(groundPlane, groundHit)) {
          const ctx = sceneRefs.current;
          if (!ctx) return;
          ctx.measurePts =
            ctx.measurePts.length >= 2
              ? [groundHit.clone()]
              : [...ctx.measurePts, groundHit.clone()];

          while (ctx.measureGroup.children.length > 0) {
            const child = ctx.measureGroup.children[0] as THREE.Mesh | THREE.Line;
            ctx.measureGroup.remove(child);
            child.geometry.dispose();
          }

          const pinGeo = new THREE.SphereGeometry(1.1, 12, 12);
          const pinMat = new THREE.MeshBasicMaterial({ color: 0x326a8c });
          ctx.measurePts.forEach((p) => {
            const pin = new THREE.Mesh(pinGeo, pinMat);
            pin.position.set(p.x, 0.8, p.z);
            ctx.measureGroup.add(pin);
          });

          if (ctx.measurePts.length === 2) {
            const lineGeo = new THREE.BufferGeometry().setFromPoints([
              new THREE.Vector3(ctx.measurePts[0].x, 0.5, ctx.measurePts[0].z),
              new THREE.Vector3(ctx.measurePts[1].x, 0.5, ctx.measurePts[1].z),
            ]);
            const line = new THREE.Line(
              lineGeo,
              new THREE.LineBasicMaterial({ color: 0x326a8c })
            );
            ctx.measureGroup.add(line);
            const distMeters = Math.round(
              ctx.measurePts[0].distanceTo(ctx.measurePts[1]) * 10
            );
            onMeasuredMetersRef.current(distMeters);
          } else {
            onMeasuredMetersRef.current(null);
          }
        }
        return;
      }

      const hits = raycaster.intersectObjects(vehiclesRoot.children, true);
      if (hits.length > 0) {
        const hitId = hits[0].object.userData.vehicleId as string | undefined;
        if (hitId) {
          onSelectVehicleRef.current(hitId);
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    // WebGL Context Loss Guard
    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const handleContextRestored = () => {
      setContextLost(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener(
      'webglcontextrestored',
      handleContextRestored
    );

    // ResizeObserver
    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.max(100, entry.contentRect.width);
      const h = Math.max(100, entry.contentRect.height);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    // Pre-allocated animation loop helpers (zero GC inside tick)
    const _projVec = new THREE.Vector3();
    const _prevTarget = new THREE.Vector3();
    const _targetDelta = new THREE.Vector3();
    let prevTime = performance.now();
    let disposed = false;
    let rafId = 0;
    let timerId = 0;
    let lastSelectedFollowed = selectedIdRef.current;
    let lastScopeFollowed = trackingScopeRef.current;

    const afterDraw = (fn: () => void) => {
      if (!isSoftwareGl) {
        rafId = requestAnimationFrame(fn);
        return;
      }
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      if (sync) {
        const poll = () => {
          if (disposed) return;
          if (
            gl.clientWaitSync(sync, 0, 0) !== gl.TIMEOUT_EXPIRED
          ) {
            gl.deleteSync(sync);
            rafId = requestAnimationFrame(fn);
          } else {
            timerId = window.setTimeout(poll, 25);
          }
        };
        timerId = window.setTimeout(poll, 25);
      } else {
        timerId = window.setTimeout(fn, 25);
      }
    };

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min((now - prevTime) / 1000, 0.08);
      prevTime = now;

      const curSelectedId = selectedIdRef.current;
      const curScope = trackingScopeRef.current;
      const labelContainer = labelContainerRef.current;
      const cw = renderer.domElement.clientWidth || 1;
      const ch = renderer.domElement.clientHeight || 1;

      rigs.forEach((rig, id) => {
        // Constant-velocity linear glide between telemetry ticks (no burst/deceleration stutter)
        const alpha =
          rig.updateDuration > 0
            ? Math.min(1, (now - rig.updateTime) / rig.updateDuration)
            : 1;
        rig.group.position.x = rig.startX + (rig.targetX - rig.startX) * alpha;
        rig.group.position.z = rig.startZ + (rig.targetZ - rig.startZ) * alpha;

        // Smooth exponential steering yaw interpolation
        const yawDiff = shortestAngleDiff(rig.currentYaw, rig.targetYaw);
        rig.currentYaw += yawDiff * (1 - Math.exp(-8.5 * dt));
        rig.group.rotation.y = rig.currentYaw;

        // Spin wheels smoothly while moving
        if (rig.status === 'moving' && rig.speedKmh > 0) {
          const spin = (rig.speedKmh / 3.6) * dt * 0.85;
          rig.wheels.forEach((w) => {
            w.rotation.x += spin;
          });
        }

        // Animate triple concentric red/yellow wave rings on alarm vehicles (zero GC)
        const hasAlarm = Boolean(rig.liveAlarmType || rig.hasCriticalAlert);
        if (hasAlarm) {
          rig.waveRing1.visible = true;
          rig.waveRing2.visible = true;
          rig.waveRing3.visible = true;
          const p1 = (now * 0.00068 + rig.phaseOffset) % 1;
          const p2 = (p1 + 0.333) % 1;
          const p3 = (p1 + 0.666) % 1;
          const s1 = 1 + p1 * 2.25;
          const s2 = 1 + p2 * 2.25;
          const s3 = 1 + p3 * 2.25;
          rig.waveRing1.scale.set(s1, s1, 1);
          rig.waveMat1.opacity = (1 - p1) * 0.92;
          rig.waveRing2.scale.set(s2, s2, 1);
          rig.waveMat2.opacity = (1 - p2) * 0.92;
          rig.waveRing3.scale.set(s3, s3, 1);
          rig.waveMat3.opacity = (1 - p3) * 0.92;
        } else {
          rig.waveRing1.visible = false;
          rig.waveRing2.visible = false;
          rig.waveRing3.visible = false;
        }

        // Update 2D projected DOM label (selected, alarm vehicles, or moving in 'all' mode)
        const labelEl = labelsMap.get(id);
        if (labelEl && labelContainer) {
          const isSel = id === curSelectedId;
          const showLabel =
            isSel || hasAlarm || (curScope === 'all' && rig.status === 'moving');
          if (!showLabel) {
            labelEl.style.display = 'none';
          } else {
            _projVec.set(
              rig.group.position.x,
              rig.vehicleType === 'sedan' ? 3.1 : 4.8,
              rig.group.position.z
            );
            _projVec.project(camera);
            if (_projVec.z > 1 || _projVec.z < -1) {
              labelEl.style.display = 'none';
            } else {
              const px = (_projVec.x * 0.5 + 0.5) * cw;
              const py = (-_projVec.y * 0.5 + 0.5) * ch;
              if (px < -40 || px > cw + 40 || py < -30 || py > ch + 30) {
                labelEl.style.display = 'none';
              } else {
                labelEl.style.display = 'block';
                labelEl.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(
                  1
                )}px, 0) translate(-50%, -100%)`;
              }
            }
          }
        }
      });

      // Follow camera mode: smoothly move BOTH target and camera alongside moving tractor
      if (curScope === 'follow') {
        const rig = rigs.get(curSelectedId);
        if (rig) {
          if (
            lastScopeFollowed !== 'follow' ||
            lastSelectedFollowed !== curSelectedId
          ) {
            // Smoothly snap close when switching into follow or picking another tractor
            const desiredTargetX = rig.group.position.x;
            const desiredTargetZ = rig.group.position.z;
            const desiredCamX = desiredTargetX - Math.sin(rig.currentYaw) * 32;
            const desiredCamZ = desiredTargetZ - Math.cos(rig.currentYaw) * 32;

            controls.target.x = THREE.MathUtils.damp(
              controls.target.x,
              desiredTargetX,
              5.5,
              dt
            );
            controls.target.y = THREE.MathUtils.damp(controls.target.y, 1.8, 5.5, dt);
            controls.target.z = THREE.MathUtils.damp(
              controls.target.z,
              desiredTargetZ,
              5.5,
              dt
            );
            camera.position.x = THREE.MathUtils.damp(
              camera.position.x,
              desiredCamX,
              5.5,
              dt
            );
            camera.position.y = THREE.MathUtils.damp(camera.position.y, 22, 5.5, dt);
            camera.position.z = THREE.MathUtils.damp(
              camera.position.z,
              desiredCamZ,
              5.5,
              dt
            );

            if (
              Math.hypot(
                controls.target.x - desiredTargetX,
                controls.target.z - desiredTargetZ
              ) < 1.5
            ) {
              lastScopeFollowed = curScope;
              lastSelectedFollowed = curSelectedId;
            }
          } else {
            _prevTarget.copy(controls.target);
            controls.target.x = THREE.MathUtils.damp(
              controls.target.x,
              rig.group.position.x,
              9.0,
              dt
            );
            controls.target.y = THREE.MathUtils.damp(controls.target.y, 1.8, 9.0, dt);
            controls.target.z = THREE.MathUtils.damp(
              controls.target.z,
              rig.group.position.z,
              9.0,
              dt
            );
            _targetDelta.copy(controls.target).sub(_prevTarget);
            camera.position.add(_targetDelta);
          }
        }
      } else {
        if (lastScopeFollowed !== 'all') {
          lastScopeFollowed = 'all';
        }
        lastSelectedFollowed = curSelectedId;
      }

      controls.update();
      renderer.render(scene, camera);
      afterDraw(tick);
    };

    afterDraw(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      clearTimeout(timerId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener(
        'webglcontextrestored',
        handleContextRestored
      );
      controls.dispose();
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.Line) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else {
            obj.material.dispose();
          }
        }
      });
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      sceneRefs.current = null;
    };
  }, []);

  // 2. Sync live vehicles with 3D TractorRigs & DOM Labels
  useEffect(() => {
    const ctx = sceneRefs.current;
    const labelContainer = labelContainerRef.current;
    if (!ctx || !labelContainer) return;

    const locatedVehicles = vehicles.filter(
      (v): v is Vehicle & { lat: number; lng: number } =>
        v.lat !== null &&
        v.lng !== null &&
        Number.isFinite(v.lat) &&
        Number.isFinite(v.lng) &&
        (!v.radpoo || v.radpoo.locValid)
    );
    const activeIds = new Set(locatedVehicles.map((v) => v.id));

    // Remove hidden/filtered vehicles
    ctx.rigs.forEach((rig, id) => {
      if (!activeIds.has(id)) {
        ctx.vehiclesRoot.remove(rig.group);
        ctx.rigs.delete(id);
        const lbl = ctx.labelsMap.get(id);
        if (lbl && lbl.parentNode === labelContainer) {
          labelContainer.removeChild(lbl);
        }
        ctx.labelsMap.delete(id);
      }
    });

    const now = performance.now();

    locatedVehicles.forEach((v) => {
      const isSelected = v.id === selectedId;
      let rig = ctx.rigs.get(v.id);
      if (!rig) {
        rig = createTractorRig(v);
        ctx.rigs.set(v.id, rig);
        ctx.vehiclesRoot.add(rig.group);

        const lbl = document.createElement('div');
        lbl.style.position = 'absolute';
        lbl.style.top = '0px';
        lbl.style.left = '0px';
        lbl.style.pointerEvents = 'none';
        lbl.style.willChange = 'transform';
        lbl.dir = 'ltr';
        labelContainer.appendChild(lbl);
        ctx.labelsMap.set(v.id, lbl);
      }

      const nextX = lngToWorldX(v.lng);
      const nextZ = latToWorldZ(v.lat);
      if (Math.hypot(nextX - rig.targetX, nextZ - rig.targetZ) > 0.002) {
        rig.startX = rig.group.position.x;
        rig.startZ = rig.group.position.z;
        rig.targetX = nextX;
        rig.targetZ = nextZ;
        rig.updateTime = now;
        rig.updateDuration = v.radpoo && (!v.radpoo.canInterpolate || v.radpoo.communicationInterrupted || v.radpoo.isHistoricalSnapshot) ? 0 : 320;
      }

      rig.targetYaw = headingToThreeYaw(v.headingDeg);
      rig.status = v.status;
      rig.speedKmh = v.speedKmh;
      rig.hasCriticalAlert = v.hasCriticalAlert;
      rig.liveAlarmType = v.liveAlarmType;

      rig.bodyMat.color.setHex(getStatusHex(v.status, v.vehicleType));
      const hasAlarm = Boolean(v.liveAlarmType || v.hasCriticalAlert);
      const waveHex = getWaveColorHex(v.liveAlarmType, v.hasCriticalAlert);

      rig.beaconMat.color.setHex(
        v.liveAlarmType === 'road_stop_5m'
          ? 0xeab308
          : hasAlarm
          ? 0xef4444
          : 0xf59e0b
      );
      rig.beaconMat.emissive.setHex(
        v.liveAlarmType === 'road_stop_5m'
          ? 0xeab308
          : hasAlarm
          ? 0xef4444
          : 0xf59e0b
      );
      rig.beaconMat.emissiveIntensity = v.engineOn || hasAlarm ? 1.05 : 0.1;

      rig.waveMat1.color.setHex(waveHex);
      rig.waveMat2.color.setHex(waveHex);
      rig.waveMat3.color.setHex(waveHex);

      if (hasAlarm || isSelected) {
        rig.ringMat.color.setHex(hasAlarm ? waveHex : 0x326a8c);
        rig.ringMat.opacity = hasAlarm ? 0.85 : 0.78;
      } else {
        rig.ringMat.opacity = 0;
      }

      const labelKey = `${v.code}|${v.vehicleType}|${v.status}|${v.speedKmh}|${v.liveAlarmType ?? ''}|${v.hasCriticalAlert}|${isSelected}`;
      if (rig.lastLabelKey !== labelKey) {
        rig.lastLabelKey = labelKey;
        const alarmTag =
          v.liveAlarmType === 'road_stop_5m'
            ? `توقف ${v.roadStopMinutes ?? 5}+ د`
            : v.liveAlarmType === 'off_route'
            ? 'خروج از مسیر'
            : v.liveAlarmType === 'critical_sensor'
            ? 'آلارم بحرانی'
            : '';
        const borderCol =
          v.liveAlarmType === 'road_stop_5m'
            ? '#FACC15'
            : hasAlarm
            ? '#EF4444'
            : isSelected
            ? '#7297B4'
            : 'rgba(255,255,255,0.22)';
        const typeLabel = v.vehicleType === 'sedan' ? 'سواری' : 'کشنده';

        const lbl = ctx.labelsMap.get(v.id);
        if (lbl) {
          lbl.replaceChildren();
          const pill = document.createElement('span');
          pill.style.cssText = `display:inline-flex;align-items:center;gap:4px;padding:2px 7px;border-radius:3px;font-family:'Fira Sans',Vazirmatn,sans-serif;font-size:10px;line-height:14px;white-space:nowrap;color:#FFFFFF;background:${
            isSelected ? '#192B3A' : 'rgba(25,43,58,0.9)'
          };border:1.5px solid ${borderCol};box-shadow:0 2px 6px rgba(0,0,0,0.32);`;

          const codeSpan = document.createElement('span');
          codeSpan.textContent = v.code;
          pill.appendChild(codeSpan);

          const typeSpan = document.createElement('span');
          typeSpan.style.cssText = 'opacity:0.75;font-size:9px;';
          typeSpan.textContent = `(${typeLabel})`;
          pill.appendChild(typeSpan);

          if (v.status === 'moving') {
            const spdSpan = document.createElement('span');
            spdSpan.style.color = '#86EFAC';
            spdSpan.textContent = `${v.speedKmh} km/h`;
            pill.appendChild(spdSpan);
          } else if (alarmTag) {
            const alarmSpan = document.createElement('span');
            alarmSpan.style.cssText = `color:${
              v.liveAlarmType === 'road_stop_5m' ? '#FDE047' : '#FCA5A5'
            };font-weight:600;`;
            alarmSpan.textContent = alarmTag;
            pill.appendChild(alarmSpan);
          }

          lbl.appendChild(pill);
        }
      }
    });
  }, [vehicles, selectedId]);

  // 3. Sync Camera mode transitions cleanly
  useEffect(() => {
    const ctx = sceneRefs.current;
    if (!ctx) return;
    if (trackingScope === 'all') {
      ctx.resetOverview();
    }
  }, [trackingScope]);

  // 4. Sync Zone / Traffic / Route visibility
  useEffect(() => {
    const ctx = sceneRefs.current;
    if (!ctx) return;
    ctx.zonesGroup.visible = showZones;
    ctx.zoneMeshes.forEach((entry, id) => {
      const mat = entry.fill.material as THREE.MeshBasicMaterial;
      mat.opacity = highlightedZoneId === id ? 0.45 : entry.baseOpacity;
    });
  }, [showZones, highlightedZoneId]);

  useEffect(() => {
    const ctx = sceneRefs.current;
    if (!ctx) return;
    ctx.trafficGroup.visible = showTraffic;
  }, [showTraffic]);

  useEffect(() => {
    const ctx = sceneRefs.current;
    if (!ctx) return;
    const nextSig = `${showRoute}|${selectedId}|${vehicles
      .map((v) => `${v.id}:${v.status}`)
      .join(',')}`;
    if (routeKeyRef.current === nextSig) return;
    routeKeyRef.current = nextSig;

    while (ctx.routeGroup.children.length > 0) {
      const child = ctx.routeGroup.children[0] as THREE.Line;
      ctx.routeGroup.remove(child);
      child.geometry.dispose();
    }
    if (!showRoute) return;

    vehicles.forEach((v) => {
      if (v.geoRoute.length < 2) return;
      const isSel = selectedVehicle && v.id === selectedVehicle.id;
      if (!isSel && v.status !== 'moving') return;
      const pts = v.geoRoute.map(
        ([lat, lng]) => new THREE.Vector3(lngToWorldX(lng), isSel ? 0.48 : 0.3, latToWorldZ(lat))
      );
      const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
      const line = new THREE.Line(
        lineGeo,
        new THREE.LineBasicMaterial({
          color: isSel ? 0x326a8c : 0x7c8ea0,
          transparent: !isSel,
          opacity: isSel ? 1 : 0.45,
        })
      );
      ctx.routeGroup.add(line);
    });
  }, [showRoute, selectedVehicle, vehicles]);

  useEffect(() => {
    const ctx = sceneRefs.current;
    if (!ctx) return;
    if (!measureMode) {
      ctx.measurePts = [];
      while (ctx.measureGroup.children.length > 0) {
        const child = ctx.measureGroup.children[0] as THREE.Mesh | THREE.Line;
        ctx.measureGroup.remove(child);
        child.geometry.dispose();
      }
      onMeasuredMetersChange(null);
    }
  }, [measureMode, onMeasuredMetersChange]);

  return (
    <div className="relative w-full h-full min-h-[380px] overflow-hidden bg-[#DFE4EA] select-none">
      <div
        ref={mountRef}
        className={`w-full h-full min-h-[380px] ${
          measureMode ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'
        }`}
        aria-label="نمای سه بعدی مجتمع بندری شهید رجایی"
      />

      {/* Projected 3D->2D Vehicle Tags (zero backdrop-blur over WebGL) */}
      <div
        ref={labelContainerRef}
        className="absolute inset-0 pointer-events-none overflow-hidden z-[5]"
      />

      {contextLost && (
        <div className="absolute inset-0 bg-primary-dark/90 text-on-primary flex items-center justify-center z-30 font-label text-label-md">
          بازنشانی گرافیک سه بعدی بندر شهید رجایی...
        </div>
      )}

      {/* Minimal Corner Info Badge (No backdrop-blur over WebGL) */}
      <div className="absolute bottom-sm right-sm z-[10] bg-surface border border-border-standard rounded-sm px-sm py-xs shadow-sm flex items-center gap-sm font-label text-label-sm">
        <span className="font-medium text-primary">اسکله شهید رجایی</span>
        <span dir="ltr" className="font-code text-[10px] text-text-secondary">
          27.1145° N, 56.0675° E
        </span>
      </div>
    </div>
  );
});
