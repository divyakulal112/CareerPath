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

public sealed class Phase5TrainingEventTests : IDisposable
{
    private const string TestIssuer = "https://test-project.supabase.co/auth/v1";
    private const string TestAudience = "authenticated";

    private readonly ECDsa _ecdsa = ECDsa.Create(ECCurve.NamedCurves.nistP256);
    private readonly InMemoryTrainingStore _store = new();
    private readonly RecordingNotificationService _notifications = new();
    private readonly Guid _studentAUserId = Guid.NewGuid();
    private readonly Guid _studentBUserId = Guid.NewGuid();
    private readonly Guid _adminUserId = Guid.NewGuid();
    private readonly WebApplicationFactory<Program> _factory;

    public Phase5TrainingEventTests()
    {
        var signingKey = new ECDsaSecurityKey(_ecdsa) { KeyId = "phase5-test-kid" };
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

                services.RemoveAll<IProfileRepository>();
                services.AddSingleton<IProfileRepository>(_store);

                services.RemoveAll<ITrainingEventRepository>();
                services.AddSingleton<ITrainingEventRepository>(_store);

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
            var key = new ECDsaSecurityKey(_ecdsa) { KeyId = "phase5-test-kid" };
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
    public async Task TrainingEventEndpoints_EnforceStudentAndAdminRoleIsolation()
    {
        var anon = CreateClientFor(null);
        var student = CreateClientFor(_studentAUserId);
        var admin = CreateClientFor(_adminUserId);

        foreach (var path in new[] { "/api/training-events", "/api/training-events/registrations/me" })
        {
            Assert.Equal(HttpStatusCode.Unauthorized, (await anon.GetAsync(path)).StatusCode);
            Assert.Equal(HttpStatusCode.Forbidden, (await admin.GetAsync(path)).StatusCode);
        }

        foreach (var path in new[]
        {
            "/api/admin/training-events/dashboard",
            "/api/admin/training-events",
            "/api/admin/training-events/reports/summary",
            "/api/admin/training-events/reports/export"
        })
        {
            Assert.Equal(HttpStatusCode.Unauthorized, (await anon.GetAsync(path)).StatusCode);
            Assert.Equal(HttpStatusCode.Forbidden, (await student.GetAsync(path)).StatusCode);
        }
    }

    [Fact]
    public async Task TrainingEvents_Capacity_Duplicates_Cancellation_Approval_Attendance_And_Ownership()
    {
        var admin = CreateClientFor(_adminUserId);
        var studentA = CreateClientFor(_studentAUserId);
        var studentB = CreateClientFor(_studentBUserId);

        var profileA = new StudentProfile
        {
            Id = Guid.NewGuid(),
            UserId = _studentAUserId,
            FullName = "Meera Nair",
            Course = "B.Tech",
            Specialization = "AI",
            GraduationYear = 2026
        };
        var profileB = new StudentProfile
        {
            Id = Guid.NewGuid(),
            UserId = _studentBUserId,
            FullName = "=CMD|' /C calc'!A0", // Deliberate formula-injection test payload
            Course = "B.Tech",
            Specialization = "CS",
            GraduationYear = 2026
        };
        _store.SeedProfile(profileA);
        _store.SeedProfile(profileB);

        // 1. Invalid time range rejected (422)
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await admin.PostAsync("/api/admin/training-events", JsonBody(new
        {
            title = "Bad Times Workshop",
            category = "Workshop",
            event_date = "2027-01-15",
            start_time = "14:00",
            end_time = "13:00",
            max_capacity = 10
        }))).StatusCode);

        // 2. Admin creates Draft event -> hidden from students (404)
        var draftResp = await admin.PostAsync("/api/admin/training-events", JsonBody(new
        {
            title = "System Design, \"Part 1\"",
            category = "Technical Training",
            speaker = "Dr. Rao",
            event_date = "2027-01-20",
            start_time = "10:00",
            end_time = "12:00",
            max_capacity = 1,
            requires_approval = true,
            status = "Draft"
        }));
        Assert.Equal(HttpStatusCode.Created, draftResp.StatusCode);
        string eventId;
        using (var doc = JsonDocument.Parse(await draftResp.Content.ReadAsStringAsync()))
        {
            eventId = doc.RootElement.GetProperty("data").GetProperty("id").GetString()!;
        }

        Assert.Equal(HttpStatusCode.NotFound, (await studentA.GetAsync($"/api/training-events/{eventId}")).StatusCode);

