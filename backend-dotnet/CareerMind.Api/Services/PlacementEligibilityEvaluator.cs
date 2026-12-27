using System.Text.RegularExpressions;
using CareerMind.Api.DTOs;
using CareerMind.Api.Interfaces;
using CareerMind.Api.Models;

namespace CareerMind.Api.Services;

public static partial class PlacementEligibilityEvaluator
{
    private static readonly Dictionary<string, string> CourseAliases = new(StringComparer.Ordinal)
    {
        ["bca"] = "bca",
        ["bachelor of computer application"] = "bca",
        ["bachelor of computer applications"] = "bca",
        ["mca"] = "mca",
        ["master of computer application"] = "mca",
        ["master of computer applications"] = "mca",
        ["btech"] = "btech",
        ["bachelor of technology"] = "btech",
        ["mtech"] = "mtech",
        ["master of technology"] = "mtech",
        ["be"] = "be",
        ["bachelor of engineering"] = "be",
        ["bsc"] = "bsc",
        ["bachelor of science"] = "bsc",
        ["msc"] = "msc",
        ["master of science"] = "msc",
        ["bba"] = "bba",
        ["bachelor of business administration"] = "bba",
        ["mba"] = "mba",
        ["master of business administration"] = "mba"
    };

    [GeneratedRegex(@"[.\-]+")]
    private static partial Regex PunctuationRegex();

    [GeneratedRegex(@"\s+")]
    private static partial Regex WhitespaceRegex();

    public static string NormalizeCourseLabel(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw))
        {
            return string.Empty;
        }

        var cleaned = PunctuationRegex().Replace(raw.ToLowerInvariant(), " ");
        cleaned = WhitespaceRegex().Replace(cleaned, " ").Trim();
        var compact = cleaned.Replace(" ", string.Empty);
        if (CourseAliases.TryGetValue(compact, out var compactCanonical))
        {
            return compactCanonical;
        }

        return CourseAliases.TryGetValue(cleaned, out var canonical) ? canonical : cleaned;
    }

    public static EligibilityResultDto Evaluate(StudentEligibilityContext student, PlacementDrive drive)
    {
        var unmet = new List<string>();

        // 1. Eligible courses
        var eligibleCourses = (drive.EligibleCourses ?? [])
            .Where(c => !string.IsNullOrWhiteSpace(c))
            .Select(c => c.Trim())
            .ToList();

        if (eligibleCourses.Count > 0)
        {
            var studentCourse = (student.Course ?? string.Empty).Trim();
            var allowedNormalized = eligibleCourses
                .Select(NormalizeCourseLabel)
                .ToHashSet(StringComparer.Ordinal);

            if (string.IsNullOrEmpty(studentCourse))
            {
                unmet.Add($"Course not specified in profile (required: {string.Join(", ", eligibleCourses)})");
            }
            else if (!allowedNormalized.Contains(NormalizeCourseLabel(studentCourse)))
            {
                unmet.Add($"Course '{studentCourse}' is not in eligible courses ({string.Join(", ", eligibleCourses)})");
            }
        }

        // 2. Eligible graduation years
        var eligibleYears = (drive.EligibleGraduationYears ?? [])
            .Distinct()
            .OrderBy(y => y)
            .ToList();

        if (eligibleYears.Count > 0)
        {
            var yearsLabel = string.Join(", ", eligibleYears);
            if (!student.GraduationYear.HasValue)
            {
                unmet.Add($"Graduation year not specified in profile (required: {yearsLabel})");
            }
            else if (!eligibleYears.Contains(student.GraduationYear.Value))
            {
                unmet.Add($"Graduation year {student.GraduationYear.Value} is not in eligible years ({yearsLabel})");
            }
        }

        // 3. Minimum profile completion %
        if (drive.MinProfileCompletionPct > 0 && student.ProfileCompletionPct < drive.MinProfileCompletionPct)
        {
            unmet.Add($"Profile completion is {student.ProfileCompletionPct}% (minimum required: {drive.MinProfileCompletionPct}%)");
        }

        // 4. Resume requirement
        if (drive.RequireResume && !student.HasResume)
        {
            unmet.Add("No saved or uploaded resume on file");
        }

        // 5. Required skills
        var requiredSkills = (drive.RequiredSkills ?? [])
            .Where(s => !string.IsNullOrWhiteSpace(s))
            .Select(s => s.Trim())
            .ToList();

        var matched = new List<string>();
        var missing = new List<string>();
        foreach (var req in requiredSkills)
        {
            if (student.SkillsLower.Contains(req.ToLowerInvariant()))
            {
                matched.Add(req);
            }
            else
            {
                missing.Add(req);
            }
        }

        if (missing.Count > 0)
        {
            unmet.Add($"Missing required skills: {string.Join(", ", missing)}");
        }

        return new EligibilityResultDto(
            IsEligible: unmet.Count == 0,
            MatchedSkills: matched,
            MissingSkills: missing,
            UnmetCriteria: unmet);
    }

    public static bool IsDeadlinePassed(DateTime? deadlineUtc) =>
        deadlineUtc.HasValue && DateTime.UtcNow > deadlineUtc.Value.ToUniversalTime();
}
