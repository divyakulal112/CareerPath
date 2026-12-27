namespace CareerMind.Api.DTOs;

// ---------------------------------------------------------
// Admin Training & Event DTOs
// ---------------------------------------------------------
public sealed record TrainingDashboardSummaryDto(
    int TotalEvents,
    int UpcomingEvents,
    int CompletedEvents,
    int TotalRegistrations,
    int TotalPresent,
    int TotalAbsent,
    int AttendanceRatePct);

public sealed record TrainingDashboardResponseDto(
    string Message,
    TrainingDashboardSummaryDto Data);

public sealed class TrainingEventCreateDto
{
    public string Title { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string Category { get; set; } = "Workshop";
    public string? Speaker { get; set; }
    public string EventDate { get; set; } = string.Empty;
    public string StartTime { get; set; } = string.Empty;
    public string EndTime { get; set; } = string.Empty;
    public string? VenueOrLink { get; set; }
    public bool IsOnline { get; set; }
    public int MaxCapacity { get; set; } = 100;
    public DateTime? RegistrationDeadline { get; set; }
    public bool RequiresApproval { get; set; }
    public bool TargetAllStudents { get; set; } = true;
    public List<string>? TargetCourses { get; set; }
    public string Status { get; set; } = "Draft";
}

public sealed class TrainingEventStatusUpdateDto
{
    public string Status { get; set; } = string.Empty;
}

public sealed record TrainingEventItemDto(
    string Id,
    string Title,
    string? Description,
    string Category,
    string? Speaker,
    string EventDate,
    string StartTime,
    string EndTime,
    string? VenueOrLink,
    bool IsOnline,
    int MaxCapacity,
    string? RegistrationDeadline,
    bool RequiresApproval,
    bool TargetAllStudents,
    List<string> TargetCourses,
    string Status,
    int ActiveRegistrationsCount,
    int PendingCount,
    int PresentCount,
    int AbsentCount,
    int AttendanceRatePct,
    string? CreatedAt,
    string? UpdatedAt);

public sealed record TrainingEventListResponseDto(
    string Message,
    List<TrainingEventItemDto> Data);

public sealed record TrainingEventSingleResponseDto(
    string Message,
    TrainingEventItemDto Data);

public sealed record AdminRegistrationItemDto(
    string Id,
    string EventId,
    string ProfileId,
    string StudentName,
    string? Course,
    string? Specialization,
    int? GraduationYear,
    string RegistrationStatus,
    string? AttendanceStatus,
    string? AttendanceMarkedAt,
    string? AttendanceMarkedBy,
    string? RegisteredAt,
    string? UpdatedAt);

public sealed record AdminRegistrationListResponseDto(
    string Message,
    List<AdminRegistrationItemDto> Data);

public sealed record AdminRegistrationSingleResponseDto(
    string Message,
    AdminRegistrationItemDto Data);

public sealed class RegistrationDecisionUpdateDto
{
    public string RegistrationStatus { get; set; } = string.Empty;
}

public sealed class AttendanceMarkUpdateDto
{
    public string AttendanceStatus { get; set; } = string.Empty;
}

public sealed record TrainingEventReportItemDto(
    string EventId,
    string Title,
    string Category,
    string EventDate,
    string Status,
    int MaxCapacity,
    int TotalRegistrations,
    int ConfirmedCount,
    int PendingCount,
    int PresentCount,
    int AbsentCount,
    int UnmarkedCount,
    int AttendancePct);

public sealed record TrainingEventReportResponseDto(
    string Message,
    List<TrainingEventReportItemDto> Data);

// ---------------------------------------------------------
// Student Training & Event DTOs
// ---------------------------------------------------------
public sealed record StudentEventEligibilityDto(
    bool IsEligible,
    string? Reason);

public sealed record StudentTrainingEventItemDto(
    string Id,
    string Title,
    string? Description,
    string Category,
    string? Speaker,
    string EventDate,
    string StartTime,
    string EndTime,
    string? VenueOrLink,
    bool IsOnline,
    int MaxCapacity,
    int SeatsRemaining,
    string? RegistrationDeadline,
    bool IsDeadlinePassed,
    bool RequiresApproval,
    bool TargetAllStudents,
    List<string> TargetCourses,
    string Status,
    StudentEventEligibilityDto Eligibility,
    string? MyRegistrationId,
    string? MyRegistrationStatus,
    string? MyAttendanceStatus,
    string? MyAttendanceMarkedAt,
    string? RegisteredAt);

public sealed record StudentTrainingEventListResponseDto(
    string Message,
    List<StudentTrainingEventItemDto> Data);

public sealed record StudentTrainingEventSingleResponseDto(
    string Message,
    StudentTrainingEventItemDto Data);

public sealed record StudentRegistrationItemDto(
    string Id,
    string EventId,
    string Title,
    string Category,
    string? Speaker,
    string EventDate,
    string StartTime,
    string EndTime,
    string? VenueOrLink,
    bool IsOnline,
    string EventStatus,
    string RegistrationStatus,
    string? AttendanceStatus,
    string? AttendanceMarkedAt,
    string? RegisteredAt);

public sealed record StudentRegistrationListResponseDto(
    string Message,
    List<StudentRegistrationItemDto> Data);

public sealed record StudentRegistrationSingleResponseDto(
    string Message,
    StudentRegistrationItemDto Data);
