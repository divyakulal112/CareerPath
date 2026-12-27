using CareerMind.Api.DTOs;
using CareerMind.Api.Models;

namespace CareerMind.Api.Interfaces;

public sealed record StudentAchievementMetrics(
    int ProfileFieldsCompleted,
    int SkillsCount,
    int SkillCategoriesCount,
    int AdvancedSkillsCount,
    int CareerGoalsCount,
    int CompletedTasksCount,
    int AchievedGoalsCount,
    int ResumesCount,
    int ResumeAnalysesCount,
    int ApplicationsTotal,
    int ApplicationsSubmitted,
    int ApplicationsInterview,
    int ApplicationsOffer,
    int CompletedInterviewsCount,
    int CompletedInterviewTypesCount);

public interface IAchievementRepository
{
    Task<List<StudentAchievement>> GetByProfileIdAsync(Guid profileId, CancellationToken cancellationToken = default);
    Task<StudentAchievementMetrics> CollectMetricsAsync(StudentProfile profile, CancellationToken cancellationToken = default);
    Task<StudentAchievement?> TryCreateAsync(StudentAchievement achievement, CancellationToken cancellationToken = default);
}

public interface IAchievementService
{
    Task<AchievementsPayloadDto> GetMyAchievementsAsync(CancellationToken cancellationToken = default);
}
