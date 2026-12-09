import L from 'leaflet';
import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import {
  PORT_GEO_FEATURES,
  SHAHID_RAJAEE_CENTER,
  TERMINAL_ZONES,
  toPersianDigits,
} from '../data/fleetData';
import { LiveTrackingScope, Vehicle, VehicleStatus } from '../types/fleet';

export interface ShahidRajaeeMapHandle {
  zoomIn: () => void;
  zoomOut: () => void;
  fitAll: () => void;
}

interface ShahidRajaee2DMapProps {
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

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

type BasemapStyle = 'blueprint' | 'osm' | 'satellite';

const PORT_BOUNDS: L.LatLngBoundsExpression = [
  [27.1015, 56.051],
  [27.126, 56.084],
];

function getStatusColor(status: VehicleStatus): string {
  switch (status) {
    case 'moving':
      return '#228B3C';
    case 'stopped':
      return '#D97706';
    case 'idling':
      return '#7C4DFF';
    case 'offline':
      return '#64748B';
    default:
      return '#9CA3AF';
  }
}

function getVehicleAlarmInfo(v: Vehicle) {
  const isYellowAlarm = v.liveAlarmType === 'road_stop_5m';
  const isRedAlarm =
    v.liveAlarmType === 'off_route' ||
    v.liveAlarmType === 'critical_sensor' ||
    (v.hasCriticalAlert && !isYellowAlarm);
  const hasAlarm = isYellowAlarm || isRedAlarm;
  const alarmColor = isYellowAlarm ? '#EAB308' : '#EF4444';
  const alarmTag = isYellowAlarm
    ? `توقف جاده ${toPersianDigits(v.roadStopMinutes ?? 5)}+ د`
    : v.liveAlarmType === 'off_route'
    ? 'خروج از مسیر'
    : v.liveAlarmType === 'critical_sensor'
    ? 'خطای بحرانی'
    : '';
  return { isYellowAlarm, isRedAlarm, hasAlarm, alarmColor, alarmTag };
}

function buildWaveMarkerHtml(alarmColor: string): string {
  return `
    <div style="position:relative;width:40px;height:40px;transform:translate(-50%,-50%);pointer-events:none;">
      <span class="nexora-wave-ring" style="border-color:${alarmColor};background:${alarmColor}24;"></span>
      <span class="nexora-wave-ring nexora-wave-ring-delay" style="border-color:${alarmColor};background:${alarmColor}1A;"></span>
      <span class="nexora-wave-ring nexora-wave-ring-delay-2" style="border-color:${alarmColor};background:${alarmColor}10;"></span>
    </div>
  `;
}

function buildVehicleMarkerHtml(
  v: Vehicle,
  isSelected: boolean,
  showAllLabels: boolean
): string {
  const color = getStatusColor(v.status);
  const { isYellowAlarm, hasAlarm, alarmColor, alarmTag } = getVehicleAlarmInfo(v);

  const ringStroke = hasAlarm
    ? alarmColor
    : isSelected
    ? '#326A8C'
    : 'transparent';
  const showRing = hasAlarm || isSelected;
  const heading = v.headingDeg ?? 0;

  const showTag =
    isSelected || hasAlarm || (showAllLabels && (v.status === 'moving' || v.vehicleType === 'sedan'));
  const safeCode = escapeHtml(v.code);
  const safeAlarmTag = escapeHtml(alarmTag);
  const badgeText = showTag
    ? `<div style="margin-top:3px;padding:1.5px 6px;border-radius:3px;background:${
        isSelected ? '#192B3A' : 'rgba(25,43,58,0.92)'
      };color:#FFFFFF;font-family:'Fira Sans',Vazirmatn,sans-serif;font-size:10px;line-height:13px;white-space:nowrap;border:1.5px solid ${
        hasAlarm ? alarmColor : isSelected ? '#7297B4' : 'rgba(255,255,255,0.24)'
      };box-shadow:0 2px 5px rgba(0,0,0,0.3);direction:ltr;display:inline-flex;align-items:center;gap:4px;"><span>${safeCode}</span>${
        v.status === 'moving'
          ? `<span data-veh-speed="1" style="color:#86EFAC;font-weight:500;">• ${v.speedKmh} km/h</span>`
          : safeAlarmTag
          ? `<span style="color:${isYellowAlarm ? '#FDE047' : '#FCA5A5'};font-weight:600;direction:rtl;">• ${safeAlarmTag}</span>`
          : ''
      }</div>`
    : '';

  const vehicleSvg =
    v.vehicleType === 'sedan'
      ? `<svg data-veh-svg="1" width="28" height="28" viewBox="0 0 28 28" style="transform:rotate(${heading}deg);filter:drop-shadow(0 2px 4px rgba(0,0,0,0.45));position:relative;z-index:2;will-change:transform;">
          <rect x="8.5" y="4" width="11" height="20" rx="5" fill="${color}" stroke="#FFFFFF" stroke-width="1.7" />
          <rect x="10" y="8" width="8" height="3.8" rx="1.2" fill="#0F172A" opacity="0.9" />
          <rect x="10" y="15.8" width="8" height="3" rx="1" fill="#0F172A" opacity="0.82" />
          <rect x="10.4" y="12.2" width="7.2" height="2.6" rx="0.7" fill="#F8FAFC" />
          <rect x="11" y="12.9" width="6" height="1.1" rx="0.4" fill="${hasAlarm ? alarmColor : '#38BDF8'}" />
          <circle cx="10.6" cy="5.5" r="0.85" fill="#FEF08A" />
          <circle cx="17.4" cy="5.5" r="0.85" fill="#FEF08A" />
          ${
            v.status === 'moving'
              ? `<polygon points="14,0 17.5,4.2 10.5,4.2" fill="${color}" stroke="#FFFFFF" stroke-width="0.9" />`
              : ''
          }
        </svg>`
      : `<svg data-veh-svg="1" width="30" height="30" viewBox="0 0 28 28" style="transform:rotate(${heading}deg);filter:drop-shadow(0 2px 4px rgba(0,0,0,0.45));position:relative;z-index:2;will-change:transform;">
          <rect x="7.5" y="14.5" width="13" height="10" rx="1.8" fill="#334155" stroke="#FFFFFF" stroke-width="1.3" />
          <circle cx="14" cy="19.5" r="2.2" fill="#94A3B8" stroke="#1E293B" stroke-width="0.8" />
          <rect x="7" y="4" width="14" height="11.2" rx="2.6" fill="${color}" stroke="#FFFFFF" stroke-width="1.6" />
          <rect x="8.8" y="5.6" width="10.4" height="3.8" rx="1" fill="#0F172A" opacity="0.88" />
          <rect x="9.5" y="10.4" width="9" height="3.2" rx="0.8" fill="#F8FAFC" opacity="0.85" />
          <circle cx="9.2" cy="4.8" r="0.9" fill="#FEF08A" />
          <circle cx="18.8" cy="4.8" r="0.9" fill="#FEF08A" />
          ${
            v.status === 'moving'
              ? `<polygon points="14,0 18,4.2 10,4.2" fill="${color}" stroke="#FFFFFF" stroke-width="0.9" />`
              : ''
          }
        </svg>`;

  return `
    <div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-50%);pointer-events:auto;cursor:pointer;">
      <div style="position:relative;width:36px;height:36px;display:flex;align-items:center;justify-content:center;">
        ${
          showRing
            ? `<div style="position:absolute;inset:1px;border-radius:9999px;background:${ringStroke}2A;border:2px solid ${ringStroke};z-index:1;"></div>`
            : ''
        }
        ${vehicleSvg}
      </div>
      ${badgeText}
    </div>
  `;
}

export const ShahidRajaee2DMap = forwardRef<
  ShahidRajaeeMapHandle,
  ShahidRajaee2DMapProps
>(function ShahidRajaee2DMap(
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
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const portOverlayLayerRef = useRef<L.LayerGroup | null>(null);
  const zonesLayerRef = useRef<L.LayerGroup | null>(null);
  const trafficLayerRef = useRef<L.LayerGroup | null>(null);
  const routeLayerRef = useRef<L.LayerGroup | null>(null);
  const wavesLayerRef = useRef<L.LayerGroup | null>(null);
  const vehiclesLayerRef = useRef<L.LayerGroup | null>(null);
  const measureLayerRef = useRef<L.LayerGroup | null>(null);

  const markerMapRef = useRef<Map<string, L.Marker>>(new Map());
  const markerKeyMapRef = useRef<Map<string, string>>(new Map());
  const waveMapRef = useRef<Map<string, L.Marker>>(new Map());
  const waveKeyMapRef = useRef<Map<string, string>>(new Map());
  const animStateMapRef = useRef<
    Map<
      string,
      {
        startLat: number;
        startLng: number;
        curLat: number;
        curLng: number;
        targetLat: number;
        targetLng: number;
        curHeading: number;
        targetHeading: number;
        updatedAt: number;
        durationMs: number;
      }
    >
  >(new Map());
  const routeKeyRef = useRef<string>('');

  const [basemap, setBasemap] = useState<BasemapStyle>('blueprint');
  const measurePointsRef = useRef<L.LatLng[]>([]);
  const measureModeRef = useRef(measureMode);
  const trackingScopeRef = useRef<LiveTrackingScope>(trackingScope);
  const selectedId = selectedVehicle?.id ?? '';
  const selectedIdRef = useRef<string>(selectedId);
  const followTweenUntilRef = useRef<number>(0);
  const onSelectVehicleRef = useRef(onSelectVehicle);
  const onMeasuredMetersRef = useRef(onMeasuredMetersChange);
  const prevTrackingScopeRef = useRef<LiveTrackingScope>(trackingScope);
  const prevSelectedIdRef = useRef<string>(selectedId);

  measureModeRef.current = measureMode;
  trackingScopeRef.current = trackingScope;
  selectedIdRef.current = selectedId;
  onSelectVehicleRef.current = onSelectVehicle;
  onMeasuredMetersRef.current = onMeasuredMetersChange;

  useImperativeHandle(
    ref,
    () => ({
      zoomIn: () => {
        mapRef.current?.zoomIn();
      },
      zoomOut: () => {
        mapRef.current?.zoomOut();
      },
      fitAll: () => {
        mapRef.current?.fitBounds(PORT_BOUNDS, { padding: [24, 24], animate: true });
      },
    }),
    []
  );

  // 1. Initialize Leaflet map & high-detail Shahid Rajaee Port GIS Blueprint once
  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: [SHAHID_RAJAEE_CENTER.lat, SHAHID_RAJAEE_CENTER.lng],
      zoom: 15,
      minZoom: 13,
      maxZoom: 18,
      zoomControl: false,
      attributionControl: true,
    });

