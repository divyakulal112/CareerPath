using System;
using System.Collections.Generic;

namespace CareerMind.Api.Models;

public partial class PlacementApplicationStatusHistory
{
    public Guid Id { get; set; }

    public Guid ApplicationId { get; set; }

    public string? FromStatus { get; set; }

    public string ToStatus { get; set; } = null!;

    public Guid? ChangedBy { get; set; }

    public string? Note { get; set; }

    public DateTime ChangedAt { get; set; }

    public virtual PlacementDriveApplication Application { get; set; } = null!;
}
