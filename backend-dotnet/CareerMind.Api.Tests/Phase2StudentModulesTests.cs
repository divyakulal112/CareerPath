using System.IdentityModel.Tokens.Jwt;
using System.Net;
using System.Net.Http.Headers;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using CareerMind.Api.Interfaces;
using CareerMind.Api.Models;
using CareerMind.Api.Services;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.IdentityModel.Tokens;

namespace CareerMind.Api.Tests;

public sealed class Phase2StudentModulesTests : IDisposable
{
    private const string TestIssuer = "https://test-project.supabase.co/auth/v1";
    private const string TestAudience = "authenticated";

    private readonly ECDsa _ecdsa = ECDsa.Create(ECCurve.NamedCurves.nistP256);
    private readonly InMemoryStore _store = new();
    private readonly Guid _studentAUserId = Guid.NewGuid();
    private readonly Guid _studentBUserId = Guid.NewGuid();
    private readonly Guid _adminUserId = Guid.NewGuid();
    private readonly WebApplicationFactory<Program> _factory;

    public Phase2StudentModulesTests()
    {
        var signingKey = new ECDsaSecurityKey(_ecdsa) { KeyId = "phase2-test-kid" };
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
            var token = CreateToken(userId.Value);
            client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        }

        return client;
    }

    private string CreateToken(Guid userId)
    {
        var key = new ECDsaSecurityKey(_ecdsa) { KeyId = "phase2-test-kid" };
        var creds = new SigningCredentials(key, SecurityAlgorithms.EcdsaSha256);
        var now = DateTime.UtcNow;
        var token = new JwtSecurityToken(
            issuer: TestIssuer,
            audience: TestAudience,
            claims:
            [
                new Claim("sub", userId.ToString()),
                new Claim("email", "student@careermind.edu"),
                new Claim("role", "authenticated")
            ],
            notBefore: now.AddMinutes(-1),
            expires: now.AddMinutes(15),
            signingCredentials: creds);

        return new JwtSecurityTokenHandler().WriteToken(token);
    }

    private static StringContent JsonBody(object payload) =>
        new(JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json");

    [Fact]
    public async Task Unauthenticated_And_Admin_Requests_AreBlockedOnAllFiveModules()
    {
        var anon = CreateClientFor(null);
        var admin = CreateClientFor(_adminUserId);

        foreach (var path in new[]
        {
            "/api/profiles/me",
            "/api/skills/me",
            "/api/goals/me",
            "/api/roadmap-tasks/me",
            "/api/applications/me"
        })
        {
            var r401 = await anon.GetAsync(path);
            Assert.Equal(HttpStatusCode.Unauthorized, r401.StatusCode);

            var r403 = await admin.GetAsync(path);
            Assert.Equal(HttpStatusCode.Forbidden, r403.StatusCode);
        }
    }

    [Fact]
    public async Task Profiles_Crud_Validation_And_CrossStudentIsolation()
    {
        var studentA = CreateClientFor(_studentAUserId);
        var studentB = CreateClientFor(_studentBUserId);

        // Initial profile is null
        var emptyResp = await studentA.GetAsync("/api/profiles/me");
        Assert.Equal(HttpStatusCode.OK, emptyResp.StatusCode);
        using (var doc = JsonDocument.Parse(await emptyResp.Content.ReadAsStringAsync()))
        {
            Assert.Equal("No profile created yet.", doc.RootElement.GetProperty("message").GetString());
            Assert.Equal(JsonValueKind.Null, doc.RootElement.GetProperty("data").ValueKind);
        }

        // Validation error (invalid graduation year)
        var badResp = await studentA.PostAsync("/api/profiles", JsonBody(new
        {
            course = "B.Tech",
            specialization = "CS",
            graduation_year = 1900,
            target_role = "Backend Engineer"
        }));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, badResp.StatusCode);

        // Create profile with technical_skills
        var createResp = await studentA.PostAsync("/api/profiles", JsonBody(new
        {
            full_name = "Ananya Verma",
            course = "B.Tech",
            specialization = "Computer Science",
            graduation_year = 2026,
            target_role = "Backend Engineer",
            interests = new[] { "Distributed Systems", "distributed systems" },
            technical_skills = new[] { "C#", "PostgreSQL" }
        }));
        Assert.Equal(HttpStatusCode.Created, createResp.StatusCode);

        string profileAId;
        using (var doc = JsonDocument.Parse(await createResp.Content.ReadAsStringAsync()))
        {
            var data = doc.RootElement.GetProperty("data");
            profileAId = data.GetProperty("id").GetString()!;
            Assert.Equal("Ananya Verma", data.GetProperty("full_name").GetString());
            Assert.Equal(1, data.GetProperty("interests").GetArrayLength());
            Assert.Equal(2, data.GetProperty("technical_skills").GetArrayLength());
        }

        // Duplicate create returns 409 Conflict
        var dupResp = await studentA.PostAsync("/api/profiles", JsonBody(new
        {
            course = "B.Tech",
            specialization = "CS",
            graduation_year = 2026,
            target_role = "Backend Engineer"
        }));
        Assert.Equal(HttpStatusCode.Conflict, dupResp.StatusCode);

        // Empty PATCH returns 400
        var emptyPatch = await studentA.PatchAsync("/api/profiles/me", JsonBody(new { }));
        Assert.Equal(HttpStatusCode.BadRequest, emptyPatch.StatusCode);

        // Cross-student isolation: Student B cannot read, update, or delete Student A's profile
        Assert.Equal(HttpStatusCode.Forbidden, (await studentB.GetAsync($"/api/profiles/{profileAId}")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await studentB.PatchAsync($"/api/profiles/{profileAId}", JsonBody(new { target_role = "Hacked" }))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await studentB.DeleteAsync($"/api/profiles/{profileAId}")).StatusCode);

        // Missing profile returns 404
        Assert.Equal(HttpStatusCode.NotFound, (await studentA.GetAsync($"/api/profiles/{Guid.NewGuid()}")).StatusCode);

        // Owner update & delete succeed
        var patchResp = await studentA.PatchAsync("/api/profiles/me", JsonBody(new { target_role = "Staff Engineer" }));
        Assert.Equal(HttpStatusCode.OK, patchResp.StatusCode);
        using (var doc = JsonDocument.Parse(await patchResp.Content.ReadAsStringAsync()))
        {
            Assert.Equal("Staff Engineer", doc.RootElement.GetProperty("data").GetProperty("target_role").GetString());
        }

        var delResp = await studentA.DeleteAsync($"/api/profiles/{profileAId}");
        Assert.Equal(HttpStatusCode.OK, delResp.StatusCode);
        using (var doc = JsonDocument.Parse(await delResp.Content.ReadAsStringAsync()))
        {
            Assert.Equal(profileAId, doc.RootElement.GetProperty("deleted_id").GetString());
        }
    }

    [Fact]
    public async Task Skills_Goals_RoadmapTasks_And_Applications_EndToEnd_And_Isolation()
    {
        var studentA = CreateClientFor(_studentAUserId);
        var studentB = CreateClientFor(_studentBUserId);

        // Create profiles for both students
        var profA = await CreateProfileAsync(studentA, "Student A");
        _ = await CreateProfileAsync(studentB, "Student B");

        // --- SKILLS ---
        var skillResp = await studentA.PostAsync("/api/skills", JsonBody(new
        {
            skill_name = "ASP.NET Core",
            category = "Technical",
            proficiency = "Advanced",
            description = "Web APIs"
        }));
        Assert.Equal(HttpStatusCode.Created, skillResp.StatusCode);
        string skillId;
        using (var doc = JsonDocument.Parse(await skillResp.Content.ReadAsStringAsync()))
        {
            skillId = doc.RootElement.GetProperty("data").GetProperty("id").GetString()!;
        }

        // Duplicate skill (case-insensitive) -> 409
        Assert.Equal(HttpStatusCode.Conflict, (await studentA.PostAsync("/api/skills", JsonBody(new
        {
            skill_name = "asp.net core",
            category = "Technical",
            proficiency = "Beginner"
        }))).StatusCode);

        // Invalid category -> 422
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await studentA.PostAsync("/api/skills", JsonBody(new
        {
            skill_name = "Docker",
            category = "InvalidCategory",
            proficiency = "Beginner"
        }))).StatusCode);

        // Cross-student skill access blocked (403)
        Assert.Equal(HttpStatusCode.Forbidden, (await studentB.GetAsync($"/api/skills/{profA}")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await studentB.PatchAsync($"/api/skills/{skillId}", JsonBody(new { proficiency = "Beginner" }))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await studentB.DeleteAsync($"/api/skills/{skillId}")).StatusCode);

        // --- CAREER GOALS & ROADMAP TASKS ---
        var goalResp = await studentA.PostAsync("/api/goals", JsonBody(new
        {
            target_role = "Cloud Architect",
            industry = "Technology",
            description = "Design resilient cloud systems",
            target_date = "2026-12-31",
            priority = "High",
            status = "In Progress"
        }));
        Assert.Equal(HttpStatusCode.Created, goalResp.StatusCode);
        string goalId;
        using (var doc = JsonDocument.Parse(await goalResp.Content.ReadAsStringAsync()))
        {
            goalId = doc.RootElement.GetProperty("data").GetProperty("id").GetString()!;
            Assert.Equal("2026-12-31", doc.RootElement.GetProperty("data").GetProperty("target_date").GetString());
        }

        // Duplicate target_role -> 409
        Assert.Equal(HttpStatusCode.Conflict, (await studentA.PostAsync("/api/goals", JsonBody(new
        {
            target_role = "cloud architect",
            industry = "Tech",
            description = "Dup",
            target_date = "2026-12-31"
        }))).StatusCode);

        // Create roadmap task under owned goal
        var taskResp = await studentA.PostAsync("/api/roadmap-tasks", JsonBody(new
        {
            goal_id = goalId,
            title = "Complete Kubernetes Fundamentals",
            category = "Learning & Courses",
            duration = "2 weeks",
            status = "Not Started"
        }));
        Assert.Equal(HttpStatusCode.Created, taskResp.StatusCode);
        string taskId;
        using (var doc = JsonDocument.Parse(await taskResp.Content.ReadAsStringAsync()))
        {
            taskId = doc.RootElement.GetProperty("data").GetProperty("id").GetString()!;
        }

        // Cross-student goal & task isolation (403)
        Assert.Equal(HttpStatusCode.Forbidden, (await studentB.PatchAsync($"/api/goals/{goalId}", JsonBody(new { status = "Completed" }))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await studentB.GetAsync($"/api/roadmap-tasks/me?goal_id={goalId}")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await studentB.PostAsync("/api/roadmap-tasks", JsonBody(new
        {
            goal_id = goalId,
            title = "Unauthorized task",
            category = "Networking",
            duration = "1 day"
        }))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await studentB.PatchAsync($"/api/roadmap-tasks/{taskId}", JsonBody(new { status = "Completed" }))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await studentB.DeleteAsync($"/api/roadmap-tasks/{taskId}")).StatusCode);

        // --- APPLICATIONS ---
        var badUrlResp = await studentA.PostAsync("/api/applications", JsonBody(new
        {
            title = "SWE Intern",
            source_url = "javascript:alert(1)"
        }));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, badUrlResp.StatusCode);

        var appResp = await studentA.PostAsync("/api/applications", JsonBody(new
        {
            external_opportunity_id = "y4w-9001",
            source = "Youth4Work",
            source_url = "https://example.com/jobs/9001",
            title = "Backend Intern",
            company = "Acme Corp",
            status = "Applied",
            applied_date = "2026-12-20",
            skills = new[] { "C#", "c#" }
        }));
        Assert.Equal(HttpStatusCode.Created, appResp.StatusCode);
        string appId;
        using (var doc = JsonDocument.Parse(await appResp.Content.ReadAsStringAsync()))
        {
            var data = doc.RootElement.GetProperty("data");
            appId = data.GetProperty("id").GetString()!;
            Assert.Equal("2026-12-20", data.GetProperty("applied_date").GetString());
            Assert.Equal(1, data.GetProperty("skills").GetArrayLength());
        }

        // Duplicate external opportunity -> 409
        Assert.Equal(HttpStatusCode.Conflict, (await studentA.PostAsync("/api/applications", JsonBody(new
        {
            external_opportunity_id = "y4w-9001",
            source = "Youth4Work",
            title = "Backend Intern"
        }))).StatusCode);

        // Cross-student application access returns 404 (matching FastAPI non-leaking 404)
        Assert.Equal(HttpStatusCode.NotFound, (await studentB.PatchAsync($"/api/applications/{appId}", JsonBody(new { status = "Offer" }))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await studentB.DeleteAsync($"/api/applications/{appId}")).StatusCode);

        // Partial PATCH clears applied_date when explicitly null and updates status
        var appPatch = await studentA.PatchAsync($"/api/applications/{appId}", JsonBody(new
        {
            status = "Interview",
            applied_date = (string?)null
        }));
        Assert.Equal(HttpStatusCode.OK, appPatch.StatusCode);
        using (var doc = JsonDocument.Parse(await appPatch.Content.ReadAsStringAsync()))
        {
            var data = doc.RootElement.GetProperty("data");
            Assert.Equal("Interview", data.GetProperty("status").GetString());
            Assert.Equal(JsonValueKind.Null, data.GetProperty("applied_date").ValueKind);
        }

        // Filtered list returns the updated record
        var filteredApps = await studentA.GetAsync("/api/applications/me?status=Interview");
        Assert.Equal(HttpStatusCode.OK, filteredApps.StatusCode);
        using (var doc = JsonDocument.Parse(await filteredApps.Content.ReadAsStringAsync()))
        {
            Assert.Equal(1, doc.RootElement.GetProperty("data").GetArrayLength());
        }

        // Deleting goal cascades its roadmap tasks
        var delGoal = await studentA.DeleteAsync($"/api/goals/{goalId}");
        Assert.Equal(HttpStatusCode.OK, delGoal.StatusCode);
        var tasksAfterDelete = await studentA.GetAsync("/api/roadmap-tasks/me");
        using (var doc = JsonDocument.Parse(await tasksAfterDelete.Content.ReadAsStringAsync()))
        {
            Assert.Equal(0, doc.RootElement.GetProperty("data").GetArrayLength());
        }
    }

    private static async Task<string> CreateProfileAsync(HttpClient client, string fullName)
    {
        var resp = await client.PostAsync("/api/profiles", JsonBody(new
        {
            full_name = fullName,
            course = "B.Tech",
            specialization = "CS",
            graduation_year = 2026,
            target_role = "Software Engineer"
        }));
        resp.EnsureSuccessStatusCode();
        using var doc = JsonDocument.Parse(await resp.Content.ReadAsStringAsync());
        return doc.RootElement.GetProperty("data").GetProperty("id").GetString()!;
    }

    private sealed class DictRoleResolver(IReadOnlyDictionary<Guid, string?> map) : IUserRoleResolver
    {
        public Task<string?> ResolveRoleAsync(Guid userId, CancellationToken cancellationToken = default) =>
            Task.FromResult(map.TryGetValue(userId, out var r) ? r : null);
    }

    private sealed class InMemoryStore :
        IProfileRepository,
        ISkillRepository,
        ICareerGoalRepository,
        IApplicationRepository
    {
        private readonly List<StudentProfile> _profiles = [];
        private readonly List<StudentSkill> _skills = [];
        private readonly List<CareerGoal> _goals = [];
        private readonly List<RoadmapTask> _tasks = [];
        private readonly List<StudentApplication> _apps = [];

        public Task<StudentProfile?> GetByUserIdAsync(Guid userId, bool trackChanges = false, CancellationToken cancellationToken = default) =>
            Task.FromResult(_profiles.Where(p => p.UserId == userId).OrderByDescending(p => p.CreatedAt).FirstOrDefault());

        Task<StudentProfile?> IProfileRepository.GetByIdAsync(Guid profileId, bool trackChanges, CancellationToken cancellationToken) =>
            Task.FromResult(_profiles.FirstOrDefault(p => p.Id == profileId));

        public Task<Guid?> GetProfileIdByUserIdAsync(Guid userId, CancellationToken cancellationToken = default) =>
            Task.FromResult(_profiles.Where(p => p.UserId == userId).OrderByDescending(p => p.CreatedAt).Select(p => (Guid?)p.Id).FirstOrDefault());

        public Task<List<string>> GetTechnicalSkillNamesAsync(Guid profileId, CancellationToken cancellationToken = default) =>
            Task.FromResult(_skills.Where(s => s.ProfileId == profileId && s.Category == "Technical").Select(s => s.SkillName).ToList());

        public Task SyncTechnicalSkillsAsync(Guid profileId, List<string> desiredSkills, CancellationToken cancellationToken = default)
        {
            _skills.RemoveAll(s => s.ProfileId == profileId && s.Category == "Technical" && !desiredSkills.Contains(s.SkillName, StringComparer.OrdinalIgnoreCase));
            foreach (var name in desiredSkills)
            {
                if (!_skills.Any(s => s.ProfileId == profileId && s.Category == "Technical" && string.Equals(s.SkillName, name, StringComparison.OrdinalIgnoreCase)))
                {
                    _skills.Add(new StudentSkill
                    {
                        Id = Guid.NewGuid(),
                        ProfileId = profileId,
                        SkillName = name,
                        Category = "Technical",
                        Proficiency = "Intermediate",
                        CreatedAt = DateTime.UtcNow
                    });
                }
            }
            return Task.CompletedTask;
        }

        public Task<StudentProfile> CreateAsync(StudentProfile profile, CancellationToken cancellationToken = default)
        {
            if (profile.Id == Guid.Empty) profile.Id = Guid.NewGuid();
            _profiles.Add(profile);
            return Task.FromResult(profile);
        }

        public Task<StudentProfile> SaveAsync(StudentProfile profile, CancellationToken cancellationToken = default) => Task.FromResult(profile);

        public Task DeleteAsync(StudentProfile profile, CancellationToken cancellationToken = default)
        {
            _profiles.Remove(profile);
            return Task.CompletedTask;
        }

        public Task<List<StudentSkill>> GetByProfileIdAsync(Guid profileId, CancellationToken cancellationToken = default) =>
            Task.FromResult(_skills.Where(s => s.ProfileId == profileId).OrderByDescending(s => s.CreatedAt).ToList());

        Task<StudentSkill?> ISkillRepository.GetByIdAsync(Guid skillId, bool trackChanges, CancellationToken cancellationToken) =>
            Task.FromResult(_skills.FirstOrDefault(s => s.Id == skillId));

        public Task<bool> ExistsDuplicateNameAsync(Guid profileId, string skillName, Guid? excludeSkillId = null, CancellationToken cancellationToken = default) =>
            Task.FromResult(_skills.Any(s => s.ProfileId == profileId && s.Id != excludeSkillId && string.Equals(s.SkillName.Trim(), skillName.Trim(), StringComparison.OrdinalIgnoreCase)));

        public Task<StudentSkill> CreateAsync(StudentSkill skill, CancellationToken cancellationToken = default)
        {
            if (skill.Id == Guid.Empty) skill.Id = Guid.NewGuid();
            _skills.Add(skill);
            return Task.FromResult(skill);
        }

        public Task<StudentSkill> SaveAsync(StudentSkill skill, CancellationToken cancellationToken = default) => Task.FromResult(skill);

        public Task DeleteAsync(StudentSkill skill, CancellationToken cancellationToken = default)
        {
            _skills.Remove(skill);
            return Task.CompletedTask;
        }

        public Task<List<CareerGoal>> GetGoalsByProfileIdAsync(Guid profileId, CancellationToken cancellationToken = default) =>
            Task.FromResult(_goals.Where(g => g.ProfileId == profileId).OrderByDescending(g => g.CreatedAt).ToList());

        public Task<CareerGoal?> GetGoalByIdAsync(Guid goalId, bool trackChanges = false, CancellationToken cancellationToken = default) =>
            Task.FromResult(_goals.FirstOrDefault(g => g.Id == goalId));

        public Task<bool> ExistsDuplicateTargetRoleAsync(Guid profileId, string targetRole, Guid? excludeGoalId = null, CancellationToken cancellationToken = default) =>
            Task.FromResult(_goals.Any(g => g.ProfileId == profileId && g.Id != excludeGoalId && string.Equals(g.TargetRole.Trim(), targetRole.Trim(), StringComparison.OrdinalIgnoreCase)));

        public Task<CareerGoal> CreateGoalAsync(CareerGoal goal, CancellationToken cancellationToken = default)
        {
            if (goal.Id == Guid.Empty) goal.Id = Guid.NewGuid();
            _goals.Add(goal);
            return Task.FromResult(goal);
        }

        public Task<CareerGoal> SaveGoalAsync(CareerGoal goal, CancellationToken cancellationToken = default) => Task.FromResult(goal);

        public Task DeleteGoalWithTasksAsync(CareerGoal goal, CancellationToken cancellationToken = default)
        {
            _tasks.RemoveAll(t => t.GoalId == goal.Id);
            _goals.Remove(goal);
            return Task.CompletedTask;
        }

        public Task<List<RoadmapTask>> GetTasksByGoalIdAsync(Guid goalId, CancellationToken cancellationToken = default) =>
            Task.FromResult(_tasks.Where(t => t.GoalId == goalId).OrderBy(t => t.CreatedAt).ToList());

        public Task<List<RoadmapTask>> GetTasksByProfileIdAsync(Guid profileId, CancellationToken cancellationToken = default)
        {
            var goalIds = _goals.Where(g => g.ProfileId == profileId).Select(g => g.Id).ToHashSet();
            return Task.FromResult(_tasks.Where(t => t.GoalId.HasValue && goalIds.Contains(t.GoalId.Value)).OrderBy(t => t.CreatedAt).ToList());
        }

        public Task<RoadmapTask?> GetTaskByIdWithGoalAsync(Guid taskId, bool trackChanges = false, CancellationToken cancellationToken = default)
        {
            var task = _tasks.FirstOrDefault(t => t.Id == taskId);
            if (task is not null)
            {
                task.Goal = _goals.FirstOrDefault(g => g.Id == task.GoalId);
            }
            return Task.FromResult(task);
        }

        public Task<RoadmapTask> CreateTaskAsync(RoadmapTask task, CancellationToken cancellationToken = default)
        {
            if (task.Id == Guid.Empty) task.Id = Guid.NewGuid();
            _tasks.Add(task);
            return Task.FromResult(task);
        }

        public Task<RoadmapTask> SaveTaskAsync(RoadmapTask task, CancellationToken cancellationToken = default) => Task.FromResult(task);

        public Task DeleteTaskAsync(RoadmapTask task, CancellationToken cancellationToken = default)
        {
            _tasks.Remove(task);
            return Task.CompletedTask;
        }

        public Task<List<StudentApplication>> GetByProfileIdAsync(Guid profileId, string? statusFilter = null, CancellationToken cancellationToken = default) =>
            Task.FromResult(_apps.Where(a => a.ProfileId == profileId && (statusFilter == null || a.Status == statusFilter)).OrderByDescending(a => a.UpdatedAt).ToList());

        public Task<StudentApplication?> GetOwnedByIdAsync(Guid applicationId, Guid profileId, bool trackChanges = false, CancellationToken cancellationToken = default) =>
            Task.FromResult(_apps.FirstOrDefault(a => a.Id == applicationId && a.ProfileId == profileId));

        public Task<bool> ExistsExternalOpportunityAsync(Guid profileId, string source, string externalOpportunityId, CancellationToken cancellationToken = default) =>
            Task.FromResult(_apps.Any(a => a.ProfileId == profileId && a.Source == source && a.ExternalOpportunityId == externalOpportunityId));

        public Task<StudentApplication> CreateAsync(StudentApplication application, CancellationToken cancellationToken = default)
        {
            if (application.Id == Guid.Empty) application.Id = Guid.NewGuid();
            _apps.Add(application);
            return Task.FromResult(application);
        }

        public Task<StudentApplication> SaveAsync(StudentApplication application, CancellationToken cancellationToken = default) => Task.FromResult(application);

        public Task DeleteAsync(StudentApplication application, CancellationToken cancellationToken = default)
        {
            _apps.Remove(application);
            return Task.CompletedTask;
        }
    }
}
