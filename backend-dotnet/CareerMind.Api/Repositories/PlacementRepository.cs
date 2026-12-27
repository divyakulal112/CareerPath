using CareerMind.Api.Data;
using CareerMind.Api.Interfaces;
using CareerMind.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace CareerMind.Api.Repositories;

public sealed class PlacementRepository(CareerMindDbContext db) : IPlacementRepository
{
    public async Task<StudentEligibilityContext?> GetStudentEligibilityContextByUserIdAsync(
        Guid userId,
        CancellationToken cancellationToken = default)
    {
        var profile = await db.StudentProfiles
            .AsNoTracking()
            .Where(p => p.UserId == userId)
            .OrderByDescending(p => p.CreatedAt)
            .FirstOrDefaultAsync(cancellationToken);

        if (profile is null)
        {
            return null;
        }

        var skillNames = await db.StudentSkills
            .AsNoTracking()
            .Where(s => s.ProfileId == profile.Id)
            .Select(s => s.SkillName)
            .ToListAsync(cancellationToken);

        var hasResume =
            await db.Resumes.AsNoTracking().AnyAsync(r => r.ProfileId == profile.Id, cancellationToken) ||
            await db.ResumeAnalyses.AsNoTracking().AnyAsync(a => a.ProfileId == profile.Id, cancellationToken);

        var skillsLower = skillNames
            .Where(n => !string.IsNullOrWhiteSpace(n))
            .Select(n => n.Trim().ToLowerInvariant())
            .ToHashSet(StringComparer.Ordinal);

        return new StudentEligibilityContext(
            ProfileId: profile.Id,
            FullName: string.IsNullOrWhiteSpace(profile.FullName) ? "Student" : profile.FullName.Trim(),
            Course: string.IsNullOrWhiteSpace(profile.Course) ? null : profile.Course.Trim(),
            Specialization: string.IsNullOrWhiteSpace(profile.Specialization) ? null : profile.Specialization.Trim(),
            GraduationYear: profile.GraduationYear,
            ProfileCompletionPct: ComputeProfileCompletionPct(profile),
            SkillsLower: skillsLower,
            SkillsCount: skillsLower.Count,
            HasResume: hasResume);
    }

    public async Task<Dictionary<Guid, StudentEligibilityContext>> GetAllStudentEligibilityContextsAsync(
        CancellationToken cancellationToken = default)
    {
        var profiles = await db.StudentProfiles.AsNoTracking().ToListAsync(cancellationToken);
        var skills = await db.StudentSkills
            .AsNoTracking()
            .Select(s => new { s.ProfileId, s.SkillName })
            .ToListAsync(cancellationToken);
        var resumeProfileIds = await db.Resumes
            .AsNoTracking()
            .Select(r => r.ProfileId)
            .Distinct()
            .ToListAsync(cancellationToken);
        var analysisProfileIds = await db.ResumeAnalyses
            .AsNoTracking()
            .Select(a => a.ProfileId)
            .Distinct()
            .ToListAsync(cancellationToken);

        var hasResumeSet = new HashSet<Guid>(resumeProfileIds);
        hasResumeSet.UnionWith(analysisProfileIds);

        var skillsByProfile = new Dictionary<Guid, HashSet<string>>();
        foreach (var row in skills)
        {
            if (!row.ProfileId.HasValue || string.IsNullOrWhiteSpace(row.SkillName))
            {
                continue;
            }

            if (!skillsByProfile.TryGetValue(row.ProfileId.Value, out var set))
            {
                set = new HashSet<string>(StringComparer.Ordinal);
                skillsByProfile[row.ProfileId.Value] = set;
            }

            set.Add(row.SkillName.Trim().ToLowerInvariant());
        }

        var result = new Dictionary<Guid, StudentEligibilityContext>(profiles.Count);
        foreach (var profile in profiles)
        {
            var skillSet = skillsByProfile.TryGetValue(profile.Id, out var s) ? s : new HashSet<string>(StringComparer.Ordinal);
            result[profile.Id] = new StudentEligibilityContext(
                ProfileId: profile.Id,
                FullName: string.IsNullOrWhiteSpace(profile.FullName) ? "Unnamed Student" : profile.FullName.Trim(),
                Course: string.IsNullOrWhiteSpace(profile.Course) ? null : profile.Course.Trim(),
                Specialization: string.IsNullOrWhiteSpace(profile.Specialization) ? null : profile.Specialization.Trim(),
                GraduationYear: profile.GraduationYear,
                ProfileCompletionPct: ComputeProfileCompletionPct(profile),
                SkillsLower: skillSet,
                SkillsCount: skillSet.Count,
                HasResume: hasResumeSet.Contains(profile.Id));
        }

        return result;
    }

