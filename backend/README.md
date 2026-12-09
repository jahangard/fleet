# Fleet .NET migration — checkpoint 1

Existing Node/Express and React continue unchanged. This is a parallel local-only .NET 10 API, not yet a drop-in replacement for /api/radpoo/*.

## Run
Install .NET 10 SDK. In PowerShell from repo root:
```powershell
dotnet run --project backend/Fleet.Api
```
Open http://127.0.0.1:5080/api/v2/health. Set RADPOO_API_KEY as a process environment secret before starting only if authorized. Do not commit it. Do not run provider sync from both backends concurrently. POST /api/v2/sync manually; default cycle samples at most five trackers. Polling is disabled until both Radpoo__PollingEnabled and Radpoo__RateLimitsVerified are explicitly true; confirm provider limits first. No external binding or production authentication yet.

SQL optional: create/select a separate development database, review and run Scripts/001_FleetFoundation.sql manually; set ConnectionStrings__Fleet in environment with least-privilege credentials and encrypted transport. No database created or updated by this commit. With SQL configured, inventory and dated samples commit together. History is recorded polling samples, not the provider's complete historical messages. Duplicate tracker/time samples are not overwritten; conflict audit is future work. Cache is not restored on restart yet.

## API contract
- GET /api/v2/health: local process status, config flags and snapshot (not a provider/SQL connectivity test).
- GET /api/v2/fleet: cached snapshot; inventoryCount counts trackers; status sampled means a bounded subset, not full refresh.
- POST /api/v2/sync: explicit sync, 200 success, 409 busy, 502 failure/cooldown/partial; no raw identifiers/keys in output.
- GET /api/v2/history/{guid}?start=...&end=...: recorded SQL samples, maximum 24h and 5000 records, 503 if SQL unconfigured.
- /hubs/fleet: FleetUpdated snapshot notification after successful persistence when configured. React not subscribed yet.

## Remaining
Contract parity with current React, old ID mapping, provider history fetch, full sensor dictionary, diagnostics trace UI, alerts, maintenance and configuration, production auth/RBAC, persistence restore, real SQL/HTTP verification and migration cutover. No production deployment. Current stable public identifiers in v2 differ from Node IDs; do not mix them. SQL schema is a foundation, not final tenancy design.
