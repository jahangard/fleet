using System.Net;
using Microsoft.AspNetCore.SignalR;
using Fleet.Api;

var builder = WebApplication.CreateBuilder(args);
// Parallel migration service: local only until production authentication and authorization exist.
builder.WebHost.ConfigureKestrel(o => o.ListenLocalhost(5080));
builder.Services.AddSignalR();
builder.Services.AddSingleton<FleetState>();
builder.Services.AddSingleton<ApiTraceStore>();
builder.Services.AddSingleton<SqlTelemetryStore>();
builder.Services.AddSingleton<SyncCoordinator>();
builder.Services.AddHostedService<PollingWorker>();
builder.Services.AddHttpClient<RadpooClient>(c => c.Timeout = TimeSpan.FromSeconds(20))
    .ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { AllowAutoRedirect = false })
    .RemoveAllLoggers(); // Do not log provider URLs containing tracker identifiers.
var app = builder.Build();
app.Use(async (ctx,next) =>
{
    if (ctx.Connection.RemoteIpAddress is not { } ip || !IPAddress.IsLoopback(ip))
    { ctx.Response.StatusCode = 403; return; }
    // Block cross-origin browser requests including cross-site WebSocket upgrades.
    if (ctx.Request.Headers.TryGetValue("Origin",out var origin) &&
        !string.Equals(origin.ToString(),"http://localhost:5080",StringComparison.OrdinalIgnoreCase) &&
        !string.Equals(origin.ToString(),"http://127.0.0.1:5080",StringComparison.OrdinalIgnoreCase))
    { ctx.Response.StatusCode = 403; return; }
    ctx.Response.Headers.CacheControl = "no-store";
    await next();
});
app.MapGet("/api/v2/health", (FleetState state,SqlTelemetryStore sql,IConfiguration config) => new {
    ok=true, providerConfigured=!string.IsNullOrWhiteSpace(config["RADPOO_API_KEY"]),
    databaseConfigured=sql.IsConfigured, pollingEnabled=config.GetValue<bool>("Radpoo:PollingEnabled") && config.GetValue<bool>("Radpoo:RateLimitsVerified"), state=state.Read()
});
app.MapGet("/api/v2/fleet", (FleetState state) => state.Read());
app.MapGet("/api/v2/traces",(ApiTraceStore traces)=>traces.List());
app.MapGet("/api/v2/traces/{id:guid}",(Guid id,ApiTraceStore traces)=>traces.Find(id) is {} trace?Results.Ok(trace):Results.NotFound());
app.MapPost("/api/v2/sync", async (SyncCoordinator coordinator,CancellationToken ct) =>
{
    var result=await coordinator.RunAsync(ct);
    return Results.Json(result,statusCode:result.Ok?200:result.Outcome=="busy"?409:502);
});
app.MapGet("/api/v2/history/{id:guid}", async (Guid id,DateTimeOffset start,DateTimeOffset end,SqlTelemetryStore sql,CancellationToken ct) =>
{
    if(start>=end || end-start>TimeSpan.FromDays(1))return Results.BadRequest(new {message="Select a valid UTC interval of at most 24 hours."});
    if(!sql.IsConfigured)return Results.Json(new {message="SQL Server not configured."},statusCode:503);
    var history=await sql.ReadHistory(id,start,end,ct);
    return Results.Ok(history);
});
app.MapPost("/api/v2/history/import",async (HistoryImportRequest request,SyncCoordinator coordinator,CancellationToken ct)=>{
    var result=await coordinator.ImportHistory(request,ct);
    return Results.Json(result,statusCode:result.Ok?200:result.Outcome switch {
        "invalid_interval"=>400,"unknown_tracker"=>404,"busy"=>409,"cooldown"=>429,"database_not_configured"=>503,_=>502});
});
app.MapHub<FleetHub>("/hubs/fleet");
var store=app.Services.GetRequiredService<SqlTelemetryStore>();
if(store.IsConfigured)
{
    try
    {
        using var restoreBudget=new CancellationTokenSource(TimeSpan.FromSeconds(30));
        var restored=await store.Restore(restoreBudget.Token);
        app.Services.GetRequiredService<FleetState>().Publish(restored);
    }
    catch(Exception e){app.Logger.LogWarning("SQL restore failed: {ErrorType}; starting with empty state.",e.GetType().Name);}
}
app.Run();
