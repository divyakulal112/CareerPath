namespace CareerMind.Api.DTOs;

public sealed class ApplicationCreateDto
{
    public string? ExternalOpportunityId { get; set; }
    public string? Source { get; set; }
    public string? SourceUrl { get; set; }
    public string Title { get; set; } = string.Empty;
    public string? Company { get; set; }
    public string? Location { get; set; }
    public string? OpportunityType { get; set; }
    public string? WorkMode { get; set; }
    public List<string>? Skills { get; set; }
    public string? Status { get; set; }
    public string? AppliedDate { get; set; }
    public string? DeadlineDate { get; set; }
    public string? Notes { get; set; }
}

public sealed class ApplicationUpdateDto
{
    public string? Source { get; set; }
    public string? SourceUrl { get; set; }
    public string? Title { get; set; }
    public string? Company { get; set; }
    public string? Location { get; set; }
    public string? OpportunityType { get; set; }
    public string? WorkMode { get; set; }
    public List<string>? Skills { get; set; }
    public string? Status { get; set; }
    public string? AppliedDate { get; set; }
    public string? DeadlineDate { get; set; }
    public string? Notes { get; set; }
}

public sealed record ApplicationDataDto(
    string Id,
    string ProfileId,
    string? ExternalOpportunityId,
    string Source,
    string? SourceUrl,
    string Title,
    string? Company,
    string? Location,
    string? OpportunityType,
    string? WorkMode,
    List<string> Skills,
    string Status,
    string? AppliedDate,
    string? DeadlineDate,
    string? Notes,
    string? CreatedAt,
    string? UpdatedAt);

public sealed record ApplicationListResponseDto(
    string Message,
    List<ApplicationDataDto> Data);

public sealed record ApplicationSingleResponseDto(
    string Message,
    ApplicationDataDto Data);
