using LivestockLink.Core.Enums;

namespace LivestockLink.Core.Entities;

/// <summary>
/// Persistent per-user notification saved for 30 days.
/// Users can mark notifications as read, but cannot delete them;
/// expiration and deletion are handled exclusively by the system after 30 days.
/// </summary>
public class Notification
{
    public Guid Id { get; set; } = Guid.NewGuid();

    public Guid UserId { get; set; }
    public ApplicationUser User { get; set; } = null!;

    public UserRole Role { get; set; }

    public string Title { get; set; } = string.Empty;
    public string Message { get; set; } = string.Empty;

    /// <summary>
    /// Category for filtering: "Order", "Dispute", "System".
    /// </summary>
    public string Category { get; set; } = "Order";

    public string? RelatedEntityId { get; set; }
    public string? TargetView { get; set; }

    public bool IsRead { get; set; } = false;
    public DateTime? ReadAt { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}
