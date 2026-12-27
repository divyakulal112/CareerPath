namespace CareerMind.Api.Interfaces;

/// <summary>
/// Resolves an authenticated Supabase user's verified application role
/// from the existing <c>public.user_roles</c> table.
/// </summary>
public interface IUserRoleResolver
{
    Task<string?> ResolveRoleAsync(Guid userId, CancellationToken cancellationToken = default);
}
