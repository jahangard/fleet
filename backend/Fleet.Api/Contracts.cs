using System.Text.Json;
using System.Globalization;
using System.Security.Cryptography;
using System.Text;

namespace Fleet.Api;
public sealed record Tracker(string Imei,string Name,string? Model,string? Device,bool? SubscriptionActive);
public sealed record Telemetry(string Imei,DateTimeOffset? TrackerTime,DateTimeOffset? ServerTime,double? Latitude,double? Longitude,double? SpeedKph,bool? LocationValid,string ParametersJson);
public sealed record VehicleView(Guid Id,string Name,string? Model,string? Device,bool? SubscriptionActive,DateTimeOffset? TrackerTime,double? Latitude,double? Longitude,double? SpeedKph,bool? LocationValid);
public sealed record FleetSnapshot(DateTimeOffset? RetrievedAt,int InventoryCount,IReadOnlyList<VehicleView> Vehicles,string Status);
public sealed record SyncResult(bool Ok,string Outcome,int InventoryCount,int RequestedCount,int ReceivedCount,bool Persisted);
public sealed record HistoryImportResult(bool Ok,string Outcome,int RecordCount,int PersistedCount,bool Truncated);
public sealed record HistoryImportRequest(Guid VehicleId,DateTimeOffset Start,DateTimeOffset End);
public sealed class FleetState
{
    private FleetSnapshot _snapshot=new(null,0,Array.Empty<VehicleView>(),"not_synced");
    public FleetSnapshot Read()=>Volatile.Read(ref _snapshot);
    public void Publish(FleetSnapshot snapshot)=>Volatile.Write(ref _snapshot,snapshot);
}
public static class ProviderProtocol
{
    public static bool ValidImei(string? id)=>id is {Length:>=6 and <=20} && id.All(char.IsAsciiDigit);
    public static string Locations(IEnumerable<string> ids)
    {
        var values=ids.Distinct(StringComparer.Ordinal).ToArray();
        if(values.Length==0 || values.Any(id=>!ValidImei(id)))throw new ArgumentException("Invalid tracker identifier.");
        return "OBJECT_GET_LOCATIONS,"+string.Join(';',values)+";";
    }
    public static string History(string id,DateTimeOffset start,DateTimeOffset end)
    {
        if(!ValidImei(id)||start>=end||end-start>TimeSpan.FromDays(1))throw new ArgumentException("Invalid interval.");
        return $"OBJECT_GET_MESSAGES,{id},{start.UtcDateTime:yyyy-MM-dd HH:mm:ss},{end.UtcDateTime:yyyy-MM-dd HH:mm:ss};";
    }
    public static Uri Url(string command)=>new("https://api.radpoo.com/v1/user?cmd="+Uri.EscapeDataString(command));
    public static string? Str(JsonElement x,string key)=>x.ValueKind==JsonValueKind.Object && x.TryGetProperty(key,out var v) ? v.ValueKind switch {JsonValueKind.String=>v.GetString(),JsonValueKind.Number=>v.GetRawText(),_=>null}:null;
    public static double? Number(JsonElement x,string key)=>double.TryParse(Str(x,key),NumberStyles.Float,CultureInfo.InvariantCulture,out var n)&&double.IsFinite(n)?n:null;
    public static bool? Flag(JsonElement x,string key)
    {
        if(x.ValueKind!=JsonValueKind.Object||!x.TryGetProperty(key,out var v))return null;
        return v.ValueKind switch {JsonValueKind.True=>true,JsonValueKind.False=>false,_=>Str(x,key) switch {"1"=>true,"0"=>false,_=>null}};
    }
    public static DateTimeOffset? Timestamp(JsonElement x,string key)=>DateTimeOffset.TryParse(Str(x,key),CultureInfo.InvariantCulture,DateTimeStyles.AssumeUniversal|DateTimeStyles.AdjustToUniversal,out var t)?t:null;
    public static Guid PublicId(string imei)=>new(SHA256.HashData(Encoding.UTF8.GetBytes("fleet-v2:"+imei)).AsSpan(0,16));
    public static IReadOnlyList<Tracker> Inventory(JsonElement root)
    {
        if(root.ValueKind!=JsonValueKind.Array)throw new InvalidDataException("Unexpected inventory shape.");
        var result=new Dictionary<string,Tracker>(StringComparer.Ordinal);
        foreach(var x in root.EnumerateArray())
        {
            var id=Str(x,"imei");if(!ValidImei(id))continue;
            result[id!]=new(id!,Str(x,"name")??"Tracker ***"+id![^4..],Str(x,"model"),Str(x,"device"),Flag(x,"active"));
        }
        if(root.GetArrayLength()>0&&result.Count==0)throw new InvalidDataException("No valid tracker identities in inventory.");
        return result.Values.ToArray();
    }
    // Historical messages omit IMEI in the documented array. They also may omit loc_valid.
    // Do not infer GPS validity from coordinates alone.
    public static IReadOnlyList<Telemetry> ParseHistory(JsonElement root,string imei,DateTimeOffset start,DateTimeOffset end)
    {
        if(!ValidImei(imei)||root.ValueKind!=JsonValueKind.Array)throw new InvalidDataException("Unexpected history response.");
        var result=new SortedDictionary<DateTimeOffset,Telemetry>();
        foreach(var x in root.EnumerateArray())
        {
            if(x.ValueKind!=JsonValueKind.Object)continue;
            var explicitId=Str(x,"imei");
            if(explicitId is not null&&explicitId!=imei)continue;
            var points=ParseLocations(x,new HashSet<string>{imei});
            foreach(var p in points)
                if(p.TrackerTime is {} stamp && stamp>=start && stamp<end && !result.ContainsKey(stamp))
                    result.Add(stamp,p);
        }
        if(root.GetArrayLength()>0&&result.Count==0)throw new InvalidDataException("No usable messages in requested history interval.");
        return result.Values.ToArray();
    }
    public static IReadOnlyList<Telemetry> ParseLocations(JsonElement root,IReadOnlySet<string> requested)
    {
        var result=new Dictionary<string,Telemetry>(StringComparer.Ordinal);
        void Add(JsonElement x,string? fallback)
        {
            if(x.ValueKind!=JsonValueKind.Object)return;
            var id=Str(x,"imei")??fallback;
            if(id is null||!requested.Contains(id)||(fallback is not null&&id!=fallback))return;
            var lat=Number(x,"lat");var lng=Number(x,"lng");
            var valid=Flag(x,"loc_valid");
            if(lat is null||lng is null||Math.Abs(lat.Value)>90||Math.Abs(lng.Value)>180||(lat==0&&lng==0)){lat=null;lng=null;valid=false;}
            var speed=Number(x,"speed");if(speed<0)speed=null;
            var stamp=Timestamp(x,"dt_tracker");var server=Timestamp(x,"dt_server");
            if(!x.TryGetProperty("lat",out _)&&!x.TryGetProperty("dt_tracker",out _))return;
            var parameters=x.TryGetProperty("params",out var p)&&p.ValueKind==JsonValueKind.Object?p.GetRawText():"{}";
            var incoming=new Telemetry(id,stamp,server,lat,lng,speed,valid,parameters);
            if(!result.TryGetValue(id,out var previous)||(incoming.TrackerTime??DateTimeOffset.MinValue)>=(previous.TrackerTime??DateTimeOffset.MinValue))result[id]=incoming;
        }
        if(root.ValueKind==JsonValueKind.Array)foreach(var row in root.EnumerateArray())Add(row,requested.Count==1?requested.First():null);
        else if(root.ValueKind==JsonValueKind.Object)
        {
            if(root.TryGetProperty("lat",out _)||root.TryGetProperty("dt_tracker",out _))Add(root,requested.Count==1?requested.First():null);
            else foreach(var property in root.EnumerateObject())if(requested.Contains(property.Name))Add(property.Value,property.Name);
        }
        else throw new InvalidDataException("Unexpected location response.");
        return result.Values.ToArray();
    }
}
