using System.Globalization;
using System.Text.Json;
using FitPlatform.Application.Configuration;
using FitPlatform.Application.DTOs.Payment;
using FitPlatform.Application.Interfaces;
using FitPlatform.Domain.Entities;
using FitPlatform.Domain.Enums;
using FitPlatform.Infrastructure.Data;
using FitPlatform.Infrastructure.Services;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace FitPlatform.Infrastructure.Billing;

public enum WebhookOutcomeKind
{
    /// <summary>200: processado (ou ignorado de propósito).</summary>
    Ok,
    /// <summary>400: payload inválido (sem id/evento). A AbacatePay não reenvia 4xx.</summary>
    BadRequest,
    /// <summary>500: falha transitória (ex.: API indisponível). A AbacatePay reenvia.</summary>
    RetryLater
}

public sealed record WebhookOutcome(WebhookOutcomeKind Kind, string Outcome, string Message);

/// <summary>
/// Webhook da AbacatePay. O webhook é só um gatilho: o estado é confirmado em
/// GET /subscriptions/get e GET /subscriptions/checkouts/get antes de qualquer mudança.
/// Idempotência por Provider + EventId; eventos mais antigos que o último aplicado são ignorados;
/// transições passam pela SubscriptionStateMachine; tudo numa transação; e-mails depois do commit.
/// </summary>
public class AbacatePayWebhookService
{
    public const string ProviderName = "AbacatePay";

    public const string EventCompleted = "subscription.completed";
    public const string EventRenewed = "subscription.renewed";
    public const string EventPaymentFailed = "subscription.payment_failed";
    public const string EventCancelled = "subscription.cancelled";
    public const string EventPlanChanged = "subscription.plan_changed";

    private readonly AppDbContext _db;
    private readonly IPaymentProvider _provider;
    private readonly BillingCatalogService _catalog;
    private readonly PasswordSetupService _passwordSetup;
    private readonly IEmailService _email;
    private readonly IDateTimeProvider _clock;
    private readonly AbacatePayOptions _options;
    private readonly BillingOptions _billing;
    private readonly ILogger<AbacatePayWebhookService> _logger;

    public AbacatePayWebhookService(
        AppDbContext db,
        IPaymentProvider provider,
        BillingCatalogService catalog,
        PasswordSetupService passwordSetup,
        IEmailService email,
        IDateTimeProvider clock,
        IOptions<AbacatePayOptions> options,
        IOptions<BillingOptions> billing,
        ILogger<AbacatePayWebhookService> logger)
    {
        _db = db;
        _provider = provider;
        _catalog = catalog;
        _passwordSetup = passwordSetup;
        _email = email;
        _clock = clock;
        _options = options.Value;
        _billing = billing.Value;
        _logger = logger;
    }

