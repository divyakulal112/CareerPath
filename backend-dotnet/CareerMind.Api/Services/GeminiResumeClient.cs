using System.Diagnostics;
using System.Net;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using CareerMind.Api.DTOs;
using CareerMind.Api.Interfaces;
using Microsoft.Extensions.Options;

namespace CareerMind.Api.Services;

public sealed class GeminiOptions
{
    public const string SectionName = "Gemini";

    public string Provider { get; set; } = "gemini";
    public string ApiKey { get; set; } = string.Empty;
    public string Model { get; set; } = "gemini-3.5-flash-lite";
    public string FallbackModel { get; set; } = string.Empty;
    public int RequestTimeoutMs { get; set; } = 45000;
    public string BaseUrl { get; set; } = "https://generativelanguage.googleapis.com/v1beta/models";
}

/// <summary>
/// Google Gemini REST API client for structured contextual resume analysis.
/// Preserves model selection (gemini-3.5-flash-lite), prompt rules, structured JSON schema,
/// flash-lite ThinkingConfig omission, bounded retries for transient errors, and secret-safe logging.
/// </summary>
public sealed class GeminiResumeClient(
    HttpClient httpClient,
    IPdfResumeProcessor pdfProcessor,
    IOptions<GeminiOptions> options,
    IConfiguration configuration,
    ILogger<GeminiResumeClient> logger) : IGeminiResumeClient
{
    private const int MaxResumeCharsForLlm = 6000;
    private const int MaxAttempts = 3;
    private const int ResumeMaxOutputTokens = 2048;

    private const string SystemInstruction =
        "You are CareerMind's technical resume reviewer.\n" +
        "Analyze the resume text for the target role and return concise, high-signal structured JSON.\n" +
        "Rules:\n" +
        "- Base every point strictly on the provided resume text. Never invent metrics, projects, degrees, or experience.\n" +
        "- Cite actual weak/vague bullets from the resume, explain what truthful evidence is needed, and give a truthful rewrite using [placeholders] where numbers are missing.\n" +
        "- Keep lists concise (up to 4 items each) and specific. Never claim hiring probability.";

    private static readonly JsonSerializerOptions SnakeCaseJson = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.SnakeCaseLower,
        PropertyNameCaseInsensitive = true
    };

    private static readonly object CritiqueResponseSchema = new
    {
        type = "OBJECT",
        properties = new
        {
            overall_summary = new { type = "STRING" },
            ats_readability_feedback = new { type = "STRING" },
            education_and_experience_feedback = new { type = "STRING" },
            skills_analysis = new
            {
                type = "OBJECT",
                properties = new
                {
                    technical_skills_demonstrated = new { type = "ARRAY", items = new { type = "STRING" } },
                    soft_skills_demonstrated = new { type = "ARRAY", items = new { type = "STRING" } },
                    evidence_summary = new { type = "STRING" }
                }
            },
            project_assessments = new
            {
                type = "ARRAY",
                items = new
                {
                    type = "OBJECT",
                    properties = new
                    {
                        project_name = new { type = "STRING" },
                        relevance = new { type = "STRING" },
                        feedback = new { type = "STRING" }
                    }
                }
            },
            weak_or_vague_statements = new
            {
                type = "ARRAY",
                items = new
                {
                    type = "OBJECT",
                    properties = new
                    {
                        original_text = new { type = "STRING" },
                        issue = new { type = "STRING" },
                        evidence_needed = new { type = "STRING" },
                        suggested_rewrite = new { type = "STRING" }
                    }
                }
            },
            strengths = new { type = "ARRAY", items = new { type = "STRING" } },
            areas_for_improvement = new { type = "ARRAY", items = new { type = "STRING" } },
            role_suitability = new
            {
                type = "OBJECT",
                properties = new
                {
                    target_role = new { type = "STRING" },
                    suitability_summary = new { type = "STRING" },
                    key_skill_gaps = new { type = "ARRAY", items = new { type = "STRING" } },
                    missing_role_information = new { type = "ARRAY", items = new { type = "STRING" } },
                    role_specific_recommendations = new { type = "ARRAY", items = new { type = "STRING" } }
                }
            }
        }
    };

    public string ConfiguredProvider
    {
        get
        {
            var raw = !string.IsNullOrWhiteSpace(options.Value.Provider)
                ? options.Value.Provider
                : configuration["AI_PROVIDER"] ?? "gemini";
            return raw.Trim().ToLowerInvariant();
        }
    }

    public string ConfiguredModel
    {
        get
        {
            var raw = !string.IsNullOrWhiteSpace(configuration["GEMINI_MODEL"])
                ? configuration["GEMINI_MODEL"]
                : !string.IsNullOrWhiteSpace(configuration["AI_MODEL"])
                    ? configuration["AI_MODEL"]
                    : options.Value.Model;
            return string.IsNullOrWhiteSpace(raw) ? "gemini-3.5-flash-lite" : raw.Trim().Trim('"', '\'');
        }
    }

    public int RequestTimeoutMs => Math.Clamp(options.Value.RequestTimeoutMs, 5000, 180000);

    public bool IsConfigured => ConfiguredProvider == "gemini" && !string.IsNullOrEmpty(ResolveApiKey());

    public async Task<GeminiAnalysisBlockDto> AnalyzeResumeAsync(
        string rawText,
        string? targetRole,
        CancellationToken cancellationToken = default)
    {
        var providerName = ConfiguredProvider;
        var modelName = ConfiguredModel;
        var apiKey = ResolveApiKey();

        if (providerName != "gemini")
        {
            return new GeminiAnalysisBlockDto(
                Status: "unconfigured",
                Provider: providerName,
                Model: modelName,
                DurationMs: null,
                ErrorCode: "GEMINI_UNCONFIGURED",
                HttpStatus: null,
                ErrorMessage: $"AI_PROVIDER is set to '{providerName}', not 'gemini'.",
                Critique: null);
        }

        if (string.IsNullOrEmpty(apiKey))
        {
            return new GeminiAnalysisBlockDto(
                Status: "unconfigured",
                Provider: "gemini",
                Model: modelName,
                DurationMs: null,
                ErrorCode: "GEMINI_UNCONFIGURED",
                HttpStatus: null,
                ErrorMessage: "Google Gemini is not configured. Set Gemini:ApiKey (or GEMINI_API_KEY) in User Secrets or environment variables.",
                Critique: null);
        }

        var trimmedText = pdfProcessor.PrepareResumeTextForLlm(rawText, MaxResumeCharsForLlm);
        if (string.IsNullOrWhiteSpace(trimmedText))
        {
            return new GeminiAnalysisBlockDto(
                Status: "failed",
                Provider: "gemini",
                Model: modelName,
                DurationMs: null,
                ErrorCode: "EMPTY_RESUME_TEXT",
                HttpStatus: null,
                ErrorMessage: "No selectable text could be extracted from this PDF for Gemini to review.",
                Critique: null);
        }

        var roleLabel = string.IsNullOrWhiteSpace(targetRole)
            ? "General Software / Early-Career Technology Role"
            : targetRole.Trim();

        var userPrompt = $"Target Role: {roleLabel}\n\nResume Text:\n{trimmedText}";
        var sw = Stopwatch.StartNew();

        GeminiAnalysisBlockDto? lastFailure = null;
        for (var attempt = 1; attempt <= MaxAttempts; attempt++)
        {
            var (result, retryable, retryDelayMs) = await ExecuteSingleAttemptAsync(
                modelName,
                apiKey,
                userPrompt,
                roleLabel,
                trimmedText.Length,
                attempt,
                sw,
                cancellationToken);

            if (result.Status == "succeeded" || !retryable || attempt == MaxAttempts)
            {
                return result;
            }

            lastFailure = result;
            await Task.Delay(retryDelayMs, cancellationToken);
        }

        return lastFailure ?? new GeminiAnalysisBlockDto(
            Status: "failed",
            Provider: "gemini",
            Model: modelName,
            DurationMs: (int)sw.ElapsedMilliseconds,
            ErrorCode: "GEMINI_ERROR",
            HttpStatus: null,
            ErrorMessage: "Google Gemini analysis could not be completed. Deterministic checks remain available below.",
            Critique: null);
    }

    private async Task<(GeminiAnalysisBlockDto Block, bool Retryable, int RetryDelayMs)> ExecuteSingleAttemptAsync(
        string modelName,
        string apiKey,
        string userPrompt,
        string roleLabel,
        int charCount,
        int attempt,
        Stopwatch sw,
        CancellationToken cancellationToken)
    {
        var baseUrl = string.IsNullOrWhiteSpace(options.Value.BaseUrl)
            ? "https://generativelanguage.googleapis.com/v1beta/models"
            : options.Value.BaseUrl.Trim().TrimEnd('/');

        var url = $"{baseUrl}/{Uri.EscapeDataString(modelName)}:generateContent";

        // Flash-Lite models reject thinkingConfig with HTTP 400 INVALID_ARGUMENT — omit for flash-lite.
        var generationConfig = new Dictionary<string, object>
        {
            ["responseMimeType"] = "application/json",
            ["responseSchema"] = CritiqueResponseSchema,
            ["temperature"] = 0.2,
            ["maxOutputTokens"] = ResumeMaxOutputTokens
        };
        if (!modelName.Contains("flash-lite", StringComparison.OrdinalIgnoreCase))
        {
            generationConfig["thinkingConfig"] = new { thinkingBudget = 0 };
        }

        var requestBody = new
        {
            systemInstruction = new { parts = new[] { new { text = SystemInstruction } } },
            contents = new[] { new { role = "user", parts = new[] { new { text = userPrompt } } } },
            generationConfig
        };

        using var request = new HttpRequestMessage(HttpMethod.Post, url)
        {
            Content = new StringContent(JsonSerializer.Serialize(requestBody), Encoding.UTF8, "application/json")
        };
        // Send API key strictly in header (never in URL query string)
        request.Headers.Add("x-goog-api-key", apiKey);

        using var timeoutCts = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        timeoutCts.CancelAfter(TimeSpan.FromMilliseconds(RequestTimeoutMs));

        HttpResponseMessage response;
        try
        {
            response = await httpClient.SendAsync(request, timeoutCts.Token);
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            var elapsed = (int)sw.ElapsedMilliseconds;
            logger.LogWarning(
                "gemini_resume_analysis attempt={Attempt} model={Model} chars={Chars} latency_ms={LatencyMs} category=GEMINI_TIMEOUT retryable=True",
                attempt, modelName, charCount, elapsed);
            return (
                new GeminiAnalysisBlockDto(
                    "failed", "gemini", modelName, elapsed, "GEMINI_TIMEOUT", 504,
                    $"Google Gemini ({modelName}) timed out before finishing the review (HTTP 504). Deterministic checks remain available below—please click Retry.",
                    null),
                true,
                Math.Min(1500 * attempt, 4000));
        }
        catch (HttpRequestException ex)
        {
            var elapsed = (int)sw.ElapsedMilliseconds;
            logger.LogWarning(
                "gemini_resume_analysis attempt={Attempt} model={Model} latency_ms={LatencyMs} exception={ExceptionType} category=GEMINI_UNAVAILABLE",
                attempt, modelName, elapsed, ex.GetType().Name);
            return (
                new GeminiAnalysisBlockDto(
                    "failed", "gemini", modelName, elapsed, "GEMINI_UNAVAILABLE", 503,
                    $"Google Gemini ({modelName}) is temporarily overloaded or unavailable (HTTP 503). Deterministic checks remain available below—please click Retry shortly.",
                    null),
                true,
                Math.Min(1500 * attempt, 4000));
        }

        using (response)
        {
            var body = await response.Content.ReadAsStringAsync(cancellationToken);
            var statusCode = (int)response.StatusCode;
            var elapsed = (int)sw.ElapsedMilliseconds;

            if (!response.IsSuccessStatusCode)
            {
                return ClassifyHttpError(modelName, statusCode, body, attempt, charCount, elapsed);
            }

            try
            {
                using var doc = JsonDocument.Parse(body);
                var text = ExtractCandidateText(doc.RootElement);
                if (string.IsNullOrWhiteSpace(text))
                {
                    return (
                        new GeminiAnalysisBlockDto(
                            "failed", "gemini", modelName, elapsed, "GEMINI_EMPTY_RESPONSE", statusCode,
                            "Gemini returned an empty response. Deterministic checks remain available below.",
                            null),
                        false,
                        0);
                }

                var critique = JsonSerializer.Deserialize<GeminiResumeCritiqueDto>(text, SnakeCaseJson);
                if (critique is null)
                {
                    return (
                        new GeminiAnalysisBlockDto(
                            "failed", "gemini", modelName, elapsed, "GEMINI_MALFORMED_RESPONSE", statusCode,
                            "Gemini returned a malformed response that could not be parsed safely. Deterministic checks remain available below.",
                            null),
                        false,
                        0);
                }

                critique.RoleSuitability ??= new GeminiRoleSuitabilityDto();
                if (string.IsNullOrWhiteSpace(critique.RoleSuitability.TargetRole))
                {
                    critique.RoleSuitability.TargetRole = roleLabel;
                }

                logger.LogInformation(
                    "gemini_resume_analysis attempt={Attempt} model={Model} chars={Chars} latency_ms={LatencyMs} status=succeeded",
                    attempt, modelName, charCount, elapsed);

                return (
                    new GeminiAnalysisBlockDto("succeeded", "gemini", modelName, elapsed, null, null, null, critique),
                    false,
                    0);
            }
            catch (JsonException)
            {
                logger.LogWarning(
                    "gemini_resume_analysis attempt={Attempt} model={Model} latency_ms={LatencyMs} status=malformed_json",
                    attempt, modelName, elapsed);
                return (
                    new GeminiAnalysisBlockDto(
                        "failed", "gemini", modelName, elapsed, "GEMINI_MALFORMED_RESPONSE", statusCode,
                        "Gemini returned a malformed response that could not be parsed safely. Deterministic checks remain available below.",
                        null),
                    false,
                    0);
            }
        }
    }

    private (GeminiAnalysisBlockDto Block, bool Retryable, int RetryDelayMs) ClassifyHttpError(
        string modelName,
        int statusCode,
        string rawBody,
        int attempt,
        int charCount,
        int elapsedMs)
    {
        var safeMsg = RedactKey(rawBody);
        var lower = safeMsg.ToLowerInvariant();

        string code;
        string userMessage;
        bool retryable;

        if (statusCode == 400)
        {
            code = "GEMINI_INVALID_REQUEST";
            userMessage = "Gemini rejected the resume analysis request (HTTP 400). Deterministic checks remain available below.";
            retryable = false;
        }
        else if (statusCode is 401 or 403)
        {
            code = "GEMINI_AUTH_ERROR";
            userMessage = $"Gemini authentication or model access was rejected for '{modelName}' (HTTP {statusCode}). Verify GEMINI_API_KEY and model permissions.";
            retryable = false;
        }
        else if (statusCode == 404)
        {
            code = "GEMINI_MODEL_NOT_FOUND";
            userMessage = $"Configured Gemini model '{modelName}' was not found or is unavailable to this API key (HTTP 404).";
            retryable = false;
        }
        else if (statusCode == 429)
        {
            var isDailyQuota = lower.Contains("perday") || lower.Contains("per_day") || lower.Contains("daily") || lower.Contains("quota exceeded");
            if (isDailyQuota)
            {
                code = "GEMINI_QUOTA_EXHAUSTED";
                userMessage = $"Google Gemini quota for '{modelName}' is exhausted (HTTP 429). Deterministic checks remain available below—please check your API quota or billing.";
                retryable = false;
            }
            else
            {
                code = "GEMINI_RATE_LIMIT";
                userMessage = "Google Gemini rate limit was reached (HTTP 429). Please wait a moment and click Retry. Deterministic checks remain available below.";
                retryable = true;
            }
        }
        else if (statusCode == 504)
        {
            code = "GEMINI_TIMEOUT";
            userMessage = $"Google Gemini ({modelName}) timed out before finishing the review (HTTP 504). Deterministic checks remain available below—please click Retry.";
            retryable = true;
        }
        else if (statusCode == 503)
        {
            code = "GEMINI_UNAVAILABLE";
            userMessage = $"Google Gemini ({modelName}) is temporarily overloaded or unavailable (HTTP 503). Deterministic checks remain available below—please click Retry shortly.";
            retryable = true;
        }
        else
        {
            code = "GEMINI_SERVER_ERROR";
            userMessage = $"Google Gemini returned a temporary server error (HTTP {statusCode}) for '{modelName}'. Deterministic checks remain available below—please click Retry shortly.";
            retryable = statusCode >= 500;
        }

        logger.LogWarning(
            "gemini_resume_analysis attempt={Attempt} model={Model} chars={Chars} latency_ms={LatencyMs} status_code={StatusCode} category={Category} retryable={Retryable}",
            attempt, modelName, charCount, elapsedMs, statusCode, code, retryable);

        return (
            new GeminiAnalysisBlockDto("failed", "gemini", modelName, elapsedMs, code, statusCode, userMessage, null),
            retryable,
            retryable ? Math.Min(1500 * attempt, 4000) : 0);
    }

    private static string? ExtractCandidateText(JsonElement root)
    {
        if (root.TryGetProperty("candidates", out var candidates) &&
            candidates.ValueKind == JsonValueKind.Array &&
            candidates.GetArrayLength() > 0)
        {
            var first = candidates[0];
            if (first.TryGetProperty("content", out var content) &&
                content.TryGetProperty("parts", out var parts) &&
                parts.ValueKind == JsonValueKind.Array &&
                parts.GetArrayLength() > 0 &&
                parts[0].TryGetProperty("text", out var textEl) &&
                textEl.ValueKind == JsonValueKind.String)
            {
                return textEl.GetString();
            }
        }
        return null;
    }

    private string ResolveApiKey()
    {
        var raw = !string.IsNullOrWhiteSpace(options.Value.ApiKey)
            ? options.Value.ApiKey
            : configuration["GEMINI_API_KEY"]
              ?? configuration["AI_API_KEY"]
              ?? configuration["GOOGLE_API_KEY"]
              ?? string.Empty;
        return raw.Trim().Trim('"', '\'');
    }

    private static string RedactKey(string input)
    {
        if (string.IsNullOrEmpty(input)) return string.Empty;
        return Regex.Replace(input, @"AIza[0-9A-Za-z_\-]{10,}", "[REDACTED_KEY]");
    }
}
