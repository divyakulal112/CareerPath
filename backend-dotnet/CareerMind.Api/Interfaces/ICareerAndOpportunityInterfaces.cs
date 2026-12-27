using CareerMind.Api.DTOs;

namespace CareerMind.Api.Interfaces;

public interface ICareerService
{
    CareerOverviewResponseDto GetCareerOverview();
}

public interface IYouth4WorkClient
{
    Task<OpportunityListDataDto> SearchOpportunitiesAsync(
        OpportunitySearchParamsDto searchParams,
        CancellationToken cancellationToken = default);
}

public interface IOpportunityRepository
{
    Task<List<string>> GetResumeExtractedSkillsAsync(Guid profileId, CancellationToken cancellationToken = default);
}

public interface IOpportunityService
{
    Task<OpportunityListDataDto> SearchAndMatchOpportunitiesAsync(
        OpportunitySearchParamsDto searchParams,
        CancellationToken cancellationToken = default);
}