    public async Task<WebhookOutcome> HandleAsync(string rawBody, CancellationToken cancellationToken = default)
    {
        JsonElement root;
        try
        {
            using var doc = JsonDocument.Parse(rawBody);
            root = doc.RootElement.Clone();
        }
        catch (JsonException)
        {
            return new WebhookOutcome(WebhookOutcomeKind.BadRequest, "invalid-json", "Payload inválido.");
        }

        var eventId = Extract(root, "id");
        var eventType = Extract(root, "event");
        if (string.IsNullOrWhiteSpace(eventId) || string.IsNullOrWhiteSpace(eventType))
            return new WebhookOutcome(WebhookOutcomeKind.BadRequest, "missing-id", "Evento sem id ou tipo.");

        _logger.LogInformation("Webhook AbacatePay recebido. EventId={EventId} Event={Event}", eventId, eventType);

        var existingLog = await _db.PaymentWebhookLogs.AsNoTracking()
            .FirstOrDefaultAsync(x => x.Provider == ProviderName && x.EventId == eventId, cancellationToken);
        if (existingLog?.ProcessedAt != null)
            return new WebhookOutcome(WebhookOutcomeKind.Ok, "duplicate", "Webhook já processado.");

        if (root.TryGetProperty("devMode", out var devModeEl)
            && devModeEl.ValueKind is JsonValueKind.True or JsonValueKind.False
            && devModeEl.GetBoolean() != _options.DevMode)
        {
            _logger.LogWarning("Webhook ignorado: devMode={DevMode} difere do ambiente configurado. EventId={EventId}", devModeEl.GetBoolean(), eventId);
            return await RecordOnlyAsync(eventId, eventType, root, rawBody, "ignored-devmode", cancellationToken);
        }

        if (eventType is not (EventCompleted or EventRenewed or EventPaymentFailed or EventCancelled))
        {
            // checkout.completed também chega na renovação; o acesso é concedido só pelos eventos subscription.*.
            return await RecordOnlyAsync(eventId, eventType, root, rawBody, "ignored", cancellationToken);
        }

        var subscription = await ResolveSubscriptionAsync(root, cancellationToken);
        if (subscription == null)
        {
            _logger.LogWarning("Webhook AbacatePay sem correlação local. EventId={EventId} Event={Event}", eventId, eventType);
            return await RecordOnlyAsync(eventId, eventType, root, rawBody, "uncorrelated", cancellationToken);
        }

        // Sem timestamp no payload não há como ordenar: aplica, mas não move o marcador de ordem.
        var payloadEventAt = ExtractEventTimestamp(root, eventType);
        var eventAt = payloadEventAt ?? _clock.UtcNow;
        if (payloadEventAt.HasValue && subscription.LastProviderEventAt.HasValue && eventAt < subscription.LastProviderEventAt.Value)
        {
            _logger.LogWarning("Webhook fora de ordem ignorado. EventId={EventId} EventAt={EventAt} Último={Last}", eventId, eventAt, subscription.LastProviderEventAt);
            return await RecordOnlyAsync(eventId, eventType, root, rawBody, "stale", cancellationToken);
        }

        // ---- Confirmação na API (fora da transação) ----
        var providerSubscriptionId = Extract(root, "data.subscription.id") ?? subscription.AbacatePaySubscriptionId;
        if (string.IsNullOrWhiteSpace(providerSubscriptionId))
        {
            await RaiseIncidentAsync("Webhook AbacatePay sem id de assinatura", $"Evento {eventType} ({eventId}) para a assinatura local {subscription.Id} sem data.subscription.id. Nada foi alterado.", SecurityIncidentSeverity.Medium, cancellationToken);
            return await RecordOnlyAsync(eventId, eventType, root, rawBody, "unconfirmed", cancellationToken);
        }

        ProviderSubscriptionDetails? confirmed;
        ProviderCheckoutDetails? checkout = null;
        try
        {
            confirmed = await _provider.GetSubscriptionAsync(providerSubscriptionId, cancellationToken);
            var checkoutId = Extract(root, "data.checkout.id");
            if (eventType == EventCompleted && !string.IsNullOrWhiteSpace(checkoutId))
                checkout = await _provider.GetSubscriptionCheckoutAsync(checkoutId, cancellationToken);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Falha ao confirmar evento {EventId} na API da AbacatePay. Será reenviado.", eventId);
            return new WebhookOutcome(WebhookOutcomeKind.RetryLater, "provider-unavailable", "Confirmação indisponível.");
        }

        if (confirmed == null)
        {
            await RaiseIncidentAsync("Webhook AbacatePay não confirmado", $"Evento {eventType} ({eventId}) cita a assinatura {providerSubscriptionId}, que não existe na API. Nada foi alterado.", SecurityIncidentSeverity.High, cancellationToken);
            return await RecordOnlyAsync(eventId, eventType, root, rawBody, "unconfirmed", cancellationToken);
        }

        var check = ValidateAgainstProvider(subscription, eventType, confirmed, checkout);
        if (check.RetryLater)
            return new WebhookOutcome(WebhookOutcomeKind.RetryLater, "not-yet-confirmed", check.Reason);
        if (!check.Ok)
        {
            await RaiseIncidentAsync(check.IncidentTitle!, $"Evento {eventType} ({eventId}), assinatura local {subscription.Id}, provider {providerSubscriptionId}: {check.Reason}. Assinatura NÃO alterada.", SecurityIncidentSeverity.High, cancellationToken);
            _logger.LogCritical("Webhook rejeitado: {Reason}. EventId={EventId} Subscription={SubscriptionId}", check.Reason, eventId, subscription.Id);
            return await RecordOnlyAsync(eventId, eventType, root, rawBody, "rejected", cancellationToken);
        }

        // ---- Aplicação (transação única) ----
        var afterCommit = new List<Func<Task>>();
        string outcome;
        await using (var tx = await _db.Database.BeginTransactionAsync(cancellationToken))
        {
            var log = await _db.PaymentWebhookLogs.FirstOrDefaultAsync(x => x.Provider == ProviderName && x.EventId == eventId, cancellationToken);
            if (log == null)
            {
                log = NewLog(eventId, eventType, root, rawBody);
                _db.PaymentWebhookLogs.Add(log);
                try
                {
                    await _db.SaveChangesAsync(cancellationToken);
                }
                catch (DbUpdateException)
                {
                    await tx.RollbackAsync(cancellationToken);
                    return new WebhookOutcome(WebhookOutcomeKind.Ok, "duplicate", "Webhook já processado.");
                }
            }
            else if (log.ProcessedAt != null)
            {
                await tx.RollbackAsync(cancellationToken);
                return new WebhookOutcome(WebhookOutcomeKind.Ok, "duplicate", "Webhook já processado.");
            }

            var sub = await _db.TrainerSubscriptions
                .Include(s => s.PlatformPlan)
                .Include(s => s.Trainer).ThenInclude(t => t.User)
                .Include(s => s.ScheduledPlanBillingOption)
                .FirstAsync(s => s.Id == subscription.Id, cancellationToken);

            if (payloadEventAt.HasValue && sub.LastProviderEventAt.HasValue && eventAt < sub.LastProviderEventAt.Value)
            {
                outcome = "stale";
            }
            else
            {
                sub.AbacatePaySubscriptionId ??= providerSubscriptionId;
                outcome = eventType switch
                {
                    EventCompleted => await ApplyCompletedAsync(sub, root, eventAt, confirmed, afterCommit, cancellationToken),
                    EventRenewed => await ApplyRenewedAsync(sub, root, eventAt, confirmed, afterCommit, cancellationToken),
                    EventCancelled => ApplyCancelled(sub, eventAt, afterCommit),
                    EventPaymentFailed => await ApplyPaymentFailedAsync(sub, root, cancellationToken),
                    _ => "ignored"
                };
                if (payloadEventAt.HasValue && outcome is not ("rejected-state" or "noop"))
                    sub.LastProviderEventAt = sub.LastProviderEventAt.HasValue && sub.LastProviderEventAt > eventAt ? sub.LastProviderEventAt : eventAt;
            }

            log.ProcessedAt = _clock.UtcNow;
            log.Outcome = outcome;
            await _db.SaveChangesAsync(cancellationToken);
            await tx.CommitAsync(cancellationToken);
        }

        foreach (var action in afterCommit)
        {
            try { await action(); }
            catch (Exception ex) { _logger.LogError(ex, "Ação pós-webhook falhou. EventId={EventId}", eventId); }
        }

        _logger.LogInformation("Webhook AbacatePay aplicado. EventId={EventId} Event={Event} Outcome={Outcome} Subscription={SubscriptionId}", eventId, eventType, outcome, subscription.Id);
        return new WebhookOutcome(WebhookOutcomeKind.Ok, outcome, "Webhook processado.");
    }

