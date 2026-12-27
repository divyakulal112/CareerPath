using System;
using System.Collections.Generic;

namespace CareerMind.Api.Models;

public partial class TrainingEventRegistration
{
    public Guid Id { get; set; }

    public Guid EventId { get; set; }

    public Guid ProfileId { get; set; }

    public string RegistrationStatus { get; set; } = null!;

    public string? AttendanceStatus { get; set; }

    public DateTime? AttendanceMarkedAt { get; set; }

    public Guid? AttendanceMarkedBy { get; set; }

    public DateTime RegisteredAt { get; set; }

    public DateTime UpdatedAt { get; set; }

    public virtual TrainingEvent Event { get; set; } = null!;

    public virtual StudentProfile Profile { get; set; } = null!;
}
