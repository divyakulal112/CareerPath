using CareerMind.Api.DTOs;
using CareerMind.Api.Interfaces;
using CareerMind.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CareerMind.Api.Controllers;

[ApiController]
[Route("api/achievements")]
[Authorize(Policy = AuthPolicies.Student)]
public sealed class AchievementsController(IAchievementService achievementService) : ControllerBase
{
    [HttpGet("me")]
    [ProducesResponseType(typeof(AchievementsResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<AchievementsResponseDto>> ListMyAchievements(CancellationToken cancellationToken)
    {
        var payload = await achievementService.GetMyAchievementsAsync(cancellationToken);
        return Ok(new AchievementsResponseDto("Achievements fetched successfully", payload));
    }
}
