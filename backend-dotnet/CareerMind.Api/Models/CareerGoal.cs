using System;
using System.Collections.Generic;

namespace CareerMind.Api.Models;

public partial class CareerGoal
{
    public Guid Id { get; set; }

    public Guid? ProfileId { get; set; }

    public string TargetRole { get; set; } = null!;

    public string? Industry { get; set; }

    public string? Description { get; set; }

    public DateOnly? TargetDate { get; set; }

    public string? Priority { get; set; }

    public string? Status { get; set; }

    public DateTime? CreatedAt { get; set; }

    public virtual StudentProfile? Profile { get; set; }

    public virtual ICollection<RoadmapTask> RoadmapTasks { get; set; } = new List<RoadmapTask>();
}
