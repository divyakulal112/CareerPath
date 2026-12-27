using System.Security.Claims;
using CareerMind.Api.Data;
using CareerMind.Api.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace CareerMind.Api.Services;

/// <summary>
/// Resolves the authenticated user's verified identity and student profile ID
/// for ownership checks in services and repositories.
/// </summary>
public sealed class CurrentUserService(
    IHttpContextAccessor httpContextAccessor,
    CareerMindDbContext db) : ICurrentUserService
{
    private Guid? _cachedProfileId;
    private bool _profileLookupAttempted;

    private ClaimsPrincipal? Principal => httpContextAccessor.HttpContext?.User;

    public bool IsAuthenticated => Principal?.Identity?.IsAuthenticated == true;

    public Guid? UserId
    {
        get
        {
            var sub = Principal?.FindFirst("sub")?.Value
                ?? Principal?.FindFirst(ClaimTypes.NameIdentifier)?.Value;
            return Guid.TryParse(sub, out var id) ? id : null;
        }
    }

    public string? Email => Principal?.FindFirst("email")?.Value
        ?? Principal?.FindFirst(ClaimTypes.Email)?.Value;

    public string? FullName
    {
        get
        {
            var metaClaim = Principal?.FindFirst("user_metadata")?.Value;
            if (!string.IsNullOrWhiteSpace(metaClaim))
            {
                try
                {
                    using var doc = System.Text.Json.JsonDocument.Parse(metaClaim);
                    if (doc.RootElement.TryGetProperty("full_name", out var fn) &&
                        fn.ValueKind == System.Text.Json.JsonValueKind.String &&
                        !string.IsNullOrWhiteSpace(fn.GetString()))
                    {
                        return fn.GetString()!.Trim();
                    }
                    if (doc.RootElement.TryGetProperty("name", out var n) &&
                        n.ValueKind == System.Text.Json.JsonValueKind.String &&
                        !string.IsNullOrWhiteSpace(n.GetString()))
                    {
                        return n.GetString()!.Trim();
                    }
                }
                catch
                {
                    // Ignore malformed metadata JSON
                }
            }

            var email = Email;
            if (!string.IsNullOrWhiteSpace(email))
            {
                var atIndex = email.IndexOf('@');
                if (atIndex > 0)
                {
                    return email[..atIndex];
                }
            }

            return null;
        }
    }

    public string? Role => Principal?.FindFirst(ClaimTypes.Role)?.Value;

    public async Task<Guid?> GetStudentProfileIdAsync(CancellationToken cancellationToken = default)
    {
        if (_profileLookupAttempted)
        {
            return _cachedProfileId;
        }

        _profileLookupAttempted = true;
        var userId = UserId;
        if (userId is null)
        {
            return null;
        }

        _cachedProfileId = await db.StudentProfiles
            .AsNoTracking()
            .Where(p => p.UserId == userId.Value)
            .Select(p => (Guid?)p.Id)
            .FirstOrDefaultAsync(cancellationToken);

        return _cachedProfileId;
    }
}
