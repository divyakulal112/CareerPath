using CareerMind.Api.DTOs;
using CareerMind.Api.Interfaces;
using CareerMind.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CareerMind.Api.Controllers;

/// <summary>
/// Authenticated read-only Administrator Portal endpoints (overview, student directory, student details, and resume PDF previews).
/// Note: GET /api/admin/placements is served by AdminPlacementsController (Phase 4).
/// </summary>
[ApiController]
[Route("api/admin")]
[Authorize(Policy = AuthPolicies.Admin)]
public sealed class AdminController(IAdminService adminService) : ControllerBase
{
    [HttpGet("overview")]
    [ProducesResponseType(typeof(AdminOverviewResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<AdminOverviewResponseDto>> GetOverview(CancellationToken cancellationToken)
    {
        var data = await adminService.GetOverviewAsync(cancellationToken);
        return Ok(new AdminOverviewResponseDto("Admin overview fetched successfully", data));
    }

    [HttpGet("students")]
    [ProducesResponseType(typeof(AdminStudentListResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<AdminStudentListResponseDto>> ListStudents(
        [FromQuery] string? search = null,
        [FromQuery] string? course = null,
        [FromQuery(Name = "graduation_year")] int? graduationYear = null,
        [FromQuery] string readiness = "all",
        [FromQuery] int page = 1,
        [FromQuery(Name = "page_size")] int pageSize = 20,
        CancellationToken cancellationToken = default)
    {
        var data = await adminService.ListStudentsAsync(
            search, course, graduationYear, readiness, page, pageSize, cancellationToken);
        return Ok(new AdminStudentListResponseDto("Students directory fetched successfully", data));
    }

    [HttpGet("students/{profileId:guid}")]
    [ProducesResponseType(typeof(AdminStudentDetailResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<AdminStudentDetailResponseDto>> GetStudentDetail(
        Guid profileId,
        CancellationToken cancellationToken)
    {
        var data = await adminService.GetStudentDetailAsync(profileId, cancellationToken);
        return Ok(new AdminStudentDetailResponseDto("Student details fetched successfully", data));
    }

    [HttpGet("students/{profileId:guid}/resumes/{recordId:guid}/pdf")]
    public async Task<IActionResult> GetStudentResumePdf(
        Guid profileId,
        Guid recordId,
        [FromQuery(Name = "record_kind")] string recordKind = "uploaded_pdf",
        [FromQuery] bool download = false,
        CancellationToken cancellationToken = default)
    {
        var (pdfBytes, filename) = await adminService.GetStudentResumePdfAsync(
            profileId, recordId, recordKind, cancellationToken);

        var disposition = download ? "attachment" : "inline";
        Response.Headers.ContentDisposition = $"{disposition}; filename=\"{filename}\"";
        Response.Headers.CacheControl = "private, no-store";
        Response.Headers.XContentTypeOptions = "nosniff";
        return File(pdfBytes, "application/pdf");
    }

    [HttpGet("students/{profileId:guid}/resumes/{recordId:guid}/pdf/meta")]
    [ProducesResponseType(typeof(AdminResumePdfMetaResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<AdminResumePdfMetaResponseDto>> GetStudentResumePdfMeta(
        Guid profileId,
        Guid recordId,
        [FromQuery(Name = "record_kind")] string recordKind = "uploaded_pdf",
        CancellationToken cancellationToken = default)
    {
        var data = await adminService.GetStudentResumePdfMetaAsync(
            profileId, recordId, recordKind, cancellationToken);
        return Ok(new AdminResumePdfMetaResponseDto("Resume PDF metadata fetched successfully", data));
    }

    [HttpGet("students/{profileId:guid}/resumes/{recordId:guid}/pdf/pages/{pageNumber:int}")]
    public async Task<IActionResult> GetStudentResumePdfPagePng(
        Guid profileId,
        Guid recordId,
        int pageNumber,
        [FromQuery(Name = "record_kind")] string recordKind = "uploaded_pdf",
        [FromQuery] double zoom = 1.0,
        CancellationToken cancellationToken = default)
    {
        var pngBytes = await adminService.RenderStudentResumePagePngAsync(
            profileId, recordId, pageNumber, recordKind, zoom, cancellationToken);

        Response.Headers.CacheControl = "private, no-store";
        Response.Headers.XContentTypeOptions = "nosniff";
        return File(pngBytes, "image/png");
    }
}
