using System.Text.Json;
namespace Fleet.Api;
public sealed class RadpooClient(HttpClient http,IConfiguration configuration)
{
    private async Task<JsonDocument> Read(string command,CancellationToken ct)
    {
        using var timeout=CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(TimeSpan.FromSeconds(20));ct=timeout.Token;
        var key=configuration["RADPOO_API_KEY"]?.Trim();
        if(string.IsNullOrEmpty(key))throw new InvalidOperationException("Provider credential not configured.");
        using var req=new HttpRequestMessage(HttpMethod.Get,ProviderProtocol.Url(command));
        req.Headers.Add("api-key",key);
        // Do not send explicit Accept: application/json; prior field test received HTTP 406.
        using var res=await http.SendAsync(req,HttpCompletionOption.ResponseHeadersRead,ct);
        res.EnsureSuccessStatusCode();
        using var input=await res.Content.ReadAsStreamAsync(ct);
        using var body=new MemoryStream();
        var buffer=new byte[8192];int read;
        while((read=await input.ReadAsync(buffer,ct))>0)
        {
            if(body.Length+read>10*1024*1024)throw new InvalidDataException("Provider response too large.");
            body.Write(buffer,0,read);
        }
        body.Position=0;
        return await JsonDocument.ParseAsync(body,cancellationToken:ct);
    }
    public async Task<IReadOnlyList<Tracker>> GetInventory(CancellationToken ct)
    {using var json=await Read("USER_GET_OBJECTS",ct);return ProviderProtocol.Inventory(json.RootElement);}
    public async Task<IReadOnlyList<Telemetry>> GetHistory(string imei,DateTimeOffset start,DateTimeOffset end,CancellationToken ct)
    {using var json=await Read(ProviderProtocol.History(imei,start,end),ct);return ProviderProtocol.ParseHistory(json.RootElement,imei,start,end);}
    public async Task<IReadOnlyList<Telemetry>> GetLocations(string[] ids,CancellationToken ct)
    {using var json=await Read(ProviderProtocol.Locations(ids),ct);return ProviderProtocol.ParseLocations(json.RootElement,ids.ToHashSet(StringComparer.Ordinal));}
}
