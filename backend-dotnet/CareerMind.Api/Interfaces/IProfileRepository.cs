using CareerMind.Api.Models;

namespace CareerMind.Api.Interfaces;

public interface IProfileRepository
{
    Task<StudentProfile?> GetByUserIdAsync(Guid userId, bool trackChanges = false, CancellationToken cancellationToken = default);
    Task<StudentProfile?> GetByIdAsync(Guid profileId, bool trackChanges = false, CancellationToken cancellationToken = default);
    Task<Guid?> GetProfileIdByUserIdAsync(Guid userId, CancellationToken cancellationToken = default);
    Task<List<string>> GetTechnicalSkillNamesAsync(Guid profileId, CancellationToken cancellationToken = default);
    Task SyncTechnicalSkillsAsync(Guid profileId, List<string> desiredSkills, CancellationToken cancellationToken = default);
    Task<StudentProfile> CreateAsync(StudentProfile profile, CancellationToken cancellationToken = default);
    Task<StudentProfile> SaveAsync(StudentProfile profile, CancellationToken cancellationToken = default);
    Task DeleteAsync(StudentProfile profile, CancellationToken cancellationToken = default);
}
