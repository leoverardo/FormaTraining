using FitPlatform.Application.Configuration;
using FitPlatform.Application.Interfaces;
using FitPlatform.Domain.Entities;
using FitPlatform.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace FitPlatform.Infrastructure.Billing;

/// <summary>Recursos liberados pelo plano da assinatura com acesso do trainer.</summary>
public class PlanFeatureService
{
    private readonly AppDbContext _db;
    private readonly IDateTimeProvider _clock;
    private readonly BillingOptions _billing;

    public PlanFeatureService(AppDbContext db, IDateTimeProvider clock, IOptions<BillingOptions> billing)
    {
        _db = db;
        _clock = clock;
        _billing = billing.Value;
    }

    public async Task<TrainerSubscription?> GetAccessSubscriptionAsync(Guid trainerId, CancellationToken cancellationToken = default)
        => await _db.TrainerSubscriptions
            .AsNoTracking()
            .Include(s => s.PlatformPlan)
            .Where(s => s.TrainerId == trainerId)
            .Where(SubscriptionRules.HasAccess(_clock.UtcNow, _billing.GracePeriodDays))
            .OrderByDescending(s => s.EndDate)
            .FirstOrDefaultAsync(cancellationToken);

    public async Task<bool> HasFeatureAsync(Guid trainerId, string featureCode, CancellationToken cancellationToken = default)
    {
        var subscription = await GetAccessSubscriptionAsync(trainerId, cancellationToken);
        if (subscription == null) return false;
        return await _db.PlatformPlanFeatures.AnyAsync(pf =>
            pf.PlatformPlanId == subscription.PlatformPlanId
            && pf.Enabled
            && pf.Feature.Active
            && pf.Feature.Code == featureCode, cancellationToken);
    }

    public async Task<List<string>> GetFeatureCodesAsync(Guid trainerId, CancellationToken cancellationToken = default)
    {
        var subscription = await GetAccessSubscriptionAsync(trainerId, cancellationToken);
        if (subscription == null) return new List<string>();
        return await GetPlanFeatureCodesAsync(subscription.PlatformPlanId, cancellationToken);
    }

    public async Task<List<string>> GetPlanFeatureCodesAsync(Guid planId, CancellationToken cancellationToken = default)
        => await _db.PlatformPlanFeatures
            .Where(pf => pf.PlatformPlanId == planId && pf.Enabled && pf.Feature.Active)
            .Select(pf => pf.Feature.Code)
            .OrderBy(c => c)
            .ToListAsync(cancellationToken);
}
