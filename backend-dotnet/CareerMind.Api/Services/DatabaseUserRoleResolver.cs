using CareerMind.Api.Data;
using CareerMind.Api.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace CareerMind.Api.Services;

/// <summary>
/// Read-only role resolver backed by the existing <c>public.user_roles</c> table.
/// Never inserts or mutates role records.
/// </summary>
public sealed class DatabaseUserRoleResolver(
    CareerMindDbContext db,
    ILogger<DatabaseUserRoleResolver> logger) : IUserRoleResolver
{
    public async Task<string?> ResolveRoleAsync(Guid userId, CancellationToken cancellationToken = default)
    {
        var role = await db.UserRoles
            .AsNoTracking()
            .Where(ur => ur.Id == userId)
            .Select(ur => ur.Role)
            .FirstOrDefaultAsync(cancellationToken);

        if (!AuthPolicies.IsValidRole(role))
        {
            logger.LogWarning("No recognized application role found in user_roles for authenticated user {UserId}.", userId);
            return null;
        }

        return role;
    }
}