    private sealed record ProviderCheck(bool Ok, bool RetryLater, string Reason, string? IncidentTitle);

    private ProviderCheck ValidateAgainstProvider(TrainerSubscription sub, string eventType, ProviderSubscriptionDetails confirmed, ProviderCheckoutDetails? checkout)
    {
        var status = confirmed.Status;
        switch (eventType)
        {
            case EventCompleted:
            case EventRenewed:
            {
                if (status == "PENDING") return new ProviderCheck(false, true, "Assinatura ainda PENDING na API.", null);
                if (status != "ACTIVE") return new ProviderCheck(false, false, $"API informa status {status}, não ACTIVE", "Webhook de pagamento não confirmado pela API");

                var accepted = AcceptedAmounts(sub);
                if (confirmed.AmountInCents is not int amount || !accepted.Contains(amount))
                    return new ProviderCheck(false, false, $"valor da assinatura na API ({confirmed.AmountInCents?.ToString() ?? "nulo"}) diferente do contratado ({string.Join("/", accepted)})", "Valor pago divergente do esperado");

                if (eventType == EventCompleted && checkout != null)
                {
                    if (checkout.Status != "PAID")
                        return new ProviderCheck(false, checkout.Status == "PENDING", $"checkout com status {checkout.Status}", "Checkout não pago");
                    var paid = checkout.PaidAmountInCents ?? checkout.AmountInCents;
                    if (paid is not int paidAmount || !accepted.Contains(paidAmount))
                        return new ProviderCheck(false, false, $"valor pago no checkout ({paid?.ToString() ?? "nulo"}) diferente do contratado ({string.Join("/", accepted)})", "Valor pago divergente do esperado");
                    if (!string.IsNullOrWhiteSpace(sub.ProviderProductId) && checkout.ProductIds.Count > 0 && !checkout.ProductIds.Contains(sub.ProviderProductId))
                        return new ProviderCheck(false, false, $"produto do checkout ({string.Join(",", checkout.ProductIds)}) diferente do contratado ({sub.ProviderProductId})", "Produto pago divergente do esperado");
                }
                return new ProviderCheck(true, false, "ok", null);
            }
            case EventCancelled:
                return status == "CANCELLED"
                    ? new ProviderCheck(true, false, "ok", null)
                    : new ProviderCheck(false, false, $"API informa status {status}, não CANCELLED", "Cancelamento não confirmado pela API");
            default:
                return new ProviderCheck(true, false, "ok", null);
        }
    }

