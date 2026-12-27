using System;
using System.Collections.Generic;

namespace CareerMind.Api.Models;

public partial class StudentNotification
{
    public Guid Id { get; set; }

    public Guid ProfileId { get; set; }

    public string NotificationType { get; set; } = null!;

    public string Title { get; set; } = null!;

    public string Message { get; set; } = null!;

    public string? ActionUrl { get; set; }

    public string? DedupeKey { get; set; }

    public bool IsRead { get; set; }

    public DateTime? ReadAt { get; set; }

    public DateTime CreatedAt { get; set; }

    public virtual StudentProfile Profile { get; set; } = null!;
}
