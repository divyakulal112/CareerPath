using System.ComponentModel.DataAnnotations;
using System.Text.Json;

namespace CareerMind.Api.DTOs;

public sealed class InterviewSessionCreateDto
{
    public Guid? SessionId { get; set; }

    [Required]
    [MinLength(2)]
    [MaxLength(120)]
    public string TargetRole { get; set; } = string.Empty;

    public string InterviewType { get; set; } = "Mixed";

    public string Difficulty { get; set; } = "Intermediate";

    public string Persona { get; set; } = "Technical Lead";

    [Range(3, 8)]
    public int QuestionCount { get; set; } = 5;
}

public sealed class InterviewAnswerSubmitDto
{
    [Range(1, 50)]
    public int QuestionOrder { get; set; }

    [Required]
    [MinLength(5)]
    [MaxLength(4000)]
    public string AnswerText { get; set; } = string.Empty;
}

public sealed class InterviewAnswerFeedbackDto
{
    public string Relevance { get; set; } = string.Empty;
    public string Clarity { get; set; } = string.Empty;
    public string Completeness { get; set; } = string.Empty;
    public string RoleCriteriaNotes { get; set; } = string.Empty;
    public List<string> Strengths { get; set; } = [];
    public List<string> AreasForImprovement { get; set; } = [];
    public List<string> ActionableSuggestions { get; set; } = [];
    public string ActionableTip { get; set; } = string.Empty;
}

public sealed class GeminiNextQuestionDecisionDto
{
    public bool ShouldAskFollowUp { get; set; }
    public string? FollowUpQuestion { get; set; }
    public string? NextMainQuestion { get; set; }
    public string? NextQuestionCategory { get; set; }
    public string? AdaptedDifficulty { get; set; }
    public string? FocusTopic { get; set; }
}

public sealed class InterviewOverallFeedbackDto
{
    public string Summary { get; set; } = string.Empty;
    public List<string> KeyStrengths { get; set; } = [];
    public List<string> PriorityImprovements { get; set; } = [];
    public List<string> NextSteps { get; set; } = [];
}

public sealed record InterviewAnswerDataDto(
    string Id,
    string SessionId,
    int QuestionOrder,
    string QuestionText,
    string? QuestionCategory,
    bool IsFollowUp,
    int? ParentQuestionOrder,
    string? AnswerText,
    string FeedbackStatus,
    JsonElement? Feedback,
    string? AnsweredAt,
    string? CreatedAt);

public sealed record InterviewSessionDataDto(
    string Id,
    string ProfileId,
    string TargetRole,
    string InterviewType,
    string Difficulty,
    string Persona,
    string Status,
    int TotalQuestions,
    int AnsweredQuestions,
    JsonElement? OverallFeedback,
    string? CreatedAt,
    string? UpdatedAt);

public sealed record InterviewSessionDetailDataDto(
    string Id,
    string ProfileId,
    string TargetRole,
    string InterviewType,
    string Difficulty,
    string Persona,
    string Status,
    int TotalQuestions,
    int AnsweredQuestions,
    JsonElement? OverallFeedback,
    string? CreatedAt,
    string? UpdatedAt,
    List<InterviewAnswerDataDto> Answers);

public sealed record InterviewSessionListResponseDto(string Message, List<InterviewSessionDataDto> Data);

public sealed record InterviewSessionDetailResponseDto(string Message, InterviewSessionDetailDataDto Data);

public sealed record InterviewAnswerResponseDto(
    string Message,
    InterviewAnswerDataDto Data,
    InterviewAnswerDataDto? NextQuestion,
    bool SessionReadyToComplete);

public sealed record InterviewSessionDeleteResponseDto(string Message, string DeletedId);

public sealed record GeminiInterviewErrorInfo(
    string Code,
    string Message,
    int? HttpStatus,
    bool Retryable,
    double? RetryAfterSeconds = null);
