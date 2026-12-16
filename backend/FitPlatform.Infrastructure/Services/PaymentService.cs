using FitPlatform.Application.Common;
using FitPlatform.Application.Configuration;
using FitPlatform.Application.DTOs.Payment;
using FitPlatform.Application.DTOs.Subscription;
using FitPlatform.Application.Interfaces;
using FitPlatform.Domain.Entities;
using FitPlatform.Domain.Enums;
using FitPlatform.Infrastructure.Billing;
using FitPlatform.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace FitPlatform.Infrastructure.Services;

public static class BillingErrorCodes
{
    public const string PlanUnavailable = "PLAN_UNAVAILABLE";
    public const string FounderSoldOut = "FOUNDER_SOLD_OUT";
    public const string AlreadySubscribed = "ALREADY_SUBSCRIBED";
    public const string CouponsDisabled = "COUPONS_DISABLED";
    public const string ProviderError = "PROVIDER_ERROR";
}

/// <summary>Checkout da assinatura do trainer. O preço cobrado é decidido aqui e conferido no produto da AbacatePay.</summary>
public class PaymentService
{
    private const string PlanUnavailableMessage = "Plano indisponível no momento.";

    private readonly AppDbContext _db;
    private readonly IPaymentProvider _paymentProvider;
    private readonly BillingCatalogService _catalog;
    private readonly IBillingLock _lock;
    private readonly BillingOptions _billing;
    private readonly IDateTimeProvider _clock;
    private readonly ILogger<PaymentService> _logger;

    public PaymentService(
        AppDbContext db,
        IPaymentProvider paymentProvider,
        BillingCatalogService catalog,
        IBillingLock billingLock,
        IOptions<BillingOptions> billing,
        IDateTimeProvider clock,
        ILogger<PaymentService> logger)
    {
        _db = db;
        _paymentProvider = paymentProvider;
        _catalog = catalog;
        _lock = billingLock;
        _billing = billing.Value;
        _clock = clock;
        _logger = logger;
    }

    public bool CouponsEnabled => _billing.CouponsEnabled;

    public async Task<ApiResponse<List<PlanBillingOptionResponse>>> GetBillingOptionsAsync(Guid planId, CancellationToken cancellationToken = default)
    {
        var plan = await _db.PlatformPlans.FirstOrDefaultAsync(x => x.Id == planId && x.Active, cancellationToken);
        if (plan == null) return ApiResponse<List<PlanBillingOptionResponse>>.Fail("Plano não encontrado.");
        if (!plan.IsAvailableForPurchase)
            return ApiResponse<List<PlanBillingOptionResponse>>.Fail("Este plano não está disponível para contratação.");

        var options = await _catalog.GetPurchasableOptionsAsync(plan, cancellationToken);
        return ApiResponse<List<PlanBillingOptionResponse>>.Ok(options.Select(o => new PlanBillingOptionResponse
        {
            BillingCycle = o.Option.BillingCycle,
            Months = o.Option.MonthsCount,
            BaseAmountInCents = o.Option.BasePriceInCents,
            CycleDiscountAmountInCents = o.Option.BasePriceInCents - o.Option.FinalPriceInCents,
            FinalAmountInCents = o.Option.FinalPriceInCents,
            SavingsPercent = o.Option.CycleDiscountPercent
        }).ToList());
    }

    /// <summary>Cupons desativados no lançamento (Billing:CouponsEnabled). O código fica, mas não é usado.</summary>
    public async Task<ApiResponse<ValidateCouponResponse>> ValidateCouponAsync(Guid trainerId, ValidateCouponRequest request, CancellationToken cancellationToken = default)
    {
        if (!_billing.CouponsEnabled)
            return ApiResponse<ValidateCouponResponse>.Fail("Cupons indisponíveis.", [BillingErrorCodes.CouponsDisabled]);

        var plan = await _db.PlatformPlans.FirstOrDefaultAsync(x => x.Id == request.PlanId && x.Active, cancellationToken);
        if (plan == null) return ApiResponse<ValidateCouponResponse>.Fail("Plano não encontrado.");
        if (!plan.IsAvailableForPurchase)
            return ApiResponse<ValidateCouponResponse>.Fail("Este plano não está disponível para contratação.");

        var calc = await CalculateWithCouponAsync(plan, request.BillingCycle, request.CouponCode, trainerId, cancellationToken);
        return ApiResponse<ValidateCouponResponse>.Ok(new ValidateCouponResponse
        {
            IsValid = calc.CouponError == null,
            Message = calc.CouponError ?? "Cupom válido.",
            CouponCode = calc.Coupon?.Code,
            CycleBaseAmountInCents = calc.BaseAmountInCents,
            CycleDiscountAmountInCents = calc.CycleDiscountAmountInCents,
            SubtotalAfterCycleDiscountInCents = calc.SubtotalInCents,
            CouponDiscountAmountInCents = calc.CouponDiscountAmountInCents,
            FinalAmountInCents = calc.FinalAmountInCents
        });
    }

