using System.Security.Claims;
using CareerMind.Api.Interfaces;
using Microsoft.AspNetCore.Authentication;

namespace CareerMind.Api.Services;

/// <summary>
/// Replaces any untrusted role claims from the JWT with the verified application role
/// stored in <c>public.user_roles</c> (<c>student</c> or <c>admin</c>).
/// </summary>
public sealed class SupabaseRoleClaimsTransformation(
    IUserRoleResolver roleResolver,
    ILogger<SupabaseRoleClaimsTransformation> logger) : IClaimsTransformation
{
    private const string RoleResolvedMarker = "careermind_role_resolved";

    public async Task<ClaimsPrincipal> TransformAsync(ClaimsPrincipal principal)
    {
        if (principal.Identity is not ClaimsIdentity identity || !identity.IsAuthenticated)
        {
            return principal;
        }

        if (identity.HasClaim(c => c.Type == RoleResolvedMarker))
        {
            return principal;
        }

        // Always strip any JWT/client-supplied role claims before resolving from user_roles.
        // Supabase JWTs include "role": "authenticated" (PostgREST role), which must never be
        // trusted as a CareerMind application role.
        var untrustedRoleClaims = identity.FindAll(c =>
            c.Type == ClaimTypes.Role ||
            string.Equals(c.Type, "role", StringComparison.OrdinalIgnoreCase)).ToList();

        foreach (var claim in untrustedRoleClaims)
        {
            identity.RemoveClaim(claim);
        }

        var subject = identity.FindFirst("sub")?.Value
            ?? identity.FindFirst(ClaimTypes.NameIdentifier)?.Value;

        if (!Guid.TryParse(subject, out var userId))
        {
            logger.LogWarning("Authenticated JWT did not contain a valid UUID 'sub' claim.");
            identity.AddClaim(new Claim(RoleResolvedMarker, "true"));
            return principal;
        }

        var verifiedRole = await roleResolver.ResolveRoleAsync(userId);
        if (AuthPolicies.IsValidRole(verifiedRole))
        {
            identity.AddClaim(new Claim(ClaimTypes.Role, verifiedRole!));
        }

        identity.AddClaim(new Claim(RoleResolvedMarker, "true"));
        return principal;
    }
}