        // 3. Admin publishes event -> notifies eligible students
        var pubResp = await admin.PatchAsync($"/api/admin/training-events/{eventId}/status", JsonBody(new { status = "Published" }));
        Assert.Equal(HttpStatusCode.OK, pubResp.StatusCode);
        Assert.Equal(2, _notifications.Sent.Count);

        // 4. Student A registers (requires_approval => Pending); duplicate returns 409
        var regAResp = await studentA.PostAsync($"/api/training-events/{eventId}/register", null);
        Assert.Equal(HttpStatusCode.Created, regAResp.StatusCode);
        string regAId;
        using (var doc = JsonDocument.Parse(await regAResp.Content.ReadAsStringAsync()))
        {
            var data = doc.RootElement.GetProperty("data");
            regAId = data.GetProperty("id").GetString()!;
            Assert.Equal("Pending", data.GetProperty("registration_status").GetString());
        }
        Assert.Equal(HttpStatusCode.Conflict, (await studentA.PostAsync($"/api/training-events/{eventId}/register", null)).StatusCode);

        // 5. Capacity enforcement (max_capacity = 1): Student B blocked (400)
        Assert.Equal(HttpStatusCode.BadRequest, (await studentB.PostAsync($"/api/training-events/{eventId}/register", null)).StatusCode);

        // 6. Ownership: Student B cannot cancel Student A's registration (404), sees 0 own registrations
        Assert.Equal(HttpStatusCode.NotFound, (await studentB.PatchAsync($"/api/training-events/{eventId}/cancel", null)).StatusCode);
        using (var docB = JsonDocument.Parse(await (await studentB.GetAsync("/api/training-events/registrations/me")).Content.ReadAsStringAsync()))
        {
            Assert.Equal(0, docB.RootElement.GetProperty("data").GetArrayLength());
        }

        // 7. Student A cancels -> frees seat -> Student B registers -> Admin approves & marks Present
        var cancelResp = await studentA.PatchAsync($"/api/training-events/{eventId}/cancel", null);
        Assert.Equal(HttpStatusCode.OK, cancelResp.StatusCode);
        using (var doc = JsonDocument.Parse(await cancelResp.Content.ReadAsStringAsync()))
        {
            Assert.Equal("Cancelled", doc.RootElement.GetProperty("data").GetProperty("registration_status").GetString());
        }

