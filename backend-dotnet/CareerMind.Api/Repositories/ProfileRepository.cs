using CareerMind.Api.Data;
using CareerMind.Api.Interfaces;
using CareerMind.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace CareerMind.Api.Repositories;

public sealed class ProfileRepository(CareerMindDbContext db) : IProfileRepository
{
    public async Task<StudentProfile?> GetByUserIdAsync(
        Guid userId,
        bool trackChanges = false,
        CancellationToken cancellationToken = default)
    {
        IQueryable<StudentProfile> query = db.StudentProfiles;
        if (!trackChanges)
        {
            query = query.AsNoTracking();
        }

        return await query
            .Where(p => p.UserId == userId)
            .OrderByDescending(p => p.CreatedAt)
            .FirstOrDefaultAsync(cancellationToken);
    }

    public async Task<StudentProfile?> GetByIdAsync(
        Guid profileId,
        bool trackChanges = false,
        CancellationToken cancellationToken = default)
    {
        IQueryable<StudentProfile> query = db.StudentProfiles;
        if (!trackChanges)
        {
            query = query.AsNoTracking();
        }

        return await query.FirstOrDefaultAsync(p => p.Id == profileId, cancellationToken);
    }

    public async Task<Guid?> GetProfileIdByUserIdAsync(Guid userId, CancellationToken cancellationToken = default)
    {
        return await db.StudentProfiles
            .AsNoTracking()
            .Where(p => p.UserId == userId)
            .OrderByDescending(p => p.CreatedAt)
            .Select(p => (Guid?)p.Id)
            .FirstOrDefaultAsync(cancellationToken);
    }

    public async Task<List<string>> GetTechnicalSkillNamesAsync(Guid profileId, CancellationToken cancellationToken = default)
    {
        var names = await db.StudentSkills
            .AsNoTracking()
            .Where(s => s.ProfileId == profileId && s.Category == "Technical")
            .Select(s => s.SkillName)
            .ToListAsync(cancellationToken);

        return names
            .Where(n => !string.IsNullOrWhiteSpace(n))
            .Select(n => n.Trim())
            .ToList();
    }

    public async Task SyncTechnicalSkillsAsync(
        Guid profileId,
        List<string> desiredSkills,
        CancellationToken cancellationToken = default)
    {
        var existingRows = await db.StudentSkills
            .Where(s => s.ProfileId == profileId && s.Category == "Technical")
            .ToListAsync(cancellationToken);

        var desiredByLower = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        foreach (var skill in desiredSkills)
        {
            var trimmed = skill.Trim();
            if (!string.IsNullOrEmpty(trimmed) && !desiredByLower.ContainsKey(trimmed))
            {
                desiredByLower[trimmed] = trimmed;
            }
        }

        var existingByLower = new Dictionary<string, StudentSkill>(StringComparer.OrdinalIgnoreCase);
        foreach (var row in existingRows)
        {
            var key = row.SkillName.Trim();
            if (!existingByLower.ContainsKey(key))
            {
                existingByLower[key] = row;
            }
        }

        var toDelete = existingRows
            .Where(r => !desiredByLower.ContainsKey(r.SkillName.Trim()))
            .ToList();

        if (toDelete.Count > 0)
        {
            db.StudentSkills.RemoveRange(toDelete);
        }

        var toInsert = desiredByLower
            .Where(kv => !existingByLower.ContainsKey(kv.Key))
            .Select(kv => new StudentSkill
            {
                ProfileId = profileId,
                SkillName = kv.Value,
                Category = "Technical",
                Proficiency = "Intermediate"
            })
            .ToList();

        if (toInsert.Count > 0)
        {
            await db.StudentSkills.AddRangeAsync(toInsert, cancellationToken);
        }

        if (toDelete.Count > 0 || toInsert.Count > 0)
        {
            await db.SaveChangesAsync(cancellationToken);
        }
    }

    public async Task<StudentProfile> CreateAsync(StudentProfile profile, CancellationToken cancellationToken = default)
    {
        await db.StudentProfiles.AddAsync(profile, cancellationToken);
        await db.SaveChangesAsync(cancellationToken);
        return profile;
    }

    public async Task<StudentProfile> SaveAsync(StudentProfile profile, CancellationToken cancellationToken = default)
    {
        await db.SaveChangesAsync(cancellationToken);
        return profile;
    }

    public async Task DeleteAsync(StudentProfile profile, CancellationToken cancellationToken = default)
    {
        db.StudentProfiles.Remove(profile);
        await db.SaveChangesAsync(cancellationToken);
    }
}
