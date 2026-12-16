using FitPlatform.Infrastructure.Data;

namespace FitPlatform.Infrastructure.Billing;

/// <summary>Subconsultas reutilizáveis (traduzidas para IN (SELECT ...)) para gates de acesso e de plano.</summary>
public static class BillingQueries
{
    public const int DefaultGracePeriodDays = 5;

    public static IQueryable<Guid> TrainersWithAccess(AppDbContext db, DateTime nowUtc, int graceDays)
        => db.TrainerSubscriptions
            .Where(SubscriptionRules.HasAccess(nowUtc, graceDays))
            .Select(s => s.TrainerId);

    /// <summary>Trainers com assinatura com acesso cujo plano libera o recurso.</summary>
    public static IQueryable<Guid> TrainersWithFeature(AppDbContext db, string featureCode, DateTime nowUtc, int graceDays)
        => db.TrainerSubscriptions
            .Where(SubscriptionRules.HasAccess(nowUtc, graceDays))
            .Where(s => s.PlatformPlan.PlanFeatures.Any(pf => pf.Enabled && pf.Feature.Active && pf.Feature.Code == featureCode))
            .Select(s => s.TrainerId);
}
