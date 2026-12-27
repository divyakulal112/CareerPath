using CareerMind.Api.DTOs;
using CareerMind.Api.Interfaces;
using CareerMind.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CareerMind.Api.Controllers;

[ApiController]
[Route("api/profiles")]
[Authorize(Policy = AuthPolicies.Student)]
public sealed class ProfilesController(IProfileService profileService) : ControllerBase
{
    [HttpGet("me")]
    [ProducesResponseType(typeof(StudentProfileResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<StudentProfileResponseDto>> ReadMyProfile(CancellationToken cancellationToken)
    {
        var profile = await profileService.GetMyProfileAsync(cancellationToken);
        if (profile is null)
        {
            return Ok(new StudentProfileResponseDto("No profile created yet.", null));
        }

        return Ok(new StudentProfileResponseDto("Profile retrieved successfully!", profile));
    }

    [HttpPost]
    [ProducesResponseType(typeof(StudentProfileResponseDto), StatusCodes.Status201Created)]
    public async Task<ActionResult<StudentProfileResponseDto>> CreateMyProfile(
        [FromBody] StudentProfileCreateDto payload,
        CancellationToken cancellationToken)
    {
        var created = await profileService.CreateMyProfileAsync(payload, cancellationToken);
        return StatusCode(
            StatusCodes.Status201Created,
            new StudentProfileResponseDto("Student profile saved successfully!", created));
    }

    [HttpPatch("me")]
    [ProducesResponseType(typeof(StudentProfileResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<StudentProfileResponseDto>> UpdateMyProfile(
        [FromBody] StudentProfileUpdateDto payload,
        CancellationToken cancellationToken)
    {
        var updated = await profileService.UpdateMyProfileAsync(payload, profileId: null, cancellationToken);
        return Ok(new StudentProfileResponseDto("Profile updated successfully!", updated));
    }

    [HttpGet("{profileId:guid}")]
    [ProducesResponseType(typeof(StudentProfileResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<StudentProfileResponseDto>> ReadProfileById(
        Guid profileId,
        CancellationToken cancellationToken)
    {
        var profile = await profileService.GetProfileByIdAsync(profileId, cancellationToken);
        return Ok(new StudentProfileResponseDto("Profile retrieved successfully!", profile));
    }

    [HttpPatch("{profileId:guid}")]
    [ProducesResponseType(typeof(StudentProfileResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<StudentProfileResponseDto>> UpdateProfileById(
        Guid profileId,
        [FromBody] StudentProfileUpdateDto payload,
        CancellationToken cancellationToken)
    {
        var updated = await profileService.UpdateMyProfileAsync(payload, profileId, cancellationToken);
        return Ok(new StudentProfileResponseDto("Profile updated successfully!", updated));
    }

    [HttpDelete("{profileId:guid}")]
    [ProducesResponseType(typeof(DeleteResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<DeleteResponseDto>> DeleteProfileById(
        Guid profileId,
        CancellationToken cancellationToken)
    {
        var deletedId = await profileService.DeleteProfileByIdAsync(profileId, cancellationToken);
        return Ok(new DeleteResponseDto("Student profile deleted successfully!", deletedId));
    }
}
