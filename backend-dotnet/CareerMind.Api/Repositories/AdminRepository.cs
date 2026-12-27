using CareerMind.Api.Data;
using CareerMind.Api.Interfaces;
using CareerMind.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace CareerMind.Api.Repositories;

public sealed class AdminRepository(CareerMindDbContext dbContext) : IAdminRepository
{
    public async Task<AdminSharedDatasetSnapshot> LoadSharedDatasetAsync(CancellationToken cancellationToken = default)
    {
        var profiles = await dbContext.StudentProfiles.AsNoTracking().ToListAsync(cancellationToken);
        var skills = await dbContext.StudentSkills.AsNoTracking().ToListAsync(cancellationToken);
        var goals = await dbContext.CareerGoals.AsNoTracking().ToListAsync(cancellationToken);
        var tasks = await dbContext.RoadmapTasks.AsNoTracking().ToListAsync(cancellationToken);
        var resumes = await dbContext.Resumes.AsNoTracking().ToListAsync(cancellationToken);
        var analyses = await dbContext.ResumeAnalyses.AsNoTracking().ToListAsync(cancellationToken);
        var applications = await dbContext.StudentApplications.AsNoTracking().ToListAsync(cancellationToken);
        var interviews = await dbContext.InterviewSessions.AsNoTracking().ToListAsync(cancellationToken);
        var achievements = await dbContext.StudentAchievements.AsNoTracking().ToListAsync(cancellationToken);

        return new AdminSharedDatasetSnapshot(
            profiles, skills, goals, tasks, resumes, analyses, applications, interviews, achievements);
    }

    public async Task<AdminStudentDetailSnapshot?> LoadStudentDetailSnapshotAsync(
        Guid profileId,
        CancellationToken cancellationToken = default)
    {
        var profile = await dbContext.StudentProfiles
            .AsNoTracking()
            .FirstOrDefaultAsync(p => p.Id == profileId, cancellationToken);

        if (profile is null)
        {
            return null;
        }

        var skills = await dbContext.StudentSkills.AsNoTracking().Where(s => s.ProfileId == profileId).ToListAsync(cancellationToken);
        var goals = await dbContext.CareerGoals.AsNoTracking().Where(g => g.ProfileId == profileId).ToListAsync(cancellationToken);
        var goalIds = goals.Select(g => g.Id).ToList();
        var tasks = goalIds.Count > 0
            ? await dbContext.RoadmapTasks.AsNoTracking().Where(t => t.GoalId.HasValue && goalIds.Contains(t.GoalId.Value)).ToListAsync(cancellationToken)
            : [];
        var resumes = await dbContext.Resumes.AsNoTracking().Where(r => r.ProfileId == profileId).ToListAsync(cancellationToken);
        var analyses = await dbContext.ResumeAnalyses.AsNoTracking().Where(a => a.ProfileId == profileId).ToListAsync(cancellationToken);
        var applications = await dbContext.StudentApplications.AsNoTracking().Where(a => a.ProfileId == profileId).ToListAsync(cancellationToken);
        var interviews = await dbContext.InterviewSessions.AsNoTracking().Where(i => i.ProfileId == profileId).ToListAsync(cancellationToken);
        var achievements = await dbContext.StudentAchievements.AsNoTracking().Where(a => a.ProfileId == profileId).ToListAsync(cancellationToken);

        return new AdminStudentDetailSnapshot(
            profile, skills, goals, tasks, resumes, analyses, applications, interviews, achievements);
    }

    public Task<bool> ProfileExistsAsync(Guid profileId, CancellationToken cancellationToken = default) =>
        dbContext.StudentProfiles.AsNoTracking().AnyAsync(p => p.Id == profileId, cancellationToken);

    public Task<Resume?> GetStudentResumeAsync(Guid profileId, Guid recordId, CancellationToken cancellationToken = default) =>
        dbContext.Resumes
            .AsNoTracking()
            .FirstOrDefaultAsync(r => r.Id == recordId && r.ProfileId == profileId, cancellationToken);

    public Task<ResumeAnalysis?> GetStudentResumeAnalysisAsync(Guid profileId, Guid recordId, CancellationToken cancellationToken = default) =>
        dbContext.ResumeAnalyses
            .AsNoTracking()
            .FirstOrDefaultAsync(a => a.Id == recordId && a.ProfileId == profileId, cancellationToken);
}