    public Task<ApiResponse<SubscriptionResponse>> CreateSubscriptionAsync(Guid trainerId, CreateSubscriptionRequest request, CancellationToken cancellationToken = default)
        => CreateSubscriptionCoreAsync(trainerId, request, replacesSubscriptionId: null, cancellationToken);

    /// <summary>
    /// Cria (ou reaproveita) o checkout. replacesSubscriptionId é usado ao desfazer um cancelamento:
    /// a nova assinatura soma o período restante da antiga.
    /// </summary>
    internal async Task<ApiResponse<SubscriptionResponse>> CreateSubscriptionCoreAsync(Guid trainerId, CreateSubscriptionRequest request, Guid? replacesSubscriptionId, CancellationToken cancellationToken)
    {
        var trainer = await _db.Trainers.Include(t => t.User).FirstOrDefaultAsync(t => t.Id == trainerId, cancellationToken);
        if (trainer == null) return ApiResponse<SubscriptionResponse>.Fail("Trainer não encontrado.");

        var plan = await _db.PlatformPlans.FirstOrDefaultAsync(x => x.Id == request.PlatformPlanId && x.Active, cancellationToken);
        if (plan == null) return ApiResponse<SubscriptionResponse>.Fail("Plano não encontrado.");
        if (!plan.IsAvailableForPurchase)
            return Unavailable("Este plano não está disponível para contratação.");

        var option = await _db.PlanBillingOptions.FirstOrDefaultAsync(
            x => x.PlatformPlanId == plan.Id && x.BillingCycle == request.BillingCycle && x.IsActive,
            cancellationToken);
        if (option == null) return Unavailable(PlanUnavailableMessage);

        var productId = _catalog.ResolveProductId(option, plan.Code);
        if (productId == null)
        {
            _logger.LogError("Opção {Plan}:{Cycle} sem ProviderProductId configurado. Checkout recusado.", plan.Code, option.BillingCycle);
            return Unavailable(PlanUnavailableMessage);
        }

        var expected = PricingCalculator.Calculate(plan.MonthlyPrice, request.BillingCycle);
        if (expected.FinalAmountInCents != option.FinalPriceInCents)
        {
            _logger.LogError("Catálogo inconsistente para {Plan}:{Cycle}: fórmula={Formula} opção={Option}. Checkout recusado.",
                plan.Code, option.BillingCycle, expected.FinalAmountInCents, option.FinalPriceInCents);
            return Unavailable(PlanUnavailableMessage);
        }

        // Produtos recorrentes têm preço fixo: um cupom só seria aceito se não mudasse o valor.
        if (_billing.CouponsEnabled && !string.IsNullOrWhiteSpace(request.CouponCode))
        {
            var withCoupon = await CalculateWithCouponAsync(plan, request.BillingCycle, request.CouponCode, trainerId, cancellationToken);
            if (withCoupon.CouponError != null) return ApiResponse<SubscriptionResponse>.Fail(withCoupon.CouponError);
            if (withCoupon.FinalAmountInCents != option.FinalPriceInCents)
                return ApiResponse<SubscriptionResponse>.Fail("Este cupom não é suportado para cobrança recorrente neste plano.");
        }

        var isFounder = BillingCatalogService.IsFounderPlan(plan);
        var lockKeys = isFounder && replacesSubscriptionId == null
            ? new[] { $"billing:checkout:{trainerId:N}", "billing:founder-slots" }
            : new[] { $"billing:checkout:{trainerId:N}" };

        await using var _ = await _lock.AcquireAsync(lockKeys, cancellationToken);
        var now = _clock.UtcNow;

        var accessSubscription = await _db.TrainerSubscriptions
            .Where(s => s.TrainerId == trainerId)
            .Where(SubscriptionRules.HasAccess(now, _billing.GracePeriodDays))
            .OrderByDescending(s => s.EndDate)
            .FirstOrDefaultAsync(cancellationToken);
        if (accessSubscription != null && accessSubscription.Id != replacesSubscriptionId)
            return ApiResponse<SubscriptionResponse>.Fail("Você já possui uma assinatura ativa.", [BillingErrorCodes.AlreadySubscribed]);

        // Duplo clique / retorno ao checkout: reaproveita o Pending da mesma opção com menos de 24h.
        var pendings = await _db.TrainerSubscriptions
            .Where(s => s.TrainerId == trainerId && s.Status == TrainerSubscriptionStatus.Pending)
            .OrderByDescending(s => s.CreatedAt)
            .ToListAsync(cancellationToken);
        var ttlCutoff = now.AddHours(-_billing.PendingCheckoutTtlHours);
        foreach (var pending in pendings)
        {
            var sameOption = pending.PlanBillingOptionId == option.Id
                             && pending.ReplacesSubscriptionId == replacesSubscriptionId
                             && pending.CreatedAt >= ttlCutoff
                             && !string.IsNullOrWhiteSpace(pending.InitPoint);
            if (sameOption && await IsCheckoutStillPayableAsync(pending, cancellationToken))
            {
                _logger.LogInformation("Checkout Pending reaproveitado. Subscription={SubscriptionId} Trainer={TrainerId}", pending.Id, trainerId);
                return ApiResponse<SubscriptionResponse>.Ok(ToResponse(pending, plan), "Checkout em andamento reaproveitado.");
            }
            SubscriptionStateMachine.TryTransition(pending, TrainerSubscriptionStatus.Abandoned, now);
        }
        if (pendings.Count > 0) await _db.SaveChangesAsync(cancellationToken);

        if (isFounder && replacesSubscriptionId == null)
        {
            var availability = await _catalog.GetFounderAvailabilityAsync(cancellationToken);
            if (!availability.Available)
                return ApiResponse<SubscriptionResponse>.Fail("As vagas da oferta Fundador foram encerradas.", [BillingErrorCodes.FounderSoldOut]);
        }

        ProductVerification verification;
        try
        {
            verification = await _catalog.VerifyProductAsync(option, plan.Code, cancellationToken);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Falha ao consultar o produto {ProductId} na AbacatePay.", productId);
            return ApiResponse<SubscriptionResponse>.Fail("Não foi possível iniciar o pagamento. Tente novamente em instantes.", [BillingErrorCodes.ProviderError]);
        }
        if (!verification.Ok) return Unavailable(verification.Error ?? PlanUnavailableMessage);

        var onboarding = await _db.TrainerOnboardings
            .Where(x => x.Email == trainer.User.Email && x.Status == OnboardingStatus.WaitingPayment)
            .OrderByDescending(x => x.CreatedAt)
            .FirstOrDefaultAsync(cancellationToken);
        var priceRow = await _db.PlatformPlanPrices
            .FirstOrDefaultAsync(p => p.PlatformPlanId == plan.Id && p.BillingCycle == request.BillingCycle && p.Active, cancellationToken);

        var subscription = new TrainerSubscription
        {
            TrainerId = trainerId,
            TrainerOnboardingId = onboarding?.Id,
            PlatformPlanId = plan.Id,
            PlatformPlanPriceId = priceRow?.Id,
            PlanBillingOptionId = option.Id,
            BillingCycle = request.BillingCycle,
            Status = TrainerSubscriptionStatus.Pending,
            StartDate = now,
            EndDate = SubscriptionRules.AddCycle(now, request.BillingCycle),
            Provider = "AbacatePay",
            BaseAmountInCents = option.BasePriceInCents,
            CycleDiscountAmountInCents = option.BasePriceInCents - option.FinalPriceInCents,
            CouponDiscountAmountInCents = 0,
            FinalAmountInCents = option.FinalPriceInCents,
            ContractedPriceInCents = option.FinalPriceInCents,
            ProviderProductId = verification.ProductId,
            ReplacesSubscriptionId = replacesSubscriptionId,
            LastPaymentStatus = "pending"
        };
        _db.TrainerSubscriptions.Add(subscription);
        try
        {
            // Commit antes de chamar o gateway: o webhook sempre encontra a assinatura local.
            await _db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException ex)
        {
            _logger.LogWarning(ex, "Checkout concorrente bloqueado pelo índice único de Pending. Trainer={TrainerId}", trainerId);
            return ApiResponse<SubscriptionResponse>.Fail("Já existe um checkout em andamento. Aguarde alguns segundos e tente novamente.");
        }

        var existingCustomerId = await _db.TrainerSubscriptions
            .Where(s => s.TrainerId == trainerId && s.AbacatePayCustomerId != null)
            .OrderByDescending(s => s.CreatedAt)
            .Select(s => s.AbacatePayCustomerId)
            .FirstOrDefaultAsync(cancellationToken);

        ProviderSubscriptionCreated created;
        try
        {
            created = await _paymentProvider.CreateSubscriptionAsync(new CreateProviderSubscriptionRequest
            {
                LocalSubscriptionId = subscription.Id,
                TrainerId = trainerId,
                PlanId = plan.Id,
                PlanName = plan.Name,
                BillingCycle = request.BillingCycle,
                AmountInCents = option.FinalPriceInCents,
                PayerEmail = trainer.User.Email,
                PayerName = trainer.User.Name,
                Phone = trainer.Phone,
                TaxId = trainer.CPF,
                ExistingCustomerId = existingCustomerId,
                ProductId = verification.ProductId!,
                ExternalId = $"trainer:{trainerId}:sub:{subscription.Id}",
                Metadata = new Dictionary<string, string>
                {
                    ["trainerId"] = trainerId.ToString(),
                    ["internalPlanId"] = plan.Id.ToString(),
                    ["planCode"] = plan.Code,
                    ["billingCycle"] = request.BillingCycle.ToString(),
                    ["trainerSubscriptionId"] = subscription.Id.ToString(),
                    ["expectedAmountInCents"] = option.FinalPriceInCents.ToString()
                }
            }, cancellationToken);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Falha ao criar checkout na AbacatePay. Subscription={SubscriptionId}", subscription.Id);
            SubscriptionStateMachine.TryTransition(subscription, TrainerSubscriptionStatus.Abandoned, _clock.UtcNow);
            await _db.SaveChangesAsync(CancellationToken.None);
            return ApiResponse<SubscriptionResponse>.Fail("Não foi possível iniciar o pagamento. Tente novamente em instantes.", [BillingErrorCodes.ProviderError]);
        }

        subscription.AbacatePayCustomerId = created.ProviderCustomerId;
        subscription.AbacatePayCheckoutId = created.ProviderCheckoutId;
        if (!string.IsNullOrWhiteSpace(created.ProviderSubscriptionId))
            subscription.AbacatePaySubscriptionId = created.ProviderSubscriptionId;
        subscription.InitPoint = created.CheckoutUrl;
        subscription.UpdatedAt = _clock.UtcNow;

        _db.TrainerPayments.Add(new TrainerPayment
        {
            TrainerId = trainerId,
            TrainerSubscriptionId = subscription.Id,
            Amount = option.FinalPriceInCents / 100m,
            Status = PaymentStatus.Pending,
            Provider = "AbacatePay",
            ProviderPaymentId = created.ProviderCheckoutId,
            ProviderSubscriptionId = subscription.AbacatePaySubscriptionId,
            AbacatePayCheckoutId = created.ProviderCheckoutId
        });
        await _db.SaveChangesAsync(CancellationToken.None);

        return ApiResponse<SubscriptionResponse>.Ok(ToResponse(subscription, plan));
    }

