using System;
using System.Collections.Generic;

namespace CareerMind.Api.Models;

public partial class StudentApplication
{
    public Guid Id { get; set; }

    public Guid ProfileId { get; set; }

    public string? ExternalOpportunityId { get; set; }

    public string Source { get; set; } = null!;

    public string? SourceUrl { get; set; }

    public string Title { get; set; } = null!;

    public string? Company { get; set; }

    public string? Location { get; set; }

    public string? OpportunityType { get; set; }

    public string? WorkMode { get; set; }

    public List<string> Skills { get; set; } = null!;

    public string Status { get; set; } = null!;

    public DateOnly? AppliedDate { get; set; }

    public DateOnly? DeadlineDate { get; set; }

    public string? Notes { get; set; }

    public DateTime CreatedAt { get; set; }

    public DateTime UpdatedAt { get; set; }

    public virtual StudentProfile Profile { get; set; } = null!;
}
