using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using System.Text;

namespace Fleet.Api;

public sealed record ApiTrace(Guid Id,DateTimeOffset StartedAt,string Command,string Method,string Url,string[] HeaderNames,string Source,int Attempt,int? HttpStatus,long DurationMs,string? ContentType,long? ResponseBytes,string Outcome,string? ResponsePreview,bool BodyTruncated,string? Error);

public sealed class ApiTraceStore
{
    private const int Retention=100;
    private readonly object sync=new();
    private readonly LinkedList<ApiTrace> entries=new();
    public void Add(ApiTrace trace)
    {
        lock(sync){entries.AddFirst(trace);while(entries.Count>Retention)entries.RemoveLast();}
    }
    public object List()
    {
        lock(sync)return new {retention=Retention,entries=entries.Select(x=>new {
            x.Id,x.StartedAt,x.Command,x.Method,x.Url,x.HeaderNames,x.Source,x.Attempt,x.HttpStatus,x.DurationMs,
            x.ContentType,x.ResponseBytes,x.Outcome,x.BodyTruncated,x.Error}).ToArray()};
    }
    public ApiTrace? Find(Guid id){lock(sync)return entries.FirstOrDefault(x=>x.Id==id);}
    public static (string? Preview,bool Truncated) Preview(JsonDocument? json,string secret)
    {
        if(json is null)return ("[Non-JSON response withheld]",false);
        var safe=Redact(json.RootElement,secret,0);
        var text=safe?.ToJsonString(new JsonSerializerOptions{WriteIndented=true})??"null";
        const int max=128000;
        return (text[..Math.Min(max,text.Length)],text.Length>max);
    }
    private static bool Sensitive(string key)
    {
        var normalized=Regex.Replace(key.ToLowerInvariant(),"[^a-z0-9]","");
        return normalized.Contains("token")||normalized.Contains("password")||normalized.Contains("secret")||
            normalized.Contains("apikey")||normalized.Contains("authorization")||normalized.Contains("cookie")||
            normalized.Contains("imei")||normalized.Contains("simnumber")||normalized.Contains("sim2number")||
            normalized.Contains("phone")||normalized is "vin" or "platenumber" or "transitnumber";
    }
    private static string Mask(string text,string secret)
    {
        if(!string.IsNullOrEmpty(secret))
            text=text.Replace(secret,"[REDACTED]",StringComparison.Ordinal).Replace(Uri.EscapeDataString(secret),"[REDACTED]",StringComparison.Ordinal);
        return Regex.Replace(text,@"\b\d{14,20}\b","[ID MASKED]");
    }
    private static JsonNode? Redact(JsonElement x,string secret,int depth)
    {
        if(depth>32)return JsonValue.Create("[DEPTH LIMIT]");
        switch(x.ValueKind)
        {
            case JsonValueKind.Object:
                var obj=new JsonObject();int index=0;
                foreach(var p in x.EnumerateObject()){
                    var key=Regex.IsMatch(p.Name,@"^\d{6,20}$")?"[TRACKER KEY "+(++index)+"]":Mask(p.Name,secret);
                    // A malicious or duplicate key must not overwrite another preview field.
                    while(obj.ContainsKey(key))key+="*";
                    obj[key]=Sensitive(p.Name)?JsonValue.Create("[REDACTED]"):Redact(p.Value,secret,depth+1);
                }
                return obj;
            case JsonValueKind.Array:
                var arr=new JsonArray();foreach(var p in x.EnumerateArray())arr.Add(Redact(p,secret,depth+1));return arr;
            case JsonValueKind.String:return JsonValue.Create(Mask(x.GetString()??"",secret));
            case JsonValueKind.Number:
                var raw=x.GetRawText();
                return Mask(raw,secret)!=raw?JsonValue.Create("[REDACTED]"):JsonNode.Parse(raw);
            case JsonValueKind.True:return JsonValue.Create(true);
            case JsonValueKind.False:return JsonValue.Create(false);
            default:return null;
        }
    }
    public static string MaskedUrl(string command)
    {
        var parts=command.Split(',');
        var safe=parts.Length>1?parts[0]+", [TRACKER IDS REDACTED]"+(parts.Length==4?","+parts[2]+","+parts[3]:";"):parts[0];
        return ProviderProtocol.Url(safe).AbsoluteUri;
    }
}
