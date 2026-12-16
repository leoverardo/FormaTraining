using FitPlatform.Application.Configuration;
using FitPlatform.Infrastructure.Billing;
using Microsoft.Extensions.Options;

namespace FitPlatform.Api.Services;

/// <summary>Executa o SubscriptionLifecycleService na subida (após 1 min) e depois a cada LifecycleJobIntervalHours.</summary>
public class SubscriptionLifecycleHostedService : BackgroundService
{
    private readonly IServiceScopeFactory _scopeFactory;
    private readonly BillingOptions _billing;
    private readonly ILogger<SubscriptionLifecycleHostedService> _logger;

    public SubscriptionLifecycleHostedService(IServiceScopeFactory scopeFactory, IOptions<BillingOptions> billing, ILogger<SubscriptionLifecycleHostedService> logger)
    {
        _scopeFactory = scopeFactory;
        _billing = billing.Value;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (!_billing.LifecycleJobEnabled)
        {
            _logger.LogWarning("Job de ciclo de vida das assinaturas desativado (Billing:LifecycleJobEnabled=false).");
            return;
        }

        try { await Task.Delay(TimeSpan.FromMinutes(1), stoppingToken); }
        catch (OperationCanceledException) { return; }

        var interval = TimeSpan.FromHours(Math.Max(1, _billing.LifecycleJobIntervalHours));
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                using var scope = _scopeFactory.CreateScope();
                await scope.ServiceProvider.GetRequiredService<SubscriptionLifecycleService>().RunAsync(stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                return;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Falha no job de ciclo de vida das assinaturas.");
            }

            try { await Task.Delay(interval, stoppingToken); }
            catch (OperationCanceledException) { return; }
        }
    }
}
