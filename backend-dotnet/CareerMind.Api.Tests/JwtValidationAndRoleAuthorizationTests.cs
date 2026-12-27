using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using CareerMind.Api.Interfaces;
using CareerMind.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.IdentityModel.Tokens;

namespace CareerMind.Api.Tests;

public sealed class JwtValidationAndRoleAuthorizationTests : IClassFixture<WebApplicationFactory<Program>>
{
    private const string TestIssuer = "https://test-project.supabase.co/auth/v1";
    private const string TestAudience = "authenticated";
    private readonly WebApplicationFactory<Program> _factory;

    public JwtValidationAndRoleAuthorizationTests(WebApplicationFactory<Program> factory)
    {
        _factory = factory;
    }

    private sealed class StubRoleResolver(IReadOnlyDictionary<Guid, string?> roles) : IUserRoleResolver
    {
        public Task<string?> ResolveRoleAsync(Guid userId, CancellationToken cancellationToken = default) =>
            Task.FromResult(roles.TryGetValue(userId, out var role) ? role : null);
    }

    private static TokenValidationParameters CreateStrictValidationParameters(SecurityKey signingKey) => new()
    {
        ValidateIssuer = true,
        ValidIssuer = TestIssuer,
        ValidateAudience = true,
        ValidAudience = TestAudience,
        ValidateLifetime = true,
        RequireExpirationTime = true,
        ClockSkew = TimeSpan.Zero,
        ValidateIssuerSigningKey = true,
        RequireSignedTokens = true,
        ValidAlgorithms = [SecurityAlgorithms.EcdsaSha256, SecurityAlgorithms.RsaSha256],
        IssuerSigningKey = signingKey,
        NameClaimType = "sub",
        RoleClaimType = ClaimTypes.Role
    };

    private static string CreateEs256Token(
        ECDsa ecdsa,
        Guid userId,
        string issuer = TestIssuer,
        string audience = TestAudience,
        DateTime? expiresUtc = null,
        string? extraRoleClaim = null)
    {
        var key = new ECDsaSecurityKey(ecdsa);
        var creds = new SigningCredentials(key, SecurityAlgorithms.EcdsaSha256);

        var claims = new List<Claim>
        {
            new("sub", userId.ToString()),
            new("email", "student@example.edu")
        };
        if (extraRoleClaim is not null)
        {
            claims.Add(new Claim("role", extraRoleClaim));
        }

        var now = DateTime.UtcNow;
        var token = new JwtSecurityToken(
            issuer: issuer,
            audience: audience,
            claims: claims,
            notBefore: now.AddMinutes(-5),
            expires: expiresUtc ?? now.AddMinutes(10),
            signingCredentials: creds);

        return new JwtSecurityTokenHandler().WriteToken(token);
    }

