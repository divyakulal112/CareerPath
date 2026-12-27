namespace CareerMind.Api.Interfaces;

/// <summary>
/// Provides the verified Supabase user identity and profile lookup for the
/// current HTTP request. Services must use this to enforce ownership checks
/// because the direct PostgreSQL connection bypasses Supabase RLS.
/// </summary>
public interface ICurrentUserService
{
    bool IsAuthenticated { get; }

    Guid? UserId { get; }

    string? Email { get; }

    string? FullName { get; }

    string? Role { get; }

    Task<Guid?> GetStudentProfileIdAsync(CancellationToken cancellationToken = default);
}
