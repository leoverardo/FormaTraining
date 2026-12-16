using FitPlatform.Application.Configuration;
using FitPlatform.Application.DTOs.Payment;
using FitPlatform.Application.Interfaces;
using FitPlatform.Domain.Constants;
using FitPlatform.Domain.Entities;
using FitPlatform.Domain.Enums;
using FitPlatform.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace FitPlatform.Infrastructure.Billing;

public sealed record ProductVerification(bool Ok, string? ProductId, string? Error);

public sealed record FounderAvailability(int TotalSlots, int UsedSlots)
{
    public int RemainingSlots => Math.Max(0, TotalSlots - UsedSlots);
    public bool Available => RemainingSlots > 0;
}

/// <summary>
/// Catálogo de cobrança. O backend é a fonte da verdade do preço (PlanBillingOptions.FinalPriceInCents);
/// o produto da AbacatePay só é usado se o preço e o ciclo dele baterem exatamente.
/// </summary>
public class BillingCatalogService
{
    private readonly AppDbContext _db;
    private readonly AbacatePayOptions _abacate;
    private readonly BillingOptions _billing;
    private readonly IPaymentProvider _provider;
    private readonly IMemoryCache _cache;
    private readonly IDateTimeProvider _clock;
    private readonly ILogger<BillingCatalogService> _logger;

    public BillingCatalogService(
        AppDbContext db,
        IOptions<AbacatePayOptions> abacate,
        IOptions<BillingOptions> billing,
        IPaymentProvider provider,
        IMemoryCache cache,
        IDateTimeProvider clock,
        ILogger<BillingCatalogService> logger)
    {
        _db = db;
        _abacate = abacate.Value;
        _billing = billing.Value;
        _provider = provider;
        _cache = cache;
        _clock = clock;
        _logger = logger;
    }

    /// <summary>AbacatePay:Products:{CODE}:{CICLO} tem precedência; senão, o valor salvo na opção.</summary>
    public string? ResolveProductId(PlanBillingOption option, string planCode, bool bypassConfig = false)
    {
        if (!bypassConfig && _abacate.Products.TryGetValue(planCode, out var byCycle)
            && byCycle.TryGetValue(option.BillingCycle.ToString(), out var configured)
            && !string.IsNullOrWhiteSpace(configured))
        {
            return configured.Trim();
        }
        return string.IsNullOrWhiteSpace(option.ProviderProductId) ? null : option.ProviderProductId.Trim();
    }

    /// <summary>Opções ativas com produto configurado (as únicas que aparecem para compra).</summary>
    public async Task<List<(PlanBillingOption Option, string ProductId)>> GetPurchasableOptionsAsync(PlatformPlan plan, CancellationToken cancellationToken = default)
    {
        var options = await _db.PlanBillingOptions
            .Where(o => o.PlatformPlanId == plan.Id && o.IsActive)
            .OrderBy(o => o.BillingCycle)
            .ToListAsync(cancellationToken);
        var result = new List<(PlanBillingOption, string)>();
        foreach (var option in options)
        {
            var productId = ResolveProductId(option, plan.Code);
            if (productId != null) result.Add((option, productId));
        }
        return result;
    }

    /// <summary>Lista opções ativas sem produto (log de startup / health).</summary>
    public async Task<List<string>> ListOptionsMissingProductAsync(CancellationToken cancellationToken = default)
    {
        var rows = await _db.PlanBillingOptions
            .Include(o => o.PlatformPlan)
            .Where(o => o.IsActive && o.PlatformPlan.Active && o.PlatformPlan.IsAvailableForPurchase)
            .ToListAsync(cancellationToken);
        return rows
            .Where(o => ResolveProductId(o, o.PlatformPlan.Code) == null)
            .OrderBy(o => o.PlatformPlan.Code).ThenBy(o => o.BillingCycle)
            .Select(o => $"{o.PlatformPlan.Code}:{o.BillingCycle} ({o.FinalPriceInCents} centavos) -> AbacatePay:Products:{o.PlatformPlan.Code}:{o.BillingCycle}")
            .ToList();
    }

    /// <summary>
    /// Consulta o produto na AbacatePay (cache curto) e confere preço e ciclo contra FinalPriceInCents.
    /// </summary>
    public async Task<ProductVerification> VerifyProductAsync(PlanBillingOption option, string planCode, CancellationToken cancellationToken = default, bool bypassConfig = false)
    {
        var productId = ResolveProductId(option, planCode, bypassConfig);
        if (productId == null)
            return new ProductVerification(false, null, "Plano indisponível no momento.");

        var cacheKey = $"abacatepay:product:{productId}";
        if (!_cache.TryGetValue(cacheKey, out ProviderProduct? product))
        {
            product = await _provider.GetProductAsync(productId, cancellationToken);
            if (product != null)
                _cache.Set(cacheKey, product, TimeSpan.FromSeconds(Math.Max(5, _billing.ProductPriceCacheSeconds)));
        }

        if (product == null)
        {
            _logger.LogError("Produto AbacatePay {ProductId} não encontrado para {Plan}:{Cycle}.", productId, planCode, option.BillingCycle);
            return new ProductVerification(false, productId, "Plano indisponível no momento.");
        }

        var expectedCycle = ProviderCycles.ToProviderCycle(option.BillingCycle);
        if (product.PriceInCents != option.FinalPriceInCents
            || !string.Equals(product.Cycle, expectedCycle, StringComparison.OrdinalIgnoreCase))
        {
            _logger.LogError(
                "Preço/ciclo do produto AbacatePay divergente. Produto={ProductId} Plano={Plan}:{Cycle} Esperado={Expected}/{ExpectedCycle} Produto={Actual}/{ActualCycle}. Checkout recusado.",
                productId, planCode, option.BillingCycle, option.FinalPriceInCents, expectedCycle, product.PriceInCents, product.Cycle);
            return new ProductVerification(false, productId, "Plano indisponível no momento.");
        }

        if (!string.IsNullOrWhiteSpace(product.Status)
            && !string.Equals(product.Status, "ACTIVE", StringComparison.OrdinalIgnoreCase))
        {
            _logger.LogError("Produto AbacatePay {ProductId} não está ativo (status {Status}).", productId, product.Status);
            return new ProductVerification(false, productId, "Plano indisponível no momento.");
        }

        return new ProductVerification(true, productId, null);
    }

    /// <summary>Vagas do Fundador: Active, PastDue e Pending válidos (menos de 24h) no PRO_FUNDADOR.</summary>
    public async Task<FounderAvailability> GetFounderAvailabilityAsync(CancellationToken cancellationToken = default)
    {
        var now = _clock.UtcNow;
        var pendingCutoff = now.AddHours(-_billing.PendingCheckoutTtlHours);
        var graceCutoff = now.AddDays(-_billing.GracePeriodDays);
        var used = await _db.TrainerSubscriptions.CountAsync(s =>
            s.PlatformPlan.Code == PlanCodes.ProFundador
            && ((s.Status == TrainerSubscriptionStatus.Active && (!s.CancelAtPeriodEnd || s.EndDate >= now))
                || (s.Status == TrainerSubscriptionStatus.PastDue && s.EndDate >= graceCutoff)
                || (s.Status == TrainerSubscriptionStatus.Pending && s.CreatedAt >= pendingCutoff)),
            cancellationToken);
        return new FounderAvailability(_billing.FounderSlots, used);
    }

    public static bool IsFounderPlan(PlatformPlan plan) => string.Equals(plan.Code, PlanCodes.ProFundador, StringComparison.OrdinalIgnoreCase);
}
