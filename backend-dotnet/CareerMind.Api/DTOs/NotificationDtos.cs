namespace CareerMind.Api.DTOs;

public sealed record NotificationDataDto(
    string Id,
    string ProfileId,
    string NotificationType,
    string Title,
    string Message,
    string? ActionUrl,
    string? DedupeKey,
    bool IsRead,
    string? ReadAt,
    string? CreatedAt);

public sealed record NotificationListDataDto(
    List<NotificationDataDto> Notifications,
    int UnreadCount,
    int TotalCount);

public sealed record NotificationListResponseDto(
    string Message,
    NotificationListDataDto Data);

public sealed record NotificationSingleResponseDto(
    string Message,
    NotificationDataDto Data);

public sealed record NotificationReadAllResponseDto(
    string Message,
    int UpdatedCount,
    int UnreadCount);
