using System.Security.Cryptography;
using System.Text;
using FitPlatform.Application.DTOs.Subscription;
using FitPlatform.Application.Interfaces;
using FitPlatform.Domain.Constants;
using FitPlatform.Domain.Entities;
using FitPlatform.Domain.Enums;
using FitPlatform.Infrastructure.Billing;
using FitPlatform.Infrastructure.Services;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace FitPlatform.Tests.Billing;

public class WebhookTests
{
    private static async Task<(BillingTestHarness H, TrainerSubscription Sub)> PendingCheckoutAsync(string planCode = PlanCodes.Pro, BillingFrequency cycle = BillingFrequency.Monthly)
    {
        var h = new BillingTestHarness();
        await h.SeedCatalogAsync();
        var trainer = await h.CreateTrainerAsync();
        var (plan, _) = await h.GetOptionAsync(planCode, cycle);
        var result = await h.Payments().CreateSubscriptionAsync(trainer.Id, new CreateSubscriptionRequest { PlatformPlanId = plan.Id, BillingCycle = cycle });
        Assert.True(result.Success, result.Message);
        return (h, await h.Db.TrainerSubscriptions.SingleAsync());
    }

    private static async Task<TrainerSubscription> ReloadAsync(BillingTestHarness h, Guid id)
    {
        await using var db = h.NewContext();
        return await db.TrainerSubscriptions.AsNoTracking().SingleAsync(s => s.Id == id);
    }

    // ---------- Validação de origem (C1) ----------

    private static HttpRequest Request(string body, string? secret, string? signature, string? querySecret = null)
    {
        var ctx = new DefaultHttpContext();
        if (secret != null) ctx.Request.Headers["X-Webhook-Secret"] = secret;
        if (signature != null) ctx.Request.Headers["X-Webhook-Signature"] = signature;
        if (querySecret != null) ctx.Request.QueryString = new QueryString("?webhookSecret=" + querySecret);
        return ctx.Request;
    }

    private static string Sign(string body, string key)
    {
        using var hmac = new HMACSHA256(Encoding.UTF8.GetBytes(key));
        return Convert.ToBase64String(hmac.ComputeHash(Encoding.UTF8.GetBytes(body)));
    }

    private static AbacatePayWebhookValidator Validator(string secret = BillingTestHarness.WebhookSecret, string key = BillingTestHarness.WebhookPublicKey)
        => new(Options.Create(new FitPlatform.Application.Configuration.AbacatePayOptions { WebhookSecret = secret, WebhookPublicKey = key }));

    [Fact]
    public void Validator_AcceptsCorrectSecretAndSignature()
    {
        const string body = """{"id":"evt_1","event":"subscription.completed"}""";
        Assert.Equal(WebhookValidationResult.Valid, Validator().Validate(Request(body, BillingTestHarness.WebhookSecret, Sign(body, BillingTestHarness.WebhookPublicKey)), body));
        Assert.Equal(WebhookValidationResult.Valid, Validator().Validate(Request(body, null, Sign(body, BillingTestHarness.WebhookPublicKey), BillingTestHarness.WebhookSecret), body));
    }

    [Fact]
    public void Validator_RejectsInvalidSecret()
    {
        const string body = """{"id":"evt_1"}""";
        Assert.Equal(WebhookValidationResult.InvalidSecret, Validator().Validate(Request(body, "wrong", Sign(body, BillingTestHarness.WebhookPublicKey)), body));
        Assert.Equal(WebhookValidationResult.InvalidSecret, Validator().Validate(Request(body, null, Sign(body, BillingTestHarness.WebhookPublicKey)), body));
    }

    [Fact]
    public void Validator_RejectsBadOrMissingSignature_AndTamperedBody()
    {
        const string body = """{"id":"evt_1","amount":5990}""";
        var signature = Sign(body, BillingTestHarness.WebhookPublicKey);
        Assert.Equal(WebhookValidationResult.InvalidSignature, Validator().Validate(Request(body, BillingTestHarness.WebhookSecret, null), body));
        Assert.Equal(WebhookValidationResult.InvalidSignature, Validator().Validate(Request(body, BillingTestHarness.WebhookSecret, Sign(body, "other-key")), body));
        const string tampered = """{"id":"evt_1","amount":1}""";
        Assert.Equal(WebhookValidationResult.InvalidSignature, Validator().Validate(Request(tampered, BillingTestHarness.WebhookSecret, signature), tampered));
    }

