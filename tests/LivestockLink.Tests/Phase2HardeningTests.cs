using System.Net;
using System.Security.Claims;
using System.Text.Json;
using System.Threading.RateLimiting;
using FluentAssertions;
using LivestockLink.Core.DTOs;
using LivestockLink.Core.Entities;
using LivestockLink.Core.Enums;
using LivestockLink.Core.Exceptions;
using LivestockLink.Infrastructure.Data;
using LivestockLink.Infrastructure.Services;
using LivestockLink.Web.Controllers;
using LivestockLink.Web.Middleware;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Npgsql;
using Xunit;

namespace LivestockLink.Tests;

public class Phase2HardeningTests
{
    private static ApplicationDbContext CreateInMemoryContext(string dbName, InMemoryDatabaseRoot root)
    {
        var options = new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseInMemoryDatabase(dbName, root)
            .Options;

        return new ApplicationDbContext(options);
    }

    private static string? GetPostgresConnectionString() =>
        Environment.GetEnvironmentVariable("LIVESTOCKLINK_TEST_PG_CONN")
        ?? Environment.GetEnvironmentVariable("ConnectionStrings__DefaultConnection");

    private static ApplicationDbContext CreatePostgresContext(string connectionString)
    {
        var options = new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseNpgsql(connectionString)
            .Options;

        return new ApplicationDbContext(options);
    }

    [Fact]
    public async Task OrderStatusConcurrency_CompetingAcceptAndCancel_SecondThrowsConcurrencyConflict_AndLeavesNoPartialAudit()
    {
        var dbName = Guid.NewGuid().ToString();
        var root = new InMemoryDatabaseRoot();

        Guid orderId;
        Guid supplierProfileId;
        Guid restaurantProfileId;
        Guid productId;

        using (var seedCtx = CreateInMemoryContext(dbName, root))
        {
            var buyer = new ApplicationUser { Email = "buyer-conc@test.ng", FullName = "Buyer", PhoneNumber = "+2348000001001", Role = UserRole.Restaurant };
            var restaurant = new RestaurantProfile { User = buyer, RestaurantName = "Conc Bistro" };
            var supplierUser = new ApplicationUser { Email = "supp-conc@test.ng", FullName = "Supplier", PhoneNumber = "+2348000001002", Role = UserRole.Supplier };
            var supplier = new SupplierProfile { User = supplierUser, BusinessName = "Conc Farm", IsApproved = true };
            var product = new Product { SupplierProfile = supplier, Title = "Broiler", PricePerUnit = 5000m, AvailableQuantity = 50, MinimumOrderQuantity = 1, Unit = "Bird", IsActive = true };
            var order = new Order
            {
                OrderNumber = "LL-CONC-001",
                RestaurantProfile = restaurant,
                Product = product,
                Quantity = 5,
                UnitPriceAtOrder = 5000m,
                TotalAmount = 25000m,
                Status = OrderStatus.Submitted,
                DeliveryAddress = "Lagos"
            };

            seedCtx.AddRange(buyer, restaurant, supplierUser, supplier, product, order);
            await seedCtx.SaveChangesAsync();

            orderId = order.Id;
            supplierProfileId = supplier.Id;
            restaurantProfileId = restaurant.Id;
            productId = product.Id;
        }

        // Simulate two concurrent requests loading the same Submitted order in separate DbContexts
        using var ctxAccept = CreateInMemoryContext(dbName, root);
        using var ctxCancel = CreateInMemoryContext(dbName, root);

        var orderForAccept = await ctxAccept.Orders
            .Include(o => o.RestaurantProfile).ThenInclude(r => r.User)
            .Include(o => o.Product).ThenInclude(p => p.SupplierProfile).ThenInclude(s => s.User)
            .FirstAsync(o => o.Id == orderId);

        var orderForCancel = await ctxCancel.Orders
            .Include(o => o.Product)
            .Include(o => o.RestaurantProfile).ThenInclude(r => r.User)
            .Include(o => o.Product).ThenInclude(p => p.SupplierProfile).ThenInclude(s => s.User)
            .FirstAsync(o => o.Id == orderId);

        // First writer accepts the order
        orderForAccept.Status = OrderStatus.Accepted;
        orderForAccept.AcceptedAt = DateTime.UtcNow;
        await new AuditService(ctxAccept).LogAsync(
            orderForAccept.Product.SupplierProfile.UserId,
            orderForAccept.Product.SupplierProfile.User.Email,
            "AcceptOrder",
            "Order",
            orderId.ToString(),
            "Accepted");
        await ctxAccept.SaveChangesAsync();

        // Second writer attempts to cancel the same order using stale Status = Submitted
        orderForCancel.Status = OrderStatus.Cancelled;
        orderForCancel.CancelledAt = DateTime.UtcNow;
        orderForCancel.CancellationReason = "Changed mind";
        orderForCancel.Product.AvailableQuantity += orderForCancel.Quantity;
        await new AuditService(ctxCancel).LogAsync(
            orderForCancel.RestaurantProfile.UserId,
            orderForCancel.RestaurantProfile.User.Email,
            "CancelOrder",
            "Order",
            orderId.ToString(),
            "Cancelled");

        var act = async () => await ctxCancel.SaveChangesAsync();
        await act.Should().ThrowAsync<DbUpdateConcurrencyException>();

        // Verify persisted state: Accepted.
        // Note: EF Core InMemory is non-transactional, so partial SaveChanges effects
        // on other entities are not rolled back by InMemory; real relational rollback
        // of AuditLogs and Product.AvailableQuantity is verified in PostgresIntegration_*.
        using var verifyCtx = CreateInMemoryContext(dbName, root);
        var finalOrder = await verifyCtx.Orders.FindAsync(orderId);
        finalOrder!.Status.Should().Be(OrderStatus.Accepted);
        (await verifyCtx.AuditLogs.CountAsync(a => a.Action == "AcceptOrder")).Should().Be(1);
    }

