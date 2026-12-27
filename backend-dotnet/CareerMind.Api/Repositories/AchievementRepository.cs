using CareerMind.Api.Data;
using CareerMind.Api.Interfaces;
using CareerMind.Api.Models;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace CareerMind.Api.Repositories;

public sealed class AchievementRepository(CareerMindDbContext db) : IAchievementRepository
{
    private static readonly HashSet<string> ValidSkillCategories = new(StringComparer.Ordinal)
    {
        "Technical",
        "Soft Skills",
        "Tools & Technologies"
    };

    private static readonly HashSet<string> SubmittedStatuses = new(StringComparer.Ordinal)
    {
        "Applied",
        "Interview",
        "Offer",
        "Rejected",
        "Withdrawn"
    };

    public async Task<List<StudentAchievement>> GetByProfileIdAsync(
        Guid profileId,
        CancellationToken cancellationToken = default)
    {
        return await db.StudentAchievements
            .AsNoTracking()
            .Where(a => a.ProfileId == profileId)
            .ToListAsync(cancellationToken);
    }

    public async Task<StudentAchievementMetrics> CollectMetricsAsync(
        StudentProfile profile,
        CancellationToken cancellationToken = default)
    {
        var profileId = profile.Id;
        var profileFieldsCompleted = CountProfileCompletedFields(profile);

        // 1. Skills
        var skills = await db.StudentSkills
            .AsNoTracking()
            .Where(s => s.ProfileId == profileId)
            .Select(s => new { s.Category, s.Proficiency })
            .ToListAsync(cancellationToken);

        var skillsCount = skills.Count;
        var skillCategoriesCount = skills
            .Where(s => ValidSkillCategories.Contains(s.Category))
            .Select(s => s.Category)
            .Distinct(StringComparer.Ordinal)
            .Count();
        var advancedSkillsCount = skills.Count(s => s.Proficiency == "Advanced");

        // 2. Career Goals & Roadmap Tasks (2 flat queries, no N+1)
        var goals = await db.CareerGoals
            .AsNoTracking()
            .Where(g => g.ProfileId == profileId)
            .Select(g => new { g.Id, g.Status })
            .ToListAsync(cancellationToken);

        var tasks = await db.RoadmapTasks
            .AsNoTracking()
            .Where(t => t.Goal != null && t.Goal.ProfileId == profileId)
            .Select(t => new { t.GoalId, t.Status })
            .ToListAsync(cancellationToken);

        var completedTasksCount = tasks.Count(t => t.Status == "Completed");
        var tasksByGoal = tasks
            .Where(t => t.GoalId.HasValue)
            .GroupBy(t => t.GoalId!.Value)
            .ToDictionary(g => g.Key, g => g.Select(x => x.Status ?? "Not Started").ToList());

        var achievedGoalsCount = goals.Count(g =>
            g.Status == "Completed" ||
            (tasksByGoal.TryGetValue(g.Id, out var goalTasks) &&
             goalTasks.Count > 0 &&
             goalTasks.All(ts => ts == "Completed")));

        // 3. Resumes & Resume Analyses
        var resumesTotal = await db.Resumes
            .AsNoTracking()
            .CountAsync(r => r.ProfileId == profileId, cancellationToken);
        var analysesTotal = await db.ResumeAnalyses
            .AsNoTracking()
            .CountAsync(a => a.ProfileId == profileId, cancellationToken);
        var resumesCount = Math.Max(resumesTotal, analysesTotal);

        // 4. Applications
        var appStatuses = await db.StudentApplications
            .AsNoTracking()
            .Where(a => a.ProfileId == profileId)
            .Select(a => a.Status)
            .ToListAsync(cancellationToken);

        var appsTotal = appStatuses.Count;
        var appsSubmitted = appStatuses.Count(s => SubmittedStatuses.Contains(s));
        var appsInterview = appStatuses.Count(s => s is "Interview" or "Offer");
        var appsOffer = appStatuses.Count(s => s == "Offer");

        // 5. Mock Interviews
        var completedInterviewTypes = await db.InterviewSessions
            .AsNoTracking()
            .Where(i => i.ProfileId == profileId && i.Status == "Completed")
            .Select(i => i.InterviewType)
            .ToListAsync(cancellationToken);

        var completedInterviewsCount = completedInterviewTypes.Count;
        var completedInterviewTypesCount = completedInterviewTypes
            .Where(t => !string.IsNullOrWhiteSpace(t))
            .Select(t => t.Trim())
            .Distinct(StringComparer.Ordinal)
            .Count();

        return new StudentAchievementMetrics(
            ProfileFieldsCompleted: profileFieldsCompleted,
            SkillsCount: skillsCount,
            SkillCategoriesCount: skillCategoriesCount,
            AdvancedSkillsCount: advancedSkillsCount,
            CareerGoalsCount: goals.Count,
            CompletedTasksCount: completedTasksCount,
            AchievedGoalsCount: achievedGoalsCount,
            ResumesCount: resumesCount,
            ResumeAnalysesCount: analysesTotal,
            ApplicationsTotal: appsTotal,
            ApplicationsSubmitted: appsSubmitted,
            ApplicationsInterview: appsInterview,
            ApplicationsOffer: appsOffer,
            CompletedInterviewsCount: completedInterviewsCount,
            CompletedInterviewTypesCount: completedInterviewTypesCount);
    }

    public async Task<StudentAchievement?> TryCreateAsync(
        StudentAchievement achievement,
        CancellationToken cancellationToken = default)
    {
        try
        {
            await db.StudentAchievements.AddAsync(achievement, cancellationToken);
            await db.SaveChangesAsync(cancellationToken);
            return achievement;
        }
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
        {
            db.Entry(achievement).State = EntityState.Detached;
            return null;
        }
    }

    public static int CountProfileCompletedFields(StudentProfile? profile)
    {
        if (profile is null)
        {
            return 0;
        }

        var completed = 0;
        if (!string.IsNullOrWhiteSpace(profile.FullName)) completed++;
        if (!string.IsNullOrWhiteSpace(profile.Course)) completed++;
        if (!string.IsNullOrWhiteSpace(profile.Specialization)) completed++;
        if (!string.IsNullOrWhiteSpace(profile.TargetRole)) completed++;
        if (profile.GraduationYear.HasValue && profile.GraduationYear.Value > 0) completed++;
        if (profile.Interests is not null && profile.Interests.Any(i => !string.IsNullOrWhiteSpace(i))) completed++;
        return completed;
    }
}
