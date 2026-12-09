using Fleet.Api;
using System.Text.Json;
static void Check(bool condition,string message){if(!condition)throw new Exception(message);}
const string id="111111111111111",other="222222222222222";
Check(ProviderProtocol.Locations(new[]{id,other})==$"OBJECT_GET_LOCATIONS,{id};{other};","wire format");
Check(ProviderProtocol.Url(ProviderProtocol.Locations(new[]{id})).Query.Contains("%3B"),"encoding");
using var inv=JsonDocument.Parse("""[{"imei":"111111111111111","active":"1"},{"imei":"bad"}]""");
Check(ProviderProtocol.Inventory(inv.RootElement).Count==1,"inventory");
using var loc=JsonDocument.Parse("""{"111111111111111":{"lat":"35.1","lng":53.2,"speed":0,"loc_valid":1,"dt_tracker":"2025-01-01 12:00:00","params":{"io239":1}},"222222222222222":{"lat":35,"lng":53}}""");
var points=ProviderProtocol.ParseLocations(loc.RootElement,new HashSet<string>{id});
Check(points.Count==1&&points[0].SpeedKph==0&&points[0].LocationValid==true,"scoped positions");
Check(points[0].TrackerTime?.Offset==TimeSpan.Zero,"UTC");
using var bad=JsonDocument.Parse("""{"lat":100,"lng":53,"loc_valid":1}""");
Check(ProviderProtocol.ParseLocations(bad.RootElement,new HashSet<string>{id})[0].LocationValid==false,"invalid location");
Check(ProviderProtocol.PublicId(id)==ProviderProtocol.PublicId(id)&&ProviderProtocol.PublicId(id)!=ProviderProtocol.PublicId(other),"stable identity");
var start=DateTimeOffset.Parse("2025-01-01T12:00:00Z");
var end=start.AddHours(1);
using var history=JsonDocument.Parse("""
[{"lat":35,"lng":53,"dt_tracker":"2025-01-01 12:00:10","speed":0},
 {"lat":35,"lng":53,"dt_tracker":"2025-01-01 12:00:10"},
 {"lat":35,"lng":53,"dt_tracker":"2025-01-01 12:00:20","loc_valid":1},
 {"imei":"222222222222222","lat":35,"lng":53,"dt_tracker":"2025-01-01 12:00:30"},
 {"lat":35,"lng":53,"dt_tracker":"2025-01-01 13:00:00"}]
""");
var messages=ProviderProtocol.ParseHistory(history.RootElement,id,start,end);
Check(messages.Count==2&&messages[0].LocationValid is null&&messages[1].LocationValid==true,"scoped history, dedupe, unknown validity, half-open interval");
Check(ProviderProtocol.History(id,start,end)==$"OBJECT_GET_MESSAGES,{id},2025-01-01 12:00:00,2025-01-01 13:00:00;","history command");
using var traceJson=JsonDocument.Parse("""{"111111111111111":{"imei":"111111111111111","api-key":"private-test","sim2_number":"12345","lat":35.1,"params":{"io239":1}}}""");
var (preview,truncated)=ApiTraceStore.Preview(traceJson,"private-test");
Check(preview is not null&&!preview.Contains("111111111111111")&&!preview.Contains("private-test")&&!preview.Contains("12345")&&preview.Contains("35.1")&&!truncated,"redacted trace");
Check(!ApiTraceStore.MaskedUrl(ProviderProtocol.Locations(new[]{id})).Contains(id),"masked request URL");
Console.WriteLine("All protocol checks passed.");
