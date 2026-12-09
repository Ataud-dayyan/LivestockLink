using LivestockLink.Core.Enums;

namespace LivestockLink.Core.DTOs;

public class NotificationDto
{
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public UserRole Role { get; set; }
    public string Title { get; set; } = string.Empty;
    public string Message { get; set; } = string.Empty;
    public string Category { get; set; } = string.Empty;
    public string? RelatedEntityId { get; set; }
    public string? TargetView { get; set; }
    public bool IsRead { get; set; }
    public DateTime? ReadAt { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime ExpiresAt { get; set; }
}

public class NotificationFeedResponse
{
    public int UnreadCount { get; set; }
    public int RetentionDays { get; set; } = 30;
    public IEnumerable<NotificationDto> Items { get; set; } = Enumerable.Empty<NotificationDto>();
}
