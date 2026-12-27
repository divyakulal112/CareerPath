namespace CareerMind.Api.DTOs;

public sealed record AdminOverviewDataDto(
    int TotalStudents,
    int ProfilesCompleted,
    int AverageProfileCompletionPct,
    int StudentsWithSkills,
    int StudentsWithResumes,
    int TotalCareerGoals,
    int TotalRoadmapTasks,
    int CompletedRoadmapTasks,
    int OverallRoadmapProgressPct,
    int TotalApplications,
    int SubmittedApplications,
    int InterviewsCount,
    int OffersCount,
    int CompletedMockInterviews,
    int TotalAchievementsUnlocked);

public sealed record AdminOverviewResponseDto(string Message, AdminOverviewDataDto Data);

public sealed record AdminStudentSummaryDto(
    string ProfileId,
    string FullName,
    string? Course,
    string? Specialization,
    int? GraduationYear,
    string? TargetRole,
    int ProfileCompletionPct,
    int SkillsCount,
    int CareerGoalsCount,
    int RoadmapTasksTotal,
    int RoadmapTasksCompleted,
    int RoadmapProgressPct,
    int ResumesCount,
    int ResumeAnalysesCount,
    int ApplicationsCount,
    int InterviewsStageCount,
    int OffersCount,
    int CompletedMockInterviews,
    int AchievementsUnlocked,
    string? CreatedAt);

public sealed record AdminStudentListDataDto(
    List<AdminStudentSummaryDto> Items,
    int Total,
    int Page,
    int PageSize,
    int TotalPages,
    List<string> AvailableCourses,
    List<int> AvailableGraduationYears);

public sealed record AdminStudentListResponseDto(string Message, AdminStudentListDataDto Data);

public sealed record AdminStudentSkillItemDto(string SkillName, string Category, string Proficiency);

public sealed record AdminStudentGoalItemDto(
    string Id,
    string TargetRole,
    string? Industry,
    string? TargetDate,
    string Priority,
    string Status,
    int TasksTotal,
    int TasksCompleted,
    int ProgressPct);

public sealed record AdminStudentResumeItemDto(
    string Id,
    string RecordKind,
    string Title,
    string? FileName,
    string? Template,
    string SourceType,
    string? TargetRole,
    bool HasPdf,
    string? CreatedAt,
    string? UpdatedAt);

public sealed record AdminStudentApplicationItemDto(
    string Id,
    string Title,
    string? Company,
    string? OpportunityType,
    string Status,
    string? AppliedDate,
    string? DeadlineDate);

public sealed record AdminStudentInterviewItemDto(
    string Id,
    string TargetRole,
    string InterviewType,
    string Difficulty,
    string Persona,
    string Status,
    int AnsweredQuestions,
    int TotalQuestions,
    string? CreatedAt);

public sealed record AdminStudentAchievementItemDto(
    string AchievementKey,
    string Category,
    string? UnlockedAt);

public sealed record AdminStudentDetailDataDto(
    AdminStudentSummaryDto Summary,
    List<string> Interests,
    List<AdminStudentSkillItemDto> Skills,
    List<AdminStudentGoalItemDto> CareerGoals,
    List<AdminStudentResumeItemDto> Resumes,
    List<AdminStudentApplicationItemDto> Applications,
    List<AdminStudentInterviewItemDto> MockInterviews,
    List<AdminStudentAchievementItemDto> Achievements);

public sealed record AdminStudentDetailResponseDto(string Message, AdminStudentDetailDataDto Data);

public sealed record AdminResumePdfMetaDto(string Filename, int PageCount);

public sealed record AdminResumePdfMetaResponseDto(string Message, AdminResumePdfMetaDto Data);