    map.fitBounds(PORT_BOUNDS, { padding: [20, 20] });

    const portOverlay = L.layerGroup().addTo(map);
    const zonesLayer = L.layerGroup().addTo(map);
    const trafficLayer = L.layerGroup().addTo(map);
    const routeLayer = L.layerGroup().addTo(map);
    const wavesLayer = L.layerGroup().addTo(map);
    const vehiclesLayer = L.layerGroup().addTo(map);
    const measureLayer = L.layerGroup().addTo(map);

    mapRef.current = map;
    portOverlayLayerRef.current = portOverlay;
    zonesLayerRef.current = zonesLayer;
    trafficLayerRef.current = trafficLayer;
    routeLayerRef.current = routeLayer;
    wavesLayerRef.current = wavesLayer;
    vehiclesLayerRef.current = vehiclesLayer;
    measureLayerRef.current = measureLayer;

    // 1.1 Persian Gulf Matte Sea Backdrop + Deep Channel Contour
    L.polygon(
      [
        [27.092, 56.04],
        [27.1146, 56.04],
        [27.1146, 56.092],
        [27.092, 56.092],
      ],
      {
        stroke: false,
        fillColor: '#DCE4EC',
        fillOpacity: 0.72,
        interactive: false,
      }
    ).addTo(portOverlay);

