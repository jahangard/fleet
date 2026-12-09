using System.Text.Json;
using System.Diagnostics;
namespace Fleet.Api;
public sealed class RadpooClient(HttpClient http,IConfiguration configuration,ApiTraceStore traces)
{
    private async Task<JsonDocument> Read(string command,CancellationToken ct)
    {
        using var timeout=CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(TimeSpan.FromSeconds(20));ct=timeout.Token;
        var key=configuration["RADPOO_API_KEY"]?.Trim()??"";
        var started=DateTimeOffset.UtcNow;var watch=Stopwatch.StartNew();
        int? status=null;long? length=null;string? contentType=null,error=null,preview=null;
        var outcome="network_error";bool truncated=false;
        JsonDocument? document=null;
        try
        {
            if(string.IsNullOrEmpty(key)){outcome="not_configured";throw new InvalidOperationException("Provider credential not configured.");}
            using var req=new HttpRequestMessage(HttpMethod.Get,ProviderProtocol.Url(command));
            req.Headers.Add("api-key",key);
            using var res=await http.SendAsync(req,HttpCompletionOption.ResponseHeadersRead,ct);
            status=(int)res.StatusCode;contentType=res.Content.Headers.ContentType?.MediaType;
            using var input=await res.Content.ReadAsStreamAsync(ct);
            using var body=new MemoryStream();
            var buffer=new byte[8192];int read;
            while((read=await input.ReadAsync(buffer,ct))>0)
            {
                if(body.Length+read>10*1024*1024){outcome="invalid_response";throw new InvalidDataException("Provider response too large.");}
                body.Write(buffer,0,read);
            }
            length=body.Length;body.Position=0;
            try{document=await JsonDocument.ParseAsync(body,cancellationToken:ct);}
            catch(JsonException){outcome="invalid_response";}
            (preview,truncated)=ApiTraceStore.Preview(document,key);
            if(!res.IsSuccessStatusCode){outcome="http_error";res.EnsureSuccessStatusCode();}
            if(document is null)throw new InvalidDataException("Provider response is not JSON.");
            outcome="success";
            var result=document;document=null;return result;
        }
        catch(Exception e){error=e is OperationCanceledException?"Request cancelled or timed out":status is >=400?"HTTP "+status:e.GetType().Name;throw;}
        finally
        {
            document?.Dispose();
            traces.Add(new(Guid.NewGuid(),started,command.Split(',')[0],"GET",ApiTraceStore.MaskedUrl(command),
                string.IsNullOrEmpty(key)?Array.Empty<string>():new[]{"api-key"},"live_direct",1,status,watch.ElapsedMilliseconds,
                contentType,length,outcome,preview,truncated,error));
        }
    }
    public async Task<IReadOnlyList<Tracker>> GetInventory(CancellationToken ct)
    {using var json=await Read("USER_GET_OBJECTS",ct);return ProviderProtocol.Inventory(json.RootElement);}
    public async Task<IReadOnlyList<Telemetry>> GetHistory(string imei,DateTimeOffset start,DateTimeOffset end,CancellationToken ct)
    {using var json=await Read(ProviderProtocol.History(imei,start,end),ct);return ProviderProtocol.ParseHistory(json.RootElement,imei,start,end);}
    public async Task<IReadOnlyList<Telemetry>> GetLocations(string[] ids,CancellationToken ct)
    {using var json=await Read(ProviderProtocol.Locations(ids),ct);return ProviderProtocol.ParseLocations(json.RootElement,ids.ToHashSet(StringComparer.Ordinal));}
}
