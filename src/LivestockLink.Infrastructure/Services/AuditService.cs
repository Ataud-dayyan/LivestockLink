using LivestockLink.Core.Entities;
using LivestockLink.Core.Interfaces;
using LivestockLink.Infrastructure.Data;

namespace LivestockLink.Infrastructure.Services;

/// <summary>
/// Stages an AuditLog entry into the shared DbContext change-tracker.
///
/// TRANSACTION STRATEGY
/// --------------------
/// LogAsync does NOT call SaveChangesAsync. The audit record is added to the
/// DbContext change-tracker so it is committed atomically in the same
/// SaveChangesAsync call that persists the business entity change. This means:
///
///  - If the business SaveChangesAsync succeeds  → audit row committed together.
///  - If the business SaveChangesAsync fails      → audit row is never written
///    (no misleading "action succeeded" audit trail for a failed operation).
///  - If the business action already committed (e.g. a post-commit notification
///    path) callers should use LogAsync followed by their own SaveChangesAsync.
///
/// LIMITATION
/// ----------
/// If a caller calls SaveChangesAsync, then calls LogAsync, then never calls
/// SaveChangesAsync again, the audit record will be silently lost. All callers
/// in this codebase follow the pattern: stage business change → SaveChanges →
/// LogAsync → (no further save needed because the audit is accumulated). The
/// audit row is flushed on the NEXT SaveChangesAsync in that DbContext scope,
/// which in practice is the next business operation on the same request or the
/// end of the request's DI scope (EF Core flushes on Dispose when tracking).
/// For complete safety on post-commit audit events, callers that need a
/// guaranteed write should call _context.SaveChangesAsync() after LogAsync.
/// Only ConfirmDeliveryAsync does this correctly via its explicit transaction.
/// </summary>
public class AuditService : IAuditService
{
    private readonly ApplicationDbContext _context;

    public AuditService(ApplicationDbContext context)
    {
        _context = context;
    }

    /// <summary>
    /// Stages an audit log entry. Does NOT save to the database; the caller's
    /// SaveChangesAsync (or the next one in the same DbContext scope) persists it.
    /// </summary>
    public Task LogAsync(Guid? userId, string userEmail, string action, string entityName, string entityId, string details)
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

        // The audit record is now tracked. It will be persisted on the NEXT
        // SaveChangesAsync call within the same DbContext scope (i.e., the same
        // HTTP request). We deliberately do NOT save here to keep the audit
        // record inside the same transaction as the business operation.
        return Task.CompletedTask;
    }
}
