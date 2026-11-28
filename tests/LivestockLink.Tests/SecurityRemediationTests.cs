using FluentAssertions;
using LivestockLink.Core.DTOs;
using LivestockLink.Core.Entities;
using LivestockLink.Core.Enums;
using LivestockLink.Core.Exceptions;
using LivestockLink.Infrastructure.Data;
using LivestockLink.Infrastructure.Services;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Xunit;

namespace LivestockLink.Tests;

public class SecurityRemediationTests
{
    private static ApplicationDbContext GetInMemoryDbContext()
    {
        var options = new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseInMemoryDatabase(databaseName: Guid.NewGuid().ToString())
            .Options;

        return new ApplicationDbContext(options);
    }

    [Fact]
    public async Task ResolveDispute_CalledTwice_ThrowsInvalidOperationException_AndRestoresInventoryOnce()
    {
        using var context = GetInMemoryDbContext();
        var auditService = new AuditService(context);
        var commissionService = new CommissionService(context, auditService);
        var disputeService = new DisputeService(context, commissionService, auditService);

        var buyer = new ApplicationUser { Email = "buyer@test.ng", FullName = "Buyer", PhoneNumber = "+2348000000000", Role = UserRole.Restaurant };
        var restaurant = new RestaurantProfile { User = buyer, RestaurantName = "Test Bistro" };
        var supplierUser = new ApplicationUser { Email = "supp@test.ng", FullName = "Supplier", PhoneNumber = "+2348000000001", Role = UserRole.Supplier };
        var supplier = new SupplierProfile { User = supplierUser, BusinessName = "Test Farm", IsApproved = true };
        var admin = new ApplicationUser { Email = "admin@test.ng", FullName = "Admin", PhoneNumber = "+2348000000002", Role = UserRole.Admin };

        var product = new Product
        {
            SupplierProfile = supplier,
            Title = "Broiler",
            PricePerUnit = 5000m,
            AvailableQuantity = 90,
            MinimumOrderQuantity = 5,
            Unit = "Bird",
            IsActive = true
        };

        var order = new Order
        {
            OrderNumber = "LL-TEST-DISP-01",
            RestaurantProfile = restaurant,
            Product = product,
            Quantity = 10,
            UnitPriceAtOrder = 5000m,
            TotalAmount = 50000m,
            Status = OrderStatus.Disputed,
            DeliveryAddress = "Victoria Island, Lagos"
        };

        var dispute = new Dispute
        {
            Order = order,
            RaisedByUserId = buyer.Id,
            Reason = "Damaged goods",
            Description = "Half the crate arrived spoilt",
            Status = DisputeStatus.Pending
        };

        context.Users.AddRange(buyer, supplierUser, admin);
        context.RestaurantProfiles.Add(restaurant);
        context.SupplierProfiles.Add(supplier);
        context.Products.Add(product);
        context.Orders.Add(order);
        context.Disputes.Add(dispute);
        await context.SaveChangesAsync();

        // First resolution: refund
        var resolved = await disputeService.ResolveDisputeAsync(admin.Id, dispute.Id, new ResolveDisputeRequest
        {
            Status = DisputeStatus.ResolvedRefunded,
            ResolutionNotes = "Refund approved"
        });

        resolved.Status.Should().Be(DisputeStatus.ResolvedRefunded);
        product.AvailableQuantity.Should().Be(100);

        // Second resolution attempt must be rejected
        var act = async () => await disputeService.ResolveDisputeAsync(admin.Id, dispute.Id, new ResolveDisputeRequest
        {
            Status = DisputeStatus.ResolvedRefunded,
            ResolutionNotes = "Duplicate refund attempt"
        });

        await act.Should().ThrowAsync<InvalidOperationException>()
            .WithMessage("*already been resolved*");
        product.AvailableQuantity.Should().Be(100);
        (await context.AuditLogs.CountAsync(a => a.Action == "ResolveDispute")).Should().Be(1);
    }

