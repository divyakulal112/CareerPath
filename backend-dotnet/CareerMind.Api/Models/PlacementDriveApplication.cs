using System;
using System.Collections.Generic;

namespace CareerMind.Api.Models;

public partial class PlacementDriveApplication
{
    public Guid Id { get; set; }

    public Guid DriveId { get; set; }

    public Guid ProfileId { get; set; }

    public string Status { get; set; } = null!;

    public string? Notes { get; set; }

    public DateTime AppliedAt { get; set; }

    public DateTime UpdatedAt { get; set; }

    public virtual PlacementDrive Drive { get; set; } = null!;

    public virtual ICollection<PlacementApplicationStatusHistory> PlacementApplicationStatusHistories { get; set; } = new List<PlacementApplicationStatusHistory>();

    public virtual StudentProfile Profile { get; set; } = null!;
}