    public async Task<List<PlacementCompany>> GetAllCompaniesAsync(CancellationToken cancellationToken = default)
    {
        return await db.PlacementCompanies
            .AsNoTracking()
            .OrderByDescending(c => c.CreatedAt)
            .ToListAsync(cancellationToken);
    }

    public async Task<PlacementCompany?> GetCompanyByIdAsync(
        Guid companyId,
        bool trackChanges = false,
        CancellationToken cancellationToken = default)
    {
        IQueryable<PlacementCompany> query = db.PlacementCompanies;
        if (!trackChanges) query = query.AsNoTracking();
        return await query.FirstOrDefaultAsync(c => c.Id == companyId, cancellationToken);
    }

    public async Task<PlacementCompany> CreateCompanyAsync(PlacementCompany company, CancellationToken cancellationToken = default)
    {
        await db.PlacementCompanies.AddAsync(company, cancellationToken);
        await db.SaveChangesAsync(cancellationToken);
        return company;
    }

    public async Task<PlacementCompany> SaveCompanyAsync(PlacementCompany company, CancellationToken cancellationToken = default)
    {
        await db.SaveChangesAsync(cancellationToken);
        return company;
    }

    public async Task<List<PlacementDrive>> GetDrivesAsync(
        string? statusFilter = null,
        Guid? companyId = null,
        CancellationToken cancellationToken = default)
    {
        var query = db.PlacementDrives
            .AsNoTracking()
            .Include(d => d.Company)
            .AsQueryable();

        if (!string.IsNullOrWhiteSpace(statusFilter))
        {
            query = query.Where(d => d.Status == statusFilter);
        }

        if (companyId.HasValue)
        {
            query = query.Where(d => d.CompanyId == companyId.Value);
        }

        return await query
            .OrderByDescending(d => d.CreatedAt)
            .ToListAsync(cancellationToken);
    }

    public async Task<PlacementDrive?> GetDriveByIdAsync(
        Guid driveId,
        bool trackChanges = false,
        CancellationToken cancellationToken = default)
    {
        IQueryable<PlacementDrive> query = db.PlacementDrives.Include(d => d.Company);
        if (!trackChanges) query = query.AsNoTracking();
        return await query.FirstOrDefaultAsync(d => d.Id == driveId, cancellationToken);
    }

    public async Task<PlacementDrive> CreateDriveAsync(PlacementDrive drive, CancellationToken cancellationToken = default)
    {
        await db.PlacementDrives.AddAsync(drive, cancellationToken);
        await db.SaveChangesAsync(cancellationToken);
        return drive;
    }

    public async Task<PlacementDrive> SaveDriveAsync(PlacementDrive drive, CancellationToken cancellationToken = default)
    {
        await db.SaveChangesAsync(cancellationToken);
        return drive;
    }

    public async Task<List<PlacementDriveApplication>> GetAllDriveApplicationsAsync(CancellationToken cancellationToken = default)
    {
        return await db.PlacementDriveApplications
            .AsNoTracking()
            .ToListAsync(cancellationToken);
    }

    public async Task<List<PlacementDriveApplication>> GetDriveApplicationsByDriveIdAsync(
        Guid driveId,
        CancellationToken cancellationToken = default)
    {
        return await db.PlacementDriveApplications
            .AsNoTracking()
            .Where(a => a.DriveId == driveId)
            .OrderByDescending(a => a.AppliedAt)
            .ToListAsync(cancellationToken);
    }