    [Fact]
    public void Validator_NotConfigured_NeverAccepts()
    {
        const string body = """{"id":"evt_1"}""";
        Assert.Equal(WebhookValidationResult.NotConfigured, Validator(secret: "").Validate(Request(body, "", Sign(body, BillingTestHarness.WebhookPublicKey)), body));
    }

    // ---------- Processamento ----------

    [Fact]
    public async Task Completed_ConfirmedByApi_ActivatesSubscription()
    {
        var (h, sub) = await PendingCheckoutAsync();
        await using var _ = h;
        var subsId = h.MarkCheckoutPaid(sub);

        var outcome = await h.Webhooks().HandleAsync(BillingTestHarness.CompletedEvent("evt_ok", sub, subsId, h.Clock.UtcNow));

        Assert.Equal(WebhookOutcomeKind.Ok, outcome.Kind);
        var after = await ReloadAsync(h, sub.Id);
        Assert.Equal(TrainerSubscriptionStatus.Active, after.Status);
        Assert.Equal(subsId, after.AbacatePaySubscriptionId);
        Assert.True(after.EndDate > h.Clock.UtcNow.AddDays(27));
        await using var db = h.NewContext();
        Assert.Equal(PaymentStatus.Approved, (await db.TrainerPayments.SingleAsync()).Status);
        Assert.Contains(h.Email.Sent, e => e.StartsWith("PaymentConfirmed:"));
    }

    [Fact]
    public async Task Duplicate_EventIsProcessedOnce()
    {
        var (h, sub) = await PendingCheckoutAsync();
        await using var _ = h;
        var subsId = h.MarkCheckoutPaid(sub);
        var body = BillingTestHarness.CompletedEvent("evt_dup", sub, subsId, h.Clock.UtcNow);

        var first = await h.Webhooks(h.NewContext()).HandleAsync(body);
        var second = await h.Webhooks(h.NewContext()).HandleAsync(body);

        Assert.NotEqual("duplicate", first.Outcome);
        Assert.Equal("duplicate", second.Outcome);
        await using var db = h.NewContext();
        Assert.Equal(1, await db.PaymentWebhookLogs.CountAsync(l => l.EventId == "evt_dup"));
        Assert.Equal(1, await db.TrainerPayments.CountAsync(p => p.Status == PaymentStatus.Approved));
    }

    [Fact]
    public async Task DivergentPaidAmount_RaisesIncidentAndDoesNotActivate()
    {
        var (h, sub) = await PendingCheckoutAsync();
        await using var _ = h;
        var subsId = h.MarkCheckoutPaid(sub, paidAmount: 100);

        var outcome = await h.Webhooks().HandleAsync(BillingTestHarness.CompletedEvent("evt_cheap", sub, subsId, h.Clock.UtcNow));

        Assert.Equal("rejected", outcome.Outcome);
        Assert.Equal(TrainerSubscriptionStatus.Pending, (await ReloadAsync(h, sub.Id)).Status);
        await using var db = h.NewContext();
        var incident = await db.SecurityIncidents.SingleAsync();
        Assert.Equal(SecurityIncidentSeverity.High, incident.Severity);
    }

    [Fact]
    public async Task DivergentProduct_RaisesIncidentAndDoesNotActivate()
    {
        var (h, sub) = await PendingCheckoutAsync();
        await using var _ = h;
        var subsId = h.MarkCheckoutPaid(sub);
        h.Provider.Checkouts[sub.AbacatePayCheckoutId!].ProductIds = ["prod_SOMETHING_ELSE"];

        var outcome = await h.Webhooks().HandleAsync(BillingTestHarness.CompletedEvent("evt_prod", sub, subsId, h.Clock.UtcNow));

        Assert.Equal("rejected", outcome.Outcome);
        Assert.Equal(TrainerSubscriptionStatus.Pending, (await ReloadAsync(h, sub.Id)).Status);
    }

