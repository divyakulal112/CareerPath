using System.IdentityModel.Tokens.Jwt;
using System.Net;
using System.Net.Http.Headers;
using System.Runtime.CompilerServices;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using CareerMind.Api.DTOs;
using CareerMind.Api.Interfaces;
using CareerMind.Api.Middleware;
using CareerMind.Api.Models;
using CareerMind.Api.Services;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;

namespace CareerMind.Api.Tests;

public sealed class Phase7InterviewAndAdminTests : IDisposable
{
    private const string TestIssuer = "https://test-project.supabase.co/auth/v1";
    private const string TestAudience = "authenticated";

    private readonly ECDsa _ecdsa = ECDsa.Create(ECCurve.NamedCurves.nistP256);
    private readonly InMemoryPhase7Store _store = new();
    private readonly ControllableGeminiInterviewClient _gemini = new();
    private readonly FakeAdminStorageService _storage = new();
    private readonly Guid _studentAUserId = Guid.NewGuid();
    private readonly Guid _studentBUserId = Guid.NewGuid();
    private readonly Guid _adminUserId = Guid.NewGuid();
    private readonly WebApplicationFactory<Program> _factory;

    public Phase7InterviewAndAdminTests()
    {
        var signingKey = new ECDsaSecurityKey(_ecdsa) { KeyId = "phase7-test-kid" };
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

                services.RemoveAll<IInterviewRepository>();
                services.AddSingleton<IInterviewRepository>(_store);

                services.RemoveAll<IGeminiInterviewClient>();
                services.AddSingleton<IGeminiInterviewClient>(_gemini);

                services.RemoveAll<IAdminRepository>();
                services.AddSingleton<IAdminRepository>(_store);

                services.RemoveAll<ISupabaseStorageService>();
                services.AddSingleton<ISupabaseStorageService>(_storage);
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
            var key = new ECDsaSecurityKey(_ecdsa) { KeyId = "phase7-test-kid" };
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
    public async Task Phase7Endpoints_EnforceStudentAndAdminRoleIsolation()
    {
        var anon = CreateClientFor(null);
        var student = CreateClientFor(_studentAUserId);
        var admin = CreateClientFor(_adminUserId);

        // Interview routes are Student-only
        Assert.Equal(HttpStatusCode.Unauthorized, (await anon.GetAsync("/api/interviews/sessions/me")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await admin.GetAsync("/api/interviews/sessions/me")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await admin.PostAsync("/api/interviews/sessions", JsonBody(new { target_role = "Backend Developer" }))).StatusCode);

        // Admin routes are Admin-only
        var someId = Guid.NewGuid();
        foreach (var path in new[]
        {
            "/api/admin/overview",
            "/api/admin/students",
            $"/api/admin/students/{someId}",
            $"/api/admin/students/{someId}/resumes/{someId}/pdf",
            $"/api/admin/students/{someId}/resumes/{someId}/pdf/meta",
            $"/api/admin/students/{someId}/resumes/{someId}/pdf/pages/1"
        })
        {
            Assert.Equal(HttpStatusCode.Unauthorized, (await anon.GetAsync(path)).StatusCode);
            Assert.Equal(HttpStatusCode.Forbidden, (await student.GetAsync(path)).StatusCode);
        }
    }

    [Fact]
    public async Task MockInterviewLifecycle_EnforcesOwnershipValidationEvaluationCompletionAndDeletion()
    {
        _store.SeedProfile(_studentAUserId, "Aarav Sharma", "B.Tech", "CS", 2026, "Backend Developer");
        _store.SeedProfile(_studentBUserId, "Diya Verma", "MCA", "Data Science", 2026, "Data Analyst");

        var studentA = CreateClientFor(_studentAUserId);
        var studentB = CreateClientFor(_studentBUserId);

        // Create session as Student A
        var createResp = await studentA.PostAsync("/api/interviews/sessions", JsonBody(new
        {
            target_role = "Backend Developer",
            interview_type = "Technical",
            difficulty = "Intermediate",
            persona = "Technical Lead",
            question_count = 3
        }));
        Assert.Equal(HttpStatusCode.Created, createResp.StatusCode);
        using var createDoc = JsonDocument.Parse(await createResp.Content.ReadAsStringAsync());
        var sessionId = createDoc.RootElement.GetProperty("data").GetProperty("id").GetGuid();
        Assert.Equal(1, createDoc.RootElement.GetProperty("data").GetProperty("answers").GetArrayLength());

        // Cross-student isolation: Student B cannot view, answer, complete, or delete Student A's session
        Assert.Equal(HttpStatusCode.NotFound, (await studentB.GetAsync($"/api/interviews/sessions/{sessionId}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await studentB.PostAsync($"/api/interviews/sessions/{sessionId}/answers", JsonBody(new { question_order = 1, answer_text = "Cross-student answer attempt" }))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await studentB.PatchAsync($"/api/interviews/sessions/{sessionId}/complete", null)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await studentB.DeleteAsync($"/api/interviews/sessions/{sessionId}")).StatusCode);

        // Answer validation: too short -> 400; out of range (99) -> 400; valid range but missing question (42) -> 404
        Assert.Equal(HttpStatusCode.BadRequest, (await studentA.PostAsync($"/api/interviews/sessions/{sessionId}/answers", JsonBody(new { question_order = 1, answer_text = "hi" }))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await studentA.PostAsync($"/api/interviews/sessions/{sessionId}/answers", JsonBody(new { question_order = 99, answer_text = "Valid length answer for out-of-range order." }))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await studentA.PostAsync($"/api/interviews/sessions/{sessionId}/answers", JsonBody(new { question_order = 42, answer_text = "Valid length answer for missing question." }))).StatusCode);

        // Valid answer submission -> evaluated + next follow-up question generated
        var ansResp = await studentA.PostAsync($"/api/interviews/sessions/{sessionId}/answers", JsonBody(new
        {
            question_order = 1,
            answer_text = "I profiled our PostgreSQL queries with EXPLAIN ANALYZE and added composite indexes to cut latency by 45%."
        }));
        Assert.Equal(HttpStatusCode.OK, ansResp.StatusCode);
        using var ansDoc = JsonDocument.Parse(await ansResp.Content.ReadAsStringAsync());
        Assert.Equal("evaluated", ansDoc.RootElement.GetProperty("data").GetProperty("feedback_status").GetString());
        Assert.Equal(JsonValueKind.Object, ansDoc.RootElement.GetProperty("next_question").ValueKind);
        Assert.True(ansDoc.RootElement.GetProperty("next_question").GetProperty("is_follow_up").GetBoolean());

        // Duplicate answer for same question -> 409 Conflict
        Assert.Equal(HttpStatusCode.Conflict, (await studentA.PostAsync($"/api/interviews/sessions/{sessionId}/answers", JsonBody(new { question_order = 1, answer_text = "Duplicate submission for Q1." }))).StatusCode);

        // Complete session -> overall_feedback persisted & further answers rejected with 400
        var completeResp = await studentA.PatchAsync($"/api/interviews/sessions/{sessionId}/complete", null);
        Assert.Equal(HttpStatusCode.OK, completeResp.StatusCode);
        using var completeDoc = JsonDocument.Parse(await completeResp.Content.ReadAsStringAsync());
        Assert.Equal("Completed", completeDoc.RootElement.GetProperty("data").GetProperty("status").GetString());
        Assert.Equal("Strong practical debugging evidence.", completeDoc.RootElement.GetProperty("data").GetProperty("overall_feedback").GetProperty("summary").GetString());

        Assert.Equal(HttpStatusCode.BadRequest, (await studentA.PostAsync($"/api/interviews/sessions/{sessionId}/answers", JsonBody(new { question_order = 2, answer_text = "Late answer after completion." }))).StatusCode);

        // List & Delete
        using var listDoc = JsonDocument.Parse(await (await studentA.GetAsync("/api/interviews/sessions/me")).Content.ReadAsStringAsync());
        Assert.Equal(1, listDoc.RootElement.GetProperty("data").GetArrayLength());

        var deleteResp = await studentA.DeleteAsync($"/api/interviews/sessions/{sessionId}");
        Assert.Equal(HttpStatusCode.OK, deleteResp.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await studentA.GetAsync($"/api/interviews/sessions/{sessionId}")).StatusCode);
    }

    [Fact]
    public async Task InterviewStreamEndpoint_EmitsNdjsonEventsAndSupportsClientDisconnectCancellation()
    {
        _store.SeedProfile(_studentAUserId, "Meera Nair", "B.Tech", "AI", 2026, "ML Engineer");
        var studentA = CreateClientFor(_studentAUserId);

        _gemini.StreamChunks = ["Welcome! ", "How do you prevent data leakage ", "when evaluating ML models?"];

        var streamResp = await studentA.PostAsync("/api/interviews/sessions/stream", JsonBody(new
        {
            target_role = "ML Engineer",
            interview_type = "Technical",
            difficulty = "Intermediate",
            persona = "Technical Lead",
            question_count = 4
        }));
        Assert.Equal(HttpStatusCode.OK, streamResp.StatusCode);
        Assert.Equal("application/x-ndjson", streamResp.Content.Headers.ContentType?.MediaType);
        Assert.Contains("no-cache", streamResp.Headers.CacheControl?.ToString() ?? string.Empty);

        var body = await streamResp.Content.ReadAsStringAsync();
        var lines = body.Split('\n', StringSplitOptions.RemoveEmptyEntries);
        Assert.True(lines.Length >= 5);

        var types = lines.Select(l => JsonDocument.Parse(l).RootElement.GetProperty("type").GetString()).ToList();
        Assert.Equal("status", types.First());
        Assert.Contains("delta", types);
        Assert.Equal("done", types.Last());

        // Error stream event when Gemini fails mid-stream
        _gemini.StreamShouldThrow = true;
        var errResp = await studentA.PostAsync("/api/interviews/sessions/stream", JsonBody(new
        {
            target_role = "ML Engineer",
            interview_type = "Technical",
            difficulty = "Intermediate",
            persona = "Technical Lead",
            question_count = 4
        }));
        var errBody = await errResp.Content.ReadAsStringAsync();
        var lastErrEvt = JsonDocument.Parse(errBody.Split('\n', StringSplitOptions.RemoveEmptyEntries).Last()).RootElement;
        Assert.Equal("error", lastErrEvt.GetProperty("type").GetString());
        Assert.Equal("GEMINI_TIMEOUT", lastErrEvt.GetProperty("code").GetString());

        // Client disconnect cancellation stops streaming cleanly
        _gemini.StreamShouldThrow = false;
        _gemini.StreamDelayMs = 200;
        using var cts = new CancellationTokenSource(50);
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() =>
            studentA.PostAsync("/api/interviews/sessions/stream", JsonBody(new
            {
                target_role = "ML Engineer",
                interview_type = "Technical",
                difficulty = "Intermediate",
                persona = "Technical Lead",
                question_count = 4
            }), cts.Token));
    }

    [Fact]
    public async Task GeminiInterviewClient_HandlesSuccessFailureTimeoutAndSseParsingSafely()
    {
        var opts = Options.Create(new GeminiOptions
        {
            Provider = "gemini",
            ApiKey = "secret-interview-key",
            Model = "gemini-3.5-flash-lite",
            RequestTimeoutMs = 5000,
            BaseUrl = "https://generativelanguage.googleapis.com/v1beta/models"
        });
        var emptyConfig = new ConfigurationBuilder().Build();

        // 1. Opening question success + header check + no thinkingConfig
        string? capturedHeader = null;
        string? capturedBody = null;
        Uri? capturedUri = null;
        var successClient = new GeminiInterviewClient(
            new HttpClient(new StubHttpMessageHandler(async (req, ct) =>
            {
                capturedHeader = req.Headers.TryGetValues("x-goog-api-key", out var v) ? v.FirstOrDefault() : null;
                capturedUri = req.RequestUri;
                capturedBody = await req.Content!.ReadAsStringAsync(ct);
                return new HttpResponseMessage(HttpStatusCode.OK)
                {
                    Content = new StringContent("""{"candidates":[{"content":{"parts":[{"text":"Welcome! Walk me through a production bug you solved recently?"}]}}]}""", Encoding.UTF8, "application/json")
                };
            })),
            opts, emptyConfig, NullLogger<GeminiInterviewClient>.Instance);

        var (cat, qText, err) = await successClient.GenerateOpeningQuestionAsync("Backend Developer", "Technical", "Intermediate", "Technical Lead", null, null, null);
        Assert.Null(err);
        Assert.Equal("Technical", cat);
        Assert.Contains("production bug", qText!);
        Assert.Equal("secret-interview-key", capturedHeader);
        Assert.DoesNotContain("secret-interview-key", capturedUri!.ToString());
        Assert.DoesNotContain("thinkingConfig", capturedBody!);

        // 2. SSE streaming parser
        var sseClient = new GeminiInterviewClient(
            new HttpClient(new StubHttpMessageHandler((_, _) => Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent(
                    "data: {\"candidates\":[{\"content\":{\"parts\":[{\"text\":\"Hello, \"}]}}]}\n\n" +
                    "data: {\"candidates\":[{\"content\":{\"parts\":[{\"text\":\"describe your API architecture?\"}]}}]}\n\n",
                    Encoding.UTF8, "text/event-stream")
            }))),
            opts, emptyConfig, NullLogger<GeminiInterviewClient>.Instance);

        var streamed = new List<string>();
        await foreach (var piece in sseClient.StreamOpeningQuestionAsync("Backend Developer", "Technical", "Intermediate", "Technical Lead", null, null, null))
        {
            streamed.Add(piece);
        }
        Assert.Equal("Hello, describe your API architecture?", string.Concat(streamed));

        // 3. EvaluateAnswer gracefully falls back to ai_unavailable on 429 quota error
        var quotaClient = new GeminiInterviewClient(
            new HttpClient(new StubHttpMessageHandler((_, _) => Task.FromResult(new HttpResponseMessage((HttpStatusCode)429)
            {
                Content = new StringContent("""{"error":{"code":429,"status":"RESOURCE_EXHAUSTED","message":"Daily quota exceeded"}}""", Encoding.UTF8, "application/json")
            }))),
            opts, emptyConfig, NullLogger<GeminiInterviewClient>.Instance);

        var (fbStatus, fbObj, fbErr) = await quotaClient.EvaluateAnswerAsync(
            "Backend Developer", "Technical", "Intermediate", "Q?", "My answer", "Technical Lead", "", "Technical");
        Assert.Equal("ai_unavailable", fbStatus);
        Assert.Null(fbObj);
        Assert.Contains("429", fbErr!);

        // 4. Timeout classification
        var timeoutClient = new GeminiInterviewClient(
            new HttpClient(new StubHttpMessageHandler((_, _) => throw new TaskCanceledException("Timed out"))),
            opts, emptyConfig, NullLogger<GeminiInterviewClient>.Instance);

        var (_, _, timeoutErr) = await timeoutClient.GenerateOpeningQuestionAsync("Backend Developer", "Technical", "Intermediate", "Technical Lead", null, null, null);
        Assert.NotNull(timeoutErr);
        Assert.Equal("GEMINI_TIMEOUT", timeoutErr!.Code);
        Assert.Equal(504, timeoutErr.HttpStatus);
    }