    [Fact]
    public void JwtValidation_AcceptsValidEs256Token_AndRejectsInvalidTokens()
    {
        using var ecdsa = ECDsa.Create(ECCurve.NamedCurves.nistP256);
        using var otherEcdsa = ECDsa.Create(ECCurve.NamedCurves.nistP256);

        var validationParams = CreateStrictValidationParameters(new ECDsaSecurityKey(ecdsa));
        var handler = new JwtSecurityTokenHandler { MapInboundClaims = false };
        var userId = Guid.NewGuid();

        // 1. Valid ES256 token succeeds
        var validToken = CreateEs256Token(ecdsa, userId);
        var principal = handler.ValidateToken(validToken, validationParams, out _);
        Assert.Equal(userId.ToString(), principal.FindFirst("sub")?.Value);

        // 2. Expired token rejected
        var expiredToken = CreateEs256Token(ecdsa, userId, expiresUtc: DateTime.UtcNow.AddMinutes(-1));
        Assert.Throws<SecurityTokenExpiredException>(() => handler.ValidateToken(expiredToken, validationParams, out _));

        // 3. Wrong issuer rejected
        var wrongIssuer = CreateEs256Token(ecdsa, userId, issuer: "https://wrong.supabase.co/auth/v1");
        Assert.Throws<SecurityTokenInvalidIssuerException>(() => handler.ValidateToken(wrongIssuer, validationParams, out _));

        // 4. Wrong audience rejected
        var wrongAudience = CreateEs256Token(ecdsa, userId, audience: "anon");
        Assert.Throws<SecurityTokenInvalidAudienceException>(() => handler.ValidateToken(wrongAudience, validationParams, out _));

        // 5. Wrong signing key rejected
        var wrongKeyToken = CreateEs256Token(otherEcdsa, userId);
        Assert.ThrowsAny<SecurityTokenInvalidSignatureException>(() => handler.ValidateToken(wrongKeyToken, validationParams, out _));

        // 6. Disallowed HS256 algorithm rejected (prevents algorithm confusion)
        var symKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes("test-only-ephemeral-hmac-key-not-production-123456"));
        var hsToken = new JwtSecurityTokenHandler().WriteToken(new JwtSecurityToken(
            issuer: TestIssuer,
            audience: TestAudience,
            claims: [new Claim("sub", userId.ToString())],
            notBefore: DateTime.UtcNow.AddMinutes(-1),
            expires: DateTime.UtcNow.AddMinutes(5),
            signingCredentials: new SigningCredentials(symKey, SecurityAlgorithms.HmacSha256)));
        Assert.ThrowsAny<SecurityTokenException>(() => handler.ValidateToken(hsToken, validationParams, out _));
    }

    [Fact]
    public async Task RoleClaimsTransformation_StripsSpoofedJwtRole_AndAppliesVerifiedUserRolesRecord()
    {
        var studentId = Guid.NewGuid();
        var adminId = Guid.NewGuid();
        var unassignedId = Guid.NewGuid();

        var resolver = new StubRoleResolver(new Dictionary<Guid, string?>
        {
            [studentId] = AuthPolicies.StudentRole,
            [adminId] = AuthPolicies.AdminRole
        });

        var transformer = new SupabaseRoleClaimsTransformation(
            resolver,
            NullLogger<SupabaseRoleClaimsTransformation>.Instance);

        // Student attempting to spoof admin role via JWT claim
        var spoofedStudent = new ClaimsPrincipal(new ClaimsIdentity(
            [
                new Claim("sub", studentId.ToString()),
                new Claim("role", "admin"),
                new Claim(ClaimTypes.Role, "admin")
            ],
            authenticationType: "Bearer"));

        var transformedStudent = await transformer.TransformAsync(spoofedStudent);
        Assert.True(transformedStudent.IsInRole(AuthPolicies.StudentRole));
        Assert.False(transformedStudent.IsInRole(AuthPolicies.AdminRole));

        // User with NO row in user_roles attempting to spoof admin role
        var spoofedUnassigned = new ClaimsPrincipal(new ClaimsIdentity(
            [
                new Claim("sub", unassignedId.ToString()),
                new Claim(ClaimTypes.Role, "admin")
            ],
            authenticationType: "Bearer"));

        var transformedUnassigned = await transformer.TransformAsync(spoofedUnassigned);
        Assert.False(transformedUnassigned.IsInRole(AuthPolicies.AdminRole));
        Assert.False(transformedUnassigned.IsInRole(AuthPolicies.StudentRole));

        // Verified admin gets admin role
        var verifiedAdmin = new ClaimsPrincipal(new ClaimsIdentity(
            [new Claim("sub", adminId.ToString())],
            authenticationType: "Bearer"));

        var transformedAdmin = await transformer.TransformAsync(verifiedAdmin);
        Assert.True(transformedAdmin.IsInRole(AuthPolicies.AdminRole));
        Assert.False(transformedAdmin.IsInRole(AuthPolicies.StudentRole));
    }

    [Fact]
    public async Task AuthorizationPolicies_EnforceStudentAndAdminRolesStrictly()
    {
        using var scope = _factory.Services.CreateScope();
        var authz = scope.ServiceProvider.GetRequiredService<IAuthorizationService>();

        var unauthenticated = new ClaimsPrincipal(new ClaimsIdentity());
        var student = new ClaimsPrincipal(new ClaimsIdentity(
            [new Claim("sub", Guid.NewGuid().ToString()), new Claim(ClaimTypes.Role, AuthPolicies.StudentRole)],
            authenticationType: "Bearer"));
        var admin = new ClaimsPrincipal(new ClaimsIdentity(
            [new Claim("sub", Guid.NewGuid().ToString()), new Claim(ClaimTypes.Role, AuthPolicies.AdminRole)],
            authenticationType: "Bearer"));
        var noRole = new ClaimsPrincipal(new ClaimsIdentity(
            [new Claim("sub", Guid.NewGuid().ToString())],
            authenticationType: "Bearer"));

        Assert.False((await authz.AuthorizeAsync(unauthenticated, AuthPolicies.Student)).Succeeded);
        Assert.False((await authz.AuthorizeAsync(unauthenticated, AuthPolicies.Admin)).Succeeded);

        Assert.True((await authz.AuthorizeAsync(student, AuthPolicies.Student)).Succeeded);
        Assert.False((await authz.AuthorizeAsync(student, AuthPolicies.Admin)).Succeeded);

        Assert.True((await authz.AuthorizeAsync(admin, AuthPolicies.Admin)).Succeeded);
        Assert.False((await authz.AuthorizeAsync(admin, AuthPolicies.Student)).Succeeded);

        Assert.False((await authz.AuthorizeAsync(noRole, AuthPolicies.Student)).Succeeded);
        Assert.False((await authz.AuthorizeAsync(noRole, AuthPolicies.Admin)).Succeeded);
    }
}