    private static HashSet<int> AcceptedAmounts(TrainerSubscription sub)
    {
        var set = new HashSet<int> { sub.ContractedPriceInCents ?? sub.FinalAmountInCents };
        if (sub.ScheduledPlanBillingOption != null) set.Add(sub.ScheduledPlanBillingOption.FinalPriceInCents);
        return set;
    }

    private async Task<string> ApplyCompletedAsync(TrainerSubscription sub, JsonElement root, DateTime eventAt, ProviderSubscriptionDetails confirmed, List<Func<Task>> afterCommit, CancellationToken cancellationToken)
    {
        if (sub.Status == TrainerSubscriptionStatus.Active) return "noop";
        if (sub.Status is not (TrainerSubscriptionStatus.Pending or TrainerSubscriptionStatus.Abandoned))
        {
            _logger.LogWarning("subscription.completed ignorado: assinatura {SubscriptionId} está {Status}. Só uma nova assinatura reativa.", sub.Id, sub.Status);
            return "rejected-state";
        }

        var now = _clock.UtcNow;
        var otherAccess = await _db.TrainerSubscriptions
            .Where(s => s.TrainerId == sub.TrainerId && s.Id != sub.Id && s.Id != sub.ReplacesSubscriptionId)
            .Where(SubscriptionRules.HasAccess(now, _billing.GracePeriodDays))
            .AnyAsync(cancellationToken);
        if (otherAccess)
        {
            SubscriptionStateMachine.TryTransition(sub, TrainerSubscriptionStatus.Canceled, now);
            sub.LastPaymentStatus = "paid-duplicate";
            var providerId = confirmed.Id;
            _db.SecurityIncidents.Add(new SecurityIncident
            {
                Title = "Assinatura duplicada paga",
                Description = $"Trainer {sub.TrainerId} pagou a assinatura {sub.Id} ({providerId}) já tendo outra ativa. A recorrência foi cancelada na AbacatePay; avaliar estorno manual.",
                Severity = SecurityIncidentSeverity.High
            });
            afterCommit.Add(() => _provider.CancelSubscriptionAsync(providerId, CancellationToken.None));
            return "rejected-duplicate";
        }

        Guid? replacedId = sub.ReplacesSubscriptionId;
        TrainerSubscription? replaced = replacedId.HasValue
            ? await _db.TrainerSubscriptions.FirstOrDefaultAsync(s => s.Id == replacedId.Value, cancellationToken)
            : null;

        SubscriptionStateMachine.TryTransition(sub, TrainerSubscriptionStatus.Active, now);
        sub.StartDate = eventAt;
        // Desfazer cancelamento: cobra agora e soma o período que ainda restava da assinatura antiga.
        sub.EndDate = replaced != null
            ? SubscriptionRules.AddCycle(replaced.EndDate > eventAt ? replaced.EndDate : eventAt, sub.BillingCycle)
            : SubscriptionRules.AddCycle(eventAt, sub.BillingCycle);
        sub.LastPaymentStatus = "paid";
        sub.CancelAtPeriodEnd = false;

        if (replaced != null && replaced.Status is TrainerSubscriptionStatus.Active or TrainerSubscriptionStatus.PastDue)
        {
            SubscriptionStateMachine.TryTransition(replaced, TrainerSubscriptionStatus.Canceled, now);
            replaced.CancelAtPeriodEnd = true;
        }

        var paymentId = Extract(root, "data.payment.id");
        var payment = await _db.TrainerPayments
            .Where(p => p.TrainerSubscriptionId == sub.Id && p.Status == PaymentStatus.Pending)
            .OrderByDescending(p => p.CreatedAt)
            .FirstOrDefaultAsync(cancellationToken);
        if (payment == null)
        {
            payment = new TrainerPayment { TrainerId = sub.TrainerId, TrainerSubscriptionId = sub.Id, Provider = ProviderName };
            _db.TrainerPayments.Add(payment);
        }
        payment.Status = PaymentStatus.Approved;
        payment.Amount = (confirmed.AmountInCents ?? sub.ContractedPriceInCents ?? sub.FinalAmountInCents) / 100m;
        payment.PaidAt = eventAt;
        payment.ProviderPaymentId = paymentId ?? payment.ProviderPaymentId;
        payment.ProviderSubscriptionId = sub.AbacatePaySubscriptionId;
        payment.UpdatedAt = now;

        await TryRedeemCouponAsync(sub, payment, cancellationToken);
        var userToActivate = await AdvanceOnboardingAsync(sub, cancellationToken);

        var email = sub.Trainer.User.Email;
        var name = sub.Trainer.User.Name;
        var planName = sub.PlatformPlan.Name;
        var amount = sub.ContractedPriceInCents ?? sub.FinalAmountInCents;
        var endDate = sub.EndDate;
        if (userToActivate != null)
            afterCommit.Add(() => _passwordSetup.GenerateAndSendSetupTokenAsync(userToActivate, planName, isStudent: false));
        afterCommit.Add(() => _email.SendPaymentConfirmedAsync(email, name, planName, amount, endDate));
        return "applied";
    }

