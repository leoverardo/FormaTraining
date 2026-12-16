using System.Collections.Concurrent;
using FitPlatform.Application.Configuration;
using FitPlatform.Application.DTOs.Payment;
using FitPlatform.Application.Interfaces;
using FitPlatform.Domain.Constants;
using FitPlatform.Domain.Entities;
using FitPlatform.Domain.Enums;
using FitPlatform.Infrastructure.Billing;
using FitPlatform.Infrastructure.Data;
using FitPlatform.Infrastructure.Seed;
using FitPlatform.Infrastructure.Services;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.EntityFrameworkCore.Storage;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;

namespace FitPlatform.Tests.Billing;

public sealed class FakeClock : IDateTimeProvider
{
    public FakeClock(DateTime utcNow) => UtcNow = utcNow;
    public DateTime UtcNow { get; set; }
    public DateTime LocalNow => UtcNow.AddHours(-3);
    public DateTime LocalDate => LocalNow.Date;
    public void Advance(TimeSpan by) => UtcNow = UtcNow.Add(by);
}

public sealed class RecordingEmailService : IEmailService
{
    public ConcurrentQueue<string> Sent { get; } = new();
    public Task SendPasswordSetupAsync(string toEmail, string toName, string setupLink, string planName) { Sent.Enqueue("PasswordSetup:" + toEmail); return Task.CompletedTask; }
    public Task SendStudentWelcomeAsync(string toEmail, string studentName, string trainerBrand, string setupLink) { Sent.Enqueue("StudentWelcome:" + toEmail); return Task.CompletedTask; }
    public Task SendPasswordResetAsync(string toEmail, string toName, string resetLink) { Sent.Enqueue("PasswordReset:" + toEmail); return Task.CompletedTask; }
    public Task SendPaymentConfirmedAsync(string toEmail, string toName, string planName, int amountInCents, DateTime paidUntilUtc) { Sent.Enqueue("PaymentConfirmed:" + toEmail); return Task.CompletedTask; }
    public Task SendPaymentPendingAsync(string toEmail, string toName, string planName, DateTime graceEndsAtUtc) { Sent.Enqueue("PaymentPending:" + toEmail); return Task.CompletedTask; }
    public Task SendSubscriptionExpiredAsync(string toEmail, string toName, string planName) { Sent.Enqueue("SubscriptionExpired:" + toEmail); return Task.CompletedTask; }
    public Task SendCancellationScheduledAsync(string toEmail, string toName, string planName, DateTime accessUntilUtc) { Sent.Enqueue("CancellationScheduled:" + toEmail); return Task.CompletedTask; }
}

/// <summary>Mock do gateway: nada sai para a AbacatePay real.</summary>
public sealed class FakePaymentProvider : IPaymentProvider
{
    public ConcurrentDictionary<string, ProviderProduct> Products { get; } = new();
    public ConcurrentDictionary<string, ProviderSubscriptionDetails> Subscriptions { get; } = new();
    public ConcurrentDictionary<string, ProviderCheckoutDetails> Checkouts { get; } = new();
    public ConcurrentQueue<CreateProviderSubscriptionRequest> CreateCalls { get; } = new();
    public ConcurrentQueue<string> CancelCalls { get; } = new();
    public ConcurrentQueue<ChangeProviderSubscriptionPlanRequest> ChangePlanCalls { get; } = new();
    public bool FailLookups { get; set; }
    public TimeSpan CreateDelay { get; set; } = TimeSpan.Zero;
    private int _counter;

    public async Task<ProviderSubscriptionCreated> CreateSubscriptionAsync(CreateProviderSubscriptionRequest request, CancellationToken cancellationToken = default)
    {
        if (CreateDelay > TimeSpan.Zero) await Task.Delay(CreateDelay, cancellationToken);
        CreateCalls.Enqueue(request);
        var n = Interlocked.Increment(ref _counter);
        var checkoutId = $"bill_test_{n}";
        Checkouts[checkoutId] = new ProviderCheckoutDetails
        {
            Id = checkoutId,
            Status = "PENDING",
            AmountInCents = request.AmountInCents,
            ProductIds = [request.ProductId],
            Url = $"https://pay.test/{checkoutId}"
        };
        return new ProviderSubscriptionCreated
        {
            ProviderCustomerId = request.ExistingCustomerId ?? $"cust_test_{n}",
            ProviderCheckoutId = checkoutId,
            CheckoutUrl = $"https://pay.test/{checkoutId}"
        };
    }

    public Task<ProviderProduct?> GetProductAsync(string productId, CancellationToken cancellationToken = default)
        => Task.FromResult(Products.TryGetValue(productId, out var p) ? p : null);

    public Task<ProviderSubscriptionDetails?> GetSubscriptionAsync(string providerSubscriptionId, CancellationToken cancellationToken = default)
    {
        if (FailLookups) throw new HttpRequestException("AbacatePay indisponível (teste).");
        return Task.FromResult(Subscriptions.TryGetValue(providerSubscriptionId, out var s) ? s : null);
    }

