using CareerMind.Api.DTOs;
using CareerMind.Api.Interfaces;
using CareerMind.Api.Middleware;
using CareerMind.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CareerMind.Api.Controllers;

[ApiController]
[Route("api/resumes")]
[Authorize(Policy = AuthPolicies.Student)]
public sealed class ResumesController(IResumeService resumeService) : ControllerBase
{
    private static readonly byte[] PdfMagicSignature = "%PDF-"u8.ToArray();

    [HttpGet("me")]
    [ProducesResponseType(typeof(ResumeListResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<ResumeListResponseDto>> GetMyResumes(CancellationToken cancellationToken)
    {
        var resumes = await resumeService.ListMyResumesAsync(cancellationToken);
        return Ok(new ResumeListResponseDto("Resumes fetched successfully", resumes));
    }

    [HttpPost]
    [ProducesResponseType(typeof(ResumeSingleResponseDto), StatusCodes.Status201Created)]
    public async Task<ActionResult<ResumeSingleResponseDto>> CreateResume(
        [FromBody] ResumeCreateDto payload,
        CancellationToken cancellationToken)
    {
        var created = await resumeService.CreateMyResumeAsync(payload, cancellationToken);
        return StatusCode(
            StatusCodes.Status201Created,
            new ResumeSingleResponseDto("Resume saved successfully", created));
    }

    [HttpPost("export-pdf")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    public IActionResult ExportResumePdf([FromBody] ResumeExportRequestDto payload)
    {
        var (pdfBytes, fileName) = resumeService.ExportResumePdf(payload);
        Response.Headers.ContentDisposition = $"attachment; filename=\"{fileName}\"";
        return File(pdfBytes, "application/pdf");
    }

    [HttpPost("analyze")]
    [RequestSizeLimit(PdfResumeProcessor.MaxPdfBytes + 1024 * 64)]
    [ProducesResponseType(typeof(ResumeAnalysisResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<ResumeAnalysisResponseDto>> AnalyzeResume(
        [FromForm] IFormFile? file,
        [FromForm(Name = "target_role")] string? targetRole,
        CancellationToken cancellationToken)
    {
        var (fileName, fileBytes) = await ValidatePdfUploadAsync(file, cancellationToken);
        var result = await resumeService.AnalyzeUploadedPdfAsync(fileName, fileBytes, targetRole, cancellationToken);
        return Ok(new ResumeAnalysisResponseDto("Resume analyzed successfully", result));
    }

    [HttpPost("analyze-async")]
    [RequestSizeLimit(PdfResumeProcessor.MaxPdfBytes + 1024 * 64)]
    [ProducesResponseType(typeof(ResumeAnalysisJobResponseDto), StatusCodes.Status202Accepted)]
    public async Task<ActionResult<ResumeAnalysisJobResponseDto>> StartResumeAnalysisJob(
        [FromForm] IFormFile? file,
        [FromForm(Name = "target_role")] string? targetRole,
        CancellationToken cancellationToken)
    {
        var (fileName, fileBytes) = await ValidatePdfUploadAsync(file, cancellationToken);
        var job = await resumeService.StartAsyncAnalysisJobAsync(fileName, fileBytes, targetRole, cancellationToken);
        var message = job.Deduplicated
            ? "Existing analysis job is already in progress"
            : "Resume analysis job started";
        return StatusCode(
            StatusCodes.Status202Accepted,
            new ResumeAnalysisJobResponseDto(message, job));
    }

    [HttpGet("analyze/jobs/{jobId:guid}")]
    [ProducesResponseType(typeof(ResumeAnalysisJobResponseDto), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ResumeAnalysisJobResponseDto), StatusCodes.Status202Accepted)]
    public ActionResult<ResumeAnalysisJobResponseDto> PollResumeAnalysisJob(Guid jobId)
    {
        var job = resumeService.PollAnalysisJob(jobId);
        Response.Headers.CacheControl = "no-store";
        var statusCode = job.Status is "queued" or "processing"
            ? StatusCodes.Status202Accepted
            : StatusCodes.Status200OK;

        return StatusCode(
            statusCode,
            new ResumeAnalysisJobResponseDto($"Analysis job status: {job.Status}", job));
    }

    [HttpPost("match-role")]
    [ProducesResponseType(typeof(RoleMatchResponseDto), StatusCodes.Status200OK)]
    public ActionResult<RoleMatchResponseDto> MatchRole([FromBody] CareerMatchRequestDto payload)
    {
        var result = resumeService.MatchRole(payload);
        return Ok(new RoleMatchResponseDto("Career role comparison completed", result));
    }

    [HttpGet("analyses/me")]
    [ProducesResponseType(typeof(AnalysisListResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<AnalysisListResponseDto>> GetMyAnalyses(CancellationToken cancellationToken)
    {
        var analyses = await resumeService.ListMyAnalysesAsync(cancellationToken);
        return Ok(new AnalysisListResponseDto("Saved resume analyses fetched successfully", analyses));
    }

    [HttpPost("analyses")]
    [ProducesResponseType(typeof(AnalysisSingleResponseDto), StatusCodes.Status201Created)]
    public async Task<ActionResult<AnalysisSingleResponseDto>> SaveAnalysis(
        [FromBody] SaveAnalysisRequestDto payload,
        CancellationToken cancellationToken)
    {
        var saved = await resumeService.SaveMyAnalysisAsync(payload, cancellationToken);
        return StatusCode(
            StatusCodes.Status201Created,
            new AnalysisSingleResponseDto("Resume analysis saved successfully", saved));
    }

    [HttpDelete("analyses/{analysisId:guid}")]
    [ProducesResponseType(typeof(DeleteResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<DeleteResponseDto>> DeleteAnalysis(
        Guid analysisId,
        CancellationToken cancellationToken)
    {
        var deletedId = await resumeService.DeleteMyAnalysisAsync(analysisId, cancellationToken);
        return Ok(new DeleteResponseDto("Resume analysis deleted successfully", deletedId));
    }

    [HttpPatch("{resumeId:guid}")]
    [ProducesResponseType(typeof(ResumeSingleResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<ResumeSingleResponseDto>> UpdateResume(
        Guid resumeId,
        [FromBody] ResumeUpdateDto payload,
        CancellationToken cancellationToken)
    {
        var updated = await resumeService.UpdateMyResumeAsync(resumeId, payload, cancellationToken);
        return Ok(new ResumeSingleResponseDto("Resume updated successfully", updated));
    }

    [HttpDelete("{resumeId:guid}")]
    [ProducesResponseType(typeof(DeleteResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<DeleteResponseDto>> DeleteResume(
        Guid resumeId,
        CancellationToken cancellationToken)
    {
        var deletedId = await resumeService.DeleteMyResumeAsync(resumeId, cancellationToken);
        return Ok(new DeleteResponseDto("Resume deleted successfully", deletedId));
    }

    private static async Task<(string FileName, byte[] FileBytes)> ValidatePdfUploadAsync(
        IFormFile? file,
        CancellationToken cancellationToken)
    {
        if (file is null)
        {
            throw new ApiException("A PDF file is required.", StatusCodes.Status400BadRequest, "MISSING_FILE");
        }

        var fileName = (file.FileName ?? string.Empty).Trim();
        if (!fileName.EndsWith(".pdf", StringComparison.OrdinalIgnoreCase))
        {
            throw new ApiException(
                "Only PDF files (.pdf) are supported for resume analysis.",
                StatusCodes.Status400BadRequest,
                "INVALID_FILE_TYPE");
        }

        if (file.Length == 0)
        {
            throw new ApiException("Uploaded PDF file is empty.", StatusCodes.Status400BadRequest, "EMPTY_FILE");
        }

        if (file.Length > PdfResumeProcessor.MaxPdfBytes)
        {
            throw new ApiException("PDF file exceeds the 5 MB size limit.", StatusCodes.Status400BadRequest, "FILE_TOO_LARGE");
        }

        // Read at most MaxPdfBytes + 1 bytes to guard against spoofed Content-Length headers
        using var ms = new MemoryStream((int)Math.Min(file.Length, PdfResumeProcessor.MaxPdfBytes));
        await using var stream = file.OpenReadStream();
        var buffer = new byte[16 * 1024];
        var totalRead = 0;
        int read;
        while ((read = await stream.ReadAsync(buffer, cancellationToken)) > 0)
        {
            totalRead += read;
            if (totalRead > PdfResumeProcessor.MaxPdfBytes)
            {
                throw new ApiException("PDF file exceeds the 5 MB size limit.", StatusCodes.Status400BadRequest, "FILE_TOO_LARGE");
            }
            ms.Write(buffer, 0, read);
        }

        var fileBytes = ms.ToArray();
        if (fileBytes.Length == 0)
        {
            throw new ApiException("Uploaded PDF file is empty.", StatusCodes.Status400BadRequest, "EMPTY_FILE");
        }

        if (fileBytes.Length < PdfMagicSignature.Length ||
            !fileBytes.AsSpan(0, PdfMagicSignature.Length).SequenceEqual(PdfMagicSignature))
        {
            throw new ApiException(
                "Invalid PDF file: file content must begin with a valid PDF header (%PDF-).",
                StatusCodes.Status400BadRequest,
                "INVALID_PDF_HEADER");
        }

        return (fileName, fileBytes);
    }
}
