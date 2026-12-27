namespace CareerMind.Api.DTOs;

public sealed class StudentProfileCreateDto
{
    public string? FullName { get; set; }
    public string Course { get; set; } = string.Empty;
    public string Specialization { get; set; } = string.Empty;
    public int GraduationYear { get; set; }
    public string TargetRole { get; set; } = string.Empty;
    public List<string>? Interests { get; set; }
    public List<string>? TechnicalSkills { get; set; }
}

public sealed class StudentProfileUpdateDto
{
    public string? FullName { get; set; }
    public string? Course { get; set; }
    public string? Specialization { get; set; }
    public int? GraduationYear { get; set; }
    public string? TargetRole { get; set; }
    public List<string>? Interests { get; set; }
    public List<string>? TechnicalSkills { get; set; }
}

public sealed record StudentProfileDataDto(
    string Id,
    string UserId,
    string FullName,
    string? Course,
    string? Specialization,
    int? GraduationYear,
    string? TargetRole,
    List<string> Interests,
    List<string> TechnicalSkills,
    string? CreatedAt);

public sealed record StudentProfileResponseDto(
    string Message,
    StudentProfileDataDto? Data);

public sealed record DeleteResponseDto(
    string Message,
    string DeletedId);