    private async Task<string> ApplyRenewedAsync(TrainerSubscription sub, JsonElement root, DateTime eventAt, ProviderSubscriptionDetails confirmed, List<Func<Task>> afterCommit, CancellationToken cancellationToken)
    {
        var paymentId = Extract(root, "data.payment.id");
        if (!string.IsNullOrWhiteSpace(paymentId)
            && await _db.TrainerPayments.AnyAsync(p => p.TrainerSubscriptionId == sub.Id && p.ProviderPaymentId == paymentId && p.Status == PaymentStatus.Approved, cancellationToken))
            return "noop";

        if (!SubscriptionStateMachine.CanTransition(sub.Status, TrainerSubscriptionStatus.Active))
        {
            _logger.LogWarning("subscription.renewed ignorado: assinatura {SubscriptionId} está {Status}.", sub.Id, sub.Status);
            return "rejected-state";
        }

        var now = _clock.UtcNow;
        if (sub.CancelAtPeriodEnd)
        {
            _db.SecurityIncidents.Add(new SecurityIncident
            {
                Title = "Renovação cobrada após cancelamento",
                Description = $"A assinatura {sub.Id} ({sub.AbacatePaySubscriptionId}) foi renovada na AbacatePay apesar do cancelamento agendado. O período foi estendido; avaliar estorno.",
                Severity = SecurityIncidentSeverity.Medium
            });
        }

        // Troca de plano agendada (change-plan) aplicada pela AbacatePay nesta renovação.
        if (sub.ScheduledPlanBillingOption != null && confirmed.AmountInCents == sub.ScheduledPlanBillingOption.FinalPriceInCents
            && confirmed.AmountInCents != (sub.ContractedPriceInCents ?? sub.FinalAmountInCents))
        {
            var target = sub.ScheduledPlanBillingOption;
            var targetPlan = await _db.PlatformPlans.FirstAsync(p => p.Id == target.PlatformPlanId, cancellationToken);
            sub.PlatformPlanId = target.PlatformPlanId;
            sub.PlatformPlan = targetPlan;
            sub.PlanBillingOptionId = target.Id;
            sub.ProviderProductId = _catalog.ResolveProductId(target, targetPlan.Code) ?? sub.ProviderProductId;
            sub.ContractedPriceInCents = target.FinalPriceInCents;
            sub.FinalAmountInCents = target.FinalPriceInCents;
            sub.BaseAmountInCents = target.BasePriceInCents;
            sub.CycleDiscountAmountInCents = target.BasePriceInCents - target.FinalPriceInCents;
            sub.ScheduledPlanBillingOptionId = null;
            sub.ScheduledPlanBillingOption = null;
            sub.ScheduledChangeRequestedAt = null;
            _logger.LogInformation("Troca de plano aplicada na renovação. Subscription={SubscriptionId} NovoPlano={Plan}", sub.Id, targetPlan.Code);
        }

        var periodBase = sub.EndDate > eventAt ? sub.EndDate : eventAt;
        SubscriptionStateMachine.TryTransition(sub, TrainerSubscriptionStatus.Active, now);
        sub.EndDate = SubscriptionRules.AddCycle(periodBase, sub.BillingCycle);
        sub.LastPaymentStatus = "paid";

        var amount = confirmed.AmountInCents ?? sub.ContractedPriceInCents ?? sub.FinalAmountInCents;
        _db.TrainerPayments.Add(new TrainerPayment
        {
            TrainerId = sub.TrainerId,
            TrainerSubscriptionId = sub.Id,
            Amount = amount / 100m,
            Status = PaymentStatus.Approved,
            Provider = ProviderName,
            ProviderPaymentId = paymentId,
            ProviderSubscriptionId = sub.AbacatePaySubscriptionId,
            AbacatePayCheckoutId = Extract(root, "data.checkout.id"),
            PaidAt = eventAt
        });

        var email = sub.Trainer.User.Email;
        var name = sub.Trainer.User.Name;
        var planName = sub.PlatformPlan.Name;
        var endDate = sub.EndDate;
        afterCommit.Add(() => _email.SendPaymentConfirmedAsync(email, name, planName, amount, endDate));
        return "applied";
    }

