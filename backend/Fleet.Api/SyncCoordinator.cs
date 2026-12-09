using Microsoft.AspNetCore.SignalR;
namespace Fleet.Api;
public sealed class FleetHub:Hub {}
public sealed class SyncCoordinator(IServiceScopeFactory scopes,FleetState state,SqlTelemetryStore sql,IHubContext<FleetHub> hub,IConfiguration config,ILogger<SyncCoordinator> logger)
{
    private readonly SemaphoreSlim gate=new(1,1);
    private int offset;
    private DateTimeOffset nextAllowed=DateTimeOffset.MinValue;
    private IReadOnlyList<Tracker> currentInventory=Array.Empty<Tracker>();
    public async Task<SyncResult> RunAsync(CancellationToken ct)
    {
        if(!await gate.WaitAsync(0,ct))return new(false,"busy",0,0,0,false);
        try
        {
            if(DateTimeOffset.UtcNow<nextAllowed)return new(false,"cooldown",0,0,0,false);
            if(string.IsNullOrWhiteSpace(config["RADPOO_API_KEY"]))return new(false,"not_configured",0,0,0,false);
            using var scope=scopes.CreateScope();
            var client=scope.ServiceProvider.GetRequiredService<RadpooClient>();
            using var budget=CancellationTokenSource.CreateLinkedTokenSource(ct);
            budget.CancelAfter(TimeSpan.FromMinutes(3));var token=budget.Token;
            var inventory=await client.GetInventory(token);
            currentInventory=inventory;
            var ordered=inventory.OrderBy(x=>x.Imei,StringComparer.Ordinal).ToArray();
            var max=Math.Clamp(config.GetValue("Radpoo:MaxTrackersPerCycle",5),1,300);
            if(!config.GetValue<bool>("Radpoo:RateLimitsVerified"))max=Math.Min(5,max);
            var size=Math.Clamp(config.GetValue("Radpoo:BatchSize",5),1,5);
            var selected=ordered.Length==0?Array.Empty<Tracker>():ordered.Skip(offset%ordered.Length).Take(max).ToArray();
            var received=new List<Telemetry>();
            var partial=false;
            foreach(var batch in selected.Chunk(size))
            {
                await Task.Delay(Math.Clamp(config.GetValue("Radpoo:RequestDelayMs",1500),1000,60000),token);
                try
                {
                    var points=await client.GetLocations(batch.Select(x=>x.Imei).ToArray(),token);
                    received.AddRange(points);if(points.Count!=batch.Length)partial=true;
                }
                catch(HttpRequestException e)
                {
                    logger.LogWarning("Location batch failed with status {Status}",e.StatusCode);
                    partial=true;break;
                }
            }
            var previous=state.Read().Vehicles.ToDictionary(x=>x.Id);
            var byImei=received.ToDictionary(x=>x.Imei);
            var views=inventory.Select(t=>{
                var id=ProviderProtocol.PublicId(t.Imei);
                previous.TryGetValue(id,out var old);byImei.TryGetValue(t.Imei,out var p);
                if(p is not null&&old?.TrackerTime is not null&&(p.TrackerTime is null||p.TrackerTime<old.TrackerTime))p=null;
                return new VehicleView(id,t.Name,t.Model,t.Device,t.SubscriptionActive,p?.TrackerTime??old?.TrackerTime,
                    p is null?old?.Latitude:p.LocationValid==true?p.Latitude:null,
                    p is null?old?.Longitude:p.LocationValid==true?p.Longitude:null,
                    p is null?old?.SpeedKph:p.SpeedKph,p is null?old?.LocationValid:p.LocationValid);
            }).ToArray();
            if(sql.IsConfigured)await sql.Save(inventory,received,token);
            var snapshot=new FleetSnapshot(DateTimeOffset.UtcNow,inventory.Count,views,partial?"partial":"sampled");
            state.Publish(snapshot);
            offset=ordered.Length==0?0:(offset+selected.Length)%ordered.Length;
            try {await hub.Clients.All.SendAsync("FleetUpdated",snapshot,CancellationToken.None);}
            catch(Exception e){logger.LogWarning("Notification failed: {ErrorType}",e.GetType().Name);}
            return new(!partial,partial?"partial":"success",inventory.Count,selected.Length,received.Count,sql.IsConfigured);
        }
        catch(HttpRequestException e){logger.LogWarning("Provider request failed with status {Status}",e.StatusCode);return new(false,"provider_error",0,0,0,false);}
        catch(OperationCanceledException)when(!ct.IsCancellationRequested){return new(false,"timeout",0,0,0,false);}
        catch(Exception e)when(e is not OperationCanceledException){logger.LogWarning("Synchronization failed: {ErrorType}",e.GetType().Name);return new(false,"sync_error",0,0,0,false);}
        finally{nextAllowed=DateTimeOffset.UtcNow.AddSeconds(30);gate.Release();}
    }
    public async Task<HistoryImportResult> ImportHistory(HistoryImportRequest request,CancellationToken ct)
    {
        if(request.Start>=request.End||request.End-request.Start>TimeSpan.FromHours(3))return new(false,"invalid_interval",0,0,false);
        if(!sql.IsConfigured)return new(false,"database_not_configured",0,0,false);
        if(!await gate.WaitAsync(0,ct))return new(false,"busy",0,0,false);
        try
        {
            if(DateTimeOffset.UtcNow<nextAllowed)return new(false,"cooldown",0,0,false);
            if(string.IsNullOrWhiteSpace(config["RADPOO_API_KEY"]))return new(false,"not_configured",0,0,false);
            using var scope=scopes.CreateScope();
            var client=scope.ServiceProvider.GetRequiredService<RadpooClient>();
            // Revalidate provider authorization; restored SQL rows alone do not establish current access.
            currentInventory=await client.GetInventory(ct);
            var tracker=currentInventory.FirstOrDefault(t=>ProviderProtocol.PublicId(t.Imei)==request.VehicleId);
            if(tracker is null)return new(false,"unknown_tracker",0,0,false);
            await Task.Delay(Math.Clamp(config.GetValue("Radpoo:RequestDelayMs",1500),1000,60000),ct);
            var records=await client.GetHistory(tracker.Imei,request.Start,request.End,ct);
            var bounded=records.Take(5000).ToArray();
            // Import must not replace the live snapshot.
            var inserted=await sql.Save(new[]{tracker},bounded,ct);
            return new(true,records.Count==0?"success_empty":"success_with_records",records.Count,inserted,records.Count>bounded.Length);
        }
        catch(HttpRequestException e){logger.LogWarning("History request failed: {Status}",e.StatusCode);return new(false,"provider_error",0,0,false);}
        catch(OperationCanceledException)when(!ct.IsCancellationRequested){return new(false,"timeout",0,0,false);}
        catch(Exception e)when(e is not OperationCanceledException){logger.LogWarning("History import failed: {ErrorType}",e.GetType().Name);return new(false,"import_error",0,0,false);}
        finally{nextAllowed=DateTimeOffset.UtcNow.AddSeconds(30);gate.Release();}
    }
}
public sealed class PollingWorker(SyncCoordinator coordinator,IConfiguration config):BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if(!config.GetValue<bool>("Radpoo:PollingEnabled")||!config.GetValue<bool>("Radpoo:RateLimitsVerified"))return;
        using var timer=new PeriodicTimer(TimeSpan.FromSeconds(Math.Clamp(config.GetValue("Radpoo:PollIntervalSeconds",120),60,3600)));
        while(await timer.WaitForNextTickAsync(stoppingToken))await coordinator.RunAsync(stoppingToken);
    }
}
