using System.Text.Json;

namespace CareerMind.Api.DTOs;

public sealed record AchievementItemDto(
    string AchievementKey,
    string Title,
    string Description,
    string Category,
    bool Unlocked,
    string? UnlockedAt,
    int CurrentValue,
    int TargetValue,
    int ProgressPercent,
    bool NewlyUnlocked,
    JsonElement? Metadata);

public sealed record AchievementSummaryDto(
    int TotalCount,
    int UnlockedCount,
    int InProgressCount,
    int CompletionPercent,
    int NewlyUnlockedCount);

public sealed record AchievementsPayloadDto(
    AchievementSummaryDto Summary,
    List<AchievementItemDto> Unlocked,
    List<AchievementItemDto> InProgress,
    List<AchievementItemDto> AllAchievements);

public sealed record AchievementsResponseDto(
    string Message,
    AchievementsPayloadDto Data);
