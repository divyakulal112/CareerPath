using System.Collections.Concurrent;
using System.Diagnostics;
using System.Runtime.CompilerServices;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using CareerMind.Api.DTOs;
using CareerMind.Api.Interfaces;
using CareerMind.Api.Middleware;
using CareerMind.Api.Models;

namespace CareerMind.Api.Services;

public sealed partial class InterviewService(
    ICurrentUserService currentUser,
    IProfileRepository profileRepository,
    IInterviewRepository interviewRepository,
    IGeminiInterviewClient geminiClient,
    ILogger<InterviewService> logger) : IInterviewService
{
    private static readonly ConcurrentDictionary<Guid, byte> InFlightOpeningSessions = new();

    private static readonly JsonSerializerOptions SnakeCaseJson = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.SnakeCaseLower,
        PropertyNameCaseInsensitive = true
    };

    private static readonly Dictionary<string, string> PersonaInstructions = new(StringComparer.Ordinal)
    {
        ["HR Recruiter"] =
            "Persona Style: Warm, structured HR Recruiter. Focus on motivation, communication clarity, " +
            "role alignment, teamwork, cultural adaptability, and concise storytelling (STAR structure).",
        ["Technical Lead"] =
            "Persona Style: Pragmatic Senior Technical Lead. Focus on hands-on engineering reasoning, " +
            "architecture choices, debugging steps, testing, data modeling, and technical trade-offs.",
        ["Hiring Manager"] =
            "Persona Style: Outcome-oriented Hiring Manager. Focus on ownership, problem prioritization, " +
            "impact on users or team goals, handling ambiguity, collaboration across stakeholders, and growth mindset."
    };

    private static readonly HashSet<string> AllowedTypes = new(StringComparer.Ordinal)
    {
        "Technical", "Behavioral", "HR", "Managerial", "Mixed"
    };

    private static readonly HashSet<string> AllowedDifficulties = new(StringComparer.Ordinal)
    {
        "Beginner", "Intermediate", "Advanced"
    };

    private static readonly Dictionary<string, string[]> FocusAngles = new(StringComparer.Ordinal)
    {
        ["Technical"] =
        [
            "real-world debugging, incident triage, and root-cause analysis",
            "system/component design trade-offs under realistic constraints",
            "code quality, automated testing, and preventing regressions",
            "data modeling, API contracts, and performance bottlenecks"
        ],
        ["Behavioral"] =
        [
            "navigating ambiguity and changing requirements under a deadline",
            "resolving technical or team disagreement constructively",
            "owning a mistake or project setback and lessons applied"
        ],
        ["HR"] =
        [
            "role motivation, career trajectory, and alignment with the target function",
            "communication clarity, feedback receptiveness, and team culture fit",
            "strengths, active growth areas, and self-directed learning habits"
        ],
        ["Managerial"] =
        [
            "prioritizing competing deliverables when scope exceeds time",
            "aligning stakeholders with conflicting goals or expectations",
            "making a pragmatic trade-off between speed, quality, and user impact"
        ],
        ["Mixed"] =
        [
            "hands-on project architecture and personal engineering contribution",
            "practical workplace debugging or problem-solving scenario",
            "prioritizing trade-offs under ambiguity and tight timelines",
            "cross-team collaboration, communication, and handling disagreement"
        ]
    };

    private static readonly string[] ForbiddenMetaPhrases =
    [
        "as an ai", "as a language model", "evaluation:", "relevance:",
        "clarity:", "completeness:", "feedback:", "score:", "rubric:"
    ];

    private static readonly HashSet<string> Stopwords = new(StringComparer.Ordinal)
    {
        "a", "an", "and", "are", "as", "at", "be", "been", "being", "by", "can", "could",
        "did", "do", "does", "for", "from", "had", "has", "have", "how", "if", "in", "into",
        "is", "it", "its", "me", "more", "most", "my", "of", "on", "one", "or", "our", "out",
        "role", "share", "should", "so", "some", "tell", "that", "the", "their", "them", "then",
        "there", "these", "they", "this", "those", "to", "walk", "was", "we", "were", "what",
        "when", "where", "which", "who", "why", "will", "with", "would", "you", "your"
    };

    [GeneratedRegex(@"[^a-z0-9]+")]
    private static partial Regex NonAlphaNumRegex();

    public async Task<InterviewSessionDetailDataDto> StartSessionAsync(
        InterviewSessionCreateDto payload,
        CancellationToken cancellationToken = default)
    {
        var userId = RequireUserId();
        var (targetRole, interviewType, difficulty, persona, questionCount) = ValidateCreatePayload(payload);

        var profile = await profileRepository.GetByUserIdAsync(userId, trackChanges: false, cancellationToken);
        if (profile is null)
        {
            throw new ApiException(
                "Please complete and save your Student Profile before starting a mock interview.",
                StatusCodes.Status400BadRequest,
                "PROFILE_REQUIRED");
        }

        var (session, _) = await EnsureOrCreateSessionAsync(
            profile.Id, payload.SessionId, targetRole, interviewType, difficulty, persona, questionCount, cancellationToken);

        var existingAnswers = await interviewRepository.GetAnswersBySessionIdAsync(session.Id, trackChanges: false, cancellationToken);
        if (existingAnswers.Count > 0)
        {
            return ToSessionDetailDto(session, existingAnswers);
        }

        if (!InFlightOpeningSessions.TryAdd(session.Id, 0))
        {
            throw new ApiException(
                "Opening question generation is already in progress for this session.",
                StatusCodes.Status409Conflict,
                "OPENING_IN_PROGRESS");
        }

        try
        {
            if (!geminiClient.IsConfigured)
            {
                throw new ApiException(
                    "Gemini AI is not configured. Please check Gemini:ApiKey (or GEMINI_API_KEY).",
                    StatusCodes.Status503ServiceUnavailable,
                    "AI_NOT_CONFIGURED");
            }

            var (contextStr, recentQuestions) = await BuildStartupContextAsync(profile, cancellationToken);
            var focusAngle = PickFocusAngle(interviewType, 0);

            var (qCat, qText, err) = await geminiClient.GenerateOpeningQuestionAsync(
                targetRole, interviewType, difficulty, persona, contextStr, recentQuestions, focusAngle, cancellationToken);

            if (err is not null || string.IsNullOrWhiteSpace(qText))
            {
                var statusCode = err?.Code == "GEMINI_TIMEOUT"
                    ? StatusCodes.Status504GatewayTimeout
                    : err?.Code is "GEMINI_RATE_LIMIT" or "GEMINI_QUOTA_EXHAUSTED"
                        ? StatusCodes.Status429TooManyRequests
                        : StatusCodes.Status503ServiceUnavailable;

                throw new ApiException(
                    err?.Message ?? "Unable to generate opening interview question. Please retry.",
                    statusCode,
                    err?.Code ?? "GEMINI_UNAVAILABLE");
            }

            return await SaveOpeningQuestionIdempotentAsync(session, qCat ?? "Technical", qText, cancellationToken);
        }
        finally
        {
            InFlightOpeningSessions.TryRemove(session.Id, out _);
        }
    }

    public async IAsyncEnumerable<string> StreamSessionStartAsync(
        InterviewSessionCreateDto payload,
        [EnumeratorCancellation] CancellationToken cancellationToken = default)
    {
        var totalSw = Stopwatch.StartNew();
        Guid? lockedSessionId = null;
        string? sessionIdStr = payload.SessionId?.ToString();

        var userId = RequireUserId();
        var (targetRole, interviewType, difficulty, persona, questionCount) = ValidateCreatePayload(payload);

        var ctxSw = Stopwatch.StartNew();
        var profile = await profileRepository.GetByUserIdAsync(userId, trackChanges: false, cancellationToken);
        if (profile is null)
        {
            yield return SerializeNdjson(new
            {
                type = "error",
                code = "PROFILE_REQUIRED",
                retryable = false,
                message = "Please complete and save your Student Profile before starting a mock interview."
            });
            yield break;
        }

        var (contextStr, recentQuestions) = await BuildStartupContextAsync(profile, cancellationToken);
        var contextMs = Math.Round(ctxSw.Elapsed.TotalMilliseconds, 1);

        InterviewSession? session = null;
        var createdNew = false;
        ApiException? sessionErr = null;
        try
        {
            (session, createdNew) = await EnsureOrCreateSessionAsync(
                profile.Id, payload.SessionId, targetRole, interviewType, difficulty, persona, questionCount, cancellationToken);
            sessionIdStr = session.Id.ToString();
        }
        catch (ApiException ex)
        {
            sessionErr = ex;
        }

        if (sessionErr is not null || session is null)
        {
            yield return SerializeNdjson(new
            {
                type = "error",
                code = sessionErr?.ErrorCode ?? "HTTP_ERROR",
                session_id = sessionIdStr,
                retryable = sessionErr is not null && (sessionErr.StatusCode >= 500 || sessionErr.StatusCode == 429),
                message = sessionErr?.Message ?? "Interview session could not be initialized."
            });
            yield break;
        }

        var existingAnswers = await interviewRepository.GetAnswersBySessionIdAsync(session.Id, trackChanges: false, cancellationToken);
        if (existingAnswers.Count > 0)
        {
            yield return SerializeNdjson(new
            {
                type = "done",
                data = ToSessionDetailDto(session, existingAnswers),
                timings = new
                {
                    context_ms = contextMs,
                    gemini_ms = 0.0,
                    total_ms = Math.Round(totalSw.Elapsed.TotalMilliseconds, 1)
                }
            });
            yield break;
        }

        if (!InFlightOpeningSessions.TryAdd(session.Id, 0))
        {
            yield return SerializeNdjson(new
            {
                type = "error",
                code = "OPENING_IN_PROGRESS",
                session_id = sessionIdStr,
                retryable = true,
                retry_after_seconds = 3,
                message = "Your opening question is already being prepared. Please wait a moment."
            });
            yield break;
        }

        lockedSessionId = session.Id;
        try
        {
            if (!geminiClient.IsConfigured)
            {
                yield return SerializeNdjson(new
                {
                    type = "error",
                    code = "AI_NOT_CONFIGURED",
                    session_id = sessionIdStr,
                    retryable = false,
                    message = "Gemini AI is not configured. Please check Gemini:ApiKey (or GEMINI_API_KEY)."
                });
                yield break;
            }

            var focusAngle = PickFocusAngle(interviewType, 0);

            yield return SerializeNdjson(new
            {
                type = "status",
                stage = "session_ready",
                session_id = sessionIdStr,
                created_new = createdNew,
                timings = new { context_ms = contextMs, prompt_prep_ms = 0.0 }
            });

            var geminiSw = Stopwatch.StartNew();
            double? ttftMs = null;
            var buffer = new StringBuilder();
            GeminiInterviewErrorInfo? streamError = null;

            var enumerator = geminiClient.StreamOpeningQuestionAsync(
                targetRole, interviewType, difficulty, persona, contextStr, recentQuestions, focusAngle, cancellationToken)
                .GetAsyncEnumerator(cancellationToken);

            await using (enumerator)
            {
                while (true)
                {
                    bool moved;
                    try
                    {
                        moved = await enumerator.MoveNextAsync();
                    }
                    catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
                    {
                        yield break;
                    }
                    catch (Exception ex)
                    {
                        streamError = geminiClient.ClassifyError(ex);
                        logger.LogWarning(
                            "interview_stream_start failed session_id={SessionId} code={Code} status={Status}",
                            sessionIdStr, streamError.Code, streamError.HttpStatus);
                        break;
                    }

                    if (!moved)
                    {
                        break;
                    }

                    var piece = enumerator.Current;
                    if (!string.IsNullOrEmpty(piece))
                    {
                        ttftMs ??= Math.Round(geminiSw.Elapsed.TotalMilliseconds, 1);
                        buffer.Append(piece);
                        yield return SerializeNdjson(new { type = "delta", text = piece });
                    }
                }
            }

            var geminiMs = Math.Round(geminiSw.Elapsed.TotalMilliseconds, 1);
            if (streamError is not null)
            {
                yield return SerializeNdjson(new
                {
                    type = "error",
                    code = streamError.Code,
                    session_id = sessionIdStr,
                    retryable = streamError.Retryable,
                    retry_after_seconds = streamError.RetryAfterSeconds,
                    message = streamError.Message,
                    timings = new
                    {
                        context_ms = contextMs,
                        gemini_ms = geminiMs,
                        total_ms = Math.Round(totalSw.Elapsed.TotalMilliseconds, 1)
                    }
                });
                yield break;
            }

            var cleanedText = geminiClient.CleanOpeningQuestionText(buffer.ToString());
            if (cleanedText.Length < 10)
            {
                yield return SerializeNdjson(new
                {
                    type = "error",
                    code = "GEMINI_EMPTY",
                    session_id = sessionIdStr,
                    retryable = true,
                    message = "Gemini returned an empty response. Please click Retry."
                });
                yield break;
            }

            var qCat = interviewType != "Mixed" ? interviewType : "Technical";
            var saveSw = Stopwatch.StartNew();
            var detail = await SaveOpeningQuestionIdempotentAsync(session, qCat, cleanedText, cancellationToken);
            var dbSaveMs = Math.Round(saveSw.Elapsed.TotalMilliseconds, 1);

            yield return SerializeNdjson(new
            {
                type = "done",
                data = detail,
                timings = new
                {
                    context_ms = contextMs,
                    gemini_ttft_ms = ttftMs ?? geminiMs,
                    gemini_ms = geminiMs,
                    db_save_ms = dbSaveMs,
                    total_ms = Math.Round(totalSw.Elapsed.TotalMilliseconds, 1)
                }
            });
        }
        finally
        {
            if (lockedSessionId.HasValue)
            {
                InFlightOpeningSessions.TryRemove(lockedSessionId.Value, out _);
            }
        }
    }

    public async Task<List<InterviewSessionDataDto>> GetMySessionsAsync(CancellationToken cancellationToken = default)
    {
        var userId = RequireUserId();
        var profileId = await profileRepository.GetProfileIdByUserIdAsync(userId, cancellationToken);
        if (!profileId.HasValue)
        {
            return [];
        }

        var sessions = await interviewRepository.GetSessionsByProfileIdAsync(profileId.Value, cancellationToken);
        return sessions.Select(ToSessionDto).ToList();
    }

    public async Task<InterviewSessionDetailDataDto> GetMySessionDetailAsync(Guid sessionId, CancellationToken cancellationToken = default)
    {
        var session = await GetOwnedSessionOrThrowAsync(sessionId, trackChanges: false, cancellationToken);
        var answers = await interviewRepository.GetAnswersBySessionIdAsync(session.Id, trackChanges: false, cancellationToken);
        return ToSessionDetailDto(session, answers);
    }

    public async Task<(InterviewAnswerDataDto SavedAnswer, InterviewAnswerDataDto? NextQuestion, bool SessionReadyToComplete)> SubmitAnswerAsync(
        Guid sessionId,
        InterviewAnswerSubmitDto payload,
        CancellationToken cancellationToken = default)
    {
        var cleanAnswer = (payload.AnswerText ?? string.Empty).Trim();
        if (cleanAnswer.Length < 5 || cleanAnswer.Length > 4000)
        {
            throw new ApiException("Answer must be between 5 and 4000 characters.", StatusCodes.Status400BadRequest, "INVALID_ANSWER");
        }

        var session = await GetOwnedSessionOrThrowAsync(sessionId, trackChanges: true, cancellationToken);
        if (string.Equals(session.Status, "Completed", StringComparison.OrdinalIgnoreCase))
        {
            throw new ApiException("Cannot submit answers to a completed interview session.", StatusCodes.Status400BadRequest, "SESSION_COMPLETED");
        }

        var allAnswers = await interviewRepository.GetAnswersBySessionIdAsync(session.Id, trackChanges: true, cancellationToken);
        var target = allAnswers.FirstOrDefault(a => a.QuestionOrder == payload.QuestionOrder)
            ?? throw new ApiException("Interview question not found in this session.", StatusCodes.Status404NotFound, "QUESTION_NOT_FOUND");

        if (!string.IsNullOrWhiteSpace(target.AnswerText))
        {
            throw new ApiException("An answer has already been submitted for this question.", StatusCodes.Status409Conflict, "ANSWER_ALREADY_SUBMITTED");
        }

        var persona = PersonaInstructions.ContainsKey(session.Persona) ? session.Persona : "Technical Lead";
        var personaInstructions = PersonaInstructions[persona];
        var interviewType = AllowedTypes.Contains(session.InterviewType) ? session.InterviewType : "Mixed";
        var difficulty = AllowedDifficulties.Contains(session.Difficulty) ? session.Difficulty : "Intermediate";
        var totalMainQuestions = session.TotalQuestions > 0 ? session.TotalQuestions : 5;

        var conversationHistory = allAnswers
            .Where(a => !string.IsNullOrWhiteSpace(a.AnswerText))
            .Select(a => (a.QuestionText, a.AnswerText!))
            .ToList();
        var previousQuestions = allAnswers.Select(a => a.QuestionText).ToList();
        var recentQuestions = await interviewRepository.GetRecentQuestionTextsAsync(session.ProfileId, session.Id, cancellationToken: cancellationToken);

        var profile = await profileRepository.GetByIdAsync(session.ProfileId, trackChanges: false, cancellationToken);
        var studentContext = profile is not null
            ? (await BuildStartupContextAsync(profile, cancellationToken)).Context
            : null;

        var existingFollowUpParents = allAnswers
            .Where(a => a.IsFollowUp && a.ParentQuestionOrder.HasValue)
            .Select(a => a.ParentQuestionOrder!.Value)
            .ToHashSet();

        var allowFollowUp = !target.IsFollowUp && !existingFollowUpParents.Contains(payload.QuestionOrder);
        var mainRows = allAnswers.Where(a => !a.IsFollowUp).ToList();
        var unansweredOtherRows = allAnswers
            .Where(a => a.QuestionOrder != payload.QuestionOrder && string.IsNullOrWhiteSpace(a.AnswerText))
            .ToList();
        var remainingMain = Math.Max(0, totalMainQuestions - mainRows.Count);
        var needNextMain = remainingMain > 0 && unansweredOtherRows.Count == 0;

        // STEP 1: Evaluate the submitted answer independently
        var (fbStatus, evaluation, evalErr) = await geminiClient.EvaluateAnswerAsync(
            session.TargetRole,
            interviewType,
            difficulty,
            target.QuestionText,
            cleanAnswer,
            persona,
            personaInstructions,
            target.QuestionCategory,
            cancellationToken);

        string feedbackJson;
        if (fbStatus == "evaluated" && evaluation is not null)
        {
            if (evaluation.ActionableSuggestions.Count == 0 && !string.IsNullOrWhiteSpace(evaluation.ActionableTip))
            {
                evaluation.ActionableSuggestions.Add(evaluation.ActionableTip);
            }
            else if (evaluation.ActionableSuggestions.Count > 0 && string.IsNullOrWhiteSpace(evaluation.ActionableTip))
            {
                evaluation.ActionableTip = evaluation.ActionableSuggestions[0];
            }
            feedbackJson = JsonSerializer.Serialize(evaluation, SnakeCaseJson);
        }
        else
        {
            fbStatus = "ai_unavailable";
            feedbackJson = JsonSerializer.Serialize(new
            {
                status = "ai_unavailable",
                message = evalErr ?? "AI feedback is temporarily unavailable. Your answer was saved."
            });
        }

        var nowUtc = DateTime.UtcNow;
        target.AnswerText = cleanAnswer;
        target.FeedbackStatus = fbStatus;
        target.Feedback = feedbackJson;
        target.AnsweredAt = nowUtc;
        await interviewRepository.SaveAnswerAsync(target, cancellationToken);

        var savedAnswerDto = ToAnswerDto(target);

        // STEP 2: Dynamically plan next follow-up or next main question
        InterviewAnswerDataDto? nextQuestionDto = null;
        if (unansweredOtherRows.Count == 0 && (allowFollowUp || needNextMain))
        {
            var nextOrder = allAnswers.Max(a => a.QuestionOrder) + 1;
            var focusAngle = PickFocusAngle(interviewType, mainRows.Count);

            var chosenIsFollowUp = false;
            string? chosenText = null;
            string? chosenCategory = null;

            if (geminiClient.IsConfigured)
            {
                string? rejectionReason = null;
                for (var attempt = 0; attempt < 2; attempt++)
                {
                    var plan = await geminiClient.PlanNextQuestionAsync(
                        session.TargetRole,
                        interviewType,
                        difficulty,
                        persona,
                        personaInstructions,
                        target.QuestionText,
                        cleanAnswer,
                        conversationHistory,
                        previousQuestions,
                        allowFollowUp,
                        needNextMain,
                        remainingMain,
                        studentContext,
                        recentQuestions,
                        focusAngle,
                        rejectionReason,
                        cancellationToken);

                    if (plan is null) break;

                    if (allowFollowUp && plan.ShouldAskFollowUp && !string.IsNullOrWhiteSpace(plan.FollowUpQuestion))
                    {
                        var (ok, reason) = ValidateGeneratedQuestion(plan.FollowUpQuestion, previousQuestions, null);
                        if (ok)
                        {
                            chosenIsFollowUp = true;
                            chosenText = plan.FollowUpQuestion.Trim();
                            chosenCategory = "Follow-Up";
                            break;
                        }
                        rejectionReason = reason;
                    }
                    else if (needNextMain && !string.IsNullOrWhiteSpace(plan.NextMainQuestion))
                    {
                        var (ok, reason) = ValidateGeneratedQuestion(plan.NextMainQuestion, previousQuestions, recentQuestions);
                        if (ok)
                        {
                            chosenIsFollowUp = false;
                            chosenText = plan.NextMainQuestion.Trim();
                            chosenCategory = !string.IsNullOrWhiteSpace(plan.NextQuestionCategory)
                                ? plan.NextQuestionCategory.Trim()
                                : (interviewType != "Mixed" ? interviewType : "Technical");
                            break;
                        }
                        rejectionReason = reason;
                        focusAngle = PickFocusAngle(interviewType, mainRows.Count + 1);
                    }
                    else if (!needNextMain)
                    {
                        break;
                    }
                    else
                    {
                        rejectionReason = "Provide a clear next_main_question when should_ask_follow_up is false.";
                    }
                }
            }

            if (chosenText is null && needNextMain)
            {
                (chosenCategory, chosenText) = PickNonRepeatingFallback(
                    session.TargetRole, interviewType, difficulty, persona, previousQuestions, recentQuestions);
                chosenIsFollowUp = false;
            }

            if (!string.IsNullOrWhiteSpace(chosenText))
            {
                var nextAnswer = new InterviewAnswer
                {
                    Id = Guid.NewGuid(),
                    SessionId = session.Id,
                    QuestionOrder = nextOrder,
                    QuestionText = chosenText,
                    QuestionCategory = chosenCategory,
                    IsFollowUp = chosenIsFollowUp,
                    ParentQuestionOrder = chosenIsFollowUp ? payload.QuestionOrder : null,
                    AnswerText = null,
                    FeedbackStatus = "pending",
                    Feedback = null,
                    AnsweredAt = null,
                    CreatedAt = nowUtc
                };

                await interviewRepository.CreateAnswerAsync(nextAnswer, cancellationToken);
                nextQuestionDto = ToAnswerDto(nextAnswer);
            }
        }

        var answeredMainCount = Math.Min(
            mainRows.Count(r => r.QuestionOrder == payload.QuestionOrder || !string.IsNullOrWhiteSpace(r.AnswerText)),
            totalMainQuestions);

        session.AnsweredQuestions = answeredMainCount;
        session.UpdatedAt = nowUtc;
        await interviewRepository.SaveSessionAsync(session, cancellationToken);

        var readyToComplete = nextQuestionDto is null && unansweredOtherRows.Count == 0 && answeredMainCount >= totalMainQuestions;
        return (savedAnswerDto, nextQuestionDto, readyToComplete);
    }

    public async Task<InterviewSessionDetailDataDto> CompleteSessionAsync(Guid sessionId, CancellationToken cancellationToken = default)
    {
        var session = await GetOwnedSessionOrThrowAsync(sessionId, trackChanges: true, cancellationToken);
        var answers = await interviewRepository.GetAnswersBySessionIdAsync(session.Id, trackChanges: false, cancellationToken);

        if (string.Equals(session.Status, "Completed", StringComparison.OrdinalIgnoreCase))
        {
            return ToSessionDetailDto(session, answers);
        }

        var qaPairs = answers
            .Where(a => !string.IsNullOrWhiteSpace(a.AnswerText))
            .Select(a => (a.QuestionText, a.AnswerText!))
            .ToList();

        var answeredMain = Math.Min(
            answers.Count(a => !a.IsFollowUp && !string.IsNullOrWhiteSpace(a.AnswerText)),
            session.TotalQuestions);

        string? overallFeedbackJson = null;
        if (geminiClient.IsConfigured && qaPairs.Count > 0)
        {
            var overall = await geminiClient.SummarizeSessionAsync(
                session.TargetRole, session.InterviewType, session.Difficulty, qaPairs, session.Persona, cancellationToken);
            if (overall is not null)
            {
                overallFeedbackJson = JsonSerializer.Serialize(overall, SnakeCaseJson);
            }
        }

        session.Status = "Completed";
        session.AnsweredQuestions = answeredMain;
        session.OverallFeedback = overallFeedbackJson;
        session.UpdatedAt = DateTime.UtcNow;
        await interviewRepository.SaveSessionAsync(session, cancellationToken);

        return ToSessionDetailDto(session, answers);
    }

    public async Task<string> DeleteSessionAsync(Guid sessionId, CancellationToken cancellationToken = default)
    {
        var session = await GetOwnedSessionOrThrowAsync(sessionId, trackChanges: true, cancellationToken);
        await interviewRepository.DeleteSessionAsync(session, cancellationToken);
        return session.Id.ToString();
    }

    private Guid RequireUserId() =>
        currentUser.UserId ?? throw new ApiException(
            "Authentication required. Missing or invalid Bearer access token.",
            StatusCodes.Status401Unauthorized,
            "UNAUTHORIZED");

    private async Task<InterviewSession> GetOwnedSessionOrThrowAsync(Guid sessionId, bool trackChanges, CancellationToken cancellationToken)
    {
        var userId = RequireUserId();
        var ownedProfileId = await profileRepository.GetProfileIdByUserIdAsync(userId, cancellationToken);
        if (!ownedProfileId.HasValue)
        {
            throw new ApiException("Interview session not found.", StatusCodes.Status404NotFound, "SESSION_NOT_FOUND");
        }

        var session = await interviewRepository.GetSessionByIdAsync(sessionId, trackChanges, cancellationToken);
        if (session is null || session.ProfileId != ownedProfileId.Value)
        {
            throw new ApiException("Interview session not found.", StatusCodes.Status404NotFound, "SESSION_NOT_FOUND");
        }

        return session;
    }

    private async Task<(InterviewSession Session, bool CreatedNew)> EnsureOrCreateSessionAsync(
        Guid profileId,
        Guid? existingSessionId,
        string targetRole,
        string interviewType,
        string difficulty,
        string persona,
        int questionCount,
        CancellationToken cancellationToken)
    {
        if (existingSessionId.HasValue)
        {
            var existing = await GetOwnedSessionOrThrowAsync(existingSessionId.Value, trackChanges: false, cancellationToken);
            return (existing, false);
        }

        var now = DateTime.UtcNow;
        var session = new InterviewSession
        {
            Id = Guid.NewGuid(),
            ProfileId = profileId,
            TargetRole = targetRole,
            InterviewType = interviewType,
            Difficulty = difficulty,
            Persona = persona,
            Status = "In Progress",
            TotalQuestions = questionCount,
            AnsweredQuestions = 0,
            OverallFeedback = null,
            CreatedAt = now,
            UpdatedAt = now
        };

        await interviewRepository.CreateSessionAsync(session, cancellationToken);
        return (session, true);
    }

    private async Task<InterviewSessionDetailDataDto> SaveOpeningQuestionIdempotentAsync(
        InterviewSession session,
        string category,
        string questionText,
        CancellationToken cancellationToken)
    {
        var existing = await interviewRepository.GetAnswersBySessionIdAsync(session.Id, trackChanges: false, cancellationToken);
        if (existing.Count > 0)
        {
            return ToSessionDetailDto(session, existing);
        }

        var opening = new InterviewAnswer
        {
            Id = Guid.NewGuid(),
            SessionId = session.Id,
            QuestionOrder = 1,
            QuestionText = questionText,
            QuestionCategory = category,
            IsFollowUp = false,
            ParentQuestionOrder = null,
            AnswerText = null,
            FeedbackStatus = "pending",
            Feedback = null,
            AnsweredAt = null,
            CreatedAt = DateTime.UtcNow
        };

        await interviewRepository.CreateAnswerAsync(opening, cancellationToken);
        return ToSessionDetailDto(session, [opening]);
    }

    private async Task<(string? Context, List<string> RecentQuestions)> BuildStartupContextAsync(
        StudentProfile profile,
        CancellationToken cancellationToken)
    {
        var skills = await profileRepository.GetTechnicalSkillNamesAsync(profile.Id, cancellationToken);
        var projects = await interviewRepository.GetStudentResumeProjectSnippetsAsync(profile.Id, 2, cancellationToken);
        var recent = await interviewRepository.GetRecentQuestionTextsAsync(profile.Id, sessionLimit: 2, questionLimit: 6, cancellationToken: cancellationToken);

        var parts = new List<string>();
        if (skills.Count > 0) parts.Add($"Skills: {string.Join(", ", skills.Take(10))}");
        if (projects.Count > 0) parts.Add($"Projects: {string.Join("; ", projects.Take(2))}");

        return (parts.Count > 0 ? string.Join(" | ", parts) : null, recent);
    }

    private static (string TargetRole, string InterviewType, string Difficulty, string Persona, int QuestionCount) ValidateCreatePayload(
        InterviewSessionCreateDto payload)
    {
        var targetRole = (payload.TargetRole ?? string.Empty).Trim();
        if (targetRole.Length < 2 || targetRole.Length > 120)
        {
            throw new ApiException("target_role must be between 2 and 120 characters.", StatusCodes.Status400BadRequest, "INVALID_ROLE");
        }

        var interviewType = string.IsNullOrWhiteSpace(payload.InterviewType) ? "Mixed" : payload.InterviewType.Trim();
        if (!AllowedTypes.Contains(interviewType))
        {
            throw new ApiException($"Unsupported interview_type '{interviewType}'.", StatusCodes.Status400BadRequest, "INVALID_INTERVIEW_TYPE");
        }

        var difficulty = string.IsNullOrWhiteSpace(payload.Difficulty) ? "Intermediate" : payload.Difficulty.Trim();
        if (!AllowedDifficulties.Contains(difficulty))
        {
            throw new ApiException($"Unsupported difficulty '{difficulty}'.", StatusCodes.Status400BadRequest, "INVALID_DIFFICULTY");
        }

        var persona = string.IsNullOrWhiteSpace(payload.Persona) ? "Technical Lead" : payload.Persona.Trim();
        if (!PersonaInstructions.ContainsKey(persona))
        {
            throw new ApiException($"Unsupported persona '{persona}'.", StatusCodes.Status400BadRequest, "INVALID_PERSONA");
        }

        var questionCount = payload.QuestionCount is >= 3 and <= 8 ? payload.QuestionCount : 5;
        return (targetRole, interviewType, difficulty, persona, questionCount);
    }

    private static string PickFocusAngle(string interviewType, int turnIndex)
    {
        var angles = FocusAngles.TryGetValue(interviewType, out var list) ? list : FocusAngles["Mixed"];
        return angles[turnIndex % angles.Length];
    }

    private static (bool Ok, string? Reason) ValidateGeneratedQuestion(
        string? candidate,
        List<string> sessionQuestions,
        List<string>? recentQuestions)
    {
        var text = (candidate ?? string.Empty).Trim();
        if (text.Length < 20) return (false, "Question is too short or empty.");
        if (text.Length > 650) return (false, "Question is too long; keep it concise.");
        if (!text.Contains('?')) return (false, "Question must contain a clear question ending with '?'.");
        if (text.Count(c => c == '?') > 1) return (false, "Ask only ONE question at a time.");

        var lower = text.ToLowerInvariant();
        foreach (var phrase in ForbiddenMetaPhrases)
        {
            if (lower.Contains(phrase)) return (false, $"Question leaked meta phrasing ('{phrase}').");
        }

        if (IsDuplicateQuestion(text, sessionQuestions)) return (false, "Question duplicates an existing session question.");
        if (recentQuestions is { Count: > 0 } && IsDuplicateQuestion(text, recentQuestions)) return (false, "Question repeats a recent session question.");

        return (true, null);
    }

    private static bool IsDuplicateQuestion(string candidate, List<string> existing)
    {
        var candKey = NormalizeKey(candidate);
        if (candKey.Length < 12) return true;
        var candTokens = ContentTokens(candKey);

        foreach (var ex in existing)
        {
            var exKey = NormalizeKey(ex);
            if (string.IsNullOrEmpty(exKey)) continue;
            if (exKey == candKey) return true;

            var exTokens = ContentTokens(exKey);
            if (candTokens.Count > 0 && exTokens.Count > 0)
            {
                var intersection = candTokens.Intersect(exTokens).Count();
                var union = candTokens.Union(exTokens).Count();
                if (union > 0 && (double)intersection / union >= 0.58)
                {
                    return true;
                }
            }
        }

        return false;
    }

    private static string NormalizeKey(string text) =>
        NonAlphaNumRegex().Replace((text ?? string.Empty).ToLowerInvariant(), " ").Trim();

    private static HashSet<string> ContentTokens(string normalizedKey) =>
        normalizedKey.Split(' ', StringSplitOptions.RemoveEmptyEntries)
            .Where(tok => tok.Length > 2 && !Stopwords.Contains(tok))
            .ToHashSet(StringComparer.Ordinal);

    private static (string Category, string QuestionText) PickNonRepeatingFallback(
        string targetRole,
        string interviewType,
        string difficulty,
        string persona,
        List<string> existing,
        List<string>? recent)
    {
        var role = targetRole.Trim();
        var levelHint = difficulty == "Beginner"
            ? "focusing on core fundamentals"
            : difficulty == "Advanced"
                ? "including trade-offs, edge cases, and architectural reasoning"
                : "with concrete examples from your projects or coursework";

        var bank = new List<(string Cat, string Text)>
        {
            ("Technical", $"Walk through a technical project you built that best demonstrates your readiness for a {role} role, {levelHint}?"),
            ("Technical", $"How do you diagnose and resolve a difficult bug or performance bottleneck when working on {role} tasks?"),
            ("Technical", "Explain a key design or implementation choice you made in a recent project and what alternatives you considered?"),
            ("Behavioral", "Tell me about a time you faced an ambiguous requirement or tight deadline—how did you prioritize and deliver?"),
            ("Behavioral", "Describe a situation where you disagreed with a teammate on an approach—how did you work through it constructively?"),
            ("HR", $"What motivated you to pursue a {role} career, and what kind of work excites you most?"),
            ("Managerial", $"Suppose two critical {role} deliverables are due in the same sprint—how would you decide what to prioritize and communicate it?")
        };

        var avoid = existing.Concat(recent ?? []).ToList();
        foreach (var item in bank)
        {
            if (!IsDuplicateQuestion(item.Text, avoid)) return item;
        }
        foreach (var item in bank)
        {
            if (!IsDuplicateQuestion(item.Text, existing)) return item;
        }

        var idx = existing.Count + 1;
        return (interviewType != "Mixed" ? interviewType : "Technical",
            $"Walk me through another concrete {role} scenario where you weighed trade-offs and justified your decision (topic {idx})?");
    }

    private static string SerializeNdjson(object evt) =>
        JsonSerializer.Serialize(evt, SnakeCaseJson) + "\n";

    private static JsonElement? ParseJsonElement(string? rawJson)
    {
        if (string.IsNullOrWhiteSpace(rawJson)) return null;
        try
        {
            using var doc = JsonDocument.Parse(rawJson);
            return doc.RootElement.Clone();
        }
        catch
        {
            return null;
        }
    }

    private static InterviewAnswerDataDto ToAnswerDto(InterviewAnswer row) => new(
        Id: row.Id.ToString(),
        SessionId: row.SessionId.ToString(),
        QuestionOrder: row.QuestionOrder,
        QuestionText: row.QuestionText,
        QuestionCategory: row.QuestionCategory,
        IsFollowUp: row.IsFollowUp,
        ParentQuestionOrder: row.ParentQuestionOrder,
        AnswerText: row.AnswerText,
        FeedbackStatus: row.FeedbackStatus is "pending" or "evaluated" or "ai_unavailable" ? row.FeedbackStatus : "pending",
        Feedback: ParseJsonElement(row.Feedback),
        AnsweredAt: row.AnsweredAt?.ToString("O"),
        CreatedAt: row.CreatedAt.ToString("O"));

    private static InterviewSessionDataDto ToSessionDto(InterviewSession row) => new(
        Id: row.Id.ToString(),
        ProfileId: row.ProfileId.ToString(),
        TargetRole: row.TargetRole,
        InterviewType: row.InterviewType,
        Difficulty: row.Difficulty,
        Persona: string.IsNullOrWhiteSpace(row.Persona) ? "Technical Lead" : row.Persona,
        Status: string.IsNullOrWhiteSpace(row.Status) ? "In Progress" : row.Status,
        TotalQuestions: row.TotalQuestions,
        AnsweredQuestions: row.AnsweredQuestions,
        OverallFeedback: ParseJsonElement(row.OverallFeedback),
        CreatedAt: row.CreatedAt.ToString("O"),
        UpdatedAt: row.UpdatedAt.ToString("O"));

    private static InterviewSessionDetailDataDto ToSessionDetailDto(InterviewSession row, List<InterviewAnswer> answers) => new(
        Id: row.Id.ToString(),
        ProfileId: row.ProfileId.ToString(),
        TargetRole: row.TargetRole,
        InterviewType: row.InterviewType,
        Difficulty: row.Difficulty,
        Persona: string.IsNullOrWhiteSpace(row.Persona) ? "Technical Lead" : row.Persona,
        Status: string.IsNullOrWhiteSpace(row.Status) ? "In Progress" : row.Status,
        TotalQuestions: row.TotalQuestions,
        AnsweredQuestions: row.AnsweredQuestions,
        OverallFeedback: ParseJsonElement(row.OverallFeedback),
        CreatedAt: row.CreatedAt.ToString("O"),
        UpdatedAt: row.UpdatedAt.ToString("O"),
        Answers: answers.OrderBy(a => a.QuestionOrder).Select(ToAnswerDto).ToList());
}
