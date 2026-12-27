using CareerMind.Api.DTOs;

namespace CareerMind.Api.Interfaces;

public interface IProfileService
{
    Task<StudentProfileDataDto?> GetMyProfileAsync(CancellationToken cancellationToken = default);
    Task<StudentProfileDataDto> GetProfileByIdAsync(Guid profileId, CancellationToken cancellationToken = default);
    Task<StudentProfileDataDto> CreateMyProfileAsync(StudentProfileCreateDto payload, CancellationToken cancellationToken = default);
    Task<StudentProfileDataDto> UpdateMyProfileAsync(StudentProfileUpdateDto payload, Guid? profileId = null, CancellationToken cancellationToken = default);
    Task<string> DeleteProfileByIdAsync(Guid profileId, CancellationToken cancellationToken = default);
}