        // Admin cannot approve a student-cancelled registration (400)
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PatchAsync($"/api/admin/training-events/registrations/{regAId}/decision", JsonBody(new { registration_status = "Approved" }))).StatusCode);

        var regBResp = await studentB.PostAsync($"/api/training-events/{eventId}/register", null);
        Assert.Equal(HttpStatusCode.Created, regBResp.StatusCode);
        string regBId;
        using (var doc = JsonDocument.Parse(await regBResp.Content.ReadAsStringAsync()))
        {
            regBId = doc.RootElement.GetProperty("data").GetProperty("id").GetString()!;
        }

        // Cannot mark attendance while Pending (400)
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PatchAsync($"/api/admin/training-events/registrations/{regBId}/attendance", JsonBody(new { attendance_status = "Present" }))).StatusCode);

        // Admin approves Student B -> marks Present -> Student B can no longer cancel (400)
        Assert.Equal(HttpStatusCode.OK, (await admin.PatchAsync($"/api/admin/training-events/registrations/{regBId}/decision", JsonBody(new { registration_status = "Approved" }))).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await admin.PatchAsync($"/api/admin/training-events/registrations/{regBId}/attendance", JsonBody(new { attendance_status = "Present" }))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await studentB.PatchAsync($"/api/training-events/{eventId}/cancel", null)).StatusCode);

        // 8. Missing event/registration -> 404
        Assert.Equal(HttpStatusCode.NotFound, (await admin.GetAsync($"/api/admin/training-events/{Guid.NewGuid()}/registrations")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await admin.PatchAsync($"/api/admin/training-events/registrations/{Guid.NewGuid()}/attendance", JsonBody(new { attendance_status = "Present" }))).StatusCode);

        // 9. CSV export: headers, content-type, RFC4180 quoting, and formula-injection neutralization
        var eventCsvResp = await admin.GetAsync($"/api/admin/training-events/reports/export?event_id={eventId}");
        Assert.Equal(HttpStatusCode.OK, eventCsvResp.StatusCode);
        Assert.Equal("text/csv", eventCsvResp.Content.Headers.ContentType?.MediaType);
        Assert.Contains($"event_attendance_{eventId}.csv", eventCsvResp.Content.Headers.ContentDisposition?.ToString());

        var eventCsv = await eventCsvResp.Content.ReadAsStringAsync();
        var csvLines = eventCsv.Split(["\r\n", "\n"], StringSplitOptions.RemoveEmptyEntries);
        Assert.Equal(
            "Event Title,Event Date,Student Name,Course,Specialization,Graduation Year,Registration Status,Attendance Status,Attendance Marked At,Registered At",
            csvLines[0]);
        // Quoted title with comma + doubled quotes preserved
        Assert.Contains("\"System Design, \"\"Part 1\"\"\"", eventCsv);
        // Formula injection payload neutralized with leading single quote
        Assert.Contains("'=CMD|' /C calc'!A0", eventCsv);
        Assert.DoesNotContain(",=CMD|", eventCsv);

        var summaryCsvResp = await admin.GetAsync("/api/admin/training-events/reports/export");
        Assert.Equal(HttpStatusCode.OK, summaryCsvResp.StatusCode);
        Assert.Contains("training_events_attendance_summary.csv", summaryCsvResp.Content.Headers.ContentDisposition?.ToString());
        var summaryCsv = await summaryCsvResp.Content.ReadAsStringAsync();
        Assert.StartsWith(
            "Event Title,Category,Event Date,Status,Max Capacity,Active Registrations,Confirmed,Pending,Present,Absent,Unmarked,Attendance Rate (%)",
            summaryCsv);
    }

    [Theory]
    [InlineData("=1+1", "'=1+1")]
    [InlineData("+SUM(A1:A2)", "'+SUM(A1:A2)")]
    [InlineData("-2+3", "'-2+3")]
    [InlineData("@HYPERLINK(\"http://evil\")", "\"'@HYPERLINK(\"\"http://evil\"\")\"")]
    [InlineData("Normal, Name", "\"Normal, Name\"")]
    public void CsvEscaper_NeutralizesFormulaInjection_AndQuotesSpecialCharacters(string input, string expected)
    {
        Assert.Equal(expected, TrainingEventService.EscapeCsvField(input));
    }

    private sealed class DictRoleResolver(IReadOnlyDictionary<Guid, string?> map) : IUserRoleResolver
    {
        public Task<string?> ResolveRoleAsync(Guid userId, CancellationToken cancellationToken = default) =>
            Task.FromResult(map.TryGetValue(userId, out var r) ? r : null);
    }

    private sealed class RecordingNotificationService : INotificationService
    {
        public List<(Guid ProfileId, string Type, string Title)> Sent { get; } = [];
        public Task<NotificationListDataDto> ListMyNotificationsAsync(bool unreadOnly = false, string? notificationType = null, int limit = 50, CancellationToken cancellationToken = default) => Task.FromResult(new NotificationListDataDto([], 0, 0));
        public Task<NotificationDataDto> MarkNotificationReadAsync(Guid notificationId, CancellationToken cancellationToken = default) => throw new NotImplementedException();
        public Task<(int UpdatedCount, int UnreadCount)> MarkAllNotificationsReadAsync(CancellationToken cancellationToken = default) => Task.FromResult((0, 0));
        public Task<string> DeleteNotificationAsync(Guid notificationId, CancellationToken cancellationToken = default) => throw new NotImplementedException();
        public Task<NotificationDataDto?> CreateNotificationSafeAsync(Guid profileId, string notificationType, string title, string message, string? actionUrl = null, string? dedupeKey = null, CancellationToken cancellationToken = default)
        {
            Sent.Add((profileId, notificationType, title));
            return Task.FromResult<NotificationDataDto?>(null);
        }
    }

    private sealed class InMemoryTrainingStore : IProfileRepository, ITrainingEventRepository
    {
        private readonly List<StudentProfile> _profiles = [];
        private readonly List<TrainingEvent> _events = [];
        private readonly List<TrainingEventRegistration> _regs = [];

        public void SeedProfile(StudentProfile p) => _profiles.Add(p);

        public Task<StudentProfile?> GetByUserIdAsync(Guid userId, bool trackChanges = false, CancellationToken cancellationToken = default) =>
            Task.FromResult(_profiles.FirstOrDefault(p => p.UserId == userId));
        public Task<StudentProfile?> GetByIdAsync(Guid profileId, bool trackChanges = false, CancellationToken cancellationToken = default) =>
            Task.FromResult(_profiles.FirstOrDefault(p => p.Id == profileId));
        public Task<Guid?> GetProfileIdByUserIdAsync(Guid userId, CancellationToken cancellationToken = default) =>
            Task.FromResult(_profiles.Where(p => p.UserId == userId).Select(p => (Guid?)p.Id).FirstOrDefault());
        public Task<List<string>> GetTechnicalSkillNamesAsync(Guid profileId, CancellationToken cancellationToken = default) => Task.FromResult(new List<string>());
        public Task SyncTechnicalSkillsAsync(Guid profileId, List<string> desiredSkills, CancellationToken cancellationToken = default) => Task.CompletedTask;
        public Task<StudentProfile> CreateAsync(StudentProfile profile, CancellationToken cancellationToken = default) { _profiles.Add(profile); return Task.FromResult(profile); }
        public Task<StudentProfile> SaveAsync(StudentProfile profile, CancellationToken cancellationToken = default) => Task.FromResult(profile);
        public Task DeleteAsync(StudentProfile profile, CancellationToken cancellationToken = default) { _profiles.Remove(profile); return Task.CompletedTask; }

        public Task<List<TrainingEvent>> GetEventsAsync(string? statusFilter = null, string? categoryFilter = null, bool ascendingByDate = false, CancellationToken cancellationToken = default)
        {
            var q = _events.AsEnumerable();
            if (!string.IsNullOrWhiteSpace(statusFilter)) q = q.Where(e => e.Status == statusFilter);
            if (!string.IsNullOrWhiteSpace(categoryFilter)) q = q.Where(e => e.Category == categoryFilter);
            q = ascendingByDate ? q.OrderBy(e => e.EventDate) : q.OrderByDescending(e => e.EventDate);
            return Task.FromResult(q.ToList());
        }

        public Task<TrainingEvent?> GetEventByIdAsync(Guid eventId, bool trackChanges = false, CancellationToken cancellationToken = default) =>
            Task.FromResult(_events.FirstOrDefault(e => e.Id == eventId));

        public Task<TrainingEvent> CreateEventAsync(TrainingEvent trainingEvent, CancellationToken cancellationToken = default)
        {
            if (trainingEvent.Id == Guid.Empty) trainingEvent.Id = Guid.NewGuid();
            _events.Add(trainingEvent);
            return Task.FromResult(trainingEvent);
        }

        public Task<TrainingEvent> SaveEventAsync(TrainingEvent trainingEvent, CancellationToken cancellationToken = default) => Task.FromResult(trainingEvent);

        public Task<List<TrainingEventRegistration>> GetAllRegistrationsAsync(CancellationToken cancellationToken = default) =>
            Task.FromResult(_regs.ToList());

        public Task<List<TrainingEventRegistration>> GetRegistrationsByEventIdAsync(Guid eventId, CancellationToken cancellationToken = default) =>
            Task.FromResult(_regs.Where(r => r.EventId == eventId).OrderByDescending(r => r.RegisteredAt).ToList());

        public Task<List<TrainingEventRegistration>> GetRegistrationsByProfileIdAsync(Guid profileId, CancellationToken cancellationToken = default) =>
            Task.FromResult(_regs.Where(r => r.ProfileId == profileId).OrderByDescending(r => r.RegisteredAt).ToList());

        public Task<TrainingEventRegistration?> GetRegistrationByIdAsync(Guid registrationId, bool trackChanges = false, CancellationToken cancellationToken = default) =>
            Task.FromResult(_regs.FirstOrDefault(r => r.Id == registrationId));

        public Task<TrainingEventRegistration?> GetRegistrationByEventAndProfileAsync(Guid eventId, Guid profileId, bool trackChanges = false, CancellationToken cancellationToken = default) =>
            Task.FromResult(_regs.FirstOrDefault(r => r.EventId == eventId && r.ProfileId == profileId));

        public Task<TrainingEventRegistration> CreateRegistrationAsync(TrainingEventRegistration registration, CancellationToken cancellationToken = default)
        {
            if (registration.Id == Guid.Empty) registration.Id = Guid.NewGuid();
            registration.Event = _events.First(e => e.Id == registration.EventId);
            _regs.Add(registration);
            return Task.FromResult(registration);
        }

        public Task<TrainingEventRegistration> SaveRegistrationAsync(TrainingEventRegistration registration, CancellationToken cancellationToken = default) => Task.FromResult(registration);

        public Task<Dictionary<Guid, StudentProfile>> GetProfileMapAsync(CancellationToken cancellationToken = default) =>
            Task.FromResult(_profiles.ToDictionary(p => p.Id, p => p));
    }
}
