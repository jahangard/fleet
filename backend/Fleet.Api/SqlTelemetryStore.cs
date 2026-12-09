using Microsoft.Data.SqlClient;
using System.Data;
namespace Fleet.Api;
public sealed class SqlTelemetryStore(IConfiguration configuration)
{
    private string? Connection=>configuration.GetConnectionString("Fleet");
    public bool IsConfigured=>!string.IsNullOrWhiteSpace(Connection);
    public async Task<int> Save(IReadOnlyList<Tracker> trackers,IReadOnlyList<Telemetry> points,CancellationToken ct)
    {
        await using var db=new SqlConnection(Connection);await db.OpenAsync(ct);
        await using var transaction=(SqlTransaction)await db.BeginTransactionAsync(IsolationLevel.Serializable,ct);
        foreach(var t in trackers)
        {
            await using var cmd=new SqlCommand("""
                UPDATE fleet.Trackers WITH (UPDLOCK,HOLDLOCK) SET Name=@name,Model=@model,Device=@device,SubscriptionActive=@active,LastSeenUtc=SYSUTCDATETIME() WHERE Imei=@imei;
                IF @@ROWCOUNT=0 INSERT fleet.Trackers(Guid,Imei,Name,Model,Device,SubscriptionActive,LastSeenUtc) VALUES(@guid,@imei,@name,@model,@device,@active,SYSUTCDATETIME());
                """,db,transaction);
            cmd.Parameters.Add("@guid",SqlDbType.UniqueIdentifier).Value=ProviderProtocol.PublicId(t.Imei);
            cmd.Parameters.Add("@imei",SqlDbType.VarChar,20).Value=t.Imei;
            cmd.Parameters.Add("@name",SqlDbType.NVarChar,256).Value=Limit(t.Name,256)!;
            cmd.Parameters.Add("@model",SqlDbType.NVarChar,256).Value=(object?)Limit(t.Model,256)??DBNull.Value;
            cmd.Parameters.Add("@device",SqlDbType.NVarChar,128).Value=(object?)Limit(t.Device,128)??DBNull.Value;
            cmd.Parameters.Add("@active",SqlDbType.Bit).Value=(object?)t.SubscriptionActive??DBNull.Value;
            await cmd.ExecuteNonQueryAsync(ct);
        }
        var inserted=0;
        foreach(var p in points.Where(p=>p.TrackerTime.HasValue))
        {
            await using var cmd=new SqlCommand("""
                DECLARE @trackerID int=(SELECT ID FROM fleet.Trackers WHERE Imei=@imei);
                IF @trackerID IS NOT NULL AND NOT EXISTS(SELECT 1 FROM fleet.Telemetry WITH (UPDLOCK,HOLDLOCK) WHERE TrackerID=@trackerID AND TrackerTimeUtc=@time)
                INSERT fleet.Telemetry(TrackerID,TrackerTimeUtc,ServerTimeUtc,Latitude,Longitude,SpeedKph,LocationValid,ParametersJson,RetrievedAtUtc)
                VALUES(@trackerID,@time,@server,@lat,@lng,@speed,@valid,@params,SYSUTCDATETIME());
                """,db,transaction);
            cmd.Parameters.Add("@imei",SqlDbType.VarChar,20).Value=p.Imei;
            cmd.Parameters.Add("@time",SqlDbType.DateTime2).Value=p.TrackerTime!.Value.UtcDateTime;
            cmd.Parameters.Add("@server",SqlDbType.DateTime2).Value=(object?)p.ServerTime?.UtcDateTime??DBNull.Value;
            cmd.Parameters.Add("@lat",SqlDbType.Float).Value=(object?)p.Latitude??DBNull.Value;
            cmd.Parameters.Add("@lng",SqlDbType.Float).Value=(object?)p.Longitude??DBNull.Value;
            cmd.Parameters.Add("@speed",SqlDbType.Float).Value=(object?)p.SpeedKph??DBNull.Value;
            cmd.Parameters.Add("@valid",SqlDbType.Bit).Value=(object?)p.LocationValid??DBNull.Value;
            cmd.Parameters.Add("@params",SqlDbType.NVarChar,-1).Value=p.ParametersJson;
            inserted+=Math.Max(0,await cmd.ExecuteNonQueryAsync(ct));
        }
        await transaction.CommitAsync(ct);return inserted;
    }
    public async Task<FleetSnapshot> Restore(CancellationToken ct)
    {
        await using var db=new SqlConnection(Connection);await db.OpenAsync(ct);
        await using var cmd=new SqlCommand("""
            SELECT t.Guid,t.Name,t.Model,t.Device,t.SubscriptionActive,p.TrackerTimeUtc,p.Latitude,p.Longitude,p.SpeedKph,p.LocationValid,p.RetrievedAtUtc
            FROM fleet.Trackers t OUTER APPLY(
              SELECT TOP(1) TrackerTimeUtc,Latitude,Longitude,SpeedKph,LocationValid,RetrievedAtUtc FROM fleet.Telemetry
              WHERE TrackerID=t.ID ORDER BY TrackerTimeUtc DESC
            ) p ORDER BY t.ID;
            """,db);
        await using var r=await cmd.ExecuteReaderAsync(ct);
        var vehicles=new List<VehicleView>();DateTimeOffset? retrieved=null;
        while(await r.ReadAsync(ct))
        {
            DateTimeOffset? stamp=r.IsDBNull(5)?null:new DateTimeOffset(DateTime.SpecifyKind(r.GetDateTime(5),DateTimeKind.Utc));
            bool? valid=r.IsDBNull(9)?null:r.GetBoolean(9);
            if(!r.IsDBNull(10)){var seen=new DateTimeOffset(DateTime.SpecifyKind(r.GetDateTime(10),DateTimeKind.Utc));if(retrieved is null||seen>retrieved)retrieved=seen;}
            vehicles.Add(new(r.GetGuid(0),r.GetString(1),r.IsDBNull(2)?null:r.GetString(2),r.IsDBNull(3)?null:r.GetString(3),r.IsDBNull(4)?null:r.GetBoolean(4),stamp,
                valid==true&&!r.IsDBNull(6)?r.GetDouble(6):null,valid==true&&!r.IsDBNull(7)?r.GetDouble(7):null,r.IsDBNull(8)?null:r.GetDouble(8),valid));
        }
        return new(retrieved,vehicles.Count,vehicles,"restored_cache");
    }
    public async Task<string?> ResolveImei(Guid id,CancellationToken ct)
    {
        await using var db=new SqlConnection(Connection);await db.OpenAsync(ct);
        await using var cmd=new SqlCommand("SELECT Imei FROM fleet.Trackers WHERE Guid=@id",db);
        cmd.Parameters.Add("@id",SqlDbType.UniqueIdentifier).Value=id;
        return await cmd.ExecuteScalarAsync(ct) as string;
    }
    private static string? Limit(string? s,int length)=>s is null?null:s[..Math.Min(s.Length,length)];
    public async Task<object> ReadHistory(Guid id,DateTimeOffset start,DateTimeOffset end,CancellationToken ct)
    {
        await using var db=new SqlConnection(Connection);await db.OpenAsync(ct);
        await using var cmd=new SqlCommand("""
            SELECT TOP(5001) p.TrackerTimeUtc,p.Latitude,p.Longitude,p.SpeedKph,p.LocationValid
            FROM fleet.Telemetry p JOIN fleet.Trackers t ON t.ID=p.TrackerID
            WHERE t.Guid=@id AND p.TrackerTimeUtc>=@start AND p.TrackerTimeUtc<@end ORDER BY p.TrackerTimeUtc;
            """,db);
        cmd.Parameters.Add("@id",SqlDbType.UniqueIdentifier).Value=id;
        cmd.Parameters.Add("@start",SqlDbType.DateTime2).Value=start.UtcDateTime;
        cmd.Parameters.Add("@end",SqlDbType.DateTime2).Value=end.UtcDateTime;
        await using var reader=await cmd.ExecuteReaderAsync(ct);
        var rows=new List<object>();bool truncated=false;
        while(await reader.ReadAsync(ct))
        {
            if(rows.Count==5000){truncated=true;break;}
            rows.Add(new {timestamp=new DateTimeOffset(DateTime.SpecifyKind(reader.GetDateTime(0),DateTimeKind.Utc)),
                latitude=reader.IsDBNull(1)?(double?)null:reader.GetDouble(1),longitude=reader.IsDBNull(2)?(double?)null:reader.GetDouble(2),
                speedKmh=reader.IsDBNull(3)?(double?)null:reader.GetDouble(3),coordinateUsable=!reader.IsDBNull(4)&&reader.GetBoolean(4)});
        }
        return new {vehicleId=id,start,end,records=rows,truncated};
    }
}