    [Fact]
    public async Task UpdateProduct_CrossSupplier_ThrowsKeyNotFoundException()
    {
        using var context = GetInMemoryDbContext();
        var productService = new ProductService(context);

        var owner = new SupplierProfile { User = new ApplicationUser { Email = "owner@test.ng", FullName = "Owner", PhoneNumber = "+2348000000010", Role = UserRole.Supplier }, BusinessName = "Owner Farm", IsApproved = true };
        var attacker = new SupplierProfile { User = new ApplicationUser { Email = "attacker@test.ng", FullName = "Attacker", PhoneNumber = "+2348000000011", Role = UserRole.Supplier }, BusinessName = "Attacker Farm", IsApproved = true };
        var product = new Product
        {
            SupplierProfile = owner,
            Title = "Catfish",
            PricePerUnit = 3500m,
            AvailableQuantity = 50,
            MinimumOrderQuantity = 5,
            Unit = "Kg",
            DeliveryCoverage = "Lagos",
            IsActive = true
        };

        context.SupplierProfiles.AddRange(owner, attacker);
        context.Products.Add(product);
        await context.SaveChangesAsync();

        var act = async () => await productService.UpdateProductAsync(attacker.Id, product.Id, new UpdateProductRequest
        {
            Title = "Hacked",
            Category = ProductCategory.CatfishFish,
            ProductForm = ProductForm.LiveAnimal,
            Unit = "Kg",
            PricePerUnit = 1m,
            AvailableQuantity = 50,
            MinimumOrderQuantity = 1,
            DeliveryCoverage = "Lagos",
            IsActive = true
        });

        await act.Should().ThrowAsync<KeyNotFoundException>();
        (await productService.ToggleProductActiveAsync(attacker.Id, product.Id)).Should().BeFalse();
        (await productService.DeleteProductAsync(attacker.Id, product.Id)).Should().BeFalse();
    }

    [Fact]
    public async Task OrderActions_CrossSupplier_ThrowKeyNotFoundException()
    {
        using var context = GetInMemoryDbContext();
        var commissionService = new CommissionService(context);
        var orderService = new OrderService(context, commissionService);

        var buyer = new RestaurantProfile { User = new ApplicationUser { Email = "b@test.ng", FullName = "B", PhoneNumber = "+2348000000020", Role = UserRole.Restaurant }, RestaurantName = "B Rest" };
        var owner = new SupplierProfile { User = new ApplicationUser { Email = "o@test.ng", FullName = "O", PhoneNumber = "+2348000000021", Role = UserRole.Supplier }, BusinessName = "O Farm", IsApproved = true };
        var otherSupplier = new SupplierProfile { User = new ApplicationUser { Email = "x@test.ng", FullName = "X", PhoneNumber = "+2348000000022", Role = UserRole.Supplier }, BusinessName = "X Farm", IsApproved = true };
        var product = new Product { SupplierProfile = owner, Title = "Goat", PricePerUnit = 50000m, AvailableQuantity = 20, MinimumOrderQuantity = 1, Unit = "Head", IsActive = true };

        context.RestaurantProfiles.Add(buyer);
        context.SupplierProfiles.AddRange(owner, otherSupplier);
        context.Products.Add(product);
        await context.SaveChangesAsync();

        var order = await orderService.CreateOrderAsync(buyer.Id, new CreateOrderRequest
        {
            ProductId = product.Id,
            Quantity = 2,
            PreferredDeliveryDate = DateTime.UtcNow.AddDays(2),
            DeliveryAddress = "123 Street",
            DeliveryCity = "Lagos",
            DeliveryState = "Lagos State"
        });

        var acceptAct = async () => await orderService.AcceptOrderAsync(otherSupplier.Id, order.Id, new AcceptOrderRequest());
        var rejectAct = async () => await orderService.RejectOrderAsync(otherSupplier.Id, order.Id, new RejectOrderRequest { Reason = "No" });
        var dispatchAct = async () => await orderService.DispatchOrderAsync(otherSupplier.Id, order.Id, new DispatchOrderRequest { DispatchNotes = "Go", CourierContact = "080" });

        await acceptAct.Should().ThrowAsync<KeyNotFoundException>();
        await rejectAct.Should().ThrowAsync<KeyNotFoundException>();
        await dispatchAct.Should().ThrowAsync<KeyNotFoundException>();
    }

