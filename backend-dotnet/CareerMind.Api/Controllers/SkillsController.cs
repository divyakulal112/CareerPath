using CareerMind.Api.DTOs;
using CareerMind.Api.Interfaces;
using CareerMind.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CareerMind.Api.Controllers;

[ApiController]
[Route("api/skills")]
[Authorize(Policy = AuthPolicies.Student)]
public sealed class SkillsController(ISkillService skillService) : ControllerBase
{
    [HttpGet("me")]
    [ProducesResponseType(typeof(SkillListResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<SkillListResponseDto>> ReadMySkills(CancellationToken cancellationToken)
    {
        var skills = await skillService.ListMySkillsAsync(requestedProfileId: null, cancellationToken);
        return Ok(new SkillListResponseDto("Skills retrieved successfully!", skills));
    }

    [HttpGet("{profileId:guid}")]
    [ProducesResponseType(typeof(SkillListResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<SkillListResponseDto>> ReadSkillsByProfileId(
        Guid profileId,
        CancellationToken cancellationToken)
    {
        var skills = await skillService.ListMySkillsAsync(profileId, cancellationToken);
        return Ok(new SkillListResponseDto("Skills retrieved successfully!", skills));
    }

    [HttpPost]
    [ProducesResponseType(typeof(SkillSingleResponseDto), StatusCodes.Status201Created)]
    public async Task<ActionResult<SkillSingleResponseDto>> CreateMySkill(
        [FromBody] SkillCreateDto payload,
        CancellationToken cancellationToken)
    {
        var created = await skillService.CreateMySkillAsync(payload, cancellationToken);
        return StatusCode(
            StatusCodes.Status201Created,
            new SkillSingleResponseDto("Skill added successfully!", created));
    }

    [HttpPatch("{skillId:guid}")]
    [ProducesResponseType(typeof(SkillSingleResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<SkillSingleResponseDto>> UpdateMySkill(
        Guid skillId,
        [FromBody] SkillUpdateDto payload,
        CancellationToken cancellationToken)
    {
        var updated = await skillService.UpdateMySkillAsync(skillId, payload, cancellationToken);
        return Ok(new SkillSingleResponseDto("Skill updated successfully!", updated));
    }

    [HttpDelete("{skillId:guid}")]
    [ProducesResponseType(typeof(DeleteResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<DeleteResponseDto>> DeleteMySkill(
        Guid skillId,
        CancellationToken cancellationToken)
    {
        var deletedId = await skillService.DeleteMySkillAsync(skillId, cancellationToken);
        return Ok(new DeleteResponseDto("Skill deleted successfully!", deletedId));
    }
}
