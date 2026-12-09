using LivestockLink.Core.DTOs;
using LivestockLink.Core.Entities;
using LivestockLink.Core.Enums;
using LivestockLink.Core.Interfaces;
using LivestockLink.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;

namespace LivestockLink.Infrastructure.Services;

public class NotificationService : INotificationService
{
    public const int RetentionDays = 30;
    private readonly ApplicationDbContext _context;

    public NotificationService(ApplicationDbContext context)
    {
        _context = context;
    }

    public Task StageAsync(Guid userId, UserRole role, string title, string message, string category, string? relatedEntityId = null, string? targetView = null)
    {
        _context.Notifications.Add(new Notification
        {
            UserId = userId,
            Role = role,
            Title = title,
            Message = message,
            Category = category,
            RelatedEntityId = relatedEntityId,
            TargetView = targetView,
            IsRead = false,
            CreatedAt = DateTime.UtcNow
        });

        return Task.CompletedTask;
    }

    public async Task StageMarkEntityReadAsync(Guid userId, string relatedEntityId)
    {
        var unread = await _context.Notifications
            .Where(n => n.UserId == userId && n.RelatedEntityId == relatedEntityId && !n.IsRead)
            .ToListAsync();

        var now = DateTime.UtcNow;
        foreach (var n in unread)
        {
            n.IsRead = true;
            n.ReadAt = now;
        }
    }

    public async Task StageMarkRoleEntityReadAsync(UserRole role, string relatedEntityId)
    {
        var unread = await _context.Notifications
            .Where(n => n.Role == role && n.RelatedEntityId == relatedEntityId && !n.IsRead)
            .ToListAsync();

        var now = DateTime.UtcNow;
        foreach (var n in unread)
        {
            n.IsRead = true;
            n.ReadAt = now;
        }
    }

    public async Task<NotificationFeedResponse> GetUserNotificationsAsync(Guid userId, string? status = null, string? category = null)
    {
        var cutoff = DateTime.UtcNow.AddDays(-RetentionDays);

        var baseQuery = _context.Notifications
            .AsNoTracking()
            .Where(n => n.UserId == userId && n.CreatedAt >= cutoff);

        var unreadCount = await baseQuery.CountAsync(n => !n.IsRead);

        var query = baseQuery;
        if (string.Equals(status, "unread", StringComparison.OrdinalIgnoreCase))
        {
            query = query.Where(n => !n.IsRead);
        }
        else if (string.Equals(status, "read", StringComparison.OrdinalIgnoreCase))
        {
            query = query.Where(n => n.IsRead);
        }

        if (!string.IsNullOrWhiteSpace(category) && !string.Equals(category, "all", StringComparison.OrdinalIgnoreCase))
        {
            var normalizedCat = category.Trim();
            query = query.Where(n => n.Category == normalizedCat);
        }

        var items = await query
            .OrderByDescending(n => n.CreatedAt)
            .Take(100)
            .Select(n => new NotificationDto
            {
                Id = n.Id,
                UserId = n.UserId,
                Role = n.Role,
                Title = n.Title,
                Message = n.Message,
                Category = n.Category,
                RelatedEntityId = n.RelatedEntityId,
                TargetView = n.TargetView,
                IsRead = n.IsRead,
                ReadAt = n.ReadAt,
                CreatedAt = n.CreatedAt,
                ExpiresAt = n.CreatedAt.AddDays(RetentionDays)
            })
            .ToListAsync();

        return new NotificationFeedResponse
        {
            UnreadCount = unreadCount,
            RetentionDays = RetentionDays,
            Items = items
        };
    }

    public async Task<bool> MarkAsReadAsync(Guid userId, Guid notificationId)
    {
        var notification = await _context.Notifications
            .FirstOrDefaultAsync(n => n.Id == notificationId && n.UserId == userId);

        if (notification == null) return false;

        if (!notification.IsRead)
        {
            notification.IsRead = true;
            notification.ReadAt = DateTime.UtcNow;
            await _context.SaveChangesAsync();
        }

        return true;
    }

    public async Task<int> MarkAllAsReadAsync(Guid userId)
    {
        var unread = await _context.Notifications
            .Where(n => n.UserId == userId && !n.IsRead)
            .ToListAsync();

        if (unread.Count == 0) return 0;

        var now = DateTime.UtcNow;
        foreach (var n in unread)
        {
            n.IsRead = true;
            n.ReadAt = now;
        }

        await _context.SaveChangesAsync();
        return unread.Count;
    }

    public async Task<int> PurgeExpiredNotificationsAsync(CancellationToken cancellationToken = default)
    {
        var cutoff = DateTime.UtcNow.AddDays(-RetentionDays);

        if (_context.Database.IsRelational())
        {
            return await _context.Notifications
                .Where(n => n.CreatedAt < cutoff)
                .ExecuteDeleteAsync(cancellationToken);
        }

        var expired = await _context.Notifications
            .Where(n => n.CreatedAt < cutoff)
            .ToListAsync(cancellationToken);

        if (expired.Count == 0) return 0;

        _context.Notifications.RemoveRange(expired);
        await _context.SaveChangesAsync(cancellationToken);
        return expired.Count;
    }
}