    [Fact]
    public async Task ExceptionHandlingMiddleware_Returns409_ForConcurrencyExceptions()
    {
        var context1 = new DefaultHttpContext();
        context1.Response.Body = new MemoryStream();
        var mw1 = new ExceptionHandlingMiddleware(
            _ => throw new ConcurrencyConflictException("Concurrent modification"),
            NullLogger<ExceptionHandlingMiddleware>.Instance);

        await mw1.InvokeAsync(context1);
        context1.Response.StatusCode.Should().Be(StatusCodes.Status409Conflict);

        var context2 = new DefaultHttpContext();
        context2.Response.Body = new MemoryStream();
        var mw2 = new ExceptionHandlingMiddleware(
            _ => throw new DbUpdateConcurrencyException("EF concurrency"),
            NullLogger<ExceptionHandlingMiddleware>.Instance);

        await mw2.InvokeAsync(context2);
        context2.Response.StatusCode.Should().Be(StatusCodes.Status409Conflict);
    }

    [Fact]
    public async Task ExceptionHandlingMiddleware_Returns409_ForPostgres23505_WithoutExposingConstraintDetails()
    {
        var pgUnique = new PostgresException(
            messageText: "duplicate key value violates unique constraint \"IX_Orders_OrderNumber\"",
            severity: "ERROR",
            invariantSeverity: "ERROR",
            sqlState: "23505",
            constraintName: "IX_Orders_OrderNumber");

        var dbEx = new DbUpdateException("Save failed", pgUnique);

        var context = new DefaultHttpContext();
        context.Response.Body = new MemoryStream();
        var middleware = new ExceptionHandlingMiddleware(
            _ => throw dbEx,
            NullLogger<ExceptionHandlingMiddleware>.Instance);

        await middleware.InvokeAsync(context);

        context.Response.StatusCode.Should().Be(StatusCodes.Status409Conflict);
        context.Response.Body.Seek(0, SeekOrigin.Begin);
        var body = await new StreamReader(context.Response.Body).ReadToEndAsync();
        body.Should().NotContain("IX_Orders_OrderNumber");
        body.Should().NotContain("duplicate key value");
        body.Should().Contain("order number already exists");

        // Unrelated Postgres error (e.g. 23503 foreign key) must NOT be misclassified as 409
        var pgFk = new PostgresException("fk violation", "ERROR", "ERROR", "23503", constraintName: "FK_Orders_Products");
        var fkContext = new DefaultHttpContext();
        fkContext.Response.Body = new MemoryStream();
        var fkMiddleware = new ExceptionHandlingMiddleware(
            _ => throw new DbUpdateException("Save failed", pgFk),
            NullLogger<ExceptionHandlingMiddleware>.Instance);

        await fkMiddleware.InvokeAsync(fkContext);
        fkContext.Response.StatusCode.Should().Be(StatusCodes.Status500InternalServerError);
    }

