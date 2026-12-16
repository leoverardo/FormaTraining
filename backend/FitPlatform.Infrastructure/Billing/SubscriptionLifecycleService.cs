using FitPlatform.Application.Configuration;
using FitPlatform.Application.Interfaces;
using FitPlatform.Domain.Entities;
using FitPlatform.Domain.Enums;
using FitPlatform.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace FitPlatform.Infrastructure.Billing;

public sealed record LifecycleRunResult(int Abandoned, int PastDue, int Expired, int Canceled);

/// <summary>
/// Transições por data (idempotentes: cada etapa filtra pelo estado de origem).
/// Active vencido → PastDue (carência, acesso mantido) → Expired após GracePeriodDays;
/// CancelAtPeriodEnd + EndDate atingido → Canceled; Pending com mais de 24h → Abandoned.
/// </summary>
public class SubscriptionLifecycleService
{
    private readonly AppDbContext _db;
    private readonly IEmailService _email;
    private readonly IDateTimeProvider _clock;
    private readonly IBillingLock _lock;
    private readonly BillingOptions _billing;
    private readonly ILogger<SubscriptionLifecycleService> _logger;

    public SubscriptionLifecycleService(AppDbContext db, IEmailService email, IDateTimeProvider clock, IBillingLock billingLock, IOptions<BillingOptions> billing, ILogger<SubscriptionLifecycleService> logger)
    {
        _db = db;
        _email = email;
        _clock = clock;
        _lock = billingLock;
        _billing = billing.Value;
        _logger = logger;
    }

    public async Task<LifecycleRunResult> RunAsync(CancellationToken cancellationToken = default)
    {
        await using var _ = await _lock.AcquireAsync(["billing:lifecycle-job"], cancellationToken);
        var now = _clock.UtcNow;
        var graceCutoff = now.AddDays(-_billing.GracePeriodDays);
        var pendingCutoff = now.AddHours(-_billing.PendingCheckoutTtlHours);
        var notifications = new List<(TrainerSubscription Sub, TrainerSubscriptionStatus To)>();

        // 1. Checkouts abandonados.
        var stalePending = await _db.TrainerSubscriptions
            .Where(s => s.Status == TrainerSubscriptionStatus.Pending && s.CreatedAt < pendingCutoff)
            .ToListAsync(cancellationToken);
        foreach (var s in stalePending) SubscriptionStateMachine.TryTransition(s, TrainerSubscriptionStatus.Abandoned, now);

        // 2. Cancelamento agendado: acesso até o EndDate, depois Canceled.
        var cancelDue = await Load(s => (s.Status == TrainerSubscriptionStatus.Active || s.Status == TrainerSubscriptionStatus.PastDue)
                                         && s.CancelAtPeriodEnd && s.EndDate <= now, cancellationToken);
        foreach (var s in cancelDue) SubscriptionStateMachine.TryTransition(s, TrainerSubscriptionStatus.Canceled, now);

        // 3. Fim da carência → Expired (inclui Active que pulou o PastDue se o job ficou parado).
        var expireDue = await Load(s => (s.Status == TrainerSubscriptionStatus.Active || s.Status == TrainerSubscriptionStatus.PastDue)
                                         && !s.CancelAtPeriodEnd && s.EndDate < graceCutoff, cancellationToken);
        foreach (var s in expireDue)
            if (SubscriptionStateMachine.TryTransition(s, TrainerSubscriptionStatus.Expired, now)) notifications.Add((s, TrainerSubscriptionStatus.Expired));

        // 4. Vencido e não pago → PastDue.
        var pastDue = await Load(s => s.Status == TrainerSubscriptionStatus.Active
                                      && !s.CancelAtPeriodEnd && s.EndDate < now && s.EndDate >= graceCutoff, cancellationToken);
        foreach (var s in pastDue)
            if (SubscriptionStateMachine.TryTransition(s, TrainerSubscriptionStatus.PastDue, now)) notifications.Add((s, TrainerSubscriptionStatus.PastDue));

        await _db.SaveChangesAsync(cancellationToken);

        foreach (var (sub, to) in notifications)
        {
            try
            {
                if (to == TrainerSubscriptionStatus.PastDue)
                    await _email.SendPaymentPendingAsync(sub.Trainer.User.Email, sub.Trainer.User.Name, sub.PlatformPlan.Name, SubscriptionRules.GraceEndsAt(sub, _billing.GracePeriodDays));
                else
                    await _email.SendSubscriptionExpiredAsync(sub.Trainer.User.Email, sub.Trainer.User.Name, sub.PlatformPlan.Name);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Falha ao enviar e-mail de {Status} da assinatura {SubscriptionId}.", to, sub.Id);
            }
        }

        var result = new LifecycleRunResult(stalePending.Count, pastDue.Count, expireDue.Count, cancelDue.Count);
        _logger.LogInformation("Job de assinaturas: {Abandoned} abandonadas, {PastDue} em carência, {Expired} expiradas, {Canceled} canceladas.",
            result.Abandoned, result.PastDue, result.Expired, result.Canceled);
        return result;
    }

    private Task<List<TrainerSubscription>> Load(System.Linq.Expressions.Expression<Func<TrainerSubscription, bool>> filter, CancellationToken cancellationToken)
        => _db.TrainerSubscriptions
            .Include(s => s.Trainer).ThenInclude(t => t.User)
            .Include(s => s.PlatformPlan)
            .Where(filter)
            .ToListAsync(cancellationToken);
}

