using System;
using System.Collections.Generic;

namespace CareerMind.Api.Models;

public partial class Resume
{
    public Guid Id { get; set; }

    public Guid ProfileId { get; set; }

    public string Title { get; set; } = null!;

    public string Template { get; set; } = null!;

    public string Content { get; set; } = null!;

    public string SourceType { get; set; } = null!;

    public string? StoragePath { get; set; }

    public string? FileName { get; set; }

    public DateTime CreatedAt { get; set; }

    public DateTime UpdatedAt { get; set; }

    public virtual StudentProfile Profile { get; set; } = null!;

    public virtual ICollection<ResumeAnalysis> ResumeAnalyses { get; set; } = new List<ResumeAnalysis>();
}
