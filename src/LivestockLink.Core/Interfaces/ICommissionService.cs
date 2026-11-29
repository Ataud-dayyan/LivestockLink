using LivestockLink.Core.DTOs;
using LivestockLink.Core.Entities;

namespace LivestockLink.Core.Interfaces;

public interface ICommissionService
{
    Task<CommissionRecord> CalculateAndRecordCommissionAsync(Guid orderId);
    Task<CommissionRecordDto?> GetCommissionByOrderIdAsync(Guid orderId);
    Task<IEnumerable<CommissionRecordDto>> GetAllCommissionsAsync();
    Task<decimal> GetCurrentCommissionRateAsync();

    /// <param name="actorId">Authenticated admin's user ID (from JWT claims — not client-supplied).</param>
    /// <param name="actorEmail">Authenticated admin's email (from JWT claims — not client-supplied).</param>
    Task<decimal> SetCurrentCommissionRateAsync(decimal newPercentage, Guid actorId, string actorEmail);
}
