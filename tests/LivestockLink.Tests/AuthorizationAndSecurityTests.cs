using FluentAssertions;
using LivestockLink.Core.DTOs;
using LivestockLink.Core.Entities;
using LivestockLink.Core.Enums;
using LivestockLink.Infrastructure.Data;
using LivestockLink.Infrastructure.Services;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Xunit;

namespace LivestockLink.Tests;

public class AuthorizationAndSecurityTests
{
    private ApplicationDbContext GetInMemoryDbContext()
    {
        var options = new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseInMemoryDatabase(databaseName: Guid.NewGuid().ToString())
            .Options;

        return new ApplicationDbContext(options);
    }

    [Fact]
    public async Task GetOrderById_UnrelatedUser_ThrowsUnauthorizedAccessException()
    {
        using var context = GetInMemoryDbContext();
        var commissionService = new CommissionService(context);
        var orderService = new OrderService(context, commissionService);

        var buyer1 = new ApplicationUser { Email = "buyer1@test.ng", FullName = "Buyer 1", PhoneNumber = "+2348000000000", Role = UserRole.Restaurant };
        var restaurant1 = new RestaurantProfile { User = buyer1, RestaurantName = "R1" };

        var intruderBuyer = new ApplicationUser { Email = "intruder@test.ng", FullName = "Intruder Buyer", PhoneNumber = "+2348000000009", Role = UserRole.Restaurant };

        var supplier = new SupplierProfile { User = new ApplicationUser { Email = "s@test.ng", FullName = "S", PhoneNumber = "+2348000000001", Role = UserRole.Supplier }, BusinessName = "S Farm", IsApproved = true };
        var product = new Product
        {
            SupplierProfile = supplier,
            Title = "Broiler",
            PricePerUnit = 8000m,
            AvailableQuantity = 100,
            MinimumOrderQuantity = 5,
            Unit = "Bird",
            IsActive = true
        };

        context.Users.AddRange(buyer1, intruderBuyer);
        context.RestaurantProfiles.Add(restaurant1);
        context.SupplierProfiles.Add(supplier);
        context.Products.Add(product);
        await context.SaveChangesAsync();

        var order = await orderService.CreateOrderAsync(restaurant1.Id, new CreateOrderRequest
        {
            ProductId = product.Id,
            Quantity = 10,
            PreferredDeliveryDate = DateTime.UtcNow.AddDays(1),
            DeliveryAddress = "Lekki, Lagos",
            DeliveryCity = "Lagos",
            DeliveryState = "Lagos State"
        });

        // Intruder tries to read buyer 1's order
        var act = async () => await orderService.GetOrderByIdAsync(order.Id, intruderBuyer.Id, UserRole.Restaurant.ToString());

        await act.Should().ThrowAsync<UnauthorizedAccessException>()
            .WithMessage("*You are not authorized to view this order*");
    }

    [Fact]
    public async Task GetOrderById_Admin_CanViewAnyOrder()
    {
        using var context = GetInMemoryDbContext();
        var commissionService = new CommissionService(context);
        var orderService = new OrderService(context, commissionService);

        var buyer = new ApplicationUser { Email = "buyer@test.ng", FullName = "Buyer", PhoneNumber = "+2348000000000", Role = UserRole.Restaurant };
        var restaurant = new RestaurantProfile { User = buyer, RestaurantName = "R" };
        var supplier = new SupplierProfile { User = new ApplicationUser { Email = "s@test.ng", FullName = "S", PhoneNumber = "+2348000000001", Role = UserRole.Supplier }, BusinessName = "S Farm", IsApproved = true };
        var product = new Product
        {
            SupplierProfile = supplier,
            Title = "Broiler",
            PricePerUnit = 8000m,
            AvailableQuantity = 100,
            MinimumOrderQuantity = 5,
            Unit = "Bird",
            IsActive = true
        };

        var adminUser = new ApplicationUser { Email = "admin@livestocklink.ng", FullName = "Admin", PhoneNumber = "+2348030000000", Role = UserRole.Admin };

        context.Users.AddRange(buyer, adminUser);
        context.RestaurantProfiles.Add(restaurant);
        context.SupplierProfiles.Add(supplier);
        context.Products.Add(product);
        await context.SaveChangesAsync();

        var order = await orderService.CreateOrderAsync(restaurant.Id, new CreateOrderRequest
        {
            ProductId = product.Id,
            Quantity = 10,
            PreferredDeliveryDate = DateTime.UtcNow.AddDays(1),
            DeliveryAddress = "Lekki, Lagos",
            DeliveryCity = "Lagos",
            DeliveryState = "Lagos State"
        });

        // Admin views order
        var viewed = await orderService.GetOrderByIdAsync(order.Id, adminUser.Id, UserRole.Admin.ToString());
        viewed.Should().NotBeNull();
        viewed!.Id.Should().Be(order.Id);
    }

    [Fact]
    public async Task Login_DeactivatedUser_ThrowsUnauthorizedAccessException()
    {
        using var context = GetInMemoryDbContext();
        var config = new ConfigurationBuilder().AddInMemoryCollection().Build();
        var authService = new AuthService(context, config);

        var user = new ApplicationUser
        {
            Email = "banned@test.ng",
            PasswordHash = BCrypt.Net.BCrypt.HashPassword("Password123!"),
            FullName = "Banned User",
            PhoneNumber = "+2348000000000",
            Role = UserRole.Restaurant,
            IsActive = false // Deactivated!
        };
        context.Users.Add(user);
        await context.SaveChangesAsync();

        var act = async () => await authService.LoginAsync(new LoginRequest { Email = "banned@test.ng", Password = "Password123!" });

        await act.Should().ThrowAsync<UnauthorizedAccessException>()
            .WithMessage("*deactivated*");
    }

