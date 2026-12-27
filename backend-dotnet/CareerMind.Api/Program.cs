using System.Security.Claims;
using System.Text.Json;
using CareerMind.Api.Data;
using CareerMind.Api.Interfaces;
using CareerMind.Api.Middleware;
using CareerMind.Api.Repositories;
using CareerMind.Api.Services;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using Microsoft.OpenApi;

var builder = WebApplication.CreateBuilder(args);

// Support cloud hosting platforms (Render, Railway, Fly, containers) that inject PORT
var envPort = Environment.GetEnvironmentVariable("PORT");
if (!string.IsNullOrWhiteSpace(envPort) &&
    string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable("ASPNETCORE_URLS")) &&
    int.TryParse(envPort, out var parsedPort) &&
    parsedPort is > 0 and <= 65535)
{
    builder.WebHost.UseUrls($"http://0.0.0.0:{parsedPort}");
}

// ---------------------------------------------------------------------------
// 1. Controllers & Global snake_case JSON compatibility (matches FastAPI/React)
// ---------------------------------------------------------------------------
builder.Services
    .AddControllers()
    .AddJsonOptions(options =>
    {
        options.JsonSerializerOptions.PropertyNamingPolicy = JsonNamingPolicy.SnakeCaseLower;
        options.JsonSerializerOptions.DictionaryKeyPolicy = JsonNamingPolicy.SnakeCaseLower;
    })
    .ConfigureApiBehaviorOptions(options =>
    {
        // Return FastAPI/React-compatible { detail, error } on automatic model validation errors
        options.InvalidModelStateResponseFactory = context =>
        {
            var errors = context.ModelState
                .Where(kv => kv.Value?.Errors.Count > 0)
                .ToDictionary(
                    kv => kv.Key,
                    kv => kv.Value!.Errors
                        .Select(e => string.IsNullOrWhiteSpace(e.ErrorMessage) ? "Invalid value." : e.ErrorMessage)
                        .ToArray());

            var firstMessage = errors.Values.SelectMany(v => v).FirstOrDefault()
                ?? "One or more validation errors occurred.";

            return new BadRequestObjectResult(new
            {
                detail = firstMessage,
                error = new
                {
                    code = "VALIDATION_ERROR",
                    message = firstMessage,
                    errors
                }
            });
        };
    });

builder.Services.ConfigureHttpJsonOptions(options =>
{
    options.SerializerOptions.PropertyNamingPolicy = JsonNamingPolicy.SnakeCaseLower;
    options.SerializerOptions.DictionaryKeyPolicy = JsonNamingPolicy.SnakeCaseLower;
});

builder.Services.AddOpenApi("v1", options =>
{
    options.AddDocumentTransformer((document, _, _) =>
    {
        document.Info.Title = "CareerMind API";
        document.Info.Version = "v1";
        document.Info.Description = "CareerMind – AI Career Agent ASP.NET Core 10 Web API";

        document.Components ??= new OpenApiComponents();
        document.Components.SecuritySchemes ??= new Dictionary<string, IOpenApiSecurityScheme>();
        document.Components.SecuritySchemes["Bearer"] = new OpenApiSecurityScheme
        {
            Type = SecuritySchemeType.Http,
            Scheme = "bearer",
            BearerFormat = "JWT",
            In = ParameterLocation.Header,
            Description = "Paste your Supabase Auth JWT access_token obtained after signing in (Swagger adds the 'Bearer ' prefix automatically)."
        };

        document.Security ??= [];
        document.Security.Add(new OpenApiSecurityRequirement
        {
            [new OpenApiSecuritySchemeReference("Bearer", document)] = []
        });

        return Task.CompletedTask;
    });
});
builder.Services.AddHttpContextAccessor();

// ---------------------------------------------------------------------------
// 2. Explicit CORS origins (never wildcard '*' with AllowCredentials)
// ---------------------------------------------------------------------------
const string CorsPolicyName = "CareerMindFrontend";
var configuredOrigins = builder.Configuration
    .GetSection("Cors:AllowedOrigins")
    .Get<string[]>() ?? [];

