using CareerMind.Api.Models;

namespace CareerMind.Api.Interfaces;

public interface ICareerGoalRepository
{
    Task<List<CareerGoal>> GetGoalsByProfileIdAsync(Guid profileId, CancellationToken cancellationToken = default);
    Task<CareerGoal?> GetGoalByIdAsync(Guid goalId, bool trackChanges = false, CancellationToken cancellationToken = default);
    Task<bool> ExistsDuplicateTargetRoleAsync(Guid profileId, string targetRole, Guid? excludeGoalId = null, CancellationToken cancellationToken = default);
    Task<CareerGoal> CreateGoalAsync(CareerGoal goal, CancellationToken cancellationToken = default);
    Task<CareerGoal> SaveGoalAsync(CareerGoal goal, CancellationToken cancellationToken = default);
    Task DeleteGoalWithTasksAsync(CareerGoal goal, CancellationToken cancellationToken = default);

    Task<List<RoadmapTask>> GetTasksByGoalIdAsync(Guid goalId, CancellationToken cancellationToken = default);
    Task<List<RoadmapTask>> GetTasksByProfileIdAsync(Guid profileId, CancellationToken cancellationToken = default);
    Task<RoadmapTask?> GetTaskByIdWithGoalAsync(Guid taskId, bool trackChanges = false, CancellationToken cancellationToken = default);
    Task<RoadmapTask> CreateTaskAsync(RoadmapTask task, CancellationToken cancellationToken = default);
    Task<RoadmapTask> SaveTaskAsync(RoadmapTask task, CancellationToken cancellationToken = default);
    Task DeleteTaskAsync(RoadmapTask task, CancellationToken cancellationToken = default);
}
