using System.Net;
using System.Runtime.CompilerServices;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using CareerMind.Api.DTOs;
using CareerMind.Api.Interfaces;
using Microsoft.Extensions.Options;

namespace CareerMind.Api.Services;

/// <summary>
/// Google Gemini REST API client for conversational Mock Interviews (opening generation,
/// live SSE-to-delta streaming, independent answer evaluation, next-turn planning, and session summary).
/// Reuses <see cref="GeminiOptions"/> and never exposes API keys or internal exception details.
/// </summary>
public sealed partial class GeminiInterviewClient(
    HttpClient httpClient,
    IOptions<GeminiOptions> options,
    IConfiguration configuration,
    ILogger<GeminiInterviewClient> logger) : IGeminiInterviewClient
{
    private static readonly JsonSerializerOptions SnakeCaseJson = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.SnakeCaseLower,
        PropertyNameCaseInsensitive = true
    };

    private static readonly object AnswerFeedbackSchema = new
    {
        type = "OBJECT",
        properties = new
        {
            relevance = new { type = "STRING" },
            clarity = new { type = "STRING" },
            completeness = new { type = "STRING" },
            role_criteria_notes = new { type = "STRING" },
            strengths = new { type = "ARRAY", items = new { type = "STRING" } },
            areas_for_improvement = new { type = "ARRAY", items = new { type = "STRING" } },
            actionable_suggestions = new { type = "ARRAY", items = new { type = "STRING" } },
            actionable_tip = new { type = "STRING" }
        },
        required = new[]
        {
            "relevance", "clarity", "completeness", "role_criteria_notes",
            "strengths", "areas_for_improvement", "actionable_suggestions", "actionable_tip"
        }
    };

    private static readonly object NextQuestionDecisionSchema = new
    {
        type = "OBJECT",
        properties = new
        {
            should_ask_follow_up = new { type = "BOOLEAN" },
            follow_up_question = new { type = "STRING", nullable = true },
            next_main_question = new { type = "STRING", nullable = true },
            next_question_category = new { type = "STRING", nullable = true },
            adapted_difficulty = new { type = "STRING", nullable = true },
            focus_topic = new { type = "STRING", nullable = true }
        },
        required = new[] { "should_ask_follow_up" }
    };

    private static readonly object OverallFeedbackSchema = new
    {
        type = "OBJECT",
        properties = new
        {
            summary = new { type = "STRING" },
            key_strengths = new { type = "ARRAY", items = new { type = "STRING" } },
            priority_improvements = new { type = "ARRAY", items = new { type = "STRING" } },
            next_steps = new { type = "ARRAY", items = new { type = "STRING" } }
        },
        required = new[] { "summary", "key_strengths", "priority_improvements", "next_steps" }
    };

    [GeneratedRegex(@"^[\s""'*`#\-]+|[\s""'*`]+$")]
    private static partial Regex EdgeTrimRegex();

    [GeneratedRegex(@"\s+")]
    private static partial Regex MultiSpaceRegex();

    public bool IsConfigured => ResolveProvider() == "gemini" && !string.IsNullOrWhiteSpace(ResolveApiKey());
    public string ConfiguredModel => ResolveModel();

    public async Task<(string? Category, string? QuestionText, GeminiInterviewErrorInfo? Error)> GenerateOpeningQuestionAsync(
        string targetRole,
        string interviewType,
        string difficulty,
        string persona,
        string? studentContext,
        List<string>? recentQuestions,
        string? focusAngle,
        CancellationToken cancellationToken = default)
    {
        if (!IsConfigured)
        {
            return (null, null, new GeminiInterviewErrorInfo(
                "AI_NOT_CONFIGURED",
                "Gemini AI provider is not configured. Set Gemini:ApiKey (or GEMINI_API_KEY).",
                StatusCodes.Status503ServiceUnavailable,
                false));
        }

        var (systemInstruction, prompt) = BuildOpeningPrompt(
            targetRole, interviewType, difficulty, persona, studentContext, recentQuestions, focusAngle);

        var body = BuildGenerateBody(systemInstruction, prompt, temperature: 0.7, maxOutputTokens: 256, responseSchema: null);

        try
        {
            var rawText = await SendGenerateContentAsync(body, cancellationToken);
            var cleaned = CleanOpeningQuestionText(rawText);
            if (cleaned.Length < 10)
            {
                return (null, null, new GeminiInterviewErrorInfo(
                    "GEMINI_EMPTY",
                    "Gemini returned an empty response. Please click Retry.",
                    StatusCodes.Status503ServiceUnavailable,
                    true));
            }

            var category = interviewType != "Mixed" ? interviewType : "Technical";
            return (category, cleaned, null);
        }
        catch (Exception ex) when (!cancellationToken.IsCancellationRequested)
        {
            var info = ClassifyError(ex);
            logger.LogWarning(
                "gemini_interview_opening failed model={Model} code={Code} status={Status}",
                ConfiguredModel, info.Code, info.HttpStatus);
            return (null, null, info);
        }
    }

    public async IAsyncEnumerable<string> StreamOpeningQuestionAsync(
        string targetRole,
        string interviewType,
        string difficulty,
        string persona,
        string? studentContext,
        List<string>? recentQuestions,
        string? focusAngle,
        [EnumeratorCancellation] CancellationToken cancellationToken = default)
    {
        var apiKey = ResolveApiKey();
        if (string.IsNullOrWhiteSpace(apiKey))
        {
            throw new GeminiHttpException(StatusCodes.Status503ServiceUnavailable, "AI_NOT_CONFIGURED", "Gemini AI is not configured.");
        }

        var (systemInstruction, prompt) = BuildOpeningPrompt(
            targetRole, interviewType, difficulty, persona, studentContext, recentQuestions, focusAngle);

        var body = BuildGenerateBody(systemInstruction, prompt, temperature: 0.7, maxOutputTokens: 256, responseSchema: null);
        var endpoint = $"{ResolveBaseUrl()}/{Uri.EscapeDataString(ResolveModel())}:streamGenerateContent?alt=sse";

        using var request = new HttpRequestMessage(HttpMethod.Post, endpoint);
        request.Headers.Add("x-goog-api-key", apiKey);
        request.Content = new StringContent(JsonSerializer.Serialize(body), Encoding.UTF8, "application/json");

        using var cts = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        cts.CancelAfter(TimeSpan.FromMilliseconds(ResolveTimeoutMs()));

        using var response = await httpClient.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, cts.Token);
        if (!response.IsSuccessStatusCode)
        {
            var errBody = await response.Content.ReadAsStringAsync(cts.Token);
            throw CreateHttpException((int)response.StatusCode, errBody);
        }

        await using var stream = await response.Content.ReadAsStreamAsync(cts.Token);
        using var reader = new StreamReader(stream, Encoding.UTF8);

        while (await reader.ReadLineAsync(cts.Token) is { } line)
        {
            cts.Token.ThrowIfCancellationRequested();

            if (!line.StartsWith("data:", StringComparison.Ordinal))
            {
                continue;
            }

            var jsonPart = line["data:".Length..].Trim();
            if (string.IsNullOrEmpty(jsonPart) || jsonPart == "[DONE]")
            {
                continue;
            }

            var chunkText = ExtractTextFromCandidateJson(jsonPart);
            if (!string.IsNullOrEmpty(chunkText))
            {
                yield return chunkText;
            }
        }
    }

    public async Task<(string FeedbackStatus, InterviewAnswerFeedbackDto? Feedback, string? ErrorMessage)> EvaluateAnswerAsync(
        string targetRole,
        string interviewType,
        string difficulty,
        string questionText,
        string answerText,
        string persona,
        string personaInstructions,
        string? questionCategory,
        CancellationToken cancellationToken = default)
    {
        if (!IsConfigured)
        {
            return ("ai_unavailable", null, "AI provider is not configured. Your answer was saved without AI feedback.");
        }

        var personaBlock = !string.IsNullOrWhiteSpace(personaInstructions)
            ? $"\nRole & Evaluation Lens ({persona}): {personaInstructions}"
            : string.Empty;
        var categoryLine = !string.IsNullOrWhiteSpace(questionCategory) ? $" | Category: {questionCategory}" : string.Empty;

        var systemInstruction =
            "You are CareerMind's independent post-interview evaluator (completely separate from the live interviewer). " +
            "Evaluate the candidate's answer strictly using evidence from what they actually wrote.\n" +
            $"{personaBlock}\n" +
            "Rules:\n" +
            "- Assess relevance, clarity, completeness, and role_criteria_notes.\n" +
            "- Provide strengths (up to 3), areas_for_improvement (up to 3), actionable_suggestions (up to 3), and one concise actionable_tip.\n" +
            "- Quote or reference specific details or gaps from the candidate's answer.\n" +
            "- Never invent facts, projects, metrics, numerical scores, or hiring probabilities.\n" +
            "- Return strictly valid JSON matching the schema.";

        var truncatedAnswer = answerText.Length > 4000 ? answerText[..4000] : answerText;
        var prompt =
            $"Target Role: {targetRole}\n" +
            $"Interview Type: {interviewType} | Difficulty: {difficulty} | Evaluator Lens: {persona}{categoryLine}\n\n" +
            $"Question Asked:\n{questionText}\n\n" +
            $"Candidate Answer:\n{truncatedAnswer}";

        var body = BuildGenerateBody(systemInstruction, prompt, temperature: 0.2, maxOutputTokens: 2048, responseSchema: AnswerFeedbackSchema);

        try
        {
            var rawJson = await SendGenerateContentAsync(body, cancellationToken);
            if (string.IsNullOrWhiteSpace(rawJson))
            {
                return ("ai_unavailable", null, "AI feedback was empty. Your answer has been saved safely.");
            }

            var feedback = JsonSerializer.Deserialize<InterviewAnswerFeedbackDto>(rawJson, SnakeCaseJson);
            if (feedback is null)
            {
                return ("ai_unavailable", null, "AI feedback could not be parsed safely. Your answer was saved.");
            }

            return ("evaluated", feedback, null);
        }
        catch (JsonException)
        {
            return ("ai_unavailable", null, "AI feedback could not be parsed safely. Your answer was saved.");
        }
        catch (GeminiHttpException ex)
        {
            return ("ai_unavailable", null, $"AI feedback is temporarily unavailable (HTTP {ex.StatusCode}). Your answer was saved.");
        }
        catch (Exception) when (!cancellationToken.IsCancellationRequested)
        {
            return ("ai_unavailable", null, "AI feedback is temporarily unavailable. Your answer was saved.");
        }
    }

    public async Task<GeminiNextQuestionDecisionDto?> PlanNextQuestionAsync(
        string targetRole,
        string interviewType,
        string difficulty,
        string persona,
        string personaInstructions,
        string currentQuestion,
        string answerText,
        List<(string Question, string Answer)> conversationHistory,
        List<string> previousQuestions,
        bool allowFollowUp,
        bool needNextMain,
        int remainingMainQuestions,
        string? studentContext,
        List<string>? recentSessionQuestions,
        string? focusAngle,
        string? rejectionReason,
        CancellationToken cancellationToken = default)
    {
        if (!IsConfigured)
        {
            return null;
        }

        if (!allowFollowUp && !needNextMain)
        {
            return new GeminiNextQuestionDecisionDto { ShouldAskFollowUp = false, AdaptedDifficulty = difficulty };
        }

        var followUpRule = allowFollowUp
            ? "FOLLOW-UP DECISION: Set should_ask_follow_up=true with ONE targeted follow_up_question if the answer is vague or worth probing deeper; otherwise set should_ask_follow_up=false."
            : "FOLLOW-UP DECISION: Follow-ups are NOT allowed on this turn. Set should_ask_follow_up=false and follow_up_question=null.";

        var nextMainRule = needNextMain
            ? $"NEXT MAIN QUESTION ({remainingMainQuestions} remaining): When should_ask_follow_up=false, provide next_main_question and next_question_category with a brief natural transition and ONE clear question."
            : "NEXT MAIN QUESTION: All main questions have been asked. Set next_main_question=null and next_question_category=null.";

        var systemInstruction =
            $"You are a real company {persona} conducting a live professional interview.\n" +
            $"{personaInstructions}\n" +
            "Strict Interviewer Rules:\n" +
            "1. Speak naturally—never reveal evaluation critiques, scores, or coaching advice.\n" +
            "2. Ask ONLY ONE clear question per turn (at most one question mark).\n" +
            $"3. {followUpRule}\n" +
            $"4. {nextMainRule}\n" +
            "5. Never repeat or closely paraphrase any question from this session or recent past sessions.\n" +
            "6. Return strictly valid JSON matching the schema.";

        var boundedHistory = conversationHistory.TakeLast(6).ToList();
        var historyText = boundedHistory.Count > 0
            ? string.Join("\n", boundedHistory.Select((t, idx) =>
                $"Turn {idx + 1}:\nInterviewer: {Truncate(t.Question, 280)}\nCandidate: {Truncate(t.Answer, 550)}"))
            : "None (this was the opening question).";

        var askedList = string.Join("\n", previousQuestions.TakeLast(16).Select(q => $"- {Truncate(q, 220)}"));
        var recentBlock = recentSessionQuestions is { Count: > 0 }
            ? "\nRecent Prior Sessions (AVOID):\n" + string.Join("\n", recentSessionQuestions.Take(15).Select(q => $"- {Truncate(q, 200)}")) + "\n"
            : string.Empty;
        var contextBlock = !string.IsNullOrWhiteSpace(studentContext)
            ? $"\nCandidate Profile Context:\n{Truncate(studentContext, 1200)}\n"
            : string.Empty;
        var angleBlock = !string.IsNullOrWhiteSpace(focusAngle)
            ? $"\nSuggested Next Topic Angle: {focusAngle}\n"
            : string.Empty;
        var retryBlock = !string.IsNullOrWhiteSpace(rejectionReason)
            ? $"\nCORRECTION (previous draft rejected): {rejectionReason}. Produce a fresh single question.\n"
            : string.Empty;

        var prompt =
            $"Target Role: {targetRole} | Persona: {persona} | Type: {interviewType} | Difficulty: {difficulty}\n" +
            $"{contextBlock}{angleBlock}\nPrior Conversation:\n{historyText}\n\n" +
            $"Questions Already Asked:\n{askedList}\n{recentBlock}{retryBlock}\n" +
            $"Current Question:\n{currentQuestion}\n\nCandidate's Latest Answer:\n{Truncate(answerText, 4000)}";

        var body = BuildGenerateBody(systemInstruction, prompt, temperature: 0.65, maxOutputTokens: 1536, responseSchema: NextQuestionDecisionSchema);

        try
        {
            var rawJson = await SendGenerateContentAsync(body, cancellationToken);
            if (string.IsNullOrWhiteSpace(rawJson))
            {
                return null;
            }

            return JsonSerializer.Deserialize<GeminiNextQuestionDecisionDto>(rawJson, SnakeCaseJson);
        }
        catch (Exception) when (!cancellationToken.IsCancellationRequested)
        {
            return null;
        }
    }

    public async Task<InterviewOverallFeedbackDto?> SummarizeSessionAsync(
        string targetRole,
        string interviewType,
        string difficulty,
        List<(string Question, string Answer)> qaPairs,
        string persona,
        CancellationToken cancellationToken = default)
    {
        if (!IsConfigured || qaPairs.Count == 0)
        {
            return null;
        }

        var systemInstruction =
            $"You are acting as a {persona} conducting a mock interview for CareerMind. " +
            "Summarize the completed session grounded strictly in the candidate's submitted answers. " +
            "Provide a concise summary, key_strengths (up to 3), priority_improvements (up to 3), and next_steps (up to 3). " +
            "Never invent achievements, scores, or confidential company rubrics.";

        var formatted = string.Join("\n\n", qaPairs.Take(10).Select((p, idx) =>
            $"Q{idx + 1}: {p.Question}\nAnswer: {Truncate(p.Answer, 1000)}"));

        var prompt =
            $"Target Role: {targetRole}\nPersona: {persona} | Interview Type: {interviewType} | Difficulty: {difficulty}\n\n{formatted}";

        var body = BuildGenerateBody(systemInstruction, prompt, temperature: 0.2, maxOutputTokens: 2048, responseSchema: OverallFeedbackSchema);

        try
        {
            var rawJson = await SendGenerateContentAsync(body, cancellationToken);
            if (string.IsNullOrWhiteSpace(rawJson))
            {
                return null;
            }

            return JsonSerializer.Deserialize<InterviewOverallFeedbackDto>(rawJson, SnakeCaseJson);
        }
        catch (Exception) when (!cancellationToken.IsCancellationRequested)
        {
            return null;
        }
    }

    public GeminiInterviewErrorInfo ClassifyError(Exception ex)
    {
        var model = ConfiguredModel;
        if (ex is TaskCanceledException or TimeoutException)
        {
            return new GeminiInterviewErrorInfo(
                "GEMINI_TIMEOUT",
                $"Gemini ({model}) took too long to generate your question. Please click Retry.",
                StatusCodes.Status504GatewayTimeout,
                true);
        }

        if (ex is GeminiHttpException gex)
        {
            var lower = (gex.SafeMessage + " " + gex.ApiStatus).ToLowerInvariant();
            if (gex.StatusCode is 408 or 504 || lower.Contains("deadline_exceeded"))
            {
                return new GeminiInterviewErrorInfo("GEMINI_TIMEOUT", $"Gemini ({model}) timed out. Please click Retry.", gex.StatusCode, true);
            }
            if (gex.StatusCode == 429 || lower.Contains("resource_exhausted"))
            {
                var isDaily = lower.Contains("perday") || lower.Contains("per_day") || lower.Contains("daily") || lower.Contains("rpd") || lower.Contains("quota");
                return isDaily
                    ? new GeminiInterviewErrorInfo("GEMINI_QUOTA_EXHAUSTED", $"Google Gemini daily quota for {model} is exhausted.", 429, false)
                    : new GeminiInterviewErrorInfo("GEMINI_RATE_LIMIT", $"Temporary Gemini rate limit reached for {model}. Please wait a moment and click Retry.", 429, true, 5);
            }
            if (gex.StatusCode is 401 or 403)
            {
                return new GeminiInterviewErrorInfo("GEMINI_AUTH_ERROR", "Google Gemini API authentication failed. Verify Gemini API key configuration.", gex.StatusCode, false);
            }
            if (gex.StatusCode == 400)
            {
                return new GeminiInterviewErrorInfo("GEMINI_INVALID_REQUEST", "Gemini rejected the interview prompt request.", 400, false);
            }
            if (gex.StatusCode == 404)
            {
                return new GeminiInterviewErrorInfo("GEMINI_MODEL_NOT_FOUND", $"Configured Gemini model '{model}' was not found.", 404, false);
            }
            return new GeminiInterviewErrorInfo("GEMINI_UNAVAILABLE", $"Google Gemini ({model}) is temporarily unavailable. Please click Retry.", gex.StatusCode, true);
        }

        return new GeminiInterviewErrorInfo("GEMINI_UNAVAILABLE", $"Google Gemini ({model}) is temporarily unavailable. Please click Retry.", StatusCodes.Status503ServiceUnavailable, true);
    }

    public string CleanOpeningQuestionText(string rawText)
    {
        var text = MultiSpaceRegex().Replace((rawText ?? string.Empty).Trim(), " ");
        text = EdgeTrimRegex().Replace(text, string.Empty).Trim();
        return text;
    }

    private static (string SystemInstruction, string Prompt) BuildOpeningPrompt(
        string targetRole,
        string interviewType,
        string difficulty,
        string persona,
        string? studentContext,
        List<string>? recentQuestions,
        string? focusAngle)
    {
        var systemInstruction =
            $"You are a real company {persona} opening a {difficulty} {interviewType} mock interview for a {targetRole} candidate. " +
            "Greet briefly in 1 sentence and ask ONLY ONE clear, practical, scenario-based opening question ending with '?'. " +
            "Do NOT include bullet lists, evaluation rubrics, or multiple questions. Output plain conversational text only.";

        var contextPart = !string.IsNullOrWhiteSpace(studentContext)
            ? $"\nCandidate Context: {Truncate(studentContext, 600)}"
            : string.Empty;
        var anglePart = !string.IsNullOrWhiteSpace(focusAngle)
            ? $"\nFocus Angle: {focusAngle}"
            : string.Empty;
        var recentPart = recentQuestions is { Count: > 0 }
            ? "\nAvoid repeating:\n" + string.Join("\n", recentQuestions.Take(6).Select(q => $"- {Truncate(q, 160)}"))
            : string.Empty;

        var prompt = $"Role: {targetRole} | Type: {interviewType} | Difficulty: {difficulty} | Persona: {persona}{contextPart}{anglePart}{recentPart}";
        return (systemInstruction, prompt);
    }

    private object BuildGenerateBody(
        string systemInstruction,
        string prompt,
        double temperature,
        int maxOutputTokens,
        object? responseSchema)
    {
        var generationConfig = new Dictionary<string, object>
        {
            ["temperature"] = temperature,
            ["maxOutputTokens"] = maxOutputTokens
        };

        if (responseSchema is not null)
        {
            generationConfig["responseMimeType"] = "application/json";
            generationConfig["responseSchema"] = responseSchema;
        }

        // Preserve flash-lite rule: NEVER include thinkingConfig for flash-lite models
        return new
        {
            systemInstruction = new { parts = new[] { new { text = systemInstruction } } },
            contents = new[] { new { role = "user", parts = new[] { new { text = prompt } } } },
            generationConfig
        };
    }

    private async Task<string> SendGenerateContentAsync(object body, CancellationToken cancellationToken)
    {
        var apiKey = ResolveApiKey();
        var endpoint = $"{ResolveBaseUrl()}/{Uri.EscapeDataString(ResolveModel())}:generateContent";

        using var request = new HttpRequestMessage(HttpMethod.Post, endpoint);
        request.Headers.Add("x-goog-api-key", apiKey);
        request.Content = new StringContent(JsonSerializer.Serialize(body), Encoding.UTF8, "application/json");

        using var cts = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        cts.CancelAfter(TimeSpan.FromMilliseconds(ResolveTimeoutMs()));

        using var response = await httpClient.SendAsync(request, cts.Token);
        var responseText = await response.Content.ReadAsStringAsync(cts.Token);

        if (!response.IsSuccessStatusCode)
        {
            throw CreateHttpException((int)response.StatusCode, responseText);
        }

        return ExtractTextFromCandidateJson(responseText) ?? string.Empty;
    }

    private static string? ExtractTextFromCandidateJson(string json)
    {
        try
        {
            using var doc = JsonDocument.Parse(json);
            if (!doc.RootElement.TryGetProperty("candidates", out var candidates) ||
                candidates.ValueKind != JsonValueKind.Array ||
                candidates.GetArrayLength() == 0)
            {
                return null;
            }

            var first = candidates[0];
            if (!first.TryGetProperty("content", out var content) ||
                !content.TryGetProperty("parts", out var parts) ||
                parts.ValueKind != JsonValueKind.Array)
            {
                return null;
            }

            var sb = new StringBuilder();
            foreach (var part in parts.EnumerateArray())
            {
                if (part.TryGetProperty("text", out var textEl) && textEl.ValueKind == JsonValueKind.String)
                {
                    sb.Append(textEl.GetString());
                }
            }

            return sb.ToString();
        }
        catch
        {
            return null;
        }
    }

    private static GeminiHttpException CreateHttpException(int statusCode, string rawBody)
    {
        var apiStatus = string.Empty;
        var safeMsg = $"HTTP {statusCode}";
        try
        {
            using var doc = JsonDocument.Parse(rawBody);
            if (doc.RootElement.TryGetProperty("error", out var err))
            {
                if (err.TryGetProperty("status", out var st)) apiStatus = st.GetString() ?? string.Empty;
                if (err.TryGetProperty("message", out var msg)) safeMsg = Truncate(msg.GetString() ?? safeMsg, 220);
            }
        }
        catch
        {
            // Keep generic safe message
        }

        return new GeminiHttpException(statusCode, apiStatus, safeMsg);
    }

    private string ResolveProvider() =>
        (!string.IsNullOrWhiteSpace(options.Value.Provider)
            ? options.Value.Provider
            : configuration["AI_PROVIDER"] ?? "gemini").Trim().ToLowerInvariant();

    private string ResolveApiKey() =>
        (!string.IsNullOrWhiteSpace(options.Value.ApiKey)
            ? options.Value.ApiKey
            : configuration["GEMINI_API_KEY"] ?? configuration["AI_API_KEY"] ?? string.Empty).Trim().Trim('"', '\'');

    private string ResolveModel() =>
        (!string.IsNullOrWhiteSpace(options.Value.Model)
            ? options.Value.Model
            : configuration["GEMINI_MODEL"] ?? "gemini-3.5-flash-lite").Trim();

    private string ResolveBaseUrl() =>
        (!string.IsNullOrWhiteSpace(options.Value.BaseUrl)
            ? options.Value.BaseUrl
            : "https://generativelanguage.googleapis.com/v1beta/models").Trim().TrimEnd('/');

    private int ResolveTimeoutMs() => Math.Clamp(options.Value.RequestTimeoutMs > 0 ? options.Value.RequestTimeoutMs : 45000, 5000, 180000);

    private static string Truncate(string? value, int maxLen)
    {
        if (string.IsNullOrEmpty(value)) return string.Empty;
        return value.Length <= maxLen ? value : value[..maxLen];
    }

    private sealed class GeminiHttpException(int statusCode, string apiStatus, string safeMessage)
        : Exception(safeMessage)
    {
        public int StatusCode { get; } = statusCode;
        public string ApiStatus { get; } = apiStatus;
        public string SafeMessage { get; } = safeMessage;
    }
}
