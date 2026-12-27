using System.Text.Json;
using CareerMind.Api.DTOs;

namespace CareerMind.Api.Interfaces;

public interface IApplicationService
{
    Task<List<ApplicationDataDto>> ListMyApplicationsAsync(string? statusFilter = null, CancellationToken cancellationToken = default);
    Task<ApplicationDataDto> CreateMyApplicationAsync(ApplicationCreateDto payload, CancellationToken cancellationToken = default);
    Task<ApplicationDataDto> UpdateMyApplicationAsync(Guid applicationId, JsonElement rawPatchBody, CancellationToken cancellationToken = default);
    Task<string> DeleteMyApplicationAsync(Guid applicationId, CancellationToken cancellationToken = default);
}
