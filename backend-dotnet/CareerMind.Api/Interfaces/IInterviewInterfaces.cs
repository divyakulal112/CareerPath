using CareerMind.Api.DTOs;
using CareerMind.Api.Models;

namespace CareerMind.Api.Interfaces;

public interface IInterviewRepository
{
    Task<List<InterviewSession>> GetSessionsByProfileIdAsync(Guid profileId, CancellationToken cancellationToken = default);
    Task<InterviewSession?> GetSessionByIdAsync(Guid sessionId, bool trackChanges = false, CancellationToken cancellationToken = default);
    Task<InterviewSession> CreateSessionAsync(InterviewSession session, CancellationToken cancellationToken = default);
    Task<InterviewSession> SaveSessionAsync(InterviewSession session, CancellationToken cancellationToken = default);
    Task DeleteSessionAsync(InterviewSession session, CancellationToken cancellationToken = default);

    Task<List<InterviewAnswer>> GetAnswersBySessionIdAsync(Guid sessionId, bool trackChanges = false, CancellationToken cancellationToken = default);
    Task<InterviewAnswer> CreateAnswerAsync(InterviewAnswer answer, CancellationToken cancellationToken = default);
    Task<InterviewAnswer> SaveAnswerAsync(InterviewAnswer answer, CancellationToken cancellationToken = default);

    Task<List<string>> GetRecentQuestionTextsAsync(
        Guid profileId,
        Guid? excludeSessionId = null,
        int sessionLimit = 4,
        int questionLimit = 24,
        CancellationToken cancellationToken = default);

    Task<List<string>> GetStudentResumeProjectSnippetsAsync(Guid profileId, int maxProjects = 3, CancellationToken cancellationToken = default);
}

public interface IGeminiInterviewClient
{
    bool IsConfigured { get; }
    string ConfiguredModel { get; }

    Task<(string? Category, string? QuestionText, GeminiInterviewErrorInfo? Error)> GenerateOpeningQuestionAsync(
        string targetRole,
        string interviewType,
        string difficulty,
        string persona,
        string? studentContext,
        List<string>? recentQuestions,
        string? focusAngle,
        CancellationToken cancellationToken = default);

    IAsyncEnumerable<string> StreamOpeningQuestionAsync(
        string targetRole,
        string interviewType,
        string difficulty,
        string persona,
        string? studentContext,
        List<string>? recentQuestions,
        string? focusAngle,
        CancellationToken cancellationToken = default);

    Task<(string FeedbackStatus, InterviewAnswerFeedbackDto? Feedback, string? ErrorMessage)> EvaluateAnswerAsync(
        string targetRole,
        string interviewType,
        string difficulty,
        string questionText,
        string answerText,
        string persona,
        string personaInstructions,
        string? questionCategory,
        CancellationToken cancellationToken = default);

    Task<GeminiNextQuestionDecisionDto?> PlanNextQuestionAsync(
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
        CancellationToken cancellationToken = default);

    Task<InterviewOverallFeedbackDto?> SummarizeSessionAsync(
        string targetRole,
        string interviewType,
        string difficulty,
        List<(string Question, string Answer)> qaPairs,
        string persona,
        CancellationToken cancellationToken = default);

    GeminiInterviewErrorInfo ClassifyError(Exception ex);
    string CleanOpeningQuestionText(string rawText);
}

public interface IInterviewService
{
    Task<InterviewSessionDetailDataDto> StartSessionAsync(InterviewSessionCreateDto payload, CancellationToken cancellationToken = default);
    IAsyncEnumerable<string> StreamSessionStartAsync(InterviewSessionCreateDto payload, CancellationToken cancellationToken = default);
    Task<List<InterviewSessionDataDto>> GetMySessionsAsync(CancellationToken cancellationToken = default);
    Task<InterviewSessionDetailDataDto> GetMySessionDetailAsync(Guid sessionId, CancellationToken cancellationToken = default);
    Task<(InterviewAnswerDataDto SavedAnswer, InterviewAnswerDataDto? NextQuestion, bool SessionReadyToComplete)> SubmitAnswerAsync(
        Guid sessionId,
        InterviewAnswerSubmitDto payload,
        CancellationToken cancellationToken = default);
    Task<InterviewSessionDetailDataDto> CompleteSessionAsync(Guid sessionId, CancellationToken cancellationToken = default);
    Task<string> DeleteSessionAsync(Guid sessionId, CancellationToken cancellationToken = default);
}
