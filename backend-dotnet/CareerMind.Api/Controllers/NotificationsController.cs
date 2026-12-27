using CareerMind.Api.DTOs;
using CareerMind.Api.Interfaces;
using CareerMind.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CareerMind.Api.Controllers;

[ApiController]
[Route("api/notifications")]
[Authorize(Policy = AuthPolicies.Student)]
public sealed class NotificationsController(INotificationService notificationService) : ControllerBase
{
    [HttpGet("me")]
    [ProducesResponseType(typeof(NotificationListResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<NotificationListResponseDto>> GetMyNotifications(
        [FromQuery(Name = "unread_only")] bool unreadOnly = false,
        [FromQuery(Name = "notification_type")] string? notificationType = null,
        [FromQuery(Name = "limit")] int limit = 50,
        CancellationToken cancellationToken = default)
    {
        var data = await notificationService.ListMyNotificationsAsync(
            unreadOnly,
            notificationType,
            limit,
            cancellationToken);
        return Ok(new NotificationListResponseDto("Notifications fetched successfully", data));
    }

    [HttpPatch("read-all")]
    [ProducesResponseType(typeof(NotificationReadAllResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<NotificationReadAllResponseDto>> ReadAllNotifications(
        CancellationToken cancellationToken)
    {
        var (updatedCount, unreadCount) = await notificationService.MarkAllNotificationsReadAsync(cancellationToken);
        return Ok(new NotificationReadAllResponseDto(
            "All notifications marked as read",
            updatedCount,
            unreadCount));
    }

    [HttpPatch("{notificationId:guid}/read")]
    [ProducesResponseType(typeof(NotificationSingleResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<NotificationSingleResponseDto>> ReadSingleNotification(
        Guid notificationId,
        CancellationToken cancellationToken)
    {
        var updated = await notificationService.MarkNotificationReadAsync(notificationId, cancellationToken);
        return Ok(new NotificationSingleResponseDto("Notification marked as read", updated));
    }

    [HttpDelete("{notificationId:guid}")]
    [ProducesResponseType(typeof(DeleteResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<DeleteResponseDto>> RemoveNotification(
        Guid notificationId,
        CancellationToken cancellationToken)
    {
        var deletedId = await notificationService.DeleteNotificationAsync(notificationId, cancellationToken);
        return Ok(new DeleteResponseDto("Notification deleted successfully", deletedId));
    }
}
