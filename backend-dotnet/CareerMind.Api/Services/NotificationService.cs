using CareerMind.Api.DTOs;
using CareerMind.Api.Interfaces;
using CareerMind.Api.Middleware;
using CareerMind.Api.Models;
using CareerMind.Api.Validators;

namespace CareerMind.Api.Services;

public sealed class NotificationService(
    INotificationRepository notificationRepository,
    IProfileRepository profileRepository,
    ICareerGoalRepository goalRepository,
    IApplicationRepository applicationRepository,
    ICurrentUserService currentUser,
    ILogger<NotificationService> logger) : INotificationService
{
    private static readonly HashSet<string> ValidNotificationTypes = new(StringComparer.Ordinal)
    {
        "achievement",
        "deadline",
        "interview",
        "application",
        "resume",
        "system"
    };

    private static readonly HashSet<string> ActiveDeadlineAppStatuses = new(StringComparer.Ordinal)
    {
        "Saved",
        "Applied",
        "Interview"
    };

    public async Task<NotificationListDataDto> ListMyNotificationsAsync(
        bool unreadOnly = false,
        string? notificationType = null,
        int limit = 50,
        CancellationToken cancellationToken = default)
    {
        var userId = RequireUserId();

        if (limit < 1 || limit > 100)
        {
            throw StudentInputValidator.ValidationError("limit must be between 1 and 100.");
        }

        string? validatedType = null;
        if (!string.IsNullOrWhiteSpace(notificationType))
        {
            validatedType = StudentInputValidator.ValidateAllowedValue(
                notificationType,
                ValidNotificationTypes,
                "notification_type");
        }

        var ownedProfileId = await profileRepository.GetProfileIdByUserIdAsync(userId, cancellationToken);
        if (!ownedProfileId.HasValue)
        {
            return new NotificationListDataDto([], 0, 0);
        }

        await SyncDeadlineNotificationsSafeAsync(ownedProfileId.Value, cancellationToken);

        var (totalCount, unreadCount) = await notificationRepository.GetCountsByProfileIdAsync(
            ownedProfileId.Value,
            cancellationToken);

        var items = await notificationRepository.GetByProfileIdAsync(
            ownedProfileId.Value,
            unreadOnly,
            validatedType,
            limit,
            cancellationToken);

        return new NotificationListDataDto(
            Notifications: items.Select(ToDto).ToList(),
            UnreadCount: unreadCount,
            TotalCount: totalCount);
    }

    public async Task<NotificationDataDto> MarkNotificationReadAsync(
        Guid notificationId,
        CancellationToken cancellationToken = default)
    {
        var userId = RequireUserId();
        var ownedProfileId = await profileRepository.GetProfileIdByUserIdAsync(userId, cancellationToken);
        if (!ownedProfileId.HasValue)
        {
            throw new ApiException("Notification not found.", StatusCodes.Status404NotFound, "NOTIFICATION_NOT_FOUND");
        }

        var existing = await notificationRepository.GetOwnedByIdAsync(
            notificationId,
            ownedProfileId.Value,
            trackChanges: true,
            cancellationToken);

        if (existing is null)
        {
            throw new ApiException("Notification not found.", StatusCodes.Status404NotFound, "NOTIFICATION_NOT_FOUND");
        }

        if (existing.IsRead)
        {
            return ToDto(existing);
        }

        existing.IsRead = true;
        existing.ReadAt = DateTime.UtcNow;

        var saved = await notificationRepository.SaveAsync(existing, cancellationToken);
        return ToDto(saved);
    }

    public async Task<(int UpdatedCount, int UnreadCount)> MarkAllNotificationsReadAsync(
        CancellationToken cancellationToken = default)
    {
        var userId = RequireUserId();
        var ownedProfileId = await profileRepository.GetProfileIdByUserIdAsync(userId, cancellationToken);
        if (!ownedProfileId.HasValue)
        {
            return (0, 0);
        }

        var updatedCount = await notificationRepository.MarkAllReadAsync(
            ownedProfileId.Value,
            DateTime.UtcNow,
            cancellationToken);

        return (updatedCount, 0);
    }

    public async Task<string> DeleteNotificationAsync(
        Guid notificationId,
        CancellationToken cancellationToken = default)
    {
        var userId = RequireUserId();
        var ownedProfileId = await profileRepository.GetProfileIdByUserIdAsync(userId, cancellationToken);
        if (!ownedProfileId.HasValue)
        {
            throw new ApiException("Notification not found.", StatusCodes.Status404NotFound, "NOTIFICATION_NOT_FOUND");
        }

        var existing = await notificationRepository.GetOwnedByIdAsync(
            notificationId,
            ownedProfileId.Value,
            trackChanges: true,
            cancellationToken);

        if (existing is null)
        {
            throw new ApiException("Notification not found.", StatusCodes.Status404NotFound, "NOTIFICATION_NOT_FOUND");
        }

        await notificationRepository.DeleteAsync(existing, cancellationToken);
        return existing.Id.ToString();
    }

    public async Task<NotificationDataDto?> CreateNotificationSafeAsync(
        Guid profileId,
        string notificationType,
        string title,
        string message,
        string? actionUrl = null,
        string? dedupeKey = null,
        CancellationToken cancellationToken = default)
    {
        try
        {
            var safeUrl = ValidateInternalActionUrl(actionUrl);
            var cleanTitle = Truncate((title ?? string.Empty).Trim(), 200);
            var cleanMessage = Truncate((message ?? string.Empty).Trim(), 1000);
            var cleanDedupe = Truncate((dedupeKey ?? string.Empty).Trim(), 160);
            if (profileId == Guid.Empty || string.IsNullOrEmpty(cleanTitle) || string.IsNullOrEmpty(cleanMessage))
            {
                return null;
            }

            var safeType = ValidNotificationTypes.Contains(notificationType) ? notificationType : "system";
            var created = await notificationRepository.TryCreateAsync(new StudentNotification
            {
                ProfileId = profileId,
                NotificationType = safeType,
                Title = cleanTitle,
                Message = cleanMessage,
                ActionUrl = safeUrl,
                DedupeKey = string.IsNullOrEmpty(cleanDedupe) ? null : cleanDedupe,
                IsRead = false,
                ReadAt = null,
                CreatedAt = DateTime.UtcNow
            }, cancellationToken);

            return created is not null ? ToDto(created) : null;
        }
        catch (Exception ex)
        {
            logger.LogWarning(
                "notification_create_skipped type={NotificationType} exc={ExceptionType}",
                notificationType,
                ex.GetType().Name);
            return null;
        }
    }

    public static string? ValidateInternalActionUrl(string? value)
    {
        if (value is null)
        {
            return null;
        }

        var cleaned = value.Trim();
        if (cleaned.Length == 0)
        {
            return null;
        }

        if (!cleaned.StartsWith('/') ||
            cleaned.Contains("//", StringComparison.Ordinal) ||
            cleaned.Length > 255 ||
            cleaned.IndexOfAny(['\r', '\n', '\t']) >= 0)
        {
            throw StudentInputValidator.ValidationError(
                "action_url must be a safe internal relative route starting with '/'.");
        }

        return cleaned;
    }

    private async Task SyncDeadlineNotificationsSafeAsync(Guid profileId, CancellationToken cancellationToken)
    {
        var today = DateOnly.FromDateTime(DateTime.UtcNow);

        // 1. Career goal target dates (-7..+7 days)
        try
        {
            var goals = await goalRepository.GetGoalsByProfileIdAsync(profileId, cancellationToken);
            foreach (var goal in goals)
            {
                if (string.Equals(goal.Status, "Completed", StringComparison.Ordinal) || !goal.TargetDate.HasValue)
                {
                    continue;
                }

                var targetDt = goal.TargetDate.Value;
                var daysLeft = targetDt.DayNumber - today.DayNumber;
                if (daysLeft < -7 || daysLeft > 7)
                {
                    continue;
                }

                var roleLabel = string.IsNullOrWhiteSpace(goal.TargetRole) ? "Career Goal" : goal.TargetRole.Trim();
                var iso = targetDt.ToString("yyyy-MM-dd");
                string title, msg;
                if (daysLeft < 0)
                {
                    title = $"Goal target date passed: {roleLabel}";
                    msg = $"Your target date ({iso}) for {roleLabel} passed {Math.Abs(daysLeft)} day(s) ago. Review your roadmap progress.";
                }
                else if (daysLeft == 0)
                {
                    title = $"Goal target date is today: {roleLabel}";
                    msg = $"Today ({iso}) is your target date for {roleLabel}.";
                }
                else
                {
                    title = $"Upcoming goal deadline: {roleLabel}";
                    msg = $"Your target date for {roleLabel} is in {daysLeft} day(s) ({iso}).";
                }

                var suffix = daysLeft < 0 ? "overdue" : "upcoming";
                var dedupe = $"deadline:goal:{goal.Id}:{iso}:{suffix}";
                await CreateNotificationSafeAsync(
                    profileId,
                    "deadline",
                    title,
                    msg,
                    "/learning-roadmap",
                    dedupe,
                    cancellationToken);
            }
        }
        catch (Exception ex)
        {
            logger.LogWarning("deadline_sync_goals_skipped exc={ExceptionType}", ex.GetType().Name);
        }

        // 2. Application deadlines (-3..+7 days for Saved/Applied/Interview)
        try
        {
            var apps = await applicationRepository.GetByProfileIdAsync(profileId, statusFilter: null, cancellationToken);
            foreach (var app in apps)
            {
                if (!ActiveDeadlineAppStatuses.Contains(app.Status) || !app.DeadlineDate.HasValue)
                {
                    continue;
                }

                var deadlineDt = app.DeadlineDate.Value;
                var daysLeft = deadlineDt.DayNumber - today.DayNumber;
                if (daysLeft < -3 || daysLeft > 7)
                {
                    continue;
                }

                var appTitle = string.IsNullOrWhiteSpace(app.Title) ? "Opportunity" : app.Title.Trim();
                var company = (app.Company ?? string.Empty).Trim();
                var label = string.IsNullOrEmpty(company) ? appTitle : $"{appTitle} ({company})";
                var iso = deadlineDt.ToString("yyyy-MM-dd");
                string title, msg;
                if (daysLeft < 0)
                {
                    title = $"Application deadline passed: {appTitle}";
                    msg = $"The deadline ({iso}) for {label} passed {Math.Abs(daysLeft)} day(s) ago.";
                }
                else if (daysLeft == 0)
                {
                    title = $"Application deadline is today: {appTitle}";
                    msg = $"The deadline for {label} is today ({iso}).";
                }
                else
                {
                    title = $"Upcoming application deadline: {appTitle}";
                    msg = $"The deadline for {label} is in {daysLeft} day(s) ({iso}).";
                }

                var suffix = daysLeft < 0 ? "overdue" : "upcoming";
                var dedupe = $"deadline:app:{app.Id}:{iso}:{suffix}";
                await CreateNotificationSafeAsync(
                    profileId,
                    "deadline",
                    title,
                    msg,
                    "/applications",
                    dedupe,
                    cancellationToken);
            }
        }
        catch (Exception ex)
        {
            logger.LogWarning("deadline_sync_apps_skipped exc={ExceptionType}", ex.GetType().Name);
        }
    }

    private Guid RequireUserId() =>
        currentUser.UserId ?? throw new ApiException(
            "Authentication required. Missing or invalid Bearer access token.",
            StatusCodes.Status401Unauthorized,
            "UNAUTHORIZED");

    private static string Truncate(string value, int maxLen) =>
        value.Length <= maxLen ? value : value[..maxLen];

    private static NotificationDataDto ToDto(StudentNotification entity) => new(
        Id: entity.Id.ToString(),
        ProfileId: entity.ProfileId.ToString(),
        NotificationType: ValidNotificationTypes.Contains(entity.NotificationType) ? entity.NotificationType : "system",
        Title: entity.Title,
        Message: entity.Message,
        ActionUrl: entity.ActionUrl,
        DedupeKey: entity.DedupeKey,
        IsRead: entity.IsRead,
        ReadAt: entity.ReadAt?.ToUniversalTime().ToString("O"),
        CreatedAt: entity.CreatedAt.ToUniversalTime().ToString("O"));
}