    [Fact]
    public async Task AdminOverviewDirectoryDetailAndSecurePdfPreview_WorkEndToEnd()
    {
        var profA = _store.SeedProfile(_studentAUserId, "Aarav Sharma", "B.Tech", "Computer Science", 2026, "Backend Developer", ["AI", "Cloud"]);
        var profB = _store.SeedProfile(_studentBUserId, "Diya Verma", "MCA", "Data Science", 2025, null, []);

        _store.SeedSkill(profA.Id, "Python", "Technical", "Advanced");
        var resumeA = _store.SeedBuilderResume(profA.Id, "Aarav Backend Resume");
        var uploadedB = _store.SeedUploadedAnalysis(profB.Id, "diya_cv.pdf", $"{_studentBUserId}/diya_cv.pdf");
        _store.SeedCompletedInterview(profA.Id, "Backend Developer");

        // Pre-seed valid PDF bytes for Diya's uploaded PDF in fake storage
        var pdfProc = new PdfResumeProcessor();
        _storage.Files[$"{_studentBUserId}/diya_cv.pdf"] = pdfProc.RenderResumePdf("Diya CV", "classic", new ResumeContentDto
        {
            Personal = new PersonalDetailsDto { FullName = "Diya Verma", Email = "diya@example.com" },
            Skills = ["Python", "SQL"]
        });

        var admin = CreateClientFor(_adminUserId);

        // 1. Admin overview KPIs
        var overviewResp = await admin.GetAsync("/api/admin/overview");
        Assert.Equal(HttpStatusCode.OK, overviewResp.StatusCode);
        using var ovDoc = JsonDocument.Parse(await overviewResp.Content.ReadAsStringAsync());
        var ov = ovDoc.RootElement.GetProperty("data");
        Assert.Equal(2, ov.GetProperty("total_students").GetInt32());
        Assert.Equal(1, ov.GetProperty("profiles_completed").GetInt32());
        Assert.Equal(1, ov.GetProperty("completed_mock_interviews").GetInt32());

        // 2. Filtered & paginated student directory
        var dirResp = await admin.GetAsync("/api/admin/students?course=B.Tech&readiness=complete&page=1&page_size=10");
        Assert.Equal(HttpStatusCode.OK, dirResp.StatusCode);
        using var dirDoc = JsonDocument.Parse(await dirResp.Content.ReadAsStringAsync());
        Assert.Equal(1, dirDoc.RootElement.GetProperty("data").GetProperty("total").GetInt32());
        Assert.Equal("Aarav Sharma", dirDoc.RootElement.GetProperty("data").GetProperty("items")[0].GetProperty("full_name").GetString());

        // 3. Student detail + 404 missing student
        var detailResp = await admin.GetAsync($"/api/admin/students/{profA.Id}");
        Assert.Equal(HttpStatusCode.OK, detailResp.StatusCode);
        using var detDoc = JsonDocument.Parse(await detailResp.Content.ReadAsStringAsync());
        Assert.Equal(1, detDoc.RootElement.GetProperty("data").GetProperty("skills").GetArrayLength());
        Assert.Equal(1, detDoc.RootElement.GetProperty("data").GetProperty("resumes").GetArrayLength());
        Assert.Equal(HttpStatusCode.NotFound, (await admin.GetAsync($"/api/admin/students/{Guid.NewGuid()}")).StatusCode);

        // 4. Admin resume relationship validation: Diya's uploaded PDF MUST NOT be served under Aarav's profileId!
        Assert.Equal(
            HttpStatusCode.NotFound,
            (await admin.GetAsync($"/api/admin/students/{profA.Id}/resumes/{uploadedB.Id}/pdf?record_kind=uploaded_pdf")).StatusCode);
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (await admin.GetAsync($"/api/admin/students/{profA.Id}/resumes/{resumeA.Id}/pdf?record_kind=invalid")).StatusCode);

