using LivestockLink.Core.DTOs;
using LivestockLink.Core.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using System.Security.Claims;

namespace LivestockLink.Web.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize(Roles = "Admin")]
public class AdminController : ControllerBase
{
    private readonly IAdminService _adminService;
    private readonly ICommissionService _commissionService;

    public AdminController(IAdminService adminService, ICommissionService commissionService)
    {
        _adminService = adminService;
        _commissionService = commissionService;
    }

    // Helper: extracts actor ID and email from JWT claims.
    // These values come from the signed token — not from the request body.
    private (Guid actorId, string actorEmail) GetActorIdentity()
    {
        var idClaim = User.FindFirstValue(ClaimTypes.NameIdentifier) ?? string.Empty;
        var email   = User.FindFirstValue(ClaimTypes.Email) ?? string.Empty;
        _ = Guid.TryParse(idClaim, out var actorId);
        return (actorId, email);
    }

    [HttpGet("metrics")]
    public async Task<ActionResult<AdminDashboardMetricsDto>> GetMetrics()
    {
        var metrics = await _adminService.GetDashboardMetricsAsync();
        return Ok(metrics);
    }

    [HttpGet("suppliers")]
    public async Task<ActionResult<IEnumerable<SupplierSummaryDto>>> GetSuppliers()
    {
        var suppliers = await _adminService.GetAllSuppliersAsync();
        return Ok(suppliers);
    }

    [HttpGet("restaurants")]
    public async Task<ActionResult<IEnumerable<RestaurantSummaryDto>>> GetRestaurants()
    {
        var restaurants = await _adminService.GetAllRestaurantsAsync();
        return Ok(restaurants);
    }

    [HttpPost("suppliers/{id:guid}/approval")]
    public async Task<ActionResult> SetSupplierApproval(Guid id, [FromBody] SupplierApprovalRequest request)
    {
        var (actorId, actorEmail) = GetActorIdentity();
        var result = await _adminService.SetSupplierApprovalAsync(id, request.IsApproved, actorId, actorEmail);
        if (!result) return NotFound("Supplier not found.");
        return Ok(new { supplierId = id, isApproved = request.IsApproved });
    }

    [HttpPost("users/{id:guid}/status")]
    public async Task<ActionResult> SetUserStatus(Guid id, [FromBody] UserStatusUpdateRequest request)
    {
        var (actorId, actorEmail) = GetActorIdentity();
        var result = await _adminService.SetUserActiveStatusAsync(id, request.IsActive, actorId, actorEmail);
        if (!result) return NotFound("User not found.");
        return Ok(new { userId = id, isActive = request.IsActive });
    }

    [HttpGet("commissions")]
    public async Task<ActionResult<IEnumerable<CommissionRecordDto>>> GetCommissions()
    {
        var commissions = await _commissionService.GetAllCommissionsAsync();
        return Ok(commissions);
    }

    [HttpGet("commission-rate")]
    public async Task<ActionResult> GetCommissionRate()
    {
        var rate = await _commissionService.GetCurrentCommissionRateAsync();
        return Ok(new { commissionPercentage = rate });
    }

    [HttpPut("commission-rate")]
    public async Task<ActionResult> UpdateCommissionRate([FromBody] UpdateCommissionRateRequest request)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        var (actorId, actorEmail) = GetActorIdentity();
        var newRate = await _commissionService.SetCurrentCommissionRateAsync(request.CommissionPercentage, actorId, actorEmail);
        return Ok(new { commissionPercentage = newRate, message = "Commission rate successfully updated." });
    }
}
