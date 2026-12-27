namespace CareerMind.Api.DTOs;

public sealed class SkillCreateDto
{
    public string SkillName { get; set; } = string.Empty;
    public string Category { get; set; } = string.Empty;
    public string Proficiency { get; set; } = string.Empty;
    public string? Description { get; set; }
}

public sealed class SkillUpdateDto
{
    public string? SkillName { get; set; }
    public string? Category { get; set; }
    public string? Proficiency { get; set; }
    public string? Description { get; set; }
}

public sealed record SkillDataDto(
    string Id,
    string ProfileId,
    string SkillName,
    string Category,
    string Proficiency,
    string? Description,
    string? CreatedAt);

public sealed record SkillListResponseDto(
    string Message,
    List<SkillDataDto> Data);

public sealed record SkillSingleResponseDto(
    string Message,
    SkillDataDto Data);