var envAllowedOrigins = (builder.Configuration["ALLOWED_ORIGINS"] ?? string.Empty)
    .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);

var allowedOrigins = configuredOrigins
    .Concat(envAllowedOrigins)
    .Select(origin => origin.Trim().TrimEnd('/'))
    .Where(origin => !string.IsNullOrWhiteSpace(origin) && origin != "*")
    .Distinct(StringComparer.OrdinalIgnoreCase)
    .ToArray();

builder.Services.AddCors(options =>
{
    options.AddPolicy(CorsPolicyName, policy =>
    {
        if (allowedOrigins.Length > 0)
        {
            policy.WithOrigins(allowedOrigins)
                .AllowAnyHeader()
                .AllowAnyMethod()
                .WithExposedHeaders("Content-Disposition")
                .AllowCredentials();
        }
    });
});

// ---------------------------------------------------------------------------
// 3. Existing Supabase PostgreSQL via EF Core 10 + Npgsql (User Secrets / Env)
// ---------------------------------------------------------------------------
var resolvedDbConnection = SupabaseConnectionStringResolver.Resolve(builder.Configuration);
builder.Services.AddSingleton(resolvedDbConnection);

builder.Services.AddDbContext<CareerMindDbContext>(options =>
{
    if (!resolvedDbConnection.IsValid || string.IsNullOrWhiteSpace(resolvedDbConnection.NormalizedConnectionString))
    {
        options.UseNpgsql();
    }
    else
    {
        options.UseNpgsql(
            resolvedDbConnection.NormalizedConnectionString,
            npgsqlOptions =>
            {
                npgsqlOptions.CommandTimeout(30);
                npgsqlOptions.EnableRetryOnFailure(
                    maxRetryCount: 3,
                    maxRetryDelay: TimeSpan.FromSeconds(5),
                    errorCodesToAdd: null);
            });
    }
});

// ---------------------------------------------------------------------------
// 4. Supabase Auth JWT Bearer Validation (OIDC / JWKS, ES256 / RS256)
// ---------------------------------------------------------------------------
var supabaseAuthOptions = builder.Configuration
    .GetSection(SupabaseAuthOptions.SectionName)
    .Get<SupabaseAuthOptions>() ?? new SupabaseAuthOptions();

var authIssuer = supabaseAuthOptions.AuthIssuer.Trim().TrimEnd('/');
var validAlgorithms = supabaseAuthOptions.ValidAlgorithms.Length > 0
    ? supabaseAuthOptions.ValidAlgorithms
    : [SecurityAlgorithms.EcdsaSha256, SecurityAlgorithms.RsaSha256];

builder.Services
    .AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        if (!string.IsNullOrWhiteSpace(authIssuer))
        {
            options.Authority = authIssuer;
        }

        options.RequireHttpsMetadata = !builder.Environment.IsDevelopment();
        options.MapInboundClaims = false;

        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidIssuer = authIssuer,
            ValidateAudience = true,
            ValidAudience = supabaseAuthOptions.Audience,
            ValidateLifetime = true,
            RequireExpirationTime = true,
            ClockSkew = TimeSpan.FromSeconds(30),
            ValidateIssuerSigningKey = true,
            RequireSignedTokens = true,
            ValidAlgorithms = validAlgorithms,
            NameClaimType = "sub",
            RoleClaimType = ClaimTypes.Role
        };

        options.Events = new JwtBearerEvents
        {
            OnTokenValidated = context =>
            {
                // Strip any untrusted role claims present in the JWT payload before
                // SupabaseRoleClaimsTransformation resolves the verified role from user_roles.
                if (context.Principal?.Identity is ClaimsIdentity identity)
                {
                    var jwtRoleClaims = identity.FindAll(c =>
                        c.Type == ClaimTypes.Role ||
                        string.Equals(c.Type, "role", StringComparison.OrdinalIgnoreCase)).ToList();

                    foreach (var claim in jwtRoleClaims)
                    {
                        identity.RemoveClaim(claim);
                    }
                }

                return Task.CompletedTask;
            },
            OnChallenge = async context =>
            {
                context.HandleResponse();

                if (context.Response.HasStarted)
                {
                    return;
                }

                var isExpired = context.AuthenticateFailure is SecurityTokenExpiredException;
                var detail = isExpired
                    ? "Supabase access token has expired. Please sign in again."
                    : "Authentication required. Missing or invalid Bearer access token.";

                context.Response.StatusCode = StatusCodes.Status401Unauthorized;
                context.Response.Headers.WWWAuthenticate = "Bearer";
                context.Response.ContentType = "application/json; charset=utf-8";

                var payload = JsonSerializer.Serialize(new
                {
                    detail,
                    error = new
                    {
                        code = isExpired ? "TOKEN_EXPIRED" : "UNAUTHORIZED",
                        message = detail
                    }
                });

                await context.Response.WriteAsync(payload);
            },
            OnForbidden = async context =>
            {
                if (context.Response.HasStarted)
                {
                    return;
                }

                const string detail = "You do not have permission to access this resource.";
                context.Response.StatusCode = StatusCodes.Status403Forbidden;
                context.Response.ContentType = "application/json; charset=utf-8";

                var payload = JsonSerializer.Serialize(new
                {
                    detail,
                    error = new
                    {
                        code = "FORBIDDEN",
                        message = detail
                    }
                });

                await context.Response.WriteAsync(payload);
            }
        };
    });