    [Fact]
    public async Task Register_AdminRole_ThrowsArgumentException_PreventingPrivilegeEscalation()
    {
        using var context = GetInMemoryDbContext();
        var config = new ConfigurationBuilder().AddInMemoryCollection().Build();
        var authService = new AuthService(context, config);

        var request = new RegisterRequest
        {
            Email = "hacker@test.ng",
            Password = "Password123!",
            FullName = "Hacker User",
            PhoneNumber = "+2348000000000",
            Role = UserRole.Admin // Attempt to self-register as Admin
        };

        var act = async () => await authService.RegisterAsync(request);

        await act.Should().ThrowAsync<ArgumentException>()
            .WithMessage("*Only Restaurant and Supplier accounts can be registered*");
    }

    [Fact]
    public async Task GetDisputeByOrderId_UnrelatedUser_ThrowsUnauthorizedAccessException()
    {
        using var context = GetInMemoryDbContext();
        var commissionService = new CommissionService(context);
        var disputeService = new DisputeService(context, commissionService);

        var buyer = new ApplicationUser { Email = "buyer@test.ng", FullName = "Buyer", PhoneNumber = "+2348000000000", Role = UserRole.Restaurant };
        var restaurant = new RestaurantProfile { User = buyer, RestaurantName = "Buyer Rest" };
        var supplierUser = new ApplicationUser { Email = "supp@test.ng", FullName = "Supplier", PhoneNumber = "+2348000000001", Role = UserRole.Supplier };
        var supplier = new SupplierProfile { User = supplierUser, BusinessName = "Farm" };
        var intruder = new ApplicationUser { Email = "intruder@test.ng", FullName = "Intruder", PhoneNumber = "+2348000000002", Role = UserRole.Restaurant };

        var product = new Product
        {
            SupplierProfile = supplier,
            Title = "Broilers",
            PricePerUnit = 5000,
            AvailableQuantity = 100,
            MinimumOrderQuantity = 5,
            Unit = "Bird"
        };

        var order = new Order
        {
            OrderNumber = "LL-TEST-001",
            RestaurantProfile = restaurant,
            Product = product,
            Quantity = 10,
            UnitPriceAtOrder = 5000,
            TotalAmount = 50000,
            Status = OrderStatus.Dispatched,
            DeliveryAddress = "Test Address"
        };

        var dispute = new Dispute
        {
            Order = order,
            RaisedByUserId = buyer.Id,
            Reason = "Goods arrived late",
            Description = "The driver arrived 4 hours late with thawed cuts",
            Status = DisputeStatus.Pending
        };

        context.Users.AddRange(buyer, supplierUser, intruder);
        context.RestaurantProfiles.Add(restaurant);
        context.SupplierProfiles.Add(supplier);
        context.Products.Add(product);
        context.Orders.Add(order);
        context.Disputes.Add(dispute);
        await context.SaveChangesAsync();

        // Intruder tries to read the dispute
        var act = async () => await disputeService.GetDisputeByOrderIdAsync(order.Id, intruder.Id, UserRole.Restaurant.ToString());

        await act.Should().ThrowAsync<UnauthorizedAccessException>()
            .WithMessage("*You are not authorized to view this dispute*");
    }

    [Fact]
    public async Task GetDisputeByOrderId_AuthorizedRestaurant_CanViewDispute()
    {
        using var context = GetInMemoryDbContext();
        var commissionService = new CommissionService(context);
        var disputeService = new DisputeService(context, commissionService);

        var buyer = new ApplicationUser { Email = "buyer2@test.ng", FullName = "Buyer 2", PhoneNumber = "+2348000000000", Role = UserRole.Restaurant };
        var restaurant = new RestaurantProfile { User = buyer, RestaurantName = "Buyer Rest 2" };
        var supplierUser = new ApplicationUser { Email = "supp2@test.ng", FullName = "Supplier 2", PhoneNumber = "+2348000000001", Role = UserRole.Supplier };
        var supplier = new SupplierProfile { User = supplierUser, BusinessName = "Farm 2" };

        var product = new Product
        {
            SupplierProfile = supplier,
            Title = "Catfish",
            PricePerUnit = 3000,
            AvailableQuantity = 100,
            MinimumOrderQuantity = 5,
            Unit = "Kg"
        };

        var order = new Order
        {
            OrderNumber = "LL-TEST-002",
            RestaurantProfile = restaurant,
            Product = product,
            Quantity = 10,
            UnitPriceAtOrder = 3000,
            TotalAmount = 30000,
            Status = OrderStatus.Dispatched,
            DeliveryAddress = "Test Address"
        };

        var dispute = new Dispute
        {
            Order = order,
            RaisedByUserId = buyer.Id,
            Reason = "Short cargo",
            Description = "10kg ordered, only 7kg received",
            Status = DisputeStatus.Pending
        };

        context.Users.AddRange(buyer, supplierUser);
        context.RestaurantProfiles.Add(restaurant);
        context.SupplierProfiles.Add(supplier);
        context.Products.Add(product);
        context.Orders.Add(order);
        context.Disputes.Add(dispute);
        await context.SaveChangesAsync();

        // Restaurant buyer views dispute
        var result = await disputeService.GetDisputeByOrderIdAsync(order.Id, buyer.Id, UserRole.Restaurant.ToString());
        result.Should().NotBeNull();
        result!.Reason.Should().Be("Short cargo");
    }
}
