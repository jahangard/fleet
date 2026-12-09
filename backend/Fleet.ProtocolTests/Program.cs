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
Console.WriteLine("All protocol checks passed.");
