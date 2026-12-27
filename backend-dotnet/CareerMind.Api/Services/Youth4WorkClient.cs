using System.Net;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using CareerMind.Api.DTOs;
using CareerMind.Api.Interfaces;
using CareerMind.Api.Middleware;
using Microsoft.Extensions.Options;

namespace CareerMind.Api.Services;

public sealed class Youth4WorkOptions
{
    public const string SectionName = "Youth4Work";

    /// <summary>
    /// Public Youth4work search_jobs endpoint (no API key required).
    /// </summary>
    public string SearchJobsUrl { get; set; } = "https://mcp.youth4work.com/api/v1/public/tools/search_jobs";

    public int TimeoutSeconds { get; set; } = 12;
}

public sealed class Youth4WorkClient(
    HttpClient httpClient,
    IOptions<Youth4WorkOptions> options) : IYouth4WorkClient
{
    private static readonly Dictionary<string, string> TypeLabels = new(StringComparer.OrdinalIgnoreCase)
    {
        ["full-time"] = "Full-Time",
        ["part-time"] = "Part-Time",
        ["internship"] = "Internship",
        ["work-from-home"] = "Work From Home"
    };

    public async Task<OpportunityListDataDto> SearchOpportunitiesAsync(
        OpportunitySearchParamsDto searchParams,
        CancellationToken cancellationToken = default)
    {
        var payload = new Dictionary<string, object> { ["page"] = searchParams.Page };
        if (!string.IsNullOrWhiteSpace(searchParams.Query))
        {
            payload["query"] = searchParams.Query;
        }
        if (!string.IsNullOrWhiteSpace(searchParams.City))
        {
            payload["city"] = searchParams.City;
        }
        if (!string.IsNullOrWhiteSpace(searchParams.Type))
        {
            payload["type"] = searchParams.Type;
        }

        using var request = new HttpRequestMessage(HttpMethod.Post, options.Value.SearchJobsUrl)
        {
            Content = new StringContent(JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json")
        };
        request.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("application/json"));

        HttpResponseMessage response;
        try
        {
            response = await httpClient.SendAsync(request, cancellationToken);
        }
        catch (TaskCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            throw new ApiException(
                "Youth4work job search timed out. Please try again shortly.",
                StatusCodes.Status504GatewayTimeout,
                "UPSTREAM_TIMEOUT");
        }
        catch (HttpRequestException)
        {
            throw new ApiException(
                "Unable to reach the Youth4work jobs service right now.",
                StatusCodes.Status502BadGateway,
                "UPSTREAM_CONNECTION_ERROR");
        }

        using (response)
        {
            if (response.StatusCode == HttpStatusCode.TooManyRequests)
            {
                throw new ApiException(
                    "Youth4work rate limit reached. Please wait a moment and try again.",
                    StatusCodes.Status429TooManyRequests,
                    "UPSTREAM_RATE_LIMITED");
            }

            if ((int)response.StatusCode >= 400)
            {
                throw new ApiException(
                    "Youth4work jobs service returned an unexpected error.",
                    StatusCodes.Status502BadGateway,
                    "UPSTREAM_HTTP_ERROR");
            }

            var rawBody = await response.Content.ReadAsStringAsync(cancellationToken);
            JsonDocument doc;
            try
            {
                doc = JsonDocument.Parse(rawBody);
            }
            catch (JsonException)
            {
                throw new ApiException(
                    "Received an invalid JSON response from Youth4work.",
                    StatusCodes.Status502BadGateway,
                    "UPSTREAM_INVALID_JSON");
            }

            using (doc)
            {
                var root = doc.RootElement;
                if (root.ValueKind != JsonValueKind.Object ||
                    !root.TryGetProperty("results", out var resultsEl) ||
                    resultsEl.ValueKind != JsonValueKind.Array)
                {
                    throw new ApiException(
                        "Received an unexpected payload structure from Youth4work.",
                        StatusCodes.Status502BadGateway,
                        "UPSTREAM_INVALID_PAYLOAD");
                }

                var items = new List<OpportunityItemDto>();
                var index = 0;
                foreach (var rawItem in resultsEl.EnumerateArray())
                {
                    if (rawItem.ValueKind == JsonValueKind.Object)
                    {
                        var normalized = NormalizeJobItem(rawItem, index);
                        if (normalized is not null)
                        {
                            items.Add(normalized);
                        }
                    }
                    index++;
                }

                var page = root.TryGetProperty("page", out var pageEl) && pageEl.ValueKind == JsonValueKind.Number && pageEl.TryGetInt32(out var p)
                    ? p
                    : searchParams.Page;
                var pageSize = root.TryGetProperty("pageSize", out var psEl) && psEl.ValueKind == JsonValueKind.Number && psEl.TryGetInt32(out var ps)
                    ? ps
                    : items.Count;
                var hasMore = root.TryGetProperty("hasMore", out var hmEl) && hmEl.ValueKind == JsonValueKind.True;
                var browseAll = GetOptionalString(root, "browseAll");

                return new OpportunityListDataDto(
                    Items: items,
                    Page: page,
                    PageSize: pageSize,
                    HasMore: hasMore,
                    TotalReturned: items.Count,
                    Source: "Youth4work",
                    BrowseAllUrl: browseAll,
                    AppliedFilters: payload);
            }
        }
    }

    private static OpportunityItemDto? NormalizeJobItem(JsonElement raw, int fallbackIndex)
    {
        var title = GetOptionalString(raw, "title");
        if (title is null)
        {
            return null;
        }

        var externalId = GetOptionalString(raw, "id");
        var rawType = GetOptionalString(raw, "type");
        var rawTypeLower = rawType?.ToLowerInvariant() ?? string.Empty;

        var opportunityType = TypeLabels.TryGetValue(rawTypeLower, out var mapped)
            ? mapped
            : rawType;
        var category = rawTypeLower == "internship" ? "internship" : "job";
        var workMode = rawTypeLower == "work-from-home" ? "Remote" : null;

        bool? isGovernment = null;
        if (raw.TryGetProperty("government", out var govEl))
        {
            if (govEl.ValueKind == JsonValueKind.True) isGovernment = true;
            else if (govEl.ValueKind == JsonValueKind.False) isGovernment = false;
        }

        return new OpportunityItemDto(
            Id: externalId is not null ? $"youth4work-{externalId}" : $"youth4work-item-{fallbackIndex}",
            ExternalId: externalId,
            Title: title,
            Company: GetOptionalString(raw, "company"),
            Location: GetOptionalString(raw, "city"),
            OpportunityType: opportunityType,
            Category: category,
            WorkMode: workMode,
            ExperienceYears: GetOptionalString(raw, "experienceYears"),
            Skills: ParseSkillsField(raw),
            IsGovernment: isGovernment,
            PostedDate: GetOptionalString(raw, "posted"),
            Source: "Youth4work",
            SourceUrl: GetOptionalString(raw, "url"),
            MatchScore: null,
            MatchedSkills: [],
            MissingSkills: [],
            TotalRequiredSkills: 0,
            MatchedSkillCount: 0,
            MatchStatus: "insufficient_listing_data",
            Explanation: string.Empty);
    }

    private static string? GetOptionalString(JsonElement obj, string propertyName)
    {
        if (!obj.TryGetProperty(propertyName, out var el) || el.ValueKind == JsonValueKind.Null)
        {
            return null;
        }

        var text = el.ValueKind == JsonValueKind.String ? el.GetString() : el.ToString();
        var trimmed = text?.Trim();
        return string.IsNullOrEmpty(trimmed) ? null : trimmed;
    }

    private static List<string> ParseSkillsField(JsonElement obj)
    {
        if (!obj.TryGetProperty("skills", out var el))
        {
            return [];
        }

        IEnumerable<string> candidates;
        if (el.ValueKind == JsonValueKind.Array)
        {
            candidates = el.EnumerateArray()
                .Where(item => item.ValueKind != JsonValueKind.Null)
                .Select(item => (item.ValueKind == JsonValueKind.String ? item.GetString() : item.ToString()) ?? string.Empty);
        }
        else if (el.ValueKind == JsonValueKind.String)
        {
            candidates = (el.GetString() ?? string.Empty).Split(',');
        }
        else
        {
            return [];
        }

        var skills = new List<string>();
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var raw in candidates)
        {
            var trimmed = raw.Trim();
            if (trimmed.Length > 0 && seen.Add(trimmed))
            {
                skills.Add(trimmed);
            }
        }

        return skills;
    }
}
