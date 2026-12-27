using System;
using System.Collections.Generic;

namespace CareerMind.Api.Models;

public partial class InterviewSession
{
    public Guid Id { get; set; }

    public Guid ProfileId { get; set; }

    public string TargetRole { get; set; } = null!;

    public string InterviewType { get; set; } = null!;

    public string Difficulty { get; set; } = null!;

    public string Status { get; set; } = null!;

    public int TotalQuestions { get; set; }

    public int AnsweredQuestions { get; set; }

    public string? OverallFeedback { get; set; }

    public DateTime CreatedAt { get; set; }

    public DateTime UpdatedAt { get; set; }

    public string Persona { get; set; } = null!;

    public virtual ICollection<InterviewAnswer> InterviewAnswers { get; set; } = new List<InterviewAnswer>();

    public virtual StudentProfile Profile { get; set; } = null!;
}
