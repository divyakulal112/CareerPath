using System;
using System.Collections.Generic;

namespace CareerMind.Api.Models;

public partial class PlacementCompany
{
    public Guid Id { get; set; }

    public string Name { get; set; } = null!;

    public string? Description { get; set; }

    public string? Website { get; set; }

    public string? Location { get; set; }

    public string? Industry { get; set; }

    public Guid? CreatedBy { get; set; }

    public DateTime CreatedAt { get; set; }

    public DateTime UpdatedAt { get; set; }

    public virtual ICollection<PlacementDrive> PlacementDrives { get; set; } = new List<PlacementDrive>();
}
