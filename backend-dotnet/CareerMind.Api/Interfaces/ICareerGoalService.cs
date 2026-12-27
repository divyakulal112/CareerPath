using CareerMind.Api.DTOs;

namespace CareerMind.Api.Interfaces;

public interface ICareerGoalService
{
    Task<List<CareerGoalDataDto>> ListMyGoalsAsync(CancellationToken cancellationToken = default);
    Task<CareerGoalDataDto> CreateMyGoalAsync(CareerGoalCreateDto payload, CancellationToken cancellationToken = default);
    Task<CareerGoalDataDto> UpdateMyGoalAsync(Guid goalId, CareerGoalUpdateDto payload, CancellationToken cancellationToken = default);
    Task<string> DeleteMyGoalAsync(Guid goalId, CancellationToken cancellationToken = default);

    Task<List<RoadmapTaskDataDto>> ListMyRoadmapTasksAsync(Guid? goalId = null, CancellationToken cancellationToken = default);
    Task<RoadmapTaskDataDto> CreateMyRoadmapTaskAsync(RoadmapTaskCreateDto payload, CancellationToken cancellationToken = default);
    Task<RoadmapTaskDataDto> UpdateMyRoadmapTaskAsync(Guid taskId, RoadmapTaskUpdateDto payload, CancellationToken cancellationToken = default);
    Task<string> DeleteMyRoadmapTaskAsync(Guid taskId, CancellationToken cancellationToken = default);
}
