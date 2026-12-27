using CareerMind.Api.DTOs;
using CareerMind.Api.Interfaces;
using CareerMind.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CareerMind.Api.Controllers;

[ApiController]
[Authorize(Policy = AuthPolicies.Student)]
public sealed class CareerGoalsController(ICareerGoalService goalService) : ControllerBase
{
    [HttpGet("/api/goals/me")]
    [ProducesResponseType(typeof(CareerGoalListResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<CareerGoalListResponseDto>> ReadMyGoals(CancellationToken cancellationToken)
    {
        var goals = await goalService.ListMyGoalsAsync(cancellationToken);
        return Ok(new CareerGoalListResponseDto("Career goals retrieved successfully!", goals));
    }

    [HttpPost("/api/goals")]
    [ProducesResponseType(typeof(CareerGoalSingleResponseDto), StatusCodes.Status201Created)]
    public async Task<ActionResult<CareerGoalSingleResponseDto>> CreateMyGoal(
        [FromBody] CareerGoalCreateDto payload,
        CancellationToken cancellationToken)
    {
        var created = await goalService.CreateMyGoalAsync(payload, cancellationToken);
        return StatusCode(
            StatusCodes.Status201Created,
            new CareerGoalSingleResponseDto("Career goal created successfully!", created));
    }

    [HttpPatch("/api/goals/{goalId:guid}")]
    [ProducesResponseType(typeof(CareerGoalSingleResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<CareerGoalSingleResponseDto>> UpdateMyGoal(
        Guid goalId,
        [FromBody] CareerGoalUpdateDto payload,
        CancellationToken cancellationToken)
    {
        var updated = await goalService.UpdateMyGoalAsync(goalId, payload, cancellationToken);
        return Ok(new CareerGoalSingleResponseDto("Career goal updated successfully!", updated));
    }

    [HttpDelete("/api/goals/{goalId:guid}")]
    [ProducesResponseType(typeof(DeleteResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<DeleteResponseDto>> DeleteMyGoal(
        Guid goalId,
        CancellationToken cancellationToken)
    {
        var deletedId = await goalService.DeleteMyGoalAsync(goalId, cancellationToken);
        return Ok(new DeleteResponseDto("Career goal deleted successfully!", deletedId));
    }

    [HttpGet("/api/roadmap-tasks/me")]
    [ProducesResponseType(typeof(RoadmapTaskListResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<RoadmapTaskListResponseDto>> ReadMyRoadmapTasks(
        [FromQuery(Name = "goal_id")] Guid? goalId,
        CancellationToken cancellationToken)
    {
        var tasks = await goalService.ListMyRoadmapTasksAsync(goalId, cancellationToken);
        return Ok(new RoadmapTaskListResponseDto("Roadmap tasks retrieved successfully!", tasks));
    }

    [HttpPost("/api/roadmap-tasks")]
    [ProducesResponseType(typeof(RoadmapTaskSingleResponseDto), StatusCodes.Status201Created)]
    public async Task<ActionResult<RoadmapTaskSingleResponseDto>> CreateMyRoadmapTask(
        [FromBody] RoadmapTaskCreateDto payload,
        CancellationToken cancellationToken)
    {
        var created = await goalService.CreateMyRoadmapTaskAsync(payload, cancellationToken);
        return StatusCode(
            StatusCodes.Status201Created,
            new RoadmapTaskSingleResponseDto("Roadmap task created successfully!", created));
    }

    [HttpPatch("/api/roadmap-tasks/{taskId:guid}")]
    [ProducesResponseType(typeof(RoadmapTaskSingleResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<RoadmapTaskSingleResponseDto>> UpdateMyRoadmapTask(
        Guid taskId,
        [FromBody] RoadmapTaskUpdateDto payload,
        CancellationToken cancellationToken)
    {
        var updated = await goalService.UpdateMyRoadmapTaskAsync(taskId, payload, cancellationToken);
        return Ok(new RoadmapTaskSingleResponseDto("Roadmap task updated successfully!", updated));
    }

    [HttpDelete("/api/roadmap-tasks/{taskId:guid}")]
    [ProducesResponseType(typeof(DeleteResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<DeleteResponseDto>> DeleteMyRoadmapTask(
        Guid taskId,
        CancellationToken cancellationToken)
    {
        var deletedId = await goalService.DeleteMyRoadmapTaskAsync(taskId, cancellationToken);
        return Ok(new DeleteResponseDto("Roadmap task deleted successfully!", deletedId));
    }
}
