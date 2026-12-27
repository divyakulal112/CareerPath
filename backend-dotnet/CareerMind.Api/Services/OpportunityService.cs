using System.Text.RegularExpressions;
using CareerMind.Api.DTOs;
using CareerMind.Api.Interfaces;
using CareerMind.Api.Middleware;
using CareerMind.Api.Validators;

namespace CareerMind.Api.Services;

public sealed partial class OpportunityService(
    IYouth4WorkClient youth4WorkClient,
    IProfileRepository profileRepository,
    ISkillRepository skillRepository,
    IOpportunityRepository opportunityRepository,
    ICurrentUserService currentUser) : IOpportunityService
{
    private const string AlignmentDisclaimer =
        "This score measures skill alignment only, not hiring probability, " +
        "and missing skills do not make you ineligible.";

    private static readonly HashSet<string> ValidJobTypes = new(StringComparer.Ordinal)
    {
        "full-time",
        "part-time",
        "internship",
        "work-from-home"
    };

    private static readonly Dictionary<string, string> SafeSkillAliases = new(StringComparer.Ordinal)
    {
        ["js"] = "javascript",
        ["ecmascript"] = "javascript",
        ["ts"] = "typescript",
        ["py"] = "python",
        ["reactjs"] = "react",
        ["react.js"] = "react",
        ["react js"] = "react",
        ["nodejs"] = "node.js",
        ["node js"] = "node.js",
        ["node"] = "node.js",
        ["nextjs"] = "next.js",
        ["next js"] = "next.js",
        ["vuejs"] = "vue",
        ["vue.js"] = "vue",
        ["vue js"] = "vue",
        ["expressjs"] = "express",
        ["express.js"] = "express",
        ["express js"] = "express",
        ["postgres"] = "postgresql",
        ["postgresql"] = "postgresql",
        ["mongo"] = "mongodb",
        ["mongodb"] = "mongodb",
        ["rest"] = "rest api",
        ["rest api"] = "rest api",
        ["rest apis"] = "rest api",
        ["restful"] = "rest api",
        ["restful api"] = "rest api",
        ["restful apis"] = "rest api",
        ["html5"] = "html",
        ["css3"] = "css",
        ["tailwind"] = "tailwind css",
        ["tailwindcss"] = "tailwind css",
        ["tailwind css"] = "tailwind css",
        ["ms excel"] = "excel",
        ["microsoft excel"] = "excel",
        ["asp dot net"] = "asp.net",
        ["asp.net"] = "asp.net",
        ["aspnet"] = "asp.net",
        ["ml"] = "machine learning",
        ["dl"] = "deep learning",
        ["sklearn"] = "scikit-learn",
        ["scikit learn"] = "scikit-learn",
        ["k8s"] = "kubernetes",
        ["amazon web services"] = "aws",
        ["google cloud"] = "gcp",
        ["google cloud platform"] = "gcp",
        ["microsoft azure"] = "azure",
        ["communication skills"] = "communication",
        ["problem-solving"] = "problem solving",
        ["cicd"] = "ci/cd",
        ["ci cd"] = "ci/cd",
        ["ui ux"] = "ui/ux",
        ["ux/ui"] = "ui/ux",
        ["powerbi"] = "power bi",
        ["c sharp"] = "c#",
        ["cpp"] = "c++"
    };

    [GeneratedRegex(@"\s+")]
    private static partial Regex WhitespaceRegex();

    public async Task<OpportunityListDataDto> SearchAndMatchOpportunitiesAsync(
        OpportunitySearchParamsDto searchParams,
        CancellationToken cancellationToken = default)
    {
        var userId = currentUser.UserId ?? throw new ApiException(
            "Authentication required. Missing or invalid Bearer access token.",
            StatusCodes.Status401Unauthorized,
            "UNAUTHORIZED");

        if (searchParams.Page < 1 || searchParams.Page > 50)
        {
            throw StudentInputValidator.ValidationError("page must be between 1 and 50.");
        }

        var cleanQuery = StudentInputValidator.CleanOptionalText(searchParams.Query, "query", 100);
        var cleanCity = StudentInputValidator.CleanOptionalText(searchParams.City, "city", 100);
        string? cleanType = null;
        if (!string.IsNullOrWhiteSpace(searchParams.Type))
        {
            cleanType = StudentInputValidator.ValidateAllowedValue(searchParams.Type, ValidJobTypes, "type");
        }

        var normalizedParams = new OpportunitySearchParamsDto(cleanQuery, cleanCity, cleanType, searchParams.Page);
        var rawData = await youth4WorkClient.SearchOpportunitiesAsync(normalizedParams, cancellationToken);
        var studentSkillMap = await CollectStudentSkillsAsync(userId, cancellationToken);

        var enrichedItems = rawData.Items
            .Select(item => EnrichItem(item, studentSkillMap))
            .ToList();

        return rawData with { Items = enrichedItems };
    }

    public static string NormalizeSkillName(string? skill)
    {
        var cleaned = WhitespaceRegex().Replace((skill ?? string.Empty).Trim(), " ").ToLowerInvariant();
        if (cleaned.Length == 0)
        {
            return string.Empty;
        }

        return SafeSkillAliases.TryGetValue(cleaned, out var alias) ? alias : cleaned;
    }

    public static List<(string Canonical, string Display)> DeduplicateSkills(IEnumerable<string> skills)
    {
        var result = new List<(string, string)>();
        var seen = new HashSet<string>(StringComparer.Ordinal);
        foreach (var raw in skills)
        {
            if (string.IsNullOrWhiteSpace(raw))
            {
                continue;
            }

            var display = WhitespaceRegex().Replace(raw.Trim(), " ");
            var canonical = NormalizeSkillName(display);
            if (canonical.Length > 0 && seen.Add(canonical))
            {
                result.Add((canonical, display));
            }
        }

        return result;
    }

    private async Task<Dictionary<string, string>> CollectStudentSkillsAsync(
        Guid userId,
        CancellationToken cancellationToken)
    {
        var rawSkills = new List<string>();
        var profileId = await profileRepository.GetProfileIdByUserIdAsync(userId, cancellationToken);
        if (!profileId.HasValue)
        {
            return new Dictionary<string, string>(StringComparer.Ordinal);
        }

        try
        {
            var skills = await skillRepository.GetByProfileIdAsync(profileId.Value, cancellationToken);
            rawSkills.AddRange(skills.Where(s => !string.IsNullOrWhiteSpace(s.SkillName)).Select(s => s.SkillName));
        }
        catch
        {
            // Non-critical fallback
        }

        try
        {
            var resumeSkills = await opportunityRepository.GetResumeExtractedSkillsAsync(profileId.Value, cancellationToken);
            rawSkills.AddRange(resumeSkills);
        }
        catch
        {
            // Non-critical fallback
        }

        return DeduplicateSkills(rawSkills).ToDictionary(pair => pair.Canonical, pair => pair.Display, StringComparer.Ordinal);
    }

    private static OpportunityItemDto EnrichItem(
        OpportunityItemDto item,
        Dictionary<string, string> studentSkillMap)
    {
        var uniqueRequired = DeduplicateSkills(item.Skills);
        var totalRequired = uniqueRequired.Count;

        if (totalRequired == 0)
        {
            return item with
            {
                MatchScore = null,
                MatchedSkills = [],
                MissingSkills = [],
                TotalRequiredSkills = 0,
                MatchedSkillCount = 0,
                MatchStatus = "insufficient_listing_data",
                Explanation = $"This listing does not specify required skills, so a skill alignment score cannot be calculated. {AlignmentDisclaimer}"
            };
        }

        if (studentSkillMap.Count == 0)
        {
            return item with
            {
                MatchScore = null,
                MatchedSkills = [],
                MissingSkills = uniqueRequired.Select(x => x.Display).ToList(),
                TotalRequiredSkills = totalRequired,
                MatchedSkillCount = 0,
                MatchStatus = "profile_incomplete",
                Explanation = $"Add skills to your Student Profile, My Skills, or a saved resume analysis to calculate skill alignment. {AlignmentDisclaimer}"
            };
        }

        var matched = new List<string>();
        var missing = new List<string>();
        foreach (var (canonical, display) in uniqueRequired)
        {
            if (studentSkillMap.ContainsKey(canonical))
            {
                matched.Add(display);
            }
            else
            {
                missing.Add(display);
            }
        }

        var matchedCount = matched.Count;
        var score = (int)Math.Round(
            (decimal)matchedCount * 100m / totalRequired,
            0,
            MidpointRounding.AwayFromZero);

        string summary;
        if (matchedCount == totalRequired)
        {
            summary = $"Matched all {totalRequired} listed skills for this opportunity.";
        }
        else if (matchedCount > 0)
        {
            var preview = string.Join(", ", matched.Take(4));
            var ellipsis = matchedCount > 4 ? "..." : string.Empty;
            summary = $"Matched {matchedCount} of {totalRequired} listed skills ({preview}{ellipsis}).";
        }
        else
        {
            summary = $"Matched 0 of {totalRequired} listed skills based on your current profile and saved resume data.";
        }

        return item with
        {
            MatchScore = score,
            MatchedSkills = matched,
            MissingSkills = missing,
            TotalRequiredSkills = totalRequired,
            MatchedSkillCount = matchedCount,
            MatchStatus = "calculated",
            Explanation = $"{summary} {AlignmentDisclaimer}"
        };
    }
}
