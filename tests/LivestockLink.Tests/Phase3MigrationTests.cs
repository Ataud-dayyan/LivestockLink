using FluentAssertions;
using LivestockLink.Core.Entities;
using LivestockLink.Core.Enums;
using LivestockLink.Infrastructure.Data;
using LivestockLink.Infrastructure.Services;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Xunit;

namespace LivestockLink.Tests;

public class Phase3MigrationTests
{
    private static string? GetPostgresConnectionString() =>
        Environment.GetEnvironmentVariable("LIVESTOCKLINK_TEST_PG_CONN")
        ?? Environment.GetEnvironmentVariable("ConnectionStrings__DefaultConnection");

    [Fact]
    public void Migrations_ExistInInfrastructureAssembly_AndHaveNoPendingModelChanges()
    {
        var options = new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseNpgsql("Host=localhost;Port=5432;Database=unused_design_check;Username=postgres;Password=unused",
                b => b.MigrationsAssembly("LivestockLink.Infrastructure"))
            .Options;

        using var context = new ApplicationDbContext(options);

        var migrations = context.Database.GetMigrations().ToList();
        migrations.Should().NotBeEmpty();
        migrations.Should().Contain("20261207111033_InitialCreate");

        // Ensures the EF Core ModelSnapshot matches the current entities & DbContext configuration.
        context.Database.HasPendingModelChanges().Should().BeFalse();
    }

    [Fact]
    public async Task PostgresIntegration_ExistingBaselinedDatabase_HasNoPendingMigrations()
    {
        var connStr = GetPostgresConnectionString();
        if (string.IsNullOrWhiteSpace(connStr))
        {
            return;
        }

        var options = new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseNpgsql(connStr, b => b.MigrationsAssembly("LivestockLink.Infrastructure"))
            .Options;

        await using var context = new ApplicationDbContext(options);

        var applied = (await context.Database.GetAppliedMigrationsAsync()).ToList();
        var pending = (await context.Database.GetPendingMigrationsAsync()).ToList();

        applied.Should().Contain("20261207111033_InitialCreate");
        pending.Should().BeEmpty();
    }

    [Fact]
    public async Task PostgresIntegration_FreshDatabase_MigrateAndSeed_CreatesAllTablesAndDemoData()
    {
        var baseConnStr = GetPostgresConnectionString();
        if (string.IsNullOrWhiteSpace(baseConnStr))
        {
            return;
        }

        var freshDbName = $"livestocklink_migtest_{Guid.NewGuid():N}"[..32];
        var adminBuilder = new NpgsqlConnectionStringBuilder(baseConnStr) { Database = "postgres" };
        var freshBuilder = new NpgsqlConnectionStringBuilder(baseConnStr) { Database = freshDbName };

        await using (var adminConn = new NpgsqlConnection(adminBuilder.ConnectionString))
        {
            await adminConn.OpenAsync();
            await using var createCmd = new NpgsqlCommand($"CREATE DATABASE \"{freshDbName}\";", adminConn);
            await createCmd.ExecuteNonQueryAsync();
        }

        try
        {
            var options = new DbContextOptionsBuilder<ApplicationDbContext>()
                .UseNpgsql(freshBuilder.ConnectionString, b => b.MigrationsAssembly("LivestockLink.Infrastructure"))
                .Options;

            await using (var freshCtx = new ApplicationDbContext(options))
            {
                // Executes MigrateAsync() + demo seeding on the brand-new empty database
                await DbInitializer.InitializeAsync(freshCtx);

                var applied = (await freshCtx.Database.GetAppliedMigrationsAsync()).ToList();
                var pending = (await freshCtx.Database.GetPendingMigrationsAsync()).ToList();

                applied.Should().Contain("20261207111033_InitialCreate");
                applied.Should().Contain(m => m.EndsWith("_AddNotifications"));
                pending.Should().BeEmpty();

                (await freshCtx.Users.CountAsync()).Should().Be(6);
                (await freshCtx.SupplierProfiles.CountAsync()).Should().Be(3);
                (await freshCtx.RestaurantProfiles.CountAsync()).Should().Be(2);
                (await freshCtx.Products.CountAsync()).Should().Be(6);
                (await freshCtx.Orders.CountAsync()).Should().Be(5);
                (await freshCtx.CommissionRecords.CountAsync()).Should().Be(1);
                (await freshCtx.Disputes.CountAsync()).Should().Be(1);
                (await freshCtx.PlatformSettings.CountAsync()).Should().Be(1);
            }
        }
        finally
        {
            NpgsqlConnection.ClearAllPools();
            await using var adminConn = new NpgsqlConnection(adminBuilder.ConnectionString);
            await adminConn.OpenAsync();
            await using var dropCmd = new NpgsqlCommand($"DROP DATABASE IF EXISTS \"{freshDbName}\" WITH (FORCE);", adminConn);
            await dropCmd.ExecuteNonQueryAsync();
        }
    }

    [Fact]
    public async Task NotificationService_MarksReadWithoutDeleting_FiltersCorrectly_AndPurgesAfter30Days()
    {
        var options = new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options;

        await using var ctx = new ApplicationDbContext(options);
        var user = new ApplicationUser { Email = "notif@test.ng", FullName = "Notif User", PhoneNumber = "+2348000009999", Role = UserRole.Supplier };
        ctx.Users.Add(user);

        var recentUnread = new Notification
        {
            User = user,
            Role = UserRole.Supplier,
            Title = "New Order",
            Message = "Review order",
            Category = "Order",
            IsRead = false,
            CreatedAt = DateTime.UtcNow.AddDays(-2)
        };
        var expiredOld = new Notification
        {
            User = user,
            Role = UserRole.Supplier,
            Title = "Old Notice",
            Message = "Older than 30 days",
            Category = "System",
            IsRead = true,
            CreatedAt = DateTime.UtcNow.AddDays(-35)
        };
        ctx.Notifications.AddRange(recentUnread, expiredOld);
        await ctx.SaveChangesAsync();

        var svc = new NotificationService(ctx);

        // Unread feed excludes expired (>30 days)
        var unreadFeed = await svc.GetUserNotificationsAsync(user.Id, "unread");
        unreadFeed.UnreadCount.Should().Be(1);
        unreadFeed.Items.Should().ContainSingle(n => n.Id == recentUnread.Id);

        // Clicking / marking read removes from unread bell but keeps saved in archive
        (await svc.MarkAsReadAsync(user.Id, recentUnread.Id)).Should().BeTrue();
        (await svc.GetUserNotificationsAsync(user.Id, "unread")).Items.Should().BeEmpty();
        var readFeed = await svc.GetUserNotificationsAsync(user.Id, "read", "Order");
        readFeed.Items.Should().ContainSingle(n => n.Id == recentUnread.Id && n.IsRead);

        // System-only retention purge deletes only >30 day old notification
        var purged = await svc.PurgeExpiredNotificationsAsync();
        purged.Should().Be(1);
        (await ctx.Notifications.CountAsync()).Should().Be(1);
    }
}
