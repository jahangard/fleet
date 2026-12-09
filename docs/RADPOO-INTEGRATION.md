# RADPOO integration continuation

This checkpoint preserves the existing React UI, Leaflet 2D map and Three.js 3D map. It does not introduce MapLibre or replace approved screens.

## Changes
- Correct the wire format: all arguments are included in the encoded cmd parameter.
- Restrict live batch records to requested tracker IDs; attach the scoped IMEI to historical messages that omit it.
- Reject redirects and require HTTPS plus a gateway token for gateway mode; do not forward the RADPOO key to the gateway.
- Startup probes inventory only. Location sync remains operator initiated; one concurrent upstream batch, deduplicated and throttled. Stop remaining batches after 401/403/429.
- Report incomplete location sync as a failure with available partial results retained. Prevent older telemetry from overwriting newer messages.
- Compute freshness from tracker time before server time. Refresh the existing browser state from the internal cache, not the provider.
- Add offline protocol/parser regression tests (npm test).

## Run locally
Install the project's dependencies, set RADPOO_API_KEY in a local .env (never commit the key), run npm run dev, and open the integration screen. Trigger a manual sync after verifying provider request limits. The gateway mode requires an authorized HTTPS endpoint with RADPOO_GATEWAY_TOKEN. The gateway must implement the same cmd protocol.

## Remaining / not verified
The repository has existing 2D/3D implementations and a diagnostics hub. Rendering performance, actual data rendering, full-fleet limits, history records, verified sensor mappings, persistence of historical records and production access controls still require verification or further implementation. The first checkpoint did not enforce HTTP authentication; the second adds a prototype perimeter. Full production authorization remains outstanding. Run npm test, npm run lint and npm run build in the project environment before deployment. No live provider credential or location data is included in this change.

## Second checkpoint
- Added bounded in-memory historical record cache and a per-vehicle history table with explicit retrieval. No historical KPIs or playback are claimed from verification alone.
- Calculated course over ground from consecutive valid positions (5 m minimum, 5 min maximum gap, 150 km/h sanity limit); existing 2D/3D maps skip unsupported animation. Course is not actual physical vehicle orientation; unknown uses the existing neutral model orientation.
- Default server binds to loopback. External binding requires FLEET_ACCESS_USER and FLEET_ACCESS_PASSWORD, with HTTPS reverse proxy required for remote access. Basic authentication is a prototype perimeter, not multi-user RBAC. Do not expose the server over unencrypted remote HTTP.
- Cache retains at most 20 vehicle history windows and 5000 records per vehicle, not persistent history.

## API traffic monitor
Open the RADPOO Integration Hub → API request/response monitor. This records actual upstream attempts, not the earlier static diagnostics log. The last 100 completed attempts are retained in memory. JSON previews are redacted and limited to 128000 characters; non-JSON bodies are withheld. No header values or raw IMEIs are intentionally exposed. Use the existing sync and history actions to generate traffic. Polling this tab only reads the local server cache. Keep the service local or behind authenticated HTTPS; the monitor contains operational telemetry. The prototype does not persist the trace history or implement role-specific access.

## Optional 3D extension
- Existing Leaflet and detailed Three.js maps remain available. The 2.5D compact view uses shared procedural model parts and GPU instancing, LOD based on projected scale, three quality profiles and measured FPS/draw-call counts. This is a local geographic schematic without basemap, zone, or measurement layers; use the existing maps for those. Positions come from the current validated shared fleet data. It is capped at 3000 visible records and does not claim a validated performance benchmark.
- Vehicle profile has an independent 3D inspection tab with orbit and six camera presets, verified telemetry and maintenance panels. Generic original geometry is not an exact vehicle model and no GLB assets have been sourced.
- History table can open a 3D playback of cached real records with time slider and variable playback speed. Invalid points, jumps above a provisional 150 km/h and gaps above 5 minutes break the route. No real-world infrastructure is added. Live data is not overwritten. Historical telemetry availability and browser performance still require actual testing.

## Spatial analytics and control room
- Compact view can extrude current fresh-position counts into 100 m grid cells or the existing provisional zone bounds. These are snapshot occupancy counts, not congestion or physical building heights. Excludes stale/invalid positions using a 5 minute visualization threshold. Zone geometry still requires operator confirmation.
- Historical 3D playback can display GPS sample density or estimated observed stationary seconds, with 25/50/100/200 m cells; stationary pairs require both recorded speeds <=2 km/h, distance <=10 m and a valid bounded interval. No synthetic locations or interpolation-derived business events. Historical coverage depends on actual cached messages.
- Optional Control Room opens from live map toolbar, with current-data KPI strip, existing alerts, 2D/compact switch, follow, manual sync and fullscreen. Existing map screens stay unchanged when the new view is closed. Real-data runtime and browser performance still require measurement.

## Compact rendering optimization
- Instance matrices and bounds are updated on data, selection, projected-scale or quality changes and during bounded 500 ms interpolation of validated live messages; idle frames do not rewrite all matrices. Historical snapshots and invalid gaps snap without synthetic travel. This reduces redundant work; actual 300-vehicle FPS remains unmeasured.

## Bundled model asset
`public/models/fleet/generic-terminal-tractor.glb` is an original, generic low-poly vehicle generated using `node scripts/generate-generic-tractor.mjs`. It is not a third-party branded vehicle or measured physical asset. Vehicle Inspector loads it via GLTFLoader with the existing procedural fallback. The compact fleet keeps GPU-instanced shared primitive geometry for efficiency. No external model requests or extra dependency are required. Real make/model assets, registration mappings and visual validation remain future work.

## Historical comparison
Optional live toolbar action compares up to five authorized vehicles from cached history only, on a single UTC timeline. Per-track lines break at invalid samples, excessive gaps and implausible jumps. Displays sample coverage, observed distance and classified interval durations; no inferred tasks or productivity ranking. Different cache windows and incomplete coverage are explicitly indicated. Fetch historical windows in the existing vehicle profiles first.

## Development rendering benchmark and asset registry
- The live toolbar has a DEV-only isolated rendering laboratory for 50/100/227/300/500/1000 model instances. Runs a one-second warm-up and ten-second sample, measuring actual average FPS, p95 frame interval, draw calls, triangles and canvas resolution. It uses non-geographic geometry, never actual or synthetic fleet records, does not access the API, and is excluded from the production UI. This is not a full operational performance certification.
- Vehicle model registry centralizes approved local assets. Exact verified model mappings are intentionally empty until accurate licensed assets and vehicle types are confirmed; generic original GLB remains the fallback.