    L.polygon(
      [
        [27.096, 56.054],
        [27.1055, 56.054],
        [27.1055, 56.078],
        [27.096, 56.078],
      ],
      {
        color: '#B6C6D6',
        weight: 1,
        dashArray: '5 5',
        fillColor: '#D1DCE7',
        fillOpacity: 0.55,
        interactive: false,
      }
    ).addTo(portOverlay);

    // 1.2 Terminal Land Reclamation Pad & Apron Border
    L.polygon(
      [
        [27.1144, 56.046],
        [27.131, 56.046],
        [27.131, 56.088],
        [27.1144, 56.088],
      ],
      {
        color: '#ADB9C6',
        weight: 1.5,
        fillColor: '#EFF2F5',
        fillOpacity: 0.78,
        interactive: false,
      }
    ).addTo(portOverlay);

    // 1.3 Pier Finger Tongues (West, Central, East)
    const piers: Array<[number, number][]> = [
      [
        [27.1055, 56.0522],
        [27.1145, 56.0522],
        [27.1145, 56.0548],
        [27.1055, 56.0548],
      ],
      [
        [27.106, 56.0628],
        [27.1145, 56.0628],
        [27.1145, 56.0658],
        [27.106, 56.0658],
      ],
      [
        [27.1062, 56.0746],
        [27.1145, 56.0746],
        [27.1145, 56.0815],
        [27.1062, 56.0815],
      ],
    ];
    piers.forEach((coords) => {
      L.polygon(coords, {
        color: '#95A3B2',
        weight: 1.4,
        fillColor: '#E5E9EE',
        fillOpacity: 0.9,
        interactive: false,
      }).addTo(portOverlay);
    });

    // 1.4 Twin Basins + Berth Quay Wall Markings
    [PORT_GEO_FEATURES.basin2, PORT_GEO_FEATURES.basin1].forEach((coords, idx) => {
      L.polygon(coords, {
        color: '#8DA4B9',
        weight: 1.8,
        fillColor: '#CEDCE8',
        fillOpacity: 0.82,
        interactive: false,
      })
        .bindTooltip(
          idx === 0
            ? 'حوضچه ۲ (ترمینال کانتینری فاز ۲)'
            : 'حوضچه ۱ (ترمینال کانتینری فاز ۱)',
          {
            permanent: true,
            direction: 'center',
            className:
              'bg-white/80 text-text-secondary border border-border-standard text-[10px] font-medium px-2 py-0.5 rounded-sm shadow-xs',
          }
        )
        .addTo(portOverlay);
    });