    [Fact]
    public async Task ApiUnavailable_ReturnsRetryLater_AndChangesNothing()
    {
        var (h, sub) = await PendingCheckoutAsync();
        await using var _ = h;
        var subsId = h.MarkCheckoutPaid(sub);
        h.Provider.FailLookups = true;

        var outcome = await h.Webhooks().HandleAsync(BillingTestHarness.CompletedEvent("evt_retry", sub, subsId, h.Clock.UtcNow));

        Assert.Equal(WebhookOutcomeKind.RetryLater, outcome.Kind);
        Assert.Equal(TrainerSubscriptionStatus.Pending, (await ReloadAsync(h, sub.Id)).Status);
        await using var db = h.NewContext();
        Assert.False(await db.PaymentWebhookLogs.AnyAsync(l => l.EventId == "evt_retry" && l.ProcessedAt != null));

        // Reenvio da AbacatePay depois que a API volta: processa normalmente.
        h.Provider.FailLookups = false;
        var retry = await h.Webhooks(h.NewContext()).HandleAsync(BillingTestHarness.CompletedEvent("evt_retry", sub, subsId, h.Clock.UtcNow));
        Assert.Equal(WebhookOutcomeKind.Ok, retry.Kind);
        Assert.Equal(TrainerSubscriptionStatus.Active, (await ReloadAsync(h, sub.Id)).Status);
    }

    [Fact]
    public async Task ForgedEvent_SubscriptionUnknownToApi_IsNotApplied()
    {
        var (h, sub) = await PendingCheckoutAsync();
        await using var _ = h;
        // Ninguém pagou: o checkout continua PENDING e a assinatura citada não existe na API.
        var outcome = await h.Webhooks().HandleAsync(BillingTestHarness.CompletedEvent("evt_forged", sub, "subs_forged", h.Clock.UtcNow));

        Assert.Equal("unconfirmed", outcome.Outcome);
        Assert.Equal(TrainerSubscriptionStatus.Pending, (await ReloadAsync(h, sub.Id)).Status);
        await using var db = h.NewContext();
        Assert.True(await db.SecurityIncidents.AnyAsync());
    }

    [Fact]
    public async Task CheckoutStillPending_ReturnsRetryLater()
    {
        var (h, sub) = await PendingCheckoutAsync();
        await using var _ = h;
        var subsId = h.MarkCheckoutPaid(sub);
        h.Provider.Checkouts[sub.AbacatePayCheckoutId!].Status = "PENDING";

        var outcome = await h.Webhooks().HandleAsync(BillingTestHarness.CompletedEvent("evt_early", sub, subsId, h.Clock.UtcNow));

        Assert.Equal(WebhookOutcomeKind.RetryLater, outcome.Kind);
        Assert.Equal(TrainerSubscriptionStatus.Pending, (await ReloadAsync(h, sub.Id)).Status);
    }

    [Fact]
    public async Task OutOfOrder_OlderEventAfterNewer_IsIgnored()
    {
        await using var h = new BillingTestHarness();
        await h.SeedCatalogAsync();
        var trainer = await h.CreateTrainerAsync();
        var sub = await h.AddActiveSubscriptionAsync(trainer, PlanCodes.Pro);
        var t0 = h.Clock.UtcNow;

        // Chega primeiro o cancelamento (t0+2h), depois um renewed antigo (t0+1h).
        h.Provider.Subscriptions[sub.AbacatePaySubscriptionId!].Status = "CANCELLED";
        var cancel = await h.Webhooks(h.NewContext()).HandleAsync(BillingTestHarness.SubscriptionEvent("evt_c", "subscription.cancelled", sub.AbacatePaySubscriptionId!, t0.AddHours(2)));
        Assert.Equal(WebhookOutcomeKind.Ok, cancel.Kind);

        h.Provider.Subscriptions[sub.AbacatePaySubscriptionId!].Status = "ACTIVE";
        var stale = await h.Webhooks(h.NewContext()).HandleAsync(BillingTestHarness.SubscriptionEvent("evt_r_old", "subscription.renewed", sub.AbacatePaySubscriptionId!, t0.AddHours(1)));

        Assert.Equal("stale", stale.Outcome);
        var after = await ReloadAsync(h, sub.Id);
        Assert.True(after.CancelAtPeriodEnd);
        Assert.Equal(sub.EndDate, after.EndDate);
    }