    [Fact]
    public async Task GetProductById_InactiveProduct_ReturnsNullForPublic_ButReturnsForOwningSupplier()
    {
        using var context = GetInMemoryDbContext();
        var productService = new ProductService(context);

        var supplier = new SupplierProfile { User = new ApplicationUser { Email = "s@test.ng", FullName = "S", PhoneNumber = "+2348000000030", Role = UserRole.Supplier }, BusinessName = "S Farm", IsApproved = true };
        var inactiveProduct = new Product { SupplierProfile = supplier, Title = "Hidden", PricePerUnit = 1000m, AvailableQuantity = 10, MinimumOrderQuantity = 1, Unit = "Kg", IsActive = false };

        context.SupplierProfiles.Add(supplier);
        context.Products.Add(inactiveProduct);
        await context.SaveChangesAsync();

        var publicResult = await productService.GetProductByIdAsync(inactiveProduct.Id);
        var ownerResult = await productService.GetSupplierProductByIdAsync(supplier.Id, inactiveProduct.Id);

        publicResult.Should().BeNull();
        ownerResult.Should().NotBeNull();
        ownerResult!.Id.Should().Be(inactiveProduct.Id);
    }

    [Fact]
    public async Task CreateOrder_GeneratesUniqueOrderNumbers_WithinMaxLength()
    {
        using var context = GetInMemoryDbContext();
        var auditService = new AuditService(context);
        var commissionService = new CommissionService(context, auditService);
        var orderService = new OrderService(context, commissionService, auditService);

        var buyer = new RestaurantProfile { User = new ApplicationUser { Email = "b2@test.ng", FullName = "B2", PhoneNumber = "+2348000000040", Role = UserRole.Restaurant }, RestaurantName = "B2 Rest" };
        var supplier = new SupplierProfile { User = new ApplicationUser { Email = "s2@test.ng", FullName = "S2", PhoneNumber = "+2348000000041", Role = UserRole.Supplier }, BusinessName = "S2 Farm", IsApproved = true };
        var product = new Product { SupplierProfile = supplier, Title = "Eggs", PricePerUnit = 4000m, AvailableQuantity = 500, MinimumOrderQuantity = 1, Unit = "Crate", IsActive = true };

        context.RestaurantProfiles.Add(buyer);
        context.SupplierProfiles.Add(supplier);
        context.Products.Add(product);
        await context.SaveChangesAsync();

        var orderNumbers = new HashSet<string>();
        for (int i = 0; i < 20; i++)
        {
            var order = await orderService.CreateOrderAsync(buyer.Id, new CreateOrderRequest
            {
                ProductId = product.Id,
                Quantity = 1,
                PreferredDeliveryDate = DateTime.UtcNow.AddDays(1),
                DeliveryAddress = "Address",
                DeliveryCity = "Lagos",
                DeliveryState = "Lagos State"
            });
            order.OrderNumber.Length.Should().BeLessThanOrEqualTo(40);
            orderNumbers.Add(order.OrderNumber).Should().BeTrue();
        }

        (await context.AuditLogs.CountAsync(a => a.Action == "CreateOrder")).Should().Be(20);
    }

    [Fact]
    public async Task Register_MissingJwtKey_ThrowsInvalidOperationException()
    {
        using var context = GetInMemoryDbContext();
        var config = new ConfigurationBuilder().AddInMemoryCollection().Build();
        var authService = new AuthService(context, config);

        var act = async () => await authService.RegisterAsync(new RegisterRequest
        {
            Email = "valid@test.ng",
            Password = "Password123!",
            FullName = "Valid User",
            PhoneNumber = "+2348000000050",
            Role = UserRole.Restaurant
        });

        await act.Should().ThrowAsync<InvalidOperationException>()
            .WithMessage("*Jwt:Key*");
    }
}
