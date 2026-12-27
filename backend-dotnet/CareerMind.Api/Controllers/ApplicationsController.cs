using System.Text.Json;
using CareerMind.Api.DTOs;
using CareerMind.Api.Interfaces;
using CareerMind.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CareerMind.Api.Controllers;

[ApiController]
[Route("api/applications")]
[Authorize(Policy = AuthPolicies.Student)]
public sealed class ApplicationsController(IApplicationService applicationService) : ControllerBase
{
    [HttpGet("me")]
    [ProducesResponseType(typeof(ApplicationListResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<ApplicationListResponseDto>> GetMyApplications(
        [FromQuery(Name = "status")] string? status,
        CancellationToken cancellationToken)
    {
        var applications = await applicationService.ListMyApplicationsAsync(status, cancellationToken);
        return Ok(new ApplicationListResponseDto("Applications fetched successfully", applications));
    }

    [HttpPost]
    [ProducesResponseType(typeof(ApplicationSingleResponseDto), StatusCodes.Status201Created)]
    public async Task<ActionResult<ApplicationSingleResponseDto>> CreateApplication(
        [FromBody] ApplicationCreateDto payload,
        CancellationToken cancellationToken)
    {
        var created = await applicationService.CreateMyApplicationAsync(payload, cancellationToken);
        return StatusCode(
            StatusCodes.Status201Created,
            new ApplicationSingleResponseDto("Application saved successfully", created));
    }

    [HttpPatch("{applicationId:guid}")]
    [ProducesResponseType(typeof(ApplicationSingleResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<ApplicationSingleResponseDto>> UpdateApplication(
        Guid applicationId,
        [FromBody] JsonElement payload,
        CancellationToken cancellationToken)
    {
        var updated = await applicationService.UpdateMyApplicationAsync(applicationId, payload, cancellationToken);
        return Ok(new ApplicationSingleResponseDto("Application updated successfully", updated));
    }

    [HttpDelete("{applicationId:guid}")]
    [ProducesResponseType(typeof(DeleteResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<DeleteResponseDto>> DeleteApplication(
        Guid applicationId,
        CancellationToken cancellationToken)
    {
        var deletedId = await applicationService.DeleteMyApplicationAsync(applicationId, cancellationToken);
        return Ok(new DeleteResponseDto("Application deleted successfully", deletedId));
    }
}
