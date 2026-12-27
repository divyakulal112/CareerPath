using System.Text.Json;
using CareerMind.Api.DTOs;
using CareerMind.Api.Interfaces;
using CareerMind.Api.Middleware;
using CareerMind.Api.Models;

namespace CareerMind.Api.Services;

public sealed class AchievementService(
    IAchievementRepository achievementRepository,
    IProfileRepository profileRepository,
    INotificationService notificationService,
    ICurrentUserService currentUser) : IAchievementService
{
    private sealed record AchievementDefinition(
        string Key,
        string Title,
        string Description,
        string Category,
        int TargetValue,
        Func<StudentAchievementMetrics, int> Evaluator);

    private static readonly IReadOnlyList<AchievementDefinition> Catalog =
    [
        // Profile
        new("profile_complete", "Profile Complete", "Complete all 6 core fields in your Student Profile.", "Profile", 6, m => m.ProfileFieldsCompleted),
        // Skills
        new("first_skill", "First Skill Added", "Add your first skill in My Skills.", "Skills", 1, m => m.SkillsCount),
        new("five_skills", "Skill Builder", "Build a portfolio of at least 5 skills.", "Skills", 5, m => m.SkillsCount),
        new("all_skill_categories", "Well-Rounded Skillset", "Add skills across all 3 categories: Technical, Soft Skills, and Tools & Technologies.", "Skills", 3, m => m.SkillCategoriesCount),
        new("advanced_skill", "Advanced Mastery", "Reach Advanced proficiency in at least one skill.", "Skills", 1, m => m.AdvancedSkillsCount),
        // Career Goals & Roadmap
        new("first_career_goal", "Goal Setter", "Create your first career goal in Learning Roadmap.", "Roadmap", 1, m => m.CareerGoalsCount),
        new("first_roadmap_task", "First Milestone Done", "Complete your first learning roadmap task.", "Roadmap", 1, m => m.CompletedTasksCount),
        new("five_roadmap_tasks", "Consistent Learner", "Complete 5 learning roadmap tasks.", "Roadmap", 5, m => m.CompletedTasksCount),
        new("goal_achieved", "Goal Achieved", "Complete a career goal (marked Completed or 100% of its tasks completed).", "Roadmap", 1, m => m.AchievedGoalsCount),
        // Resume
        new("resume_uploaded", "Resume Ready", "Create or upload your first resume in Resume Builder & Analyzer.", "Resume", 1, m => m.ResumesCount),
        new("resume_analyzed", "Resume Reviewed", "Save your first PDF resume analysis report.", "Resume", 1, m => m.ResumeAnalysesCount),
        // Applications
        new("first_opportunity_saved", "Opportunity Explorer", "Save or track your first job or internship in Application Tracker.", "Applications", 1, m => m.ApplicationsTotal),
        new("application_submitted", "Active Applicant", "Submit at least one job or internship application.", "Applications", 1, m => m.ApplicationsSubmitted),
        new("interview_stage_reached", "Interview Stage", "Advance an application to the Interview stage.", "Applications", 1, m => m.ApplicationsInterview),
        new("offer_received", "Offer Received", "Record an Offer status in your Application Tracker.", "Applications", 1, m => m.ApplicationsOffer),
        // Mock Interviews
        new("first_mock_interview", "Interview Ready", "Complete your first AI Mock Interview session.", "Interviews", 1, m => m.CompletedInterviewsCount),
        new("three_mock_interviews", "Practice Pro", "Complete 3 Mock Interview sessions.", "Interviews", 3, m => m.CompletedInterviewsCount),
        new("multi_format_interviews", "Versatile Candidate", "Complete Mock Interviews across at least 2 different interview types.", "Interviews", 2, m => m.CompletedInterviewTypesCount)
    ];

    public async Task<AchievementsPayloadDto> GetMyAchievementsAsync(CancellationToken cancellationToken = default)
    {
        var userId = currentUser.UserId ?? throw new ApiException(
            "Authentication required. Missing or invalid Bearer access token.",
            StatusCodes.Status401Unauthorized,
            "UNAUTHORIZED");

        var profile = await profileRepository.GetByUserIdAsync(userId, trackChanges: false, cancellationToken);
        if (profile is null)
        {
            var zeroItems = Catalog.Select(defn => new AchievementItemDto(
                AchievementKey: defn.Key,
                Title: defn.Title,
                Description: defn.Description,
                Category: defn.Category,
                Unlocked: false,
                UnlockedAt: null,
                CurrentValue: 0,
                TargetValue: defn.TargetValue,
                ProgressPercent: 0,
                NewlyUnlocked: false,
                Metadata: null)).ToList();

            return BuildPayload(zeroItems);
        }

        var existingRows = await achievementRepository.GetByProfileIdAsync(profile.Id, cancellationToken);
        var existingByKey = existingRows
            .Where(r => !string.IsNullOrWhiteSpace(r.AchievementKey))
            .ToDictionary(r => r.AchievementKey, r => r, StringComparer.Ordinal);

        var metrics = await achievementRepository.CollectMetricsAsync(profile, cancellationToken);
        var items = new List<AchievementItemDto>(Catalog.Count);

        foreach (var defn in Catalog)
        {
            var rawVal = Math.Max(0, defn.Evaluator(metrics));
            var clamped = Math.Min(rawVal, defn.TargetValue);
            var progressPct = defn.TargetValue > 0
                ? (int)Math.Round((double)clamped / defn.TargetValue * 100.0, MidpointRounding.ToEven)
                : 100;

            var meetsRule = rawVal >= defn.TargetValue;
            existingByKey.TryGetValue(defn.Key, out var existing);

            var unlocked = existing is not null || meetsRule;
            string? unlockedAt = existing?.UnlockedAt.ToUniversalTime().ToString("O");
            JsonElement? metadata = ParseJsonOrNull(existing?.Metadata);
            var newlyUnlocked = false;

            if (meetsRule && existing is null)
            {
                var now = DateTime.UtcNow;
                var evidenceJson = JsonSerializer.Serialize(new
                {
                    current_value = rawVal,
                    target_value = defn.TargetValue
                });

                var inserted = await achievementRepository.TryCreateAsync(new StudentAchievement
                {
                    ProfileId = profile.Id,
                    AchievementKey = defn.Key,
                    Category = defn.Category,
                    UnlockedAt = now,
                    Metadata = evidenceJson
                }, cancellationToken);

                unlockedAt = (inserted?.UnlockedAt ?? now).ToUniversalTime().ToString("O");
                metadata = ParseJsonOrNull(inserted?.Metadata ?? evidenceJson);

                if (inserted is not null)
                {
                    newlyUnlocked = true;
                    await notificationService.CreateNotificationSafeAsync(
                        profileId: profile.Id,
                        notificationType: "achievement",
                        title: $"Achievement Unlocked: {defn.Title}",
                        message: defn.Description,
                        actionUrl: "/achievements",
                        dedupeKey: $"achievement:{defn.Key}",
                        cancellationToken: cancellationToken);
                }
            }

            items.Add(new AchievementItemDto(
                AchievementKey: defn.Key,
                Title: defn.Title,
                Description: defn.Description,
                Category: defn.Category,
                Unlocked: unlocked,
                UnlockedAt: unlockedAt,
                CurrentValue: unlocked && rawVal < defn.TargetValue ? defn.TargetValue : rawVal,
                TargetValue: defn.TargetValue,
                ProgressPercent: unlocked ? 100 : progressPct,
                NewlyUnlocked: newlyUnlocked,
                Metadata: metadata));
        }

        return BuildPayload(items);
    }

    private static AchievementsPayloadDto BuildPayload(List<AchievementItemDto> items)
    {
        var unlocked = items.Where(i => i.Unlocked).ToList();
        var inProgress = items.Where(i => !i.Unlocked).ToList();
        var total = items.Count;
        var unlockedCount = unlocked.Count;
        var newlyCount = unlocked.Count(i => i.NewlyUnlocked);
        var pct = total > 0
            ? (int)Math.Round((double)unlockedCount / total * 100.0, MidpointRounding.ToEven)
            : 0;

        return new AchievementsPayloadDto(
            Summary: new AchievementSummaryDto(
                TotalCount: total,
                UnlockedCount: unlockedCount,
                InProgressCount: inProgress.Count,
                CompletionPercent: pct,
                NewlyUnlockedCount: newlyCount),
            Unlocked: unlocked,
            InProgress: inProgress,
            AllAchievements: items);
    }

    private static JsonElement? ParseJsonOrNull(string? rawJson)
    {
        if (string.IsNullOrWhiteSpace(rawJson))
        {
            return null;
        }

        try
        {
            using var doc = JsonDocument.Parse(rawJson);
            return doc.RootElement.Clone();
        }
        catch (JsonException)
        {
            return null;
        }
    }
}