// ---------------------------------------------------------------------------
// 5. Role Resolution (public.user_roles) & Authorization Policies
// ---------------------------------------------------------------------------
builder.Services.AddScoped<IUserRoleResolver, DatabaseUserRoleResolver>();
builder.Services.AddScoped<IClaimsTransformation, SupabaseRoleClaimsTransformation>();
builder.Services.AddScoped<ICurrentUserService, CurrentUserService>();

// Phase 2 repositories & services (Profiles, Skills, Career Goals, Roadmap Tasks, Applications)
builder.Services.AddScoped<IProfileRepository, ProfileRepository>();
builder.Services.AddScoped<IProfileService, ProfileService>();
builder.Services.AddScoped<ISkillRepository, SkillRepository>();
builder.Services.AddScoped<ISkillService, SkillService>();
builder.Services.AddScoped<ICareerGoalRepository, CareerGoalRepository>();
builder.Services.AddScoped<ICareerGoalService, CareerGoalService>();
builder.Services.AddScoped<IApplicationRepository, ApplicationRepository>();
builder.Services.AddScoped<IApplicationService, ApplicationService>();

// Phase 3 repositories, services & Youth4work typed HttpClient
builder.Services.Configure<Youth4WorkOptions>(builder.Configuration.GetSection(Youth4WorkOptions.SectionName));
builder.Services.AddHttpClient<IYouth4WorkClient, Youth4WorkClient>((sp, client) =>
{
    var opts = sp.GetRequiredService<Microsoft.Extensions.Options.IOptions<Youth4WorkOptions>>().Value;
    client.Timeout = TimeSpan.FromSeconds(Math.Clamp(opts.TimeoutSeconds, 3, 60));
});
builder.Services.AddScoped<IAchievementRepository, AchievementRepository>();
builder.Services.AddScoped<IAchievementService, AchievementService>();
builder.Services.AddScoped<INotificationRepository, NotificationRepository>();
builder.Services.AddScoped<INotificationService, NotificationService>();
builder.Services.AddScoped<ICareerService, CareerService>();
builder.Services.AddScoped<IOpportunityRepository, OpportunityRepository>();
builder.Services.AddScoped<IOpportunityService, OpportunityService>();

// Phase 4 repositories & services (Student & Admin Placements)
builder.Services.AddScoped<IPlacementRepository, PlacementRepository>();
builder.Services.AddScoped<IStudentPlacementService, StudentPlacementService>();
builder.Services.AddScoped<IAdminPlacementService, AdminPlacementService>();

// Phase 5 repositories & services (Student & Admin Training Events + CSV Export)
builder.Services.AddScoped<ITrainingEventRepository, TrainingEventRepository>();
builder.Services.AddScoped<ITrainingEventService, TrainingEventService>();

