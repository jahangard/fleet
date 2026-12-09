using Microsoft.Data.SqlClient;
using System.Data;
namespace Fleet.Api;
public sealed class SqlTelemetryStore(IConfiguration configuration)
{
    private string? Connection=>configuration.GetConnectionString("Fleet");
    public bool IsConfigured=>!string.IsNullOrWhiteSpace(Connection);
    public async Task Save(IReadOnlyList<Tracker> trackers,IReadOnlyList<Telemetry> points,CancellationToken ct)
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
            await cmd.ExecuteNonQueryAsync(ct);
        }
        await transaction.CommitAsync(ct);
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
