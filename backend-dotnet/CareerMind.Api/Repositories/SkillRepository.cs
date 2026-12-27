using CareerMind.Api.Data;
using CareerMind.Api.Interfaces;
using CareerMind.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace CareerMind.Api.Repositories;

public sealed class SkillRepository(CareerMindDbContext db) : ISkillRepository
{
    public async Task<List<StudentSkill>> GetByProfileIdAsync(Guid profileId, CancellationToken cancellationToken = default)
    {
        return await db.StudentSkills
            .AsNoTracking()
            .Where(s => s.ProfileId == profileId)
            .OrderByDescending(s => s.CreatedAt)
            .ToListAsync(cancellationToken);
    }

    public async Task<StudentSkill?> GetByIdAsync(
        Guid skillId,
        bool trackChanges = false,
        CancellationToken cancellationToken = default)
    {
        IQueryable<StudentSkill> query = db.StudentSkills;
        if (!trackChanges)
        {
            query = query.AsNoTracking();
        }

        return await query.FirstOrDefaultAsync(s => s.Id == skillId, cancellationToken);
    }

    public async Task<bool> ExistsDuplicateNameAsync(
        Guid profileId,
        string skillName,
        Guid? excludeSkillId = null,
        CancellationToken cancellationToken = default)
    {
        var normalized = skillName.Trim().ToLowerInvariant();
        var query = db.StudentSkills
            .AsNoTracking()
            .Where(s => s.ProfileId == profileId);

        if (excludeSkillId.HasValue)
        {
            query = query.Where(s => s.Id != excludeSkillId.Value);
        }

        return await query.AnyAsync(
            s => s.SkillName.Trim().ToLower() == normalized,
            cancellationToken);
    }

    public async Task<StudentSkill> CreateAsync(StudentSkill skill, CancellationToken cancellationToken = default)
    {
        await db.StudentSkills.AddAsync(skill, cancellationToken);
        await db.SaveChangesAsync(cancellationToken);
        return skill;
    }

    public async Task<StudentSkill> SaveAsync(StudentSkill skill, CancellationToken cancellationToken = default)
    {
        await db.SaveChangesAsync(cancellationToken);
        return skill;
    }

    public async Task DeleteAsync(StudentSkill skill, CancellationToken cancellationToken = default)
    {
        db.StudentSkills.Remove(skill);
        await db.SaveChangesAsync(cancellationToken);
    }
}
