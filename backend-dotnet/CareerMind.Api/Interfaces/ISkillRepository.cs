using CareerMind.Api.Models;

namespace CareerMind.Api.Interfaces;

public interface ISkillRepository
{
    Task<List<StudentSkill>> GetByProfileIdAsync(Guid profileId, CancellationToken cancellationToken = default);
    Task<StudentSkill?> GetByIdAsync(Guid skillId, bool trackChanges = false, CancellationToken cancellationToken = default);
    Task<bool> ExistsDuplicateNameAsync(Guid profileId, string skillName, Guid? excludeSkillId = null, CancellationToken cancellationToken = default);
    Task<StudentSkill> CreateAsync(StudentSkill skill, CancellationToken cancellationToken = default);
    Task<StudentSkill> SaveAsync(StudentSkill skill, CancellationToken cancellationToken = default);
    Task DeleteAsync(StudentSkill skill, CancellationToken cancellationToken = default);
}
