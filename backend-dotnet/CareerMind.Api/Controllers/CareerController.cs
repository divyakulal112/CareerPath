using CareerMind.Api.DTOs;
using CareerMind.Api.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CareerMind.Api.Controllers;

[ApiController]
[Route("api")]
[AllowAnonymous]
public sealed class CareerController(ICareerService careerService) : ControllerBase
{
    [HttpGet("career")]
    [ProducesResponseType(typeof(CareerOverviewResponseDto), StatusCodes.Status200OK)]
    public ActionResult<CareerOverviewResponseDto> GetCareerData()
    {
        return Ok(careerService.GetCareerOverview());
    }
}
