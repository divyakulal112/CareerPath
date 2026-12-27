using System;
using System.Collections.Generic;

namespace CareerMind.Api.Models;

public partial class UserRole
{
    public Guid Id { get; set; }

    public string Role { get; set; } = null!;

    public DateTime? CreatedAt { get; set; }
}
