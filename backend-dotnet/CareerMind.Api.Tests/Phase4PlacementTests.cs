using System.IdentityModel.Tokens.Jwt;
using System.Net;
using System.Net.Http.Headers;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using CareerMind.Api.DTOs;
using CareerMind.Api.Interfaces;
using CareerMind.Api.Models;
using CareerMind.Api.Services;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.IdentityModel.Tokens;

namespace CareerMind.Api.Tests;

public sealed class Phase4PlacementTests : IDisposable
{
    private const string TestIssuer = "https://test-project.supabase.co/auth/v1";
    private const string TestAudience = "authenticated";

    private readonly ECDsa _ecdsa = ECDsa.Create(ECCurve.NamedCurves.nistP256);
    private readonly InMemoryPlacementStore _store = new();
    private readonly RecordingNotificationService _notifications = new();
    private readonly Guid _studentAUserId = Guid.NewGuid();
    private readonly Guid _studentBUserId = Guid.NewGuid();
    private readonly Guid _adminUserId = Guid.NewGuid();
    private readonly WebApplicationFactory<Program> _factory;

    public Phase4PlacementTests()
    {
        var signingKey = new ECDsaSecurityKey(_ecdsa) { KeyId = "phase4-test-kid" };
        var roleMap = new Dictionary<Guid, string?>
        {
            [_studentAUserId] = AuthPolicies.StudentRole,
            [_studentBUserId] = AuthPolicies.StudentRole,
            [_adminUserId] = AuthPolicies.AdminRole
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

                services.RemoveAll<IPlacementRepository>();
                services.AddSingleton<IPlacementRepository>(_store);

                services.RemoveAll<INotificationService>();
                services.AddSingleton<INotificationService>(_notifications);
            });
        });
    }

    public void Dispose()
    {
        _factory.Dispose();
        _ecdsa.Dispose();
    }

    private HttpClient CreateClientFor(Guid? userId)
    {
        var client = _factory.CreateClient();
        if (userId.HasValue)
        {
            var key = new ECDsaSecurityKey(_ecdsa) { KeyId = "phase4-test-kid" };
            var creds = new SigningCredentials(key, SecurityAlgorithms.EcdsaSha256);
            var now = DateTime.UtcNow;
            var token = new JwtSecurityToken(
                issuer: TestIssuer,
                audience: TestAudience,
                claims: [new Claim("sub", userId.Value.ToString()), new Claim("role", "authenticated")],
                notBefore: now.AddMinutes(-1),
                expires: now.AddMinutes(15),
                signingCredentials: creds);

            client.DefaultRequestHeaders.Authorization =
                new AuthenticationHeaderValue("Bearer", new JwtSecurityTokenHandler().WriteToken(token));
        }

        return client;
    }

    private static StringContent JsonBody(object payload) =>
        new(JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json");

    [Fact]
    public async Task PlacementEndpoints_EnforceStudentAndAdminAuthorizationStrictly()
    {
        var anon = CreateClientFor(null);
        var student = CreateClientFor(_studentAUserId);
        var admin = CreateClientFor(_adminUserId);

        // Student routes block anon (401) and admin (403)
        foreach (var path in new[] { "/api/placements/drives", "/api/placements/applications/me" })
        {
            Assert.Equal(HttpStatusCode.Unauthorized, (await anon.GetAsync(path)).StatusCode);
            Assert.Equal(HttpStatusCode.Forbidden, (await admin.GetAsync(path)).StatusCode);
        }

        // Admin routes block anon (401) and student (403)
        foreach (var path in new[]
        {
            "/api/admin/placements",
            "/api/admin/placement-management/summary",
            "/api/admin/placement-management/companies",
            "/api/admin/placement-management/drives"
        })
        {
            Assert.Equal(HttpStatusCode.Unauthorized, (await anon.GetAsync(path)).StatusCode);
            Assert.Equal(HttpStatusCode.Forbidden, (await student.GetAsync(path)).StatusCode);
        }
    }

    [Fact]
    public async Task AdminAndStudentPlacements_EndToEndLifecycle_Eligibility_History_And_Isolation()
    {
        var admin = CreateClientFor(_adminUserId);
        var studentA = CreateClientFor(_studentAUserId);
        var studentB = CreateClientFor(_studentBUserId);

        // Seed Student A (eligible: Bachelor of Technology == B.Tech, 2026, 100% profile, has resume, C# & SQL)
        var profileA = new StudentProfile
        {
            Id = Guid.NewGuid(),
            UserId = _studentAUserId,
            FullName = "Aarav Mehta",
            Course = "Bachelor of Technology",
            Specialization = "CS",
            GraduationYear = 2026,
            TargetRole = "Backend Engineer",
            Interests = ["Cloud"],
            CreatedAt = DateTime.UtcNow
        };
        _store.SeedStudent(profileA, ["C#", "SQL"], hasResume: true);

        // Seed Student B (ineligible: BBA, 2027, no resume, missing skills)
        var profileB = new StudentProfile
        {
            Id = Guid.NewGuid(),
            UserId = _studentBUserId,
            FullName = "Neha Kapoor",
            Course = "BBA",
            Specialization = "Finance",
            GraduationYear = 2027,
            TargetRole = "Analyst",
            Interests = ["Finance"],
            CreatedAt = DateTime.UtcNow
        };
        _store.SeedStudent(profileB, ["Excel"], hasResume: false);
        _store.SeedExternalApp(new StudentApplication
        {
            Id = Guid.NewGuid(),
            ProfileId = profileA.Id,
            Title = "SWE Intern",
            Status = "Offer",
            Source = "Manual",
            Skills = ["C#"],
            CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow
        });

        // 1. Admin creates company (invalid URL -> 422; valid -> 201)
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await admin.PostAsync("/api/admin/placement-management/companies", JsonBody(new
        {
            name = "Acme",
            website = "not-a-url"
        }))).StatusCode);

        var compResp = await admin.PostAsync("/api/admin/placement-management/companies", JsonBody(new
        {
            name = "Apex Systems",
            website = "https://apex.example.com",
            industry = "Software",
            location = "Bengaluru"
        }));
        Assert.Equal(HttpStatusCode.Created, compResp.StatusCode);
        string companyId;
        using (var doc = JsonDocument.Parse(await compResp.Content.ReadAsStringAsync()))
        {
            companyId = doc.RootElement.GetProperty("data").GetProperty("id").GetString()!;
        }

        // 2. Admin creates an Open drive (triggers notification only to eligible Student A)
        var driveResp = await admin.PostAsync("/api/admin/placement-management/drives", JsonBody(new
        {
            company_id = companyId,
            job_title = "Graduate Software Engineer",
            eligible_courses = new[] { "B.Tech" },
            eligible_graduation_years = new[] { 2026 },
            min_profile_completion_pct = 80,
            require_resume = true,
            required_skills = new[] { "C#", "SQL" },
            application_deadline = DateTime.UtcNow.AddDays(10).ToString("O")
        }));
        Assert.Equal(HttpStatusCode.Created, driveResp.StatusCode);
        string driveId;
        using (var doc = JsonDocument.Parse(await driveResp.Content.ReadAsStringAsync()))
        {
            driveId = doc.RootElement.GetProperty("data").GetProperty("id").GetString()!;
            Assert.Equal("Apex Systems", doc.RootElement.GetProperty("data").GetProperty("company_name").GetString());
        }
        Assert.Single(_notifications.Sent);
        Assert.Equal(profileA.Id, _notifications.Sent[0].ProfileId);

        // 3. Admin eligibility check ranks eligible Student A ahead of ineligible Student B
        var eligResp = await admin.GetAsync($"/api/admin/placement-management/drives/{driveId}/eligibility");
        Assert.Equal(HttpStatusCode.OK, eligResp.StatusCode);
        using (var doc = JsonDocument.Parse(await eligResp.Content.ReadAsStringAsync()))
        {
            var list = doc.RootElement.GetProperty("data");
            Assert.Equal(2, list.GetArrayLength());
            Assert.True(list[0].GetProperty("eligibility").GetProperty("is_eligible").GetBoolean());
            Assert.False(list[1].GetProperty("eligibility").GetProperty("is_eligible").GetBoolean());
        }

        // 4. Student B (ineligible) is blocked from applying (403)
        Assert.Equal(HttpStatusCode.Forbidden, (await studentB.PostAsync($"/api/placements/drives/{driveId}/apply", null)).StatusCode);

        // 5. Student A (eligible) views open drives, views detail, applies (201), duplicate apply -> 409
        var openDrivesResp = await studentA.GetAsync("/api/placements/drives");
        Assert.Equal(HttpStatusCode.OK, openDrivesResp.StatusCode);
        using (var doc = JsonDocument.Parse(await openDrivesResp.Content.ReadAsStringAsync()))
        {
            Assert.Equal(1, doc.RootElement.GetProperty("data").GetArrayLength());
        }

        var applyResp = await studentA.PostAsync($"/api/placements/drives/{driveId}/apply", null);
        Assert.Equal(HttpStatusCode.Created, applyResp.StatusCode);
        string appId;
        using (var doc = JsonDocument.Parse(await applyResp.Content.ReadAsStringAsync()))
        {
            var data = doc.RootElement.GetProperty("data");
            appId = data.GetProperty("id").GetString()!;
            Assert.Equal("Applied", data.GetProperty("status").GetString());
            Assert.Equal(1, data.GetProperty("status_history").GetArrayLength());
        }

        Assert.Equal(HttpStatusCode.Conflict, (await studentA.PostAsync($"/api/placements/drives/{driveId}/apply", null)).StatusCode);

        // 6. Cross-student isolation: Student B sees 0 applications, Student A sees 1
        using (var docB = JsonDocument.Parse(await (await studentB.GetAsync("/api/placements/applications/me")).Content.ReadAsStringAsync()))
        {
            Assert.Equal(0, docB.RootElement.GetProperty("data").GetArrayLength());
        }
        using (var docA = JsonDocument.Parse(await (await studentA.GetAsync("/api/placements/applications/me")).Content.ReadAsStringAsync()))
        {
            Assert.Equal(1, docA.RootElement.GetProperty("data").GetArrayLength());
        }

        // 7. Admin updates application status -> Selected (writes history + sends notification)
        var statusResp = await admin.PatchAsync($"/api/admin/placement-management/applications/{appId}/status", JsonBody(new
        {
            status = "Selected",
            note = "Final round cleared"
        }));
        Assert.Equal(HttpStatusCode.OK, statusResp.StatusCode);
        using (var doc = JsonDocument.Parse(await statusResp.Content.ReadAsStringAsync()))
        {
            var data = doc.RootElement.GetProperty("data");
            Assert.Equal("Selected", data.GetProperty("status").GetString());
            Assert.Equal(2, data.GetProperty("status_history").GetArrayLength());
        }

        // 8. Admin summary & institutional overview (/api/admin/placements) reflect live counts
        var summaryResp = await admin.GetAsync("/api/admin/placement-management/summary");
        Assert.Equal(HttpStatusCode.OK, summaryResp.StatusCode);
        using (var doc = JsonDocument.Parse(await summaryResp.Content.ReadAsStringAsync()))
        {
            var data = doc.RootElement.GetProperty("data");
            Assert.Equal(1, data.GetProperty("total_companies").GetInt32());
            Assert.Equal(1, data.GetProperty("active_drives").GetInt32());
            Assert.Equal(1, data.GetProperty("total_applicants").GetInt32());
            Assert.Equal(1, data.GetProperty("selected_students").GetInt32());
        }

        var overviewResp = await admin.GetAsync("/api/admin/placements");
        Assert.Equal(HttpStatusCode.OK, overviewResp.StatusCode);
        using (var doc = JsonDocument.Parse(await overviewResp.Content.ReadAsStringAsync()))
        {
            var data = doc.RootElement.GetProperty("data");
            Assert.Equal(1, data.GetProperty("funnel").GetProperty("offer").GetInt32());
            Assert.Equal(2, data.GetProperty("cohorts").GetArrayLength());
            Assert.True(data.GetProperty("top_skills").GetArrayLength() >= 2);
        }

        // 9. Admin closes drive -> student apply returns 400; missing drive -> 404
        var closeResp = await admin.PatchAsync($"/api/admin/placement-management/drives/{driveId}/status", JsonBody(new { status = "Closed" }));
        Assert.Equal(HttpStatusCode.OK, closeResp.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await studentA.PostAsync($"/api/placements/drives/{driveId}/apply", null)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await studentA.GetAsync($"/api/placements/drives/{Guid.NewGuid()}")).StatusCode);
    }

    private sealed class DictRoleResolver(IReadOnlyDictionary<Guid, string?> map) : IUserRoleResolver
    {
        public Task<string?> ResolveRoleAsync(Guid userId, CancellationToken cancellationToken = default) =>
            Task.FromResult(map.TryGetValue(userId, out var r) ? r : null);
    }

    private sealed class RecordingNotificationService : INotificationService
    {
        public List<(Guid ProfileId, string Type, string Title)> Sent { get; } = [];

        public Task<NotificationListDataDto> ListMyNotificationsAsync(bool unreadOnly = false, string? notificationType = null, int limit = 50, CancellationToken cancellationToken = default) =>
            Task.FromResult(new NotificationListDataDto([], 0, 0));
        public Task<NotificationDataDto> MarkNotificationReadAsync(Guid notificationId, CancellationToken cancellationToken = default) => throw new NotImplementedException();
        public Task<(int UpdatedCount, int UnreadCount)> MarkAllNotificationsReadAsync(CancellationToken cancellationToken = default) => Task.FromResult((0, 0));
        public Task<string> DeleteNotificationAsync(Guid notificationId, CancellationToken cancellationToken = default) => throw new NotImplementedException();
        public Task<NotificationDataDto?> CreateNotificationSafeAsync(Guid profileId, string notificationType, string title, string message, string? actionUrl = null, string? dedupeKey = null, CancellationToken cancellationToken = default)
        {
            Sent.Add((profileId, notificationType, title));
            return Task.FromResult<NotificationDataDto?>(null);
        }
    }

    private sealed class InMemoryPlacementStore : IPlacementRepository
    {
        private readonly List<StudentProfile> _profiles = [];
        private readonly List<StudentSkill> _skills = [];
        private readonly HashSet<Guid> _withResume = [];
        private readonly List<StudentApplication> _externalApps = [];
        private readonly List<PlacementCompany> _companies = [];
        private readonly List<PlacementDrive> _drives = [];
        private readonly List<PlacementDriveApplication> _driveApps = [];
        private readonly List<PlacementApplicationStatusHistory> _history = [];

        public void SeedStudent(StudentProfile profile, IEnumerable<string> skills, bool hasResume)
        {
            _profiles.Add(profile);
            foreach (var s in skills)
            {
                _skills.Add(new StudentSkill { Id = Guid.NewGuid(), ProfileId = profile.Id, SkillName = s, Category = "Technical", Proficiency = "Intermediate" });
            }
            if (hasResume) _withResume.Add(profile.Id);
        }

        public void SeedExternalApp(StudentApplication app) => _externalApps.Add(app);

        private StudentEligibilityContext BuildContext(StudentProfile p)
        {
            var skillsLower = _skills.Where(s => s.ProfileId == p.Id).Select(s => s.SkillName.Trim().ToLowerInvariant()).ToHashSet(StringComparer.Ordinal);
            return new StudentEligibilityContext(
                p.Id, p.FullName, p.Course, p.Specialization, p.GraduationYear,
                Repositories.PlacementRepository.ComputeProfileCompletionPct(p),
                skillsLower, skillsLower.Count, _withResume.Contains(p.Id));
        }

        public Task<StudentEligibilityContext?> GetStudentEligibilityContextByUserIdAsync(Guid userId, CancellationToken cancellationToken = default)
        {
            var p = _profiles.FirstOrDefault(x => x.UserId == userId);
            return Task.FromResult(p is null ? null : BuildContext(p));
        }

        public Task<Dictionary<Guid, StudentEligibilityContext>> GetAllStudentEligibilityContextsAsync(CancellationToken cancellationToken = default) =>
            Task.FromResult(_profiles.ToDictionary(p => p.Id, BuildContext));

        public Task<List<PlacementCompany>> GetAllCompaniesAsync(CancellationToken cancellationToken = default) =>
            Task.FromResult(_companies.OrderByDescending(c => c.CreatedAt).ToList());

        public Task<PlacementCompany?> GetCompanyByIdAsync(Guid companyId, bool trackChanges = false, CancellationToken cancellationToken = default) =>
            Task.FromResult(_companies.FirstOrDefault(c => c.Id == companyId));

        public Task<PlacementCompany> CreateCompanyAsync(PlacementCompany company, CancellationToken cancellationToken = default)
        {
            if (company.Id == Guid.Empty) company.Id = Guid.NewGuid();
            _companies.Add(company);
            return Task.FromResult(company);
        }

        public Task<PlacementCompany> SaveCompanyAsync(PlacementCompany company, CancellationToken cancellationToken = default) => Task.FromResult(company);

        public Task<List<PlacementDrive>> GetDrivesAsync(string? statusFilter = null, Guid? companyId = null, CancellationToken cancellationToken = default)
        {
            var q = _drives.AsEnumerable();
            if (!string.IsNullOrWhiteSpace(statusFilter)) q = q.Where(d => d.Status == statusFilter);
            if (companyId.HasValue) q = q.Where(d => d.CompanyId == companyId.Value);
            return Task.FromResult(q.OrderByDescending(d => d.CreatedAt).ToList());
        }

        public Task<PlacementDrive?> GetDriveByIdAsync(Guid driveId, bool trackChanges = false, CancellationToken cancellationToken = default) =>
            Task.FromResult(_drives.FirstOrDefault(d => d.Id == driveId));

        public Task<PlacementDrive> CreateDriveAsync(PlacementDrive drive, CancellationToken cancellationToken = default)
        {
            if (drive.Id == Guid.Empty) drive.Id = Guid.NewGuid();
            drive.Company = _companies.First(c => c.Id == drive.CompanyId);
            _drives.Add(drive);
            return Task.FromResult(drive);
        }

        public Task<PlacementDrive> SaveDriveAsync(PlacementDrive drive, CancellationToken cancellationToken = default) => Task.FromResult(drive);

        public Task<List<PlacementDriveApplication>> GetAllDriveApplicationsAsync(CancellationToken cancellationToken = default) =>
            Task.FromResult(_driveApps.ToList());

        public Task<List<PlacementDriveApplication>> GetDriveApplicationsByDriveIdAsync(Guid driveId, CancellationToken cancellationToken = default) =>
            Task.FromResult(_driveApps.Where(a => a.DriveId == driveId).OrderByDescending(a => a.AppliedAt).ToList());

        public Task<List<PlacementDriveApplication>> GetDriveApplicationsByProfileIdAsync(Guid profileId, CancellationToken cancellationToken = default) =>
            Task.FromResult(_driveApps.Where(a => a.ProfileId == profileId).OrderByDescending(a => a.AppliedAt).ToList());

        public Task<PlacementDriveApplication?> GetDriveApplicationByIdAsync(Guid applicationId, bool trackChanges = false, CancellationToken cancellationToken = default) =>
            Task.FromResult(_driveApps.FirstOrDefault(a => a.Id == applicationId));

        public Task<PlacementDriveApplication?> GetDriveApplicationByDriveAndProfileAsync(Guid driveId, Guid profileId, CancellationToken cancellationToken = default) =>
            Task.FromResult(_driveApps.FirstOrDefault(a => a.DriveId == driveId && a.ProfileId == profileId));

        public Task<PlacementDriveApplication> CreateDriveApplicationWithHistoryAsync(
            PlacementDriveApplication application,
            PlacementApplicationStatusHistory initialHistory,
            CancellationToken cancellationToken = default)
        {
            if (application.Id == Guid.Empty) application.Id = Guid.NewGuid();
            application.Drive = _drives.First(d => d.Id == application.DriveId);
            _driveApps.Add(application);

            if (initialHistory.Id == Guid.Empty) initialHistory.Id = Guid.NewGuid();
            initialHistory.ApplicationId = application.Id;
            _history.Add(initialHistory);

            return Task.FromResult(application);
        }

        public Task<PlacementDriveApplication> SaveDriveApplicationWithHistoryAsync(
            PlacementDriveApplication application,
            PlacementApplicationStatusHistory? newHistory,
            CancellationToken cancellationToken = default)
        {
            if (newHistory is not null)
            {
                if (newHistory.Id == Guid.Empty) newHistory.Id = Guid.NewGuid();
                _history.Add(newHistory);
            }
            return Task.FromResult(application);
        }

        public Task<List<PlacementApplicationStatusHistory>> GetStatusHistoryByApplicationIdsAsync(
            IEnumerable<Guid> applicationIds,
            CancellationToken cancellationToken = default)
        {
            var set = applicationIds.ToHashSet();
            return Task.FromResult(_history.Where(h => set.Contains(h.ApplicationId)).OrderByDescending(h => h.ChangedAt).ToList());
        }

        public Task<AdminPlacementOverviewSnapshot> GetAdminPlacementOverviewSnapshotAsync(CancellationToken cancellationToken = default) =>
            Task.FromResult(new AdminPlacementOverviewSnapshot(_profiles, _skills, _externalApps, _withResume));
    }
}
