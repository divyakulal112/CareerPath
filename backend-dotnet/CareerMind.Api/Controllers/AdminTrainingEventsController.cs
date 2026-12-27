using System.Text;
using System.Text.Json;
using CareerMind.Api.DTOs;
using CareerMind.Api.Interfaces;
using CareerMind.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CareerMind.Api.Controllers;

[ApiController]
[Route("api/admin/training-events")]
[Authorize(Policy = AuthPolicies.Admin)]
public sealed class AdminTrainingEventsController(ITrainingEventService trainingService) : ControllerBase
{
    [HttpGet("dashboard")]
    [ProducesResponseType(typeof(TrainingDashboardResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<TrainingDashboardResponseDto>> GetTrainingDashboard(
        CancellationToken cancellationToken)
    {
        var data = await trainingService.GetAdminDashboardAsync(cancellationToken);
        return Ok(new TrainingDashboardResponseDto("Training dashboard summary fetched successfully", data));
    }

    [HttpGet]
    [ProducesResponseType(typeof(TrainingEventListResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<TrainingEventListResponseDto>> GetEvents(
        [FromQuery(Name = "status")] string? status = null,
        [FromQuery(Name = "category")] string? category = null,
        CancellationToken cancellationToken = default)
    {
        var data = await trainingService.ListAdminEventsAsync(status, category, cancellationToken);
        return Ok(new TrainingEventListResponseDto("Training events fetched successfully", data));
    }

    [HttpPost]
    [ProducesResponseType(typeof(TrainingEventSingleResponseDto), StatusCodes.Status201Created)]
    public async Task<ActionResult<TrainingEventSingleResponseDto>> AddEvent(
        [FromBody] TrainingEventCreateDto payload,
        CancellationToken cancellationToken)
    {
        var data = await trainingService.CreateAdminEventAsync(payload, cancellationToken);
        return StatusCode(
            StatusCodes.Status201Created,
            new TrainingEventSingleResponseDto("Training event created successfully", data));
    }

    [HttpPatch("{eventId:guid}")]
    [ProducesResponseType(typeof(TrainingEventSingleResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<TrainingEventSingleResponseDto>> EditEvent(
        Guid eventId,
        [FromBody] JsonElement payload,
        CancellationToken cancellationToken)
    {
        var data = await trainingService.UpdateAdminEventAsync(eventId, payload, cancellationToken);
        return Ok(new TrainingEventSingleResponseDto("Training event updated successfully", data));
    }

    [HttpPatch("{eventId:guid}/status")]
    [ProducesResponseType(typeof(TrainingEventSingleResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<TrainingEventSingleResponseDto>> ChangeEventStatus(
        Guid eventId,
        [FromBody] TrainingEventStatusUpdateDto payload,
        CancellationToken cancellationToken)
    {
        var data = await trainingService.UpdateAdminEventStatusAsync(eventId, payload, cancellationToken);
        return Ok(new TrainingEventSingleResponseDto("Training event status updated successfully", data));
    }

    [HttpGet("{eventId:guid}/registrations")]
    [ProducesResponseType(typeof(AdminRegistrationListResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<AdminRegistrationListResponseDto>> GetEventRegistrations(
        Guid eventId,
        [FromQuery(Name = "search")] string? search = null,
        [FromQuery(Name = "registration_status")] string? registrationStatus = null,
        [FromQuery(Name = "attendance_status")] string? attendanceStatus = null,
        CancellationToken cancellationToken = default)
    {
        var data = await trainingService.ListEventRegistrationsAsync(
            eventId,
            search,
            registrationStatus,
            attendanceStatus,
            cancellationToken);
        return Ok(new AdminRegistrationListResponseDto("Event registrations fetched successfully", data));
    }

    [HttpPatch("registrations/{registrationId:guid}/decision")]
    [ProducesResponseType(typeof(AdminRegistrationSingleResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<AdminRegistrationSingleResponseDto>> UpdateRegistrationDecision(
        Guid registrationId,
        [FromBody] RegistrationDecisionUpdateDto payload,
        CancellationToken cancellationToken)
    {
        var data = await trainingService.DecideRegistrationAsync(registrationId, payload, cancellationToken);
        return Ok(new AdminRegistrationSingleResponseDto("Registration decision recorded successfully", data));
    }

    [HttpPatch("registrations/{registrationId:guid}/attendance")]
    [ProducesResponseType(typeof(AdminRegistrationSingleResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<AdminRegistrationSingleResponseDto>> UpdateRegistrationAttendance(
        Guid registrationId,
        [FromBody] AttendanceMarkUpdateDto payload,
        CancellationToken cancellationToken)
    {
        var data = await trainingService.MarkAttendanceAsync(registrationId, payload, cancellationToken);
        return Ok(new AdminRegistrationSingleResponseDto("Attendance recorded successfully", data));
    }

    [HttpGet("reports/summary")]
    [ProducesResponseType(typeof(TrainingEventReportResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<TrainingEventReportResponseDto>> GetTrainingReportsSummary(
        CancellationToken cancellationToken)
    {
        var data = await trainingService.ListReportsSummaryAsync(cancellationToken);
        return Ok(new TrainingEventReportResponseDto("Training attendance report fetched successfully", data));
    }

    [HttpGet("reports/export")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    public async Task<IActionResult> ExportTrainingReportCsv(
        [FromQuery(Name = "event_id")] Guid? eventId = null,
        CancellationToken cancellationToken = default)
    {
        var (csvContent, fileName) = await trainingService.ExportAttendanceCsvAsync(eventId, cancellationToken);
        Response.Headers.CacheControl = "private, no-store";
        Response.Headers.ContentDisposition = $"attachment; filename=\"{fileName}\"";
        return Content(csvContent, "text/csv; charset=utf-8", Encoding.UTF8);
    }
}