    public async Task<List<PlacementDriveApplication>> GetDriveApplicationsByProfileIdAsync(
        Guid profileId,
        CancellationToken cancellationToken = default)
    {
        return await db.PlacementDriveApplications
            .AsNoTracking()
            .Include(a => a.Drive)
                .ThenInclude(d => d.Company)
            .Where(a => a.ProfileId == profileId)
            .OrderByDescending(a => a.AppliedAt)
            .ToListAsync(cancellationToken);
    }

    public async Task<PlacementDriveApplication?> GetDriveApplicationByIdAsync(
        Guid applicationId,
        bool trackChanges = false,
        CancellationToken cancellationToken = default)
    {
        IQueryable<PlacementDriveApplication> query = db.PlacementDriveApplications;
        if (!trackChanges) query = query.AsNoTracking();
        return await query.FirstOrDefaultAsync(a => a.Id == applicationId, cancellationToken);
    }

    public async Task<PlacementDriveApplication?> GetDriveApplicationByDriveAndProfileAsync(
        Guid driveId,
        Guid profileId,
        CancellationToken cancellationToken = default)
    {
        return await db.PlacementDriveApplications
            .AsNoTracking()
            .FirstOrDefaultAsync(a => a.DriveId == driveId && a.ProfileId == profileId, cancellationToken);
    }

    public async Task<PlacementDriveApplication> CreateDriveApplicationWithHistoryAsync(
        PlacementDriveApplication application,
        PlacementApplicationStatusHistory initialHistory,
        CancellationToken cancellationToken = default)
    {
        await db.PlacementDriveApplications.AddAsync(application, cancellationToken);
        await db.SaveChangesAsync(cancellationToken);

        initialHistory.ApplicationId = application.Id;
        await db.PlacementApplicationStatusHistories.AddAsync(initialHistory, cancellationToken);
        await db.SaveChangesAsync(cancellationToken);

        return application;
    }

    public async Task<PlacementDriveApplication> SaveDriveApplicationWithHistoryAsync(
        PlacementDriveApplication application,
        PlacementApplicationStatusHistory? newHistory,
        CancellationToken cancellationToken = default)
    {
        if (newHistory is not null)
        {
            await db.PlacementApplicationStatusHistories.AddAsync(newHistory, cancellationToken);
        }

        await db.SaveChangesAsync(cancellationToken);
        return application;
    }

    public async Task<List<PlacementApplicationStatusHistory>> GetStatusHistoryByApplicationIdsAsync(
        IEnumerable<Guid> applicationIds,
        CancellationToken cancellationToken = default)
    {
        var ids = applicationIds.Distinct().ToList();
        if (ids.Count == 0)
        {
            return [];
        }

        return await db.PlacementApplicationStatusHistories
            .AsNoTracking()
            .Where(h => ids.Contains(h.ApplicationId))
            .OrderByDescending(h => h.ChangedAt)
            .ToListAsync(cancellationToken);
    }

    public async Task<AdminPlacementOverviewSnapshot> GetAdminPlacementOverviewSnapshotAsync(
        CancellationToken cancellationToken = default)
    {
        var profiles = await db.StudentProfiles.AsNoTracking().ToListAsync(cancellationToken);
        var skills = await db.StudentSkills.AsNoTracking().ToListAsync(cancellationToken);
        var apps = await db.StudentApplications.AsNoTracking().ToListAsync(cancellationToken);
        var resumePids = await db.Resumes.AsNoTracking().Select(r => r.ProfileId).Distinct().ToListAsync(cancellationToken);
        var analysisPids = await db.ResumeAnalyses.AsNoTracking().Select(a => a.ProfileId).Distinct().ToListAsync(cancellationToken);

        var withResume = new HashSet<Guid>(resumePids);
        withResume.UnionWith(analysisPids);

        return new AdminPlacementOverviewSnapshot(profiles, skills, apps, withResume);
    }

    public static int ComputeProfileCompletionPct(StudentProfile profile)
    {
        var completed = AchievementRepository.CountProfileCompletedFields(profile);
        return (int)Math.Round(completed / 6.0 * 100.0, MidpointRounding.ToEven);
    }
}