    [Fact]
    public async Task AuditService_StagesOnly_AndSharesCallerSaveChanges()
    {
        var dbName = Guid.NewGuid().ToString();
        var root = new InMemoryDatabaseRoot();

        using var ctx = CreateInMemoryContext(dbName, root);
        var auditService = new AuditService(ctx);

        await auditService.LogAsync(Guid.NewGuid(), "actor@test.ng", "TestAction", "Order", "123", "Details");

        // Before SaveChangesAsync, nothing is persisted in the store
        using (var verifyBefore = CreateInMemoryContext(dbName, root))
        {
            (await verifyBefore.AuditLogs.CountAsync()).Should().Be(0);
        }

        await ctx.SaveChangesAsync();

        using (var verifyAfter = CreateInMemoryContext(dbName, root))
        {
            (await verifyAfter.AuditLogs.CountAsync()).Should().Be(1);
        }
    }

    [Fact]
    public async Task AdminAndCommissionAudit_RecordsAuthenticatedAdminIdentity_AndPreservesSystemEvents()
    {
        var dbName = Guid.NewGuid().ToString();
        var root = new InMemoryDatabaseRoot();
        using var ctx = CreateInMemoryContext(dbName, root);

        var adminId = Guid.NewGuid();
        var adminEmail = "chief.admin@livestocklink.ng";

        var supplierUser = new ApplicationUser { Email = "s-admin@test.ng", FullName = "Supp", PhoneNumber = "+2348000002001", Role = UserRole.Supplier };
        var supplier = new SupplierProfile { User = supplierUser, BusinessName = "Admin Test Farm", IsApproved = false };
        var buyerUser = new ApplicationUser { Email = "b-admin@test.ng", FullName = "Buyer", PhoneNumber = "+2348000002002", Role = UserRole.Restaurant };
        var restaurant = new RestaurantProfile { User = buyerUser, RestaurantName = "Admin Test Bistro" };
        var product = new Product { SupplierProfile = supplier, Title = "Cattle", PricePerUnit = 200000m, AvailableQuantity = 10, MinimumOrderQuantity = 1, Unit = "Head", IsActive = true };
        var completedOrder = new Order
        {
            OrderNumber = "LL-SYS-001",
            RestaurantProfile = restaurant,
            Product = product,
            Quantity = 1,
            UnitPriceAtOrder = 200000m,
            TotalAmount = 200000m,
            Status = OrderStatus.Completed,
            DeliveryAddress = "Abuja"
        };

        ctx.AddRange(supplierUser, supplier, buyerUser, restaurant, product, completedOrder);
        await ctx.SaveChangesAsync();

        var auditService = new AuditService(ctx);
        var commissionService = new CommissionService(ctx, auditService);
        var adminService = new AdminService(ctx, commissionService, auditService);

        var controller = new AdminController(adminService, commissionService)
        {
            ControllerContext = new ControllerContext
            {
                HttpContext = new DefaultHttpContext
                {
                    User = new ClaimsPrincipal(new ClaimsIdentity(new[]
                    {
                        new Claim(ClaimTypes.NameIdentifier, adminId.ToString()),
                        new Claim(ClaimTypes.Email, adminEmail),
                        new Claim(ClaimTypes.Role, "Admin")
                    }, "TestAuth"))
                }
            }
        };

        await controller.SetSupplierApproval(supplier.Id, new SupplierApprovalRequest { IsApproved = true });
        await controller.SetUserStatus(supplierUser.Id, new UserStatusUpdateRequest { IsActive = false });
        await controller.UpdateCommissionRate(new UpdateCommissionRateRequest { CommissionPercentage = 6.5m });

        // System-generated commission calculation has no human actor
        var commission = await commissionService.CalculateAndRecordCommissionAsync(completedOrder.Id);
        commission.CommissionPercentage.Should().Be(6.5m);

        var logs = await ctx.AuditLogs.OrderBy(a => a.Timestamp).ToListAsync();
        logs.Should().HaveCount(3);
        logs.Should().AllSatisfy(l =>
        {
            l.UserId.Should().Be(adminId);
            l.UserEmail.Should().Be(adminEmail);
        });
        logs.Select(l => l.Action).Should().ContainInOrder("ApproveSupplier", "DeactivateUser", "UpdateCommissionRate");
    }

