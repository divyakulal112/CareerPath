using System.Text;
using CareerMind.Api.DTOs;
using CareerMind.Api.Interfaces;
using CareerMind.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CareerMind.Api.Controllers;

/// <summary>
/// Authenticated student Mock Interview endpoints (7 FastAPI-compatible routes including NDJSON streaming).
/// </summary>
[ApiController]
[Route("api/interviews/sessions")]
[Authorize(Policy = AuthPolicies.Student)]
public sealed class InterviewsController(IInterviewService interviewService) : ControllerBase
{
    [HttpPost]
    [ProducesResponseType(typeof(InterviewSessionDetailResponseDto), StatusCodes.Status201Created)]
    public async Task<ActionResult<InterviewSessionDetailResponseDto>> CreateSession(
        [FromBody] InterviewSessionCreateDto payload,
        CancellationToken cancellationToken)
    {
        var detail = await interviewService.StartSessionAsync(payload, cancellationToken);
        return StatusCode(
            StatusCodes.Status201Created,
            new InterviewSessionDetailResponseDto("Mock interview session started", detail));
    }

    [HttpPost("stream")]
    public async Task CreateSessionStream(
        [FromBody] InterviewSessionCreateDto payload,
        CancellationToken cancellationToken)
    {
        Response.StatusCode = StatusCodes.Status200OK;
        Response.ContentType = "application/x-ndjson";
        Response.Headers.CacheControl = "no-cache";
        Response.Headers["X-Accel-Buffering"] = "no";

        await foreach (var ndjsonLine in interviewService.StreamSessionStartAsync(payload, cancellationToken))
        {
            if (cancellationToken.IsCancellationRequested)
            {
                break;
            }

            await Response.WriteAsync(ndjsonLine, Encoding.UTF8, cancellationToken);
            await Response.Body.FlushAsync(cancellationToken);
        }
    }

    [HttpGet("me")]
    [ProducesResponseType(typeof(InterviewSessionListResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<InterviewSessionListResponseDto>> GetMySessions(CancellationToken cancellationToken)
    {
        var sessions = await interviewService.GetMySessionsAsync(cancellationToken);
        return Ok(new InterviewSessionListResponseDto("Interview sessions fetched successfully", sessions));
    }

    [HttpGet("{sessionId:guid}")]
    [ProducesResponseType(typeof(InterviewSessionDetailResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<InterviewSessionDetailResponseDto>> GetSessionDetails(
        Guid sessionId,
        CancellationToken cancellationToken)
    {
        var detail = await interviewService.GetMySessionDetailAsync(sessionId, cancellationToken);
        return Ok(new InterviewSessionDetailResponseDto("Interview session details fetched successfully", detail));
    }

    [HttpPost("{sessionId:guid}/answers")]
    [ProducesResponseType(typeof(InterviewAnswerResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<InterviewAnswerResponseDto>> PostAnswer(
        Guid sessionId,
        [FromBody] InterviewAnswerSubmitDto payload,
        CancellationToken cancellationToken)
    {
        var (savedAnswer, nextQuestion, readyToComplete) =
            await interviewService.SubmitAnswerAsync(sessionId, payload, cancellationToken);

        return Ok(new InterviewAnswerResponseDto(
            "Answer submitted successfully",
            savedAnswer,
            nextQuestion,
            readyToComplete));
    }

    [HttpPatch("{sessionId:guid}/complete")]
    [ProducesResponseType(typeof(InterviewSessionDetailResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<InterviewSessionDetailResponseDto>> CompleteSession(
        Guid sessionId,
        CancellationToken cancellationToken)
    {
        var completed = await interviewService.CompleteSessionAsync(sessionId, cancellationToken);
        return Ok(new InterviewSessionDetailResponseDto("Interview session completed", completed));
    }

    [HttpDelete("{sessionId:guid}")]
    [ProducesResponseType(typeof(InterviewSessionDeleteResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<InterviewSessionDeleteResponseDto>> DeleteSession(
        Guid sessionId,
        CancellationToken cancellationToken)
    {
        var deletedId = await interviewService.DeleteSessionAsync(sessionId, cancellationToken);
        return Ok(new InterviewSessionDeleteResponseDto("Interview session deleted successfully", deletedId));
    }
}
