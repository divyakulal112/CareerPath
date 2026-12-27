using CareerMind.Api.DTOs;
using CareerMind.Api.Interfaces;

namespace CareerMind.Api.Services;

public sealed class CareerService(IHostEnvironment environment) : ICareerService
{
    public CareerOverviewResponseDto GetCareerOverview() => new(
        Message: $"CareerMind API is connected ({environment.EnvironmentName.ToLowerInvariant()} mode).",
        Features:
        [
            "Student Profile Management",
            "Skills Inventory & Proficiency Tracking",
            "Career Goals & Milestone Roadmap"
        ]);
}
