using System.IdentityModel.Tokens.Jwt;
using System.Net;
using System.Net.Http.Headers;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using CareerMind.Api.Interfaces;
using CareerMind.Api.Middleware;
using CareerMind.Api.Models;
using CareerMind.Api.Services;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;

namespace CareerMind.Api.Tests;

public sealed class Phase3EngagementAndDiscoveryTests : IDisposable
{
    private const string TestIssuer = "https://test-project.supabase.co/auth/v1";
    private const string TestAudience = "authenticated";

    private readonly ECDsa _ecdsa = ECDsa.Create(ECCurve.NamedCurves.nistP256);
    private readonly InMemoryPhase3Store _store = new();
    private readonly MockHttpMessageHandler _youth4WorkHandler = new();
    private readonly Guid _studentAUserId = Guid.NewGuid();
    private readonly Guid _studentBUserId = Guid.NewGuid();
    private readonly Guid _adminUserId = Guid.NewGuid();
    private readonly WebApplicationFactory<Program> _factory;

    public Phase3EngagementAndDiscoveryTests()
    {
        var signingKey = new ECDsaSecurityKey(_ecdsa) { KeyId = "phase3-test-kid" };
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

                services.RemoveAll<ISkillRepository>();
                services.AddSingleton<ISkillRepository>(_store);

                services.RemoveAll<ICareerGoalRepository>();
                services.AddSingleton<ICareerGoalRepository>(_store);

                services.RemoveAll<IApplicationRepository>();
                services.AddSingleton<IApplicationRepository>(_store);

                services.RemoveAll<IAchievementRepository>();
                services.AddSingleton<IAchievementRepository>(_store);

                services.RemoveAll<INotificationRepository>();
                services.AddSingleton<INotificationRepository>(_store);

                services.RemoveAll<IOpportunityRepository>();
                services.AddSingleton<IOpportunityRepository>(_store);

                services.RemoveAll<IYouth4WorkClient>();
                services.AddSingleton<IYouth4WorkClient>(_ => new Youth4WorkClient(
                    new HttpClient(_youth4WorkHandler),
                    Options.Create(new Youth4WorkOptions
                    {
                        SearchJobsUrl = "https://mock.youth4work.test/search_jobs",
                        TimeoutSeconds = 5
                    })));
            });
        });
    }

    public void Dispose()
    {
        _factory.Dispose();
        _ecdsa.Dispose();
        _youth4WorkHandler.Dispose();
    }

    private HttpClient CreateClientFor(Guid? userId)
    {
        var client = _factory.CreateClient();
        if (userId.HasValue)
        {
            var key = new ECDsaSecurityKey(_ecdsa) { KeyId = "phase3-test-kid" };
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

    [Fact]
    public async Task CareerOverview_IsPublic_AndMatchesFastApiContract()
    {
        var anon = CreateClientFor(null);
        var resp = await anon.GetAsync("/api/career");
        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);

        using var doc = JsonDocument.Parse(await resp.Content.ReadAsStringAsync());
        Assert.Contains("CareerMind API is connected", doc.RootElement.GetProperty("message").GetString());
        var features = doc.RootElement.GetProperty("features").EnumerateArray().Select(e => e.GetString()).ToList();
        Assert.Equal(3, features.Count);
        Assert.Contains("Student Profile Management", features);
    }

    [Fact]
    public async Task ProtectedPhase3Endpoints_EnforceAuthAndStudentRole()
    {
        var anon = CreateClientFor(null);
        var admin = CreateClientFor(_adminUserId);

        foreach (var path in new[] { "/api/achievements/me", "/api/notifications/me", "/api/opportunities" })
        {
            Assert.Equal(HttpStatusCode.Unauthorized, (await anon.GetAsync(path)).StatusCode);
            Assert.Equal(HttpStatusCode.Forbidden, (await admin.GetAsync(path)).StatusCode);
        }
    }

    [Fact]
    public async Task Achievements_And_Notifications_EnforceOwnership_Deadlines_And_Validation()
    {
        var studentA = CreateClientFor(_studentAUserId);
        var studentB = CreateClientFor(_studentBUserId);

        // Student without profile gets 18 milestones, 0 unlocked
        var emptyAch = await studentB.GetAsync("/api/achievements/me");
        Assert.Equal(HttpStatusCode.OK, emptyAch.StatusCode);
        using (var doc = JsonDocument.Parse(await emptyAch.Content.ReadAsStringAsync()))
        {
            var summary = doc.RootElement.GetProperty("data").GetProperty("summary");
            Assert.Equal(18, summary.GetProperty("total_count").GetInt32());
            Assert.Equal(0, summary.GetProperty("unlocked_count").GetInt32());
        }

        // Seed Student A profile + 1 skill + upcoming deadline goal (due in 2 days)
        var profileA = new StudentProfile
        {
            Id = Guid.NewGuid(),
            UserId = _studentAUserId,
            FullName = "Riya Patel",
            Course = "B.Tech",
            Specialization = "CS",
            GraduationYear = 2026,
            TargetRole = "Backend Engineer",
            Interests = ["APIs"],
            CreatedAt = DateTime.UtcNow
        };
        _store.SeedProfile(profileA);
        _store.SeedSkill(new StudentSkill
        {
            Id = Guid.NewGuid(),
            ProfileId = profileA.Id,
            SkillName = "C#",
            Category = "Technical",
            Proficiency = "Advanced",
            CreatedAt = DateTime.UtcNow
        });
        _store.SeedGoal(new CareerGoal
        {
            Id = Guid.NewGuid(),
            ProfileId = profileA.Id,
            TargetRole = "Backend Engineer",
            TargetDate = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(2)),
            Status = "In Progress",
            CreatedAt = DateTime.UtcNow
        });

        // First achievements call unlocks profile_complete, first_skill, advanced_skill, first_career_goal
        var achResp1 = await studentA.GetAsync("/api/achievements/me");
        Assert.Equal(HttpStatusCode.OK, achResp1.StatusCode);
        using (var doc = JsonDocument.Parse(await achResp1.Content.ReadAsStringAsync()))
        {
            var summary = doc.RootElement.GetProperty("data").GetProperty("summary");
            Assert.Equal(4, summary.GetProperty("unlocked_count").GetInt32());
            Assert.Equal(4, summary.GetProperty("newly_unlocked_count").GetInt32());
        }

        // Second call is idempotent (newly_unlocked_count == 0)
        var achResp2 = await studentA.GetAsync("/api/achievements/me");
        using (var doc = JsonDocument.Parse(await achResp2.Content.ReadAsStringAsync()))
        {
            Assert.Equal(0, doc.RootElement.GetProperty("data").GetProperty("summary").GetProperty("newly_unlocked_count").GetInt32());
        }

        // Notifications listing syncs upcoming goal deadline + returns achievement notifications
        var notifResp = await studentA.GetAsync("/api/notifications/me");
        Assert.Equal(HttpStatusCode.OK, notifResp.StatusCode);
        string firstNotifId;
        using (var doc = JsonDocument.Parse(await notifResp.Content.ReadAsStringAsync()))
        {
            var data = doc.RootElement.GetProperty("data");
            Assert.Equal(5, data.GetProperty("total_count").GetInt32());
            Assert.Equal(5, data.GetProperty("unread_count").GetInt32());
            firstNotifId = data.GetProperty("notifications")[0].GetProperty("id").GetString()!;
        }

        // Invalid notification_type & limit rejected (422)
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await studentA.GetAsync("/api/notifications/me?notification_type=bogus")).StatusCode);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await studentA.GetAsync("/api/notifications/me?limit=500")).StatusCode);

        // Cross-student isolation: Student B gets 404 on Student A's notification
        Assert.Equal(HttpStatusCode.NotFound, (await studentB.PatchAsync($"/api/notifications/{firstNotifId}/read", null)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await studentB.DeleteAsync($"/api/notifications/{firstNotifId}")).StatusCode);

        // Student A marks one read, marks all read, then deletes one
        var markOne = await studentA.PatchAsync($"/api/notifications/{firstNotifId}/read", null);
        Assert.Equal(HttpStatusCode.OK, markOne.StatusCode);
        using (var doc = JsonDocument.Parse(await markOne.Content.ReadAsStringAsync()))
        {
            Assert.True(doc.RootElement.GetProperty("data").GetProperty("is_read").GetBoolean());
        }

        var markAll = await studentA.PatchAsync("/api/notifications/read-all", null);
        Assert.Equal(HttpStatusCode.OK, markAll.StatusCode);
        using (var doc = JsonDocument.Parse(await markAll.Content.ReadAsStringAsync()))
        {
            Assert.Equal(4, doc.RootElement.GetProperty("updated_count").GetInt32());
            Assert.Equal(0, doc.RootElement.GetProperty("unread_count").GetInt32());
        }

        var delOne = await studentA.DeleteAsync($"/api/notifications/{firstNotifId}");
        Assert.Equal(HttpStatusCode.OK, delOne.StatusCode);
        using (var doc = JsonDocument.Parse(await delOne.Content.ReadAsStringAsync()))
        {
            Assert.Equal(firstNotifId, doc.RootElement.GetProperty("deleted_id").GetString());
        }
    }

    [Fact]
    public async Task Opportunities_MocksYouth4Work_AppliesSkillAliases_AndHandlesUpstreamErrors()
    {
        var studentA = CreateClientFor(_studentAUserId);

        var profileA = new StudentProfile { Id = Guid.NewGuid(), UserId = _studentAUserId, FullName = "Dev" };
        _store.SeedProfile(profileA);
        _store.SeedSkill(new StudentSkill { Id = Guid.NewGuid(), ProfileId = profileA.Id, SkillName = "JS", Category = "Technical", Proficiency = "Intermediate" });
        _store.SeedResumeSkills(profileA.Id, ["k8s", "Java"]);

        // 1. Mock successful Youth4work JSON response
        _youth4WorkHandler.Responder = _ => new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new StringContent(JsonSerializer.Serialize(new
            {
                page = 1,
                pageSize = 2,
                hasMore = true,
                browseAll = "https://www.youth4work.com/jobs",
                results = new object[]
                {
                    new
                    {
                        id = "101",
                        title = "Frontend Intern",
                        company = "TechLabs",
                        city = "Bengaluru",
                        type = "internship",
                        skills = new[] { "JavaScript", "Kubernetes", "React" },
                        url = "https://www.youth4work.com/jobs/101"
                    },
                    new
                    {
                        id = "102",
                        title = "Remote Support",
                        company = "CloudCo",
                        type = "work-from-home",
                        skills = Array.Empty<string>()
                    }
                }
            }), Encoding.UTF8, "application/json")
        };

        var okResp = await studentA.GetAsync("/api/opportunities?query=frontend&city=Bengaluru&type=internship&page=1");
        Assert.Equal(HttpStatusCode.OK, okResp.StatusCode);

        using (var doc = JsonDocument.Parse(await okResp.Content.ReadAsStringAsync()))
        {
            var data = doc.RootElement.GetProperty("data");
            Assert.Equal(2, data.GetProperty("total_returned").GetInt32());
            Assert.True(data.GetProperty("has_more").GetBoolean());

            var first = data.GetProperty("items")[0];
            Assert.Equal("youth4work-101", first.GetProperty("id").GetString());
            Assert.Equal("internship", first.GetProperty("category").GetString());
            // JS -> javascript, k8s -> kubernetes => 2/3 = 67% (ROUND_HALF_UP)
            Assert.Equal(67, first.GetProperty("match_score").GetInt32());
            Assert.Equal("calculated", first.GetProperty("match_status").GetString());
            Assert.Equal(2, first.GetProperty("matched_skill_count").GetInt32());

            var second = data.GetProperty("items")[1];
            Assert.Equal("Remote", second.GetProperty("work_mode").GetString());
            Assert.Equal("insufficient_listing_data", second.GetProperty("match_status").GetString());
        }

        // 2. Query validation errors -> 422
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await studentA.GetAsync("/api/opportunities?type=invalid")).StatusCode);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await studentA.GetAsync("/api/opportunities?page=99")).StatusCode);

        // 3. Upstream 429 -> 429
        _youth4WorkHandler.Responder = _ => new HttpResponseMessage(HttpStatusCode.TooManyRequests);
        Assert.Equal(HttpStatusCode.TooManyRequests, (await studentA.GetAsync("/api/opportunities")).StatusCode);

        // 4. Upstream 500 -> 502
        _youth4WorkHandler.Responder = _ => new HttpResponseMessage(HttpStatusCode.InternalServerError);
        Assert.Equal(HttpStatusCode.BadGateway, (await studentA.GetAsync("/api/opportunities")).StatusCode);

        // 5. Upstream timeout -> 504
        _youth4WorkHandler.Responder = _ => throw new TaskCanceledException("Simulated timeout");
        Assert.Equal(HttpStatusCode.GatewayTimeout, (await studentA.GetAsync("/api/opportunities")).StatusCode);
    }

    private sealed class DictRoleResolver(IReadOnlyDictionary<Guid, string?> map) : IUserRoleResolver
    {
        public Task<string?> ResolveRoleAsync(Guid userId, CancellationToken cancellationToken = default) =>
            Task.FromResult(map.TryGetValue(userId, out var r) ? r : null);
    }

    private sealed class MockHttpMessageHandler : HttpMessageHandler
    {
        public Func<HttpRequestMessage, HttpResponseMessage>? Responder { get; set; }

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            var resp = Responder?.Invoke(request) ?? new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent("""{"results":[]}""", Encoding.UTF8, "application/json")
            };
            return Task.FromResult(resp);
        }
    }

    private sealed class InMemoryPhase3Store :
        IProfileRepository,
        ISkillRepository,
        ICareerGoalRepository,
        IApplicationRepository,
        IAchievementRepository,
        INotificationRepository,
        IOpportunityRepository
    {
        private readonly List<StudentProfile> _profiles = [];
        private readonly List<StudentSkill> _skills = [];
        private readonly List<CareerGoal> _goals = [];
        private readonly List<RoadmapTask> _tasks = [];
        private readonly List<StudentApplication> _apps = [];
        private readonly List<StudentAchievement> _achievements = [];
        private readonly List<StudentNotification> _notifications = [];
        private readonly Dictionary<Guid, List<string>> _resumeSkills = [];

        public void SeedProfile(StudentProfile p) => _profiles.Add(p);
        public void SeedSkill(StudentSkill s) => _skills.Add(s);
        public void SeedGoal(CareerGoal g) => _goals.Add(g);
        public void SeedResumeSkills(Guid profileId, List<string> skills) => _resumeSkills[profileId] = skills;

        public Task<StudentProfile?> GetByUserIdAsync(Guid userId, bool trackChanges = false, CancellationToken cancellationToken = default) =>
            Task.FromResult(_profiles.FirstOrDefault(p => p.UserId == userId));
        Task<StudentProfile?> IProfileRepository.GetByIdAsync(Guid profileId, bool trackChanges, CancellationToken cancellationToken) =>
            Task.FromResult(_profiles.FirstOrDefault(p => p.Id == profileId));
        public Task<Guid?> GetProfileIdByUserIdAsync(Guid userId, CancellationToken cancellationToken = default) =>
            Task.FromResult(_profiles.Where(p => p.UserId == userId).Select(p => (Guid?)p.Id).FirstOrDefault());
        public Task<List<string>> GetTechnicalSkillNamesAsync(Guid profileId, CancellationToken cancellationToken = default) =>
            Task.FromResult(_skills.Where(s => s.ProfileId == profileId && s.Category == "Technical").Select(s => s.SkillName).ToList());
        public Task SyncTechnicalSkillsAsync(Guid profileId, List<string> desiredSkills, CancellationToken cancellationToken = default) => Task.CompletedTask;
        public Task<StudentProfile> CreateAsync(StudentProfile profile, CancellationToken cancellationToken = default) { _profiles.Add(profile); return Task.FromResult(profile); }
        public Task<StudentProfile> SaveAsync(StudentProfile profile, CancellationToken cancellationToken = default) => Task.FromResult(profile);
        public Task DeleteAsync(StudentProfile profile, CancellationToken cancellationToken = default) { _profiles.Remove(profile); return Task.CompletedTask; }

        public Task<List<StudentSkill>> GetByProfileIdAsync(Guid profileId, CancellationToken cancellationToken = default) =>
            Task.FromResult(_skills.Where(s => s.ProfileId == profileId).ToList());
        Task<StudentSkill?> ISkillRepository.GetByIdAsync(Guid skillId, bool trackChanges, CancellationToken cancellationToken) =>
            Task.FromResult(_skills.FirstOrDefault(s => s.Id == skillId));
        public Task<bool> ExistsDuplicateNameAsync(Guid profileId, string skillName, Guid? excludeSkillId = null, CancellationToken cancellationToken = default) => Task.FromResult(false);
        public Task<StudentSkill> CreateAsync(StudentSkill skill, CancellationToken cancellationToken = default) { _skills.Add(skill); return Task.FromResult(skill); }
        public Task<StudentSkill> SaveAsync(StudentSkill skill, CancellationToken cancellationToken = default) => Task.FromResult(skill);
        public Task DeleteAsync(StudentSkill skill, CancellationToken cancellationToken = default) { _skills.Remove(skill); return Task.CompletedTask; }

        public Task<List<CareerGoal>> GetGoalsByProfileIdAsync(Guid profileId, CancellationToken cancellationToken = default) =>
            Task.FromResult(_goals.Where(g => g.ProfileId == profileId).ToList());
        public Task<CareerGoal?> GetGoalByIdAsync(Guid goalId, bool trackChanges = false, CancellationToken cancellationToken = default) =>
            Task.FromResult(_goals.FirstOrDefault(g => g.Id == goalId));
        public Task<bool> ExistsDuplicateTargetRoleAsync(Guid profileId, string targetRole, Guid? excludeGoalId = null, CancellationToken cancellationToken = default) => Task.FromResult(false);
        public Task<CareerGoal> CreateGoalAsync(CareerGoal goal, CancellationToken cancellationToken = default) { _goals.Add(goal); return Task.FromResult(goal); }
        public Task<CareerGoal> SaveGoalAsync(CareerGoal goal, CancellationToken cancellationToken = default) => Task.FromResult(goal);
        public Task DeleteGoalWithTasksAsync(CareerGoal goal, CancellationToken cancellationToken = default) { _goals.Remove(goal); return Task.CompletedTask; }
        public Task<List<RoadmapTask>> GetTasksByGoalIdAsync(Guid goalId, CancellationToken cancellationToken = default) => Task.FromResult(_tasks.Where(t => t.GoalId == goalId).ToList());
        public Task<List<RoadmapTask>> GetTasksByProfileIdAsync(Guid profileId, CancellationToken cancellationToken = default) => Task.FromResult(new List<RoadmapTask>());
        public Task<RoadmapTask?> GetTaskByIdWithGoalAsync(Guid taskId, bool trackChanges = false, CancellationToken cancellationToken = default) => Task.FromResult<RoadmapTask?>(null);
        public Task<RoadmapTask> CreateTaskAsync(RoadmapTask task, CancellationToken cancellationToken = default) { _tasks.Add(task); return Task.FromResult(task); }
        public Task<RoadmapTask> SaveTaskAsync(RoadmapTask task, CancellationToken cancellationToken = default) => Task.FromResult(task);
        public Task DeleteTaskAsync(RoadmapTask task, CancellationToken cancellationToken = default) { _tasks.Remove(task); return Task.CompletedTask; }

        public Task<List<StudentApplication>> GetByProfileIdAsync(Guid profileId, string? statusFilter = null, CancellationToken cancellationToken = default) =>
            Task.FromResult(_apps.Where(a => a.ProfileId == profileId && (statusFilter == null || a.Status == statusFilter)).ToList());
        public Task<StudentApplication?> GetOwnedByIdAsync(Guid applicationId, Guid profileId, bool trackChanges = false, CancellationToken cancellationToken = default) =>
            Task.FromResult(_apps.FirstOrDefault(a => a.Id == applicationId && a.ProfileId == profileId));
        public Task<bool> ExistsExternalOpportunityAsync(Guid profileId, string source, string externalOpportunityId, CancellationToken cancellationToken = default) => Task.FromResult(false);
        public Task<StudentApplication> CreateAsync(StudentApplication application, CancellationToken cancellationToken = default) { _apps.Add(application); return Task.FromResult(application); }
        public Task<StudentApplication> SaveAsync(StudentApplication application, CancellationToken cancellationToken = default) => Task.FromResult(application);
        public Task DeleteAsync(StudentApplication application, CancellationToken cancellationToken = default) { _apps.Remove(application); return Task.CompletedTask; }

        Task<List<StudentAchievement>> IAchievementRepository.GetByProfileIdAsync(Guid profileId, CancellationToken cancellationToken) =>
            Task.FromResult(_achievements.Where(a => a.ProfileId == profileId).ToList());

        public Task<StudentAchievementMetrics> CollectMetricsAsync(StudentProfile profile, CancellationToken cancellationToken = default)
        {
            var skills = _skills.Where(s => s.ProfileId == profile.Id).ToList();
            var goals = _goals.Where(g => g.ProfileId == profile.Id).ToList();
            return Task.FromResult(new StudentAchievementMetrics(
                ProfileFieldsCompleted: Repositories.AchievementRepository.CountProfileCompletedFields(profile),
                SkillsCount: skills.Count,
                SkillCategoriesCount: skills.Select(s => s.Category).Distinct().Count(),
                AdvancedSkillsCount: skills.Count(s => s.Proficiency == "Advanced"),
                CareerGoalsCount: goals.Count,
                CompletedTasksCount: 0,
                AchievedGoalsCount: goals.Count(g => g.Status == "Completed"),
                ResumesCount: 0,
                ResumeAnalysesCount: 0,
                ApplicationsTotal: 0,
                ApplicationsSubmitted: 0,
                ApplicationsInterview: 0,
                ApplicationsOffer: 0,
                CompletedInterviewsCount: 0,
                CompletedInterviewTypesCount: 0));
        }

        public Task<StudentAchievement?> TryCreateAsync(StudentAchievement achievement, CancellationToken cancellationToken = default)
        {
            if (_achievements.Any(a => a.ProfileId == achievement.ProfileId && a.AchievementKey == achievement.AchievementKey))
            {
                return Task.FromResult<StudentAchievement?>(null);
            }
            if (achievement.Id == Guid.Empty) achievement.Id = Guid.NewGuid();
            _achievements.Add(achievement);
            return Task.FromResult<StudentAchievement?>(achievement);
        }

        public Task<(int TotalCount, int UnreadCount)> GetCountsByProfileIdAsync(Guid profileId, CancellationToken cancellationToken = default)
        {
            var owned = _notifications.Where(n => n.ProfileId == profileId).ToList();
            return Task.FromResult((owned.Count, owned.Count(n => !n.IsRead)));
        }

        public Task<List<StudentNotification>> GetByProfileIdAsync(Guid profileId, bool unreadOnly, string? notificationType, int limit, CancellationToken cancellationToken = default)
        {
            var q = _notifications.Where(n => n.ProfileId == profileId);
            if (unreadOnly) q = q.Where(n => !n.IsRead);
            if (!string.IsNullOrWhiteSpace(notificationType)) q = q.Where(n => n.NotificationType == notificationType);
            return Task.FromResult(q.OrderByDescending(n => n.CreatedAt).Take(limit).ToList());
        }

        Task<StudentNotification?> INotificationRepository.GetOwnedByIdAsync(Guid notificationId, Guid profileId, bool trackChanges, CancellationToken cancellationToken) =>
            Task.FromResult(_notifications.FirstOrDefault(n => n.Id == notificationId && n.ProfileId == profileId));

        public Task<StudentNotification?> TryCreateAsync(StudentNotification notification, CancellationToken cancellationToken = default)
        {
            if (!string.IsNullOrWhiteSpace(notification.DedupeKey) &&
                _notifications.Any(n => n.ProfileId == notification.ProfileId && n.DedupeKey == notification.DedupeKey))
            {
                return Task.FromResult<StudentNotification?>(null);
            }
            if (notification.Id == Guid.Empty) notification.Id = Guid.NewGuid();
            _notifications.Add(notification);
            return Task.FromResult<StudentNotification?>(notification);
        }

        public Task<StudentNotification> SaveAsync(StudentNotification notification, CancellationToken cancellationToken = default) => Task.FromResult(notification);

        public Task<int> MarkAllReadAsync(Guid profileId, DateTime readAtUtc, CancellationToken cancellationToken = default)
        {
            var unread = _notifications.Where(n => n.ProfileId == profileId && !n.IsRead).ToList();
            foreach (var n in unread) { n.IsRead = true; n.ReadAt = readAtUtc; }
            return Task.FromResult(unread.Count);
        }

        public Task DeleteAsync(StudentNotification notification, CancellationToken cancellationToken = default)
        {
            _notifications.Remove(notification);
            return Task.CompletedTask;
        }

        public Task<List<string>> GetResumeExtractedSkillsAsync(Guid profileId, CancellationToken cancellationToken = default) =>
            Task.FromResult(_resumeSkills.TryGetValue(profileId, out var s) ? s : []);
    }
}
