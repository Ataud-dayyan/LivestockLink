namespace LivestockLink.Core.Interfaces;

public interface IAuditService
{
    Task LogAsync(Guid? userId, string userEmail, string action, string entityName, string entityId, string details);
}
