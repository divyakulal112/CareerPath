namespace CareerMind.Api.DTOs;

public sealed class CareerGoalCreateDto
{
    public string TargetRole { get; set; } = string.Empty;
    public string Industry { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    public string TargetDate { get; set; } = string.Empty;
    public string Priority { get; set; } = "Medium";
    public string Status { get; set; } = "Not Started";
}

public sealed class CareerGoalUpdateDto
{
    public string? TargetRole { get; set; }
    public string? Industry { get; set; }
    public string? Description { get; set; }
    public string? TargetDate { get; set; }
    public string? Priority { get; set; }
    public string? Status { get; set; }
}

public sealed record CareerGoalDataDto(
    string Id,
    string ProfileId,
    string TargetRole,
    string? Industry,
    string? Description,
    string? TargetDate,
    string Priority,
    string Status,
    string? CreatedAt);

public sealed record CareerGoalListResponseDto(
    string Message,
    List<CareerGoalDataDto> Data);

public sealed record CareerGoalSingleResponseDto(
    string Message,
    CareerGoalDataDto Data);

public sealed class RoadmapTaskCreateDto
{
    public Guid GoalId { get; set; }
    public string Title { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string Category { get; set; } = string.Empty;
    public string Duration { get; set; } = string.Empty;
    public string Status { get; set; } = "Not Started";
}

public sealed class RoadmapTaskUpdateDto
{
    public string? Title { get; set; }
    public string? Description { get; set; }
    public string? Category { get; set; }
    public string? Duration { get; set; }
    public string? Status { get; set; }
}

public sealed record RoadmapTaskDataDto(
    string Id,
    string GoalId,
    string Title,
    string? Description,
    string? Category,
    string? Duration,
    string Status,
    string? CreatedAt);

public sealed record RoadmapTaskListResponseDto(
    string Message,
    List<RoadmapTaskDataDto> Data);

public sealed record RoadmapTaskSingleResponseDto(
    string Message,
    RoadmapTaskDataDto Data);
