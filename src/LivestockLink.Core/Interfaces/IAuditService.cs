namespace LivestockLink.Core.Interfaces;

public interface IAuditService
{
    /// <summary>
    /// Stages an audit log entry in the shared DbContext. Does NOT call
    /// SaveChangesAsync; the entry is committed atomically with the next
    /// business SaveChangesAsync in the same DbContext scope.
    /// </summary>
    Task LogAsync(Guid? userId, string userEmail, string action, string entityName, string entityId, string details);
}
