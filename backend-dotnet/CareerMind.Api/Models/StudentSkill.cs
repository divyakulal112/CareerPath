using System;
using System.Collections.Generic;

namespace CareerMind.Api.Models;

public partial class StudentSkill
{
    public Guid Id { get; set; }

    public Guid? ProfileId { get; set; }

    public string SkillName { get; set; } = null!;

    public string Category { get; set; } = null!;

    public string Proficiency { get; set; } = null!;

    public string? Description { get; set; }

    public DateTime? CreatedAt { get; set; }

    public virtual StudentProfile? Profile { get; set; }
}
