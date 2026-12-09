using LivestockLink.Core.Interfaces;

namespace LivestockLink.Web.Services;

/// <summary>
/// System-only background retention worker that automatically purges notifications
/// older than 30 days. Users have no ability to delete notifications.
/// </summary>
public class NotificationCleanupService : BackgroundService
{
    private readonly IServiceScopeFactory _scopeFactory;
    private readonly ILogger<NotificationCleanupService> _logger;
    private static readonly TimeSpan Interval = TimeSpan.FromHours(6);

    public NotificationCleanupService(IServiceScopeFactory scopeFactory, ILogger<NotificationCleanupService> logger)
    {
        _scopeFactory = scopeFactory;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try
        {
            await Task.Delay(TimeSpan.FromSeconds(15), stoppingToken);
        }
        catch (OperationCanceledException)
        {
            return;
        }

        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                using var scope = _scopeFactory.CreateScope();
                var notificationService = scope.ServiceProvider.GetRequiredService<INotificationService>();
                var purged = await notificationService.PurgeExpiredNotificationsAsync(stoppingToken);
                if (purged > 0)
                {
                    _logger.LogInformation("System notification retention cleanup purged {Count} notifications older than 30 days.", purged);
                }
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error during scheduled 30-day notification retention cleanup.");
            }

            try
            {
                await Task.Delay(Interval, stoppingToken);
            }
            catch (OperationCanceledException)
            {
                break;
            }
        }
    }
}