    public Task<ProviderCheckoutDetails?> GetSubscriptionCheckoutAsync(string checkoutId, CancellationToken cancellationToken = default)
    {
        if (FailLookups) throw new HttpRequestException("AbacatePay indisponível (teste).");
        return Task.FromResult(Checkouts.TryGetValue(checkoutId, out var c) ? c : null);
    }

    public Task CancelSubscriptionAsync(string providerSubscriptionId, CancellationToken cancellationToken = default)
    {
        CancelCalls.Enqueue(providerSubscriptionId);
        if (Subscriptions.TryGetValue(providerSubscriptionId, out var s)) s.Status = "CANCELLED";
        return Task.CompletedTask;
    }

    public Task ChangeSubscriptionPlanAsync(ChangeProviderSubscriptionPlanRequest request, CancellationToken cancellationToken = default)
    {
        ChangePlanCalls.Enqueue(request);
        return Task.CompletedTask;
    }
}

/// <summary>Monta serviços reais de billing sobre EF InMemory, gateway falso e relógio controlado.</summary>
public sealed class BillingTestHarness : IAsyncDisposable
{
    public const string WebhookSecret = "test-webhook-secret";
    public const string WebhookPublicKey = "test-public-key";

    private readonly string _dbName = "billing-" + Guid.NewGuid();
    private static readonly InMemoryDatabaseRoot _root = new();
    private readonly List<AppDbContext> _contexts = new();

    // Começa no "agora" real: entidades usam DateTime.UtcNow como default de CreatedAt.
    public FakeClock Clock { get; } = new(DateTime.UtcNow);
    public FakePaymentProvider Provider { get; } = new();
    public RecordingEmailService Email { get; } = new();
    public IMemoryCache Cache { get; } = new MemoryCache(new MemoryCacheOptions());
    public AbacatePayOptions AbacateOptions { get; } = new() { WebhookSecret = WebhookSecret, WebhookPublicKey = WebhookPublicKey, DevMode = true };
    public BillingOptions BillingOptions { get; } = new();
    public ServiceSalesOptions ServiceSalesOptions { get; } = new();
    public AppDbContext Db { get; }

    public BillingTestHarness()
    {
        Db = NewContext();
    }

    public AppDbContext NewContext()
    {
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(_dbName, _root)
            .ConfigureWarnings(w => w.Ignore(InMemoryEventId.TransactionIgnoredWarning))
            .Options;
        var ctx = new AppDbContext(options);
        _contexts.Add(ctx);
        return ctx;
    }

    public async Task SeedCatalogAsync(bool withProducts = true)
    {
        await DatabaseSeeder.EnsurePlanCatalogAsync(Db);
        if (!withProducts) return;
        var options = await Db.PlanBillingOptions.Include(o => o.PlatformPlan).ToListAsync();
        foreach (var o in options)
        {
            var productId = $"prod_{o.PlatformPlan.Code}_{o.BillingCycle}";
            o.ProviderProductId = productId;
            Provider.Products[productId] = new ProviderProduct
            {
                Id = productId,
                PriceInCents = o.FinalPriceInCents,
                Cycle = ProviderCycles.ToProviderCycle(o.BillingCycle),
                Status = "ACTIVE"
            };
        }
        await Db.SaveChangesAsync();
    }

    public async Task<Trainer> CreateTrainerAsync(string email = "trainer@test.com", bool userActive = true)
    {
        var user = new User { Name = "Trainer Teste", Email = email, PasswordHash = "x", Role = UserRole.Trainer, IsActive = userActive };
        var trainer = new Trainer { UserId = user.Id, User = user, BrandName = "Marca", CPF = "123.456.789-09" };
        Db.Users.Add(user);
        Db.Trainers.Add(trainer);
        await Db.SaveChangesAsync();
        return trainer;
    }

    public async Task<(PlatformPlan Plan, PlanBillingOption Option)> GetOptionAsync(string planCode, BillingFrequency cycle)
    {
        var plan = await Db.PlatformPlans.FirstAsync(p => p.Code == planCode);
        var option = await Db.PlanBillingOptions.FirstAsync(o => o.PlatformPlanId == plan.Id && o.BillingCycle == cycle);
        return (plan, option);
    }

    /// <summary>Assinatura já paga (como ficaria depois de subscription.completed).</summary>
    public async Task<TrainerSubscription> AddActiveSubscriptionAsync(Trainer trainer, string planCode, BillingFrequency cycle = BillingFrequency.Monthly, DateTime? endDate = null, string? providerSubscriptionId = null)
    {
        var (plan, option) = await GetOptionAsync(planCode, cycle);
        var sub = new TrainerSubscription
        {
            TrainerId = trainer.Id,
            PlatformPlanId = plan.Id,
            PlanBillingOptionId = option.Id,
            BillingCycle = cycle,
            Status = TrainerSubscriptionStatus.Active,
            StartDate = Clock.UtcNow.AddDays(-10),
            EndDate = endDate ?? Clock.UtcNow.AddDays(20),
            Provider = "AbacatePay",
            FinalAmountInCents = option.FinalPriceInCents,
            ContractedPriceInCents = option.FinalPriceInCents,
            ProviderProductId = option.ProviderProductId,
            AbacatePaySubscriptionId = providerSubscriptionId ?? $"subs_{Guid.NewGuid():N}",
            AbacatePayCheckoutId = $"bill_{Guid.NewGuid():N}"
        };
        Db.TrainerSubscriptions.Add(sub);
        await Db.SaveChangesAsync();
        Provider.Subscriptions[sub.AbacatePaySubscriptionId!] = new ProviderSubscriptionDetails
        {
            Id = sub.AbacatePaySubscriptionId!,
            Status = "ACTIVE",
            AmountInCents = option.FinalPriceInCents,
            CheckoutId = sub.AbacatePayCheckoutId
        };
        return sub;
    }