    private string ApplyCancelled(TrainerSubscription sub, DateTime eventAt, List<Func<Task>> afterCommit)
    {
        var now = _clock.UtcNow;
        switch (sub.Status)
        {
            case TrainerSubscriptionStatus.Pending:
            case TrainerSubscriptionStatus.Abandoned:
                SubscriptionStateMachine.TryTransition(sub, TrainerSubscriptionStatus.Canceled, now);
                return "applied";
            case TrainerSubscriptionStatus.Active:
            case TrainerSubscriptionStatus.PastDue:
                // Acesso continua até o fim do período pago; o job muda para Canceled no EndDate.
                var requestedByUs = sub.CancelRequestedAt.HasValue;
                sub.CancelAtPeriodEnd = true;
                sub.CancelRequestedAt ??= eventAt;
                sub.UpdatedAt = now;
                if (!requestedByUs)
                {
                    var email = sub.Trainer.User.Email;
                    var name = sub.Trainer.User.Name;
                    var planName = sub.PlatformPlan.Name;
                    var endDate = sub.EndDate;
                    afterCommit.Add(() => _email.SendCancellationScheduledAsync(email, name, planName, endDate));
                }
                return "applied";
            default:
                return "noop";
        }
    }

    private async Task<string> ApplyPaymentFailedAsync(TrainerSubscription sub, JsonElement root, CancellationToken cancellationToken)
    {
        // Informativo: o acesso segue a carência (job diário), não o evento.
        sub.LastPaymentStatus = "failed";
        sub.UpdatedAt = _clock.UtcNow;
        var paymentId = Extract(root, "data.payment.id");
        if (string.IsNullOrWhiteSpace(paymentId)
            || !await _db.TrainerPayments.AnyAsync(p => p.TrainerSubscriptionId == sub.Id && p.ProviderPaymentId == paymentId, cancellationToken))
        {
            _db.TrainerPayments.Add(new TrainerPayment
            {
                TrainerId = sub.TrainerId,
                TrainerSubscriptionId = sub.Id,
                Amount = (sub.ContractedPriceInCents ?? sub.FinalAmountInCents) / 100m,
                Status = PaymentStatus.Rejected,
                Provider = ProviderName,
                ProviderPaymentId = paymentId,
                ProviderSubscriptionId = sub.AbacatePaySubscriptionId
            });
        }
        return "applied";
    }