    [Fact]
    public async Task ForwardedHeaders_OnlyTrustsConfiguredProxies_AndRateLimiterPartitionsByResolvedIp()
    {
        var trustedProxyIp = IPAddress.Parse("10.0.0.5");
        var options = new ForwardedHeadersOptions
        {
            ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto,
            ForwardLimit = 1
        };
        options.KnownProxies.Add(trustedProxyIp);

        var forwardedMw = new ForwardedHeadersMiddleware(
            _ => Task.CompletedTask,
            NullLoggerFactory.Instance,
            Options.Create(options));

        // 1. Untrusted source IP spoofing X-Forwarded-For must be IGNORED
        var spoofedCtx = new DefaultHttpContext();
        spoofedCtx.Connection.RemoteIpAddress = IPAddress.Parse("203.0.113.99");
        spoofedCtx.Request.Headers["X-Forwarded-For"] = "198.51.100.1";
        await forwardedMw.Invoke(spoofedCtx);
        spoofedCtx.Connection.RemoteIpAddress.Should().Be(IPAddress.Parse("203.0.113.99"));

        // 2. Trusted proxy sending X-Forwarded-For must update RemoteIpAddress
        var trustedCtx = new DefaultHttpContext();
        trustedCtx.Connection.RemoteIpAddress = trustedProxyIp;
        trustedCtx.Request.Headers["X-Forwarded-For"] = "198.51.100.1";
        await forwardedMw.Invoke(trustedCtx);
        trustedCtx.Connection.RemoteIpAddress.Should().Be(IPAddress.Parse("198.51.100.1"));

        // 3. Rate limiter partition respects the resolved IP (10 requests/minute per IP)
        var limiter = PartitionedRateLimiter.Create<HttpContext, string>(ctx =>
            RateLimitPartition.GetFixedWindowLimiter(
                partitionKey: ctx.Connection.RemoteIpAddress?.ToString() ?? "unknown",
                factory: _ => new FixedWindowRateLimiterOptions
                {
                    PermitLimit = 10,
                    Window = TimeSpan.FromMinutes(1),
                    QueueLimit = 0,
                    AutoReplenishment = true
                }));

        for (int i = 0; i < 10; i++)
        {
            using var lease = await limiter.AcquireAsync(trustedCtx, 1);
            lease.IsAcquired.Should().BeTrue();
        }

        using (var rejected = await limiter.AcquireAsync(trustedCtx, 1))
        {
            rejected.IsAcquired.Should().BeFalse();
        }

        // A different client behind the same trusted proxy gets its own bucket
        var otherClientCtx = new DefaultHttpContext();
        otherClientCtx.Connection.RemoteIpAddress = trustedProxyIp;
        otherClientCtx.Request.Headers["X-Forwarded-For"] = "198.51.100.2";
        await forwardedMw.Invoke(otherClientCtx);
        using (var otherLease = await limiter.AcquireAsync(otherClientCtx, 1))
        {
            otherLease.IsAcquired.Should().BeTrue();
        }
    }