        // 5. Builder resume PDF stream + meta + PNG page preview
        var pdfResp = await admin.GetAsync($"/api/admin/students/{profA.Id}/resumes/{resumeA.Id}/pdf?record_kind=resume&download=true");
        Assert.Equal(HttpStatusCode.OK, pdfResp.StatusCode);
        Assert.Equal("application/pdf", pdfResp.Content.Headers.ContentType?.MediaType);
        Assert.Contains("attachment", pdfResp.Content.Headers.ContentDisposition?.ToString() ?? string.Empty);
        var pdfBytes = await pdfResp.Content.ReadAsByteArrayAsync();
        Assert.Equal("%PDF-", Encoding.ASCII.GetString(pdfBytes, 0, 5));

        var metaResp = await admin.GetAsync($"/api/admin/students/{profA.Id}/resumes/{resumeA.Id}/pdf/meta?record_kind=resume");
        Assert.Equal(HttpStatusCode.OK, metaResp.StatusCode);
        using var metaDoc = JsonDocument.Parse(await metaResp.Content.ReadAsStringAsync());
        Assert.True(metaDoc.RootElement.GetProperty("data").GetProperty("page_count").GetInt32() >= 1);

        var pngResp = await admin.GetAsync($"/api/admin/students/{profA.Id}/resumes/{resumeA.Id}/pdf/pages/1?record_kind=resume&zoom=1.0");
        Assert.Equal(HttpStatusCode.OK, pngResp.StatusCode);
        Assert.Equal("image/png", pngResp.Content.Headers.ContentType?.MediaType);
        var pngBytes = await pngResp.Content.ReadAsByteArrayAsync();
        Assert.True(pngBytes.Length > 100);
        // PNG magic header: 0x89 P N G
        Assert.Equal(0x89, pngBytes[0]);
        Assert.Equal((byte)'P', pngBytes[1]);
        Assert.Equal((byte)'N', pngBytes[2]);
        Assert.Equal((byte)'G', pngBytes[3]);