    private async Task TryRedeemCouponAsync(TrainerSubscription subscription, TrainerPayment payment, CancellationToken cancellationToken)
    {
        if (!_billing.CouponsEnabled) return;
        if (string.IsNullOrWhiteSpace(subscription.CouponCodeApplied) || subscription.CouponDiscountAmountInCents <= 0) return;

        var code = subscription.CouponCodeApplied.ToUpper();
        var coupon = await _db.DiscountCoupons.FirstOrDefaultAsync(c => c.Code.ToUpper() == code, cancellationToken);
        if (coupon == null) return;
        if (await _db.DiscountCouponRedemptions.AnyAsync(r => r.CouponId == coupon.Id && r.SubscriptionId == subscription.Id, cancellationToken)) return;
        if (coupon.MaxUsesTotal.HasValue && coupon.CurrentUses >= coupon.MaxUsesTotal.Value)
        {
            _logger.LogWarning("Cupom sem saldo no resgate final. Coupon={Coupon} Subscription={SubscriptionId}", coupon.Code, subscription.Id);
            return;
        }
        _db.DiscountCouponRedemptions.Add(new DiscountCouponRedemption
        {
            CouponId = coupon.Id,
            TrainerId = subscription.TrainerId,
            SubscriptionId = subscription.Id,
            PaymentId = payment.Id,
            RedeemedAt = _clock.UtcNow,
            DiscountAmountInCents = subscription.CouponDiscountAmountInCents
        });
        coupon.CurrentUses += 1;
        coupon.UpdatedAt = _clock.UtcNow;
    }

    /// <summary>Avança o onboarding e ativa o usuário. Retorna o usuário que precisa receber o link de senha (após o commit).</summary>
    private async Task<User?> AdvanceOnboardingAsync(TrainerSubscription subscription, CancellationToken cancellationToken)
    {
        User? userToActivate = null;
        var user = subscription.Trainer.User;
        if (!user.IsActive)
        {
            user.IsActive = true;
            user.UpdatedAt = _clock.UtcNow;
            userToActivate = user;
        }

        if (!subscription.TrainerOnboardingId.HasValue) return userToActivate;
        var onboarding = await _db.TrainerOnboardings.FirstOrDefaultAsync(x => x.Id == subscription.TrainerOnboardingId.Value, cancellationToken);
        if (onboarding == null || onboarding.Status is OnboardingStatus.Canceled or OnboardingStatus.Completed) return userToActivate;

        onboarding.CreatedTrainerId ??= subscription.TrainerId;
        onboarding.CreatedUserId ??= user.Id;
        onboarding.Status = OnboardingStatus.Completed;
        onboarding.UpdatedAt = _clock.UtcNow;
        return userToActivate;
    }

