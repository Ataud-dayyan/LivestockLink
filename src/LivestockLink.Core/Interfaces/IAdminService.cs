using LivestockLink.Core.DTOs;

namespace LivestockLink.Core.Interfaces;

public interface IAdminService
{
    Task<AdminDashboardMetricsDto> GetDashboardMetricsAsync();
    Task<IEnumerable<SupplierSummaryDto>> GetAllSuppliersAsync();
    Task<IEnumerable<RestaurantSummaryDto>> GetAllRestaurantsAsync();

    /// <param name="actorId">Authenticated admin's user ID (from JWT claims — not client-supplied).</param>
    /// <param name="actorEmail">Authenticated admin's email (from JWT claims — not client-supplied).</param>
    Task<bool> SetSupplierApprovalAsync(Guid supplierProfileId, bool isApproved, Guid actorId, string actorEmail);

    /// <param name="actorId">Authenticated admin's user ID (from JWT claims — not client-supplied).</param>
    /// <param name="actorEmail">Authenticated admin's email (from JWT claims — not client-supplied).</param>
    Task<bool> SetUserActiveStatusAsync(Guid userId, bool isActive, Guid actorId, string actorEmail);
}
