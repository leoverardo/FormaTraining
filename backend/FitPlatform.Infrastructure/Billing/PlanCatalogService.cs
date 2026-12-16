using FitPlatform.Application.Common;
using FitPlatform.Application.Configuration;
using FitPlatform.Application.DTOs.Plans;
using FitPlatform.Domain.Constants;
using FitPlatform.Domain.Entities;
using FitPlatform.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace FitPlatform.Infrastructure.Billing;

/// <summary>Catálogo público (landing/onboarding/assinatura), oferta Fundador e administração dos IDs de produto.</summary>
public class PlanCatalogService
{
    private readonly AppDbContext _db;
    private readonly BillingCatalogService _catalog;
    private readonly PlanFeatureService _features;
    private readonly BillingOptions _billing;
    private readonly ServiceSalesOptions _serviceSales;
    private readonly ILogger<PlanCatalogService> _logger;

    public PlanCatalogService(AppDbContext db, BillingCatalogService catalog, PlanFeatureService features, IOptions<BillingOptions> billing, IOptions<ServiceSalesOptions> serviceSales, ILogger<PlanCatalogService> logger)
    {
        _db = db;
        _catalog = catalog;
        _features = features;
        _billing = billing.Value;
        _serviceSales = serviceSales.Value;
        _logger = logger;
    }

    public BillingConfigResponse GetBillingConfig() => new()
    {
        CouponsEnabled = _billing.CouponsEnabled,
        ServiceSalesEnabled = _serviceSales.Enabled,
        GracePeriodDays = _billing.GracePeriodDays
    };

    /// <summary>Planos públicos e à venda (ESSENCIAL e PRO). O Fundador não aparece aqui: só em /fundador.</summary>
    public async Task<List<PublicPlanResponse>> GetPublicPlansAsync(CancellationToken cancellationToken = default)
    {
        var plans = await _db.PlatformPlans.AsNoTracking()
            .Where(p => p.Active && p.IsPublic && p.IsAvailableForPurchase)
            .OrderBy(p => p.MonthlyPrice)
            .ToListAsync(cancellationToken);
        var result = new List<PublicPlanResponse>();
        foreach (var plan in plans)
        {
            var dto = await MapAsync(plan, cancellationToken);
            if (dto.Options.Count > 0) result.Add(dto);
        }
        return result;
    }

    public async Task<FounderOfferResponse> GetFounderOfferAsync(CancellationToken cancellationToken = default)
    {
        var availability = await _catalog.GetFounderAvailabilityAsync(cancellationToken);
        var founder = await _db.PlatformPlans.AsNoTracking()
            .FirstOrDefaultAsync(p => p.Code == PlanCodes.ProFundador && p.Active && p.IsAvailableForPurchase, cancellationToken);
        var pro = await _db.PlatformPlans.AsNoTracking()
            .FirstOrDefaultAsync(p => p.Code == PlanCodes.Pro && p.Active && p.IsAvailableForPurchase, cancellationToken);

        var founderDto = founder == null ? null : await MapAsync(founder, cancellationToken);
        var available = availability.Available && founderDto is { Options.Count: > 0 };
        return new FounderOfferResponse
        {
            Available = available,
            TotalSlots = availability.TotalSlots,
            RemainingSlots = available ? availability.RemainingSlots : 0,
            Plan = available ? founderDto : null,
            Fallback = pro == null ? null : await MapAsync(pro, cancellationToken)
        };
    }

    public async Task<List<BillingOptionAdminResponse>> ListBillingOptionsAsync(CancellationToken cancellationToken = default)
    {
        var options = await _db.PlanBillingOptions.AsNoTracking()
            .Include(o => o.PlatformPlan)
            .OrderBy(o => o.PlatformPlan.MonthlyPrice).ThenBy(o => o.MonthsCount)
            .ToListAsync(cancellationToken);
        return options.Select(o =>
        {
            var effective = _catalog.ResolveProductId(o, o.PlatformPlan.Code);
            return new BillingOptionAdminResponse
            {
                Id = o.Id,
                PlanCode = o.PlatformPlan.Code,
                PlanName = o.PlatformPlan.Name,
                BillingCycle = o.BillingCycle.ToString(),
                FinalPriceInCents = o.FinalPriceInCents,
                IsActive = o.IsActive,
                DatabaseProductId = o.ProviderProductId,
                EffectiveProductId = effective,
                ConfiguredByAppSettings = effective != null && effective != o.ProviderProductId
            };
        }).ToList();
    }