    private async Task<bool> IsCheckoutStillPayableAsync(TrainerSubscription pending, CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(pending.AbacatePayCheckoutId)) return true;
        try
        {
            var checkout = await _paymentProvider.GetSubscriptionCheckoutAsync(pending.AbacatePayCheckoutId, cancellationToken);
            return checkout != null && string.Equals(checkout.Status, "PENDING", StringComparison.OrdinalIgnoreCase);
        }
        catch (Exception ex)
        {
            // Sem resposta do gateway, reaproveitar é mais seguro do que abrir uma segunda cobrança.
            _logger.LogWarning(ex, "Não foi possível consultar o checkout {CheckoutId}; reaproveitando.", pending.AbacatePayCheckoutId);
            return true;
        }
    }

    private static ApiResponse<SubscriptionResponse> Unavailable(string message)
        => ApiResponse<SubscriptionResponse>.Fail(message, [BillingErrorCodes.PlanUnavailable]);

    private static SubscriptionResponse ToResponse(TrainerSubscription s, PlatformPlan plan) => new()
    {
        Id = s.Id,
        PlanName = plan.Name,
        PlanCode = plan.Code,
        MonthlyPrice = plan.MonthlyPrice,
        MaxActiveStudents = plan.MaxActiveStudents,
        HasUnlimitedStudents = plan.HasUnlimitedStudents,
        Status = s.Status.ToString(),
        BillingCycle = s.BillingCycle.ToString(),
        StartDate = s.StartDate,
        EndDate = s.EndDate,
        ContractedPriceInCents = s.ContractedPriceInCents,
        CheckoutUrl = s.InitPoint,
        AbacatePayCheckoutId = s.AbacatePayCheckoutId,
        AbacatePaySubscriptionId = s.AbacatePaySubscriptionId
    };

    // ---- Cupons (mantidos, desativados por Billing:CouponsEnabled) ----

    private sealed record CouponPricing(int BaseAmountInCents, int CycleDiscountAmountInCents, int SubtotalInCents, int CouponDiscountAmountInCents, int FinalAmountInCents, DiscountCoupon? Coupon, string? CouponError);

    private async Task<CouponPricing> CalculateWithCouponAsync(PlatformPlan plan, BillingFrequency cycle, string? couponCode, Guid trainerId, CancellationToken cancellationToken)
    {
        var price = PricingCalculator.Calculate(plan.MonthlyPrice, cycle);
        var snapshot = new CouponPricing(price.BaseAmountInCents, price.DiscountAmountInCents, price.FinalAmountInCents, 0, price.FinalAmountInCents, null, null);
        if (string.IsNullOrWhiteSpace(couponCode)) return snapshot;

        var normalized = couponCode.Trim().ToUpper();
        var coupon = await _db.DiscountCoupons.FirstOrDefaultAsync(c => c.Code.ToUpper() == normalized, cancellationToken);
        if (coupon == null || !coupon.IsActive) return snapshot with { CouponError = "Cupom inválido." };

        var now = _clock.UtcNow;
        if (coupon.StartsAt.HasValue && coupon.StartsAt > now) return snapshot with { CouponError = "Cupom fora da vigência." };
        if (coupon.ExpiresAt.HasValue && coupon.ExpiresAt < now) return snapshot with { CouponError = "Cupom expirado." };
        if (coupon.AppliesToPlanId.HasValue && coupon.AppliesToPlanId != plan.Id) return snapshot with { CouponError = "Cupom não aplicável a este plano." };
        if (coupon.AppliesToBillingCycle.HasValue && coupon.AppliesToBillingCycle != cycle) return snapshot with { CouponError = "Cupom não aplicável a este ciclo." };
        if (coupon.MaxUsesTotal.HasValue && coupon.CurrentUses >= coupon.MaxUsesTotal.Value) return snapshot with { CouponError = "Cupom esgotado." };
        if (coupon.MinimumPurchaseAmountInCents.HasValue && snapshot.SubtotalInCents < coupon.MinimumPurchaseAmountInCents.Value)
            return snapshot with { CouponError = "Valor mínimo não atingido para o cupom." };
        if (coupon.MaxUsesPerCustomer.HasValue && trainerId != Guid.Empty)
        {
            var uses = await _db.DiscountCouponRedemptions.CountAsync(x => x.CouponId == coupon.Id && x.TrainerId == trainerId, cancellationToken);
            if (uses >= coupon.MaxUsesPerCustomer.Value) return snapshot with { CouponError = "Limite de usos por cliente atingido." };
        }

        var discount = PricingCalculator.ApplyCoupon(snapshot.SubtotalInCents, coupon.DiscountType, coupon.DiscountValue);
        return snapshot with { Coupon = coupon, CouponDiscountAmountInCents = discount, FinalAmountInCents = snapshot.SubtotalInCents - discount };
    }
}
