using System;
using System.Collections.Generic;

namespace CareerMind.Api.Models;

public partial class PlacementDrive
{
    public Guid Id { get; set; }

    public Guid CompanyId { get; set; }

    public string JobTitle { get; set; } = null!;

    public string? JobDescription { get; set; }

    public string? Location { get; set; }

    public string? SalaryPackage { get; set; }

    public List<string> EligibleCourses { get; set; } = null!;

    public List<int> EligibleGraduationYears { get; set; } = null!;

    public int MinProfileCompletionPct { get; set; }

    public bool RequireResume { get; set; }

    public List<string> RequiredSkills { get; set; } = null!;

    public DateTime? ApplicationDeadline { get; set; }

    public string Status { get; set; } = null!;

    public Guid? CreatedBy { get; set; }

    public DateTime CreatedAt { get; set; }

    public DateTime UpdatedAt { get; set; }

    public virtual PlacementCompany Company { get; set; } = null!;

    public virtual ICollection<PlacementDriveApplication> PlacementDriveApplications { get; set; } = new List<PlacementDriveApplication>();
}
