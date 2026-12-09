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
The repository has existing 2D/3D implementations and a diagnostics hub. Rendering performance, actual data rendering, full-fleet limits, history records, verified sensor mappings, persistence of historical records and production access controls still require verification or further implementation. The existing app does not enforce user authentication at the HTTP layer; do not publish or expose real fleet telemetry to an untrusted network. Run npm test, npm run lint and npm run build in the project environment before deployment. No live provider credential or location data is included in this change.
