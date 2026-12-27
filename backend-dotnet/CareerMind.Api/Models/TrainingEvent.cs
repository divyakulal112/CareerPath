using System;
using System.Collections.Generic;

namespace CareerMind.Api.Models;

public partial class TrainingEvent
{
    public Guid Id { get; set; }

    public string Title { get; set; } = null!;

    public string? Description { get; set; }

    public string Category { get; set; } = null!;

    public string? Speaker { get; set; }

    public DateOnly EventDate { get; set; }

    public TimeOnly StartTime { get; set; }

    public TimeOnly EndTime { get; set; }

    public string? VenueOrLink { get; set; }

    public bool IsOnline { get; set; }

    public int MaxCapacity { get; set; }

    public DateTime? RegistrationDeadline { get; set; }

    public bool RequiresApproval { get; set; }

    public bool TargetAllStudents { get; set; }

    public List<string> TargetCourses { get; set; } = null!;

    public string Status { get; set; } = null!;

    public Guid? CreatedBy { get; set; }

    public DateTime CreatedAt { get; set; }

    public DateTime UpdatedAt { get; set; }

    public virtual ICollection<TrainingEventRegistration> TrainingEventRegistrations { get; set; } = new List<TrainingEventRegistration>();
}