    // 1.5 Container Depot Yard Stacks Grid (5x10 blocks matching 3D container yard)
    const depotColors = ['#BAC5D1', '#CAB7B5', '#B5C8BA', '#CDC2AC', '#B8C2CC'];
    const baseLat = 27.1228;
    const baseLng = 56.0558;
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 10; c++) {
        const latA = baseLat - r * 0.00056;
        const latB = latA - 0.00038;
        const lngA = baseLng + c * 0.00098;
        const lngB = lngA + 0.00072;
        L.rectangle(
          [
            [latB, lngA],
            [latA, lngB],
          ],
          {
            color: '#99A6B4',
            weight: 0.8,
            fillColor: depotColors[(r * 3 + c) % depotColors.length],
            fillOpacity: 0.65,
            interactive: false,
          }
        ).addTo(portOverlay);
      }
    }

    // 1.6 Workshop Hangar, Fuel Station Canopy & Northern Customs Gatehouse
    L.rectangle(
      [
        [27.1208, 56.0734],
        [27.1224, 56.0758],
      ],
      {
        color: '#6E859C',
        weight: 1.4,
        fillColor: '#D6E0EA',
        fillOpacity: 0.85,
        interactive: false,
      }
    )
      .bindTooltip('تعمیرگاه مرکزی', {
        direction: 'center',
        className: 'bg-white/85 text-text-secondary text-[9px] px-1 rounded-sm border border-border-divider',
      })
      .addTo(portOverlay);

    L.rectangle(
      [
        [27.1208, 56.0775],
        [27.1220, 56.0791],
      ],
      {
        color: '#A87C56',
        weight: 1.4,
        fillColor: '#EDE0D2',
        fillOpacity: 0.85,
        interactive: false,
      }
    )
      .bindTooltip('جایگاه سوخت', {
        direction: 'center',
        className: 'bg-white/85 text-text-secondary text-[9px] px-1 rounded-sm border border-border-divider',
      })
      .addTo(portOverlay);

    // Gate & Weighbridge Canopy at North Highway
    L.rectangle(
      [
        [27.1237, 56.0660],
        [27.1244, 56.0686],
      ],
      {
        color: '#5B7084',
        weight: 1.4,
        fillColor: '#DCE4EC',
        fillOpacity: 0.9,
        interactive: false,
      }
    )
      .bindTooltip('گیت ورودی و باسکول', {
        direction: 'top',
        className: 'bg-white/85 text-text-secondary text-[9px] px-1 rounded-sm border border-border-divider',
      })
      .addTo(portOverlay);

    // 1.7 STS Gantry Crane Rail Track & 5 Crane Footprints
    L.polyline(
      [
        [27.1144, 56.0545],
        [27.1144, 56.0748],
      ],
      {
        color: '#6D7F91',
        weight: 2,
        dashArray: '3 3',
        opacity: 0.8,
        interactive: false,
      }
    ).addTo(portOverlay);

    const stsPositions: Array<{ lat: number; lng: number; horiz?: boolean; label: string }> = [
      { lat: 27.1141, lng: 56.0566, label: 'STS-1' },
      { lat: 27.1141, lng: 56.0604, label: 'STS-2' },
      { lat: 27.1105, lng: 56.0631, horiz: true, label: 'STS-3' },
      { lat: 27.1141, lng: 56.0684, label: 'STS-4' },
      { lat: 27.1141, lng: 56.0724, label: 'STS-5' },
    ];
    stsPositions.forEach((cr) => {
      const boomEndLat = cr.horiz ? cr.lat : cr.lat - 0.0018;
      const boomEndLng = cr.horiz ? cr.lng + 0.0018 : cr.lng;
      L.polyline(
        [
          [cr.lat, cr.lng],
          [boomEndLat, boomEndLng],
        ],
        {
          color: '#A57548',
          weight: 3.5,
          opacity: 0.85,
          interactive: false,
        }
      ).addTo(portOverlay);
      L.rectangle(
        [
          [cr.lat - 0.00035, cr.lng - 0.00045],
          [cr.lat + 0.00035, cr.lng + 0.00045],
        ],
        {
          color: '#5D7083',
          weight: 1.2,
          fillColor: '#8EA1B4',
          fillOpacity: 0.8,
          interactive: false,
        }
      ).addTo(portOverlay);
    });

    // 1.8 Two Berthed Container Vessels in Basin 2 & Basin 1
    [
      { lat: 27.1112, lng: 56.0596, name: 'کشتی کانتینربر ایران هرمز' },
      { lat: 27.1108, lng: 56.0708, name: 'کشتی کانتینربر خلیج فارس' },
    ].forEach((ship) => {
      L.polygon(
        [
          [ship.lat - 0.0007, ship.lng - 0.0032],
          [ship.lat + 0.0007, ship.lng - 0.0032],
          [ship.lat + 0.0007, ship.lng + 0.0026],
          [ship.lat, ship.lng + 0.0038],
          [ship.lat - 0.0007, ship.lng + 0.0026],
        ],
        {
          color: '#5A6D7E',
          weight: 1.4,
          fillColor: '#7C8FA0',
          fillOpacity: 0.78,
          interactive: false,
        }
      )
        .bindTooltip(ship.name, {
          direction: 'bottom',
          className: 'bg-white/80 text-text-secondary text-[9px] px-1 rounded-sm border border-border-divider',
        })
        .addTo(portOverlay);
    });

    // 1.9 Western & Eastern Breakwaters
    [PORT_GEO_FEATURES.westBreakwater, PORT_GEO_FEATURES.eastBreakwater].forEach((line) => {
      L.polyline(line, {
        color: '#8D9AA6',
        weight: 6,
        opacity: 0.8,
        lineCap: 'round',
        lineJoin: 'round',
        interactive: false,
      }).addTo(portOverlay);
    });

    // 1.10 Main Port Arterial Roads (outer curb + matte asphalt + dashed center line)
    PORT_GEO_FEATURES.mainRoads.forEach((road) => {
      L.polyline(road, {
        color: '#9BA6B2',
        weight: 9,
        opacity: 0.55,
        interactive: false,
      }).addTo(portOverlay);
      L.polyline(road, {
        color: '#6E7C8A',
        weight: 6.5,
        opacity: 0.78,
        interactive: false,
      }).addTo(portOverlay);
      L.polyline(road, {
        color: '#EDF1F5',
        weight: 1.1,
        dashArray: '6 6',
        opacity: 0.85,
        interactive: false,
      }).addTo(portOverlay);
    });

    // Central Arterial Roundabout / Junction Node
    L.circle([27.1190, 56.0643], {
      radius: 26,
      color: '#6E7C8A',
      weight: 2,
      fillColor: '#D6DEE6',
      fillOpacity: 0.9,
      interactive: false,
    }).addTo(portOverlay);

    // Click handler for distance measurement
    map.on('click', (e: L.LeafletMouseEvent) => {
      if (!measureModeRef.current) return;
      const next =
        measurePointsRef.current.length >= 2
          ? [e.latlng]
          : [...measurePointsRef.current, e.latlng];
      measurePointsRef.current = next;

      measureLayer.clearLayers();
      next.forEach((pt) => {
        L.circleMarker(pt, {
          radius: 5,
          color: '#FFFFFF',
          weight: 2,
          fillColor: '#326A8C',
          fillOpacity: 1,
        }).addTo(measureLayer);
      });

      if (next.length === 2) {
        L.polyline(next, {
          color: '#326A8C',
          weight: 3,
          dashArray: '6 4',
        }).addTo(measureLayer);
        onMeasuredMetersRef.current(Math.round(next[0].distanceTo(next[1])));
      } else {
        onMeasuredMetersRef.current(null);
      }
    });

    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize();
    });
    resizeObserver.observe(el);

    // 60 FPS continuous position & heading glide loop for silky-smooth 2D motion
    let rafId = 0;
    let prevFrameMs = performance.now();
    const animate2D = (now: number) => {
      const dt = Math.min(0.08, Math.max(0.001, (now - prevFrameMs) / 1000));
      prevFrameMs = now;

      animStateMapRef.current.forEach((st, id) => {
        const marker = markerMapRef.current.get(id);
        if (!marker) return;

        const alpha =
          st.durationMs > 0
            ? Math.min(1, (now - st.updatedAt) / st.durationMs)
            : 1;
        st.curLat = st.startLat + (st.targetLat - st.startLat) * alpha;
        st.curLng = st.startLng + (st.targetLng - st.startLng) * alpha;

        const hDiff = ((st.targetHeading - st.curHeading + 540) % 360) - 180;
        if (Math.abs(hDiff) > 0.05) {
          st.curHeading =
            (st.curHeading + hDiff * (1 - Math.exp(-8.5 * dt)) + 360) % 360;
        } else {
          st.curHeading = st.targetHeading;
        }

        marker.setLatLng([st.curLat, st.curLng]);

        const waveMarker = waveMapRef.current.get(id);
        if (waveMarker) {
          waveMarker.setLatLng([st.curLat, st.curLng]);
        }

        const markerEl = marker.getElement();
        const svgEl = markerEl?.querySelector(
          'svg[data-veh-svg="1"]'
        ) as SVGElement | null;
        if (svgEl) {
          svgEl.style.transform = `rotate(${st.curHeading.toFixed(1)}deg)`;
        }
      });

      if (
        trackingScopeRef.current === 'follow' &&
        now >= followTweenUntilRef.current
      ) {
        const selState = animStateMapRef.current.get(selectedIdRef.current);
        if (selState) {
          map.setView([selState.curLat, selState.curLng], map.getZoom(), {
            animate: false,
          });
        }
      }

      rafId = window.requestAnimationFrame(animate2D);
    };
    rafId = window.requestAnimationFrame(animate2D);

    return () => {
      window.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      markerMapRef.current.clear();
      markerKeyMapRef.current.clear();
      waveMapRef.current.clear();
      waveKeyMapRef.current.clear();
      animStateMapRef.current.clear();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // 2. Switch Basemap Tile Layer (Blueprint / OSM / Satellite) with matte desaturation
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
      tileLayerRef.current = null;
    }

    const tilePane = map.getPane('tilePane');
    if (tilePane) {
      tilePane.style.filter = 'grayscale(48%) contrast(0.9) brightness(1.06)';
    }

    if (basemap === 'osm') {
      tileLayerRef.current = L.tileLayer(
        'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
        {
          maxZoom: 18,
          opacity: 0.54,
          attribution: '&copy; OpenStreetMap | اسکله شهید رجایی',
        }
      ).addTo(map);
      tileLayerRef.current.bringToBack();
    } else if (basemap === 'satellite') {
      tileLayerRef.current = L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        {
          maxZoom: 18,
          opacity: 0.62,
          attribution: '&copy; Esri World Imagery | اسکله شهید رجایی',
        }
      ).addTo(map);
      tileLayerRef.current.bringToBack();
    }
  }, [basemap]);

  // 3. Clear measure points when measureMode disables
  useEffect(() => {
    if (!measureMode) {
      measurePointsRef.current = [];
      measureLayerRef.current?.clearLayers();
      onMeasuredMetersChange(null);
    }
    const container = containerRef.current;
    if (container) {
      container.style.cursor = measureMode ? 'crosshair' : '';
    }
  }, [measureMode, onMeasuredMetersChange]);

  // 4. Render Terminal Zones Layer
  useEffect(() => {
    const zonesLayer = zonesLayerRef.current;
    if (!zonesLayer) return;
    zonesLayer.clearLayers();
    if (!showZones) return;

    TERMINAL_ZONES.forEach((zone) => {
      const isHighlighted = highlightedZoneId === zone.id;
      const styleMap: Record<
        typeof zone.congestionLevel,
        { stroke: string; fill: string }
      > = {
        normal: { stroke: '#2E7D32', fill: '#E8F5E9' },
        warning: { stroke: '#326A8C', fill: '#EAF2F7' },
        critical: { stroke: '#C62828', fill: '#FDECEC' },
        restricted: { stroke: '#8E1B1B', fill: '#FDECEC' },
      };
      const colors = styleMap[zone.congestionLevel];

      const rect = L.rectangle(zone.geoBounds, {
        color: isHighlighted ? '#192B3A' : colors.stroke,
        weight: isHighlighted ? 3 : 1.3,
        dashArray: zone.congestionLevel === 'restricted' ? '5 4' : undefined,
        fillColor: colors.fill,
        fillOpacity: basemap === 'satellite' ? 0.22 : 0.34,
        interactive: true,
      });

      rect.bindTooltip(
        `<div style="font-family:Vazirmatn;font-size:11px;text-align:center;">
          <strong>${zone.name}</strong><br/>
          <span>${toPersianDigits(zone.vehicleCount)} خودرو • سقف ${toPersianDigits(zone.speedLimitKmh)} km/h</span>
        </div>`,
        { direction: 'top', sticky: true }
      );
      rect.addTo(zonesLayer);

      if (isHighlighted && mapRef.current) {
        mapRef.current.fitBounds(zone.geoBounds, { padding: [45, 45], animate: true });
      }
    });
  }, [showZones, highlightedZoneId, basemap]);

  // 5. Render Traffic Congestion Corridors
  useEffect(() => {
    const trafficLayer = trafficLayerRef.current;
    if (!trafficLayer) return;
    trafficLayer.clearLayers();
    if (!showTraffic) return;

    const segments: Array<{ coords: [number, number][]; color: string }> = [
      {
        coords: [
          [27.1148, 56.0545],
          [27.1148, 56.0638],
        ],
        color: '#C62828',
      },
      {
        coords: [
          [27.1148, 56.0650],
          [27.1148, 56.0745],
        ],
        color: '#B7791F',
      },
      {
        coords: [
          [27.1190, 56.0540],
          [27.1190, 56.0815],
        ],
        color: '#2E7D32',
      },
    ];

    segments.forEach((seg) => {
      L.polyline(seg.coords, {
        color: seg.color,
        weight: 8,
        opacity: 0.55,
        interactive: false,
      }).addTo(trafficLayer);
    });
  }, [showTraffic]);

  // 6. Render Live Route Trails (only rebuild when visibility, selection, or moving set changes)
  useEffect(() => {
    const routeLayer = routeLayerRef.current;
    if (!routeLayer) return;
    const nextSig = `${showRoute}|${selectedId}|${vehicles
      .map((v) => `${v.id}:${v.status}`)
      .join(',')}`;
    if (routeKeyRef.current === nextSig) return;
    routeKeyRef.current = nextSig;

    routeLayer.clearLayers();
    if (!showRoute) return;

    vehicles.forEach((v) => {
      if (v.geoRoute.length < 2) return;
      const isSel = selectedVehicle ? v.id === selectedVehicle.id : false;
      if (isSel) {
        L.polyline(v.geoRoute, {
          color: '#326A8C',
          weight: 3.5,
          dashArray: '8 6',
          opacity: 0.92,
          interactive: false,
        }).addTo(routeLayer);
      } else if (v.status === 'moving') {
        L.polyline(v.geoRoute, {
          color: '#64748B',
          weight: 1.6,
          dashArray: '4 5',
          opacity: 0.35,
          interactive: false,
        }).addTo(routeLayer);
      }
    });
  }, [showRoute, selectedId, selectedVehicle, vehicles]);

  // 7. Sync Live Vehicle Targets + Non-resetting Wave Ring Markers (60 FPS loop moves them smoothly)
  useEffect(() => {
    const layer = vehiclesLayerRef.current;
    const wavesLayer = wavesLayerRef.current;
    if (!layer || !wavesLayer) return;

    const now = performance.now();
    const locatedVehicles = vehicles.filter(
      (v): v is Vehicle & { lat: number; lng: number } =>
        v.lat !== null &&
        v.lng !== null &&
        Number.isFinite(v.lat) &&
        Number.isFinite(v.lng) &&
        (!v.radpoo || v.radpoo.locValid)
    );
    const activeIds = new Set(locatedVehicles.map((v) => v.id));
    const showAllLabels = trackingScope === 'all';

    // Remove filtered-out markers
    markerMapRef.current.forEach((marker, id) => {
      if (!activeIds.has(id)) {
        layer.removeLayer(marker);
        markerMapRef.current.delete(id);
        markerKeyMapRef.current.delete(id);
        animStateMapRef.current.delete(id);
      }
    });
    waveMapRef.current.forEach((wMarker, id) => {
      if (!activeIds.has(id)) {
        wavesLayer.removeLayer(wMarker);
        waveMapRef.current.delete(id);
        waveKeyMapRef.current.delete(id);
      }
    });

    locatedVehicles.forEach((v) => {
      const isSelected = v.id === selectedId;
      const { hasAlarm, alarmColor } = getVehicleAlarmInfo(v);

      // Update 60fps glide target from current on-screen interpolated position
      const prevAnim = animStateMapRef.current.get(v.id);
      if (prevAnim) {
        const distChanged =
          Math.abs(prevAnim.targetLat - v.lat) > 1e-7 ||
          Math.abs(prevAnim.targetLng - v.lng) > 1e-7;
        if (distChanged) {
          prevAnim.startLat = prevAnim.curLat;
          prevAnim.startLng = prevAnim.curLng;
          prevAnim.targetLat = v.lat;
          prevAnim.targetLng = v.lng;
          prevAnim.updatedAt = now;
          prevAnim.durationMs = v.radpoo && (!v.radpoo.canInterpolate || v.radpoo.communicationInterrupted || v.radpoo.isHistoricalSnapshot) ? 0 : 320;
        }
        prevAnim.targetHeading = v.headingDeg ?? 0;
      } else {
        animStateMapRef.current.set(v.id, {
          startLat: v.lat,
          startLng: v.lng,
          curLat: v.lat,
          curLng: v.lng,
          targetLat: v.lat,
          targetLng: v.lng,
          curHeading: v.headingDeg ?? 0,
          targetHeading: v.headingDeg ?? 0,
          updatedAt: now,
          durationMs: 320,
        });
      }

      const animPos = animStateMapRef.current.get(v.id)!;

      // 7A. Persistent Wave Rings Marker (never recreates icon on position tick!)
      const existingWave = waveMapRef.current.get(v.id);
      if (hasAlarm) {
        const waveKey = alarmColor;
        if (existingWave) {
          if (waveKeyMapRef.current.get(v.id) !== waveKey) {
            existingWave.setIcon(
              L.divIcon({
                className: 'nexora-vehicle-div-icon',
                html: buildWaveMarkerHtml(alarmColor),
                iconSize: [0, 0],
                iconAnchor: [0, 0],
              })
            );
            waveKeyMapRef.current.set(v.id, waveKey);
          }
        } else {
          const waveMarker = L.marker([animPos.curLat, animPos.curLng], {
            icon: L.divIcon({
              className: 'nexora-vehicle-div-icon',
              html: buildWaveMarkerHtml(alarmColor),
              iconSize: [0, 0],
              iconAnchor: [0, 0],
            }),
            interactive: false,
            zIndexOffset: -50,
          }).addTo(wavesLayer);
          waveMapRef.current.set(v.id, waveMarker);
          waveKeyMapRef.current.set(v.id, waveKey);
        }
      } else if (existingWave) {
        wavesLayer.removeLayer(existingWave);
        waveMapRef.current.delete(v.id);
        waveKeyMapRef.current.delete(v.id);
      }

      // 7B. Main Interactive Vehicle Marker (only rebuild DOM icon when visual fields change; speed updates in-place)
      const visualKey = `${v.status}|${v.vehicleType}|${isSelected}|${showAllLabels}|${v.liveAlarmType ?? ''}|${v.hasCriticalAlert}`;
      const existing = markerMapRef.current.get(v.id);
      if (existing) {
        existing.setZIndexOffset(
          isSelected ? 1000 : hasAlarm ? 800 : v.status === 'moving' ? 500 : 100
        );
        if (markerKeyMapRef.current.get(v.id) !== visualKey) {
          existing.setIcon(
            L.divIcon({
              className: 'nexora-vehicle-div-icon',
              html: buildVehicleMarkerHtml(v, isSelected, showAllLabels),
              iconSize: [0, 0],
              iconAnchor: [0, 0],
            })
          );
          markerKeyMapRef.current.set(v.id, visualKey);
        } else if (v.status === 'moving') {
          const el = existing.getElement();
          const speedEl = el?.querySelector('[data-veh-speed="1"]') as HTMLElement | null;
          if (speedEl) {
            speedEl.textContent = `• ${v.speedKmh} km/h`;
          }
        }
      } else {
        const icon = L.divIcon({
          className: 'nexora-vehicle-div-icon',
          html: buildVehicleMarkerHtml(v, isSelected, showAllLabels),
          iconSize: [0, 0],
          iconAnchor: [0, 0],
        });
        const marker = L.marker([animPos.curLat, animPos.curLng], {
          icon,
          zIndexOffset: isSelected
            ? 1000
            : hasAlarm
            ? 800
            : v.status === 'moving'
            ? 500
            : 100,
        });
        marker.on('click', (ev) => {
          L.DomEvent.stopPropagation(ev);
          onSelectVehicleRef.current(v.id);
        });
        marker.addTo(layer);
        markerMapRef.current.set(v.id, marker);
        markerKeyMapRef.current.set(v.id, visualKey);
      }
    });
  }, [vehicles, selectedId, trackingScope]);

  // 8. Smooth Camera Transition Only on Scope / Selected Vehicle Switch (continuous tracking runs in RAF loop)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const scopeChanged = prevTrackingScopeRef.current !== trackingScope;
    const selectedChanged = prevSelectedIdRef.current !== selectedId;

    if (
      trackingScope === 'follow' &&
      selectedVehicle &&
      selectedVehicle.lat !== null &&
      selectedVehicle.lng !== null &&
      (scopeChanged || selectedChanged)
    ) {
      const targetZoom = Math.max(map.getZoom(), 16);
      followTweenUntilRef.current = performance.now() + 560;
      map.setView([selectedVehicle.lat, selectedVehicle.lng], targetZoom, {
        animate: true,
        duration: 0.5,
      });
    } else if (trackingScope === 'all' && scopeChanged) {
      followTweenUntilRef.current = 0;
      map.fitBounds(PORT_BOUNDS, { padding: [24, 24], animate: true });
    }

    prevTrackingScopeRef.current = trackingScope;
    prevSelectedIdRef.current = selectedId;
  }, [trackingScope, selectedId, selectedVehicle]);

  return (
    <div className="relative w-full h-full min-h-[380px] select-none">
      <div
        ref={containerRef}
        className="w-full h-full min-h-[380px]"
        aria-label="نقشه زنده دو بعدی مجتمع بندری شهید رجایی"
      />

      {/* Basemap Selector & Shahid Rajaee Geographic Coordinates Pill */}
      <div className="absolute bottom-sm right-sm z-[400] flex flex-wrap items-center gap-xs bg-surface/95 border border-border-standard rounded-sm px-sm py-xs shadow-sm">
        <span className="font-label text-label-sm font-medium text-primary">
          اسکله شهید رجایی (بندرعباس)
        </span>
        <span dir="ltr" className="font-code text-[10px] text-text-secondary">
          27.1145° N, 56.0675° E
        </span>
        <div className="h-3 w-px bg-border-divider mx-1" />
        <div className="flex items-center gap-1" role="group" aria-label="لایه پس‌زمینه نقشه">
          {[
            { id: 'blueprint' as BasemapStyle, label: 'نقشه بندر' },
            { id: 'osm' as BasemapStyle, label: 'خیابان (OSM)' },
            { id: 'satellite' as BasemapStyle, label: 'ماهواره‌ای' },
          ].map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => setBasemap(b.id)}
              className={`px-xs py-[2px] rounded-sm font-label text-[10px] cursor-pointer ${
                basemap === b.id
                  ? 'bg-primary text-on-primary'
                  : 'bg-surface-secondary text-text-secondary hover:bg-surface-hover'
              }`}
            >
              {b.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
});
