namespace CareerMind.Api.Services;

/// <summary>
/// Authorization policy and role constants matching the existing Supabase
/// <c>public.user_roles</c> values (<c>student</c> and <c>admin</c>).
/// </summary>
public static class AuthPolicies
{
    public const string StudentRole = "student";
    public const string AdminRole = "admin";

    public const string Student = "Student";
    public const string Admin = "Admin";
    public const string StudentOrAdmin = "StudentOrAdmin";

    public static bool IsValidRole(string? role) =>
        string.Equals(role, StudentRole, StringComparison.Ordinal) ||
        string.Equals(role, AdminRole, StringComparison.Ordinal);
}

/// <summary>
/// Typed configuration for Supabase Auth JWT validation.
/// </summary>
public sealed class SupabaseAuthOptions
{
    public const string SectionName = "Supabase";

    /// <summary>
    /// Supabase Auth issuer URL (e.g. https://&lt;project-ref&gt;.supabase.co/auth/v1).
    /// Used for OIDC discovery / JWKS key retrieval and issuer validation.
    /// </summary>
    public string AuthIssuer { get; set; } = string.Empty;

    /// <summary>
    /// Expected JWT audience for authenticated Supabase users.
    /// </summary>
    public string Audience { get; set; } = "authenticated";

    /// <summary>
    /// Explicitly permitted JWT signing algorithms (asymmetric JWKS algorithms only).
    /// </summary>
    public string[] ValidAlgorithms { get; set; } = ["ES256", "RS256"];
}