    /// <summary>
    /// Grava o ID do produto no banco (alternativa à configuração AbacatePay:Products). Antes de gravar,
    /// confere na AbacatePay se o produto existe, está ativo e tem o preço e o ciclo da opção.
    /// </summary>
    public async Task<ApiResponse<BillingOptionAdminResponse>> SetProviderProductAsync(Guid optionId, SetProviderProductRequest request, CancellationToken cancellationToken = default)
    {
        var option = await _db.PlanBillingOptions.Include(o => o.PlatformPlan).FirstOrDefaultAsync(o => o.Id == optionId, cancellationToken);
        if (option == null) return ApiResponse<BillingOptionAdminResponse>.Fail("Opção de cobrança não encontrada.");

        var productId = string.IsNullOrWhiteSpace(request.ProviderProductId) ? null : request.ProviderProductId.Trim();
        if (productId != null)
        {
            if (!productId.StartsWith("prod_", StringComparison.Ordinal) || productId.Length > 100)
                return ApiResponse<BillingOptionAdminResponse>.Fail("ID de produto inválido (esperado prod_...).");

            var previous = option.ProviderProductId;
            option.ProviderProductId = productId;
            var verification = await _catalog.VerifyProductAsync(option, option.PlatformPlan.Code, cancellationToken, bypassConfig: true);
            if (!verification.Ok)
            {
                option.ProviderProductId = previous;
                return ApiResponse<BillingOptionAdminResponse>.Fail(verification.Error ?? "Produto divergente do plano.");
            }
        }
        else
        {
            option.ProviderProductId = null;
        }

        option.UpdatedAt = DateTime.UtcNow;
        await _db.SaveChangesAsync(cancellationToken);
        _logger.LogInformation("ProviderProductId da opção {Plan}:{Cycle} atualizado pelo Owner.", option.PlatformPlan.Code, option.BillingCycle);
        var list = await ListBillingOptionsAsync(cancellationToken);
        return ApiResponse<BillingOptionAdminResponse>.Ok(list.First(x => x.Id == option.Id));
    }

    private async Task<PublicPlanResponse> MapAsync(PlatformPlan plan, CancellationToken cancellationToken)
    {
        var options = await _catalog.GetPurchasableOptionsAsync(plan, cancellationToken);
        var prices = await _db.PlatformPlanPrices.AsNoTracking()
            .Where(p => p.PlatformPlanId == plan.Id && p.Active)
            .ToListAsync(cancellationToken);
        return new PublicPlanResponse
        {
            Id = plan.Id,
            Code = plan.Code,
            Name = plan.Name,
            Description = plan.Description,
            MonthlyPrice = plan.MonthlyPrice,
            MaxActiveStudents = plan.MaxActiveStudents,
            HasUnlimitedStudents = plan.HasUnlimitedStudents,
            IsRecommended = plan.Code == PlanCodes.Pro,
            IsFounder = BillingCatalogService.IsFounderPlan(plan),
            Features = await _features.GetPlanFeatureCodesAsync(plan.Id, cancellationToken),
            Options = options
                .OrderBy(o => o.Option.MonthsCount)
                .Select(o => new PublicPlanOptionResponse
                {
                    PlatformPlanPriceId = prices.FirstOrDefault(p => p.BillingCycle == o.Option.BillingCycle)?.Id,
                    BillingCycle = o.Option.BillingCycle,
                    BillingCycleName = o.Option.BillingCycle.ToString(),
                    Months = o.Option.MonthsCount,
                    BaseAmountInCents = o.Option.BasePriceInCents,
                    FinalAmountInCents = o.Option.FinalPriceInCents,
                    MonthlyEquivalentInCents = (int)Math.Round(o.Option.FinalPriceInCents / (decimal)Math.Max(1, o.Option.MonthsCount), MidpointRounding.AwayFromZero),
                    SavingsPercent = o.Option.CycleDiscountPercent
                }).ToList()
        };
    }
}