        // Out-of-range page -> 404
        Assert.Equal(
            HttpStatusCode.NotFound,
            (await admin.GetAsync($"/api/admin/students/{profA.Id}/resumes/{resumeA.Id}/pdf/pages/99?record_kind=resume")).StatusCode);

        // 6. Uploaded PDF stream from private storage succeeds for owner student
        var upResp = await admin.GetAsync($"/api/admin/students/{profB.Id}/resumes/{uploadedB.Id}/pdf?record_kind=uploaded_pdf");
        Assert.Equal(HttpStatusCode.OK, upResp.StatusCode);
        Assert.Equal("application/pdf", upResp.Content.Headers.ContentType?.MediaType);
    }

    private sealed class DictRoleResolver(Dictionary<Guid, string?> map) : IUserRoleResolver
    {
        public Task<string?> ResolveRoleAsync(Guid userId, CancellationToken cancellationToken = default) =>
            Task.FromResult(map.TryGetValue(userId, out var role) ? role : null);
    }

    private sealed class StubHttpMessageHandler(Func<HttpRequestMessage, CancellationToken, Task<HttpResponseMessage>> handler) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) =>
            handler(request, cancellationToken);
    }

    private sealed class FakeAdminStorageService : ISupabaseStorageService
    {
        public Dictionary<string, byte[]> Files { get; } = new(StringComparer.Ordinal);

        public Task<(string? StoragePath, bool StorageSaved)> UploadPrivateResumePdfAsync(
            Guid userId, string sanitizedFileName, byte[] fileBytes, CancellationToken cancellationToken = default) =>
            Task.FromResult<(string?, bool)>(($"{userId}/{sanitizedFileName}", true));

        public Task<bool> DeletePrivateResumePdfAsync(string storagePath, CancellationToken cancellationToken = default) =>
            Task.FromResult(true);

        public Task<byte[]> DownloadPrivateResumePdfAsync(string storagePath, CancellationToken cancellationToken = default)
        {
            if (Files.TryGetValue(storagePath, out var bytes))
            {
                return Task.FromResult(bytes);
            }
            throw new ApiException("Unable to retrieve resume PDF from private storage.", 502, "STORAGE_DOWNLOAD_FAILED");
        }
    }

    private sealed class ControllableGeminiInterviewClient : IGeminiInterviewClient
    {
        public bool IsConfigured => true;
        public string ConfiguredModel => "gemini-3.5-flash-lite";
        public string[] StreamChunks { get; set; } = ["Welcome! ", "Tell me about a system you designed?"];
        public bool StreamShouldThrow { get; set; }
        public int StreamDelayMs { get; set; }

        public Task<(string? Category, string? QuestionText, GeminiInterviewErrorInfo? Error)> GenerateOpeningQuestionAsync(
            string targetRole, string interviewType, string difficulty, string persona,
            string? studentContext, List<string>? recentQuestions, string? focusAngle, CancellationToken cancellationToken = default) =>
            Task.FromResult<(string?, string?, GeminiInterviewErrorInfo?)>(
                (interviewType != "Mixed" ? interviewType : "Technical",
                 $"Welcome! Walk me through a {targetRole} challenge you solved recently?",
                 null));

        public async IAsyncEnumerable<string> StreamOpeningQuestionAsync(
            string targetRole, string interviewType, string difficulty, string persona,
            string? studentContext, List<string>? recentQuestions, string? focusAngle,
            [EnumeratorCancellation] CancellationToken cancellationToken = default)
        {
            if (StreamShouldThrow)
            {
                throw new TaskCanceledException("Simulated timeout");
            }

            foreach (var chunk in StreamChunks)
            {
                cancellationToken.ThrowIfCancellationRequested();
                if (StreamDelayMs > 0)
                {
                    await Task.Delay(StreamDelayMs, cancellationToken);
                }
                yield return chunk;
            }
        }

        public Task<(string FeedbackStatus, InterviewAnswerFeedbackDto? Feedback, string? ErrorMessage)> EvaluateAnswerAsync(
            string targetRole, string interviewType, string difficulty, string questionText, string answerText,
            string persona, string personaInstructions, string? questionCategory, CancellationToken cancellationToken = default) =>
            Task.FromResult<(string, InterviewAnswerFeedbackDto?, string?)>(("evaluated", new InterviewAnswerFeedbackDto
            {
                Relevance = "Directly addresses the technical debugging prompt.",
                Clarity = "Clear and concise explanation.",
                Completeness = "Good metrics; could mention rollout verification.",
                RoleCriteriaNotes = "Matches Backend Developer expectations.",
                Strengths = ["Used EXPLAIN ANALYZE", "Quantified 45% improvement"],
                AreasForImprovement = ["Mention index write overhead"],
                ActionableSuggestions = ["Discuss trade-offs on write-heavy tables."],
                ActionableTip = "Discuss trade-offs on write-heavy tables."
            }, null));

        public Task<GeminiNextQuestionDecisionDto?> PlanNextQuestionAsync(
            string targetRole, string interviewType, string difficulty, string persona, string personaInstructions,
            string currentQuestion, string answerText, List<(string Question, string Answer)> conversationHistory,
            List<string> previousQuestions, bool allowFollowUp, bool needNextMain, int remainingMainQuestions,
            string? studentContext, List<string>? recentSessionQuestions, string? focusAngle, string? rejectionReason,
            CancellationToken cancellationToken = default) =>
            Task.FromResult<GeminiNextQuestionDecisionDto?>(new GeminiNextQuestionDecisionDto
            {
                ShouldAskFollowUp = allowFollowUp,
                FollowUpQuestion = allowFollowUp ? "How did you measure write-amplification after adding those composite indexes?" : null,
                NextMainQuestion = !allowFollowUp && needNextMain ? "How would you design rate limiting for a multi-tenant REST API?" : null,
                NextQuestionCategory = "Technical"
            });

        public Task<InterviewOverallFeedbackDto?> SummarizeSessionAsync(
            string targetRole, string interviewType, string difficulty, List<(string Question, string Answer)> qaPairs,
            string persona, CancellationToken cancellationToken = default) =>
            Task.FromResult<InterviewOverallFeedbackDto?>(new InterviewOverallFeedbackDto
            {
                Summary = "Strong practical debugging evidence.",
                KeyStrengths = ["Database indexing knowledge"],
                PriorityImprovements = ["Discuss operational trade-offs"],
                NextSteps = ["Practice system design trade-offs"]
            });

        public GeminiInterviewErrorInfo ClassifyError(Exception ex) =>
            new("GEMINI_TIMEOUT", "Simulated Gemini timeout.", 504, true);

        public string CleanOpeningQuestionText(string rawText) => (rawText ?? string.Empty).Trim();
    }

    private sealed class InMemoryPhase7Store : IProfileRepository, IInterviewRepository, IAdminRepository
    {
        private readonly List<StudentProfile> _profiles = [];
        private readonly List<StudentSkill> _skills = [];
        private readonly List<CareerGoal> _goals = [];
        private readonly List<RoadmapTask> _tasks = [];
        private readonly List<Resume> _resumes = [];
        private readonly List<ResumeAnalysis> _analyses = [];
        private readonly List<StudentApplication> _applications = [];
        private readonly List<InterviewSession> _sessions = [];
        private readonly List<InterviewAnswer> _answers = [];
        private readonly List<StudentAchievement> _achievements = [];

        public StudentProfile SeedProfile(
            Guid userId, string fullName, string? course, string? spec, int? gradYear, string? targetRole = null, List<string>? interests = null)
        {
            var p = new StudentProfile
            {
                Id = Guid.NewGuid(),
                UserId = userId,
                FullName = fullName,
                Course = course,
                Specialization = spec,
                GraduationYear = gradYear,
                TargetRole = targetRole,
                Interests = interests ?? [],
                CreatedAt = DateTime.UtcNow
            };
            _profiles.Add(p);
            return p;
        }

        public void SeedSkill(Guid profileId, string name, string category, string proficiency) =>
            _skills.Add(new StudentSkill { Id = Guid.NewGuid(), ProfileId = profileId, SkillName = name, Category = category, Proficiency = proficiency, CreatedAt = DateTime.UtcNow });

        public Resume SeedBuilderResume(Guid profileId, string title)
        {
            var r = new Resume
            {
                Id = Guid.NewGuid(),
                ProfileId = profileId,
                Title = title,
                Template = "modern",
                SourceType = "builder",
                Content = JsonSerializer.Serialize(new { personal = new { full_name = "Aarav Sharma", email = "aarav@example.com" }, skills = new[] { "Python", "SQL" } }),
                CreatedAt = DateTime.UtcNow,
                UpdatedAt = DateTime.UtcNow
            };
            _resumes.Add(r);
            return r;
        }

        public ResumeAnalysis SeedUploadedAnalysis(Guid profileId, string fileName, string storagePath)
        {
            var a = new ResumeAnalysis
            {
                Id = Guid.NewGuid(),
                ProfileId = profileId,
                FileName = fileName,
                StoragePath = storagePath,
                ExtractedData = "{}",
                AiFeedbackStatus = "succeeded",
                CreatedAt = DateTime.UtcNow
            };
            _analyses.Add(a);
            return a;
        }

        public void SeedCompletedInterview(Guid profileId, string targetRole) =>
            _sessions.Add(new InterviewSession
            {
                Id = Guid.NewGuid(),
                ProfileId = profileId,
                TargetRole = targetRole,
                InterviewType = "Technical",
                Difficulty = "Intermediate",
                Persona = "Technical Lead",
                Status = "Completed",
                TotalQuestions = 3,
                AnsweredQuestions = 3,
                CreatedAt = DateTime.UtcNow,
                UpdatedAt = DateTime.UtcNow
            });

        // IProfileRepository
        public Task<StudentProfile?> GetByUserIdAsync(Guid userId, bool asNoTracking = true, CancellationToken cancellationToken = default) =>
            Task.FromResult(_profiles.FirstOrDefault(p => p.UserId == userId));
        public Task<StudentProfile?> GetByIdAsync(Guid profileId, bool asNoTracking = true, CancellationToken cancellationToken = default) =>
            Task.FromResult(_profiles.FirstOrDefault(p => p.Id == profileId));
        public Task<Guid?> GetProfileIdByUserIdAsync(Guid userId, CancellationToken cancellationToken = default) =>
            Task.FromResult(_profiles.FirstOrDefault(p => p.UserId == userId)?.Id);
        public Task<List<string>> GetTechnicalSkillNamesAsync(Guid profileId, CancellationToken cancellationToken = default) =>
            Task.FromResult(_skills.Where(s => s.ProfileId == profileId).Select(s => s.SkillName).ToList());
        public Task SyncTechnicalSkillsAsync(Guid profileId, List<string> skillNames, CancellationToken cancellationToken = default) =>
            Task.CompletedTask;
        public Task<StudentProfile> CreateAsync(StudentProfile profile, CancellationToken cancellationToken = default)
        {
            _profiles.Add(profile);
            return Task.FromResult(profile);
        }
        public Task<StudentProfile> SaveAsync(StudentProfile profile, CancellationToken cancellationToken = default) =>
            Task.FromResult(profile);
        public Task DeleteAsync(StudentProfile profile, CancellationToken cancellationToken = default)
        {
            _profiles.Remove(profile);
            return Task.CompletedTask;
        }

        // IInterviewRepository
        public Task<List<InterviewSession>> GetSessionsByProfileIdAsync(Guid profileId, CancellationToken cancellationToken = default) =>
            Task.FromResult(_sessions.Where(s => s.ProfileId == profileId).OrderByDescending(s => s.CreatedAt).ToList());
        public Task<InterviewSession?> GetSessionByIdAsync(Guid sessionId, bool trackChanges = false, CancellationToken cancellationToken = default) =>
            Task.FromResult(_sessions.FirstOrDefault(s => s.Id == sessionId));
        public Task<InterviewSession> CreateSessionAsync(InterviewSession session, CancellationToken cancellationToken = default)
        {
            _sessions.Add(session);
            return Task.FromResult(session);
        }
        public Task<InterviewSession> SaveSessionAsync(InterviewSession session, CancellationToken cancellationToken = default) =>
            Task.FromResult(session);
        public Task DeleteSessionAsync(InterviewSession session, CancellationToken cancellationToken = default)
        {
            _sessions.Remove(session);
            _answers.RemoveAll(a => a.SessionId == session.Id);
            return Task.CompletedTask;
        }
        public Task<List<InterviewAnswer>> GetAnswersBySessionIdAsync(Guid sessionId, bool trackChanges = false, CancellationToken cancellationToken = default) =>
            Task.FromResult(_answers.Where(a => a.SessionId == sessionId).OrderBy(a => a.QuestionOrder).ToList());
        public Task<InterviewAnswer> CreateAnswerAsync(InterviewAnswer answer, CancellationToken cancellationToken = default)
        {
            _answers.Add(answer);
            return Task.FromResult(answer);
        }
        public Task<InterviewAnswer> SaveAnswerAsync(InterviewAnswer answer, CancellationToken cancellationToken = default) =>
            Task.FromResult(answer);
        public Task<List<string>> GetRecentQuestionTextsAsync(Guid profileId, Guid? excludeSessionId = null, int sessionLimit = 4, int questionLimit = 24, CancellationToken cancellationToken = default) =>
            Task.FromResult(new List<string>());
        public Task<List<string>> GetStudentResumeProjectSnippetsAsync(Guid profileId, int maxProjects = 3, CancellationToken cancellationToken = default) =>
            Task.FromResult(new List<string>());

        // IAdminRepository
        public Task<AdminSharedDatasetSnapshot> LoadSharedDatasetAsync(CancellationToken cancellationToken = default) =>
            Task.FromResult(new AdminSharedDatasetSnapshot(
                _profiles, _skills, _goals, _tasks, _resumes, _analyses, _applications, _sessions, _achievements));
        public Task<AdminStudentDetailSnapshot?> LoadStudentDetailSnapshotAsync(Guid profileId, CancellationToken cancellationToken = default)
        {
            var prof = _profiles.FirstOrDefault(p => p.Id == profileId);
            if (prof is null) return Task.FromResult<AdminStudentDetailSnapshot?>(null);
            var goals = _goals.Where(g => g.ProfileId == profileId).ToList();
            var goalIds = goals.Select(g => g.Id).ToHashSet();
            return Task.FromResult<AdminStudentDetailSnapshot?>(new AdminStudentDetailSnapshot(
                prof,
                _skills.Where(s => s.ProfileId == profileId).ToList(),
                goals,
                _tasks.Where(t => t.GoalId.HasValue && goalIds.Contains(t.GoalId.Value)).ToList(),
                _resumes.Where(r => r.ProfileId == profileId).ToList(),
                _analyses.Where(a => a.ProfileId == profileId).ToList(),
                _applications.Where(a => a.ProfileId == profileId).ToList(),
                _sessions.Where(s => s.ProfileId == profileId).ToList(),
                _achievements.Where(a => a.ProfileId == profileId).ToList()));
        }
        public Task<bool> ProfileExistsAsync(Guid profileId, CancellationToken cancellationToken = default) =>
            Task.FromResult(_profiles.Any(p => p.Id == profileId));
        public Task<Resume?> GetStudentResumeAsync(Guid profileId, Guid recordId, CancellationToken cancellationToken = default) =>
            Task.FromResult(_resumes.FirstOrDefault(r => r.Id == recordId && r.ProfileId == profileId));
        public Task<ResumeAnalysis?> GetStudentResumeAnalysisAsync(Guid profileId, Guid recordId, CancellationToken cancellationToken = default) =>
            Task.FromResult(_analyses.FirstOrDefault(a => a.Id == recordId && a.ProfileId == profileId));
    }
}
