using LivestockLink.Core.Entities;
using LivestockLink.Core.Interfaces;
using LivestockLink.Infrastructure.Data;

namespace LivestockLink.Infrastructure.Services;

public class AuditService : IAuditService
{
    private readonly ApplicationDbContext _context;

    public AuditService(ApplicationDbContext context)
    {
        _context = context;
    }

    public async Task LogAsync(Guid? userId, string userEmail, string action, string entityName, string entityId, string details)
    {
        var log = new AuditLog
        {
            UserId = userId,
            UserEmail = userEmail ?? string.Empty,
            Action = action,
            EntityName = entityName,
            EntityId = entityId,
            Details = details,
            Timestamp = DateTime.UtcNow
        };

        _context.AuditLogs.Add(log);
        await _context.SaveChangesAsync();
    }
}
