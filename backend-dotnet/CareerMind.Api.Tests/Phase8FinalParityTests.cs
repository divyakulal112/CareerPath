using System.IdentityModel.Tokens.Jwt;
using System.Net;
using System.Net.Http.Headers;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using CareerMind.Api.Interfaces;
using CareerMind.Api.Services;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.IdentityModel.Tokens;

namespace CareerMind.Api.Tests;

public sealed class Phase8FinalParityTests : IDisposable
{
    private const string TestIssuer = "https://test-project.supabase.co/auth/v1";
    private const string TestAudience = "authenticated";

    private readonly ECDsa _ecdsa = ECDsa.Create(ECCurve.NamedCurves.nistP256);
    private readonly Guid _studentUserId = Guid.NewGuid();
    private readonly WebApplicationFactory<Program> _factory;

    public Phase8FinalParityTests()
    {
        var signingKey = new ECDsaSecurityKey(_ecdsa) { KeyId = "phase8-test-kid" };
        var roleMap = new Dictionary<Guid, string?>
        {
            [_studentUserId] = AuthPolicies.StudentRole
        };

        _factory = new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
        {
            builder.ConfigureServices(services =>
            {
                services.PostConfigure<JwtBearerOptions>(JwtBearerDefaults.AuthenticationScheme, options =>
                {
                    options.Authority = null;
                    options.ConfigurationManager = null;
                    options.TokenValidationParameters = new TokenValidationParameters
                    {
                        ValidateIssuer = true,
                        ValidIssuer = TestIssuer,
                        ValidateAudience = true,
                        ValidAudience = TestAudience,
                        ValidateLifetime = true,
                        RequireExpirationTime = true,
                        ClockSkew = TimeSpan.Zero,
                        ValidateIssuerSigningKey = true,
                        RequireSignedTokens = true,
                        ValidAlgorithms = [SecurityAlgorithms.EcdsaSha256],
                        IssuerSigningKey = signingKey,
                        NameClaimType = "sub",
                        RoleClaimType = ClaimTypes.Role
                    };
                });

                services.RemoveAll<IUserRoleResolver>();
                services.AddSingleton<IUserRoleResolver>(new DictRoleResolver(roleMap));
            });
        });
    }

    public void Dispose()
    {
        _factory.Dispose();
        _ecdsa.Dispose();
    }

    private HttpClient CreateStudentClient()
    {
        var client = _factory.CreateClient();
        var key = new ECDsaSecurityKey(_ecdsa) { KeyId = "phase8-test-kid" };
        var creds = new SigningCredentials(key, SecurityAlgorithms.EcdsaSha256);
        var now = DateTime.UtcNow;
        var token = new JwtSecurityToken(
            issuer: TestIssuer,
            audience: TestAudience,
            claims: [new Claim("sub", _studentUserId.ToString()), new Claim("role", "authenticated")],
            notBefore: now.AddMinutes(-1),
            expires: now.AddMinutes(15),
            signingCredentials: creds);

        client.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", new JwtSecurityTokenHandler().WriteToken(token));
        return client;
    }

    [Fact]
    public void Router_ExposesAll90OriginalFastApiEndpoints()
    {
        // Trigger host initialization
        _ = _factory.CreateClient();

        var endpointSource = _factory.Services.GetRequiredService<EndpointDataSource>();
        var registered = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        foreach (var ep in endpointSource.Endpoints.OfType<RouteEndpoint>())
        {
            var methods = ep.Metadata.GetMetadata<HttpMethodMetadata>()?.HttpMethods ?? [];
            var normalizedPattern = NormalizeRoutePattern(ep.RoutePattern.RawText ?? "/");
            foreach (var verb in methods)
            {
                registered.Add($"{verb.ToUpperInvariant()} {normalizedPattern}");
            }
        }

        string[] expected90FastApiRoutes =
        [
            // 1. System & Public (4)
            "GET /",
            "GET /health",
            "GET /api/db-health",
            "GET /api/career",

            // 2. Profiles & Skills (11)
            "GET /api/profiles/me",
            "POST /api/profiles",
            "PATCH /api/profiles/me",
            "GET /api/profiles/{}",
            "PATCH /api/profiles/{}",
            "DELETE /api/profiles/{}",
            "GET /api/skills/me",
            "GET /api/skills/{}",
            "POST /api/skills",
            "PATCH /api/skills/{}",
            "DELETE /api/skills/{}",

            // 3. Career Goals & Roadmap Tasks (8)
            "GET /api/goals/me",
            "POST /api/goals",
            "PATCH /api/goals/{}",
            "DELETE /api/goals/{}",
            "GET /api/roadmap-tasks/me",
            "POST /api/roadmap-tasks",
            "PATCH /api/roadmap-tasks/{}",
            "DELETE /api/roadmap-tasks/{}",

            // 4. Applications, Opportunities, Achievements & Notifications (10)
            "GET /api/applications/me",
            "POST /api/applications",
            "PATCH /api/applications/{}",
            "DELETE /api/applications/{}",
            "GET /api/opportunities",
            "GET /api/achievements/me",
            "GET /api/notifications/me",
            "PATCH /api/notifications/read-all",
            "PATCH /api/notifications/{}/read",
            "DELETE /api/notifications/{}",

            // 5. Resumes & AI Analysis (12)
            "GET /api/resumes/me",
            "POST /api/resumes",
            "PATCH /api/resumes/{}",
            "DELETE /api/resumes/{}",
            "POST /api/resumes/export-pdf",
            "POST /api/resumes/analyze",
            "POST /api/resumes/analyze-async",
            "GET /api/resumes/analyze/jobs/{}",
            "POST /api/resumes/match-role",
            "GET /api/resumes/analyses/me",
            "POST /api/resumes/analyses",
            "DELETE /api/resumes/analyses/{}",

            // 6. Mock Interviews (7)
            "POST /api/interviews/sessions",
            "POST /api/interviews/sessions/stream",
            "GET /api/interviews/sessions/me",
            "GET /api/interviews/sessions/{}",
            "POST /api/interviews/sessions/{}/answers",
            "PATCH /api/interviews/sessions/{}/complete",
            "DELETE /api/interviews/sessions/{}",

            // 7. Student Placements & Training Events (9)
            "GET /api/placements/drives",
            "GET /api/placements/drives/{}",
            "POST /api/placements/drives/{}/apply",
            "GET /api/placements/applications/me",
            "GET /api/training-events",
            "GET /api/training-events/registrations/me",
            "GET /api/training-events/{}",
            "POST /api/training-events/{}/register",
            "PATCH /api/training-events/{}/cancel",

            // 8. Admin Overview, Directory & Resume PDF Preview (7)
            "GET /api/admin/overview",
            "GET /api/admin/students",
            "GET /api/admin/students/{}",
            "GET /api/admin/students/{}/resumes/{}/pdf",
            "GET /api/admin/students/{}/resumes/{}/pdf/meta",
            "GET /api/admin/students/{}/resumes/{}/pdf/pages/{}",
            "GET /api/admin/placements",

            // 9. Admin Placement Management (12)
            "GET /api/admin/placement-management/summary",
            "GET /api/admin/placement-management/companies",
            "POST /api/admin/placement-management/companies",
            "PATCH /api/admin/placement-management/companies/{}",
            "GET /api/admin/placement-management/drives",
            "POST /api/admin/placement-management/drives",
            "PATCH /api/admin/placement-management/drives/{}",
            "PATCH /api/admin/placement-management/drives/{}/status",
            "GET /api/admin/placement-management/drives/{}/applications",
            "POST /api/admin/placement-management/drives/{}/applications",
            "PATCH /api/admin/placement-management/applications/{}/status",
            "GET /api/admin/placement-management/drives/{}/eligibility",

            // 10. Admin Training & Event Management (10)
            "GET /api/admin/training-events/dashboard",
            "GET /api/admin/training-events",
            "POST /api/admin/training-events",
            "PATCH /api/admin/training-events/{}",
            "PATCH /api/admin/training-events/{}/status",
            "GET /api/admin/training-events/{}/registrations",
            "PATCH /api/admin/training-events/registrations/{}/decision",
            "PATCH /api/admin/training-events/registrations/{}/attendance",
            "GET /api/admin/training-events/reports/summary",
            "GET /api/admin/training-events/reports/export"
        ];

        Assert.Equal(90, expected90FastApiRoutes.Length);

        var missing = expected90FastApiRoutes.Where(r => !registered.Contains(r)).ToList();
        Assert.True(missing.Count == 0, $"Missing routes in ASP.NET Core router: {string.Join(", ", missing)}");
    }

    [Fact]
    public async Task CorsPolicy_AllowsDeployedVercelOriginAndExposesContentDisposition()
    {
        var client = _factory.CreateClient();
        using var req = new HttpRequestMessage(HttpMethod.Get, "/health");
        req.Headers.Add("Origin", "https://career-path-fawn.vercel.app");

        var resp = await client.SendAsync(req);
        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
        Assert.Equal("https://career-path-fawn.vercel.app", resp.Headers.GetValues("Access-Control-Allow-Origin").Single());
        Assert.Equal("true", resp.Headers.GetValues("Access-Control-Allow-Credentials").Single());
        Assert.Contains("Content-Disposition", resp.Headers.GetValues("Access-Control-Expose-Headers").Single());
    }

    [Fact]
    public async Task ModelValidationErrors_ReturnFastApiCompatibleDetailAndErrorEnvelope()
    {
        var student = CreateStudentClient();

        // target_role is required (min 2 chars); question_count must be 3..8
        var resp = await student.PostAsync(
            "/api/interviews/sessions",
            new StringContent("""{"target_role":"A","question_count":99}""", Encoding.UTF8, "application/json"));

        Assert.Equal(HttpStatusCode.BadRequest, resp.StatusCode);
        using var doc = JsonDocument.Parse(await resp.Content.ReadAsStringAsync());
        Assert.False(string.IsNullOrWhiteSpace(doc.RootElement.GetProperty("detail").GetString()));
        Assert.Equal("VALIDATION_ERROR", doc.RootElement.GetProperty("error").GetProperty("code").GetString());
    }

    [Fact]
    public void SupabaseConnectionStringResolver_SupportsUriAndKeyValueEnforcesSslAndRejectsPlaceholders()
    {
        // 1. Standard Npgsql key-value string with missing SSL mode -> upgraded to Require
        var kv = SupabaseConnectionStringResolver.Parse(
            "Host=aws-0-eu-central-1.pooler.supabase.com;Port=5432;Database=postgres;Username=postgres.abc123;Password=s3cr3t!pass;Pooling=true");
        Assert.True(kv.IsValid);
        Assert.Equal("npgsql_kv", kv.Format);
        Assert.Equal(Npgsql.SslMode.Require, kv.SslMode);
        Assert.True(kv.HasPassword);

        // 2. Supabase postgresql:// URI with URL-encoded password -> converted safely to Npgsql KV + SSL Require
        var uri = SupabaseConnectionStringResolver.Parse(
            "postgresql://postgres.abc123:p%40ss%23word@aws-0-eu-central-1.pooler.supabase.com:5432/postgres");
        Assert.True(uri.IsValid);
        Assert.Equal("postgres_uri", uri.Format);
        Assert.Equal("aws-0-eu-central-1.pooler.supabase.com", uri.Host);
        Assert.Equal(5432, uri.Port);
        Assert.Equal(Npgsql.SslMode.Require, uri.SslMode);
        var parsedBack = new Npgsql.NpgsqlConnectionStringBuilder(uri.NormalizedConnectionString);
        Assert.Equal("p@ss#word", parsedBack.Password);

        // 3. Template placeholder string -> cleanly rejected without leaking secrets
        var placeholder = SupabaseConnectionStringResolver.Parse(
            "Host=aws-0-REGION.pooler.supabase.com;Port=5432;Database=postgres;Username=postgres.YOUR_PROJECT_REF;Password=YOUR_DB_PASSWORD;SSL Mode=Require");
        Assert.False(placeholder.IsValid);
        Assert.Equal("placeholder", placeholder.Format);
        Assert.Contains("placeholder", placeholder.DiagnosticReason!, StringComparison.OrdinalIgnoreCase);

        // 4. Fallback to DATABASE_URL when ConnectionStrings:Supabase is absent
        var cfg = new Microsoft.Extensions.Configuration.ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["DATABASE_URL"] = "postgres://postgres.abc123:pw123@aws-0-eu-central-1.pooler.supabase.com:5432/postgres?sslmode=verify-full"
            })
            .Build();
        var fromEnv = SupabaseConnectionStringResolver.Resolve(cfg);
        Assert.True(fromEnv.IsValid);
        Assert.Equal("DATABASE_URL", fromEnv.SourceKey);
        Assert.Equal(Npgsql.SslMode.VerifyFull, fromEnv.SslMode);
    }

    private static string NormalizeRoutePattern(string raw)
    {
        var trimmed = "/" + raw.Trim().TrimStart('/');
        // Replace any {param} or {param:constraint} with {} for canonical comparison
        return System.Text.RegularExpressions.Regex.Replace(trimmed, @"\{[^}]+\}", "{}");
    }

    private sealed class DictRoleResolver(Dictionary<Guid, string?> map) : IUserRoleResolver
    {
        public Task<string?> ResolveRoleAsync(Guid userId, CancellationToken cancellationToken = default) =>
            Task.FromResult(map.TryGetValue(userId, out var role) ? role : null);
    }
}
