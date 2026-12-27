using CareerMind.Api.DTOs;
using CareerMind.Api.Models;

namespace CareerMind.Api.Interfaces;

public interface INotificationRepository
{
    Task<(int TotalCount, int UnreadCount)> GetCountsByProfileIdAsync(Guid profileId, CancellationToken cancellationToken = default);
    Task<List<StudentNotification>> GetByProfileIdAsync(
        Guid profileId,
        bool unreadOnly,
        string? notificationType,
        int limit,
        CancellationToken cancellationToken = default);
    Task<StudentNotification?> GetOwnedByIdAsync(Guid notificationId, Guid profileId, bool trackChanges = false, CancellationToken cancellationToken = default);
    Task<StudentNotification?> TryCreateAsync(StudentNotification notification, CancellationToken cancellationToken = default);
    Task<StudentNotification> SaveAsync(StudentNotification notification, CancellationToken cancellationToken = default);
    Task<int> MarkAllReadAsync(Guid profileId, DateTime readAtUtc, CancellationToken cancellationToken = default);
    Task DeleteAsync(StudentNotification notification, CancellationToken cancellationToken = default);
}

public interface INotificationService
{
    Task<NotificationListDataDto> ListMyNotificationsAsync(
        bool unreadOnly = false,
        string? notificationType = null,
        int limit = 50,
        CancellationToken cancellationToken = default);
    Task<NotificationDataDto> MarkNotificationReadAsync(Guid notificationId, CancellationToken cancellationToken = default);
    Task<(int UpdatedCount, int UnreadCount)> MarkAllNotificationsReadAsync(CancellationToken cancellationToken = default);
    Task<string> DeleteNotificationAsync(Guid notificationId, CancellationToken cancellationToken = default);
    Task<NotificationDataDto?> CreateNotificationSafeAsync(
        Guid profileId,
        string notificationType,
        string title,
        string message,
        string? actionUrl = null,
        string? dedupeKey = null,
        CancellationToken cancellationToken = default);
}
