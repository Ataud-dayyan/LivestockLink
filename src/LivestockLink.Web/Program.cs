using System.Net;
using System.Text;
using System.Text.Json.Serialization;
using System.Threading.RateLimiting;
using LivestockLink.Core.Interfaces;
using LivestockLink.Infrastructure.Data;
using LivestockLink.Infrastructure.Services;
using LivestockLink.Web.Middleware;
using LivestockLink.Web.Services;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using Microsoft.OpenApi.Models;

// Enable legacy timestamp behavior for Npgsql to seamlessly handle DateTime without UTC kind errors
AppContext.SetSwitch("Npgsql.EnableLegacyTimestampBehavior", true);

var builder = WebApplication.CreateBuilder(args);

// Insert optional appsettings.Local.json after appsettings.{Environment}.json so
// User Secrets (Development), Environment Variables, and Command-Line args take precedence.
var localConfigIndex = builder.Configuration.Sources
    .Select((source, index) => new { source, index })
    .LastOrDefault(x => x.source is Microsoft.Extensions.Configuration.Json.JsonConfigurationSource jsonSource
        && jsonSource.Path != null
        && jsonSource.Path.StartsWith("appsettings", StringComparison.OrdinalIgnoreCase))?.index ?? -1;

var localJsonSource = new Microsoft.Extensions.Configuration.Json.JsonConfigurationSource
{
    FileProvider = builder.Environment.ContentRootFileProvider,
    Path = "appsettings.Local.json",
    Optional = true,
    ReloadOnChange = true
};

if (localConfigIndex >= 0)
{
    builder.Configuration.Sources.Insert(localConfigIndex + 1, localJsonSource);
}
else
{
    builder.Configuration.Sources.Add(localJsonSource);
}

// Suppress 'Server: Kestrel' response header to prevent server version disclosure
// (ZAP: "Timestamp Disclosure" / server fingerprinting mitigation)
builder.WebHost.ConfigureKestrel(options => options.AddServerHeader = false);

// 1. Controller configuration with String Enum Converter
builder.Services.AddControllers()
    .AddJsonOptions(options =>
    {
        options.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter());
        options.JsonSerializerOptions.DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull;
    });

// 2. Database Context with PostgreSQL (Npgsql)
var connectionString = builder.Configuration.GetConnectionString("DefaultConnection");
if (string.IsNullOrWhiteSpace(connectionString))
{
    throw new InvalidOperationException("Database connection string 'ConnectionStrings:DefaultConnection' is not configured. Provide it via environment variables, user secrets, or appsettings.Local.json.");
}

builder.Services.AddDbContext<ApplicationDbContext>(options =>
    options.UseNpgsql(connectionString, b => b.MigrationsAssembly("LivestockLink.Infrastructure")));

// 3. Application Services Registration
builder.Services.AddScoped<IAuthService, AuthService>();
builder.Services.AddScoped<IProductService, ProductService>();
builder.Services.AddScoped<IOrderService, OrderService>();
builder.Services.AddScoped<ICommissionService, CommissionService>();
builder.Services.AddScoped<IDisputeService, DisputeService>();
builder.Services.AddScoped<IAdminService, AdminService>();
builder.Services.AddScoped<IAuditService, AuditService>();
builder.Services.AddScoped<INotificationService, NotificationService>();
builder.Services.AddHostedService<NotificationCleanupService>();

// 4. JWT Authentication
var jwtKey = builder.Configuration["Jwt:Key"];
if (string.IsNullOrWhiteSpace(jwtKey) || jwtKey.Length < 32)
{
    throw new InvalidOperationException("JWT signing key 'Jwt:Key' is not configured or is shorter than 32 characters. Provide it via environment variables, user secrets, or appsettings.Local.json.");
}
var jwtIssuer = builder.Configuration["Jwt:Issuer"] ?? "LivestockLink";
var jwtAudience = builder.Configuration["Jwt:Audience"] ?? "LivestockLinkUsers";

builder.Services.AddAuthentication(options =>
{
    options.DefaultAuthenticateScheme = JwtBearerDefaults.AuthenticationScheme;
    options.DefaultChallengeScheme = JwtBearerDefaults.AuthenticationScheme;
})
.AddJwtBearer(options =>
{
    options.RequireHttpsMetadata = !builder.Environment.IsDevelopment();
    options.SaveToken = true;
    options.TokenValidationParameters = new TokenValidationParameters
    {
        ValidateIssuerSigningKey = true,
        IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtKey)),
        ValidateIssuer = true,
        ValidIssuer = jwtIssuer,
        ValidateAudience = true,
        ValidAudience = jwtAudience,
        ClockSkew = TimeSpan.Zero
    };
});

builder.Services.AddAuthorization();

// 4b. Forwarded Headers for Trusted Reverse Proxies Only
// By default, ASP.NET Core only trusts loopback proxies (127.0.0.1 / ::1).
// Never clear KnownProxies/KnownNetworks in production; instead configure
// ForwardedHeaders:KnownProxies (IPs) and ForwardedHeaders:KnownNetworks (CIDR)
// for your deployment reverse proxy so untrusted clients cannot spoof X-Forwarded-For
// to bypass IP-based rate limiting.
builder.Services.Configure<ForwardedHeadersOptions>(options =>
{
    options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
    options.ForwardLimit = builder.Configuration.GetValue<int?>("ForwardedHeaders:ForwardLimit") ?? 1;

    var knownProxies = builder.Configuration.GetSection("ForwardedHeaders:KnownProxies").Get<string[]>() ?? Array.Empty<string>();
    foreach (var proxyIp in knownProxies)
    {
        if (IPAddress.TryParse(proxyIp?.Trim(), out var ip))
        {
            options.KnownProxies.Add(ip);
        }
    }

    var knownNetworks = builder.Configuration.GetSection("ForwardedHeaders:KnownNetworks").Get<string[]>() ?? Array.Empty<string>();
    foreach (var cidr in knownNetworks)
    {
        if (string.IsNullOrWhiteSpace(cidr)) continue;
        var parts = cidr.Trim().Split('/', StringSplitOptions.RemoveEmptyEntries);
        if (parts.Length == 2
            && IPAddress.TryParse(parts[0], out var prefix)
            && int.TryParse(parts[1], out var prefixLength))
        {
            options.KnownNetworks.Add(new Microsoft.AspNetCore.HttpOverrides.IPNetwork(prefix, prefixLength));
        }
    }
});

