using CareerMind.Api.Models;

namespace CareerMind.Api.Interfaces;

public interface IApplicationRepository
{
    Task<List<StudentApplication>> GetByProfileIdAsync(Guid profileId, string? statusFilter = null, CancellationToken cancellationToken = default);
    Task<StudentApplication?> GetOwnedByIdAsync(Guid applicationId, Guid profileId, bool trackChanges = false, CancellationToken cancellationToken = default);
    Task<bool> ExistsExternalOpportunityAsync(Guid profileId, string source, string externalOpportunityId, CancellationToken cancellationToken = default);
    Task<StudentApplication> CreateAsync(StudentApplication application, CancellationToken cancellationToken = default);
    Task<StudentApplication> SaveAsync(StudentApplication application, CancellationToken cancellationToken = default);
    Task DeleteAsync(StudentApplication application, CancellationToken cancellationToken = default);
}
