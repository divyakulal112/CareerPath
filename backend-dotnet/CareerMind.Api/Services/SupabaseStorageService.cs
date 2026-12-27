using System.Net.Http.Headers;
using CareerMind.Api.Interfaces;
using CareerMind.Api.Middleware;
using Microsoft.Extensions.Options;

namespace CareerMind.Api.Services;

public sealed class SupabaseStorageOptions
{
    public const string SectionName = "SupabaseStorage";

    public string Url { get; set; } = string.Empty;
    public string ServiceRoleKey { get; set; } = string.Empty;
    public string ResumeBucket { get; set; } = "resumes";
    public int TimeoutSeconds { get; set; } = 15;
}

/// <summary>
/// Private Supabase Storage client using the configured service-role key from
/// User Secrets / environment variables (mirroring FastAPI's supabase-py client).
/// Never logs or exposes credentials or private URLs.
/// </summary>
public sealed class SupabaseStorageService(
    HttpClient httpClient,
    IOptions<SupabaseStorageOptions> options,
    IConfiguration configuration,
    ILogger<SupabaseStorageService> logger) : ISupabaseStorageService
{
    public async Task<(string? StoragePath, bool StorageSaved)> UploadPrivateResumePdfAsync(
        Guid userId,
        string sanitizedFileName,
        byte[] fileBytes,
        CancellationToken cancellationToken = default)
    {
        var (baseUrl, serviceKey, bucket) = ResolveConfig();
        if (string.IsNullOrEmpty(baseUrl) || string.IsNullOrEmpty(serviceKey))
        {
            logger.LogWarning("Supabase Storage upload skipped: Supabase URL or service key is not configured.");
            return (null, false);
        }

        var storagePath = $"{userId}/{Guid.NewGuid():N}_{sanitizedFileName}";
        var encodedPath = string.Join('/', storagePath.Split('/').Select(Uri.EscapeDataString));
        var endpoint = $"{baseUrl}/storage/v1/object/{Uri.EscapeDataString(bucket)}/{encodedPath}";

        try
        {
            using var request = new HttpRequestMessage(HttpMethod.Post, endpoint);
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", serviceKey);
            request.Headers.Add("apikey", serviceKey);
            request.Headers.Add("x-upsert", "false");

            var content = new ByteArrayContent(fileBytes);
            content.Headers.ContentType = new MediaTypeHeaderValue("application/pdf");
            request.Content = content;

            using var response = await httpClient.SendAsync(request, cancellationToken);
            if (response.IsSuccessStatusCode)
            {
                return (storagePath, true);
            }

            logger.LogWarning(
                "Supabase Storage upload returned HTTP {StatusCode} for bucket {Bucket}.",
                (int)response.StatusCode,
                bucket);
            return (null, false);
        }
        catch (Exception ex) when (!cancellationToken.IsCancellationRequested)
        {
            logger.LogWarning(
                "Supabase Storage upload failed ({ExceptionType}) for bucket {Bucket}.",
                ex.GetType().Name,
                bucket);
            return (null, false);
        }
    }

    public async Task<bool> DeletePrivateResumePdfAsync(
        string storagePath,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(storagePath))
        {
            return false;
        }

        var (baseUrl, serviceKey, bucket) = ResolveConfig();
        if (string.IsNullOrEmpty(baseUrl) || string.IsNullOrEmpty(serviceKey))
        {
            return false;
        }

        var encodedPath = string.Join('/', storagePath.TrimStart('/').Split('/').Select(Uri.EscapeDataString));
        var endpoint = $"{baseUrl}/storage/v1/object/{Uri.EscapeDataString(bucket)}/{encodedPath}";

        try
        {
            using var request = new HttpRequestMessage(HttpMethod.Delete, endpoint);
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", serviceKey);
            request.Headers.Add("apikey", serviceKey);

            using var response = await httpClient.SendAsync(request, cancellationToken);
            return response.IsSuccessStatusCode;
        }
        catch (Exception ex) when (!cancellationToken.IsCancellationRequested)
        {
            logger.LogWarning(
                "Supabase Storage delete failed ({ExceptionType}) for bucket {Bucket}.",
                ex.GetType().Name,
                bucket);
            return false;
        }
    }

    public async Task<byte[]> DownloadPrivateResumePdfAsync(
        string storagePath,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(storagePath))
        {
            throw new ApiException(
                "No stored PDF file is available for this resume record.",
                StatusCodes.Status404NotFound,
                "STORAGE_PATH_MISSING");
        }

        // Prevent path traversal attempts
        var normalizedPath = storagePath.Trim().TrimStart('/');
        if (normalizedPath.Contains("..", StringComparison.Ordinal) || normalizedPath.Contains('\\'))
        {
            throw new ApiException(
                "Invalid resume storage path.",
                StatusCodes.Status400BadRequest,
                "INVALID_STORAGE_PATH");
        }

        var (baseUrl, serviceKey, bucket) = ResolveConfig();
        if (string.IsNullOrEmpty(baseUrl) || string.IsNullOrEmpty(serviceKey))
        {
            throw new ApiException(
                "Unable to retrieve resume PDF from private storage.",
                StatusCodes.Status502BadGateway,
                "STORAGE_UNCONFIGURED");
        }

        var encodedPath = string.Join('/', normalizedPath.Split('/').Select(Uri.EscapeDataString));
        var endpoint = $"{baseUrl}/storage/v1/object/{Uri.EscapeDataString(bucket)}/{encodedPath}";

        byte[] data;
        try
        {
            using var request = new HttpRequestMessage(HttpMethod.Get, endpoint);
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", serviceKey);
            request.Headers.Add("apikey", serviceKey);

            using var response = await httpClient.SendAsync(request, cancellationToken);
            if (!response.IsSuccessStatusCode)
            {
                logger.LogWarning(
                    "Supabase Storage download returned HTTP {StatusCode} for bucket {Bucket}.",
                    (int)response.StatusCode,
                    bucket);
                throw new ApiException(
                    "Unable to retrieve resume PDF from private storage.",
                    StatusCodes.Status502BadGateway,
                    "STORAGE_DOWNLOAD_FAILED");
            }

            data = await response.Content.ReadAsByteArrayAsync(cancellationToken);
        }
        catch (ApiException)
        {
            throw;
        }
        catch (Exception ex) when (!cancellationToken.IsCancellationRequested)
        {
            logger.LogWarning(
                "Supabase Storage download failed ({ExceptionType}) for bucket {Bucket}.",
                ex.GetType().Name,
                bucket);
            throw new ApiException(
                "Unable to retrieve resume PDF from private storage.",
                StatusCodes.Status502BadGateway,
                "STORAGE_DOWNLOAD_FAILED");
        }

        if (data.Length < 5 || data[0] != (byte)'%' || data[1] != (byte)'P' || data[2] != (byte)'D' || data[3] != (byte)'F' || data[4] != (byte)'-')
        {
            throw new ApiException(
                "Stored file is not a valid PDF document.",
                StatusCodes.Status502BadGateway,
                "INVALID_STORED_PDF");
        }

        return data;
    }

    private (string BaseUrl, string ServiceKey, string Bucket) ResolveConfig()
    {
        var opts = options.Value;
        var rawUrl = !string.IsNullOrWhiteSpace(opts.Url)
            ? opts.Url
            : configuration["SUPABASE_URL"] ?? DeriveUrlFromIssuer(configuration["Supabase:AuthIssuer"]);

        var rawKey = !string.IsNullOrWhiteSpace(opts.ServiceRoleKey)
            ? opts.ServiceRoleKey
            : configuration["SUPABASE_SERVICE_ROLE_KEY"]
              ?? configuration["SUPABASE_KEY"]
              ?? string.Empty;

        var bucket = string.IsNullOrWhiteSpace(opts.ResumeBucket) ? "resumes" : opts.ResumeBucket.Trim();
        return (rawUrl.Trim().TrimEnd('/'), rawKey.Trim().Trim('"', '\''), bucket);
    }

    private static string DeriveUrlFromIssuer(string? issuer)
    {
        if (string.IsNullOrWhiteSpace(issuer)) return string.Empty;
        var idx = issuer.IndexOf("/auth/v1", StringComparison.OrdinalIgnoreCase);
        return idx > 0 ? issuer[..idx] : issuer;
    }
}
