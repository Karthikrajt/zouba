using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
namespace Zouba;
public class GatewayConfig {
 public bool Enabled {get;set;} public bool CodEnabled {get;set;} public string Mode {get;set;}="test";
 public string TestKeyId {get;set;}="";public string TestKeySecret {get;set;}="";public string TestWebhookSecret {get;set;}="";
 public string LiveKeyId {get;set;}="";public string LiveKeySecret {get;set;}="";public string LiveWebhookSecret {get;set;}="";
 public GatewayCredentials Credentials(string? mode=null)=> (mode??Mode)=="live"?new(LiveKeyId,LiveKeySecret,LiveWebhookSecret):new(TestKeyId,TestKeySecret,TestWebhookSecret);
}
public record GatewayCredentials(string KeyId,string KeySecret,string WebhookSecret);
public class GatewayConfiguration {public int Id {get;set;}=1;public string ProtectedJson {get;set;}="";}
public class GatewayAttempt {public Guid OrderId {get;set;}public string? ProviderOrderId {get;set;}public string Status {get;set;}="creating";public string ProtectedJson {get;set;}="";}
public class GatewayEvent {public string Id {get;set;}="";}
public class GatewayAudit {public int Id {get;set;}public string Actor {get;set;}="";public string Event {get;set;}="";public DateTime CreatedAt {get;set;}=DateTime.UtcNow;}
public record AttemptData(Guid OrderId,string? ProviderOrderId,long Amount,string Mode,GatewayCredentials Credentials,string? PaymentId=null);
public record CreatePaymentInput(Guid OrderId);
public record VerifyPaymentInput(Guid OrderId,string Razorpay_order_id,string Razorpay_payment_id,string Razorpay_signature);
public class PaymentService(StoreDb db,IDataProtectionProvider protection,IHttpClientFactory clients,IConfiguration config){
 readonly IDataProtector protector=protection.CreateProtector("ZOUBA.PaymentConfig.v1");
 bool LiveAllowed=>config.GetValue<bool>("Payments:AllowLive");
 public async Task<GatewayConfig> Read()=>await db.GatewayConfigurations.FindAsync(1) is {} row?JsonSerializer.Deserialize<GatewayConfig>(protector.Unprotect(row.ProtectedJson))!:new();
 public object Options(GatewayConfig c){var x=c.Credentials();var ready=x.KeyId.Length>0&&x.KeySecret.Length>0&&x.WebhookSecret.Length>0;return new{enabled=c.Enabled&&ready&&(c.Mode!="live"||LiveAllowed),mode=c.Mode,codEnabled=c.CodEnabled,configured=ready,liveAllowed=LiveAllowed};}
 public bool IsEnabled(GatewayConfig c){var x=c.Credentials();return c.Enabled&&x.KeyId.Length>0&&x.KeySecret.Length>0&&x.WebhookSecret.Length>0&&(c.Mode!="live"||LiveAllowed);}
 object Masked(GatewayConfig c)=>new{enabled=c.Enabled,mode=c.Mode,codEnabled=c.CodEnabled,liveAllowed=LiveAllowed,testKeyId=c.TestKeyId,liveKeyId=c.LiveKeyId,testKeySecretConfigured=c.TestKeySecret.Length>0,testWebhookSecretConfigured=c.TestWebhookSecret.Length>0,liveKeySecretConfigured=c.LiveKeySecret.Length>0,liveWebhookSecretConfigured=c.LiveWebhookSecret.Length>0};
 public async Task<IResult> AdminGet()=>Results.Ok(Masked(await Read()));
 async Task Audit(string actor,string name){db.GatewayAudits.Add(new(){Actor=actor,Event=name});await db.SaveChangesAsync();}
 public async Task<IResult> AdminSave(JsonElement input,ClaimsPrincipal actor){
 var c=await Read();var old=JsonSerializer.Serialize(c);
 foreach(var name in new[]{"enabled","codEnabled"})if(!input.TryGetProperty(name,out var v)||v.ValueKind is not (JsonValueKind.True or JsonValueKind.False))return Results.BadRequest(new{error="Payment switches must be boolean."});
 c.Enabled=input.GetProperty("enabled").GetBoolean();c.CodEnabled=input.GetProperty("codEnabled").GetBoolean();
 c.Mode=input.TryGetProperty("mode",out var mode)?mode.GetString()??"":"";
 if(c.Mode is not ("test" or "live"))return Results.BadRequest(new{error="Select test or live mode."});
 if(c.Mode=="live"&&!LiveAllowed)return Results.BadRequest(new{error="Live payments require deployment approval; this server is test-only."});
 foreach(var property in new[]{"TestKeyId","TestKeySecret","TestWebhookSecret","LiveKeyId","LiveKeySecret","LiveWebhookSecret"}){
 var name=char.ToLowerInvariant(property[0])+property[1..];var p=typeof(GatewayConfig).GetProperty(property)!;
 if(input.TryGetProperty(name,out var value)&&value.ValueKind!=JsonValueKind.Null){if(value.ValueKind!=JsonValueKind.String||value.GetString()!.Length>512)return Results.BadRequest(new{error="Invalid credential field."});if(value.GetString()!.Length>0)p.SetValue(c,value.GetString()!.Trim());}
 if(input.TryGetProperty("clear"+property,out var clear)&&clear.ValueKind==JsonValueKind.True)p.SetValue(c,"");
 }
 if((c.TestKeyId.Length>0&&!System.Text.RegularExpressions.Regex.IsMatch(c.TestKeyId,@"^rzp_test_[A-Za-z0-9]+$"))||(c.LiveKeyId.Length>0&&!System.Text.RegularExpressions.Regex.IsMatch(c.LiveKeyId,@"^rzp_live_[A-Za-z0-9]+$")))return Results.BadRequest(new{error="Key ID does not match its environment."});
 var creds=c.Credentials();if(c.Enabled&&(creds.KeyId.Length==0||creds.KeySecret.Length==0||creds.WebhookSecret.Length==0))return Results.BadRequest(new{error="Save a key ID, key secret and webhook secret before enabling Razorpay."});
 var previous=JsonSerializer.Deserialize<GatewayConfig>(old)!;
 if(await db.GatewayAttempts.AnyAsync(a=>a.Status!="captured")&&(previous.Credentials("test")!=c.Credentials("test")||previous.Credentials("live")!=c.Credentials("live")))return Results.Conflict(new{error="Reconcile pending payment attempts before rotating credentials."});
 var row=await db.GatewayConfigurations.FindAsync(1);if(row==null){row=new();db.GatewayConfigurations.Add(row);}row.ProtectedJson=protector.Protect(JsonSerializer.Serialize(c));await Audit(actor.FindFirstValue(ClaimTypes.NameIdentifier)!,"payment_configuration_updated");return Results.Ok(Masked(c));
 }
 async Task<JsonElement> Provider(GatewayCredentials c,string path,HttpMethod? method=null,object? body=null){using var request=new HttpRequestMessage(method??HttpMethod.Get,"https://api.razorpay.com/v1"+path);request.Headers.Authorization=new AuthenticationHeaderValue("Basic",Convert.ToBase64String(Encoding.UTF8.GetBytes(c.KeyId+":"+c.KeySecret)));if(body!=null)request.Content=JsonContent.Create(body);using var response=await clients.CreateClient("Razorpay").SendAsync(request);if(!response.IsSuccessStatusCode)throw new InvalidOperationException("Razorpay could not complete the request. Check credentials and provider dashboard.");return await response.Content.ReadFromJsonAsync<JsonElement>();}
 public async Task<IResult> TestConnection(ClaimsPrincipal actor){try{var c=(await Read()).Credentials();if(c.KeyId.Length==0||c.KeySecret.Length==0)return Results.BadRequest(new{error="Save credentials first."});await Provider(c,"/orders?count=1");await Audit(actor.FindFirstValue(ClaimTypes.NameIdentifier)!,"payment_connection_checked");return Results.Ok(new{message="Credentials accepted by Razorpay. No payment was created."});}catch(HttpRequestException){return Results.BadRequest(new{error="Unable to contact Razorpay."});}catch(InvalidOperationException e){return Results.BadRequest(new{error=e.Message});}}
 AttemptData Decode(GatewayAttempt a)=>JsonSerializer.Deserialize<AttemptData>(protector.Unprotect(a.ProtectedJson))!;
 void Encode(GatewayAttempt a,AttemptData data)=>a.ProtectedJson=protector.Protect(JsonSerializer.Serialize(data));
 public async Task<IResult> Create(CreatePaymentInput input,ClaimsPrincipal user){
 if(!IsEnabled(await Read()))return Results.Json(new{error="Razorpay is disabled or not configured."},statusCode:503);var uid=Guid.Parse(user.FindFirstValue(ClaimTypes.NameIdentifier)!);var o=await db.Orders.FindAsync(input.OrderId);if(o==null||o.CustomerId!=uid)return Results.NotFound();if(o.PaymentMode!="razorpay"||o.PaymentStatus=="Paid"||o.Status=="Cancelled")return Results.Conflict(new{error="Order is not payable."});var c=await Read();if(!IsEnabled(c)||o.GatewayMode!=c.Mode)return Results.Conflict(new{error="Payment configuration changed or is disabled. Contact support."});
 var a=await db.GatewayAttempts.FindAsync(o.Id);if(a!=null&&a.ProviderOrderId==null)return Results.Conflict(new{error="Payment creation is unresolved. Reconcile in Razorpay before retrying."});
 if(a==null){a=new(){OrderId=o.Id};var data=new AttemptData(o.Id,null,checked((long)(o.Total*100)),o.GatewayMode,c.Credentials());Encode(a,data);db.GatewayAttempts.Add(a);try{await db.SaveChangesAsync();}catch(DbUpdateException){return Results.Conflict(new{error="Another payment creation request is in progress. Retry shortly."});}
 try{var remote=await Provider(data.Credentials,"/orders",HttpMethod.Post,new{amount=data.Amount,currency="INR",receipt=o.Id.ToString()});var id=remote.GetProperty("id").GetString()!;if(!System.Text.RegularExpressions.Regex.IsMatch(id,@"^order_[A-Za-z0-9]+$")||remote.GetProperty("amount").GetInt64()!=data.Amount||remote.GetProperty("currency").GetString()!="INR")throw new InvalidOperationException("Unexpected gateway response.");a.ProviderOrderId=id;a.Status="created";Encode(a,data with {ProviderOrderId=id});await db.SaveChangesAsync();}catch(Exception e) when(e is HttpRequestException or InvalidOperationException or TaskCanceledException or JsonException){return Results.Json(new{error="Razorpay order creation did not complete. Contact support to reconcile before retrying."},statusCode:502);}}
 var result=Decode(a);return Results.Ok(new{keyId=result.Credentials.KeyId,providerOrderId=result.ProviderOrderId,amount=result.Amount,currency="INR",mode=result.Mode});
 }
 public static bool Signature(string text,string secret,string? signature)=>SignatureBytes(Encoding.UTF8.GetBytes(text),secret,signature);
 public static bool SignatureBytes(byte[] bytes,string secret,string? signature){if(signature==null||!System.Text.RegularExpressions.Regex.IsMatch(signature,@"^[a-fA-F0-9]{64}$"))return false;return CryptographicOperations.FixedTimeEquals(HMACSHA256.HashData(Encoding.UTF8.GetBytes(secret),bytes),Convert.FromHexString(signature));}
 async Task Captured(AttemptData a,string paymentId){if(!System.Text.RegularExpressions.Regex.IsMatch(paymentId,@"^pay_[A-Za-z0-9]+$"))throw new InvalidOperationException("Invalid payment reference.");var payment=await Provider(a.Credentials,"/payments/"+paymentId);if(payment.GetProperty("order_id").GetString()!=a.ProviderOrderId||payment.GetProperty("amount").GetInt64()!=a.Amount||payment.GetProperty("currency").GetString()!="INR")throw new InvalidOperationException("Payment does not match this order or amount.");if(payment.GetProperty("status").GetString()!="captured")throw new InvalidOperationException("Payment is not captured. Check again after Razorpay confirms capture.");}
 async Task<IResult> Mark(GatewayAttempt attempt,string paymentId,string? eventId=null){await using var tx=await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable);if(eventId!=null&&await db.GatewayEvents.AnyAsync(x=>x.Id==eventId))return Results.Ok(new{duplicate=true});var o=await db.Orders.FindAsync(attempt.OrderId);if(o==null)return Results.NotFound();await db.Entry(o).ReloadAsync();if(o.PaymentStatus is "Paid" or "PaidNeedsReview"){if(o.ProviderPaymentId.Length>0&&o.ProviderPaymentId!=paymentId)return Results.Conflict(new{error="Additional payment needs review."});}else{o.PaymentStatus=o.Status=="Cancelled"?"PaidNeedsReview":"Paid";if(o.Status!="Cancelled")o.Status="Confirmed";o.ProviderPaymentId=paymentId;}attempt.Status="captured";Encode(attempt,Decode(attempt) with{PaymentId=paymentId});if(eventId!=null)db.GatewayEvents.Add(new(){Id=eventId});await db.SaveChangesAsync();await tx.CommitAsync();return Results.Ok(o);}
 public async Task<IResult> Verify(VerifyPaymentInput i,ClaimsPrincipal user){var uid=Guid.Parse(user.FindFirstValue(ClaimTypes.NameIdentifier)!);var o=await db.Orders.FindAsync(i.OrderId);var a=await db.GatewayAttempts.FindAsync(i.OrderId);if(o==null||o.CustomerId!=uid||a?.ProviderOrderId==null)return Results.NotFound();var data=Decode(a);if(i.Razorpay_order_id!=data.ProviderOrderId||!Signature(data.ProviderOrderId+"|"+i.Razorpay_payment_id,data.Credentials.KeySecret,i.Razorpay_signature))return Results.BadRequest(new{error="Invalid payment signature."});try{await Captured(data,i.Razorpay_payment_id);return await Mark(a,i.Razorpay_payment_id);}catch(Exception e) when(e is HttpRequestException or InvalidOperationException or TaskCanceledException){return Results.Conflict(new{error=e is InvalidOperationException?e.Message:"Unable to confirm capture with Razorpay."});}}
 public async Task<IResult> Webhook(HttpRequest request){if(request.ContentLength>65536)return Results.BadRequest();using var stream=new MemoryStream();var buffer=new byte[8192];int count;while((count=await request.Body.ReadAsync(buffer))>0){if(stream.Length+count>65536)return Results.BadRequest();await stream.WriteAsync(buffer.AsMemory(0,count));}var raw=stream.ToArray();var c=await Read();var modes=new[]{"test","live"}.Where(m=>c.Credentials(m).WebhookSecret.Length>0&&SignatureBytes(raw,c.Credentials(m).WebhookSecret,request.Headers["X-Razorpay-Signature"])).ToArray();if(modes.Length==0)return Results.BadRequest(new{error="Invalid webhook signature."});var eventId=request.Headers["X-Razorpay-Event-Id"].ToString();if(eventId.Length is <1 or >200)return Results.BadRequest();if(await db.GatewayEvents.AnyAsync(x=>x.Id==eventId))return Results.Ok(new{duplicate=true});using var json=JsonDocument.Parse(raw);var body=json.RootElement;if(body.GetProperty("event").GetString()!="payment.captured")return Results.Ok(new{ignored=true});var p=body.GetProperty("payload").GetProperty("payment").GetProperty("entity");var id=p.GetProperty("order_id").GetString();var a=await db.GatewayAttempts.FirstOrDefaultAsync(x=>x.ProviderOrderId==id);if(a==null||!modes.Contains(Decode(a).Mode))return Results.BadRequest(new{error="Unknown payment order or environment."});var paymentId=p.GetProperty("id").GetString()!;try{await Captured(Decode(a),paymentId);return await Mark(a,paymentId,eventId);}catch(Exception e) when(e is HttpRequestException or InvalidOperationException or TaskCanceledException){return Results.Conflict(new{error="Unable to verify captured payment."});}}
}
public static class PaymentRoutes {
 public static void MapZoubaPayments(this WebApplication app){
 app.MapGet("/api/payments/options",async(PaymentService s)=>s.Options(await s.Read()));
 var admin=app.MapGroup("/api/admin/payments").RequireAuthorization(p=>p.RequireRole("Admin"));
 admin.MapGet("",(PaymentService s)=>s.AdminGet());admin.MapPut("",(JsonElement i,PaymentService s,ClaimsPrincipal user)=>s.AdminSave(i,user));
 admin.MapPost("/test-connection",(PaymentService s,ClaimsPrincipal user)=>s.TestConnection(user));
 admin.MapGet("/audit",async(StoreDb db)=>await db.GatewayAudits.AsNoTracking().OrderByDescending(x=>x.CreatedAt).Take(50).Select(x=>new{x.Actor,x.Event,x.CreatedAt}).ToListAsync());
 app.MapPost("/api/payments/create",(CreatePaymentInput i,PaymentService s,ClaimsPrincipal user)=>s.Create(i,user)).RequireAuthorization().RequireRateLimiting("auth");
 app.MapPost("/api/payments/verify",(VerifyPaymentInput i,PaymentService s,ClaimsPrincipal user)=>s.Verify(i,user)).RequireAuthorization().RequireRateLimiting("auth");
 app.MapPost("/api/payments/webhook",(HttpRequest request,PaymentService s)=>s.Webhook(request));
 }
}
