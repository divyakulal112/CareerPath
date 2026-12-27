using Npgsql;

namespace CareerMind.Api.Services;

public sealed record ResolvedSupabaseConnection(
    bool IsValid,
    string? NormalizedConnectionString,
    string SourceKey,
    string Format,
    string? Host,
    int Port,
    string? Database,
    bool HasUsername,
    bool HasPassword,
    SslMode SslMode,
    string? DiagnosticReason);

/// <summary>
/// Resolves and normalizes Supabase PostgreSQL connection strings from ASP.NET Core
/// configuration/environment variables, supporting both Npgsql key-value strings and
/// standard <c>postgresql://</c> / <c>postgres://</c> URIs while enforcing SSL and
/// never exposing credentials in diagnostics.
/// </summary>
public static class SupabaseConnectionStringResolver
{
    public static ResolvedSupabaseConnection Resolve(IConfiguration configuration)
    {
        var (raw, sourceKey) = ReadRawConnectionString(configuration);
        return Parse(raw, sourceKey);
    }

    public static ResolvedSupabaseConnection Parse(string? rawValue, string sourceKey = "ConnectionStrings:Supabase")
    {
        var trimmed = (rawValue ?? string.Empty).Trim().Trim('"', '\'').Trim();
        if (string.IsNullOrWhiteSpace(trimmed))
        {
            return new ResolvedSupabaseConnection(
                false, null, sourceKey, "missing", null, 0, null, false, false, SslMode.Require,
                "Connection string is not configured. Set ConnectionStrings__Supabase in your environment.");
        }

        if (ContainsPlaceholder(trimmed))
        {
            return new ResolvedSupabaseConnection(
                false, null, sourceKey, "placeholder", null, 0, null, false, false, SslMode.Require,
                "Connection string still contains template placeholders (such as REGION, YOUR_PROJECT_REF, or YOUR_DB_PASSWORD). Replace them with your real Supabase Session Pooler credentials.");
        }

        var isUri = trimmed.StartsWith("postgresql://", StringComparison.OrdinalIgnoreCase) ||
                    trimmed.StartsWith("postgres://", StringComparison.OrdinalIgnoreCase);

        NpgsqlConnectionStringBuilder csb;
        try
        {
            csb = isUri ? BuildFromPostgresUri(trimmed) : new NpgsqlConnectionStringBuilder(trimmed);
        }
        catch (Exception)
        {
            return new ResolvedSupabaseConnection(
                false, null, sourceKey, isUri ? "uri_invalid" : "kv_invalid", null, 0, null, false, false, SslMode.Require,
                "Connection string format is invalid. Provide a valid Npgsql key-value string (Host=...;Port=5432;...) or a valid postgresql:// URI.");
        }

        // Enforce at least SslMode.Require for Supabase without weakening stricter modes (VerifyCA / VerifyFull)
        if (csb.SslMode is SslMode.Disable or SslMode.Allow or SslMode.Prefer)
        {
            csb.SslMode = SslMode.Require;
        }

        // Production pooling & sensible timeout defaults
        csb.Pooling = true;
        if (csb.Timeout <= 0 || csb.Timeout > 60)
        {
            csb.Timeout = 15;
        }
        if (csb.CommandTimeout <= 0)
        {
            csb.CommandTimeout = 30;
        }

        var hasUsername = !string.IsNullOrWhiteSpace(csb.Username);
        var hasPassword = !string.IsNullOrWhiteSpace(csb.Password);
        var format = isUri ? "postgres_uri" : "npgsql_kv";

        if (string.IsNullOrWhiteSpace(csb.Host) ||
            string.IsNullOrWhiteSpace(csb.Database) ||
            !hasUsername ||
            !hasPassword)
        {
            return new ResolvedSupabaseConnection(
                false, null, sourceKey, format, csb.Host, csb.Port, csb.Database, hasUsername, hasPassword, csb.SslMode,
                "Connection string is incomplete (Host, Database, Username, and Password are all required).");
        }

        return new ResolvedSupabaseConnection(
            true,
            csb.ConnectionString,
            sourceKey,
            format,
            csb.Host,
            csb.Port,
            csb.Database,
            hasUsername,
            hasPassword,
            csb.SslMode,
            null);
    }

    private static (string? Value, string SourceKey) ReadRawConnectionString(IConfiguration configuration)
    {
        var primary = configuration.GetConnectionString("Supabase");
        if (!string.IsNullOrWhiteSpace(primary))
        {
            return (primary, "ConnectionStrings:Supabase");
        }

        var databaseUrl = configuration["DATABASE_URL"];
        if (!string.IsNullOrWhiteSpace(databaseUrl))
        {
            return (databaseUrl, "DATABASE_URL");
        }

        var supabaseDbUrl = configuration["SUPABASE_DB_URL"];
        if (!string.IsNullOrWhiteSpace(supabaseDbUrl))
        {
            return (supabaseDbUrl, "SUPABASE_DB_URL");
        }

        return (null, "ConnectionStrings:Supabase");
    }

    private static NpgsqlConnectionStringBuilder BuildFromPostgresUri(string uriText)
    {
        var uri = new Uri(uriText);
        var csb = new NpgsqlConnectionStringBuilder
        {
            Host = uri.Host,
            Port = uri.Port > 0 ? uri.Port : 5432,
            Database = string.IsNullOrWhiteSpace(uri.AbsolutePath.Trim('/'))
                ? "postgres"
                : Uri.UnescapeDataString(uri.AbsolutePath.Trim('/')),
            SslMode = SslMode.Require,
            Pooling = true
        };

        if (!string.IsNullOrEmpty(uri.UserInfo))
        {
            var colonIndex = uri.UserInfo.IndexOf(':');
            if (colonIndex >= 0)
            {
                csb.Username = Uri.UnescapeDataString(uri.UserInfo[..colonIndex]);
                csb.Password = Uri.UnescapeDataString(uri.UserInfo[(colonIndex + 1)..]);
            }
            else
            {
                csb.Username = Uri.UnescapeDataString(uri.UserInfo);
            }
        }

        // Preserve optional SSL query parameter if stricter (e.g. sslmode=verify-full)
        var query = uri.Query.TrimStart('?');
        if (!string.IsNullOrWhiteSpace(query))
        {
            foreach (var part in query.Split('&', StringSplitOptions.RemoveEmptyEntries))
            {
                var eq = part.IndexOf('=');
                if (eq <= 0) continue;
                var key = Uri.UnescapeDataString(part[..eq]).Trim();
                var val = Uri.UnescapeDataString(part[(eq + 1)..]).Trim();
                if (string.Equals(key, "sslmode", StringComparison.OrdinalIgnoreCase))
                {
                    csb.SslMode = val.ToLowerInvariant() switch
                    {
                        "verify-ca" or "verifyca" => SslMode.VerifyCA,
                        "verify-full" or "verifyfull" => SslMode.VerifyFull,
                        _ => SslMode.Require
                    };
                }
            }
        }

        return csb;
    }

    private static bool ContainsPlaceholder(string value) =>
        value.Contains("YOUR_PROJECT_REF", StringComparison.OrdinalIgnoreCase) ||
        value.Contains("YOUR_DB_PASSWORD", StringComparison.OrdinalIgnoreCase) ||
        value.Contains("aws-0-REGION.", StringComparison.OrdinalIgnoreCase);
}
