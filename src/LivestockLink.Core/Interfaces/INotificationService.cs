using LivestockLink.Core.DTOs;
using LivestockLink.Core.Enums;

namespace LivestockLink.Core.Interfaces;

public interface INotificationService
{
    /// <summary>
    /// Stages a notification in the shared DbContext change tracker (committed with the caller's SaveChangesAsync).
    /// </summary>
    Task StageAsync(Guid userId, UserRole role, string title, string message, string category, string? relatedEntityId = null, string? targetView = null);

    /// <summary>
    /// Stages marking unread notifications for a user & entity as read (committed with the caller's SaveChangesAsync).
    /// </summary>
    Task StageMarkEntityReadAsync(Guid userId, string relatedEntityId);

    /// <summary>
    /// Stages marking unread notifications for all users in a role (e.g. Admins) for an entity as read.
    /// </summary>
    Task StageMarkRoleEntityReadAsync(UserRole role, string relatedEntityId);

    /// <summary>
    /// Returns notifications for the authenticated user within the 30-day retention window,
    /// optionally filtered by status ("unread", "read", "all") and category ("Order", "Dispute", "System").
    /// </summary>
    Task<NotificationFeedResponse> GetUserNotificationsAsync(Guid userId, string? status = null, string? category = null);

    /// <summary>
    /// Marks a single notification owned by the user as read.
    /// </summary>
    Task<bool> MarkAsReadAsync(Guid userId, Guid notificationId);

    /// <summary>
    /// Marks all unread notifications owned by the user as read.
    /// </summary>
    Task<int> MarkAllAsReadAsync(Guid userId);

    /// <summary>
    /// System-only retention cleanup: permanently deletes notifications older than 30 days.
    /// </summary>
    Task<int> PurgeExpiredNotificationsAsync(CancellationToken cancellationToken = default);
}
