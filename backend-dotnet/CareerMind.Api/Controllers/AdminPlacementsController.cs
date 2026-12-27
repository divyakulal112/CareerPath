using System.Text.Json;
using CareerMind.Api.DTOs;
using CareerMind.Api.Interfaces;
using CareerMind.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CareerMind.Api.Controllers;

[ApiController]
[Authorize(Policy = AuthPolicies.Admin)]
public sealed class AdminPlacementsController(IAdminPlacementService adminPlacementService) : ControllerBase
{
    // ---------------------------------------------------------
    // Admin Placement Overview (GET /api/admin/placements)
    // ---------------------------------------------------------
    [HttpGet("/api/admin/placements")]
    [ProducesResponseType(typeof(AdminPlacementsResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<AdminPlacementsResponseDto>> GetAdminPlacementsOverview(
        CancellationToken cancellationToken)
    {
        var data = await adminPlacementService.GetAdminPlacementsOverviewAsync(cancellationToken);
        return Ok(new AdminPlacementsResponseDto("Placement overview fetched successfully", data));
    }

    // ---------------------------------------------------------
    // Admin Placement Management (/api/admin/placement-management/*)
    // ---------------------------------------------------------
    [HttpGet("/api/admin/placement-management/summary")]
    [ProducesResponseType(typeof(PlacementSummaryResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<PlacementSummaryResponseDto>> GetPlacementSummary(
        CancellationToken cancellationToken)
    {
        var data = await adminPlacementService.GetSummaryAsync(cancellationToken);
        return Ok(new PlacementSummaryResponseDto("Placement summary fetched successfully", data));
    }

    [HttpGet("/api/admin/placement-management/companies")]
    [ProducesResponseType(typeof(CompanyListResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<CompanyListResponseDto>> GetCompanies(
        CancellationToken cancellationToken)
    {
        var data = await adminPlacementService.ListCompaniesAsync(cancellationToken);
        return Ok(new CompanyListResponseDto("Companies fetched successfully", data));
    }

    [HttpPost("/api/admin/placement-management/companies")]
    [ProducesResponseType(typeof(CompanySingleResponseDto), StatusCodes.Status201Created)]
    public async Task<ActionResult<CompanySingleResponseDto>> AddCompany(
        [FromBody] CompanyCreateDto payload,
        CancellationToken cancellationToken)
    {
        var data = await adminPlacementService.CreateCompanyAsync(payload, cancellationToken);
        return StatusCode(
            StatusCodes.Status201Created,
            new CompanySingleResponseDto("Company created successfully", data));
    }

    [HttpPatch("/api/admin/placement-management/companies/{companyId:guid}")]
    [ProducesResponseType(typeof(CompanySingleResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<CompanySingleResponseDto>> EditCompany(
        Guid companyId,
        [FromBody] JsonElement payload,
        CancellationToken cancellationToken)
    {
        var data = await adminPlacementService.UpdateCompanyAsync(companyId, payload, cancellationToken);
        return Ok(new CompanySingleResponseDto("Company updated successfully", data));
    }

    [HttpGet("/api/admin/placement-management/drives")]
    [ProducesResponseType(typeof(PlacementDriveListResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<PlacementDriveListResponseDto>> GetDrives(
        [FromQuery(Name = "status")] string? status = null,
        [FromQuery(Name = "company_id")] Guid? companyId = null,
        CancellationToken cancellationToken = default)
    {
        var data = await adminPlacementService.ListDrivesAsync(status, companyId, cancellationToken);
        return Ok(new PlacementDriveListResponseDto("Placement drives fetched successfully", data));
    }

    [HttpPost("/api/admin/placement-management/drives")]
    [ProducesResponseType(typeof(PlacementDriveSingleResponseDto), StatusCodes.Status201Created)]
    public async Task<ActionResult<PlacementDriveSingleResponseDto>> AddDrive(
        [FromBody] PlacementDriveCreateDto payload,
        CancellationToken cancellationToken)
    {
        var data = await adminPlacementService.CreateDriveAsync(payload, cancellationToken);
        return StatusCode(
            StatusCodes.Status201Created,
            new PlacementDriveSingleResponseDto("Placement drive created successfully", data));
    }

    [HttpPatch("/api/admin/placement-management/drives/{driveId:guid}")]
    [ProducesResponseType(typeof(PlacementDriveSingleResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<PlacementDriveSingleResponseDto>> EditDrive(
        Guid driveId,
        [FromBody] JsonElement payload,
        CancellationToken cancellationToken)
    {
        var data = await adminPlacementService.UpdateDriveAsync(driveId, payload, cancellationToken);
        return Ok(new PlacementDriveSingleResponseDto("Placement drive updated successfully", data));
    }

    [HttpPatch("/api/admin/placement-management/drives/{driveId:guid}/status")]
    [ProducesResponseType(typeof(PlacementDriveSingleResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<PlacementDriveSingleResponseDto>> ChangeDriveStatus(
        Guid driveId,
        [FromBody] PlacementDriveStatusUpdateDto payload,
        CancellationToken cancellationToken)
    {
        var data = await adminPlacementService.UpdateDriveStatusAsync(driveId, payload, cancellationToken);
        return Ok(new PlacementDriveSingleResponseDto("Placement drive status updated successfully", data));
    }

    [HttpGet("/api/admin/placement-management/drives/{driveId:guid}/applications")]
    [ProducesResponseType(typeof(DriveApplicationListResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<DriveApplicationListResponseDto>> GetDriveApplications(
        Guid driveId,
        CancellationToken cancellationToken)
    {
        var data = await adminPlacementService.ListDriveApplicationsAsync(driveId, cancellationToken);
        return Ok(new DriveApplicationListResponseDto("Drive applications fetched successfully", data));
    }

    [HttpPost("/api/admin/placement-management/drives/{driveId:guid}/applications")]
    [ProducesResponseType(typeof(DriveApplicationSingleResponseDto), StatusCodes.Status201Created)]
    public async Task<ActionResult<DriveApplicationSingleResponseDto>> AddDriveApplication(
        Guid driveId,
        [FromBody] DriveApplicationCreateDto payload,
        CancellationToken cancellationToken)
    {
        var data = await adminPlacementService.CreateDriveApplicationAsync(driveId, payload, cancellationToken);
        return StatusCode(
            StatusCodes.Status201Created,
            new DriveApplicationSingleResponseDto("Drive application recorded successfully", data));
    }

    [HttpPatch("/api/admin/placement-management/applications/{applicationId:guid}/status")]
    [ProducesResponseType(typeof(DriveApplicationSingleResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<DriveApplicationSingleResponseDto>> ChangeApplicationStatus(
        Guid applicationId,
        [FromBody] DriveApplicationStatusUpdateDto payload,
        CancellationToken cancellationToken)
    {
        var data = await adminPlacementService.UpdateDriveApplicationStatusAsync(applicationId, payload, cancellationToken);
        return Ok(new DriveApplicationSingleResponseDto("Application status updated successfully", data));
    }

    [HttpGet("/api/admin/placement-management/drives/{driveId:guid}/eligibility")]
    [ProducesResponseType(typeof(DriveEligibilityListResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<DriveEligibilityListResponseDto>> GetDriveEligibility(
        Guid driveId,
        CancellationToken cancellationToken)
    {
        var data = await adminPlacementService.ListDriveEligibilityAsync(driveId, cancellationToken);
        return Ok(new DriveEligibilityListResponseDto("Student eligibility evaluated successfully", data));
    }
}
