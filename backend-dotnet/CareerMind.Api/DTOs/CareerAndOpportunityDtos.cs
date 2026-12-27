namespace CareerMind.Api.DTOs;

public sealed record CareerOverviewResponseDto(
    string Message,
    List<string> Features);

public sealed record OpportunitySearchParamsDto(
    string? Query,
    string? City,
    string? Type,
    int Page = 1);

public sealed record OpportunityItemDto(
    string Id,
    string? ExternalId,
    string Title,
    string? Company,
    string? Location,
    string? OpportunityType,
    string Category,
    string? WorkMode,
    string? ExperienceYears,
    List<string> Skills,
    bool? IsGovernment,
    string? PostedDate,
    string Source,
    string? SourceUrl,
    int? MatchScore,
    List<string> MatchedSkills,
    List<string> MissingSkills,
    int TotalRequiredSkills,
    int MatchedSkillCount,
    string MatchStatus,
    string Explanation);

public sealed record OpportunityListDataDto(
    List<OpportunityItemDto> Items,
    int Page,
    int PageSize,
    bool HasMore,
    int TotalReturned,
    string Source,
    string? BrowseAllUrl,
    Dictionary<string, object> AppliedFilters);

public sealed record OpportunityListResponseDto(
    string Message,
    OpportunityListDataDto Data);
