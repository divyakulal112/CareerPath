using CareerMind.Api.DTOs;
using CareerMind.Api.Interfaces;
using CareerMind.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CareerMind.Api.Controllers;

[ApiController]
[Route("api/opportunities")]
[Authorize(Policy = AuthPolicies.Student)]
public sealed class OpportunitiesController(IOpportunityService opportunityService) : ControllerBase
{
    [HttpGet]
    [ProducesResponseType(typeof(OpportunityListResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<OpportunityListResponseDto>> ListOpportunities(
        [FromQuery(Name = "query")] string? query = null,
        [FromQuery(Name = "city")] string? city = null,
        [FromQuery(Name = "type")] string? type = null,
        [FromQuery(Name = "page")] int page = 1,
        CancellationToken cancellationToken = default)
    {
        var searchParams = new OpportunitySearchParamsDto(query, city, type, page);
        var enriched = await opportunityService.SearchAndMatchOpportunitiesAsync(searchParams, cancellationToken);
        return Ok(new OpportunityListResponseDto(
            "Opportunities fetched successfully from Youth4work",
            enriched));
    }
}
