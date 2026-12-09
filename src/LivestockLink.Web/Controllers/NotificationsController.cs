using System.Security.Claims;
using LivestockLink.Core.DTOs;
using LivestockLink.Core.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace LivestockLink.Web.Controllers;

/// <summary>
/// Per-user persistent notifications API.
/// Users may read, filter, and mark notifications as read; deletion is strictly
/// reserved for the 30-day automated system retention policy.
/// </summary>
[ApiController]
[Route("api/[controller]")]
[Authorize]
public class NotificationsController : ControllerBase
{
    private readonly INotificationService _notificationService;

    public NotificationsController(INotificationService notificationService)
    {
        _notificationService = notificationService;
    }

    private Guid GetUserId()
    {
        var claim = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!Guid.TryParse(claim, out var userId))
        {
            throw new UnauthorizedAccessException("User identity could not be determined.");
        }
        return userId;
    }

    [HttpGet]
    public async Task<ActionResult<NotificationFeedResponse>> GetNotifications(
        [FromQuery] string? status = null,
        [FromQuery] string? category = null)
    {
        var feed = await _notificationService.GetUserNotificationsAsync(GetUserId(), status, category);
        return Ok(feed);
    }

    [HttpPatch("{id:guid}/read")]
    public async Task<ActionResult> MarkAsRead(Guid id)
    {
        var updated = await _notificationService.MarkAsReadAsync(GetUserId(), id);
        if (!updated) return NotFound("Notification not found.");
        return Ok(new { id, isRead = true });
    }

    [HttpPatch("read-all")]
    public async Task<ActionResult> MarkAllAsRead()
    {
        var count = await _notificationService.MarkAllAsReadAsync(GetUserId());
        return Ok(new { markedRead = count });
    }
}
