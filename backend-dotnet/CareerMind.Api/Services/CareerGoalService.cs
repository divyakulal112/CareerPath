using CareerMind.Api.DTOs;
using CareerMind.Api.Interfaces;
using CareerMind.Api.Middleware;
using CareerMind.Api.Models;
using CareerMind.Api.Validators;

namespace CareerMind.Api.Services;

public sealed class CareerGoalService(
    ICareerGoalRepository goalRepository,
    IProfileRepository profileRepository,
    ICurrentUserService currentUser) : ICareerGoalService
{
    public async Task<List<CareerGoalDataDto>> ListMyGoalsAsync(CancellationToken cancellationToken = default)
    {
        var userId = RequireUserId();
        var ownedProfileId = await profileRepository.GetProfileIdByUserIdAsync(userId, cancellationToken);
        if (!ownedProfileId.HasValue)
        {
            return [];
        }

        var goals = await goalRepository.GetGoalsByProfileIdAsync(ownedProfileId.Value, cancellationToken);
        return goals.Select(ToGoalDto).ToList();
    }

    public async Task<CareerGoalDataDto> CreateMyGoalAsync(
        CareerGoalCreateDto payload,
        CancellationToken cancellationToken = default)
    {
        var userId = RequireUserId();
        var targetRole = StudentInputValidator.CleanRequiredText(payload.TargetRole, "target_role", 2, 120);
        var industry = StudentInputValidator.CleanRequiredText(payload.Industry, "industry", 1, 120);
        var description = StudentInputValidator.CleanRequiredText(payload.Description, "description", 1, 300);
        var targetDate = StudentInputValidator.ParseRequiredIsoDate(payload.TargetDate, "target_date");
        var priority = StudentInputValidator.ValidateAllowedValue(payload.Priority, StudentInputValidator.GoalPriorities, "priority");
        var status = StudentInputValidator.ValidateAllowedValue(payload.Status, StudentInputValidator.GoalAndTaskStatuses, "status");

        var ownedProfileId = await profileRepository.GetProfileIdByUserIdAsync(userId, cancellationToken);
        if (!ownedProfileId.HasValue)
        {
            throw new ApiException(
                "Please create your Student Profile first before adding career goals.",
                StatusCodes.Status400BadRequest,
                "PROFILE_REQUIRED");
        }

        var duplicate = await goalRepository.ExistsDuplicateTargetRoleAsync(
            ownedProfileId.Value,
            targetRole,
            excludeGoalId: null,
            cancellationToken);

        if (duplicate)
        {
            throw new ApiException(
                "You already have a career goal for this target role.",
                StatusCodes.Status409Conflict,
                "DUPLICATE_GOAL");
        }

        var entity = new CareerGoal
        {
            ProfileId = ownedProfileId.Value,
            TargetRole = targetRole,
            Industry = industry,
            Description = description,
            TargetDate = targetDate,
            Priority = priority,
            Status = status,
            CreatedAt = DateTime.UtcNow
        };

        var created = await goalRepository.CreateGoalAsync(entity, cancellationToken);
        return ToGoalDto(created);
    }

    public async Task<CareerGoalDataDto> UpdateMyGoalAsync(
        Guid goalId,
        CareerGoalUpdateDto payload,
        CancellationToken cancellationToken = default)
    {
        var userId = RequireUserId();
        if (payload.TargetRole is null &&
            payload.Industry is null &&
            payload.Description is null &&
            payload.TargetDate is null &&
            payload.Priority is null &&
            payload.Status is null)
        {
            throw new ApiException(
                "No fields provided for update.",
                StatusCodes.Status400BadRequest,
                "NO_UPDATE_FIELDS");
        }

        var existing = await GetOwnedGoalOrThrowAsync(userId, goalId, trackChanges: true, cancellationToken);
        var ownedProfileId = existing.ProfileId!.Value;

        if (payload.TargetRole is not null)
        {
            var cleanedRole = StudentInputValidator.CleanRequiredText(payload.TargetRole, "target_role", 2, 120);
            var duplicate = await goalRepository.ExistsDuplicateTargetRoleAsync(
                ownedProfileId,
                cleanedRole,
                excludeGoalId: goalId,
                cancellationToken);

            if (duplicate)
            {
                throw new ApiException(
                    "Another career goal with this target role already exists.",
                    StatusCodes.Status409Conflict,
                    "DUPLICATE_GOAL");
            }

            existing.TargetRole = cleanedRole;
        }

        if (payload.Industry is not null)
        {
            existing.Industry = StudentInputValidator.CleanRequiredText(payload.Industry, "industry", 1, 120);
        }

        if (payload.Description is not null)
        {
            existing.Description = StudentInputValidator.CleanRequiredText(payload.Description, "description", 1, 300);
        }

        if (payload.TargetDate is not null)
        {
            existing.TargetDate = StudentInputValidator.ParseRequiredIsoDate(payload.TargetDate, "target_date");
        }

        if (payload.Priority is not null)
        {
            existing.Priority = StudentInputValidator.ValidateAllowedValue(payload.Priority, StudentInputValidator.GoalPriorities, "priority");
        }

        if (payload.Status is not null)
        {
            existing.Status = StudentInputValidator.ValidateAllowedValue(payload.Status, StudentInputValidator.GoalAndTaskStatuses, "status");
        }

        var saved = await goalRepository.SaveGoalAsync(existing, cancellationToken);
        return ToGoalDto(saved);
    }

    public async Task<string> DeleteMyGoalAsync(Guid goalId, CancellationToken cancellationToken = default)
    {
        var userId = RequireUserId();
        var existing = await GetOwnedGoalOrThrowAsync(userId, goalId, trackChanges: true, cancellationToken);
        await goalRepository.DeleteGoalWithTasksAsync(existing, cancellationToken);
        return existing.Id.ToString();
    }

    public async Task<List<RoadmapTaskDataDto>> ListMyRoadmapTasksAsync(
        Guid? goalId = null,
        CancellationToken cancellationToken = default)
    {
        var userId = RequireUserId();
        if (goalId.HasValue)
        {
            await GetOwnedGoalOrThrowAsync(userId, goalId.Value, trackChanges: false, cancellationToken);
            var filtered = await goalRepository.GetTasksByGoalIdAsync(goalId.Value, cancellationToken);
            return filtered.Select(ToTaskDto).ToList();
        }

        var ownedProfileId = await profileRepository.GetProfileIdByUserIdAsync(userId, cancellationToken);
        if (!ownedProfileId.HasValue)
        {
            return [];
        }

        var tasks = await goalRepository.GetTasksByProfileIdAsync(ownedProfileId.Value, cancellationToken);
        return tasks.Select(ToTaskDto).ToList();
    }

    public async Task<RoadmapTaskDataDto> CreateMyRoadmapTaskAsync(
        RoadmapTaskCreateDto payload,
        CancellationToken cancellationToken = default)
    {
        var userId = RequireUserId();
        if (payload.GoalId == Guid.Empty)
        {
            throw StudentInputValidator.ValidationError("goal_id is required.");
        }

        var title = StudentInputValidator.CleanRequiredText(payload.Title, "title", 2, 180);
        var description = StudentInputValidator.CleanOptionalText(payload.Description, "description", 300);
        var category = StudentInputValidator.ValidateAllowedValue(payload.Category, StudentInputValidator.TaskCategories, "category");
        var duration = StudentInputValidator.CleanRequiredText(payload.Duration, "duration", 1, 80);
        var status = StudentInputValidator.ValidateAllowedValue(payload.Status, StudentInputValidator.GoalAndTaskStatuses, "status");

        await GetOwnedGoalOrThrowAsync(userId, payload.GoalId, trackChanges: false, cancellationToken);

        var entity = new RoadmapTask
        {
            GoalId = payload.GoalId,
            Title = title,
            Description = description,
            Category = category,
            Duration = duration,
            Status = status,
            CreatedAt = DateTime.UtcNow
        };

        var created = await goalRepository.CreateTaskAsync(entity, cancellationToken);
        return ToTaskDto(created);
    }

    public async Task<RoadmapTaskDataDto> UpdateMyRoadmapTaskAsync(
        Guid taskId,
        RoadmapTaskUpdateDto payload,
        CancellationToken cancellationToken = default)
    {
        var userId = RequireUserId();
        if (payload.Title is null &&
            payload.Description is null &&
            payload.Category is null &&
            payload.Duration is null &&
            payload.Status is null)
        {
            throw new ApiException(
                "No fields provided for update.",
                StatusCodes.Status400BadRequest,
                "NO_UPDATE_FIELDS");
        }

        var existing = await GetOwnedTaskOrThrowAsync(userId, taskId, trackChanges: true, cancellationToken);

        if (payload.Title is not null)
        {
            existing.Title = StudentInputValidator.CleanRequiredText(payload.Title, "title", 2, 180);
        }

        if (payload.Description is not null)
        {
            existing.Description = StudentInputValidator.CleanOptionalText(payload.Description, "description", 300);
        }

        if (payload.Category is not null)
        {
            existing.Category = StudentInputValidator.ValidateAllowedValue(payload.Category, StudentInputValidator.TaskCategories, "category");
        }

        if (payload.Duration is not null)
        {
            existing.Duration = StudentInputValidator.CleanRequiredText(payload.Duration, "duration", 1, 80);
        }

        if (payload.Status is not null)
        {
            existing.Status = StudentInputValidator.ValidateAllowedValue(payload.Status, StudentInputValidator.GoalAndTaskStatuses, "status");
        }

        var saved = await goalRepository.SaveTaskAsync(existing, cancellationToken);
        return ToTaskDto(saved);
    }

    public async Task<string> DeleteMyRoadmapTaskAsync(Guid taskId, CancellationToken cancellationToken = default)
    {
        var userId = RequireUserId();
        var existing = await GetOwnedTaskOrThrowAsync(userId, taskId, trackChanges: true, cancellationToken);
        await goalRepository.DeleteTaskAsync(existing, cancellationToken);
        return existing.Id.ToString();
    }

    private Guid RequireUserId() =>
        currentUser.UserId ?? throw new ApiException(
            "Authentication required. Missing or invalid Bearer access token.",
            StatusCodes.Status401Unauthorized,
            "UNAUTHORIZED");

    private async Task<CareerGoal> GetOwnedGoalOrThrowAsync(
        Guid userId,
        Guid goalId,
        bool trackChanges,
        CancellationToken cancellationToken)
    {
        var ownedProfileId = await profileRepository.GetProfileIdByUserIdAsync(userId, cancellationToken);
        if (!ownedProfileId.HasValue)
        {
            throw new ApiException(
                "You are not authorized to access this career goal.",
                StatusCodes.Status403Forbidden,
                "FORBIDDEN");
        }

        var goal = await goalRepository.GetGoalByIdAsync(goalId, trackChanges, cancellationToken);
        if (goal is null)
        {
            throw new ApiException(
                "Career goal not found.",
                StatusCodes.Status404NotFound,
                "GOAL_NOT_FOUND");
        }

        if (goal.ProfileId != ownedProfileId.Value)
        {
            throw new ApiException(
                "You are not authorized to access this career goal.",
                StatusCodes.Status403Forbidden,
                "FORBIDDEN");
        }

        return goal;
    }

    private async Task<RoadmapTask> GetOwnedTaskOrThrowAsync(
        Guid userId,
        Guid taskId,
        bool trackChanges,
        CancellationToken cancellationToken)
    {
        var task = await goalRepository.GetTaskByIdWithGoalAsync(taskId, trackChanges, cancellationToken);
        if (task is null)
        {
            throw new ApiException(
                "Roadmap task not found.",
                StatusCodes.Status404NotFound,
                "TASK_NOT_FOUND");
        }

        var ownedProfileId = await profileRepository.GetProfileIdByUserIdAsync(userId, cancellationToken);
        if (!ownedProfileId.HasValue || task.Goal is null || task.Goal.ProfileId != ownedProfileId.Value)
        {
            throw new ApiException(
                "You are not authorized to access this career goal.",
                StatusCodes.Status403Forbidden,
                "FORBIDDEN");
        }

        return task;
    }

    private static CareerGoalDataDto ToGoalDto(CareerGoal entity) => new(
        Id: entity.Id.ToString(),
        ProfileId: entity.ProfileId?.ToString() ?? string.Empty,
        TargetRole: entity.TargetRole,
        Industry: entity.Industry,
        Description: entity.Description,
        TargetDate: entity.TargetDate?.ToString("yyyy-MM-dd"),
        Priority: entity.Priority ?? "Medium",
        Status: entity.Status ?? "Not Started",
        CreatedAt: entity.CreatedAt?.ToUniversalTime().ToString("O"));

    private static RoadmapTaskDataDto ToTaskDto(RoadmapTask entity) => new(
        Id: entity.Id.ToString(),
        GoalId: entity.GoalId?.ToString() ?? string.Empty,
        Title: entity.Title,
        Description: entity.Description,
        Category: entity.Category,
        Duration: entity.Duration,
        Status: entity.Status ?? "Not Started",
        CreatedAt: entity.CreatedAt?.ToUniversalTime().ToString("O"));
}