    private async Task<TrainerSubscription?> ResolveSubscriptionAsync(JsonElement root, CancellationToken cancellationToken)
    {
        var query = _db.TrainerSubscriptions.AsNoTracking().Include(s => s.ScheduledPlanBillingOption);

        if (Guid.TryParse(Extract(root, "data.metadata.trainerSubscriptionId") ?? Extract(root, "data.checkout.metadata.trainerSubscriptionId"), out var localId))
        {
            var sub = await query.FirstOrDefaultAsync(x => x.Id == localId, cancellationToken);
            if (sub != null) return sub;
        }

        var providerSubscriptionId = Extract(root, "data.subscription.id");
        if (!string.IsNullOrWhiteSpace(providerSubscriptionId))
        {
            var sub = await query.Where(x => x.AbacatePaySubscriptionId == providerSubscriptionId)
                .OrderByDescending(x => x.CreatedAt).FirstOrDefaultAsync(cancellationToken);
            if (sub != null) return sub;
        }

        var checkoutId = Extract(root, "data.checkout.id") ?? Extract(root, "data.subscription.checkoutId");
        if (!string.IsNullOrWhiteSpace(checkoutId))
        {
            var sub = await query.Where(x => x.AbacatePayCheckoutId == checkoutId)
                .OrderByDescending(x => x.CreatedAt).FirstOrDefaultAsync(cancellationToken);
            if (sub != null) return sub;
        }

        var externalId = Extract(root, "data.checkout.externalId") ?? Extract(root, "data.externalId");
        if (!string.IsNullOrWhiteSpace(externalId))
        {
            var last = externalId.Split(':', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).LastOrDefault();
            if (Guid.TryParse(last, out var subId))
                return await query.FirstOrDefaultAsync(x => x.Id == subId, cancellationToken);
        }
        return null;
    }

    private async Task<WebhookOutcome> RecordOnlyAsync(string eventId, string eventType, JsonElement root, string rawBody, string outcome, CancellationToken cancellationToken)
    {
        var log = await _db.PaymentWebhookLogs.FirstOrDefaultAsync(x => x.Provider == ProviderName && x.EventId == eventId, cancellationToken);
        if (log == null)
        {
            log = NewLog(eventId, eventType, root, rawBody);
            _db.PaymentWebhookLogs.Add(log);
        }
        log.ProcessedAt = _clock.UtcNow;
        log.Outcome = outcome;
        try
        {
            await _db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException)
        {
            return new WebhookOutcome(WebhookOutcomeKind.Ok, "duplicate", "Webhook já processado.");
        }
        return new WebhookOutcome(WebhookOutcomeKind.Ok, outcome, "Webhook registrado.");
    }

    private PaymentWebhookLog NewLog(string eventId, string eventType, JsonElement root, string rawBody) => new()
    {
        Provider = ProviderName,
        EventId = eventId,
        Type = eventType,
        ResourceId = Extract(root, "data.subscription.id") ?? Extract(root, "data.checkout.id"),
        RawPayload = rawBody
    };

    private async Task RaiseIncidentAsync(string title, string description, SecurityIncidentSeverity severity, CancellationToken cancellationToken)
    {
        _db.SecurityIncidents.Add(new SecurityIncident { Title = title, Description = description, Severity = severity });
        await _db.SaveChangesAsync(cancellationToken);
    }

    private static DateTime? ExtractEventTimestamp(JsonElement root, string eventType)
    {
        string?[] candidates = eventType == EventCancelled
            ? [Extract(root, "data.subscription.canceledAt"), Extract(root, "data.subscription.updatedAt")]
            : [Extract(root, "data.payment.createdAt"), Extract(root, "data.subscription.updatedAt"), Extract(root, "data.checkout.updatedAt")];
        foreach (var value in candidates)
        {
            if (!string.IsNullOrWhiteSpace(value)
                && DateTimeOffset.TryParse(value, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var parsed))
                return parsed.UtcDateTime;
        }
        return null;
    }

    private static string? Extract(JsonElement payload, string path)
    {
        var current = payload;
        foreach (var p in path.Split('.', StringSplitOptions.RemoveEmptyEntries))
        {
            if (current.ValueKind != JsonValueKind.Object || !current.TryGetProperty(p, out current)) return null;
        }
        return current.ValueKind switch
        {
            JsonValueKind.String => current.GetString(),
            JsonValueKind.Null or JsonValueKind.Undefined => null,
            _ => current.ToString()
        };
    }
}
