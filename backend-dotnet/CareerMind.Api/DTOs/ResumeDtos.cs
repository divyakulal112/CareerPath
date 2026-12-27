namespace CareerMind.Api.DTOs;

public sealed class PersonalDetailsDto
{
    public string FullName { get; set; } = string.Empty;
    public string Headline { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string Phone { get; set; } = string.Empty;
    public string Location { get; set; } = string.Empty;
    public string Linkedin { get; set; } = string.Empty;
    public string Github { get; set; } = string.Empty;
    public string Portfolio { get; set; } = string.Empty;
}

public sealed class EducationEntryDto
{
    public string Institution { get; set; } = string.Empty;
    public string Degree { get; set; } = string.Empty;
    public string FieldOfStudy { get; set; } = string.Empty;
    public string GraduationYear { get; set; } = string.Empty;
    public string Gpa { get; set; } = string.Empty;
}

public sealed class ProjectEntryDto
{
    public string Name { get; set; } = string.Empty;
    public string TechStack { get; set; } = string.Empty;
    public string Link { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
}

public sealed class ExperienceEntryDto
{
    public string Role { get; set; } = string.Empty;
    public string Organization { get; set; } = string.Empty;
    public string Duration { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
}

public sealed class CertificationEntryDto
{
    public string Name { get; set; } = string.Empty;
    public string Issuer { get; set; } = string.Empty;
    public string Year { get; set; } = string.Empty;
}

public sealed class ResumeContentDto
{
    public PersonalDetailsDto Personal { get; set; } = new();
    public string Summary { get; set; } = string.Empty;
    public List<EducationEntryDto> Education { get; set; } = [];
    public List<string> Skills { get; set; } = [];
    public List<ProjectEntryDto> Projects { get; set; } = [];
    public List<ExperienceEntryDto> Experience { get; set; } = [];
    public List<CertificationEntryDto> Certifications { get; set; } = [];
}

public sealed class ResumeCreateDto
{
    public string Title { get; set; } = string.Empty;
    public string Template { get; set; } = "classic";
    public ResumeContentDto Content { get; set; } = new();
}

public sealed class ResumeUpdateDto
{
    public string? Title { get; set; }
    public string? Template { get; set; }
    public ResumeContentDto? Content { get; set; }
}

public sealed class ResumeExportRequestDto
{
    public string Title { get; set; } = "CareerMind Resume";
    public string Template { get; set; } = "classic";
    public ResumeContentDto Content { get; set; } = new();
}

public sealed record ResumeDataDto(
    string Id,
    string ProfileId,
    string Title,
    string Template,
    ResumeContentDto Content,
    string SourceType,
    string? StoragePath,
    string? FileName,
    string? CreatedAt,
    string? UpdatedAt);

public sealed record ResumeListResponseDto(string Message, List<ResumeDataDto> Data);

public sealed record ResumeSingleResponseDto(string Message, ResumeDataDto Data);

public sealed record ExtractedContactDto(
    string? Name = null,
    string? Email = null,
    string? Phone = null,
    string? Linkedin = null,
    string? Github = null,
    string? Portfolio = null);

public sealed record ExtractedResumeDataDto(
    ExtractedContactDto? Contact = null,
    List<string>? Education = null,
    List<string>? Skills = null,
    List<string>? Projects = null,
    List<string>? Experience = null,
    List<string>? Certifications = null,
    int WordCount = 0,
    int PageCount = 0,
    string RawTextPreview = "");

public sealed class CareerMatchRequestDto
{
    public string TargetRole { get; set; } = string.Empty;
    public List<string> Skills { get; set; } = [];
}

public sealed record CareerMatchResultDto(
    string TargetRole,
    List<string> MatchedSkills,
    List<string> MissingSkills,
    List<string> AdditionalSkills,
    int CoveragePercentage,
    int ExpectedSkillCount,
    List<string> Recommendations,
    string Disclaimer = "Skill coverage compares your listed skills against common requirements for this role. It is not a hiring probability.");

public sealed class GeminiWeakStatementDto
{
    public string OriginalText { get; set; } = string.Empty;
    public string Issue { get; set; } = string.Empty;
    public string EvidenceNeeded { get; set; } = string.Empty;
    public string SuggestedRewrite { get; set; } = string.Empty;
}

public sealed class GeminiProjectAssessmentDto
{
    public string ProjectName { get; set; } = string.Empty;
    public string Relevance { get; set; } = string.Empty;
    public string Feedback { get; set; } = string.Empty;
}

public sealed class GeminiSkillEvidenceDto
{
    public List<string> TechnicalSkillsDemonstrated { get; set; } = [];
    public List<string> SoftSkillsDemonstrated { get; set; } = [];
    public string EvidenceSummary { get; set; } = string.Empty;
}

public sealed class GeminiRoleSuitabilityDto
{
    public string TargetRole { get; set; } = string.Empty;
    public string SuitabilitySummary { get; set; } = string.Empty;
    public List<string> KeySkillGaps { get; set; } = [];
    public List<string> MissingRoleInformation { get; set; } = [];
    public List<string> RoleSpecificRecommendations { get; set; } = [];
}

public sealed class GeminiResumeCritiqueDto
{
    public string OverallSummary { get; set; } = string.Empty;
    public string AtsReadabilityFeedback { get; set; } = string.Empty;
    public string EducationAndExperienceFeedback { get; set; } = string.Empty;
    public GeminiSkillEvidenceDto SkillsAnalysis { get; set; } = new();
    public List<GeminiProjectAssessmentDto> ProjectAssessments { get; set; } = [];
    public List<GeminiWeakStatementDto> WeakOrVagueStatements { get; set; } = [];
    public List<string> Strengths { get; set; } = [];
    public List<string> AreasForImprovement { get; set; } = [];
    public GeminiRoleSuitabilityDto RoleSuitability { get; set; } = new();
}

public sealed record GeminiAnalysisBlockDto(
    string Status,
    string Provider,
    string? Model,
    int? DurationMs,
    string? ErrorCode,
    int? HttpStatus,
    string? ErrorMessage,
    GeminiResumeCritiqueDto? Critique);

public sealed record ResumeAnalysisResultDto(
    string FileName,
    string? StoragePath,
    bool StorageSaved,
    ExtractedResumeDataDto ExtractedData,
    List<string> MissingSections,
    List<string> UnclearItems,
    List<string> Suggestions,
    CareerMatchResultDto? CareerMatch,
    string AiFeedbackStatus,
    string AiFeedbackNote,
    GeminiAnalysisBlockDto GeminiAnalysis);

public sealed record ResumeAnalysisResponseDto(string Message, ResumeAnalysisResultDto Data);

public sealed class SaveAnalysisRequestDto
{
    public string? ResumeId { get; set; }
    public string FileName { get; set; } = string.Empty;
    public string? StoragePath { get; set; }
    public ExtractedResumeDataDto ExtractedData { get; set; } = new(
        new ExtractedContactDto(null, null, null, null, null, null), [], [], [], [], [], 0, 0, string.Empty);
    public List<string> MissingSections { get; set; } = [];
    public List<string> UnclearItems { get; set; } = [];
    public List<string> Suggestions { get; set; } = [];
    public string? TargetRole { get; set; }
    public CareerMatchResultDto? CareerMatch { get; set; }
    public string AiFeedbackStatus { get; set; } = "unconfigured";
    public GeminiAnalysisBlockDto? GeminiAnalysis { get; set; }
}

public sealed record SavedAnalysisDataDto(
    string Id,
    string ProfileId,
    string? ResumeId,
    string FileName,
    string? StoragePath,
    ExtractedResumeDataDto ExtractedData,
    List<string> MissingSections,
    List<string> UnclearItems,
    List<string> Suggestions,
    string? TargetRole,
    CareerMatchResultDto? CareerMatch,
    string AiFeedbackStatus,
    GeminiAnalysisBlockDto? GeminiAnalysis,
    string? CreatedAt);

public sealed record AnalysisListResponseDto(string Message, List<SavedAnalysisDataDto> Data);

public sealed record AnalysisSingleResponseDto(string Message, SavedAnalysisDataDto Data);

public sealed record RoleMatchResponseDto(string Message, CareerMatchResultDto Data);

public sealed record ResumeAnalysisJobDataDto(
    string JobId,
    string Status,
    bool Deduplicated,
    string FileName,
    string? TargetRole,
    string CreatedAt,
    string? StartedAt,
    string? CompletedAt,
    int? GeminiDurationMs,
    int? TotalDurationMs,
    string? ErrorMessage,
    ResumeAnalysisResultDto? Result);

public sealed record ResumeAnalysisJobResponseDto(string Message, ResumeAnalysisJobDataDto Data);