    public BillingCatalogService Catalog(AppDbContext? db = null) => new(
        db ?? Db, Options.Create(AbacateOptions), Options.Create(BillingOptions), Provider, Cache, Clock, NullLogger<BillingCatalogService>.Instance);

    public PlanFeatureService Features(AppDbContext? db = null) => new(db ?? Db, Clock, Options.Create(BillingOptions));

    public PaymentService Payments(AppDbContext? db = null)
    {
        db ??= Db;
        return new PaymentService(db, Provider, Catalog(db), new BillingLock(db), Options.Create(BillingOptions), Clock, NullLogger<PaymentService>.Instance);
    }

    public PasswordSetupService PasswordSetup(AppDbContext? db = null)
        => new(db ?? Db, Email, new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["FrontendUrl"] = "http://localhost:5173" }).Build());

    public AbacatePayWebhookService Webhooks(AppDbContext? db = null)
    {
        db ??= Db;
        return new AbacatePayWebhookService(db, Provider, Catalog(db), PasswordSetup(db), Email, Clock,
            Options.Create(AbacateOptions), Options.Create(BillingOptions), NullLogger<AbacatePayWebhookService>.Instance);
    }

    public SubscriptionLifecycleService Lifecycle(AppDbContext? db = null)
    {
        db ??= Db;
        return new SubscriptionLifecycleService(db, Email, Clock, new BillingLock(db), Options.Create(BillingOptions), NullLogger<SubscriptionLifecycleService>.Instance);
    }

    public SubscriptionManagementService Management(AppDbContext? db = null)
    {
        db ??= Db;
        return new SubscriptionManagementService(db, Provider, Payments(db), Catalog(db), Features(db), Email, Clock,
            Options.Create(BillingOptions), NullLogger<SubscriptionManagementService>.Instance);
    }

    public PlanCatalogService PlanCatalog(AppDbContext? db = null)
    {
        db ??= Db;
        return new PlanCatalogService(db, Catalog(db), Features(db), Options.Create(BillingOptions), Options.Create(ServiceSalesOptions), NullLogger<PlanCatalogService>.Instance);
    }

    /// <summary>Simula o gateway confirmando o pagamento do checkout de uma assinatura local.</summary>
    public string MarkCheckoutPaid(TrainerSubscription local, int? paidAmount = null, string? providerSubscriptionId = null)
    {
        var subsId = providerSubscriptionId ?? $"subs_{Guid.NewGuid():N}";
        var checkout = Provider.Checkouts[local.AbacatePayCheckoutId!];
        checkout.Status = "PAID";
        checkout.PaidAmountInCents = paidAmount ?? checkout.AmountInCents;
        Provider.Subscriptions[subsId] = new ProviderSubscriptionDetails
        {
            Id = subsId,
            Status = "ACTIVE",
            AmountInCents = paidAmount ?? checkout.AmountInCents,
            CheckoutId = checkout.Id
        };
        return subsId;
    }

    public static string CompletedEvent(string eventId, TrainerSubscription local, string providerSubscriptionId, DateTime at)
        => System.Text.Json.JsonSerializer.Serialize(new
        {
            id = eventId,
            @event = "subscription.completed",
            apiVersion = 2,
            devMode = true,
            data = new
            {
                subscription = new { id = providerSubscriptionId, status = "ACTIVE", updatedAt = at },
                checkout = new { id = local.AbacatePayCheckoutId, externalId = $"trainer:{local.TrainerId}:sub:{local.Id}" },
                payment = new { id = "pay_" + eventId, createdAt = at }
            }
        });

    public static string SubscriptionEvent(string eventId, string eventType, string providerSubscriptionId, DateTime at, string? paymentId = null)
        => System.Text.Json.JsonSerializer.Serialize(new
        {
            id = eventId,
            @event = eventType,
            apiVersion = 2,
            devMode = true,
            data = new
            {
                subscription = new { id = providerSubscriptionId, updatedAt = at, canceledAt = at },
                payment = new { id = paymentId ?? "pay_" + eventId, createdAt = at }
            }
        });

    public async ValueTask DisposeAsync()
    {
        foreach (var ctx in _contexts) await ctx.DisposeAsync();
        Cache.Dispose();
    }
}
