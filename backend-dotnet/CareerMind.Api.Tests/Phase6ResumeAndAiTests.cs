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
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;

namespace CareerMind.Api.Tests;

public sealed class Phase6ResumeAndAiTests : IDisposable
{
    private const string TestIssuer = "https://test-project.supabase.co/auth/v1";
    private const string TestAudience = "authenticated";

    private readonly ECDsa _ecdsa = ECDsa.Create(ECCurve.NamedCurves.nistP256);
    private readonly InMemoryResumeStore _store = new();
    private readonly FakeSupabaseStorageService _storage = new();
    private readonly ControllableGeminiClient _gemini = new();
    private readonly Guid _studentAUserId = Guid.NewGuid();
    private readonly Guid _studentBUserId = Guid.NewGuid();
    private readonly Guid _adminUserId = Guid.NewGuid();
    private readonly WebApplicationFactory<Program> _factory;

    public Phase6ResumeAndAiTests()
    {
        var signingKey = new ECDsaSecurityKey(_ecdsa) { KeyId = "phase6-test-kid" };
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

                services.RemoveAll<IResumeRepository>();
                services.AddSingleton<IResumeRepository>(_store);

                services.RemoveAll<ISupabaseStorageService>();
                services.AddSingleton<ISupabaseStorageService>(_storage);

                services.RemoveAll<IGeminiResumeClient>();
                services.AddSingleton<IGeminiResumeClient>(_gemini);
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
            var key = new ECDsaSecurityKey(_ecdsa) { KeyId = "phase6-test-kid" };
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

    private static MultipartFormDataContent PdfForm(byte[] bytes, string fileName = "resume.pdf", string? targetRole = null)
    {
        var form = new MultipartFormDataContent();
        var fileContent = new ByteArrayContent(bytes);
        fileContent.Headers.ContentType = new MediaTypeHeaderValue("application/pdf");
        form.Add(fileContent, "file", fileName);
        if (!string.IsNullOrWhiteSpace(targetRole))
        {
            form.Add(new StringContent(targetRole), "target_role");
        }

        return form;
    }

    private static byte[] GenerateValidSamplePdf(string fullName = "Aarav Sharma")
    {
        var processor = new PdfResumeProcessor();
        return processor.RenderResumePdf("Backend Resume", "modern", new ResumeContentDto
        {
            Personal = new PersonalDetailsDto
            {
                FullName = fullName,
                Headline = "Backend Software Engineer",
                Email = "aarav@example.com",
                Phone = "+91 98765 43210",
                Location = "Bengaluru, India",
                Linkedin = "https://linkedin.com/in/aarav",
                Github = "https://github.com/aarav"
            },
            Summary = "Built scalable REST APIs using Python, FastAPI, SQL, Docker, and Git with 99.9% uptime.",
            Skills = ["Python", "SQL", "FastAPI", "Docker", "Git", "React"],
            Education =
            [
                new EducationEntryDto
                {
                    Degree = "B.Tech",
                    FieldOfStudy = "Computer Science",
                    Institution = "NIT Surathkal",
                    GraduationYear = "2026",
                    Gpa = "8.9 CGPA"
                }
            ],
            Projects =
            [
                new ProjectEntryDto
                {
                    Name = "CareerMind Platform",
                    TechStack = "FastAPI, React, PostgreSQL",
                    Description = "Reduced API latency by 40% across 15 endpoints."
                }
            ],
            Experience =
            [
                new ExperienceEntryDto
                {
                    Role = "Backend Intern",
                    Organization = "Acme Cloud",
                    Duration = "May 2025 - Jul 2025",
                    Description = "Designed asynchronous background jobs handling 5,000 requests per day."
                }
            ],
            Certifications =
            [
                new CertificationEntryDto { Name = "AWS Certified Cloud Practitioner", Issuer = "AWS", Year = "2025" }
            ]
        });
    }

    [Fact]
    public async Task ResumeEndpoints_EnforceAuthenticationAndStudentOnlyRole()
    {
        var anon = CreateClientFor(null);
        var admin = CreateClientFor(_adminUserId);

        foreach (var path in new[] { "/api/resumes/me", "/api/resumes/analyses/me" })
        {
            Assert.Equal(HttpStatusCode.Unauthorized, (await anon.GetAsync(path)).StatusCode);
            Assert.Equal(HttpStatusCode.Forbidden, (await admin.GetAsync(path)).StatusCode);
        }

        Assert.Equal(HttpStatusCode.Unauthorized, (await anon.PostAsync("/api/resumes/match-role", JsonBody(new { extracted_skills = new[] { "Python" }, target_role = "Backend Developer" }))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await admin.PostAsync("/api/resumes/match-role", JsonBody(new { extracted_skills = new[] { "Python" }, target_role = "Backend Developer" }))).StatusCode);
    }

    [Fact]
    public async Task ResumeBuilderAndAnalysesCrud_EnforceOwnershipAndSnakeCaseContract()
    {
        _store.SeedProfile(_studentAUserId, "Aarav Sharma");
        _store.SeedProfile(_studentBUserId, "Diya Verma");

        var studentA = CreateClientFor(_studentAUserId);
        var studentB = CreateClientFor(_studentBUserId);

        // Create resume draft as Student A
        var createResp = await studentA.PostAsync("/api/resumes", JsonBody(new
        {
            title = "Backend SWE Resume",
            template = "modern",
            content = new { personal = new { full_name = "Aarav Sharma" }, skills = new[] { "Python", "SQL" } }
        }));
        Assert.Equal(HttpStatusCode.Created, createResp.StatusCode);
        using var createDoc = JsonDocument.Parse(await createResp.Content.ReadAsStringAsync());
        var resumeId = createDoc.RootElement.GetProperty("data").GetProperty("id").GetGuid();
        Assert.Equal("Backend SWE Resume", createDoc.RootElement.GetProperty("data").GetProperty("title").GetString());
        Assert.Equal("modern", createDoc.RootElement.GetProperty("data").GetProperty("template").GetString());

        // Student A lists own resumes; Student B sees none
        using var listADoc = JsonDocument.Parse(await (await studentA.GetAsync("/api/resumes/me")).Content.ReadAsStringAsync());
        Assert.Equal(1, listADoc.RootElement.GetProperty("data").GetArrayLength());

        using var listBDoc = JsonDocument.Parse(await (await studentB.GetAsync("/api/resumes/me")).Content.ReadAsStringAsync());
        Assert.Equal(0, listBDoc.RootElement.GetProperty("data").GetArrayLength());

        // Cross-student PATCH and DELETE are rejected with 403
        var patchByB = await studentB.PatchAsync($"/api/resumes/{resumeId}", JsonBody(new { title = "Hijacked" }));
        Assert.Equal(HttpStatusCode.Forbidden, patchByB.StatusCode);

        var deleteByB = await studentB.DeleteAsync($"/api/resumes/{resumeId}");
        Assert.Equal(HttpStatusCode.Forbidden, deleteByB.StatusCode);

        // Owner PATCH succeeds
        var patchByA = await studentA.PatchAsync($"/api/resumes/{resumeId}", JsonBody(new { title = "Updated Backend Resume", template = "classic" }));
        Assert.Equal(HttpStatusCode.OK, patchByA.StatusCode);
        using var patchDoc = JsonDocument.Parse(await patchByA.Content.ReadAsStringAsync());
        Assert.Equal("Updated Backend Resume", patchDoc.RootElement.GetProperty("data").GetProperty("title").GetString());
        Assert.Equal("classic", patchDoc.RootElement.GetProperty("data").GetProperty("template").GetString());

        // Missing resume returns 404
        Assert.Equal(HttpStatusCode.NotFound, (await studentA.DeleteAsync($"/api/resumes/{Guid.NewGuid()}")).StatusCode);

        // Owner DELETE succeeds
        Assert.Equal(HttpStatusCode.OK, (await studentA.DeleteAsync($"/api/resumes/{resumeId}")).StatusCode);

        // Saved analyses CRUD + ownership
        var saveAnalysisResp = await studentA.PostAsync("/api/resumes/analyses", JsonBody(new
        {
            file_name = "aarav_resume.pdf",
            storage_path = $"{_studentAUserId}/abc_aarav_resume.pdf",
            target_role = "Backend Developer",
            extracted_data = new
            {
                contact = new { name = "Aarav Sharma", email = "aarav@example.com" },
                education = new[] { "B.Tech CS" },
                skills = new[] { "Python", "SQL" },
                projects = new[] { "CareerMind" },
                experience = new[] { "Backend Intern" },
                certifications = Array.Empty<string>(),
                word_count = 120,
                page_count = 1,
                raw_text_preview = "Aarav Sharma Backend Developer"
            },
            missing_sections = Array.Empty<string>(),
            unclear_items = Array.Empty<string>(),
            suggestions = new[] { "Add system design metrics." },
            ai_feedback_status = "succeeded"
        }));
        Assert.Equal(HttpStatusCode.Created, saveAnalysisResp.StatusCode);
        using var analysisDoc = JsonDocument.Parse(await saveAnalysisResp.Content.ReadAsStringAsync());
        var analysisId = analysisDoc.RootElement.GetProperty("data").GetProperty("id").GetGuid();

        using var analysesListA = JsonDocument.Parse(await (await studentA.GetAsync("/api/resumes/analyses/me")).Content.ReadAsStringAsync());
        Assert.Equal(1, analysesListA.RootElement.GetProperty("data").GetArrayLength());

        Assert.Equal(HttpStatusCode.Forbidden, (await studentB.DeleteAsync($"/api/resumes/analyses/{analysisId}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await studentA.DeleteAsync($"/api/resumes/analyses/{Guid.NewGuid()}")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await studentA.DeleteAsync($"/api/resumes/analyses/{analysisId}")).StatusCode);
    }

    [Fact]
    public async Task ExportPdf_GeneratesValidPdf_AndSyncAnalyzeRoundTripsWithMockedStorageAndGemini()
    {
        var studentA = CreateClientFor(_studentAUserId);

        // 1. Export PDF via QuestPDF endpoint
        var exportResp = await studentA.PostAsync("/api/resumes/export-pdf", JsonBody(new
        {
            title = "Aarav Backend Resume",
            template = "modern",
            content = new
            {
                personal = new
                {
                    full_name = "Aarav Sharma",
                    headline = "Backend Software Engineer",
                    email = "aarav@example.com",
                    phone = "+91 98765 43210",
                    location = "Bengaluru"
                },
                summary = "Built scalable APIs with Python, SQL, FastAPI, Docker, and Git.",
                skills = new[] { "Python", "SQL", "FastAPI", "Docker", "Git" },
                education = new[] { new { degree = "B.Tech", field_of_study = "CS", institution = "NIT", graduation_year = "2026" } },
                projects = new[] { new { name = "CareerMind", tech_stack = "FastAPI", description = "Improved latency by 40%." } }
            }
        }));
        Assert.Equal(HttpStatusCode.OK, exportResp.StatusCode);
        Assert.Equal("application/pdf", exportResp.Content.Headers.ContentType?.MediaType);
        Assert.Contains("attachment", exportResp.Content.Headers.ContentDisposition?.ToString() ?? string.Empty);

        var pdfBytes = await exportResp.Content.ReadAsByteArrayAsync();
        Assert.True(pdfBytes.Length > 500);
        Assert.Equal("%PDF-", Encoding.ASCII.GetString(pdfBytes, 0, 5));

        // 2. Upload the generated PDF to sync /api/resumes/analyze
        _gemini.NextResult = new GeminiAnalysisBlockDto(
            Status: "succeeded",
            Provider: "gemini",
            Model: "gemini-3.5-flash-lite",
            DurationMs: 412,
            ErrorCode: null,
            HttpStatus: null,
            ErrorMessage: null,
            Critique: new GeminiResumeCritiqueDto
            {
                OverallSummary = "Strong backend fundamentals with clear quantified impact.",
                AtsReadabilityFeedback = "Clean single-column ATS structure.",
                EducationAndExperienceFeedback = "Clear internship impact and CS degree.",
                Strengths = ["Quantified latency improvement", "Modern Python + SQL + Docker stack"],
                AreasForImprovement = ["Add throughput metrics for backend services."],
                WeakOrVagueStatements =
                [
                    new GeminiWeakStatementDto
                    {
                        OriginalText = "Improved latency by 40%.",
                        Issue = "Missing traffic scale and baseline latency.",
                        EvidenceNeeded = "Request volume and baseline latency.",
                        SuggestedRewrite = "Reduced p95 FastAPI response latency by 40% (from [X]ms to [Y]ms) via async PostgreSQL indexing."
                    }
                ]
            });

        var analyzeResp = await studentA.PostAsync("/api/resumes/analyze", PdfForm(pdfBytes, "Aarav_Resume.pdf", "Backend Developer"));
        Assert.Equal(HttpStatusCode.OK, analyzeResp.StatusCode);

        using var doc = JsonDocument.Parse(await analyzeResp.Content.ReadAsStringAsync());
        var data = doc.RootElement.GetProperty("data");
        Assert.True(data.GetProperty("storage_saved").GetBoolean());
        Assert.Contains(_studentAUserId.ToString(), data.GetProperty("storage_path").GetString()!);
        Assert.Equal("succeeded", data.GetProperty("ai_feedback_status").GetString());
        Assert.Equal("aarav@example.com", data.GetProperty("extracted_data").GetProperty("contact").GetProperty("email").GetString());
        Assert.True(data.GetProperty("career_match").GetProperty("coverage_percentage").GetInt32() > 0);
        Assert.Equal(
            "Strong backend fundamentals with clear quantified impact.",
            data.GetProperty("gemini_analysis").GetProperty("critique").GetProperty("overall_summary").GetString());

        // 3. Standalone match-role endpoint
        var matchResp = await studentA.PostAsync("/api/resumes/match-role", JsonBody(new
        {
            skills = new[] { "Python", "SQL", "Docker", "Git" },
            target_role = "Backend Developer"
        }));
        Assert.Equal(HttpStatusCode.OK, matchResp.StatusCode);
        using var matchDoc = JsonDocument.Parse(await matchResp.Content.ReadAsStringAsync());
        Assert.Equal("Backend Developer", matchDoc.RootElement.GetProperty("data").GetProperty("target_role").GetString());
        Assert.True(matchDoc.RootElement.GetProperty("data").GetProperty("coverage_percentage").GetInt32() >= 50);
    }

    [Fact]
    public async Task UploadValidation_RejectsNonPdfEmptyInvalidHeaderAndCorruptedFiles()
    {
        var studentA = CreateClientFor(_studentAUserId);

        // Non-PDF extension
        var txtResp = await studentA.PostAsync("/api/resumes/analyze", PdfForm("%PDF-1.4 fake"u8.ToArray(), "resume.txt"));
        Assert.Equal(HttpStatusCode.BadRequest, txtResp.StatusCode);

        // Empty file
        var emptyResp = await studentA.PostAsync("/api/resumes/analyze", PdfForm([], "empty.pdf"));
        Assert.Equal(HttpStatusCode.BadRequest, emptyResp.StatusCode);

        // Wrong magic bytes
        var badMagicResp = await studentA.PostAsync("/api/resumes/analyze", PdfForm("NOT_A_PDF_HEADER"u8.ToArray(), "fake.pdf"));
        Assert.Equal(HttpStatusCode.BadRequest, badMagicResp.StatusCode);

        // Corrupted PDF payload with %PDF- prefix
        var corruptResp = await studentA.PostAsync("/api/resumes/analyze", PdfForm("%PDF-1.7\ncorrupted-garbage-bytes"u8.ToArray(), "corrupt.pdf"));
        Assert.Equal(HttpStatusCode.BadRequest, corruptResp.StatusCode);
    }

    [Fact]
    public async Task AsyncAnalyzeJob_CompletesDeduplicatesEnforcesOwnershipAndHandlesFailure()
    {
        var studentA = CreateClientFor(_studentAUserId);
        var studentB = CreateClientFor(_studentBUserId);
        var pdfBytes = GenerateValidSamplePdf("Meera Nair");

        // Hold Gemini call open so we can deterministically verify deduplication & 202 polling
        var gate = new TaskCompletionSource<GeminiAnalysisBlockDto>(TaskCreationOptions.RunContinuationsAsynchronously);
        _gemini.PendingTask = gate.Task;

        var start1 = await studentA.PostAsync("/api/resumes/analyze-async", PdfForm(pdfBytes, "meera.pdf", "Full Stack Developer"));
        Assert.Equal(HttpStatusCode.Accepted, start1.StatusCode);
        using var start1Doc = JsonDocument.Parse(await start1.Content.ReadAsStringAsync());
        var jobId = start1Doc.RootElement.GetProperty("data").GetProperty("job_id").GetString()!;
        Assert.False(start1Doc.RootElement.GetProperty("data").GetProperty("deduplicated").GetBoolean());

        // Identical upload while in-flight deduplicates to the exact same jobId
        var start2 = await studentA.PostAsync("/api/resumes/analyze-async", PdfForm(pdfBytes, "meera.pdf", "Full Stack Developer"));
        Assert.Equal(HttpStatusCode.Accepted, start2.StatusCode);
        using var start2Doc = JsonDocument.Parse(await start2.Content.ReadAsStringAsync());
        Assert.Equal(jobId, start2Doc.RootElement.GetProperty("data").GetProperty("job_id").GetString());
        Assert.True(start2Doc.RootElement.GetProperty("data").GetProperty("deduplicated").GetBoolean());

        // Student B cannot poll Student A's job (403); unknown job returns 404
        Assert.Equal(HttpStatusCode.Forbidden, (await studentB.GetAsync($"/api/resumes/analyze/jobs/{jobId}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await studentA.GetAsync($"/api/resumes/analyze/jobs/{Guid.NewGuid()}")).StatusCode);

        // While still processing, polling returns 202 with Cache-Control: no-store
        var inFlightPoll = await studentA.GetAsync($"/api/resumes/analyze/jobs/{jobId}");
        Assert.Equal(HttpStatusCode.Accepted, inFlightPoll.StatusCode);
        Assert.Equal("no-store", inFlightPoll.Headers.CacheControl?.ToString());

        // Release Gemini success
        gate.SetResult(new GeminiAnalysisBlockDto(
            "succeeded", "gemini", "gemini-3.5-flash-lite", 250, null, null, null,
            new GeminiResumeCritiqueDto
            {
                OverallSummary = "Well-structured resume.",
                AtsReadabilityFeedback = "ATS-friendly formatting.",
                Strengths = ["Full-stack projects"],
                AreasForImprovement = ["Add CI/CD metrics"]
            }));

        // Poll until terminal 200 OK
        HttpResponseMessage? finalPoll = null;
        for (var i = 0; i < 40; i++)
        {
            finalPoll = await studentA.GetAsync($"/api/resumes/analyze/jobs/{jobId}");
            if (finalPoll.StatusCode == HttpStatusCode.OK)
            {
                break;
            }
            await Task.Delay(25);
        }

        Assert.NotNull(finalPoll);
        Assert.Equal(HttpStatusCode.OK, finalPoll!.StatusCode);
        using var completedDoc = JsonDocument.Parse(await finalPoll.Content.ReadAsStringAsync());
        Assert.Equal("completed", completedDoc.RootElement.GetProperty("data").GetProperty("status").GetString());
        Assert.Equal("succeeded", completedDoc.RootElement.GetProperty("data").GetProperty("result").GetProperty("ai_feedback_status").GetString());

        // Failure state test: Gemini returns failed block -> job reaches terminal 'failed' with 200 OK and preserves deterministic data
        _gemini.PendingTask = null;
        _gemini.NextResult = new GeminiAnalysisBlockDto(
            "failed", "gemini", "gemini-3.5-flash-lite", 180, "GEMINI_QUOTA_EXHAUSTED", 429,
            "Google Gemini daily quota exhausted.", null);

        var failStart = await studentA.PostAsync("/api/resumes/analyze-async", PdfForm(GenerateValidSamplePdf("Rohan Das"), "rohan.pdf", "Data Scientist"));
        Assert.Equal(HttpStatusCode.Accepted, failStart.StatusCode);
        using var failStartDoc = JsonDocument.Parse(await failStart.Content.ReadAsStringAsync());
        var failJobId = failStartDoc.RootElement.GetProperty("data").GetProperty("job_id").GetString()!;

        HttpResponseMessage? failPoll = null;
        for (var i = 0; i < 40; i++)
        {
            failPoll = await studentA.GetAsync($"/api/resumes/analyze/jobs/{failJobId}");
            if (failPoll.StatusCode == HttpStatusCode.OK)
            {
                break;
            }
            await Task.Delay(25);
        }

        Assert.NotNull(failPoll);
        Assert.Equal(HttpStatusCode.OK, failPoll!.StatusCode);
        using var failDoc = JsonDocument.Parse(await failPoll.Content.ReadAsStringAsync());
        Assert.Equal("failed", failDoc.RootElement.GetProperty("data").GetProperty("status").GetString());
        Assert.Contains("quota", failDoc.RootElement.GetProperty("data").GetProperty("error_message").GetString()!, StringComparison.OrdinalIgnoreCase);
        Assert.True(failDoc.RootElement.GetProperty("data").GetProperty("result").GetProperty("extracted_data").GetProperty("word_count").GetInt32() > 0);
    }

    [Fact]
    public async Task GeminiResumeClient_HandlesAuthInvalidQuotaMalformedTimeoutAndOmitsThinkingConfigForFlashLite()
    {
        var geminiOptions = Options.Create(new GeminiOptions
        {
            Provider = "gemini",
            ApiKey = "test-key-never-logged",
            Model = "gemini-3.5-flash-lite",
            RequestTimeoutMs = 5000,
            BaseUrl = "https://generativelanguage.googleapis.com/v1beta/models"
        });
        var emptyConfig = new ConfigurationBuilder().Build();
        var pdfProcessor = new PdfResumeProcessor();

        // 1. 400 INVALID_ARGUMENT: non-retryable (1 attempt), API key in header not URL, no thinkingConfig for flash-lite
        string? capturedBody = null;
        Uri? capturedUri = null;
        string? capturedHeaderKey = null;
        var attempts = 0;

        var handler400 = new StubHttpMessageHandler(async (req, ct) =>
        {
            attempts++;
            capturedUri = req.RequestUri;
            capturedHeaderKey = req.Headers.TryGetValues("x-goog-api-key", out var vals) ? vals.FirstOrDefault() : null;
            capturedBody = await req.Content!.ReadAsStringAsync(ct);
            return new HttpResponseMessage(HttpStatusCode.BadRequest)
            {
                Content = new StringContent("""{"error":{"code":400,"status":"INVALID_ARGUMENT","message":"Bad schema"}}""", Encoding.UTF8, "application/json")
            };
        });

        var client400 = new GeminiResumeClient(new HttpClient(handler400), pdfProcessor, geminiOptions, emptyConfig, NullLogger<GeminiResumeClient>.Instance);
        var res400 = await client400.AnalyzeResumeAsync("Sample resume text with Python and SQL experience.", "Backend Developer");
        Assert.Equal("failed", res400.Status);
        Assert.Equal("GEMINI_INVALID_REQUEST", res400.ErrorCode);
        Assert.Equal(400, res400.HttpStatus);
        Assert.Equal(1, attempts);
        Assert.Equal("test-key-never-logged", capturedHeaderKey);
        Assert.DoesNotContain("test-key-never-logged", capturedUri!.ToString());
        Assert.DoesNotContain("thinkingConfig", capturedBody!);

        // 2. 401 Auth error -> GEMINI_AUTH_ERROR
        var client401 = new GeminiResumeClient(
            new HttpClient(new StubHttpMessageHandler((_, _) => Task.FromResult(new HttpResponseMessage(HttpStatusCode.Unauthorized)
            {
                Content = new StringContent("""{"error":{"code":401,"message":"Invalid API key"}}""", Encoding.UTF8, "application/json")
            }))),
            pdfProcessor,
            geminiOptions,
            emptyConfig,
            NullLogger<GeminiResumeClient>.Instance);
        var res401 = await client401.AnalyzeResumeAsync("Resume text", null);
        Assert.Equal("GEMINI_AUTH_ERROR", res401.ErrorCode);

        // 3. 429 Daily quota exhausted -> GEMINI_QUOTA_EXHAUSTED, no retries
        var quotaAttempts = 0;
        var client429 = new GeminiResumeClient(
            new HttpClient(new StubHttpMessageHandler((_, _) =>
            {
                quotaAttempts++;
                return Task.FromResult(new HttpResponseMessage((HttpStatusCode)429)
                {
                    Content = new StringContent("""{"error":{"code":429,"status":"RESOURCE_EXHAUSTED","message":"Quota exceeded for daily requests per day limit"}}""", Encoding.UTF8, "application/json")
                });
            })),
            pdfProcessor,
            geminiOptions,
            emptyConfig,
            NullLogger<GeminiResumeClient>.Instance);
        var res429 = await client429.AnalyzeResumeAsync("Resume text", null);
        Assert.Equal("GEMINI_QUOTA_EXHAUSTED", res429.ErrorCode);
        Assert.Equal(1, quotaAttempts);

        // 4. Malformed JSON response -> GEMINI_MALFORMED_RESPONSE
        var clientMalformed = new GeminiResumeClient(
            new HttpClient(new StubHttpMessageHandler((_, _) => Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent("""{"candidates":[{"content":{"parts":[{"text":"not-valid-json{{{"}]}}]}""", Encoding.UTF8, "application/json")
            }))),
            pdfProcessor,
            geminiOptions,
            emptyConfig,
            NullLogger<GeminiResumeClient>.Instance);
        var resMalformed = await clientMalformed.AnalyzeResumeAsync("Resume text", null);
        Assert.Equal("GEMINI_MALFORMED_RESPONSE", resMalformed.ErrorCode);

        // 5. Timeout (TaskCanceledException) -> GEMINI_TIMEOUT
        var clientTimeout = new GeminiResumeClient(
            new HttpClient(new StubHttpMessageHandler((_, _) => throw new TaskCanceledException("Timed out"))),
            pdfProcessor,
            geminiOptions,
            emptyConfig,
            NullLogger<GeminiResumeClient>.Instance);
        var resTimeout = await clientTimeout.AnalyzeResumeAsync("Resume text", null);
        Assert.Equal("GEMINI_TIMEOUT", resTimeout.ErrorCode);
        Assert.Equal(504, resTimeout.HttpStatus);
    }

    private sealed class DictRoleResolver(Dictionary<Guid, string?> map) : IUserRoleResolver
    {
        public Task<string?> ResolveRoleAsync(Guid userId, CancellationToken cancellationToken = default) =>
            Task.FromResult(map.TryGetValue(userId, out var role) ? role : null);
    }

    private sealed class FakeSupabaseStorageService : ISupabaseStorageService
    {
        public Task<(string? StoragePath, bool StorageSaved)> UploadPrivateResumePdfAsync(
            Guid userId, string fileName, byte[] fileBytes, CancellationToken cancellationToken = default) =>
            Task.FromResult<(string?, bool)>(($"{userId}/mock_{fileName}", true));

        public Task<bool> DeletePrivateResumePdfAsync(string storagePath, CancellationToken cancellationToken = default) =>
            Task.FromResult(true);

        public Task<byte[]> DownloadPrivateResumePdfAsync(string storagePath, CancellationToken cancellationToken = default) =>
            Task.FromResult("%PDF-1.4\n"u8.ToArray());
    }

    private sealed class ControllableGeminiClient : IGeminiResumeClient
    {
        public bool IsConfigured => true;
        public string ConfiguredProvider => "gemini";
        public string ConfiguredModel => "gemini-3.5-flash-lite";
        public int RequestTimeoutMs => 45000;
        public GeminiAnalysisBlockDto NextResult { get; set; } = new("succeeded", "gemini", "gemini-3.5-flash-lite", 100, null, null, null, new GeminiResumeCritiqueDto());
        public Task<GeminiAnalysisBlockDto>? PendingTask { get; set; }

        public Task<GeminiAnalysisBlockDto> AnalyzeResumeAsync(string resumeText, string? targetRole, CancellationToken cancellationToken = default) =>
            PendingTask ?? Task.FromResult(NextResult);
    }

    private sealed class StubHttpMessageHandler(Func<HttpRequestMessage, CancellationToken, Task<HttpResponseMessage>> handler) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) =>
            handler(request, cancellationToken);
    }

    private sealed class InMemoryResumeStore : IProfileRepository, IResumeRepository
    {
        private readonly List<StudentProfile> _profiles = [];
        private readonly List<Resume> _resumes = [];
        private readonly List<ResumeAnalysis> _analyses = [];

        public StudentProfile SeedProfile(Guid userId, string name)
        {
            var p = new StudentProfile { Id = Guid.NewGuid(), UserId = userId, FullName = name };
            _profiles.Add(p);
            return p;
        }

        // IProfileRepository
        public Task<StudentProfile?> GetByUserIdAsync(Guid userId, bool asNoTracking = true, CancellationToken cancellationToken = default) =>
            Task.FromResult(_profiles.FirstOrDefault(p => p.UserId == userId));

        public Task<StudentProfile?> GetByIdAsync(Guid profileId, bool asNoTracking = true, CancellationToken cancellationToken = default) =>
            Task.FromResult(_profiles.FirstOrDefault(p => p.Id == profileId));

        public Task<Guid?> GetProfileIdByUserIdAsync(Guid userId, CancellationToken cancellationToken = default) =>
            Task.FromResult(_profiles.FirstOrDefault(p => p.UserId == userId)?.Id);

        public Task<List<string>> GetTechnicalSkillNamesAsync(Guid profileId, CancellationToken cancellationToken = default) =>
            Task.FromResult(new List<string>());

        public Task SyncTechnicalSkillsAsync(Guid profileId, List<string> skillNames, CancellationToken cancellationToken = default) =>
            Task.CompletedTask;

        public Task<StudentProfile> CreateAsync(StudentProfile profile, CancellationToken cancellationToken = default)
        {
            if (profile.Id == Guid.Empty) profile.Id = Guid.NewGuid();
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

        // IResumeRepository
        public Task<List<Resume>> GetResumesByProfileIdAsync(Guid profileId, CancellationToken cancellationToken = default) =>
            Task.FromResult(_resumes.Where(r => r.ProfileId == profileId).OrderByDescending(r => r.UpdatedAt).ToList());

        public Task<Resume?> GetResumeByIdAsync(Guid resumeId, bool asNoTracking = true, CancellationToken cancellationToken = default) =>
            Task.FromResult(_resumes.FirstOrDefault(r => r.Id == resumeId));

        public Task<Resume> CreateResumeAsync(Resume resume, CancellationToken cancellationToken = default)
        {
            if (resume.Id == Guid.Empty) resume.Id = Guid.NewGuid();
            _resumes.Add(resume);
            return Task.FromResult(resume);
        }

        public Task<Resume> SaveResumeAsync(Resume resume, CancellationToken cancellationToken = default) =>
            Task.FromResult(resume);

        public Task DeleteResumeAsync(Resume resume, CancellationToken cancellationToken = default)
        {
            _resumes.Remove(resume);
            return Task.CompletedTask;
        }

        public Task<List<ResumeAnalysis>> GetAnalysesByProfileIdAsync(Guid profileId, CancellationToken cancellationToken = default) =>
            Task.FromResult(_analyses.Where(a => a.ProfileId == profileId).OrderByDescending(a => a.CreatedAt).ToList());

        public Task<ResumeAnalysis?> GetAnalysisByIdAsync(Guid analysisId, bool asNoTracking = true, CancellationToken cancellationToken = default) =>
            Task.FromResult(_analyses.FirstOrDefault(a => a.Id == analysisId));

        public Task<ResumeAnalysis> CreateAnalysisAsync(ResumeAnalysis analysis, CancellationToken cancellationToken = default)
        {
            if (analysis.Id == Guid.Empty) analysis.Id = Guid.NewGuid();
            _analyses.Add(analysis);
            return Task.FromResult(analysis);
        }

        public Task DeleteAnalysisAsync(ResumeAnalysis analysis, CancellationToken cancellationToken = default)
        {
            _analyses.Remove(analysis);
            return Task.CompletedTask;
        }
    }
}
