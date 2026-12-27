using CareerMind.Api.DTOs;
using CareerMind.Api.Interfaces;
using CareerMind.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CareerMind.Api.Controllers;

[ApiController]
[Route("api/training-events")]
[Authorize(Policy = AuthPolicies.Student)]
public sealed class StudentTrainingEventsController(ITrainingEventService trainingService) : ControllerBase
{
    [HttpGet]
    [ProducesResponseType(typeof(StudentTrainingEventListResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<StudentTrainingEventListResponseDto>> GetPublishedEvents(
        CancellationToken cancellationToken)
    {
        var data = await trainingService.ListStudentPublishedEventsAsync(cancellationToken);
        return Ok(new StudentTrainingEventListResponseDto("Published training events fetched successfully", data));
    }

    [HttpGet("registrations/me")]
    [ProducesResponseType(typeof(StudentRegistrationListResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<StudentRegistrationListResponseDto>> GetMyRegistrations(
        CancellationToken cancellationToken)
    {
        var data = await trainingService.ListMyRegistrationsAsync(cancellationToken);
        return Ok(new StudentRegistrationListResponseDto("Training registrations fetched successfully", data));
    }

    [HttpGet("{eventId:guid}")]
    [ProducesResponseType(typeof(StudentTrainingEventSingleResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<StudentTrainingEventSingleResponseDto>> GetEventDetail(
        Guid eventId,
        CancellationToken cancellationToken)
    {
        var data = await trainingService.GetStudentEventDetailAsync(eventId, cancellationToken);
        return Ok(new StudentTrainingEventSingleResponseDto("Training event fetched successfully", data));
    }

    [HttpPost("{eventId:guid}/register")]
    [ProducesResponseType(typeof(StudentRegistrationSingleResponseDto), StatusCodes.Status201Created)]
    public async Task<ActionResult<StudentRegistrationSingleResponseDto>> RegisterEvent(
        Guid eventId,
        CancellationToken cancellationToken)
    {
        var data = await trainingService.RegisterForEventAsync(eventId, cancellationToken);
        return StatusCode(
            StatusCodes.Status201Created,
            new StudentRegistrationSingleResponseDto("Registered for training event successfully", data));
    }

    [HttpPatch("{eventId:guid}/cancel")]
    [ProducesResponseType(typeof(StudentRegistrationSingleResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<StudentRegistrationSingleResponseDto>> CancelRegistration(
        Guid eventId,
        CancellationToken cancellationToken)
    {
        var data = await trainingService.CancelMyRegistrationAsync(eventId, cancellationToken);
        return Ok(new StudentRegistrationSingleResponseDto("Training registration cancelled successfully", data));
    }
}