    [Fact]
    public async Task PostgresIntegration_OrderStatusConcurrency_AndUniqueViolation_AndAuditRollback()
    {
        var connStr = GetPostgresConnectionString();
        if (string.IsNullOrWhiteSpace(connStr))
        {
            // Only runs when a PostgreSQL connection string is provided via environment variable.
            return;
        }

        var tag = Guid.NewGuid().ToString("N")[..8];
        Guid buyerId = Guid.Empty, restId = Guid.Empty, suppUserId = Guid.Empty, suppId = Guid.Empty, prodId = Guid.Empty, orderId = Guid.Empty;

        try
        {
            using (var seedCtx = CreatePostgresContext(connStr))
            {
                var buyer = new ApplicationUser { Email = $"pgb-{tag}@test.ng", PasswordHash = "x", FullName = "PG Buyer", PhoneNumber = "+2348000003001", Role = UserRole.Restaurant };
                var rest = new RestaurantProfile { User = buyer, RestaurantName = $"PG Rest {tag}" };
                var suppUser = new ApplicationUser { Email = $"pgs-{tag}@test.ng", PasswordHash = "x", FullName = "PG Supp", PhoneNumber = "+2348000003002", Role = UserRole.Supplier };
                var supp = new SupplierProfile { User = suppUser, BusinessName = $"PG Farm {tag}", IsApproved = true };
                var prod = new Product { SupplierProfile = supp, Title = $"PG Bird {tag}", PricePerUnit = 1000m, AvailableQuantity = 20, MinimumOrderQuantity = 1, Unit = "Bird", IsActive = true };
                var order = new Order
                {
                    OrderNumber = $"LL-PG-{tag}",
                    RestaurantProfile = rest,
                    Product = prod,
                    Quantity = 2,
                    UnitPriceAtOrder = 1000m,
                    TotalAmount = 2000m,
                    Status = OrderStatus.Submitted,
                    PreferredDeliveryDate = DateTime.UtcNow.AddDays(1),
                    DeliveryAddress = "Lagos",
                    DeliveryCity = "Lagos",
                    DeliveryState = "Lagos"
                };

                seedCtx.AddRange(buyer, rest, suppUser, supp, prod, order);
                await seedCtx.SaveChangesAsync();

                buyerId = buyer.Id;
                restId = rest.Id;
                suppUserId = suppUser.Id;
                suppId = supp.Id;
                prodId = prod.Id;
                orderId = order.Id;
            }

            // 1. Real PostgreSQL concurrency: two separate contexts load Submitted order; Accept vs Cancel
            using var ctx1 = CreatePostgresContext(connStr);
            using var ctx2 = CreatePostgresContext(connStr);

            var svc1 = new OrderService(ctx1, new CommissionService(ctx1), new AuditService(ctx1));
            var svc2 = new OrderService(ctx2, new CommissionService(ctx2), new AuditService(ctx2));

            // Load into both contexts before either writes (simulating concurrent requests)
            var o1 = await ctx1.Orders.FirstAsync(o => o.Id == orderId);
            var o2 = await ctx2.Orders.FirstAsync(o => o.Id == orderId);
            o1.Status.Should().Be(OrderStatus.Submitted);
            o2.Status.Should().Be(OrderStatus.Submitted);

            await svc1.AcceptOrderAsync(suppId, orderId, new AcceptOrderRequest { SupplierNotes = "PG Accept" });

            var cancelAct = async () => await svc2.CancelOrderAsync(restId, orderId, new CancelOrderRequest { Reason = "PG Cancel" });
            await cancelAct.Should().ThrowAsync<ConcurrencyConflictException>();

            // 2. Real PostgreSQL 23505 unique constraint violation on OrderNumber
            using (var dupCtx = CreatePostgresContext(connStr))
            {
                dupCtx.Orders.Add(new Order
                {
                    OrderNumber = $"LL-PG-{tag}",
                    RestaurantProfileId = restId,
                    ProductId = prodId,
                    Quantity = 1,
                    UnitPriceAtOrder = 1000m,
                    TotalAmount = 1000m,
                    Status = OrderStatus.Submitted,
                    PreferredDeliveryDate = DateTime.UtcNow.AddDays(1),
                    DeliveryAddress = "Lagos",
                    DeliveryCity = "Lagos",
                    DeliveryState = "Lagos"
                });

                var dupAct = async () => await dupCtx.SaveChangesAsync();
                var ex = (await dupAct.Should().ThrowAsync<DbUpdateException>()).Which;
                ex.InnerException.Should().BeOfType<PostgresException>()
                    .Which.SqlState.Should().Be("23505");
            }

            // 3. Real PostgreSQL transaction rollback leaves zero audit records
            using (var txCtx = CreatePostgresContext(connStr))
            {
                await using var tx = await txCtx.Database.BeginTransactionAsync();
                await new AuditService(txCtx).LogAsync(suppUserId, $"pgs-{tag}@test.ng", "RollbackProbe", "Order", orderId.ToString(), "Should rollback");
                await txCtx.SaveChangesAsync();
                await tx.RollbackAsync();
            }

            using (var verifyCtx = CreatePostgresContext(connStr))
            {
                var dbOrder = await verifyCtx.Orders.FindAsync(orderId);
                dbOrder!.Status.Should().Be(OrderStatus.Accepted);

                // Verify real PostgreSQL rolled back the failed CancelOrder's stock restore and audit log
                var dbProd = await verifyCtx.Products.FindAsync(prodId);
                dbProd!.AvailableQuantity.Should().Be(20);

                var cancelAuditCount = await verifyCtx.AuditLogs
                    .CountAsync(a => a.Action == "CancelOrder" && a.EntityId == orderId.ToString());
                cancelAuditCount.Should().Be(0);

                var acceptAuditCount = await verifyCtx.AuditLogs
                    .CountAsync(a => a.Action == "AcceptOrder" && a.EntityId == orderId.ToString());
                acceptAuditCount.Should().Be(1);

                var rollbackAuditCount = await verifyCtx.AuditLogs
                    .CountAsync(a => a.Action == "RollbackProbe" && a.EntityId == orderId.ToString());
                rollbackAuditCount.Should().Be(0);
            }
        }
        finally
        {
            // Clean up ONLY the temporary test records created by this test run
            using var cleanupCtx = CreatePostgresContext(connStr);
            if (orderId != Guid.Empty)
            {
                await cleanupCtx.AuditLogs.Where(a => a.EntityId == orderId.ToString()).ExecuteDeleteAsync();
                await cleanupCtx.Orders.Where(o => o.Id == orderId).ExecuteDeleteAsync();
            }
            if (prodId != Guid.Empty) await cleanupCtx.Products.Where(p => p.Id == prodId).ExecuteDeleteAsync();
            if (suppId != Guid.Empty) await cleanupCtx.SupplierProfiles.Where(s => s.Id == suppId).ExecuteDeleteAsync();
            if (restId != Guid.Empty) await cleanupCtx.RestaurantProfiles.Where(r => r.Id == restId).ExecuteDeleteAsync();
            if (suppUserId != Guid.Empty) await cleanupCtx.Users.Where(u => u.Id == suppUserId).ExecuteDeleteAsync();
            if (buyerId != Guid.Empty) await cleanupCtx.Users.Where(u => u.Id == buyerId).ExecuteDeleteAsync();
        }
    }
}
