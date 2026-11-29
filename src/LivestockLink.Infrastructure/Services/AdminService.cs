using LivestockLink.Core.DTOs;
using LivestockLink.Core.Entities;
using LivestockLink.Core.Enums;
using LivestockLink.Core.Interfaces;
using LivestockLink.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;

namespace LivestockLink.Infrastructure.Services;

public class AdminService : IAdminService
{
    private readonly ApplicationDbContext _context;
    private readonly ICommissionService _commissionService;
    private readonly IAuditService? _auditService;

    public AdminService(ApplicationDbContext context, ICommissionService commissionService, IAuditService? auditService = null)
    {
        _context = context;
        _commissionService = commissionService;
        _auditService = auditService;
    }

    public async Task<AdminDashboardMetricsDto> GetDashboardMetricsAsync()
    {
        var currentRate = await _commissionService.GetCurrentCommissionRateAsync();

        var totalVolume = await _context.Orders
            .Where(o => o.Status == OrderStatus.Completed)
            .SumAsync(o => (decimal?)o.TotalAmount) ?? 0m;

        var totalCommission = await _context.CommissionRecords
            .SumAsync(c => (decimal?)c.CommissionAmount) ?? 0m;

        var totalOrders = await _context.Orders.CountAsync();
        var completedOrders = await _context.Orders.CountAsync(o => o.Status == OrderStatus.Completed);
        var pendingOrders = await _context.Orders.CountAsync(o => o.Status == OrderStatus.Submitted);
        var dispatchedOrders = await _context.Orders.CountAsync(o => o.Status == OrderStatus.Dispatched);
        var disputedOrders = await _context.Orders.CountAsync(o => o.Status == OrderStatus.Disputed);
        var cancelledOrders = await _context.Orders.CountAsync(o => o.Status == OrderStatus.Cancelled || o.Status == OrderStatus.Rejected);

        var suppliersCount = await _context.SupplierProfiles.CountAsync();
        var restaurantsCount = await _context.RestaurantProfiles.CountAsync();
        var activeProducts = await _context.Products.CountAsync(p => p.IsActive);

        return new AdminDashboardMetricsDto
        {
            TotalTransactionVolume = totalVolume,
            TotalCommissionRevenue = totalCommission,
            CurrentCommissionRate = currentRate,
            TotalOrdersCount = totalOrders,
            CompletedOrdersCount = completedOrders,
            PendingOrdersCount = pendingOrders,
            DispatchedOrdersCount = dispatchedOrders,
            DisputedOrdersCount = disputedOrders,
            CancelledOrdersCount = cancelledOrders,
            TotalSuppliersCount = suppliersCount,
            TotalRestaurantsCount = restaurantsCount,
            ActiveProductsCount = activeProducts
        };
    }

    public async Task<IEnumerable<SupplierSummaryDto>> GetAllSuppliersAsync()
    {
        var suppliers = await _context.SupplierProfiles
            .Include(s => s.User)
            .AsNoTracking()
            .Select(s => new
            {
                Profile = s,
                User = s.User,
                ProductCount = s.Products.Count,
                CompletedOrders = _context.Orders
                    .Where(o => o.Product.SupplierProfileId == s.Id && o.Status == OrderStatus.Completed)
                    .Select(o => new
                    {
                        o.TotalAmount,
                        Commission = o.CommissionRecord != null ? o.CommissionRecord.CommissionAmount : 0m
                    })
                    .ToList()
            })
            .ToListAsync();

        return suppliers.Select(item =>
        {
            var s = item.Profile;
            var grossSales = item.CompletedOrders.Sum(o => o.TotalAmount);
            var commissionDeducted = item.CompletedOrders.Sum(o => o.Commission);
            var netEarnings = grossSales - commissionDeducted;

            return new SupplierSummaryDto
            {
                Id = s.Id,
                UserId = s.UserId,
                BusinessName = s.BusinessName,
                ContactPerson = item.User.FullName,
                Email = item.User.Email,
                Phone = item.User.PhoneNumber,
                Location = s.FarmLocation,
                State = s.State,
                DeliveryCoverage = s.DeliveryCoverage,
                IsApproved = s.IsApproved,
                IsActive = item.User.IsActive,
                ProductCount = item.ProductCount,
                TotalOrdersFulfilled = item.CompletedOrders.Count,
                TotalGrossSales = grossSales,
                TotalCommissionDeducted = commissionDeducted,
                TotalNetEarnings = netEarnings,
                CreatedAt = s.CreatedAt
            };
        });
    }

    public async Task<IEnumerable<RestaurantSummaryDto>> GetAllRestaurantsAsync()
    {
        var restaurants = await _context.RestaurantProfiles
            .Include(r => r.User)
            .AsNoTracking()
            .Select(r => new
            {
                Profile = r,
                User = r.User,
                TotalOrdersPlaced = r.Orders.Count,
                TotalSpend = r.Orders.Where(o => o.Status == OrderStatus.Completed).Sum(o => (decimal?)o.TotalAmount) ?? 0m
            })
            .ToListAsync();

        return restaurants.Select(item => new RestaurantSummaryDto
        {
            Id = item.Profile.Id,
            UserId = item.Profile.UserId,
            RestaurantName = item.Profile.RestaurantName,
            ContactPerson = item.Profile.ContactPerson,
            Email = item.User.Email,
            Phone = item.User.PhoneNumber,
            City = item.Profile.City,
            State = item.Profile.State,
            Address = item.Profile.BusinessAddress,
            IsActive = item.User.IsActive,
            TotalOrdersPlaced = item.TotalOrdersPlaced,
            TotalSpend = item.TotalSpend,
            CreatedAt = item.Profile.CreatedAt
        });
    }

    public async Task<bool> SetSupplierApprovalAsync(Guid supplierProfileId, bool isApproved, Guid actorId, string actorEmail)
    {
        var supplier = await _context.SupplierProfiles.FindAsync(supplierProfileId);
        if (supplier == null) return false;

        supplier.IsApproved = isApproved;

        // Stage audit BEFORE SaveChanges — committed atomically in the same transaction.
        // actorId/actorEmail come from JWT claims in the controller (not client-supplied).
        if (_auditService != null)
        {
            await _auditService.LogAsync(
                actorId,
                actorEmail,
                isApproved ? "ApproveSupplier" : "SuspendSupplier",
                "SupplierProfile",
                supplierProfileId.ToString(),
                $"Supplier {supplier.BusinessName} approval set to {isApproved} by admin {actorEmail}");
        }

        await _context.SaveChangesAsync();

        return true;
    }

    public async Task<bool> SetUserActiveStatusAsync(Guid userId, bool isActive, Guid actorId, string actorEmail)
    {
        var user = await _context.Users.FindAsync(userId);
        if (user == null) return false;

        user.IsActive = isActive;

        // Stage audit BEFORE SaveChanges — committed atomically in the same transaction.
        // actorId/actorEmail come from JWT claims in the controller (not client-supplied).
        if (_auditService != null)
        {
            await _auditService.LogAsync(
                actorId,
                actorEmail,
                isActive ? "ActivateUser" : "DeactivateUser",
                "User",
                userId.ToString(),
                $"User {user.Email} active status set to {isActive} by admin {actorEmail}");
        }

        await _context.SaveChangesAsync();

        return true;
    }
}
