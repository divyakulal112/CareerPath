using CareerMind.Api.DTOs;

namespace CareerMind.Api.Interfaces;

public interface ISkillService
{
    Task<List<SkillDataDto>> ListMySkillsAsync(Guid? requestedProfileId = null, CancellationToken cancellationToken = default);
    Task<SkillDataDto> CreateMySkillAsync(SkillCreateDto payload, CancellationToken cancellationToken = default);
    Task<SkillDataDto> UpdateMySkillAsync(Guid skillId, SkillUpdateDto payload, CancellationToken cancellationToken = default);
    Task<string> DeleteMySkillAsync(Guid skillId, CancellationToken cancellationToken = default);
}