// 4c. Rate Limiting for Authentication Endpoints
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.AddPolicy("auth", httpContext =>
        RateLimitPartition.GetFixedWindowLimiter(
            partitionKey: httpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown",
            factory: _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = 10,
                Window = TimeSpan.FromMinutes(1),
                QueueLimit = 0,
                AutoReplenishment = true
            }));
});

// 5. Swagger / OpenAPI Documentation with JWT Bearer Support
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(c =>
{
    c.SwaggerDoc("v1", new OpenApiInfo
    {
        Title = "LivestockLink Nigeria API",
        Version = "v1",
        Description = "B2B Livestock Supply Brokerage Platform connecting Nigerian restaurants with verified livestock, poultry, and fish suppliers.",
        Contact = new OpenApiContact
        {
            Name = "LivestockLink Nigeria Support",
            Email = "support@livestocklink.ng"
        }
    });

    c.AddSecurityDefinition("Bearer", new OpenApiSecurityScheme
    {
        Description = "JWT Authorization header using the Bearer scheme. Example: \"Authorization: Bearer {token}\"",
        Name = "Authorization",
        In = ParameterLocation.Header,
        Type = SecuritySchemeType.ApiKey,
        Scheme = "Bearer"
    });

    c.AddSecurityRequirement(new OpenApiSecurityRequirement
    {
        {
            new OpenApiSecurityScheme
            {
                Reference = new OpenApiReference
                {
                    Type = ReferenceType.SecurityScheme,
                    Id = "Bearer"
                }
            },
            Array.Empty<string>()
        }
    });
});

var app = builder.Build();

// 5b. Forwarded Headers must run before rate limiting, authentication, and routing
// so RemoteIpAddress and Request.Scheme reflect the trusted proxy's client IP/proto.
app.UseForwardedHeaders();

// 6. Global Exception Handling Middleware
app.UseMiddleware<ExceptionHandlingMiddleware>();

// 7. Custom Security Headers Middleware (OWASP ZAP Compliance)
app.Use(async (context, next) =>
{
    // Fix: "Missing Anti-clickjacking Header"
    context.Response.Headers["X-Frame-Options"] = "DENY";

    // Fix: Missing "X-Content-Type-Options: nosniff"
    context.Response.Headers["X-Content-Type-Options"] = "nosniff";

    // Fix: Missing Content-Security-Policy (CSP)
    // Note: 'unsafe-inline' for script-src is required because index.html contains inline
    // <script> blocks and app.js uses innerHTML with inline event handlers (onclick, onerror).
    // A nonce-based strict CSP would require a full frontend refactor; this is MVP-appropriate.
    // Google Fonts CDN has been eliminated — font-src is now 'self' only (fonts self-hosted).
    context.Response.Headers["Content-Security-Policy"] = 
        "default-src 'self'; " +
        "script-src 'self' 'unsafe-inline'; " +
        "style-src 'self' 'unsafe-inline'; " +
        "font-src 'self'; " +
        "img-src 'self' data: https://images.unsplash.com; " +
        "connect-src 'self'; " +
        "frame-ancestors 'none'; " +
        "object-src 'none'; " +
        "base-uri 'self';";

    // Additional hardening headers
    context.Response.Headers["Referrer-Policy"] = "strict-origin-when-cross-origin";
    context.Response.Headers["Permissions-Policy"] = "geolocation=(), camera=(), microphone=()";

    // Remove server-identifying headers that leak implementation details
    context.Response.Headers.Remove("X-Powered-By");

    await next();
});

// 8. Swagger Documentation UI
 app.UseSwagger();
app.UseSwaggerUI(c =>
{
    c.SwaggerEndpoint("/swagger/v1/swagger.json", "LivestockLink API v1");
    c.RoutePrefix = "swagger";
});

// 9. Serve Frontend Static Files from wwwroot
app.UseDefaultFiles();
app.UseStaticFiles();

app.UseRouting();

app.UseRateLimiter();

// 10. Authentication & Authorization
app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();

// Fallback to index.html for SPA routes if file not found
app.MapFallbackToFile("index.html");

// 11. Automatic Database Initialization & Seeding on Startup
using (var scope = app.Services.CreateScope())
{
    var services = scope.ServiceProvider;
    var logger = services.GetRequiredService<ILogger<Program>>();
    try
    {
        var context = services.GetRequiredService<ApplicationDbContext>();
        logger.LogInformation("Applying migrations and initializing PostgreSQL database...");
        await DbInitializer.InitializeAsync(context);
        logger.LogInformation("Database initialization and demo seeding completed successfully.");
    }
    catch (Exception ex)
    {
        logger.LogCritical(ex, "Database migration or initialization failed. Application startup cannot continue.");
        throw;
    }
}

app.Run();
