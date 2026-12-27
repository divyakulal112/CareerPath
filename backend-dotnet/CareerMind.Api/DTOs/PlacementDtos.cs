namespace CareerMind.Api.DTOs;

// ---------------------------------------------------------
// Shared Placement Eligibility & Status History DTOs
// ---------------------------------------------------------
public sealed record EligibilityResultDto(
    bool IsEligible,
    List<string> MatchedSkills,
    List<string> MissingSkills,
    List<string> UnmetCriteria);

public sealed record StatusHistoryItemDto(
    string Id,
    string? FromStatus,
    string ToStatus,
    string? ChangedBy,
    string? Note,
    string? ChangedAt);

// ---------------------------------------------------------
// Student Placements DTOs (/api/placements/*)
// ---------------------------------------------------------
public sealed record StudentPlacementCompanyInfoDto(
    string Id,
    string Name,
    string? Description,
    string? Website,
    string? Location,
    string? Industry);

public sealed record StudentPlacementDriveItemDto(
    string Id,
    StudentPlacementCompanyInfoDto Company,
    string JobTitle,
    string? JobDescription,
    string? Location,
    string? SalaryPackage,
    List<string> EligibleCourses,
    List<int> EligibleGraduationYears,
    int MinProfileCompletionPct,
    bool RequireResume,
    List<string> RequiredSkills,
    string? ApplicationDeadline,
    bool IsDeadlinePassed,
    string Status,
    string? CreatedAt,
    EligibilityResultDto Eligibility,
    bool AlreadyApplied,
    string? ApplicationId,
    string? ApplicationStatus,
    string? AppliedAt);

public sealed record StudentPlacementDriveListResponseDto(
    string Message,
    List<StudentPlacementDriveItemDto> Data);

public sealed record StudentPlacementDriveSingleResponseDto(
    string Message,
    StudentPlacementDriveItemDto Data);

public sealed record StudentPlacementApplicationItemDto(
    string Id,
    string DriveId,
    string JobTitle,
    string CompanyName,
    string? CompanyIndustry,
    string? Location,
    string? SalaryPackage,
    string DriveStatus,
    string? ApplicationDeadline,
    string Status,
    string? AppliedAt,
    string? UpdatedAt,
    List<StatusHistoryItemDto> StatusHistory);

public sealed record StudentPlacementApplicationListResponseDto(
    string Message,
    List<StudentPlacementApplicationItemDto> Data);

public sealed record StudentPlacementApplicationSingleResponseDto(
    string Message,
    StudentPlacementApplicationItemDto Data);

// ---------------------------------------------------------
// Admin Placement Management DTOs (/api/admin/placement-management/*)
// ---------------------------------------------------------
public sealed record PlacementSummaryDataDto(
    int TotalCompanies,
    int ActiveDrives,
    int TotalDrives,
    int TotalApplicants,
    int SelectedStudents);

public sealed record PlacementSummaryResponseDto(
    string Message,
    PlacementSummaryDataDto Data);

public sealed class CompanyCreateDto
{
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string? Website { get; set; }
    public string? Location { get; set; }
    public string? Industry { get; set; }
}

public sealed record CompanyItemDto(
    string Id,
    string Name,
    string? Description,
    string? Website,
    string? Location,
    string? Industry,
    int DrivesCount,
    int ActiveDrivesCount,
    int TotalApplicants,
    int SelectedCount,
    string? CreatedAt,
    string? UpdatedAt);

public sealed record CompanyListResponseDto(
    string Message,
    List<CompanyItemDto> Data);

public sealed record CompanySingleResponseDto(
    string Message,
    CompanyItemDto Data);

public sealed class PlacementDriveCreateDto
{
    public Guid CompanyId { get; set; }
    public string JobTitle { get; set; } = string.Empty;
    public string? JobDescription { get; set; }
    public string? Location { get; set; }
    public string? SalaryPackage { get; set; }
    public List<string>? EligibleCourses { get; set; }
    public List<int>? EligibleGraduationYears { get; set; }
    public int MinProfileCompletionPct { get; set; }
    public bool RequireResume { get; set; }
    public List<string>? RequiredSkills { get; set; }
    public DateTime? ApplicationDeadline { get; set; }
}

public sealed class PlacementDriveStatusUpdateDto
{
    public string Status { get; set; } = string.Empty;
}

public sealed record PlacementDriveItemDto(
    string Id,
    string CompanyId,
    string CompanyName,
    string JobTitle,
    string? JobDescription,
    string? Location,
    string? SalaryPackage,
    List<string> EligibleCourses,
    List<int> EligibleGraduationYears,
    int MinProfileCompletionPct,
    bool RequireResume,
    List<string> RequiredSkills,
    string? ApplicationDeadline,
    string Status,
    int ApplicantsCount,
    int ShortlistedCount,
    int InterviewCount,
    int SelectedCount,
    string? CreatedAt,
    string? UpdatedAt);

public sealed record PlacementDriveListResponseDto(
    string Message,
    List<PlacementDriveItemDto> Data);

public sealed record PlacementDriveSingleResponseDto(
    string Message,
    PlacementDriveItemDto Data);

public sealed class DriveApplicationCreateDto
{
    public Guid ProfileId { get; set; }
    public string? Notes { get; set; }
}

public sealed class DriveApplicationStatusUpdateDto
{
    public string Status { get; set; } = string.Empty;
    public string? Note { get; set; }
}

public sealed record DriveApplicationItemDto(
    string Id,
    string DriveId,
    string ProfileId,
    string StudentName,
    string? Course,
    string? Specialization,
    int? GraduationYear,
    int ProfileCompletionPct,
    bool HasResume,
    string Status,
    string? Notes,
    string? AppliedAt,
    string? UpdatedAt,
    EligibilityResultDto Eligibility,
    List<StatusHistoryItemDto> StatusHistory);

public sealed record DriveApplicationListResponseDto(
    string Message,
    List<DriveApplicationItemDto> Data);

public sealed record DriveApplicationSingleResponseDto(
    string Message,
    DriveApplicationItemDto Data);

public sealed record DriveEligibilityStudentItemDto(
    string ProfileId,
    string StudentName,
    string? Course,
    string? Specialization,
    int? GraduationYear,
    int ProfileCompletionPct,
    bool HasResume,
    int SkillsCount,
    bool AlreadyApplied,
    string? ApplicationStatus,
    EligibilityResultDto Eligibility);

public sealed record DriveEligibilityListResponseDto(
    string Message,
    List<DriveEligibilityStudentItemDto> Data);

// ---------------------------------------------------------
// Admin Placements Overview DTOs (GET /api/admin/placements)
// ---------------------------------------------------------
public sealed record AdminPlacementFunnelDto(
    int TotalApplications,
    int Saved,
    int Applied,
    int Interview,
    int Offer,
    int Rejected,
    int Withdrawn,
    int UniqueApplicants,
    int StudentsWithInterviews,
    int StudentsWithOffers);

public sealed record AdminPlacementCohortItemDto(
    string Course,
    int? GraduationYear,
    int StudentCount,
    int AvgProfileCompletionPct,
    int StudentsWithResume,
    int ApplicationsCount,
    int InterviewsCount,
    int OffersCount);

public sealed record AdminTopSkillItemDto(
    string SkillName,
    int StudentCount);

public sealed record AdminPlacementsDataDto(
    AdminPlacementFunnelDto Funnel,
    List<AdminPlacementCohortItemDto> Cohorts,
    List<AdminTopSkillItemDto> TopSkills);

public sealed record AdminPlacementsResponseDto(
    string Message,
    AdminPlacementsDataDto Data);