    [Fact]
    public async Task CompletedAfterCancelled_DoesNotReactivate()
    {
        var (h, sub) = await PendingCheckoutAsync();
        await using var _ = h;
        var subsId = h.MarkCheckoutPaid(sub);
        var t0 = h.Clock.UtcNow;

        h.Provider.Subscriptions[subsId].Status = "CANCELLED";
        var cancel = await h.Webhooks(h.NewContext()).HandleAsync(
            BillingTestHarness.SubscriptionEvent("evt_cancel", "subscription.cancelled", subsId, t0) .Replace("\"data\":{", $"\"data\":{{\"checkout\":{{\"externalId\":\"trainer:{sub.TrainerId}:sub:{sub.Id}\"}},"));
        Assert.Equal(WebhookOutcomeKind.Ok, cancel.Kind);
        Assert.Equal(TrainerSubscriptionStatus.Canceled, (await ReloadAsync(h, sub.Id)).Status);

        // Um completed (mesmo que mais novo e confirmado) não pode tirar a assinatura de Canceled.
        h.Provider.Subscriptions[subsId].Status = "ACTIVE";
        var completed = await h.Webhooks(h.NewContext()).HandleAsync(BillingTestHarness.CompletedEvent("evt_late", sub, subsId, t0.AddMinutes(5)));

        Assert.Equal("rejected-state", completed.Outcome);
        Assert.Equal(TrainerSubscriptionStatus.Canceled, (await ReloadAsync(h, sub.Id)).Status);
    }

    [Fact]
    public async Task Renewed_ExtendsPeriodOnce_AndRegistersPayment()
    {
        await using var h = new BillingTestHarness();
        await h.SeedCatalogAsync();
        var trainer = await h.CreateTrainerAsync();
        var sub = await h.AddActiveSubscriptionAsync(trainer, PlanCodes.Essencial, endDate: h.Clock.UtcNow.AddHours(-2));
        sub.Status = TrainerSubscriptionStatus.PastDue;
        await h.Db.SaveChangesAsync();

        var body = BillingTestHarness.SubscriptionEvent("evt_ren", "subscription.renewed", sub.AbacatePaySubscriptionId!, h.Clock.UtcNow, "pay_ren_1");
        await h.Webhooks(h.NewContext()).HandleAsync(body);
        await h.Webhooks(h.NewContext()).HandleAsync(body);

        var after = await ReloadAsync(h, sub.Id);
        Assert.Equal(TrainerSubscriptionStatus.Active, after.Status);
        Assert.InRange(after.EndDate, h.Clock.UtcNow.AddDays(27), h.Clock.UtcNow.AddDays(32));
        await using var db = h.NewContext();
        Assert.Equal(1, await db.TrainerPayments.CountAsync(p => p.TrainerSubscriptionId == sub.Id && p.Status == PaymentStatus.Approved));
    }

    [Fact]
    public async Task Renewed_WithDivergentAmount_IsRejected()
    {
        await using var h = new BillingTestHarness();
        await h.SeedCatalogAsync();
        var trainer = await h.CreateTrainerAsync();
        var sub = await h.AddActiveSubscriptionAsync(trainer, PlanCodes.Pro);
        h.Provider.Subscriptions[sub.AbacatePaySubscriptionId!].AmountInCents = 990;

        var outcome = await h.Webhooks().HandleAsync(BillingTestHarness.SubscriptionEvent("evt_r", "subscription.renewed", sub.AbacatePaySubscriptionId!, h.Clock.UtcNow));

        Assert.Equal("rejected", outcome.Outcome);
        Assert.Equal(sub.EndDate, (await ReloadAsync(h, sub.Id)).EndDate);
    }

    [Fact]
    public async Task InvalidPayload_ReturnsBadRequest()
    {
        await using var h = new BillingTestHarness();
        Assert.Equal(WebhookOutcomeKind.BadRequest, (await h.Webhooks().HandleAsync("not json")).Kind);
        Assert.Equal(WebhookOutcomeKind.BadRequest, (await h.Webhooks().HandleAsync("""{"event":"subscription.completed"}""")).Kind);
    }

    [Fact]
    public async Task DevModeMismatch_IsIgnored()
    {
        var (h, sub) = await PendingCheckoutAsync();
        await using var _ = h;
        var subsId = h.MarkCheckoutPaid(sub);
        h.AbacateOptions.DevMode = false; // produção recebendo evento de sandbox

        var outcome = await h.Webhooks().HandleAsync(BillingTestHarness.CompletedEvent("evt_dev", sub, subsId, h.Clock.UtcNow));

        Assert.Equal("ignored-devmode", outcome.Outcome);
        Assert.Equal(TrainerSubscriptionStatus.Pending, (await ReloadAsync(h, sub.Id)).Status);
    }
}
