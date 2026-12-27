using System;
using System.Collections.Generic;

namespace CareerMind.Api.Models;

public partial class InterviewAnswer
{
    public Guid Id { get; set; }

    public Guid SessionId { get; set; }

    public int QuestionOrder { get; set; }

    public string QuestionText { get; set; } = null!;

    public string? QuestionCategory { get; set; }

    public string? AnswerText { get; set; }

    public string FeedbackStatus { get; set; } = null!;

    public string? Feedback { get; set; }

    public DateTime? AnsweredAt { get; set; }

    public DateTime CreatedAt { get; set; }

    public bool IsFollowUp { get; set; }

    public int? ParentQuestionOrder { get; set; }

    public virtual InterviewSession Session { get; set; } = null!;
}
