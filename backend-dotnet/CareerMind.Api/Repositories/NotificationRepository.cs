using CareerMind.Api.Data;
using CareerMind.Api.Interfaces;
using CareerMind.Api.Models;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace CareerMind.Api.Repositories;

public sealed class NotificationRepository(CareerMindDbContext db) : INotificationRepository
{
    public async Task<(int TotalCount, int UnreadCount)> GetCountsByProfileIdAsync(
        Guid profileId,
        CancellationToken cancellationToken = default)
    {
        var flags = await db.StudentNotifications
            .AsNoTracking()
            .Where(n => n.ProfileId == profileId)
            .Select(n => n.IsRead)
            .ToListAsync(cancellationToken);

        return (flags.Count, flags.Count(isRead => !isRead));
    }

    public async Task<List<StudentNotification>> GetByProfileIdAsync(
        Guid profileId,
        bool unreadOnly,
        string? notificationType,
        int limit,
        CancellationToken cancellationToken = default)
    {
        var query = db.StudentNotifications
            .AsNoTracking()
            .Where(n => n.ProfileId == profileId);

        if (unreadOnly)
        {
            query = query.Where(n => !n.IsRead);
        }

        if (!string.IsNullOrWhiteSpace(notificationType))
        {
            query = query.Where(n => n.NotificationType == notificationType);
        }

        return await query
            .OrderByDescending(n => n.CreatedAt)
            .Take(limit)
            .ToListAsync(cancellationToken);
    }

    public async Task<StudentNotification?> GetOwnedByIdAsync(
        Guid notificationId,
        Guid profileId,
        bool trackChanges = false,
        CancellationToken cancellationToken = default)
    {
        IQueryable<StudentNotification> query = db.StudentNotifications;
        if (!trackChanges)
        {
            query = query.AsNoTracking();
        }

        return await query.FirstOrDefaultAsync(
            n => n.Id == notificationId && n.ProfileId == profileId,
            cancellationToken);
    }

    public async Task<StudentNotification?> TryCreateAsync(
        StudentNotification notification,
        CancellationToken cancellationToken = default)
    {
        if (!string.IsNullOrWhiteSpace(notification.DedupeKey))
        {
            var exists = await db.StudentNotifications
                .AsNoTracking()
                .AnyAsync(
                    n => n.ProfileId == notification.ProfileId && n.DedupeKey == notification.DedupeKey,
                    cancellationToken);
            if (exists)
            {
                return null;
            }
        }

        try
        {
            await db.StudentNotifications.AddAsync(notification, cancellationToken);
            await db.SaveChangesAsync(cancellationToken);
            return notification;
        }
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
        {
            db.Entry(notification).State = EntityState.Detached;
            return null;
        }
    }

    public async Task<StudentNotification> SaveAsync(
        StudentNotification notification,
        CancellationToken cancellationToken = default)
    {
        await db.SaveChangesAsync(cancellationToken);
        return notification;
    }

    public async Task<int> MarkAllReadAsync(
        Guid profileId,
        DateTime readAtUtc,
        CancellationToken cancellationToken = default)
    {
        var unread = await db.StudentNotifications
            .Where(n => n.ProfileId == profileId && !n.IsRead)
            .ToListAsync(cancellationToken);

        if (unread.Count == 0)
        {
            return 0;
        }

        foreach (var item in unread)
        {
            item.IsRead = true;
            item.ReadAt = readAtUtc;
        }

        await db.SaveChangesAsync(cancellationToken);
        return unread.Count;
    }

    public async Task DeleteAsync(
        StudentNotification notification,
        CancellationToken cancellationToken = default)
    {
        db.StudentNotifications.Remove(notification);
        await db.SaveChangesAsync(cancellationToken);
    }
}
