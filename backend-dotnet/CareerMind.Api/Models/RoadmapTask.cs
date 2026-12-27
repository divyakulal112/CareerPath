using System;
using System.Collections.Generic;

namespace CareerMind.Api.Models;

public partial class RoadmapTask
{
    public Guid Id { get; set; }

    public Guid? GoalId { get; set; }

    public string Title { get; set; } = null!;

    public string? Description { get; set; }

    public string? Category { get; set; }

    public string? Duration { get; set; }

    public string? Status { get; set; }

    public DateTime? CreatedAt { get; set; }

    public virtual CareerGoal? Goal { get; set; }
}
