using System.Globalization;
using CareerMind.Api.Middleware;

namespace CareerMind.Api.Validators;

/// <summary>
/// Centralized input validation and normalization helpers reproducing the
/// Pydantic field validators from the original FastAPI backend.
/// </summary>
public static class StudentInputValidator
{
    public static readonly HashSet<string> SkillCategories = new(StringComparer.Ordinal)
    {
        "Technical",
        "Soft Skills",
        "Tools & Technologies"
    };

    public static readonly HashSet<string> SkillProficiencies = new(StringComparer.Ordinal)
    {
        "Beginner",
        "Intermediate",
        "Advanced"
    };

    public static readonly HashSet<string> GoalPriorities = new(StringComparer.Ordinal)
    {
        "Low",
        "Medium",
        "High"
    };

    public static readonly HashSet<string> GoalAndTaskStatuses = new(StringComparer.Ordinal)
    {
        "Not Started",
        "In Progress",
        "Completed"
    };

    public static readonly HashSet<string> TaskCategories = new(StringComparer.Ordinal)
    {
        "Learning & Courses",
        "Projects & Portfolio",
        "Networking",
        "Resume & Applications",
        "Interview Prep",
        "Certifications"
    };

    public static readonly HashSet<string> ApplicationStatuses = new(StringComparer.Ordinal)
    {
        "Saved",
        "Applied",
        "Interview",
        "Offer",
        "Rejected",
        "Withdrawn"
    };

    public static string? CleanOptionalText(string? value, string fieldName, int maxLength)
    {
        if (value is null)
        {
            return null;
        }

        var trimmed = value.Trim();
        if (trimmed.Length == 0)
        {
            return null;
        }

        if (trimmed.Length > maxLength)
        {
            throw ValidationError($"{fieldName} must be at most {maxLength} characters.");
        }

        return trimmed;
    }

    public static string CleanRequiredText(string? value, string fieldName, int minLength, int maxLength)
    {
        var trimmed = (value ?? string.Empty).Trim();
        if (trimmed.Length < minLength)
        {
            throw ValidationError($"{fieldName} must be at least {minLength} character(s).");
        }

        if (trimmed.Length > maxLength)
        {
            throw ValidationError($"{fieldName} must be at most {maxLength} characters.");
        }

        return trimmed;
    }

    public static List<string> NormalizeStringList(IEnumerable<string>? values)
    {
        if (values is null)
        {
            return [];
        }

        var result = new List<string>();
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var item in values)
        {
            if (item is null)
            {
                continue;
            }

            var trimmed = item.Trim();
            if (trimmed.Length > 0 && seen.Add(trimmed))
            {
                result.Add(trimmed);
            }
        }

        return result;
    }

    public static int ValidateGraduationYear(int year)
    {
        var maxYear = DateTime.UtcNow.Year + 10;
        if (year < 1980 || year > maxYear)
        {
            throw ValidationError($"graduation_year must be between 1980 and {maxYear}.");
        }

        return year;
    }

    public static string ValidateAllowedValue(string? value, HashSet<string> allowed, string fieldName)
    {
        var trimmed = (value ?? string.Empty).Trim();
        if (!allowed.Contains(trimmed))
        {
            throw ValidationError($"{fieldName} must be one of: {string.Join(", ", allowed)}.");
        }

        return trimmed;
    }

    public static DateOnly ParseRequiredIsoDate(string? value, string fieldName)
    {
        var trimmed = (value ?? string.Empty).Trim();
        if (!DateOnly.TryParseExact(trimmed, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var parsed))
        {
            throw ValidationError($"{fieldName} must be a valid YYYY-MM-DD date.");
        }

        return parsed;
    }

    public static DateOnly? ParseOptionalIsoDate(string? value, string fieldName)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            return null;
        }

        return ParseRequiredIsoDate(value, fieldName);
    }

    public static string? ValidateOptionalHttpUrl(string? value, string fieldName, int maxLength = 500)
    {
        var cleaned = CleanOptionalText(value, fieldName, maxLength);
        if (cleaned is null)
        {
            return null;
        }

        if (!Uri.TryCreate(cleaned, UriKind.Absolute, out var uri) ||
            (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps) ||
            string.IsNullOrWhiteSpace(uri.Host))
        {
            throw ValidationError($"{fieldName} must be a valid http:// or https:// URL.");
        }

        return cleaned;
    }

    public static ApiException ValidationError(string detail) =>
        new(detail, StatusCodes.Status422UnprocessableEntity, "VALIDATION_ERROR");
}
