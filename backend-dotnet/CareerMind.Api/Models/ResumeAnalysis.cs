using System;
using System.Collections.Generic;

namespace CareerMind.Api.Models;

public partial class ResumeAnalysis
{
    public Guid Id { get; set; }

    public Guid ProfileId { get; set; }

    public Guid? ResumeId { get; set; }

    public string FileName { get; set; } = null!;

    public string? StoragePath { get; set; }

    public string ExtractedData { get; set; } = null!;

    public List<string> MissingSections { get; set; } = null!;

    public List<string> UnclearItems { get; set; } = null!;

    public List<string> Suggestions { get; set; } = null!;

    public string? TargetRole { get; set; }

    public string? CareerMatch { get; set; }

    public string AiFeedbackStatus { get; set; } = null!;

    public DateTime CreatedAt { get; set; }

    public virtual StudentProfile Profile { get; set; } = null!;

    public virtual Resume? Resume { get; set; }
}
