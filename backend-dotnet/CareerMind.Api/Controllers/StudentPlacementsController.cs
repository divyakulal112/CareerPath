using CareerMind.Api.DTOs;
using CareerMind.Api.Interfaces;
using CareerMind.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CareerMind.Api.Controllers;

[ApiController]
[Route("api/placements")]
[Authorize(Policy = AuthPolicies.Student)]
public sealed class StudentPlacementsController(IStudentPlacementService placementService) : ControllerBase
{
    [HttpGet("drives")]
    [ProducesResponseType(typeof(StudentPlacementDriveListResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<StudentPlacementDriveListResponseDto>> GetOpenPlacementDrives(
        CancellationToken cancellationToken)
    {
        var data = await placementService.ListOpenDrivesAsync(cancellationToken);
        return Ok(new StudentPlacementDriveListResponseDto("Open placement drives fetched successfully", data));
    }

    [HttpGet("drives/{driveId:guid}")]
    [ProducesResponseType(typeof(StudentPlacementDriveSingleResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<StudentPlacementDriveSingleResponseDto>> GetPlacementDriveDetail(
        Guid driveId,
        CancellationToken cancellationToken)
    {
        var data = await placementService.GetDriveDetailAsync(driveId, cancellationToken);
        return Ok(new StudentPlacementDriveSingleResponseDto("Placement drive fetched successfully", data));
    }

    [HttpPost("drives/{driveId:guid}/apply")]
    [ProducesResponseType(typeof(StudentPlacementApplicationSingleResponseDto), StatusCodes.Status201Created)]
    public async Task<ActionResult<StudentPlacementApplicationSingleResponseDto>> SubmitPlacementDriveApplication(
        Guid driveId,
        CancellationToken cancellationToken)
    {
        var data = await placementService.ApplyToDriveAsync(driveId, cancellationToken);
        return StatusCode(
            StatusCodes.Status201Created,
            new StudentPlacementApplicationSingleResponseDto("Application submitted successfully", data));
    }

    [HttpGet("applications/me")]
    [ProducesResponseType(typeof(StudentPlacementApplicationListResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<StudentPlacementApplicationListResponseDto>> GetMyPlacementApplications(
        CancellationToken cancellationToken)
    {
        var data = await placementService.ListMyApplicationsAsync(cancellationToken);
        return Ok(new StudentPlacementApplicationListResponseDto("Placement applications fetched successfully", data));
    }
}