// Phase 6 repositories, PDF processor, Supabase Storage, Gemini AI, and Async Job Worker
builder.Services.Configure<SupabaseStorageOptions>(builder.Configuration.GetSection(SupabaseStorageOptions.SectionName));
builder.Services.AddHttpClient<ISupabaseStorageService, SupabaseStorageService>((sp, client) =>
{
    var opts = sp.GetRequiredService<Microsoft.Extensions.Options.IOptions<SupabaseStorageOptions>>().Value;
    client.Timeout = TimeSpan.FromSeconds(Math.Clamp(opts.TimeoutSeconds, 5, 60));
});

builder.Services.Configure<GeminiOptions>(builder.Configuration.GetSection(GeminiOptions.SectionName));
builder.Services.AddSingleton<IPdfResumeProcessor, PdfResumeProcessor>();
builder.Services.AddHttpClient<IGeminiResumeClient, GeminiResumeClient>((sp, client) =>
{
    var opts = sp.GetRequiredService<Microsoft.Extensions.Options.IOptions<GeminiOptions>>().Value;
    client.Timeout = TimeSpan.FromMilliseconds(Math.Clamp(opts.RequestTimeoutMs, 5000, 180000) + 5000);
});

builder.Services.AddSingleton<ResumeAnalysisJobManager>();
builder.Services.AddSingleton<IResumeAnalysisJobManager>(sp => sp.GetRequiredService<ResumeAnalysisJobManager>());
builder.Services.AddHostedService<ResumeAnalysisBackgroundService>();

builder.Services.AddScoped<IResumeRepository, ResumeRepository>();
builder.Services.AddScoped<IResumeService, ResumeService>();

// Phase 7 repositories & services (Mock Interviews + SSE/NDJSON, Admin Overview, Directory & Resume PDF Preview)
builder.Services.AddHttpClient<IGeminiInterviewClient, GeminiInterviewClient>((sp, client) =>
{
    var opts = sp.GetRequiredService<Microsoft.Extensions.Options.IOptions<GeminiOptions>>().Value;
    client.Timeout = TimeSpan.FromMilliseconds(Math.Clamp(opts.RequestTimeoutMs, 5000, 180000) + 5000);
});
builder.Services.AddScoped<IInterviewRepository, InterviewRepository>();
builder.Services.AddScoped<IInterviewService, InterviewService>();
builder.Services.AddScoped<IAdminRepository, AdminRepository>();
builder.Services.AddScoped<IAdminService, AdminService>();

builder.Services.AddAuthorization(options =>
{
        options.AddPolicy(AuthPolicies.Student, policy =>
        policy.RequireAuthenticatedUser().RequireRole(AuthPolicies.StudentRole));

        options.AddPolicy(AuthPolicies.Admin, policy =>
        policy.RequireAuthenticatedUser().RequireRole(AuthPolicies.AdminRole));

        options.AddPolicy(AuthPolicies.StudentOrAdmin, policy =>
        policy.RequireAuthenticatedUser().RequireRole(AuthPolicies.StudentRole, AuthPolicies.AdminRole));
});

var app = builder.Build();

// ---------------------------------------------------------------------------
// 6. HTTP Request Pipeline (middleware order matters)
// ---------------------------------------------------------------------------
app.UseForwardedHeaders(new ForwardedHeadersOptions
{
    ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto
});

app.UseMiddleware<GlobalExceptionMiddleware>();

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
    app.UseSwaggerUI(options =>
    {
        options.SwaggerEndpoint("/openapi/v1.json", "CareerMind API v1");
        options.RoutePrefix = "swagger";
        options.DocumentTitle = "CareerMind API – Swagger UI";
        options.EnablePersistAuthorization();
    });
}

app.UseCors(CorsPolicyName);

if (!string.IsNullOrWhiteSpace(builder.Configuration["ASPNETCORE_HTTPS_PORT"]) ||
    !string.IsNullOrWhiteSpace(builder.Configuration["HTTPS_PORTS"]))
{
    app.UseHttpsRedirection();
}

app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();


app.Run();

// Exposed for WebApplicationFactory<Program> in CareerMind.Api.Tests.

