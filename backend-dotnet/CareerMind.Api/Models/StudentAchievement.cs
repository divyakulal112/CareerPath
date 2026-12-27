using System;
using System.Collections.Generic;

namespace CareerMind.Api.Models;

public partial class StudentAchievement
{
    public Guid Id { get; set; }

    public Guid ProfileId { get; set; }

    public string AchievementKey { get; set; } = null!;

    public string Category { get; set; } = null!;

    public DateTime UnlockedAt { get; set; }

    public string? Metadata { get; set; }

    public virtual StudentProfile Profile { get; set; } = null!;
}
